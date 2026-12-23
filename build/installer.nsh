# Flare installer (7ZONE standard): one screen to install; when already installed: Repair/Update, Clean install, Uninstall.
# Included by electron-builder before its own templates. The functions live inside the page macros
# because the registry keys (UNINSTALL_REGISTRY_KEY etc.) only exist later.
#
# In-app update: "--updated /S --force-run" is unchanged: no screen, keeps the data, opens the app at the end.
# If the installation fails, the previous version is restored (kept in "<folder>.anterior" until the end).

!include LogicLib.nsh
!include WinMessages.nsh
!include nsDialogs.nsh
!include FileFunc.nsh
!include WordFunc.nsh

XPStyle on
ManifestDPIAware true

# Only what belongs to the app. The test replaces these names before including this file.
!define /ifndef FLARE_DATA_DIRNAME "VGen Notifier"     ; %APPDATA%\VGen Notifier (app.setPath('userData') em src/main.js)
!define /ifndef FLARE_TEMP_DIRNAME "Flare-update"      ; %TEMP%\Flare-update (src/core/updater.js)
!define /ifndef FLARE_PUBLISHER "7ZONE"
!define /ifndef FLARE_SENTENCE "Avisa no PC ou no Discord quando algo acontece nas suas redes."
!define FL_MARK ".flare-anterior"                       ; marca a cópia guardada da versão anterior

Var fl_mode      ; install | repair | clean | uninstall
Var fl_delData   ; 1 = apagar ajustes e login
Var fl_go        ; o botão vermelho foi clicado
Var fl_page
Var fl_fTitle
Var fl_fBody
Var fl_fSmall
Var fl_chk
Var fl_lblGo
Var fl_lblStay
Var fl_error
# Dark screen: the app itself (Flare.exe --setup) shows the screens; NSIS works silently and reports progress in estado.txt.
# If that screen does not open, the nsDialogs screens below are used.
Var fl_tela         ; 1 = a tela escura está guiando (o instalador roda em modo calado)
Var fl_uiDir        ; $PLUGINSDIR\tela, com app (cópia do app), estado.txt, escolha.txt, pronto e dados
Var fl_uiProc       ; handle do processo da tela
Var fl_uiScreen     ; instalar | gerenciar | desinstalar
Var fl_uiVer        ; versão instalada
Var fl_uiKind       ; reparar | atualizar | outra
Var fl_uiPhase      ; escolha | trabalho | feito | falhou
Var fl_uiStep       ; fechar | apagar | copiar | remover
Var fl_errCode      ; fechar | arquivo | sobrou | velho | outro (a tela traduz)
Var fl_errInfo
Var fl_depois    ; voltou | guardada | baixe
Var fl_extra
!ifndef BUILD_UNINSTALLER
  Var fl_instVer
  Var fl_lang         ; idioma escolhido na tela escura: vai para o app como --lang=xx
  Var fl_backup
  Var fl_hadDesktop
  Var fl_wasInstalled
!endif

# "--after=<pid>": opened by another installer that is closing. Waits for it, because two can't be open at the same time.
!macro FL_AFTER
  Push $R0
  Push $R1
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "--after=" $R1
  ${IfNot} ${Errors}
    System::Call 'kernel32::OpenProcess(i 0x100000, i 0, i R1)p.R0'
    ${If} $R0 P<> 0
      System::Call 'kernel32::WaitForSingleObject(p R0, i 60000)'
      System::Call 'kernel32::CloseHandle(p R0)'
    ${EndIf}
  ${EndIf}
  ClearErrors
  Pop $R1
  Pop $R0
!macroend
!macro preInit
  !insertmacro FL_AFTER
!macroend

# ---------------------------------------------------------------- helpers

!macro FL_ATTR PATH OUT
  System::Call 'kernel32::GetFileAttributesW(w "${PATH}")i.s'
  Pop ${OUT}
!macroend

!macro FL_SW ID
  GetDlgItem $R1 $HWNDPARENT ${ID}
  ShowWindow $R1 $R0
!macroend

!macro FL_TEXT X Y W H TXT FONT
  ${NSD_CreateLabel} ${X} ${Y} ${W} ${H} "${TXT}"
  Pop $0
  SendMessage $0 ${WM_SETFONT} ${FONT} 1
  SetCtlColors $0 0x1B1B1B 0xFFFFFF
!macroend

!macro FL_BUTTON X Y W H TXT FUNC
  ${NSD_CreateButton} ${X} ${Y} ${W} ${H} "${TXT}"
  Pop $0
  SendMessage $0 ${WM_SETFONT} $fl_fBody 1
  ${NSD_OnClick} $0 ${FUNC}
!macroend

# Red button with the verb: a clickable label (a standard Windows button can't be red).
!macro FL_RED X Y W H TXT FUNC
  nsDialogs::CreateControl STATIC ${WS_VISIBLE}|${WS_CHILD}|${SS_CENTER}|${SS_NOTIFY}|0x200 0 ${X} ${Y} ${W} ${H} "${TXT}"
  Pop $0
  SendMessage $0 ${WM_SETFONT} $fl_fBody 1
  SetCtlColors $0 0xFFFFFF 0xC42B1C
  ${NSD_OnClick} $0 ${FUNC}
!macroend

# Card = Windows "command link" (title + one line).
!macro FL_CARD STYLE Y TITLE NOTE FUNC
  nsDialogs::CreateControl BUTTON ${WS_VISIBLE}|${WS_CHILD}|${WS_TABSTOP}|${STYLE} 0 16u ${Y} -32u 34u "${TITLE}"
  Pop $0
  SendMessage $0 0x1609 0 "STR:${NOTE}"
  SetCtlColors $0 0x1B1B1B 0xFFFFFF
  ${NSD_OnClick} $0 ${FUNC}
!macroend

# Progress for the dark screen (only when it is in charge).
!macro FL_STEP PFX STEP
  ${If} $fl_tela == 1
    StrCpy $fl_uiStep "${STEP}"
    Call ${PFX}flUiWrite
  ${EndIf}
!macroend

# Functions used by the installer and the uninstaller (PFX = "" or "un.").
!macro FL_SHARED PFX

# --- dark screen
# estado.txt: one "key=value" per line, UTF-16. The whole file is replaced so the screen never reads half of it.
Function ${PFX}flUiWrite
  Push $R3
  FileOpen $R3 "$fl_uiDir\estado.tmp" w
  FileWriteWord $R3 0xFEFF
  FileWriteUTF16LE $R3 "tela=$fl_uiScreen$\r$\n"
  FileWriteUTF16LE $R3 "produto=${PRODUCT_NAME}$\r$\n"
  FileWriteUTF16LE $R3 "versao=${VERSION}$\r$\n"
  FileWriteUTF16LE $R3 "instalada=$fl_uiVer$\r$\n"
  FileWriteUTF16LE $R3 "botao=$fl_uiKind$\r$\n"
  FileWriteUTF16LE $R3 "pasta=$INSTDIR$\r$\n"
  FileWriteUTF16LE $R3 "exe=${APP_EXECUTABLE_FILENAME}$\r$\n"
  FileWriteUTF16LE $R3 "instalador=$EXEPATH$\r$\n"
  FileWriteUTF16LE $R3 "desinstalador=${UNINSTALL_FILENAME}$\r$\n"
  FileWriteUTF16LE $R3 "dadosPasta=$APPDATA\${FLARE_DATA_DIRNAME}$\r$\n"
  FileWriteUTF16LE $R3 "modo=$fl_mode$\r$\n"
  FileWriteUTF16LE $R3 "dados=$fl_delData$\r$\n"
  FileWriteUTF16LE $R3 "fase=$fl_uiPhase$\r$\n"
  FileWriteUTF16LE $R3 "passo=$fl_uiStep$\r$\n"
  FileWriteUTF16LE $R3 "erro=$fl_errCode$\r$\n"
  FileWriteUTF16LE $R3 "detalhe=$fl_errInfo$\r$\n"
  FileWriteUTF16LE $R3 "depois=$fl_depois$\r$\n"
  FileWriteUTF16LE $R3 "depoisInfo=$fl_extra$\r$\n"
  FileClose $R3
  Delete "$fl_uiDir\estado.txt"
  Rename "$fl_uiDir\estado.tmp" "$fl_uiDir\estado.txt"
  Pop $R3
FunctionEnd

# Opens the screen (app in $fl_uiDir\app) and waits for it to appear. $R0 = 1 opened, 0 not (uses the old screens).
Function ${PFX}flUiLaunch
  StrCpy $fl_uiPhase "escolha"
  StrCpy $fl_uiStep ""
  StrCpy $fl_uiProc ""
  Delete "$fl_uiDir\escolha.txt"
  Delete "$fl_uiDir\pronto"
  Call ${PFX}flUiWrite
  SetOutPath "$fl_uiDir"              ; pasta atual da tela: nunca a pasta do programa (senão ela não sai)
  ${StdUtils.ExecShellWaitEx} $R0 $R1 "$fl_uiDir\app\${APP_EXECUTABLE_FILENAME}" "open" '--setup "--setup-dir=$fl_uiDir"'
  ${If} $R0 != "ok"
    StrCpy $R0 0
    Return
  ${EndIf}
  # StdUtils returns "hProc:000004F4": convert it to a number
  StrCpy $R2 $R1 6
  ${If} $R2 != "hProc:"
    StrCpy $fl_uiPhase "sair"         ; sem o handle não dá para acompanhar: a tela fecha sozinha
    Call ${PFX}flUiWrite
    StrCpy $R0 0
    Return
  ${EndIf}
  StrCpy $R1 $R1 "" 6
  IntOp $fl_uiProc 0x$R1 + 0
  StrCpy $R2 0
  fl_uiWait:
    ${If} ${FileExists} "$fl_uiDir\pronto"
      StrCpy $R0 1
      Return
    ${EndIf}
    System::Call 'kernel32::WaitForSingleObject(p $fl_uiProc, i 100)i.R3'
    StrCmp $R3 0 fl_uiNo               ; a tela saiu antes de aparecer
    IntOp $R2 $R2 + 1
    IntCmp $R2 400 fl_uiNo fl_uiWait fl_uiNo
  fl_uiNo:
  StrCpy $fl_uiPhase "sair"
  Call ${PFX}flUiWrite
  System::Call 'kernel32::TerminateProcess(p $fl_uiProc, i 1)'
  System::Call 'kernel32::CloseHandle(p $fl_uiProc)'
  StrCpy $fl_uiProc ""
  StrCpy $R0 0
FunctionEnd

# Waits for the choice. $R0 = install | repair | clean | uninstall, or "" (window closed without choosing). $R1 = 1 delete data.
# $R4 = language chosen for the app (pt | en | "" = leave as is).
Function ${PFX}flUiWaitChoice
  StrCpy $R0 ""
  StrCpy $R1 0
  StrCpy $R4 ""
  fl_cw:
    IfFileExists "$fl_uiDir\escolha.txt" fl_cGot
    System::Call 'kernel32::WaitForSingleObject(p $fl_uiProc, i 150)i.R3'
    StrCmp $R3 0 0 fl_cw
    IfFileExists "$fl_uiDir\escolha.txt" fl_cGot
    Return
  fl_cGot:
  FileOpen $R3 "$fl_uiDir\escolha.txt" r
  FileRead $R3 $R0
  FileRead $R3 $R1
  FileRead $R3 $R4
  FileClose $R3
  StrCpy $R4 $R4 2
  ${If} $R4 != "pt"
  ${AndIf} $R4 != "en"
    StrCpy $R4 ""
  ${EndIf}
  StrCpy $R2 $R0 1 -1
  StrCmp $R2 "$\n" 0 +2
  StrCpy $R0 $R0 -1
  StrCpy $R1 $R1 1
  ${If} $R1 != "1"
    StrCpy $R1 0
  ${EndIf}
  ${If} $R0 != "install"
  ${AndIf} $R0 != "repair"
  ${AndIf} $R0 != "clean"
  ${AndIf} $R0 != "uninstall"
    StrCpy $R0 ""
  ${EndIf}
FunctionEnd

# Waits for the screen to close (by itself at the end, or with "Close") and for its processes to release the files.
Function ${PFX}flUiWaitExit
  StrCmp $fl_uiProc "" fl_weEnd
  Push $R3
  Push $R4
  fl_we:
    System::Call 'kernel32::WaitForSingleObject(p $fl_uiProc, i 500)i.R3'
    StrCmp $R3 258 fl_we
  System::Call 'kernel32::CloseHandle(p $fl_uiProc)'
  StrCpy $fl_uiProc ""
  StrCpy $R3 0
  fl_we2:
    ClearErrors
    FileOpen $R4 "$fl_uiDir\app\${APP_EXECUTABLE_FILENAME}" a
    ${IfNot} ${Errors}
      FileClose $R4
      Goto fl_we3
    ${EndIf}
    Sleep 300
    IntOp $R3 $R3 + 1
    IntCmp $R3 20 0 fl_we2
  fl_we3:
  Pop $R4
  Pop $R3
  fl_weEnd:
FunctionEnd

Function ${PFX}flUiFail
  StrCpy $fl_uiStep ""
  StrCpy $fl_uiPhase "falhou"
  ${If} $fl_errCode == ""
    StrCpy $fl_errCode "outro"
  ${EndIf}
  Call ${PFX}flUiWrite
  Call ${PFX}flUiWaitExit
FunctionEnd

# Is the app open? $R0 = 1 yes, 0 no. Fast: a running .exe can't be opened for writing
# (all Electron processes use the same .exe).
Function ${PFX}flIsRunning
  StrCpy $R0 0
  ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ClearErrors
    FileOpen $R1 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" a
    ${If} ${Errors}
      StrCpy $R0 1
    ${Else}
      FileClose $R1
    ${EndIf}
  ${EndIf}
FunctionEnd

# Ends the processes that run from inside the program folder (except this installer).
# One stuck while closing has no ExecutablePath and still holds the .exe: it is found by its command line.
Function ${PFX}flKill
  System::Call 'kernel32::GetCurrentProcessId()i.r9'
  System::Call 'kernel32::SetEnvironmentVariable(t "FLARE_DIR", t "$INSTDIR\")'
  System::Call 'kernel32::SetEnvironmentVariable(t "FLARE_SELF", t "$9")'
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "if ($$env:FLARE_DIR.Length -lt 8 -or -not $$env:FLARE_DIR.EndsWith('\')) { exit 2 }; 1..2 | % { Get-CimInstance Win32_Process | ? { $$_.ProcessId -ne [int]$$env:FLARE_SELF -and (($$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$env:FLARE_DIR, 'OrdinalIgnoreCase')) -or (-not $$_.ExecutablePath -and $$_.CommandLine -and $$_.CommandLine.TrimStart([char]34).StartsWith($$env:FLARE_DIR, 'OrdinalIgnoreCase'))) } | % { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 500 }"`
  Pop $R0                     ; sem PowerShell não encerra nada pelo nome (poderia ser outra cópia): pede para fechar
FunctionEnd

# Closes the app. In-app update: it is already quitting, so wait up to 15 s.
# Flare lives in the tray and ignores window close requests, so after the wait it is ended.
# Its files are written by swap (tmp + rename), so this corrupts nothing. $R0 = 0 closed, 1 not.
Function ${PFX}flCloseApp
  Call ${PFX}flIsRunning
  StrCmp $R0 1 0 fl_done
  DetailPrint "Fechando o ${PRODUCT_NAME}..."
  !insertmacro FL_STEP "${PFX}" "fechar"
  StrCpy $R2 4
  ${If} ${isUpdated}
    StrCpy $R2 30
  ${EndIf}
  fl_wait:
    Sleep 500
    Call ${PFX}flIsRunning
    StrCmp $R0 0 fl_done
    IntOp $R2 $R2 - 1
    IntCmp $R2 0 0 0 fl_wait
  Call ${PFX}flKill
  StrCpy $R2 10
  fl_wait2:
    Sleep 500
    Call ${PFX}flIsRunning
    StrCmp $R0 0 fl_done
    IntOp $R2 $R2 - 1
    IntCmp $R2 0 0 0 fl_wait2
  StrCpy $R0 1
  Return
  fl_done:
  StrCpy $R0 0
FunctionEnd

# Deletes a folder without following folder links (junction/symlink): RMDir /r in NSIS 3.04 follows them and deletes the target.
Function ${PFX}flDelTree
  Exch $R5
  Push $R6
  Push $R7
  Push $R8
  FindFirst $R6 $R7 "$R5\*.*"
  fl_loop:
    StrCmp $R7 "" fl_end
    StrCmp $R7 "." fl_next
    StrCmp $R7 ".." fl_next
    !insertmacro FL_ATTR "$R5\$R7" $R8
    IntOp $R8 $R8 & 0x410
    ${If} $R8 = 0x10
      Push "$R5\$R7"
      Call ${PFX}flDelTree
    ${ElseIf} $R8 = 0x410
      RMDir "$R5\$R7"            ; só o atalho de pasta, nunca o destino
    ${Else}
      SetFileAttributes "$R5\$R7" NORMAL
      Delete "$R5\$R7"
    ${EndIf}
    fl_next:
    FindNext $R6 $R7
    Goto fl_loop
  fl_end:
  FindClose $R6
  RMDir "$R5"
  Pop $R8
  Pop $R7
  Pop $R6
  Pop $R5
FunctionEnd

# Deletes a path (file or folder) if it exists. For a folder link, only the link.
Function ${PFX}flRemove
  Exch $R5
  Push $R8
  !insertmacro FL_ATTR "$R5" $R8
  ${If} $R8 <> -1
    IntOp $R8 $R8 & 0x410
    ${If} $R8 = 0x10
      Push "$R5"
      Call ${PFX}flDelTree
    ${ElseIf} $R8 = 0x410
      RMDir "$R5"
    ${Else}
      SetFileAttributes "$R5" NORMAL
      Delete "$R5"
    ${EndIf}
  ${EndIf}
  Pop $R8
  Pop $R5
FunctionEnd

# Can the program folder be deleted? Absolute, not a root nor a system/user folder, not a link.
# Input: stack = path. Output: $R0 = 1 yes, 0 no.
Function ${PFX}flPathOk
  Exch $R5
  Push $R6
  Push $R7
  StrCpy $R0 0
  StrLen $R6 $R5
  StrCpy $R7 $R5 2 1
  ${If} $R6 < 4
  ${OrIf} $R7 != ":\"
    Goto fl_out
  ${EndIf}
  StrCpy $R7 $R5 1 -1
  StrCmp $R7 "\" fl_out
  ${If} $R5 == "$LOCALAPPDATA\Programs"
  ${OrIf} $R5 == "$LOCALAPPDATA"
  ${OrIf} $R5 == "$APPDATA"
  ${OrIf} $R5 == "$PROFILE"
  ${OrIf} $R5 == "$PROFILE\AppData"
  ${OrIf} $R5 == "$DESKTOP"
  ${OrIf} $R5 == "$DOCUMENTS"
  ${OrIf} $R5 == "$PROGRAMFILES"
  ${OrIf} $R5 == "$PROGRAMFILES64"
  ${OrIf} $R5 == "$WINDIR"
  ${OrIf} $R5 == "$SYSDIR"
  ${OrIf} $R5 == "$TEMP"
    Goto fl_out
  ${EndIf}
  ${GetFileName} $R5 $R7
  ${If} $R7 == "Programs"
  ${OrIf} $R7 == "AppData"
  ${OrIf} $R7 == "Local"
  ${OrIf} $R7 == "Roaming"
  ${OrIf} $R7 == "Users"
  ${OrIf} $R7 == "Windows"
  ${OrIf} $R7 == "Program Files"
  ${OrIf} $R7 == "Program Files (x86)"
    Goto fl_out
  ${EndIf}
  !insertmacro FL_ATTR "$R5" $R6
  IntOp $R6 $R6 & 0x400
  IntCmp $R6 0 0 fl_out fl_out
  StrCpy $R0 1
  fl_out:
  Pop $R7
  Pop $R6
  Pop $R5
FunctionEnd

# Flare settings, login and data: only the names below, inside %APPDATA%\<Flare folder>.
# Files the user put there stay (and so does the folder).
Function ${PFX}flWipeData
  Push $R9
  StrCpy $R9 "$APPDATA\${FLARE_DATA_DIRNAME}"
  StrLen $R0 "$APPDATA"
  !insertmacro FL_ATTR "$R9" $R1
  IntOp $R2 $R1 & 0x410
  ${If} $R0 > 3
  ${AndIf} $R2 = 0x10
    DetailPrint "Apagando ajustes e login..."
    !insertmacro FL_DATA_ITEMS "${PFX}"
    Delete "$R9\foto-*.png"
    Delete "$R9\avisante*.json.tmp"
    RMDir "$R9"
  ${EndIf}
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Notifications\Settings\${APP_ID}"
  Pop $R9
FunctionEnd

# "Start with Windows": the value the app writes with app.setLoginItemSettings (name = AppUserModelId = appId).
Function ${PFX}flDropRun
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "${APP_ID}"
FunctionEnd

# Installer copy kept by electron-builder and updater downloads. Only when uninstalling.
Function ${PFX}flDropCaches
  !ifdef APP_INSTALLER_STORE_FILE
    ${If} "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}" != "$EXEPATH"
      Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
    ${EndIf}
    ${GetParent} "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}" $R0
    RMDir "$R0"
  !endif
  ${If} "$EXEDIR" != "$TEMP\${FLARE_TEMP_DIRNAME}"
    Delete "$TEMP\${FLARE_TEMP_DIRNAME}\*.exe"
    Delete "$TEMP\${FLARE_TEMP_DIRNAME}\instalacao.txt"
    RMDir "$TEMP\${FLARE_TEMP_DIRNAME}"
  ${EndIf}
FunctionEnd

# Hides (0) or shows (5) the window header and the bottom buttons.
Function ${PFX}flFrame
  Exch $R0
  Push $R1
  !insertmacro FL_SW 1
  !insertmacro FL_SW 2
  !insertmacro FL_SW 3
  !insertmacro FL_SW 1028
  !insertmacro FL_SW 1256
  !insertmacro FL_SW 1034
  !insertmacro FL_SW 1035
  !insertmacro FL_SW 1036
  !insertmacro FL_SW 1037
  !insertmacro FL_SW 1038
  !insertmacro FL_SW 1039
  Pop $R1
  Pop $R0
FunctionEnd

# Page that fills the whole window, white background.
Function ${PFX}flNewPage
  ${If} $fl_fTitle == ""
    CreateFont $fl_fTitle "Segoe UI" 15 700
    CreateFont $fl_fBody "Segoe UI" 10 400
    CreateFont $fl_fSmall "Segoe UI" 9 600
  ${EndIf}
  Push 0
  Call ${PFX}flFrame
  StrCpy $fl_go 0
  nsDialogs::Create 1018
  Pop $fl_page
  System::Call '*(i,i,i,i)p.r1'
  System::Call 'user32::GetClientRect(p $HWNDPARENT, p r1)'
  System::Call '*$1(i,i,i.r2,i.r3)'
  System::Free $1
  System::Call 'user32::SetWindowPos(p $fl_page, p 0, i 0, i 0, i r2, i r3, i 0x14)'
  SetCtlColors $fl_page 0x1B1B1B 0xFFFFFF
FunctionEnd

Function ${PFX}flQuit
  Pop $0
  SendMessage $HWNDPARENT ${WM_COMMAND} 2 0
FunctionEnd

Function ${PFX}flNext
  Pop $0
  SendMessage $HWNDPARENT 0x408 1 0
FunctionEnd

Function ${PFX}flGo
  Pop $0
  StrCpy $fl_go 1
  SendMessage $HWNDPARENT 0x408 1 0
FunctionEnd

# --- "the app is open" screen
Function ${PFX}flRunningPre
  Call ${PFX}flIsRunning
  StrCmp $R0 1 +2
  Abort
  Call ${PFX}flNewPage
  !insertmacro FL_TEXT 16u 14u -32u 20u "O ${PRODUCT_NAME} está aberto" $fl_fTitle
  !insertmacro FL_TEXT 16u 38u -32u 14u "Ele vai fechar para continuar." $fl_fBody
  !insertmacro FL_BUTTON -184u -28u 80u 16u "Cancelar" ${PFX}flQuit
  !insertmacro FL_BUTTON -96u -28u 80u 16u "Fechar e continuar" ${PFX}flNext
  ${NSD_SetFocus} $0
  nsDialogs::Show
FunctionEnd

Function ${PFX}flRunningLeave
  Push 5
  Call ${PFX}flFrame
FunctionEnd

# --- confirmation screen (Clean install / Uninstall)
Function ${PFX}flConfirmLists
  ${If} $fl_mode == "clean"
    StrCpy $R0 "•  Ajustes e canais$\r$\n•  Login das redes$\r$\n•  Histórico e registros$\r$\n•  Iniciar com o Windows"
    StrCpy $R1 "•  Seus arquivos$\r$\n•  Outros apps"
  ${ElseIf} $fl_delData == 1
    StrCpy $R0 "•  O programa e os atalhos$\r$\n•  Iniciar com o Windows$\r$\n•  Ajustes, canais e login$\r$\n•  Histórico e registros"
    StrCpy $R1 "•  Seus arquivos$\r$\n•  Outros apps"
  ${Else}
    StrCpy $R0 "•  O programa e os atalhos$\r$\n•  Iniciar com o Windows"
    StrCpy $R1 "•  Ajustes, canais e login$\r$\n•  Histórico e registros$\r$\n•  Seus arquivos e outros apps"
  ${EndIf}
  SendMessage $fl_lblGo ${WM_SETTEXT} 0 "STR:$R0"
  SendMessage $fl_lblStay ${WM_SETTEXT} 0 "STR:$R1"
FunctionEnd

Function ${PFX}flToggle
  Pop $0
  ${NSD_GetState} $fl_chk $R0
  ${If} $R0 == ${BST_CHECKED}
    StrCpy $fl_delData 1
  ${Else}
    StrCpy $fl_delData 0
  ${EndIf}
  Call ${PFX}flConfirmLists
FunctionEnd

Function ${PFX}flConfirmPre
  ${If} $fl_mode != "clean"
  ${AndIf} $fl_mode != "uninstall"
    Abort
  ${EndIf}
  Call ${PFX}flNewPage
  ${If} $fl_mode == "clean"
    !insertmacro FL_TEXT 16u 14u -32u 20u "Instalação limpa" $fl_fTitle
  ${Else}
    !insertmacro FL_TEXT 16u 14u -32u 20u "Desinstalar o ${PRODUCT_NAME}" $fl_fTitle
  ${EndIf}
  !insertmacro FL_TEXT 16u 44u 140u 12u "Sai" $fl_fSmall
  SetCtlColors $0 0xC42B1C 0xFFFFFF
  !insertmacro FL_TEXT 170u 44u 140u 12u "Fica" $fl_fSmall
  SetCtlColors $0 0x0F7B0F 0xFFFFFF
  !insertmacro FL_TEXT 16u 58u 150u 60u "" $fl_fBody
  StrCpy $fl_lblGo $0
  !insertmacro FL_TEXT 170u 58u 150u 60u "" $fl_fBody
  StrCpy $fl_lblStay $0
  ${If} $fl_mode == "uninstall"
    ${NSD_CreateCheckbox} 16u 128u -32u 14u "Apagar também meus ajustes e login"
    Pop $fl_chk
    SendMessage $fl_chk ${WM_SETFONT} $fl_fBody 1
    SetCtlColors $fl_chk 0x1B1B1B 0xFFFFFF
    ${If} $fl_delData == 1
      ${NSD_Check} $fl_chk
    ${EndIf}
    ${NSD_OnClick} $fl_chk ${PFX}flToggle
  ${EndIf}
  Call ${PFX}flConfirmLists
  ${If} $fl_mode == "clean"
    !insertmacro FL_RED -112u -28u 96u 16u "Apagar e instalar" ${PFX}flGo
  ${Else}
    !insertmacro FL_RED -112u -28u 96u 16u "Desinstalar" ${PFX}flGo
  ${EndIf}
  !insertmacro FL_BUTTON -200u -28u 80u 16u "Cancelar" ${PFX}flConfirmCancel
  ${NSD_SetFocus} $0
  nsDialogs::Show
FunctionEnd

Function ${PFX}flConfirmLeave
  ${If} $fl_go != 1
    Abort                       ; Enter não confirma: só o botão vermelho
  ${EndIf}
  Push 5
  Call ${PFX}flFrame
FunctionEnd

!macroend

# Items in the data folder ($R9). Files from Flare (src/core/store.js, src/main.js) and from Electron/Chromium.
!macro FL_DATA_ITEM PFX NAME
  Push "$R9\${NAME}"
  Call ${PFX}flRemove
!macroend
!macro FL_DATA_ITEMS PFX
  !insertmacro FL_DATA_ITEM "${PFX}" "avisante.json"
  !insertmacro FL_DATA_ITEM "${PFX}" "avisante-estado.json"
  !insertmacro FL_DATA_ITEM "${PFX}" "avisante-chaves.json"
  !insertmacro FL_DATA_ITEM "${PFX}" "avisante.json.corrompido"
  !insertmacro FL_DATA_ITEM "${PFX}" "avisante.log"
  !insertmacro FL_DATA_ITEM "${PFX}" "avisante.log.old"
  !insertmacro FL_DATA_ITEM "${PFX}" "som-do-aviso"
  !insertmacro FL_DATA_ITEM "${PFX}" "config.json"
  !insertmacro FL_DATA_ITEM "${PFX}" "state.json"
  !insertmacro FL_DATA_ITEM "${PFX}" "vgen-notifier.log"
  !insertmacro FL_DATA_ITEM "${PFX}" "Local State"
  !insertmacro FL_DATA_ITEM "${PFX}" "chave-dos-logins.json"
  !insertmacro FL_DATA_ITEM "${PFX}" "logins-cifrados.json"
  !insertmacro FL_DATA_ITEM "${PFX}" "logins-reserva.bin"
  !insertmacro FL_DATA_ITEM "${PFX}" "Preferences"
  !insertmacro FL_DATA_ITEM "${PFX}" "lockfile"
  !insertmacro FL_DATA_ITEM "${PFX}" "DIPS"
  !insertmacro FL_DATA_ITEM "${PFX}" "DIPS-wal"
  !insertmacro FL_DATA_ITEM "${PFX}" "DIPS-journal"
  !insertmacro FL_DATA_ITEM "${PFX}" "Cookies"
  !insertmacro FL_DATA_ITEM "${PFX}" "Cookies-journal"
  !insertmacro FL_DATA_ITEM "${PFX}" "Network Persistent State"
  !insertmacro FL_DATA_ITEM "${PFX}" "TransportSecurity"
  !insertmacro FL_DATA_ITEM "${PFX}" "Trust Tokens"
  !insertmacro FL_DATA_ITEM "${PFX}" "Trust Tokens-journal"
  !insertmacro FL_DATA_ITEM "${PFX}" "SharedStorage"
  !insertmacro FL_DATA_ITEM "${PFX}" "SharedStorage-wal"
  !insertmacro FL_DATA_ITEM "${PFX}" "QuotaManager"
  !insertmacro FL_DATA_ITEM "${PFX}" "QuotaManager-journal"
  !insertmacro FL_DATA_ITEM "${PFX}" "MediaDeviceSalts"
  !insertmacro FL_DATA_ITEM "${PFX}" "MediaDeviceSalts-journal"
  !insertmacro FL_DATA_ITEM "${PFX}" "first_party_sets.db"
  !insertmacro FL_DATA_ITEM "${PFX}" "first_party_sets.db-journal"
  !insertmacro FL_DATA_ITEM "${PFX}" "declarative_performance_observer.db"
  !insertmacro FL_DATA_ITEM "${PFX}" "declarative_performance_observer.db-journal"
  !insertmacro FL_DATA_ITEM "${PFX}" "Partitions"
  !insertmacro FL_DATA_ITEM "${PFX}" "Network"
  !insertmacro FL_DATA_ITEM "${PFX}" "Local Storage"
  !insertmacro FL_DATA_ITEM "${PFX}" "Session Storage"
  !insertmacro FL_DATA_ITEM "${PFX}" "IndexedDB"
  !insertmacro FL_DATA_ITEM "${PFX}" "Service Worker"
  !insertmacro FL_DATA_ITEM "${PFX}" "WebStorage"
  !insertmacro FL_DATA_ITEM "${PFX}" "databases"
  !insertmacro FL_DATA_ITEM "${PFX}" "blob_storage"
  !insertmacro FL_DATA_ITEM "${PFX}" "shared_proto_db"
  !insertmacro FL_DATA_ITEM "${PFX}" "Shared Dictionary"
  !insertmacro FL_DATA_ITEM "${PFX}" "backup"
  !insertmacro FL_DATA_ITEM "${PFX}" "Cache"
  !insertmacro FL_DATA_ITEM "${PFX}" "Code Cache"
  !insertmacro FL_DATA_ITEM "${PFX}" "GPUCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "GPUPersistentCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "DawnGraphiteCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "DawnWebGPUCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "GrShaderCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "ShaderCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "Extension State"
  !insertmacro FL_DATA_ITEM "${PFX}" "Extension State"
  !insertmacro FL_DATA_ITEM "${PFX}" "VideoDecodeStats"
  !insertmacro FL_DATA_ITEM "${PFX}" "Dictionaries"
  !insertmacro FL_DATA_ITEM "${PFX}" "Crashpad"
  !insertmacro FL_DATA_ITEM "${PFX}" "Cache"
  !insertmacro FL_DATA_ITEM "${PFX}" "Code Cache"
  !insertmacro FL_DATA_ITEM "${PFX}" "GPUCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "GPUPersistentCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "DawnCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "DawnGraphiteCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "DawnWebGPUCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "GraphiteDawnCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "GrShaderCache"
  !insertmacro FL_DATA_ITEM "${PFX}" "ShaderCache"
!macroend

# ---------------------------------------------------------------- installer

!ifndef BUILD_UNINSTALLER

# Runs before electron-builder's install section (index 0; theirs is 1, checked in customInstall).
Section "-flare"
  SetAutoClose true
  Call flPreSection
SectionEnd

!macro customInit
  Call flRecover
  Call flUiInit
!macroend

# Always current user only (user folder, no administrator): skips the scope page.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customCheckAppRunning
  Call flPrepareInstall
!macroend

!macro customUnInstallCheck
  ${If} $fl_backup != ""
    ClearErrors                 ; a versão anterior foi guardada de lado; o desinstalador antigo não roda
  ${ElseIf} ${Errors}
    DetailPrint `Uninstall was not successful. Not able to launch uninstaller!`
  ${ElseIf} $R0 != 0
    ${If} $fl_tela == 1
      StrCpy $fl_errCode "velho"
      StrCpy $fl_errInfo "$R0"
      Call flUiFail
    ${Else}
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0" /SD IDOK
    ${EndIf}
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend

!macro customInstall
  !if ${INSTALL_SECTION_ID} != 1
    !error "installer.nsh: a seção do Flare precisa vir antes da seção de instalação"
  !endif
  Call flFinishInstall
!macroend

!macro customWelcomePage
  !insertmacro FL_SHARED ""

  # Interrupted installation (e.g. Cancel midway): restores the saved version.
  # Before deleting the half-installed folder, close the app running from it; if it didn't close, touch nothing (the saved copy stays).
  Function flRecover
    ${If} ${FileExists} "$INSTDIR.anterior\${FL_MARK}"
      SetOutPath "$TEMP"
      Call flCloseApp
      ${If} $R0 == 1
        Return
      ${EndIf}
      ${If} ${FileExists} "$INSTDIR\*.*"
        Push "$INSTDIR"
        Call flPathOk
        ${If} $R0 == 1
          Push "$INSTDIR"
          Call flRemove
        ${EndIf}
      ${EndIf}
      ClearErrors
      Rename "$INSTDIR.anterior" "$INSTDIR"
      ${IfNot} ${Errors}
        Delete "$INSTDIR\${FL_MARK}"
      ${EndIf}
    ${EndIf}
  FunctionEnd

  Function flPreSection
    ${If} $fl_mode == "uninstall"
      Call flDoUninstall
    ${ElseIf} $fl_mode == "clean"
      Call flCloseApp
      ${If} $R0 == 1
        Call flCantClose
      ${EndIf}
      !insertmacro FL_STEP "" "apagar"
      Call flWipeData
      Call flDropRun
    ${EndIf}
  FunctionEnd

  # Before any change: close the app and keep the installed version next to it ("<folder>.anterior").
  # The app could not be closed: warn (on the dark screen or in a box) and leave without changing anything.
  Function flCantClose
    ${If} $fl_tela == 1
      StrCpy $fl_errCode "fechar"
      Call flUiFail
    ${Else}
      MessageBox MB_OK|MB_ICONSTOP "Não deu para fechar o ${PRODUCT_NAME}. Feche ele e tente de novo." /SD IDOK
    ${EndIf}
    SetErrorLevel 2
    Quit
  FunctionEnd

  Function flPrepareInstall
    Call flCloseApp
    ${If} $R0 == 1
      Call flCantClose
    ${EndIf}
    !insertmacro FL_STEP "" "copiar"
    StrCpy $fl_backup ""
    StrCpy $fl_wasInstalled 0
    StrCpy $fl_hadDesktop 0
    ${IfNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      Return
    ${EndIf}
    StrCpy $fl_wasInstalled 1
    ${If} ${FileExists} "$oldDesktopLink"
      StrCpy $fl_hadDesktop 1
    ${EndIf}
    ReadRegStr $fl_instVer SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
    Push "$INSTDIR"
    Call flPathOk
    ${If} $R0 != 1
      Return
    ${EndIf}
    # "<folder>.anterior" already exists: either it isn't ours, or it is the copy flRecover could not put back.
    # In both cases it stays as it is and the installation continues without a new copy.
    ${If} ${FileExists} "$INSTDIR.anterior\*.*"
      DetailPrint "Já existe $INSTDIR.anterior: fica como está."
      Return
    ${EndIf}
    SetOutPath "$PLUGINSDIR"
    StrCpy $R2 0
    fl_try:
      ClearErrors
      Rename "$INSTDIR" "$INSTDIR.anterior"
      ${IfNot} ${Errors}
        StrCpy $fl_backup "$INSTDIR.anterior"
        FileOpen $R3 "$fl_backup\${FL_MARK}" w
        FileWrite $R3 "$fl_instVer"
        FileClose $R3
        Return
      ${EndIf}
      IntOp $R2 $R2 + 1
      Sleep 1000
      IntCmp $R2 5 0 fl_try
    DetailPrint "Pasta em uso: instalando por cima, sem cópia da versão anterior."
  FunctionEnd

  Function flFinishInstall
    StrCpy $fl_error ""
    !ifdef FLARE_TESTE
      ReadEnvStr $R0 FLARE_TESTE_FALHAR
      ${If} $R0 == "1"
        Delete "$INSTDIR\resources\app.asar"
      ${EndIf}
    !endif
    ${IfNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      StrCpy $fl_error "Faltou o arquivo ${APP_EXECUTABLE_FILENAME}."
      StrCpy $fl_errInfo "${APP_EXECUTABLE_FILENAME}"
    ${ElseIfNot} ${FileExists} "$INSTDIR\resources\app.asar"
      StrCpy $fl_error "Faltou o arquivo resources\app.asar."
      StrCpy $fl_errInfo "resources\app.asar"
    ${ElseIfNot} ${FileExists} "$INSTDIR\resources.pak"
      StrCpy $fl_error "Faltou o arquivo resources.pak."
      StrCpy $fl_errInfo "resources.pak"
    ${ElseIfNot} ${FileExists} "$INSTDIR\icudtl.dat"
      StrCpy $fl_error "Faltou o arquivo icudtl.dat."
      StrCpy $fl_errInfo "icudtl.dat"
    ${ElseIfNot} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
      StrCpy $fl_error "Faltou o desinstalador."
      StrCpy $fl_errInfo "${UNINSTALL_FILENAME}"
    ${EndIf}
    ${If} $fl_error != ""
      StrCpy $fl_errCode "arquivo"
      Call flRollback
      Return
    ${EndIf}
    ${If} $fl_backup != ""
      Delete "$fl_backup\${FL_MARK}"
      Push "$fl_backup"
      Call flRemove
    ${EndIf}
    # "Installed apps": publisher, and "Modify" opens this screen (installer copy kept by electron-builder)
    WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" Publisher "${FLARE_PUBLISHER}"
    !ifdef APP_INSTALLER_STORE_FILE
      ${If} ${FileExists} "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
        WriteRegDWORD SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" NoModify 0
        WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" ModifyPath '"$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"'
      ${EndIf}
    !endif
    # if the user deleted the desktop shortcut, updating or repairing doesn't create another
    ${If} $fl_wasInstalled == 1
    ${AndIf} $fl_hadDesktop == 0
    ${AndIf} $fl_mode != "clean"
      WinShell::UninstShortcut "$newDesktopLink"
      Delete "$newDesktopLink"
    ${EndIf}
  FunctionEnd

  # Failed: remove the partial files and put the previous version back.
  Function flRollback
    DetailPrint "Falhou: $fl_error"
    SetOutPath "$PLUGINSDIR"
    ${If} $fl_backup != ""
      Push "$INSTDIR"
      Call flPathOk
      ${If} $R0 == 1
        Push "$INSTDIR"
        Call flRemove
      ${EndIf}
      ClearErrors
      Rename "$fl_backup" "$INSTDIR"
      ${If} ${Errors}
        StrCpy $fl_error "$fl_error$\r$\nA versão anterior ficou em $fl_backup."
        StrCpy $fl_depois "guardada"
        StrCpy $fl_extra "$fl_backup"
      ${Else}
        Delete "$INSTDIR\${FL_MARK}"
        WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" DisplayVersion "$fl_instVer"
        WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" Publisher "${FLARE_PUBLISHER}"
        StrCpy $fl_error "$fl_error$\r$\nA versão $fl_instVer continua instalada."
        StrCpy $fl_depois "voltou"
        StrCpy $fl_extra "$fl_instVer"
      ${EndIf}
    ${Else}
      StrCpy $fl_error "$fl_error$\r$\nBaixe o instalador de novo."
      StrCpy $fl_depois "baixe"
    ${EndIf}
    CreateDirectory "$TEMP\${FLARE_TEMP_DIRNAME}"
    FileOpen $R3 "$TEMP\${FLARE_TEMP_DIRNAME}\instalacao.txt" w
    FileWriteWord $R3 0xFEFF
    FileWriteUTF16LE $R3 "${VERSION}: $fl_error"
    FileClose $R3
    ${If} ${Silent}
    ${AndIf} $fl_tela != 1                ; a tela escura mostra o erro no fim (.onInstSuccess)
      ${If} ${isForceRun}
      ${AndIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
        Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --hidden'
      ${EndIf}
      SetErrorLevel 2
      Quit
    ${EndIf}
  FunctionEnd

  # Uninstall from the installer screen: runs the installed uninstaller (silent, keeps data) and finishes the job.
  Function flDoUninstall
    Call flCloseApp
    ${If} $R0 == 1
      StrCpy $fl_error "O ${PRODUCT_NAME} não fechou. Feche ele e tente de novo."
      StrCpy $fl_errCode "fechar"
      Return
    ${EndIf}
    DetailPrint "Desinstalando..."
    !insertmacro FL_STEP "" "remover"
    ReadRegStr $R0 SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" UninstallString
    StrCpy $R1 $R0 1
    ${If} $R1 == '"'
      StrCpy $R0 $R0 "" 1
      ${WordFind} $R0 '"' "+1" $R0
    ${EndIf}
    ${If} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
      StrCpy $R0 "$INSTDIR\${UNINSTALL_FILENAME}"
    ${EndIf}
    ${If} ${FileExists} "$R0"
      CopyFiles /SILENT "$R0" "$PLUGINSDIR\desinstalar.exe"
      ExecWait '"$PLUGINSDIR\desinstalar.exe" /S /currentuser _?=$INSTDIR' $R2
    ${EndIf}
    # leftovers (missing or old uninstaller)
    SetOutPath "$PLUGINSDIR"
    ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      Push "$INSTDIR"
      Call flPathOk
      ${If} $R0 == 1
        Push "$INSTDIR"
        Call flRemove
      ${EndIf}
    ${EndIf}
    ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      StrCpy $fl_error "Alguns arquivos não saíram de $INSTDIR."
      StrCpy $fl_errCode "sobrou"
      StrCpy $fl_errInfo "$INSTDIR"
    ${Else}
      !insertmacro setLinkVars
      ${If} ${FileExists} "$oldDesktopLink"
        WinShell::UninstShortcut "$oldDesktopLink"
        Delete "$oldDesktopLink"
      ${EndIf}
      ${If} ${FileExists} "$oldStartMenuLink"
        WinShell::UninstShortcut "$oldStartMenuLink"
        Delete "$oldStartMenuLink"
      ${EndIf}
      DeleteRegKey SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}"
      !ifdef UNINSTALL_REGISTRY_KEY_2
        DeleteRegKey SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY_2}"
      !endif
      DeleteRegKey SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}"
    ${EndIf}
    Call flDropRun
    Call flDropCaches
    ${If} $fl_delData == 1
      Call flWipeData
    ${EndIf}
  FunctionEnd

  Function flApplyMode
    SectionGetFlags 1 $R0
    ${If} $fl_mode == "uninstall"
      IntOp $R0 $R0 & 0xFFFFFFFE
    ${Else}
      IntOp $R0 $R0 | ${SF_SELECTED}
    ${EndIf}
    SectionSetFlags 1 $R0
  FunctionEnd

  # --- start screen
  Function flPick
    Pop $0
    ${If} $0 == $R7
      StrCpy $fl_mode "clean"
    ${ElseIf} $0 == $R8
      StrCpy $fl_mode "uninstall"
    ${Else}
      StrCpy $fl_mode "repair"
    ${EndIf}
    SendMessage $HWNDPARENT 0x408 1 0
  FunctionEnd

  Function flHomePre
    StrCpy $fl_mode ""
    StrCpy $fl_delData 0
    StrCpy $fl_instVer ""
    ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ReadRegStr $fl_instVer SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
      StrCmp $fl_instVer "" 0 +2
      StrCpy $fl_instVer " "
    ${EndIf}
    Call flNewPage
    System::Call 'kernel32::GetModuleHandleW(p 0)p.r4'
    ${If} $fl_instVer == ""
      # first installation: icon, name, one sentence and "Install"
      IntOp $5 $2 - 64
      IntOp $5 $5 / 2
      ${NSD_CreateIcon} $5 34u 64 64 ""
      Pop $0
      SetCtlColors $0 0x1B1B1B 0xFFFFFF
      System::Call 'user32::LoadImageW(p r4, p 103, i 1, i 64, i 64, i 0)p.r6'
      SendMessage $0 ${STM_SETICON} $6 0
      CreateFont $R0 "Segoe UI" 22 700
      ${NSD_CreateLabel} 0 96u 100% 28u "${PRODUCT_NAME}"
      Pop $0
      SendMessage $0 ${WM_SETFONT} $R0 1
      SetCtlColors $0 0x1B1B1B 0xFFFFFF
      System::Call 'user32::SetWindowLongW(p r0, i -16, i 0x50000001)'
      ${NSD_CreateLabel} 0 126u 100% 14u "${FLARE_SENTENCE}"
      Pop $0
      SendMessage $0 ${WM_SETFONT} $fl_fBody 1
      SetCtlColors $0 0x5A5A5A 0xFFFFFF
      System::Call 'user32::SetWindowLongW(p r0, i -16, i 0x50000001)'
      !insertmacro FL_BUTTON -184u -28u 80u 16u "Cancelar" flQuit
      !insertmacro FL_BUTTON -96u -28u 80u 16u "Instalar" flNext
      ${NSD_SetFocus} $0
    ${Else}
      ${NSD_CreateIcon} 16u 14u 32 32 ""
      Pop $0
      SetCtlColors $0 0x1B1B1B 0xFFFFFF
      System::Call 'user32::LoadImageW(p r4, p 103, i 1, i 32, i 32, i 0)p.r6'
      SendMessage $0 ${STM_SETICON} $6 0
      ${If} $fl_instVer == " "
        !insertmacro FL_TEXT 42u 16u -58u 20u "${PRODUCT_NAME} está instalado" $fl_fTitle
        StrCpy $R6 "Reparar"
      ${Else}
        !insertmacro FL_TEXT 42u 16u -58u 20u "${PRODUCT_NAME} $fl_instVer está instalado" $fl_fTitle
        ${VersionCompare} "$fl_instVer" "${VERSION}" $R0
        ${If} $R0 == 0
          StrCpy $R6 "Reparar"
        ${ElseIf} $R0 == 2
          StrCpy $R6 "Atualizar para ${VERSION}"
        ${Else}
          StrCpy $R6 "Instalar a versão ${VERSION}"
        ${EndIf}
      ${EndIf}
      !insertmacro FL_CARD 0x0F 46u "$R6" "Mantém seus ajustes e login." flPick
      StrCpy $R9 $0
      !insertmacro FL_CARD 0x0E 84u "Instalação limpa" "Apaga ajustes, login e dados. Instala do zero." flPick
      StrCpy $R7 $0
      !insertmacro FL_CARD 0x0E 122u "Desinstalar" "Tira o ${PRODUCT_NAME} deste computador." flPick
      StrCpy $R8 $0
      !insertmacro FL_BUTTON -96u -28u 80u 16u "Cancelar" flQuit
      ${NSD_SetFocus} $R9
    ${EndIf}
    nsDialogs::Show
  FunctionEnd

  Function flHomeLeave
    ${If} $fl_mode == ""
      ${If} $fl_instVer == ""
        StrCpy $fl_mode "install"
      ${Else}
        StrCpy $fl_mode "repair"
      ${EndIf}
    ${EndIf}
    Call flApplyMode
    Push 5
    Call flFrame
  FunctionEnd

  Function flConfirmCancel
    Pop $0
    SendMessage $HWNDPARENT 0x408 -1 0
  FunctionEnd

  # --- dark screen: before any change, extracts the app to a temporary folder and opens "Flare.exe --setup".
  # Choice made: the installer goes on silently through the same path as the old screens, reporting progress to the screen.
  # Closed without choosing: leaves without changes. Screen didn't open: old screens (nsDialogs).
  Function flUiInit
    StrCpy $fl_tela 0
    StrCpy $fl_lang ""
    StrCpy $fl_uiProc ""
    ${If} ${Silent}
    ${OrIf} ${isUpdated}
      Return
    ${EndIf}
    !ifdef APP_64
    !ifndef ZIP_COMPRESSION
      ${IfNot} ${RunningX64}
        Return
      ${EndIf}
      StrCpy $fl_uiScreen "instalar"
      StrCpy $fl_uiVer ""
      StrCpy $fl_uiKind ""
      ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
        StrCpy $fl_uiScreen "gerenciar"
        StrCpy $fl_uiKind "reparar"
        ReadRegStr $fl_uiVer SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
        ${If} $fl_uiVer != ""
          ${VersionCompare} "$fl_uiVer" "${VERSION}" $R0
          ${If} $R0 == 2
            StrCpy $fl_uiKind "atualizar"
          ${ElseIf} $R0 == 1
            StrCpy $fl_uiKind "outra"
          ${EndIf}
        ${EndIf}
      ${EndIf}
      InitPluginsDir
      StrCpy $fl_uiDir "$PLUGINSDIR\tela"
      CreateDirectory "$fl_uiDir\app"
      # the same package the install section uses (NSIS stores the bytes only once)
      !ifdef COMPRESS
        SetCompress off
      !endif
      File /oname=$PLUGINSDIR\app-64.${COMPRESSION_METHOD} "${APP_64}"
      !ifdef COMPRESS
        SetCompress "${COMPRESS}"
      !endif
      SetOutPath "$fl_uiDir\app"
      Nsis7z::Extract "$PLUGINSDIR\app-64.${COMPRESSION_METHOD}"
      SetOutPath "$PLUGINSDIR"
      !ifdef FLARE_TESTE
        ReadEnvStr $R0 FLARE_TESTE_SEM_TELA
        ${If} $R0 == "1"
          Delete "$fl_uiDir\app\${APP_EXECUTABLE_FILENAME}"
        ${EndIf}
      !endif
      ${IfNot} ${FileExists} "$fl_uiDir\app\${APP_EXECUTABLE_FILENAME}"
        Return
      ${EndIf}
      Call flUiLaunch
      ${If} $R0 != 1
        SetOutPath "$PLUGINSDIR"
        Return
      ${EndIf}
      Call flUiWaitChoice
      ${If} $R0 == ""
        Call flUiWaitExit
        SetOutPath "$PLUGINSDIR"
        ${If} $fl_uiScreen == "instalar"
          RMDir "$INSTDIR"              ; a pasta vazia que o modelo criou ao começar (só se estiver vazia)
        ${EndIf}
        Quit
      ${EndIf}
      StrCpy $fl_mode $R0
      StrCpy $fl_delData $R1
      StrCpy $fl_lang $R4
      ${If} $fl_mode != "uninstall"
        StrCpy $fl_delData 0
      ${EndIf}
      StrCpy $fl_instVer $fl_uiVer
      Call flApplyMode
      StrCpy $fl_tela 1
      StrCpy $fl_uiPhase "trabalho"
      Call flUiWrite
      SetOutPath "$PLUGINSDIR"
      SetSilent silent
    !endif
    !endif
  FunctionEnd

  # End with the dark screen: shows "done" or the error, waits for the window to close and opens the app.
  Function .onInstSuccess
    ${If} $fl_tela == 1
      StrCpy $fl_uiStep ""
      ${If} $fl_error == ""
        StrCpy $fl_uiPhase "feito"
        Call flUiWrite
      ${Else}
        Call flUiFail
        SetErrorLevel 2
      ${EndIf}
      Call flUiWaitExit
      ${If} $fl_error == ""
      ${AndIf} $fl_mode != "uninstall"
        ${If} $fl_lang != ""
          ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "--lang=$fl_lang"
        ${Else}
          ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
        ${EndIf}
      ${EndIf}
    ${EndIf}
  FunctionEnd

  Function .onInstFailed
    ${If} $fl_tela == 1
      Call flUiFail
    ${EndIf}
  FunctionEnd

  Page custom flHomePre flHomeLeave
  Page custom flConfirmPre flConfirmLeave
  Page custom flRunningPre flRunningLeave
!macroend

# Progress bar: correct title when "Uninstall" was picked on the start screen.
!macro customPageAfterChangeDir
  Function flInstShow
    ${If} $fl_mode == "uninstall"
      !insertmacro MUI_HEADER_TEXT "Desinstalando" "Aguarde um pouco."
    ${Else}
      !insertmacro MUI_HEADER_TEXT "Instalando" "Aguarde um pouco."
    ${EndIf}
  FunctionEnd
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW flInstShow
!macroend

# End: success opens the app and closes the installer; uninstall or failure shows a short screen.
!macro customFinishPage
  Function flDonePre
    ${If} $fl_mode != "uninstall"
    ${AndIf} $fl_error == ""
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
      Abort
    ${EndIf}
    Call flNewPage
    ${If} $fl_error != ""
      ${If} $fl_mode == "uninstall"
        !insertmacro FL_TEXT 16u 14u -32u 20u "Não deu para desinstalar" $fl_fTitle
      ${Else}
        !insertmacro FL_TEXT 16u 14u -32u 20u "Não deu para instalar" $fl_fTitle
      ${EndIf}
      !insertmacro FL_TEXT 16u 40u -32u 60u "$fl_error" $fl_fBody
    ${Else}
      !insertmacro FL_TEXT 16u 14u -32u 20u "${PRODUCT_NAME} desinstalado" $fl_fTitle
      ${If} $fl_delData == 1
        !insertmacro FL_TEXT 16u 40u -32u 14u "Ajustes e login apagados." $fl_fBody
      ${Else}
        !insertmacro FL_TEXT 16u 40u -32u 14u "Seus ajustes ficaram guardados." $fl_fBody
      ${EndIf}
    ${EndIf}
    !insertmacro FL_BUTTON -96u -28u 80u 16u "Fechar" flNext
    ${NSD_SetFocus} $0
    nsDialogs::Show
  FunctionEnd
  Page custom flDonePre
!macroend

!endif

# ---------------------------------------------------------------- uninstaller

!ifdef BUILD_UNINSTALLER

!macro customUnInit
  !insertmacro FL_AFTER
  StrCpy $fl_mode "uninstall"
  StrCpy $fl_delData 0
  StrCpy $fl_error ""
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "--apagar-dados" $R1
  ${IfNot} ${Errors}
    StrCpy $fl_delData 1
  ${EndIf}
  ClearErrors
  ${GetOptions} $R0 "--delete-app-data" $R1
  ${IfNot} ${Errors}
    StrCpy $fl_delData 1
  ${EndIf}
  ${If} ${isUpdated}
    StrCpy $fl_delData 0          ; atualização nunca apaga dados
  ${EndIf}
  Call un.flUiInit
!macroend

!macro customCheckAppRunning
  Call un.flCloseApp
  ${If} $R0 == 1
    MessageBox MB_OK|MB_ICONSTOP "Não deu para fechar o ${PRODUCT_NAME}. Feche ele e tente de novo." /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
!macroend

!macro customUnInstall
  SetAutoClose true
  ${If} $fl_tela == 1                 ; calado por causa da tela escura: o modelo não fechou o app
    Call un.flCloseApp
    ${If} $R0 == 1
      StrCpy $fl_errCode "fechar"
      Call un.flUiFail
      SetErrorLevel 2
      Quit
    ${EndIf}
    !insertmacro FL_STEP "un." "remover"
  ${EndIf}
  ${IfNot} ${isUpdated}
    Call un.flDropRun
    Call un.flDropCaches
    ${If} $fl_delData == 1
      Call un.flWipeData
    ${EndIf}
  ${EndIf}
!macroend

# Replaces the template's RMDir /r: checks the folder and doesn't follow folder links.
!macro customRemoveFiles
  SetOutPath $TEMP
  Call un.flRemoveInstDir
!macroend

!macro customUnWelcomePage
  !insertmacro FL_SHARED "un."

  Function un.flRemoveInstDir
    Push "$INSTDIR"
    Call un.flPathOk
    ${If} $R0 != 1
      DetailPrint "Pasta não conferiu, nada apagado: $INSTDIR"
      Return
    ${EndIf}
    ${IfNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ${AndIfNot} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
    ${AndIfNot} ${FileExists} "$INSTDIR\resources\app.asar"
      DetailPrint "Não parece a pasta do ${PRODUCT_NAME}, nada apagado: $INSTDIR"
      Return
    ${EndIf}
    ${If} ${isUpdated}
      # update through the old template: all or nothing (file in use: deletes nothing)
      ClearErrors
      Rename "$INSTDIR" "$INSTDIR.apagar"
      ${If} ${Errors}
        Abort `Can't rename "$INSTDIR".`
      ${EndIf}
      Push "$INSTDIR.apagar"
      Call un.flRemove
    ${Else}
      Push "$INSTDIR"
      Call un.flRemove
    ${EndIf}
  FunctionEnd

  # --- dark screen (Uninstall in "Installed apps"): copies the installed app to a temporary folder,
  # opens its confirmation and goes on silently. Screen didn't open: old screens.
  Function un.flUiInit
    StrCpy $fl_tela 0
    StrCpy $fl_uiProc ""
    StrCpy $fl_depois ""
    StrCpy $fl_extra ""
    ${If} ${Silent}
    ${OrIf} ${isUpdated}
      Return
    ${EndIf}
    ${IfNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      Return
    ${EndIf}
    InitPluginsDir
    StrCpy $fl_uiDir "$PLUGINSDIR\tela"
    CreateDirectory "$fl_uiDir\app"
    ClearErrors
    CopyFiles /SILENT "$INSTDIR\*.*" "$fl_uiDir\app"
    !ifdef FLARE_TESTE
      ReadEnvStr $R0 FLARE_TESTE_SEM_TELA
      ${If} $R0 == "1"
        Delete "$fl_uiDir\app\${APP_EXECUTABLE_FILENAME}"
      ${EndIf}
    !endif
    ${IfNot} ${FileExists} "$fl_uiDir\app\${APP_EXECUTABLE_FILENAME}"
      SetOutPath "$TEMP"
      Return
    ${EndIf}
    StrCpy $fl_uiScreen "desinstalar"
    StrCpy $fl_uiKind ""
    ReadRegStr $fl_uiVer SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
    Call un.flUiLaunch
    ${If} $R0 != 1
      SetOutPath "$TEMP"
      Return
    ${EndIf}
    Call un.flUiWaitChoice
    ${If} $R0 != "uninstall"
      Call un.flUiWaitExit
      SetOutPath "$TEMP"
      Quit
    ${EndIf}
    StrCpy $fl_delData $R1
    StrCpy $fl_tela 1
    StrCpy $fl_uiPhase "trabalho"
    Call un.flUiWrite
    SetOutPath "$TEMP"
    SetSilent silent
  FunctionEnd

  Function un.onUninstSuccess
    ${If} $fl_tela == 1
      StrCpy $fl_uiStep ""
      ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
        StrCpy $fl_errCode "sobrou"
        StrCpy $fl_errInfo "$INSTDIR"
        Call un.flUiFail
        SetErrorLevel 2
      ${Else}
        StrCpy $fl_uiPhase "feito"
        Call un.flUiWrite
        Call un.flUiWaitExit
      ${EndIf}
    ${EndIf}
  FunctionEnd

  Function un.onUninstFailed
    ${If} $fl_tela == 1
      Call un.flUiFail
    ${EndIf}
  FunctionEnd

  Function un.flConfirmCancel
    Pop $0
    SendMessage $HWNDPARENT ${WM_COMMAND} 2 0
  FunctionEnd

  UninstPage custom un.flConfirmPre un.flConfirmLeave
  UninstPage custom un.flRunningPre un.flRunningLeave
!macroend

!macro customUninstallPage
  Function un.flDonePre
    Call un.flNewPage
    !insertmacro FL_TEXT 16u 14u -32u 20u "${PRODUCT_NAME} desinstalado" $fl_fTitle
    ${If} $fl_delData == 1
      !insertmacro FL_TEXT 16u 40u -32u 14u "Ajustes e login apagados." $fl_fBody
    ${Else}
      !insertmacro FL_TEXT 16u 40u -32u 14u "Seus ajustes ficaram guardados." $fl_fBody
    ${EndIf}
    !insertmacro FL_BUTTON -96u -28u 80u 16u "Fechar" un.flNext
    ${NSD_SetFocus} $0
    nsDialogs::Show
  FunctionEnd
  Function un.flSkip
    Abort
  FunctionEnd
  UninstPage custom un.flDonePre
  !define MUI_PAGE_CUSTOMFUNCTION_PRE un.flSkip
!macroend

!endif
