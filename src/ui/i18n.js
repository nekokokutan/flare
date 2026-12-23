// Flare language: Portuguese or English. The Portuguese text is the key; without a translation, it stays as is.
// Used by the screen (plain script: T, TR and i18n) and by the main process (require).
// T(key, values): text of the screen itself. TR(ready text): translates what was already assembled in Portuguese
// (errors, alert titles), matching the {x} templates. {x|-} drops the leading article ("da Twitch" -> "Twitch").
(function (root) {
  const EN = {
    // ---- primeiro uso: passo a passo dentro do app
    'Escolha um perfil do YouTube, da Twitch ou de outra rede. Quando ele publicar, o Flare avisa na tela ou no Discord.': 'Pick a YouTube, Twitch or other profile. When it posts, Flare lets you know on screen or in Discord.',
    'No Discord, abra Configurações de usuário › Avançado e ligue o Modo desenvolvedor.': 'In Discord, open User Settings › Advanced and turn on Developer Mode.',
    'Clique com o botão direito na pessoa ou no cargo e escolha Copiar ID.': 'Right-click the person or role and choose Copy ID.',
    'Cole o número no campo ID, ao lado do nome.': 'Paste the number in the ID box, next to the name.',
    'Ver com imagens no site do Discord': 'See it with pictures on the Discord site',
    'No Discord, passe o mouse no canal onde os avisos vão aparecer e clique na engrenagem.': 'In Discord, hover the channel where alerts should go and click the gear.',
    'Vá em Integrações › Webhooks › Novo webhook.': 'Go to Integrations › Webhooks › New Webhook.',
    'Clique em Copiar URL do webhook e cole aqui em cima.': 'Click Copy Webhook URL and paste it above.',
    'Ver com imagens': 'See it with pictures',
    // ---- pages and bar
    'Avisos': 'Alerts', 'Na tela': 'On Screen', 'Não perturbe': 'Do Not Disturb', 'Histórico': 'History', 'Contas': 'Accounts', 'Ajustes': 'Settings', 'Seções': 'Sections',
    'Minimizar': 'Minimize', 'Restaurar': 'Restore', 'Maximizar': 'Maximize', 'Fechar': 'Close', 'Voltar': 'Back', 'Cancelar': 'Cancel',
    'versão nova': 'new version', 'problema': 'problem', 'problemas': 'problems',
    'Atualizando…': 'Updating…', 'Atualizar para a {v}': 'Update to {v}', 'Baixando {p}%': 'Downloading {p}%', 'Instalando…': 'Installing…',
    'Último aviso': 'Last alert', 'Último aviso: {a}': 'Last alert: {a}',
    'Pausado': 'Paused', 'aviso precisa de atenção': 'alert needs attention', 'avisos precisam de atenção': 'alerts need attention',
    'Conferindo…': 'Checking…', 'Conferido {a}': 'Checked {a}', 'Iniciando…': 'Starting…', 'Desligado agora': 'Off now',
    'agora': 'just now', 'há {m} min': '{m} min ago', 'hoje às {h}': 'today at {h}', '{d} às {h}': '{d} at {h}', 'Hoje às {h}': 'Today at {h}',
    // ---- alerts
    'Nenhum aviso ainda': 'No alerts yet', 'Novo aviso': 'New alert', 'Retomar': 'Resume', 'Tela': 'Screen', 'Reconectar…': 'Reconnect…', 'Escolher…': 'Choose…', 'Abrir…': 'Open…',
    'Editar {a}': 'Edit {a}', 'Editar…': 'Edit…', 'Avisos de {a}': 'Alerts from {a}', 'Conectado, sem aviso': 'Connected, no alerts', 'Criar aviso': 'Create alert',
    'Este perfil já está na lista.': 'This profile is already on the list.', 'Alterações salvas': 'Changes saved', 'Aviso adicionado': 'Alert added',
    'Remover {a}?': 'Remove {a}?', 'Os avisos deste perfil param de chegar.': 'Alerts from this profile will stop.', 'Remover': 'Remove', 'Remover…': 'Remove…', 'Remover {a}': 'Remove {a}',
    'Minha conta': 'My account', 'App conectado': 'App connected',
    // ---- filter and grouping
    'Filtro': 'Filter', 'Com filtro': 'Filtered', 'Só avisar com': 'Only alert with', 'Nunca avisar com': 'Never alert with', 'ex.: arte, @bia': 'e.g. art, @bia', 'ex.: spoiler, @bot': 'e.g. spoiler, @bot',
    'Juntar avisos parecidos': 'Group similar alerts', '12 curtidas viram um aviso só': '12 likes become a single alert', '12 novidades viram um aviso só': '12 updates become a single alert',
    '12 seguidores viram um aviso só': '12 followers become a single alert', '12 comentários viram um aviso só': '12 comments become a single alert', '12 notificações viram um aviso só': '12 notifications become a single alert',
    '12 publicações viram um aviso só': '12 posts become a single alert',
    '{n} curtidas novas': '{n} new likes', '{n} reposts novos': '{n} new reposts', '{n} curtidas e reposts': '{n} likes and reposts', '{n} comentários novos': '{n} new comments',
    '{n} seguidores novos': '{n} new followers', '{n} inscrições novas': '{n} new subscriptions', '{n} envios de bits': '{n} bits cheers', '{n} raids novas': '{n} new raids', 'novidades': 'updates', // '{n} novidades' would also catch titles like "Muitas novidades"
    '{n} respostas e menções novas': '{n} new replies and mentions', '{n} notificações novas': '{n} new notifications', '{n} pins novos': '{n} new pins', '{n} publicações novas': '{n} new posts', '{n} novidades da loja': '{n} shop updates',
    // ---- on screen
    'Aviso na tela': 'On-screen alert', 'Lugar do aviso': 'Alert position', 'Monitor {n}, ': 'Monitor {n}, ', 'Seguir o monitor em uso': 'Follow the active monitor',
    'Tamanho': 'Size', 'Tamanho do aviso': 'Alert size', 'Duração': 'Duration', 'Duração do aviso': 'Alert duration', 'Até eu fechar': 'Until I close it', 'Notificação do Windows': 'Windows notification',
    'em cima à esquerda': 'top left', 'em cima': 'top', 'em cima à direita': 'top right', 'no meio à esquerda': 'middle left', 'no meio': 'center', 'no meio à direita': 'middle right', 'embaixo à esquerda': 'bottom left', 'embaixo': 'bottom', 'embaixo à direita': 'bottom right',
    'Enviar feedback': 'Send feedback', 'Contar o que achei': 'Tell us what you think',
    'Outro PC': 'Another PC', 'Avisos, canais e ajustes': 'Alerts, channels and settings', 'Importar…': 'Import…', 'Exportar…': 'Export…', 'Importar': 'Import', 'Exportar': 'Export', 'Exportar?': 'Export?',
    'O arquivo leva os links dos seus canais do Discord. Não mande para ninguém.': "The file has your Discord channel links. Don't send it to anyone.", 'Arquivo salvo': 'File saved',
    'Trocar pelos do arquivo?': "Switch to the file's?", '{a} e {b}. Os seus avisos, canais e ajustes de agora saem.': '{a} and {b}. Your current alerts, channels and settings go away.',
    'Trocar': 'Switch', 'perfil': 'profile', 'perfis': 'profiles', 'canal': 'channel', 'canais': 'channels', 'Importado': 'Imported', 'Importado. {n} não entraram.': 'Imported. {n} left out.', 'Este arquivo não é do Flare.': 'This is not a Flare file.', 'Atualize o Flare primeiro.': 'Update Flare first.',
    'Não consegui salvar aí. Escolha outra pasta.': "Couldn't save there. Pick another folder.", 'Não consegui abrir esse arquivo.': "Couldn't open that file.", 'Escolha o arquivo de novo.': 'Pick the file again.',
    'Ana mandou uma mensagem': 'Ana sent you a message', 'Oi! Vi seu trabalho e adorei. Ainda tem vaga?': 'Hi! Love your work. Any slots open?', 'Testar': 'Test',
    'Tema do aviso': 'Alert theme', 'Minimalista': 'Minimal', 'Neon': 'Neon', 'Fofo': 'Cute', 'Pixel': 'Pixel', 'Oi!': 'Hi!',
    'Aparência': 'Appearance', 'Borda do aviso': 'Alert border', 'Nenhuma': 'None', 'Brilho no monitor': 'Screen glow', 'Desligado': 'Off',
    'Cor': 'Color', 'Cor: {a}': 'Color: {a}', 'Da rede': 'Network color', 'Intensidade': 'Intensity', 'Opacidade': 'Opacity', '{a}: {b}': '{a}: {b}',
    'Cor de cada rede': 'Network colors', 'Voltar à cor padrão: {a}': 'Reset color: {a}', 'Padrão': 'Default',
    'Som': 'Sound', 'Ouvir': 'Play', 'Som do aviso': 'Alert sound', 'Nenhum': 'None', 'Volume': 'Volume', 'Do PC…': 'From PC…', 'Esse som não tocou. Use outro arquivo.': "That sound didn't play. Try another file.",
    'Simples': 'Simple', 'Fade': 'Fade', 'Aura': 'Aura', 'Raio': 'Lightning', 'Neve': 'Snow', 'Fogo': 'Fire',
    'Sino': 'Bell', 'Gota': 'Drop', 'Pop': 'Pop', 'Moeda': 'Coin', 'Harpa': 'Harp',
    'Tom': 'Shade', 'Matiz': 'Hue', 'Código da cor': 'Color code',
    // ---- do not disturb
    'Ligado': 'On', 'Ligado agora: OBS ao vivo ou gravando': 'On now: OBS live or recording', 'Ligado agora: horário': 'On now: schedule', 'Ligado agora: jogo ou vídeo em tela cheia': 'On now: full-screen game or video',
    'Ligado agora: app da lista aberto': 'On now: a listed app is open', 'OBS ao vivo ou gravando: só você vê os avisos': 'OBS live or recording: only you see alerts',
    'Domingo': 'Sunday', 'Segunda': 'Monday', 'Terça': 'Tuesday', 'Quarta': 'Wednesday', 'Quinta': 'Thursday', 'Sexta': 'Friday', 'Sábado': 'Saturday',
    'Começa': 'Starts', 'até': 'to', 'Termina': 'Ends', 'Remover horário': 'Remove time', 'Ligar agora': 'Turn on now', 'Nada aparece no PC. O Discord continua.': 'Nothing shows on this PC. Discord still gets alerts.',
    'Ligar o Não perturbe agora': 'Turn on Do Not Disturb now', 'Ligar sozinho': 'Turn on automatically', 'Em jogo ou vídeo em tela cheia': 'During full-screen games or video',
    'Em live ou gravando no OBS': 'When live or recording in OBS', 'Não avisar': "Don't alert", 'Só eu vejo': 'Only I see them', 'Avisar normal': 'Alert as usual',
    'Com certos apps abertos': 'When certain apps are open', 'Em certos horários': 'At certain times', 'Adicionar horário': 'Add time', 'Avisar mesmo assim': 'Alert anyway',
    'Longe do PC': 'Away from the PC', 'Juntar num resumo': 'Combine in one summary', 'Avisar na hora': 'Alert right away', 'Enquanto você esteve fora': 'While you were away', '{n} avisos': '{n} alerts', 'aviso': 'alert', 'avisos': 'alerts', 'Dispensar': 'Dismiss', 'Ver': 'View',
    'Com o PC bloqueado, dormindo ou parado há 5 minutos, os avisos esperam. Quando você voltar, eles aparecem juntos num resumo. Os urgentes aparecem na hora. O Discord recebe sempre.': 'While the PC is locked, asleep or idle for 5 minutes, alerts wait. When you come back, they show together in one summary. Urgent ones show right away. Discord always gets them.',
    'Página Comissões': 'Commissions page', 'Prazos, clientes esperando resposta e vagas de artistas': 'Deadlines, clients waiting for a reply and artist openings', 'Aparece no menu depois de conectar o VGen, em Contas': 'Shows in the menu after you connect VGen, in Accounts',
    'Guardado': 'Saved', 'Os logins ficam só neste PC, criptografados. A exceção é o Telegram, que guarda o login sem criptografia.': 'Logins stay on this PC only, encrypted. The exception is Telegram, which keeps its login unencrypted.',
    'Normal': 'Normal', 'Urgente': 'Urgent', 'Só no histórico': 'History only', 'só no histórico': 'history only', 'Prioridade de {a}': 'Priority of {a}', 'Em jogo ou no Não perturbe, espera.': 'Waits during games or Do Not Disturb.', 'Aparece mesmo em jogo ou no Não perturbe.': 'Shows even in games or Do Not Disturb.', 'Não aparece na tela nem no Discord.': "Doesn't show on screen or on Discord.", 'Chega no Discord na hora.': 'Reaches Discord right away.', 'Estes avisos vão só para o histórico.': 'These alerts go to the history only.',
    'Procurando…': 'Looking…', 'Nenhum outro app aberto.': 'No other apps open.', 'Outro app…': 'Other app…',
    // ---- history
    'Nada enviado ainda': 'Nothing sent yet', 'Entregue': 'Delivered', 'Na fila': 'Queued', 'Não chegou': 'Not delivered', 'Teste': 'Test', 'para {a}': 'to {a}', 'na tela': 'on screen',
    // ---- accounts
    'Conectado': 'Connected', 'Reconectar': 'Reconnect', 'Conectar': 'Connect', 'Canais do Discord': 'Discord channels', 'Adicionar canal': 'Add channel',
    'Avisar quando uma conta desconectar': 'Alert when an account disconnects', 'Canal': 'Channel', 'Canal de {a}': 'Channel for {a}', 'Canal do aviso de conta': 'Account alert channel', 'O mesmo dos avisos': 'Same as alerts',
    'Marcar': 'Mention', 'conta desconectada': 'disconnected account', 'Enviar teste': 'Send test', 'Ninguém': 'No one', 'Marcar em {a}': 'Mention in {a}', 'Novo canal…': 'New channel…',
    'Esta conta desconectou.': 'This account disconnected.', 'Desconectar…': 'Disconnect…', 'Continuar': 'Continue', 'Pronto': 'Done',
    'Entrar {a}': 'Sign in to {a}', 'Entrar {a}…': 'Sign in to {a}…', 'Entrou {a}': 'Signed in to {a}', 'Abrir {a}…': 'Open {a}…', 'Conectar {a}': 'Connect {a}', 'Pegar a chave no Kick…': 'Get the key on Kick…',
    'Desconectar {a}?': 'Disconnect {a}?', 'Os avisos que dependem desta conta param até você reconectar.': 'Alerts that need this account stop until you reconnect.', 'Desconectar': 'Disconnect',
    // ---- settings
    'Pausar avisos': 'Pause alerts', 'Iniciar com o Windows': 'Start with Windows', 'Idioma': 'Language', 'No Discord': 'On Discord', 'Conferir a cada': 'Check every', 'Redes e sites': 'Networks and sites',
    'Frequência das redes': 'Network check interval', 'Frequência do VGen': 'VGen check interval', '{m} min': '{m} min', 'Atualização': 'Updates', 'Atualizar sozinho': 'Update automatically',
    'Versão': 'Version', ', a {v} já saiu': ', {v} is out', 'Ver…': 'View…', 'Buscar atualizações': 'Check for updates', 'Sobre': 'About', 'Criado por nekokokutan': 'Made by nekokokutan',
    'Grátis, com código visível para conferir': 'Free, source available', 'O que mudou': "What's new", 'Pasta de dados': 'Data folder', 'Sair do Flare': 'Quit Flare', 'Você já tem a versão mais nova': "You're up to date",
    'Nome da rede': 'Network name', 'Nome': 'Name', 'Foto': 'Photo', 'Foto atual': 'Current photo', 'Prévia no Discord': 'Discord preview',
    'Novo vídeo no canal': 'New video on the channel', 'Assista agora.': 'Watch now.', 'Ver mais': 'See more', 'Novidade': 'Update',
    'Foto trocada no Discord': 'Photo updated on Discord',
    // ---- sheets
    'Link': 'Link', 'Cole um link ou escolha abaixo': 'Paste a link or choose below', 'Buscando…': 'Searching…', 'Endereço do site': 'Site address', 'Perfil': 'Profile',
    'Um canal para cada tipo': 'One channel per type', 'Na tela do PC': 'On this PC', 'Lugar e aparência': 'Position and look', 'Ajustar…': 'Adjust…', 'Som deste aviso': 'Sound for this alert',
    'O mesmo de todos': 'Same as all', 'Onde avisar': 'Where to alert', 'O que avisar': 'What to alert', 'Avisar mesmo em jogo ou no Não perturbe': 'Alert even in games or Do Not Disturb', 'Salvar': 'Save', 'Adicionar': 'Add',
    'Cargo': 'Role', 'ID': 'ID', 'Pessoa ou cargo': 'Person or role', 'Pessoa': 'Person', 'Quem marcar': 'Who to mention', 'Nome ou ID': 'Name or ID', 'Nome ou ID, separados por vírgula': 'Names or IDs, separated by commas',
    'Onde achar o ID?': 'Where do I find the ID?', 'Salvando…': 'Saving…', 'Editar canal': 'Edit channel', 'Novo canal do Discord': 'New Discord channel', 'Link do webhook': 'Webhook link', 'Onde achar?': 'Where do I find it?',
    'Nome do canal': 'Channel name', 'Ex.: lives': 'e.g. streams', 'Zoom': 'Zoom', 'Usar': 'Use', 'Enviando…': 'Uploading…', 'Canal salvo': 'Channel saved',
    'Ligue pelo menos um tipo de aviso.': 'Turn on at least one alert type.', 'Escolha onde avisar.': 'Choose where to alert.',
    'Não reconheci esse link. Escolha a rede abaixo.': "Couldn't recognize that link. Choose the network below.", 'Cole um link ou escolha a rede abaixo.': 'Paste a link or choose the network below.',
    'Teste entregue em {a}': 'Test delivered to {a}', 'Teste enviado': 'Test sent', 'O teste ficou na fila.': 'The test is queued.',
    'Sai de todos os avisos que marcam.': 'It will be removed from every alert that mentions it.', 'Nada muda no Discord.': 'Nothing changes in Discord.',
    '{n} perfil para de avisar neste canal. Nada muda no Discord.': '{n} profile will stop alerting in this channel. Nothing changes in Discord.',
    '{n} perfis param de avisar neste canal. Nada muda no Discord.': '{n} profiles will stop alerting in this channel. Nothing changes in Discord.',
    'O ID tem de 15 a 22 números.': 'The ID must have 15 to 22 digits.', 'Falta o ID de {a}.': 'Missing the ID for {a}.',
    'O Flare continua ligado perto do relógio': 'Flare keeps running near the clock', 'Para sair de vez, use o ícone da bandeja ou Ajustes.': 'To quit, use the tray icon or Settings.', 'Entendi': 'Got it',
    // ---- new version
    'Versão nova. Você está na {v}.': 'New version. You have {v}.', 'A versão que você está usando.': "The version you're using.", 'Atualizado.': 'Updated.', 'Atualizado para a {v}.': 'Updated to {v}.', 'Tentar de novo': 'Try again', 'O link deste canal não abriu neste PC. Cole o link de novo.': "This channel's link couldn't be opened on this PC. Paste the link again.", 'Guardar para depois': 'Save for later', 'Mostrar por cima, sem atrapalhar': 'Show on top, click-through', "Não avisar: nada aparece na tela. Só eu vejo: o aviso aparece sem som e o Flare pede ao Windows para escondê-lo das capturas, como as do OBS. O Discord continua recebendo.": "Don’t alert: nothing shows on screen. Only I see them: the alert shows without sound and Flare asks Windows to hide it from captures, like OBS. Discord still gets it.", "Guardar para depois: os avisos esperam e aparecem juntos quando você sair. Mostrar por cima: o aviso aparece, mas o mouse e o clique passam direto e o jogo não perde o foco. O Discord recebe sempre.": "Save for later: alerts wait and show together when you leave. Show on top: the alert shows, but mouse and clicks go straight through and the game keeps focus. Discord always gets them.", "Enquanto um dos apps escolhidos estiver aberto, os avisos na tela esperam.": "While one of the chosen apps is open, on-screen alerts wait.", "Nos horários escolhidos, os avisos na tela esperam.": "During the chosen times, on-screen alerts wait.", "Estes avisos aparecem mesmo com o Não perturbe ligado.": "These alerts show even when Do Not Disturb is on.", "Baixa a versão nova sozinho e instala em silêncio. Ajustes e logins continuam.": "Downloads new versions by itself and installs them quietly. Settings and logins stay.", "O Flare abre escondido perto do relógio quando o PC liga.": "Flare starts hidden next to the clock when the PC turns on.", "Para de conferir as redes até você retomar. Nada chega na tela nem no Discord.": "Stops checking networks until you resume. Nothing reaches the screen or Discord.", "Ligado: cada rede usa a própria cor. Desligado: a cor escolhida vale para todas as redes que você não personalizou.": "On: each network uses its own color. Off: the chosen color applies to every network you haven’t customized.", "Este canal usa o nome e a foto de “Em todos os canais”. Desligue para dar outros só para ele.": "This channel uses the name and photo from “In every channel”. Turn off to give it its own.", "O aviso aparece no monitor onde está o mouse.": "The alert shows on the monitor where the mouse is.", "Também manda a notificação normal do Windows, que fica guardada na central de notificações.": "Also sends a regular Windows notification, kept in the notification center.", "Uma linha pequena no fim de cada mensagem no Discord, com link para a página do Flare.": "A small line at the end of each Discord message, linking to Flare’s page.", "De quanto em quanto tempo o Flare olha as redes. Menos tempo avisa antes e usa um pouco mais de internet.": "How often Flare checks the networks. Shorter avoids delays and uses a bit more internet.", "Manda um aviso quando uma rede pede login de novo.": "Sends an alert when a network asks you to sign in again.", "A cor do aviso na tela e da mensagem no Discord.": "The color of the on-screen alert and the Discord message.", "A borda em volta do aviso na tela.": "The border around the on-screen alert.", "A luz nas bordas do monitor quando chega um aviso.": "The light on the monitor edges when an alert arrives.", "Sai desta conta e abre o login limpo. Use se o login travar.": "Signs out and opens a clean login. Use it if the login gets stuck.", "A luz nas bordas do monitor quando chega um aviso.": "The light on the monitor edges when an alert arrives.", "A borda em volta do aviso na tela.": "The border around the on-screen alert.", 'Lugar e aparência (todos os avisos)': 'Position and look (all alerts)', 'Usar o padrão': 'Use default', 'Enviado com Flare {v}': 'Sent with Flare {v}', 'Em todos os canais': 'In every channel', 'Mostrar “Enviado com Flare”': 'Show “Sent with Flare”', 'Canais': 'Channels', 'Qualquer data': 'Any date', 'Hoje': 'Today', '7 dias': '7 days', '30 dias': '30 days', 'Escolher…': 'Pick…', 'Buscar': 'Search', 'Buscar no histórico': 'Search history', 'Rede': 'Network', 'Todas as redes': 'All networks', 'Data': 'Date', 'De': 'From', 'Até': 'To', 'resultado': 'result', 'resultados': 'results', 'Limpar filtros': 'Clear filters', 'Nada encontrado': 'Nothing found', 'Testar {a}': 'Test {a}', 'Enviado': 'Sent', 'Não deu': 'Failed', 'Usar cor da rede': 'Use network color', 'Cores por rede': 'Colors per network', 'Balão': 'Alert', 'Borda': 'Border', 'Brilho': 'Glow', 'Balão: {a}': 'Alert: {a}', 'Borda: {a}': 'Border: {a}', 'Brilho: {a}': 'Glow: {a}', 'Excluir canal?': 'Delete channel?', 'Avisos neste canal': 'Alerts in this channel', 'Excluir…': 'Delete…', '{a} desconectou': '{a} signed out', 'Aviso no monitor': 'Pops up on your monitor', 'Resetar login…': 'Reset login…', 'Resetar o login {a}?': 'Reset the {a} login?', 'Sai desta conta e abre o login limpo. Avisos, canais e ajustes ficam.': 'Signs out of this account and opens a clean login. Alerts, channels and settings stay.', 'Resetar': 'Reset', 'Login resetado': 'Login reset', 'Nenhum canal ainda': 'No channels yet', 'Novo canal': 'New channel', 'Testar': 'Test', 'Editar': 'Edit', 'Excluir': 'Delete', 'Excluir {a}': 'Delete {a}', 'Excluir {a}?': 'Delete {a}?', 'Trocar link': 'Change link', 'Nenhum aviso usa este canal': 'No alerts use this channel', 'Mover para': 'Move to', 'Nenhum canal': 'No channel', 'Canal excluído': 'Channel deleted', 'Reconectada': 'Reconnected', '{a}: conta desconectada': '{a}: account disconnected', 'Conta desconectada': 'Account disconnected', 'Onde quer ser avisado?': 'Where do you want alerts?', 'Um aviso aparece no monitor': 'An alert shows on your monitor', 'No Discord': 'On Discord', 'Cada aviso no seu canal': 'Each alert in its channel', 'Os dois': 'Both', 'Na tela e no Discord': 'On screen and on Discord', 'Bem-vindo ao Flare': 'Welcome to Flare', 'Avisos das suas redes, na tela e no Discord.': 'Alerts from your networks, on screen and on Discord.', 'Começar': 'Get started', 'Agora não': 'Not now', 'Digite o código do chat. Sem ele, os avisos de DM ficam parados.': 'Enter your chat passcode. Without it, DM alerts stay paused.',
    'Pular esta': 'Skip this version', 'Depois': 'Later', 'Atualizar agora': 'Update now', 'Esconder': 'Hide', 'Pode continuar usando. A gente avisa quando terminar.': "Keep using Flare. We'll let you know when it's done.",
    // ---- on-screen alert
    'Dispensar': 'Dismiss', 'Lembrar em 10 minutos': 'Remind me in 10 minutes', 'Lembrar em 10 min': 'Remind me in 10 min',
    // ---- tray, Windows dialogs and balloons
    'Avisos pausados': 'Alerts paused', 'Tudo certo': 'All good', '{n} aviso precisa de atenção': '{n} alert needs attention', '{n} avisos precisam de atenção': '{n} alerts need attention',
    'Abrir o Flare': 'Open Flare', 'Conferir agora': 'Check now', 'Retomar avisos': 'Resume alerts', 'Atualizando para a versão {v}…': 'Updating to version {v}…', 'Buscando atualizações…': 'Checking for updates…',
    'Atualizar para a versão {v}…': 'Update to version {v}…', 'Flare {v} instalado': 'Flare {v} installed', '{n} avisos novos': '{n} new alerts',
    'Foto que aparece no Discord': 'Photo shown on Discord', 'Imagens': 'Images', 'Escolher app': 'Choose app', 'Apps': 'Apps', 'Sons': 'Sounds',
    'Chat do X liberado': 'X chat unlocked', 'Os avisos de DM voltaram.': 'DM alerts are back.', 'Avisos de DM parados': 'DM alerts paused', 'Digite o código do chat do X para eles voltarem.': 'Enter your X chat passcode to resume them.',
    'Teste do canal': 'Channel test', 'Este canal está pronto': 'This channel is ready', 'Os avisos que você mandar para “{a}” chegam aqui.': 'Alerts you send to “{a}” will arrive here.',
    'Teste do aviso de login': 'Login alert test', '{a}: conta desconectada': '{a}: account disconnected', 'É aqui que o Flare vai avisar quando uma conta desconectar.': "This is where Flare will tell you when an account disconnects.",
    'Os avisos que dependem desta conta estão parados até você reconectar no Flare.': 'Alerts that need this account are paused until you reconnect in Flare.',
    'Este é um aviso de teste.': 'This is a test alert.',
    // ---- errors (main process)
    'Ação desconhecida.': 'Unknown action.', 'Algo deu errado. Tente de novo.': 'Something went wrong. Try again.', 'Algo deu errado ao conferir.': 'Something went wrong while checking.',
    'Este aviso não existe mais.': 'This alert no longer exists.', 'Essa imagem não abriu. Use PNG, JPG ou WEBP.': "That image didn't open. Use PNG, JPG or WEBP.", 'Essa imagem não abriu.': "That image didn't open.",
    'Este canal não existe mais.': 'This channel no longer exists.', 'Rede desconhecida.': 'Unknown network.', 'Preencha o perfil.': 'Fill in the profile.', 'Cole o link do site.': 'Paste the site link.', 'Cole o link do webhook.': 'Paste the webhook link.', 'Busque o perfil de novo.': 'Search for the profile again.',
    'Para trocar o link, apague tudo e cole o novo.': 'To change the link, clear it and paste the new one.', 'Esse link não é de um webhook do Discord.': "That isn't a Discord webhook link.",
    'Esse webhook já está em outro canal da lista.': 'That webhook is already used by another channel.', 'Dê um nome ao canal.': 'Give the channel a name.', 'Esta rede não precisa de conta.': "This network doesn't need an account.",
    'Preencha: {a}.': 'Fill in: {a}.', 'Este app já fechou.': 'That app has already closed.', 'Esse som é grande demais. Use um de até 3 MB.': 'That sound is too large. Use one up to 3 MB.',
    'Escolha um canal primeiro.': 'Choose a channel first.', 'Não consegui procurar agora. Tente de novo.': "Couldn't check right now. Try again.", 'Não consegui baixar agora. Tente de novo.': "Couldn't download right now. Try again.",
    'A página {a} parou de responder. O Flare está tentando de novo sozinho.': 'The {a|-} page stopped responding. Flare keeps retrying.',
    'A página {a} parou de responder ({b}). O Flare está tentando de novo sozinho.': 'The {a|-} page stopped responding ({b}). Flare keeps retrying.',
    'a página travou': 'it froze', 'a página não terminou de abrir': "it didn't finish loading", 'a página não respondeu': "it didn't respond", 'a página parou de dar sinal de vida': 'it went silent', 'a página estava usando memória demais': 'it was using too much memory',
    'A página {a} está abrindo em branco.': 'The {a|-} page is loading blank.', 'Não achei a lista {a}. O site pode ter mudado.': "Couldn't find the {a|-} list. The site may have changed.",
    'Entre {a} em Contas.': 'Sign in to {a|-} in Accounts.', 'A janela {a} está aberta. Os avisos voltam quando você fechar.': 'The {a|-} window is open. Alerts resume when you close it.',
    'A {a} pediu para entrar de novo. Abra em Contas.': '{a} asked you to sign in again. Open Accounts.', 'O {a} pediu para entrar de novo. Abra em Contas.': '{a} asked you to sign in again. Open Accounts.',
    'Não consegui abrir o VGen.': "Couldn't open VGen.", 'Você saiu do VGen.': 'You signed out of VGen.', 'Você saiu do VGen. Entre de novo em Contas.': 'You signed out of VGen. Sign in again in Accounts.', 'Sem conexão com o VGen.': "Can't reach VGen.",
    'O VGen respondeu com erro {n}.': 'VGen returned error {n}.', 'Não entendi as notificações do VGen. O site pode ter mudado.': "Couldn't read VGen notifications. The site may have changed.",
    'Sem conexão com o Discord.': "Can't reach Discord.", 'O Discord pediu para esperar.': 'Discord asked to wait.', 'Este webhook foi apagado no Discord.': 'This webhook was deleted in Discord.', 'O Discord está fora do ar.': 'Discord is down.',
    'O Discord recusou o aviso (erro {n}).': 'Discord rejected the alert (error {n}).', 'O canal foi removido do app.': 'The channel was removed from the app.', 'O nome pode ter até 80 letras.': 'Names can have up to 80 characters.',
    'O Discord não aceita nomes com “Discord” ou “Clyde”.': "Discord doesn't allow names with “Discord” or “Clyde”.", 'O Discord pediu para esperar um pouco. Tente de novo em instantes.': 'Discord asked to wait. Try again in a moment.',
    'O Discord não aceitou a foto (erro {n}).': "Discord didn't accept the photo (error {n}).", 'O Discord não achou esse webhook. Copie o link de novo.': "Discord couldn't find that webhook. Copy the link again.",
    'O Discord respondeu com erro {n}. Tente de novo.': 'Discord returned error {n}. Try again.',
    'O site demorou demais para responder.': 'The site took too long to respond.', 'Sem conexão com o site.': "Can't reach the site.", 'A resposta do site é grande demais.': "The site's response is too large.",
    // ---- networks: names, fields, alert types, samples and errors
    'Site ou blog': 'Website or blog', '@canal ou link do canal': '@channel or channel link', 'nome do canal ou link': 'channel name or link', 'nome do canal': 'channel name', 'pessoa.bsky.social': 'name.bsky.social',
    'perfil ou link do perfil ou pasta': 'profile, or link to a profile or board', 'https://site.com ou link do RSS': 'https://site.com or RSS link',
    'Novo vídeo': 'New video', 'Novo Short': 'New Short', 'Entrou ao vivo': 'Went live', 'Novo comentário (canal seu)': 'New comment (your channel)', 'Novo seguidor': 'New follower', 'Inscrição': 'Subscription',
    'Bits': 'Bits', 'Raid': 'Raid', 'Nova publicação': 'New post', 'Novo pin': 'New pin', 'Mensagens privadas': 'Private messages', 'Grupos e canais': 'Groups and channels', 'Mensagens diretas (DM)': 'Direct messages (DM)',
    'Curtidas, comentários e seguidores': 'Likes, comments and followers', 'Respostas e menções': 'Replies and mentions', 'Curtidas e reposts': 'Likes and reposts', 'Outras notificações': 'Other notifications',
    'Comissões e pedidos': 'Commissions and requests', 'Mensagens do chat': 'Chat messages', 'Loja e compras': 'Shop and orders',
    'Exemplo de vídeo novo': 'Sample new video', 'Exemplo de Short novo': 'Sample new Short', 'Exemplo de live': 'Sample live stream', 'Exemplo de comentário': 'Sample comment', 'Exemplo de seguidor': 'Sample follower',
    'Exemplo de inscrição': 'Sample subscription', 'Exemplo de bits': 'Sample bits', 'Exemplo de raid': 'Sample raid', 'Exemplo de publicação nova': 'Sample new post', 'Exemplo de pin novo': 'Sample new pin',
    'Exemplo de mensagem': 'Sample message', 'Exemplo de grupo': 'Sample group message', 'Exemplo de DM': 'Sample DM', 'Exemplo de notificação': 'Sample notification', 'Exemplo de resposta': 'Sample reply',
    'Exemplo de curtida': 'Sample like', 'Exemplo de comissão': 'Sample commission', 'Exemplo de pedido na loja': 'Sample shop order', 'Categoria': 'Category',
    '{a} está ao vivo': '{a} is live', 'Está ao vivo agora.': 'Live now.', '{a} publicou': '{a} posted', '{a}: novo pin': '{a}: new pin', '{a} comentou': '{a} commented', 'Novo comentário': 'New comment',
    'Nova notificação': 'New notification', 'Nova mensagem no X': 'New message on X', '{n} mensagens novas no X': '{n} new messages on X', 'Novo pedido de mensagem no X': 'New message request on X',
    'Conversa nova no Instagram': 'New conversation on Instagram', '{n} conversas não lidas no Instagram': '{n} unread conversations on Instagram', 'Novidade no Instagram': 'New activity on Instagram', '{n} novidades no Instagram': '{n} new updates on Instagram',
    'Avisos de DM parados: falta o código do chat.': 'DM alerts paused: enter the chat passcode.',
    'Novidade no seu pedido com {a}': 'Update on your request with {a}', 'Novidade no seu pedido': 'Update on your request', 'Comissão: novidade de {a}': 'Commission: update from {a}', 'Comissão nova ou atualizada': 'New or updated commission',
    '{a}: pedido na sua loja': '{a}: order in your shop', 'Pedido na sua loja': 'Order in your shop', 'Novidade na sua compra': 'Update on your purchase', 'Novidade de {a}': 'Update from {a}',
    'Serviço: **{a}**': 'Service: **{a}**', '{a}\nServiço: **{b}**': '{a}\nService: **{b}**', 'Você recebeu 1 mensagem': 'You got 1 message', 'Você recebeu {n} mensagens': 'You got {n} messages',
    'Chegaram enquanto o app estava fechado.': 'Arrived while the app was closed.', '{a} mandou uma mensagem': '{a} sent you a message', '{n} anexo(s)': '{n} attachment(s)', 'Alguém': 'Someone',
    '{a}\nOs avisos que dependem desta conta estão parados até você reconectar no Flare.': '{a}\nAlerts that need this account are paused until you reconnect in Flare.',
    'Cole o link do canal ou o @ dele.': 'Paste the channel link or its @.', 'Não achei esse canal no YouTube.': "Couldn't find that channel on YouTube.", 'O YouTube respondeu com erro {n}.': 'YouTube returned error {n}.',
    'Esse link não parece ser de um canal.': "That link doesn't look like a channel.", 'O YouTube não devolveu a lista de vídeos deste canal.': "YouTube didn't return this channel's videos.", 'O YouTube Studio não está disponível.': 'YouTube Studio is unavailable.',
    'Esse canal não é da conta em que você entrou no YouTube.': "This channel isn't on the YouTube account you signed in with.", 'A Twitch respondeu com erro {n}.': 'Twitch returned error {n}.',
    'Digite o nome do canal ou cole o link.': 'Type the channel name or paste the link.', 'Não achei esse canal na Twitch. Confira o nome ou tente de novo.': "Couldn't find that channel on Twitch. Check the name or try again.",
    'Entre na Twitch em Contas para ver seguidores, inscrições, bits e raids.': 'Sign in to Twitch in Accounts to see followers, subs, bits and raids.',
    'Você entrou na Twitch como {a}; estes avisos só valem para o seu canal.': "You're signed in to Twitch as {a}; these alerts only work for your channel.",
    'O Kick está fora do ar.': 'Kick is down.', 'O Kick não aceitou o Client ID e o Client Secret.': "Kick didn't accept the Client ID and Client Secret.", 'Falta conectar o Kick em Contas.': 'Connect Kick in Accounts first.',
    'O Kick pediu para esperar um pouco.': 'Kick asked to wait a bit.', 'O Kick respondeu com erro {n}.': 'Kick returned error {n}.', 'Digite o nome do canal.': 'Type the channel name.', 'Não achei esse canal no Kick.': "Couldn't find that channel on Kick.",
    'Este canal do Kick não existe mais.': 'This Kick channel no longer exists.', 'Não achei esse perfil no Bluesky.': "Couldn't find that profile on Bluesky.", 'O Bluesky respondeu com erro {n}.': 'Bluesky returned error {n}.',
    'Este perfil do Bluesky não está mais disponível.': 'This Bluesky profile is no longer available.', 'Cole o link do perfil ou de uma pasta.': 'Paste the link to a profile or board.',
    'Não achei essa pasta no Pinterest.': "Couldn't find that board on Pinterest.", 'Não achei esse perfil no Pinterest.': "Couldn't find that profile on Pinterest.", 'O Pinterest respondeu com erro {n}.': 'Pinterest returned error {n}.',
    'Esse endereço não é válido.': "That address isn't valid.", 'Esse site não oferece RSS.': "That site doesn't offer RSS.", 'O site respondeu com erro {n}.': 'The site returned error {n}.', 'O site parou de devolver um RSS válido.': 'The site stopped returning a valid RSS feed.',
    'O Telegram não está disponível.': 'Telegram is unavailable.', 'Não achei as conversas do Telegram. O site pode ter mudado.': "Couldn't find your Telegram chats. The site may have changed.",
    'O Instagram não está disponível.': 'Instagram is unavailable.', 'O X não está disponível.': 'X is unavailable.', 'O VGen não está disponível.': 'VGen is unavailable.',
    // ---- commissions (VGen)
    'Comissões': 'Commissions', 'Comissão': 'Commission', 'Prazo de entrega': 'Delivery date', 'Cliente sem resposta': 'Client waiting for a reply', 'Vagas de artistas': 'Artists opening commissions',
    'Novas': 'New', 'Em andamento': 'In progress', 'Entregues': 'Delivered', 'Esperando resposta': 'Waiting for your reply', 'Responder': 'Reply', 'Alguém': 'Someone',
    'Pôr prazo': 'Set due date', 'Tirar prazo': 'Remove due date', 'Prazo de {a}': 'Due date for {a}', 'Tirar o prazo de {a}': 'Remove the due date for {a}', 'Abrir no VGen': 'Open on VGen',
    'Vence hoje': 'Due today', 'Vence amanhã': 'Due tomorrow', 'Vence em {n} dias': 'Due in {n} days', 'Vence em {d}': 'Due {d}', 'Venceu ontem': 'Due yesterday', 'Venceu há {n} dias': '{n} days overdue',
    'há {n} h': '{n} h ago', 'há {n} dias': '{n} days ago', 'Nenhuma comissão agora': 'No commissions right now', 'Lendo as suas comissões…': 'Reading your commissions…',
    'Não entendi a lista de comissões. O VGen pode ter mudado.': "Couldn't understand the commission list. VGen may have changed.", 'Não consegui ler as comissões agora. O Flare tenta de novo sozinho.': "Couldn't read your commissions right now. Flare will try again on its own.",
    'Mais {n} no VGen': '{n} more on VGen', 'Não entendi parte da lista de comissões. Confira no VGen.': "Couldn't understand part of the commission list. Check it on VGen.",
    'Não entendi o estado de {n} comissão.': "Couldn't understand the status of {n} commission.", 'Não entendi o estado de {n} comissões.': "Couldn't understand the status of {n} commissions.",
    'Avisar quando abrir vaga': 'Alert me when they open', 'Link do artista no VGen': "Artist's VGen link", 'Aberto': 'Open', 'Fila de espera': 'Waitlist', 'Fechado': 'Closed', 'Não consegui ver': "Couldn't check", '{a} já está com vagas abertas': '{a} is already open',
    'Quando avisar': 'When to alert', 'Avisar do prazo': 'Due date alert', '1 dia antes': '1 day before', '{n} dias antes': '{n} days before', 'Avisar do cliente sem resposta': 'Waiting client alert', 'depois de {n} h': 'after {n} h', 'Receber os avisos do VGen': 'Get VGen alerts',
    'A comissão de {a} vence em {n} dias': "{a}'s commission is due in {n} days", 'A comissão de {a} vence amanhã': "{a}'s commission is due tomorrow", 'A comissão de {a} vence hoje': "{a}'s commission is due today",
    'Uma comissão vence em {n} dias': 'A commission is due in {n} days', 'Uma comissão vence amanhã': 'A commission is due tomorrow', 'Uma comissão vence hoje': 'A commission is due today',
    '{a} mandou mensagem há {n} h e você não abriu': "{a} messaged you {n} h ago and you haven't opened it", '{a} mandou mensagem há {n} dias e você não abriu': "{a} messaged you {n} days ago and you haven't opened it", '{a} abriu vagas para comissão': '{a} opened commissions',
    'Cole o link do artista no VGen ou o @ dele.': "Paste the artist's VGen link or @.", 'Não achei esse artista no VGen.': "Couldn't find that artist on VGen.", 'Não entendi a página do artista. O VGen pode ter mudado.': "Couldn't understand the artist's page. VGen may have changed.",
    'Este artista já está na lista.': 'This artist is already on the list.', 'A lista de artistas está cheia.': 'The artist list is full.', 'Esta comissão não está mais na lista.': 'This commission is no longer on the list.', 'Essa data não vale. Escolha outra.': "That date isn't valid. Pick another.",
    // ---- watched page
    'Página da web': 'Web page', 'https://loja.com/produto': 'https://shop.com/product', 'Preço mudou': 'Price changed', 'Texto mudou': 'Text changed',
    'Preço caiu: {a} → {b}': 'Price dropped: {a} → {b}', 'Preço subiu: {a} → {b}': 'Price went up: {a} → {b}',
    'O texto da página mudou': 'The page text changed',
    'A página não abriu (erro {n}). Isso não conta como mudança.': "The page didn't open (error {n}). That doesn't count as a change.",
    'A página pediu uma verificação e não abriu. Isso não conta como mudança.': "The page asked for a verification and didn't open. That doesn't count as a change.",
    'A página veio quase vazia. Isso não conta como mudança.': "The page came back almost empty. That doesn't count as a change.",
    'Esta página é pesada de ler: o Flare confere no máximo a cada 30 minutos.': 'This page is heavy to read: Flare checks it at most every 30 minutes.', 'Página muito grande: o Flare vigia só o começo dela.': 'Very big page: Flare only watches its beginning.', 'Não achei preço nesta página. O Flare avisa só se o texto mudar.': "Couldn't find a price on this page. Flare only alerts if the text changes.",
    'Não achei preço nesta página. Ligue "Texto mudou" para ser avisado quando ela mudar.': "Couldn't find a price on this page. Turn on \"Text changed\" to be alerted when it changes.",
    'Preço agora: {a}': 'Price now: {a}', '{a} — Preço caiu: {b} → {c}': '{a} — Price dropped: {b} → {c}', '{a} — Preço subiu: {b} → {c}': '{a} — Price went up: {b} → {c}', '{a} — O texto da página mudou': '{a} — The page text changed', 'ex.: esgotado': 'e.g. sold out', 'ex.: subiu': 'e.g. went up',
    'O site não deixa o Flare ler esta página (pede uma verificação). Isso não conta como mudança.': "The site doesn't let Flare read this page (it asks for a verification). That doesn't count as a change.", 'O site não deixa o Flare ler esta página (pede uma verificação).': "The site doesn't let Flare read this page (it asks for a verification).", 'Não deu para ler esta página: ela veio quase sem texto.': "Couldn't read this page: it came back almost without text.", 'Não achei preço nesta página. Só dá para avisar quando o texto mudar.': "Couldn't find a price on this page. Flare can only alert when the text changes.",
    'Esse link não é uma página.': "That link isn't a page.", 'A página não abriu. Confira o link.': "The page didn't open. Check the link.", 'Essa página não tem texto que dê para vigiar.': "This page has no text to watch.",
    // ---- alert inside the stream
    'Na live (OBS)': 'On stream (OBS)', 'Aviso dentro da live': 'Alert inside the stream', 'Link para o OBS': 'Link for OBS', 'Copiar': 'Copy', 'Link copiado': 'Link copied',
    'Cada aviso escolhe se vai para a live, em Onde avisar. Seguidores, inscrições, bits e raids da sua conta já vêm ligados. Aparece só o título, com a sua arte. Mensagens privadas, DMs e e-mails nunca aparecem.': 'Each alert chooses whether it goes on stream, in Where to alert. Followers, subs, bits and raids of your account start on. Only the title shows, with your art. Private messages, DMs and e-mails never show.',
    'Vão para a live': 'Going on stream', 'Nenhum aviso vai para a live ainda. Ligue “Na live (OBS)” em Onde avisar, no aviso que quiser.': 'No alert goes on stream yet. Turn on “On stream (OBS)” in Where to alert, in the alert you want.',
    'No OBS: Fontes › + › Navegador. Cole o link, largura 800 e altura 200. Só funciona neste PC.': 'In OBS: Sources › + › Browser. Paste the link, width 800 and height 200. Only works on this PC.',
    'Arte (imagem ou GIF)': 'Art (image or GIF)', 'Arte escolhida': 'Chosen art', 'Nada aparece no PC. O Discord e o aviso na live (OBS) continuam.': 'Nothing shows on the PC. Discord and the stream alert (OBS) keep going.', 'Sem lugar para avisar: {a}. Ligue a tela, o Discord ou a live, ou desligue esses tipos em O que avisar.': 'Nowhere to alert: {a}. Turn on the screen, Discord or the stream, or turn those types off in What to alert.', 'O link mudou': 'The link changed', 'A porta {a} estava ocupada por outro programa, então o Flare usou outra. O link antigo parou de funcionar no OBS: cole o novo lá.': 'Port {a} was taken by another program, so Flare used another one. The old link stopped working in OBS: paste the new one there.', 'O link do aviso na live mudou': 'The stream alert link changed', 'A porta {a} estava ocupada. Cole o link novo no OBS.': 'Port {a} was taken. Paste the new link in OBS.', '{a} respondeu ou mencionou você': '{a} replied to or mentioned you', 'Nova resposta ou menção': 'New reply or mention', '{a} na live': '{a} on stream', 'Na live vai só o título, com a sua arte.': 'Only the title goes on stream, with your art.', 'Live': 'Stream', 'Tirar': 'Remove', 'Trocar…': 'Change…', 'Aberto no OBS agora': 'Open in OBS now', 'Ainda não aberto no OBS': 'Not open in OBS yet', 'Novo link': 'New link',
    'Link novo. Troque no OBS.': 'New link. Update it in OBS.', 'Trocar o link?': 'Change the link?', 'O link de agora para de funcionar no OBS. Você vai ter que colar o novo lá.': 'The current link stops working in OBS. You will have to paste the new one there.', 'Teste enviado para a live': 'Test sent to the stream', 'Abra o link no OBS primeiro': 'Open the link in OBS first', 'Arte do aviso na live': 'Art for the stream alert', 'Ana começou a seguir você': 'Ana started following you',
    'Essa imagem é grande demais. Use uma de até 8 MB.': 'That image is too big. Use one up to 8 MB.', 'Essa imagem não abriu. Use PNG, JPG, GIF ou WEBP.': "That image didn't open. Use PNG, JPG, GIF or WEBP.",
    // ---- Discord help links
    'https://support.discord.com/hc/pt-br/articles/206346498': 'https://support.discord.com/hc/en-us/articles/206346498', 'https://support.discord.com/hc/pt-br/articles/228383668': 'https://support.discord.com/hc/en-us/articles/228383668',
  };
  let lang = 'pt', pats = null;
  const memo = new Map();
  const cut = (v) => String(v).replace(/^(?:d|n)?[ao] /i, ''); // "da Twitch" -> "Twitch"
  const fill = (s, v) => (v ? s.replace(/\{(\w+)(\|-)?\}/g, (m, k, art) => (k in v ? (art ? cut(v[k]) : String(v[k])) : m)) : s);
  const T = (k, v) => fill(lang === 'en' && EN[k] != null ? EN[k] : k, v);
  // Templates with {x} become searches; longest first, so the most specific wins.
  const build = () => Object.keys(EN).filter((k) => /\{\w+\}/.test(k) && k.replace(/\{\w+\}/g, '').trim().length > 2).sort((a, b) => b.replace(/\{\w+\}/g, '').length - a.replace(/\{\w+\}/g, '').length).map((k) => {
    const names = [];
    const re = new RegExp('^' + k.split(/(\{\w+\})/).map((p) => { const m = /^\{(\w+)\}$/.exec(p); if (m) { names.push(m[1]); return '([\\s\\S]+?)'; } return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('') + '$');
    return [re, names, EN[k]];
  });
  function TR(s) {
    if (lang !== 'en' || typeof s !== 'string' || !s) return s;
    if (EN[s] != null) return EN[s];
    if (memo.has(s)) return memo.get(s);
    let out = s;
    for (const [re, names, en] of (pats ??= build())) { const m = re.exec(s); if (m) { out = fill(en, Object.fromEntries(names.map((n, i) => [n, TR(m[i + 1])]))); break; } }
    if (memo.size > 2000) memo.clear();
    memo.set(s, out);
    return out;
  }
  // Windows language: Portuguese stays in Portuguese; anything else, English.
  const pick = (list) => (/^pt\b/i.test((list || []).find(Boolean) || '') ? 'pt' : 'en');
  const i18n = { T, TR, pick, EN, set(l) { lang = l === 'en' ? 'en' : 'pt'; memo.clear(); return lang; }, get lang() { return lang; }, get locale() { return lang === 'en' ? 'en-US' : 'pt-BR'; } };
  if (typeof module === 'object' && module.exports) module.exports = i18n;
  else Object.assign(root, { i18n, T, TR });
})(this);
