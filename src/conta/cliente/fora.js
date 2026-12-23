// Clicks on a drag area (app-region: drag) go to Windows and never reach the page, so an open text field or menu would stay open.
// clickOutside(win) tells the page about them: the field loses focus and open menus close. Dragging works as before. Safe to call more than once.
const DOWN = 0x00A1, seen = new WeakSet(); // WM_NCLBUTTONDOWN
const PAGE = `(() => {
  const a = document.activeElement; if (a && a !== document.body) a.blur();
  for (const p of document.querySelectorAll('[popover]:popover-open')) if (p.popover !== 'manual') p.hidePopover();
  for (const n of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) document.body.dispatchEvent(new (n[0] === 'p' ? PointerEvent : MouseEvent)(n, { bubbles: true, cancelable: true })); // the whole press, so nobody is left waiting for the release
})()`;
function clickOutside(win) {
  if (process.platform !== 'win32' || !win || win.isDestroyed() || seen.has(win) || win.isWindowMessageHooked(DOWN)) return; seen.add(win);
  win.hookWindowMessage(DOWN, () => { if (!win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.executeJavaScript(PAGE).catch(() => {}); });
}
module.exports = { clickOutside };
