const q = Object.fromEntries(new URLSearchParams(location.search));
document.body.className = q.fx;
flareFx(document.body, { fx: q.fx, color: q.color, level: +q.level, size: +q.size, opacity: +q.opacity, edge: true });
