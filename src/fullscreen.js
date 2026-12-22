// Is there a full screen game or video? Asks Windows only when an alert arrives: idle costs nothing.
// Checks the monitor where the alert appears and the monitor of the active window.
let api = null;
const SHELL = /^(Progman|WorkerW|Shell_TrayWnd|Shell_SecondaryTrayWnd|XamlExplorerHostIslandWindow|Windows\.UI\.Core\.CoreWindow|ForegroundStaging|MultitaskingViewFrame)$/;
const CAPTION = 0x00c00000, OVERLAY = 0x20 | 0x80 | 0x08000000; // click-through, tool or no-focus window: an overlay, not a game

function load() {
  if (api) return api;
  const koffi = require('koffi');
  const u = koffi.load('user32.dll'), s = koffi.load('shell32.dll'), d = koffi.load('dwmapi.dll');
  koffi.struct('FlareRect', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
  koffi.struct('FlareMonitor', { cbSize: 'uint32', rcMonitor: 'FlareRect', rcWork: 'FlareRect', dwFlags: 'uint32' });
  return api = {
    state: s.func('int32 __stdcall SHQueryUserNotificationState(_Out_ int32 *state)'),
    foreground: u.func('intptr_t __stdcall GetForegroundWindow()'),
    top: u.func('intptr_t __stdcall GetTopWindow(intptr_t hwnd)'),
    next: u.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32 cmd)'),
    visible: u.func('bool __stdcall IsWindowVisible(intptr_t hwnd)'),
    iconic: u.func('bool __stdcall IsIconic(intptr_t hwnd)'),
    long: u.func('int32 __stdcall GetWindowLongW(intptr_t hwnd, int32 index)'),
    rect: u.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ FlareRect *rect)'),
    cls: u.func('int32 __stdcall GetClassNameW(intptr_t hwnd, _Out_ uint16 *name, int32 max)'),
    pid: u.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32 *pid)'),
    monitor: u.func('intptr_t __stdcall MonitorFromWindow(intptr_t hwnd, uint32 flags)'),
    at: u.func('intptr_t __stdcall MonitorFromRect(_In_ FlareRect *rect, uint32 flags)'),
    info: u.func('bool __stdcall GetMonitorInfoW(intptr_t monitor, _Inout_ FlareMonitor *info)'),
    cloaked: d.func('int32 __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32 attr, _Out_ int32 *value, uint32 size)'),
    size: koffi.sizeof('FlareMonitor'),
  };
}
// Windows from top to bottom: the first one filling the monitor decides whether it covers everything or is just a large window.
function covers(list, m) {
  const area = (m.right - m.left) * (m.bottom - m.top);
  for (const { r, caption } of list) {
    if (!caption && r.left <= m.left && r.top <= m.top && r.right >= m.right && r.bottom >= m.bottom) return true;
    const w = Math.min(r.right, m.right) - Math.max(r.left, m.left), h = Math.min(r.bottom, m.bottom) - Math.max(r.top, m.top);
    if (w > 0 && h > 0 && w * h > area / 2) return false;
  }
  return false;
}
function windows(a) {
  const out = [];
  for (let h = a.top(0), n = 0; h && n < 2000; h = a.next(h, 2), n++) {
    if (!a.visible(h) || a.iconic(h) || a.long(h, -20) & OVERLAY) continue;
    const c = [0]; if (a.cloaked(h, 14, c, 4) === 0 && c[0]) continue;
    const p = [0]; a.pid(h, p); if (p[0] === process.pid) continue;
    const buf = new Uint16Array(128), len = a.cls(h, buf, 128);
    if (SHELL.test(String.fromCharCode(...buf.subarray(0, len)))) continue;
    const r = {}; if (a.rect(h, r)) out.push({ r, caption: (a.long(h, -16) & CAPTION) === CAPTION });
  }
  return out;
}
function fullscreen(log = () => {}, b = null) {
  if (process.platform !== 'win32') return false;
  try {
    const a = load(), st = [0];
    if (a.state(st) === 0 && (st[0] === 3 || st[0] === 4)) return true; // exclusive full screen game, or presentation mode
    const list = windows(a), spots = new Set([b ? a.at({ left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }, 1) : a.monitor(0, 1), a.monitor(a.foreground(), 1)]);
    for (const m of spots) { const i = { cbSize: a.size, rcMonitor: {}, rcWork: {}, dwFlags: 0 }; if (a.info(m, i) && covers(list, i.rcMonitor)) return true; }
    return false;
  } catch (e) { log('Não consegui ver se há tela cheia:', e.message); return false; }
}
module.exports = { fullscreen, covers };
