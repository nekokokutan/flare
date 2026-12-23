// Border effects: the same around the alert (outside) and at the monitor edge (inside), here and in the settings preview.
// Sits behind the card: never covers the text. 20 to 30 frames per second, and stops by itself when it leaves the screen.
// The glow is computed point by point on a small stretched canvas: soft, no hard cuts and nearly free without a GPU.
const FX = { simples: 'Simples', fade: 'Fade', aura: 'Aura', raio: 'Raio', neve: 'Neve', fogo: 'Fogo' };
const FX_ROOM = 32; // how far the effect goes beyond the card, in px
function fxHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), a = Math.max(r, g, b), z = Math.min(r, g, b), d = a - z, l = (a + z) / 2;
  const h = !d ? 0 : a === r ? ((g - b) / d + 6) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d ? (d / (1 - Math.abs(2 * l - 1))) * 100 : 0, l * 100];
}
function fxRgb(h, s, l) { const f = (n) => { const k = (((n + h / 30) % 12) + 12) % 12; return 255 * (l / 100 - (s / 100) * Math.min(l / 100, 1 - l / 100) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return [f(0), f(8), f(4)]; }
// 256 × 256 noise that tiles at the edges: shapes the fire, the snow and the aura waves. Built once.
let fxCloud = null;
function fxNoise() {
  if (fxCloud) return fxCloud;
  let n = 11; const raw = Float32Array.from({ length: 1024 }, () => ((n = (n * 16807) % 2147483647) / 2147483647)), s = (v) => v * v * (3 - 2 * v);
  const oct = (x, y, c, o) => { const q = 256 / c, X = Math.floor(x / c), Y = Math.floor(y / c), a = s(x / c - X), b = s(y / c - Y), g = (i, j) => raw[(((j + q) % q) * q + ((i + q) % q) + o) & 1023]; return (g(X, Y) * (1 - a) + g(X + 1, Y) * a) * (1 - b) + (g(X, Y + 1) * (1 - a) + g(X + 1, Y + 1) * a) * b; };
  fxCloud = new Float32Array(65536);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) fxCloud[y * 256 + x] = oct(x, y, 16, 0) * 0.68 + oct(x, y, 8, 300) * 0.32;
  return fxCloud;
}
function flareFx(host, { fx = 'simples', color = '#f7941d', level = 100, size = 100, opacity = 100, edge = false, unit = 1, seed = 0, rest = 0, radius = 20 } = {}) {
  if (!FX[fx]) return () => {};
  const { min, max, sin, cos, PI, round, floor, sqrt, abs } = Math, clamp = (v) => max(0, min(1, v)), ease = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
  const [H, Sat, Lum] = fxHsl(color), col = (a = 1, dh = 0, l = Lum) => `hsl(${H + dh} ${Sat}% ${l}% / ${clamp(a)})`, hot = max(88, Lum);
  const k = size / 100, L = level / 100, calm = matchMedia('(prefers-reduced-motion: reduce)').matches, tex = fxNoise(), cloud = (x, y) => tex[((y & 255) << 8) | (x & 255)];
  let n = seed || (Math.random() * 1e9) | 0;
  const rnd = (a = 1, b = 0) => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return b + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (a - b); };
  const phase = rnd(256) | 0, u = edge ? unit : 1; // everything is larger on the monitor
  const layer = (show = true) => { const c = document.createElement('canvas'); c.className = 'fx' + (edge ? ' edge' : ''); c.style.opacity = opacity / 100; if (show) host.prepend(c); return { c, x: c.getContext('2d') }; };
  const crisp = !edge || !['simples', 'fade', 'aura'].includes(fx) ? layer() : null, glow = layer(!edge || !crisp), all = crisp ? [glow, crisp] : [glow];

  // On the monitor, detail and glow go in a single canvas: merging two of screen size is the most expensive part.
  const put = () => { glow.x.putImageData(img, 0, 0); if (edge && crisp) { crisp.x.imageSmoothingQuality = 'medium'; crisp.x.drawImage(glow.c, 0, 0, W, H2); } };

  // Shape: rounded rectangle, with the perimeter measured in px from the top left, clockwise.
  const m = edge ? 0 : FX_ROOM, R = edge ? 40 * u : radius, reach = edge ? 130 * u * k ** 0.75 : min(FX_ROOM - 1, 23 * k ** 0.5);
  let W = 0, H2 = 0, D = 0, w = 0, h = 0, P = 0, sides = [], px = null, img = null;
  const shape = (R) => {
    w = W - 2 * m; h = H2 - 2 * m; const a = w - 2 * R, b = h - 2 * R, q = (PI * R) / 2; P = 2 * (a + b) + 4 * q;
    return [[R, 0, 1, 0, a, 0], [w, R, 0, 1, b, a + q], [w - R, h, -1, 0, a, a + b + 2 * q], [0, h - R, 0, -1, b, 2 * a + b + 3 * q]];
  };
  // Point on the border at a given distance, with the direction facing away from the card (or into the monitor).
  const at = (d) => {
    d = ((d % P) + P) % P; let i = 3; while (d < sides[i][5]) i--;
    const [x, y, dx, dy, len, o] = sides[i], s = edge ? -1 : 1, g = d - o, f = max(0, g - len) / R, c = cos(f), e = sin(f), ex = dy * c + dx * e, ey = -dx * c + dy * e, l = min(g, len);
    return [m + x + dx * l - dy * R + ex * R, m + y + dy * l + dx * R + ey * R, s * ex, s * ey];
  };
  // Each glow point stores: distance to the border, place on the perimeter and how much the border faces up there.
  const map = (q) => {
    const T = edge ? min(reach * 1.4, H2 * 0.4) : R, turns = shape(T); // on the monitor the perimeter curves widely: the light bends around the corner without a seam
    const cw = glow.c.width, ch = glow.c.height, out = { i: [], d: [], p: [], x: [], y: [], up: [] };
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const X = (i + 0.5) / q - m, Y = (j + 0.5) / q - m, ax = abs(X - w / 2) - (w / 2 - R), ay = abs(Y - h / 2) - (h / 2 - R), corner = ax > 0 && ay > 0;
      const d = (corner ? Math.hypot(ax, ay) : max(ax, ay)) - R, far = edge ? max(0, -d) : max(0, d), lim = edge ? (fx === 'fogo' ? 250 * u * k ** 0.75 : reach) : FX_ROOM;
      if (far >= lim || (!edge && d < -3)) continue;
      const r = X > w / 2, b = Y > h / 2, tx = abs(X - w / 2) - (w / 2 - T), ty = abs(Y - h / 2) - (h / 2 - T), bend = tx > 0 && ty > 0, s = bend ? (r ? (b ? 1 : 0) : b ? 2 : 3) : tx > ty ? (r ? 1 : 3) : b ? 2 : 0, [sx, sy, dx, dy, len, o] = turns[s];
      let p = (X - sx) * dx + (Y - sy) * dy, ny = -dx;
      if (bend) { const vx = X - (r ? w - T : T), vy = Y - (b ? h - T : T), v = Math.hypot(vx, vy); p = len + T * Math.atan2(vx * dx + vy * dy, vx * dy - vy * dx); ny = vy / v; }
      out.i.push((j * cw + i) * 4); out.d.push(far); out.p.push(((o + p) / P) * 256); out.x.push(X); out.y.push(Y); out.up.push(-ny);
    }
    for (const key in out) out[key] = Float32Array.from(out[key]);
    return out;
  };
  const fit = () => {
    const s = getComputedStyle((crisp || glow).c), a = round(parseFloat(s.width)), b = round(parseFloat(s.height)), dpr = edge ? 1 : devicePixelRatio * (host.currentCSSZoom || 1);
    if (!a || !b || (a === W && b === H2 && dpr === D)) return !!W;
    W = a; H2 = b; D = dpr;
    glow.r = edge ? min(0.5, 0.2 / u) : 0.5; if (crisp) crisp.r = edge ? min(devicePixelRatio, 0.5 / u) : dpr;
    for (const o of all) { o.c.width = round(W * o.r); o.c.height = round(H2 * o.r); }
    px = map(glow.r); sides = shape(R); img = glow.x.createImageData(glow.c.width, glow.c.height);
    return true;
  };

  // Tables of 256 steps along the perimeter: color, strength and reach. Each effect only changes the tables.
  const pal = new Float32Array(768), force = new Float32Array(256).fill(1), wide = new Float32Array(256).fill(1);
  const paint = (i, dh = 0, l = Lum) => pal.set(fxRgb(H + dh, Sat, l), i * 3);
  const fall = Float32Array.from({ length: 257 }, (_, i) => { const x = i / 256; return (1 - x) ** 2 * (0.46 + 0.54 * Math.exp(-5 * x)); });
  const push = Float32Array.from({ length: 257 }, (_, i) => 255 * (1 - (1 - min(0.985, i / 256)) ** L)); // intensity: saturates without clipping
  for (let i = 0; i < 256; i++) paint(i);
  const shine = (a = 1) => {
    const o = img.data, { i, d, p } = px, len = i.length;
    for (let j = 0; j < len; j++) {
      const b = p[j] & 255, c = (b + 1) & 255, g = p[j] % 1, x = d[j] / (reach * (wide[b] + (wide[c] - wide[b]) * g)), q = i[j], y = b * 3, z = c * 3;
      o[q] = pal[y] + (pal[z] - pal[y]) * g; o[q + 1] = pal[y + 1] + (pal[z + 1] - pal[y + 1]) * g; o[q + 2] = pal[y + 2] + (pal[z + 2] - pal[y + 2]) * g;
      o[q + 3] = x >= 1 ? 0 : push[min(256, fall[(x * 256) | 0] * (force[b] + (force[c] - force[b]) * g) * a * 256) | 0];
    }
    put();
  };
  // Thin line next to the card, with the same color as the glow at each point of the perimeter.
  const line = (a = 1, width = 1.5, flat = false) => {
    if (edge) return; const x = crisp.x, g = width / 2 - 0.25; let style = col(a);
    if (!flat) {
      style = x.createConicGradient(0, W / 2, H2 / 2);
      for (let i = 0; i < 256; i += 4) { const [X, Y] = at((i / 256) * P), b = i * 3; style.addColorStop(((Math.atan2(Y - H2 / 2, X - W / 2) / PI / 2) + 1) % 1, `rgb(${pal[b] | 0} ${pal[b + 1] | 0} ${pal[b + 2] | 0} / ${clamp(a * force[i])})`); }
    }
    x.strokeStyle = style; x.lineWidth = width; x.beginPath(); x.roundRect(m - g, m - g, w + 2 * g, h + 2 * g, R + g); x.stroke();
  };
  const lineA = 0.45 + 0.5 * min(1, L);
  const bits = [], many = (a, b) => round((edge ? b : a) * (0.4 + 0.6 * L));
  // Flake and spark: a ready-made soft dot, just stamped in place.
  const stamp = (...stops) => { const c = document.createElement('canvas'), x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); c.width = c.height = 32; stops.forEach(([p, s]) => g.addColorStop(p, s)); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return c; };
  const flake = fx === 'neve' ? stamp([0, '#fff'], [0.42, '#fffffff2'], [0.62, '#ffffff59'], [1, '#fff0']) : fx === 'fogo' ? stamp([0, col(1, 20, min(92, Lum + 30))], [0.24, col(1, 18, min(86, Lum + 18))], [0.42, col(0.34, 8)], [1, col(0, 8)]) : null;
  const dot = (x, y, r) => crisp.x.drawImage(flake, x - r, y - r, r * 2, r * 2);

  const draw = {
    simples() { shine(0.95); line(lineA, 1.5, true); },
    fade(t, dt, still) { // light that runs the perimeter with a long trail; on the monitor there are two, one on each side
      const runs = edge ? 2 : 1, turn = t * (edge ? 0.21 : 0.27) + 0.08;
      for (let i = 0; i < 256; i++) {
        const back = (((turn - i / 256) * runs) % 1 + 1) % 1, front = ease(back / (edge ? 0.03 + 0.05 * k : 0.035)), tail = (1 - back) ** 1.5 * front, head = Math.exp(-back * 16) * front; // back: how far the light is past that point
        force[i] = max(0.13, tail) * (1 - still) + 0.7 * still; wide[i] = (0.62 + 0.38 * tail) * (1 - still) + still; paint(i, 0, Lum + (hot - Lum) * 0.6 * head * (1 - still));
      }
      shine(1.25); line(1, 1.75);
    },
    aura(t) { // neighboring colors drifting in slow waves
      for (let i = 0; i < 256; i++) {
        const a = (i / 256) * 2 * PI, v = sin(a * 2 - t * 0.9 + phase), z = sin(a * 3 + t * 0.7 + phase * 2), y = sin(a - t * 0.55);
        paint(i, y * 34 + v * 12, Lum + (Sat < 20 ? 6 * v : 4 * z)); force[i] = 0.84 + 0.1 * v + 0.12 * z; wide[i] = min(edge ? 1 : (FX_ROOM - 1) / reach, 1.12 + 0.16 * v + 0.14 * z) * (edge ? 0.92 : 1);
      }
      shine(1.15); line(lineA);
    },
    raio(t, dt, still) {
      shine(0.62); line(lineA * 0.65, 1.25, true); if (still >= 1) return;
      const x = crisp.x, total = max(1, round((edge ? 4 : 3) * L ** 0.7)), z = edge ? 4.6 * u : 1, high = min(edge ? 99 : 22, 11 * k ** 0.8) * z, step = (edge ? 3.8 : 5.5) * z, fat = [], thin = [];
      const j = (a, b, f) => { const c = floor(f), e = ease(f - c), g = (q) => tex[(a * 7919 + b * 104729 + q * 1299721) & 65535]; return clamp((g(c) * (1 - e) + g(c + 1) * e - 0.22) * 1.8); };
      const ribbon = (pts, s) => { // ribbon that narrows at the ends
        const last = pts.length - 1, side = (g) => pts.map(([a, b], i) => { const [c, d] = pts[max(0, i - 1)], [e, f] = pts[min(last, i + 1)], q = Math.hypot(e - c, f - d) || 1, r = (g * s * sin((PI * (i + 0.15)) / (last + 0.3)) ** 0.6) / 2; return [a - ((f - d) / q) * r, b + ((e - c) / q) * r]; });
        const out = [...side(1), ...side(-1).reverse()]; x.beginPath(); out.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.fill();
      };
      for (let i = 0; i < total; i++) {
        const life = 1.7 + 0.5 * tex[i * 977], c = t / life + i / total + 0.3, born = floor(c), age = c - born, a = ease(age / 0.12) * ease((1 - age) / 0.3) * (1 - still); // appears, runs and fades slowly: nothing blinks
        const len = P * (0.17 + 0.14 * tex[(born * 331 + i * 77) & 65535]), from = P * (i / total + tex[(born * 1237 + i * 911) & 65535] * 0.5 + age * 0.1), pts = [], cnt = floor(len / step);
        for (let q = 0; q <= cnt; q++) { const [X, Y, nx, ny] = at(from + q * step), e = 1.2 * z + sin((q / cnt) * PI) ** 0.7 * high * (0.65 * j(q, i, t * 7) + 0.35 * j(q >> 2, i + 9, t * 3)); pts.push([X + nx * e, Y + ny * e]); }
        fat.push([pts, a]);
        for (const f of [0.3, 0.66]) { // short outward branches
          const g = floor(cnt * f), [X, Y, nx, ny] = at(from + g * step), dir = f < 0.5 ? -1 : 1, o = pts[g], twig = [o];
          for (let q = 1, [a, b] = o; q < 5; q++) { const e = 0.3 + 0.6 * j(q, i + 31, t * 5), g = (edge ? 5.5 : 3.6) * z; a += (nx * e - ny * dir * (1 - e * 0.5)) * g; b += (ny * e + nx * dir * (1 - e * 0.5)) * g; twig.push([a, b]); }
          thin.push([twig, a * 0.8]);
        }
      }
      for (const [s, c, o] of [[9, col(1), 0.13], [5, col(1), 0.3], [2.6, col(1, 0, Lum + (hot - Lum) * 0.35), 0.75], [1.25, col(1, 0, max(94, Lum)), 1]]) {
        x.fillStyle = c; for (const [list, r] of [[fat, 1], [thin, 0.6]]) for (const [pts, a] of list) { x.globalAlpha = a * o * min(1, 0.5 + L / 2); ribbon(pts, s * r * sqrt(z) * (edge ? 1.35 : 1)); }
      }
      x.globalAlpha = 1;
    },
    neve(t, dt, still) {
      shine(0.7); line(lineA * 0.8, 1.5, true);
      const x = crisp.x, grow = calm ? 1 : 0.3 + 0.7 * ease(t / (edge ? 2.6 : 7)), z = edge ? 3 * u : 1, tall = (edge ? 38 * u : 6.4) * min(2.4, k ** 0.8) * (0.75 + 0.25 * L) * grow, want = many(30, 170), band = 170 * u * k ** 0.6;
      // Pile: on top of the card, or at the bottom of the monitor. The outline follows the corner curve.
      const top = (X) => { const s = edge ? 0.55 + 0.6 * (abs(X / w - 0.5) * 2) ** 3 : ease((min(X, w - X) - 3) / 26); return tall * s * (0.3 + 1.4 * cloud((X / (edge ? 5 * u : 1.5) + phase) | 0, 40)); };
      const ground = (X) => { const c = min(X, w - X); return edge ? H2 : m + (c < R ? R - sqrt(max(0, R * R - (R - c) ** 2)) : 0); };
      if (!bits.length) for (let i = 0; i < want; i++) bits.push({ y: rnd(H2) }); // starts already snowing
      for (const f of bits) {
        if (!f.v) { f.x = edge && rnd() < 0.55 ? (rnd() < 0.5 ? rnd(band) : W - rnd(band)) : rnd(W); f.r = rnd() ** 2 * 1.3 + 0.75; f.v = rnd(30, 15) * (0.7 + f.r * 0.25); f.w = rnd(6.3); f.a = rnd(1, 0.6); f.y ??= -3 * z; }
        if (still < 1) { f.y += f.v * dt * (edge ? 5.5 * u : 1); f.x += sin(t * 1.3 + f.w) * 7 * dt * z; }
        const X = f.x - m, inside = X > 0 && X < w, floorY = edge ? H2 - top(X) : inside ? ground(X) - top(X) : H2 - 2;
        if (f.y > floorY || (!edge && !inside && f.y > H2 - 3)) { f.y = undefined; f.v = 0; continue; }
        const near = edge ? ease(1 - min(f.x, W - f.x, f.y, (H2 - f.y) * 1.2) / band) : min(1, f.y / 7, (H2 - f.y) / 26, f.x / 6, (W - f.x) / 6);
        if (near <= 0) continue;
        x.globalAlpha = f.a * near * (1 - still); dot(f.x, f.y, f.r * 1.75 * z * k ** 0.4);
      }
      x.globalAlpha = 1;
      const g = x.createLinearGradient(0, edge ? H2 - tall * 1.3 : m - tall, 0, edge ? H2 : m + 3); g.addColorStop(0, '#fff'); g.addColorStop(0.55, '#f1f6fd'); g.addColorStop(1, '#c3d3ea');
      x.fillStyle = g; x.beginPath(); x.moveTo(m + 2, edge ? H2 : m + R);
      for (let X = 2, s = edge ? 6 * u : 1.5; X <= w - 2 + s; X += s) { const q = min(X, w - 2); x.lineTo(m + q, ground(q) - top(q) + (edge ? 0 : 0.5)); }
      x.lineTo(m + w - 2, edge ? H2 : m + R); x.fill();
    },
    fogo(t, dt, still) { // rising flames, from the chosen color to a light core, and a few sparks
      const o = img.data, { i, d, p, x, y, up } = px, len = i.length, s = edge ? 0.38 / u / k ** 0.5 : 1.5 / k ** 0.3, run = t * (edge ? 105 : 62), low = 1 - 0.45 * still;
      const tallest = edge ? 200 * u * k ** 0.75 : min(27, 25 * k ** 0.6);
      for (let j = 0; j < len; j++) {
        // On the card the fire grows upward; on the monitor it rises from the bottom and fades at the sides.
        const side = 0.05 + 0.4 * clamp(y[j] / h) ** 2, lift = edge ? side + (1 - side) * max(0, -up[j]) : up[j] > 0 ? 0.6 + 0.4 * up[j] : 0.6 + 0.25 * up[j];
        const c = cloud((x[j] * s + 512) | 0, (y[j] * s * 0.42 + run) | 0) * 0.68 + cloud((x[j] * s * 1.9 + 90) | 0, (y[j] * s * 0.8 + run * 1.7) | 0) * 0.32;
        const f = (c - 0.24) * 1.9 - d[j] / (tallest * lift * low), q = i[j], a = d[j] < reach ? fall[((d[j] / reach) * 256) | 0] * 0.6 : 0, g = edge ? clamp(lift * 4 - 0.2) : 1, e = f > 0 ? ease(f * 1.5) * 0.92 * g : 0, b = (f > 0 ? min(255, f * 235 * g) | 0 : 0) * 3;
        o[q] = pal[b]; o[q + 1] = pal[b + 1]; o[q + 2] = pal[b + 2]; o[q + 3] = push[(min(1, e + a * (1 - e)) * 256) | 0];
      }
      put(); line(lineA, 1.5, true);
      const X = crisp.x, z = edge ? 3 * u : 1;
      while (still <= 0 && bits.length < many(16, 46)) { const b = !edge && rnd() < 0.3, l = rnd(1.5, 0.7); bits.push({ x: edge ? rnd(W) : b ? (rnd() < 0.5 ? m - 2 : m + w + 2) : m + 12 + rnd(w - 24), y: edge ? H2 - rnd(40) * u : b ? m + rnd(h) : m, v: rnd(26, 14) * (edge ? 8 * u * k ** 0.5 : 1), w: rnd(6), r: rnd(1.25, 0.6), l, q: t < 0.1 ? rnd(l) : 0 }); }
      for (let j = bits.length - 1; j >= 0; j--) {
        const b = bits[j]; b.q += dt; const q = 1 - b.q / b.l; if (q <= 0) { bits.splice(j, 1); continue; }
        b.y -= b.v * dt; b.x += sin(t * 3 + b.w) * 9 * dt * z;
        const a = min(1, q * 2, b.q * 6) * min(1, b.y / 6) * (1 - still); if (a <= 0) continue;
        X.globalAlpha = a; dot(b.x, b.y, b.r * 3.2 * z * (0.6 + 0.4 * q));
      }
      X.globalAlpha = 1;
    },
  };
  const warm = H < 52 || H > 330 ? min(34, (412 - H) % 360) : H < 150 ? -20 : 28; // the core leans to yellow on warm colors
  if (fx === 'fogo') for (let i = 0; i < 256; i++) { const q = i / 255; pal.set(fxRgb(H + (Sat < 20 ? 0 : warm * q ** 1.5), Sat, Lum * (0.94 + 0.06 * min(1, q * 3)) + max(0, 80 - Lum) * q ** 2.2), i * 3); }

  // Each frame costs Windows almost the same, simple drawing or not: slow effects use fewer frames.
  const pace = fx === 'fade' || (edge && fx === 'neve') ? 36 : edge ? 42 : 48;
  let raf = 0, timer = 0, t0 = 0, seen = 0, off = false;
  function frame(now) {
    raf = 0;
    if (off) return;
    if (!host.isConnected) return stop();
    if (!fit()) return; // no size yet: the ResizeObserver calls back
    t0 ||= now; const t = calm ? 3 : (now - t0) / 1000, dt = calm ? 0.001 : min(0.08, (now - seen) / 1000), still = rest && !calm ? ease((t - rest + 1.5) / 1.5) : 0; seen = now;
    if (crisp) { crisp.x.setTransform(1, 0, 0, 1, 0, 0); crisp.x.clearRect(0, 0, crisp.c.width, crisp.c.height); crisp.x.setTransform(crisp.r, 0, 0, crisp.r, 0, 0); }
    draw[fx](t, dt, still);
    // Still: for reduced motion, the simple border, and alerts that stay until closed (after settling calmly).
    if (!calm && fx !== 'simples' && still < 1) timer = setTimeout(next, pace);
  }
  function next() { timer = 0; if (!off && !raf) raf = requestAnimationFrame(frame); }
  const eye = new ResizeObserver(() => { if (!timer) next(); }); // appeared, or changed size after stopping: draw again
  function stop() { if (off) return; off = true; clearTimeout(timer); cancelAnimationFrame(raf); eye.disconnect(); for (const o of all) { o.c.remove(); o.c.width = o.c.height = 0; } px = img = null; bits.length = 0; }
  next(); eye.observe(host);
  return stop;
}
