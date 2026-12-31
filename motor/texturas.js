// Texturas por debajo de la 3/4 hueca (Ernesto, 2026-12-30: eligió estas de la maqueta pruebas/maqueta_texturas.html).
// Ocupan la misma zona que las nervaduras (g.nervW). Dos clases:
//   relieve: 'nervaduras' y 'olas' (y el relieve de 'yy') se hacen en plantilla.js moviendo la cara de abajo;
//   huecos de lado a lado: 'y', 'ranuras' y 'yy'. La plantilla los lleva como lista (g.huecos) y se cortan recién al
//   armar el sólido (STL, cola de impresión) y al dibujarla en 3D, así medidas, elementos y dibujos siguen igual.
// Un hueco = tramos [ax, ay, bx, by, radio] unidos (mm).
import { aDibujo, mediosDibujo } from './dibujoBase.js';

export const TEXTURAS = { nervaduras: 'Nervaduras', olas: 'Olas', y: 'Huecos en Y', ranuras: 'Ranuras ovaladas', yy: 'Y alternadas' };
export const TEXTURAS_HUECAS = ['y', 'ranuras', 'yy'];
const s3 = u => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

// ---- relieves: 1 = cresta, 0 = fondo ----
export const olas = (X, Y, xm, P) => 0.5 + 0.5 * Math.cos(2 * Math.PI * (Y - 3.6 * Math.cos(2 * Math.PI * (X - xm) / 27)) / P);
export const relieveYY = s => 0.12 + 0.88 * s3((-s - 0.5) / 1.9);   // fondo bajo junto al hueco y cresta entre ellos

// ---- lista de huecos ----
// x, y, w = puntos de la malla y cuánto hay de textura en cada uno. En el pie derecho (espejo) se arma con la X al revés
export function huecosDeTextura(textura, x, y, w, espejo) {
  const e = espejo ? -1 : 1; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let q = 0; q < w.length; q++) if (w[q] > 0.5) { x0 = Math.min(x0, e * x[q]); x1 = Math.max(x1, e * x[q]); y0 = Math.min(y0, y[q]); y1 = Math.max(y1, y[q]); }
  if (!(x1 > x0)) return [];
  // distancia hacia adentro de la zona, en una grilla de 1 mm
  const gx = Math.floor(x0) - 3, gy = Math.floor(y0) - 3, W = Math.ceil(x1) + 4 - gx, H = Math.ceil(y1) + 4 - gy, m = new Uint8Array(W * H), D = new Float32Array(W * H);
  for (let q = 0; q < w.length; q++) if (w[q] > 0.5) m[Math.round(y[q] - gy) * W + Math.round(e * x[q] - gx)] = 1;
  for (let k = 0; k < 2; k++) { const a = m.slice(); for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const p = j * W + i; if (!a[p] && a[p - 1] + a[p + 1] + a[p - W] + a[p + W] >= 3) m[p] = 1; } }
  const F = []; for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const p = j * W + i; if (!m[p] && (m[p - 1] || m[p + 1] || m[p - W] || m[p + W])) F.push(i, j); }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { if (!m[j * W + i]) continue; let d = 1e9; for (let f = 0; f < F.length; f += 2) { const a = F[f] - i, b = F[f + 1] - j; d = Math.min(d, a * a + b * b); } D[j * W + i] = Math.sqrt(d); }
  const dentro = (X, Y) => { const a = X - gx, b = Y - gy; if (a < 0 || b < 0 || a >= W - 1 || b >= H - 1) return 0; const i = a | 0, j = b | 0, s = a - i, t = b - j, p = j * W + i; return (D[p] * (1 - s) + D[p + 1] * s) * (1 - t) + (D[p + W] * (1 - s) + D[p + W + 1] * s) * t; };
  const estrella = (X, Y, l, r, G) => G.map(g => [X, Y, X + l * Math.cos(g * Math.PI / 180), Y + l * Math.sin(g * Math.PI / 180), r]);
  // k = 0,65 junto al borde … 1 en el medio: hacia los bordes los huecos se achican
  const T = {
    y: { dx: 8, dy: 4 * Math.sqrt(3), en: (X, Y, i, j) => [X + (j & 1 ? 4 : 0), Y], haz: (X, Y, k) => estrella(X, Y, 4.9 * (0.75 + 0.25 * k), 0.8 * k, [0, 120, 240]) },
    ranuras: { dx: 4.7, dy: 9, en: (X, Y, i) => [X, Y + (i & 1 ? 4.5 : 0)], haz: (X, Y, k) => [[X, Y - 2 * k, X, Y + 2 * k, 1.25 * k]] },
    yy: { dx: 9, dy: 10.4, en: (X, Y) => [X, Y], haz: (X, Y, k, i) => estrella(X, Y, 4.6 * (0.75 + 0.25 * k), 0.95 * k, i & 1 ? [90, 210, 330] : [30, 150, 270]) },
  }[textura];
  const R = [], cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, n = Math.ceil((x1 - x0) / T.dx / 2) + 1, v = Math.ceil((y1 - y0) / T.dy / 2) + 1;
  for (let j = -v; j <= v; j++) for (let i = -n; i <= n; i++) {
    const [X, Y] = T.en(cx + i * T.dx, cy + j * T.dy, i, j), d = dentro(X, Y); if (d < 2) continue;
    const h = T.haz(X, Y, 0.65 + 0.35 * Math.min(Math.max((d - 3) / 12, 0), 1), i);
    if (h.every(([ax, ay, bx, by, r]) => Math.min(dentro(ax, ay), dentro(bx, by)) > r + 0.8)) R.push(h.map(([ax, ay, bx, by, r]) => [e * ax, ay, e * bx, by, r]));
  }
  return R;
}
// Los huecos que de verdad se cortan: donde hay un texto o dibujo en la base no van, para que se lea
export function huecosDe(g) {
  const H = g.huecos ?? []; if (!H.length || !g.svg?.length) return H;
  return H.filter(h => !g.svg.some(s => { const [mx, my] = mediosDibujo(s); return h.some(([ax, ay, bx, by, r]) => [[ax, ay], [bx, by]].some(([X, Y]) => { const [u, v] = aDibujo(s, X, Y); return Math.abs(u) < mx + r + 1.5 && Math.abs(v) < my + r + 1.5; })); }));
}
// mm hasta el borde del hueco más cercano (+ adentro); más lejos de `lejos` vale −lejos
export function campoHuecos(L, lejos = 2) {
  const C = 4, M = new Map(), k = (i, j) => i * 100003 + j;
  for (const h of L) for (const s of h) { const [ax, ay, bx, by, r] = s, m = r + lejos; for (let i = Math.floor((Math.min(ax, bx) - m) / C); i <= Math.floor((Math.max(ax, bx) + m) / C); i++) for (let j = Math.floor((Math.min(ay, by) - m) / C); j <= Math.floor((Math.max(ay, by) + m) / C); j++) { const c = k(i, j), l = M.get(c); if (l) l.push(s); else M.set(c, [s]); } }
  return (x, y) => {
    let m = -lejos; const l = M.get(k(Math.floor(x / C), Math.floor(y / C))); if (!l) return m;
    for (const [ax, ay, bx, by, r] of l) { const ux = bx - ax, uy = by - ay, t = Math.min(Math.max(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1), 0), 1), dx = x - ax - t * ux, dy = y - ay - t * uy; m = Math.max(m, r - Math.sqrt(dx * dx + dy * dy)); }
    return m;
  };
}

// ---- cortar ----
// Quita de los triángulos T (índices de a tres, sobre los puntos x, y) lo que cae en los huecos. Cerca del contorno los
// parte hasta `paso` mm y los corta justo por la línea. Cada arista decide sola, por el lugar de sus puntas, así dos
// triángulos vecinos (o puntos repetidos de la espina) quedan iguales y el sólido cierra.
// Devuelve { cara, pared (aristas del corte, de a dos), s, extender(A, m) } — extender agrega a cualquier dato por punto
// (m números por punto) los valores de los puntos nuevos.
export function cortar(x0, y0, T, campo, { paso = 0.22, borde = 0 } = {}) {
  const N0 = x0.length, x = Array.from(x0), y = Array.from(y0), s = new Array(N0), pa = [], pb = [], pt = [], cara = [], pared = [];
  for (let q = 0; q < N0; q++) s[q] = campo(x[q], y[q]);
  const nuevo = (a, b, t) => { pa.push(a); pb.push(b); pt.push(t); x.push(x[a] + (x[b] - x[a]) * t); y.push(y[a] + (y[b] - y[a]) * t); s.push(0); return x.length - 1; };
  const mismo = (a, b) => x[a] === x[b] && y[a] === y[b], alto = 67108864;
  let L = [];
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t], b = T[t + 1], c = T[t + 2]; if (mismo(a, b) || mismo(b, c) || mismo(a, c)) continue;
    const l = Math.max(Math.hypot(x[a] - x[b], y[a] - y[b]), Math.hypot(x[c] - x[b], y[c] - y[b]), Math.hypot(x[a] - x[c], y[a] - y[c]));
    if (Math.max(s[a], s[b], s[c]) < -(borde + l + 0.06)) cara.push(a, b, c); else L.push(a, b, c);
  }
  const fin = [];
  for (let v = 0; v < 6 && L.length; v++) {
    const medio = new Map(), N = [];
    const m = (a, b) => {
      const c = a < b ? a * alto + b : b * alto + a; let q = medio.get(c); if (q !== undefined) return q; q = -1;
      const l = Math.hypot(x[a] - x[b], y[a] - y[b]);
      if (l > paso) { const S = campo((x[a] + x[b]) / 2, (y[a] + y[b]) / 2); if (Math.abs(S) <= l / 2 + 0.05 || (borde && S < 0 && -S < borde + l / 2)) { q = nuevo(a, b, 0.5); s[q] = S; } }
      medio.set(c, q); return q;
    };
    for (let t = 0; t < L.length; t += 3) {
      let a = L[t], b = L[t + 1], c = L[t + 2], ab = m(a, b), bc = m(b, c), ca = m(c, a); const k = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (!k) { fin.push(a, b, c); continue; }
      if (k === 3) { N.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); continue; }
      for (let i = 0; i < 2 && (k === 1 ? ab < 0 : ab >= 0); i++) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab];
      if (k === 1) N.push(a, ab, c, ab, b, c); else N.push(a, b, bc, a, bc, ca, ca, bc, c);
    }
    L = N;
  }
  for (const q of L) fin.push(q);
  for (let q = 0; q < s.length; q++) if (Math.abs(s[q]) < 2e-3) s[q] = 2e-3;   // nunca justo en la línea
  const cruces = new Map();
  const cruce = (a, b) => {   // siempre contado desde la misma punta, para que dé exactamente el mismo número
    if (x[a] > x[b] || (x[a] === x[b] && y[a] > y[b])) [a, b] = [b, a];
    const c = a * alto + b; let q = cruces.get(c); if (q === undefined) { q = nuevo(a, b, s[a] / (s[a] - s[b])); cruces.set(c, q); } return q;
  };
  for (let t = 0; t < fin.length; t += 3) {
    let a = fin[t], b = fin[t + 1], c = fin[t + 2]; const n = (s[a] > 0) + (s[b] > 0) + (s[c] > 0);
    if (!n) { cara.push(a, b, c); continue; } if (n === 3) continue;
    const solo = n === 1; while ((s[a] > 0) !== solo) [a, b, c] = [b, c, a];   // a = el que está solo de su lado
    const p = cruce(a, b), r = cruce(a, c);
    if (solo) { cara.push(p, b, c, p, c, r); pared.push(r, p); } else { cara.push(a, p, r); pared.push(p, r); }
  }
  const total = x.length;
  const extender = (A, m = 1) => { const R = new Float64Array(total * m); R.set(A.length > N0 * m ? A.subarray(0, N0 * m) : A); for (let i = 0; i < pa.length; i++) { const o = (N0 + i) * m, a = pa[i] * m, b = pb[i] * m, t = pt[i]; for (let k = 0; k < m; k++) R[o + k] = R[a + k] + (R[b + k] - R[a + k]) * t; } return R; };
  return { x, y, s, cara, pared, total, extender };
}
// borde de cada hueco en cuarto de círculo, arriba y abajo: no raspa y el chorro entra parejo
export const BORDE_HUECO = 0.45;
export function redondear(c, zt, zb) {
  for (let q = 0; q < c.total; q++) { const d = Math.max(-c.s[q], 0); if (d >= BORDE_HUECO) continue; const R = Math.min(BORDE_HUECO, 0.3 * (zt[q] - zb[q])); if (d >= R) continue; const h = R - Math.sqrt(Math.max(R * R - (R - d) ** 2, 0)); zt[q] -= h; zb[q] += h; }
}

// ---- sólido con los huecos ----
// base = { x, y, zt, zb, idx } con el mismo sentido que la cara de arriba; contorno = puntos del borde, en orden
export function solidoCalado(base, contorno, L, alReves) {
  const c = cortar(base.x, base.y, base.idx, campoHuecos(L), { borde: BORDE_HUECO }), zt = c.extender(base.zt), zb = c.extender(base.zb); redondear(c, zt, zb);
  const n = contorno.length, R = new Float32Array(9 * (2 * c.cara.length / 3 + c.pared.length + 2 * n)); let o = 0;
  const f = Math.fround, p = (q, z) => { R[o++] = c.x[q]; R[o++] = c.y[q]; R[o++] = z[q]; };
  const igual = (a, za, b, zc) => f(c.x[a]) === f(c.x[b]) && f(c.y[a]) === f(c.y[b]) && f(za[a]) === f(zc[b]);
  const t = (a, za, b, zc, d, zd) => { if (igual(a, za, b, zc) || igual(b, zc, d, zd) || igual(a, za, d, zd)) return; p(a, za); if (alReves) { p(d, zd); p(b, zc); } else { p(b, zc); p(d, zd); } };
  for (let i = 0; i < c.cara.length; i += 3) { const [a, b, d] = [c.cara[i], c.cara[i + 1], c.cara[i + 2]]; t(a, zt, b, zt, d, zt); t(a, zb, d, zb, b, zb); }
  const muro = (a, b) => { t(b, zt, a, zt, a, zb); t(b, zt, a, zb, b, zb); };
  for (let i = 0; i < n; i++) muro(contorno[i], contorno[(i + 1) % n]);
  for (let i = 0; i < c.pared.length; i += 2) muro(c.pared[i], c.pared[i + 1]);
  return R.slice(0, o);
}

// ---- para las colas: los huecos viajan con la forma ----
export const huecosACola = g => g.huecos?.length ? g.huecos.map(h => h.map(t => t.map(v => Math.round(v * 1000) / 1000))) : undefined;
export const huecosDeCola = l => Array.isArray(l) && l.length && l.length < 5000 && l.every(h => Array.isArray(h) && h.length < 10 && h.every(t => Array.isArray(t) && t.length === 5 && t.every(Number.isFinite))) ? l : undefined;
