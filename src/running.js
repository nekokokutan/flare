// Programas abertos agora, direto do Windows: só pergunta quando chega um aviso ou quando a pessoa vai escolher um app.
const fs = require('fs'), path = require('path');
const { obsBusy } = require('./core/hush');
let api = null;
function load() {
  if (api) return api;
  const koffi = require('koffi'), k = koffi.load('kernel32.dll'), u = koffi.load('user32.dll'), d = koffi.load('dwmapi.dll');
  koffi.struct('FlareProc', { dwSize: 'uint32', cntUsage: 'uint32', pid: 'uint32', heap: 'uintptr_t', module: 'uint32', threads: 'uint32', parent: 'uint32', pri: 'int32', flags: 'uint32', exe: koffi.array('uint16', 260) });
  return api = {
    size: koffi.sizeof('FlareProc'),
    snap: k.func('intptr_t __stdcall CreateToolhelp32Snapshot(uint32 flags, uint32 pid)'),
    first: k.func('bool __stdcall Process32FirstW(intptr_t snap, _Inout_ FlareProc *p)'),
    next: k.func('bool __stdcall Process32NextW(intptr_t snap, _Inout_ FlareProc *p)'),
    close: k.func('bool __stdcall CloseHandle(intptr_t h)'),
    open: k.func('intptr_t __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)'),
    full: k.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32 flags, _Out_ uint16 *name, _Inout_ uint32 *size)'),
    top: u.func('intptr_t __stdcall GetTopWindow(intptr_t hwnd)'), after: u.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32 cmd)'),
    visible: u.func('bool __stdcall IsWindowVisible(intptr_t hwnd)'), long: u.func('int32 __stdcall GetWindowLongW(intptr_t hwnd, int32 index)'),
    pidOf: u.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32 *pid)'), title: u.func('int32 __stdcall GetWindowTextLengthW(intptr_t hwnd)'),
    cloaked: d.func('int32 __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32 attr, _Out_ int32 *value, uint32 size)'),
  };
}
const text = (a, n = a.indexOf(0)) => String.fromCharCode(...a.slice(0, n < 0 ? a.length : n));
// Nomes dos programas abertos, em minúsculas: "photoshop.exe".
function running() {
  const a = load(), out = new Map(), h = a.snap(2, 0), p = { dwSize: a.size };
  if (h === -1) return out;
  try { for (let more = a.first(h, p); more; more = a.next(h, p)) { out.set(p.pid, text([...p.exe]).toLowerCase()); p.dwSize = a.size; } } finally { a.close(h); }
  return out;
}
function pathOf(pid) {
  const a = load(), h = a.open(0x1000, false, pid);
  if (!h) return '';
  try { const b = new Uint16Array(1024), n = [1024]; return a.full(h, 0, b, n) ? text([...b], n[0]) : ''; } finally { a.close(h); }
}
// Para escolher: só o que tem janela com título na tela, sem repetir.
function withWindow() {
  const a = load(), names = running(), out = new Map();
  for (let h = a.top(0), n = 0; h && n < 3000; h = a.after(h, 2), n++) {
    if (!a.visible(h) || !a.title(h) || a.long(h, -20) & 0x80) continue;
    const c = [0]; if (a.cloaked(h, 14, c, 4) === 0 && c[0]) continue;
    const p = [0]; a.pidOf(h, p);
    const exe = names.get(p[0]);
    if (!exe || p[0] === process.pid || out.has(exe) || /^(explorer|applicationframehost|textinputhost|systemsettings|shellexperiencehost|flare)\.exe$/.test(exe)) continue;
    out.set(exe, { exe, path: pathOf(p[0]) });
  }
  return [...out.values()];
}
// Só o fim do registro mais novo: ele pode ter muitos MB depois de horas de live.
function obs(dir = path.join(process.env.APPDATA || '', 'obs-studio', 'logs')) {
  const last = fs.readdirSync(dir).filter((f) => /\.txt$/.test(f)).map((f) => { const p = path.join(dir, f); return { p, s: fs.statSync(p) }; }).sort((a, b) => b.s.mtimeMs - a.s.mtimeMs)[0];
  if (!last) return '';
  const key = last.p; if (seen.key !== key || seen.size > last.s.size) Object.assign(seen, { key, size: 0, tail: '' });
  if (last.s.size > seen.size) {
    const fd = fs.openSync(last.p, 'r');
    try { while (seen.size < last.s.size) { const b = Buffer.alloc(Math.min(1 << 20, last.s.size - seen.size)), n = fs.readSync(fd, b, 0, b.length, seen.size); if (!n) break; seen.size += n; const t = seen.tail + b.toString('latin1', 0, n); const all = t.match(/==== (Streaming|Recording) St(art|op)/g) || []; seen.tail = ['Streaming', 'Recording'].map((w) => all.findLast((x) => x.includes(w)) || '').join('\n') + '\n' + t.slice(-40); } } finally { fs.closeSync(fd); }
  }
  return obsBusy(seen.tail);
}
const seen = { key: '', size: 0, tail: '' };
module.exports = { running, withWindow, obs };
