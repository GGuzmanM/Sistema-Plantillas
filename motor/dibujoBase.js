// Dibujo (SVG) en la base de la plantilla (Ernesto, 2026-12-21: "como la de Fusion, exporto un svg y lo extruyo").
//
// El dibujo llega como una imagen de tinta (0 a 255) recortada a lo dibujado: así se ve igual en todas las PC, aunque el
// SVG traiga letras de una fuente que otra PC no tiene. Se guarda comprimida por tramos (texto corto en la receta).
//
// La malla de la plantilla es muy gruesa para un logo: solo donde pasa el contorno del dibujo se parten sus triángulos
// de abajo hasta ~0,15 mm. Cada arista decide sola si se parte (mira solo sus dos puntas), así los dos triángulos que la
// comparten la parten igual y el sólido sigue cerrado. La cara de arriba y el canto no cambian.
//
// g.svg = [{ campo, x, y (mm, centro), giro (grados), ancho (mm), forma, prof (mm) }]
//   forma: 'grabado' (hundido) · 'relieve' (sobresale) · 'sello' (fondo hundido, dibujo a ras) · 'colores' (a ras, otra pieza)

export const FORMAS_DIBUJO = ['grabado', 'relieve', 'sello', 'colores'];
const PARED = 0.2, MARGEN_SELLO = 2.5, RADIO_SELLO = 2;   // mm
const ESPESOR_MIN = 1;                                     // lo que siempre queda de plantilla encima de lo hundido

// ---- imagen de tinta ↔ texto ----
export function comprimirTinta(m) {
  const b = []; for (let i = 0; i < m.length;) { const v = m[i]; let n = 1; while (n < 255 && i + n < m.length && m[i + n] === v) n++; b.push(v, n); i += n; }
  let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.slice(i, i + 0x8000)); return btoa(s);
}
export function leerTinta(t, n) {
  const s = atob(t), m = new Uint8Array(n); let k = 0;
  for (let i = 0; i + 1 < s.length; i += 2) { const v = s.charCodeAt(i), c = s.charCodeAt(i + 1); if (!c || k + c > n) throw new Error('dibujo dañado'); m.fill(v, k, k + c); k += c; }
  if (k !== n) throw new Error('dibujo dañado'); return m;
}

// ---- distancia con signo al contorno, en píxeles (+ = adentro), con el borde suave de la imagen ----
function edt(G, W, H) {
  const N = Math.max(W, H), f = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
  const una = (ini, paso, n) => {
    for (let q = 0; q < n; q++) f[q] = G[ini + q * paso];
    v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1, k = 0; q < n; q++) {
      let s; do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    for (let q = 0, k = 0; q < n; q++) { while (z[k + 1] < q) k++; G[ini + q * paso] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (let x = 0; x < W; x++) una(x, W, H);
  for (let y = 0; y < H; y++) una(y * W, 1, W);
}
export function campoDibujo(tinta, W0, H0) {
  const B = 2, W = W0 + 2 * B, H = H0 + 2 * B, INF = 1e10, fuera = new Float64Array(W * H).fill(INF), dentro = new Float64Array(W * H);
  for (let j = 0; j < H0; j++) for (let i = 0; i < W0; i++) {
    const a = tinta[j * W0 + i] / 255, q = (j + B) * W + i + B; if (!a) continue;
    if (a === 1) { fuera[q] = 0; dentro[q] = INF; } else { const d = 0.5 - a; fuera[q] = d > 0 ? d * d : 0; dentro[q] = d < 0 ? d * d : 0; }
  }
  edt(fuera, W, H); edt(dentro, W, H);
  const sd = new Float32Array(W * H); for (let q = 0; q < sd.length; q++) sd[q] = Math.sqrt(dentro[q]) - Math.sqrt(fuera[q]);
  // borde de 2 px vacío: la imagen va de B a B + W0
  return { W, H, B, W0, H0, sd };
}

// ---- cada dibujo puesto en su lugar ----
// visto desde abajo la X se ve al revés: se pone para leerse desde ahí, con los dedos arriba
export function aDibujo(d, x, y) {
  const a = (d.giro || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), p = -(x - d.x), q = -(y - d.y);
  return [p * c + q * s, -p * s + q * c];   // mm en el dibujo: a la derecha, hacia abajo
}
export function deDibujo(d, u, v) {
  const a = (d.giro || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [d.x - (u * c - v * s), d.y - (u * s + v * c)];
}
export const altoDibujo = d => d.ancho * d.campo.H0 / d.campo.W0;
export const mediosDibujo = d => { const m = d.forma === 'sello' ? MARGEN_SELLO : 0; return [d.ancho / 2 + m, altoDibujo(d) / 2 + m]; };
function preparar(d) {
  const C = d.campo, e = d.ancho / C.W0, h = altoDibujo(d), [mx, my] = mediosDibujo(d);
  // mm hasta el contorno del dibujo (+ adentro)
  const tinta = (u, v) => {
    const a = (u + d.ancho / 2) / e + C.B - 0.5, b = (v + h / 2) / e + C.B - 0.5, i0 = Math.min(Math.max(a, 0), C.W - 1.001), j0 = Math.min(Math.max(b, 0), C.H - 1.001);
    const i = Math.floor(i0), j = Math.floor(j0), s = i0 - i, t = j0 - j, q = j * C.W + i;
    return (((C.sd[q] * (1 - s) + C.sd[q + 1] * s) * (1 - t) + (C.sd[q + C.W] * (1 - s) + C.sd[q + C.W + 1] * s) * t) - Math.hypot(a - i0, b - j0)) * e;
  };
  const r = Math.min(RADIO_SELLO, mx, my);
  const sello = (u, v) => { const a = Math.abs(u) - mx + r, b = Math.abs(v) - my + r; return r - Math.hypot(Math.max(a, 0), Math.max(b, 0)) - Math.min(Math.max(a, b), 0); };
  return { d, tinta, sello, alcance: Math.hypot(mx, my) + 1 };
}
const pasa = s => Math.min(Math.max(s / PARED + 0.5, 0), 1);
// cuánto entra (+) o sale (−) la base en (x, y); `libre` = 0 en el canto … 1 adentro; `zt`, `zb` = arriba y abajo
function mover(P, x, y, zt, zb, libre, plano) {
  let entra = 0, sale = 0, marca = -9, quien = -1;
  if (libre > 0) P.forEach((p, k) => {
    if (Math.hypot(x - p.d.x, y - p.d.y) > p.alcance) return;
    const [u, v] = aDibujo(p.d, x, y), s = p.tinta(u, v); let w = s / PARED;
    if (p.d.forma === 'relieve') sale = Math.max(sale, pasa(s) * p.d.prof);
    else if (p.d.forma === 'sello') { const f = pasa(p.sello(u, v)); entra = Math.max(entra, f * (1 - pasa(s)) * p.d.prof); w = Math.min(p.sello(u, v), -s) / PARED; }
    else if (p.d.forma === 'grabado' || !plano) entra = Math.max(entra, pasa(s) * p.d.prof);
    if (w > marca) { marca = w; quien = k; }
  });
  entra = Math.min(entra, Math.max(zt - zb - ESPESOR_MIN, 0));
  const h = (entra - sale) * libre;
  return { h: Math.abs(h) < 0.005 ? 0 : h, marca, quien };
}

// Corrimiento de la base en un punto cualquiera, para el laminador de la cinta (solo lo que entra; de un solo color)
export function corrimientoBase(g) {
  const P = g.svg?.length ? g.svg.map(preparar) : null; if (!P) return null;
  return (x, y, zt, zb) => Math.max(mover(P, x, y, zt, zb, 1, true).h, 0);
}

// Cara de abajo con el dibujo. h = arista más corta que se parte (mm). plano = los dibujos de dos colores no se hunden.
// Devuelve { x, y, zb0 (sin dibujo), zb, marca, quien, idx } con los triángulos en el mismo sentido que la cara de arriba.
export function baseConDibujo(g, { paso = 0.15, plano = false } = {}) {
  const { ns, nr } = g, n = ns * nr, P = g.svg.map(preparar);
  const x = Array.from(g.x), y = Array.from(g.y), zt = Array.from(g.z), zb = Array.from(g.zb), dc = new Array(n);
  // distancia al canto: el dibujo no llega al borde (ahí la base se une con la pared)
  for (let i = 0; i < ns; i++) for (let k = 0; k < nr; k++) dc[i * nr + k] = Math.hypot(x[i * nr + k] - x[i * nr], y[i * nr + k] - y[i * nr]);
  // en la espina varios puntos son el mismo lugar: valen lo mismo
  const grupo = new Map(); for (let q = 0; q < n; q++) { const c = x[q] + ',' + y[q] + ',' + zt[q], l = grupo.get(c); if (l === undefined) grupo.set(c, q); else dc[l] = Math.max(dc[l], dc[q]); }
  for (let q = 0; q < n; q++) dc[q] = dc[grupo.get(x[q] + ',' + y[q] + ',' + zt[q])];

  const fijos = []; let T = [];
  const cerca = (a, b, c) => P.some(p => { const r = p.alcance;
    return Math.min(x[a], x[b], x[c]) < p.d.x + r && Math.max(x[a], x[b], x[c]) > p.d.x - r && Math.min(y[a], y[b], y[c]) < p.d.y + r && Math.max(y[a], y[b], y[c]) > p.d.y - r; });
  const pon = (a, b, c) => { if (cerca(a, b, c)) T.push(a, b, c); else fijos.push(a, b, c); };
  for (let i = 0; i < ns; i++) { const j = (i + 1) % ns; for (let k = 0; k < nr - 1; k++) { const a = i * nr + k, b = j * nr + k; pon(a, b, b + 1); pon(a, b + 1, a + 1); } }
  const parte = (a, b) => {
    const len = Math.hypot(x[a] - x[b], y[a] - y[b]); if (len <= paso || (dc[a] < 0.4 && dc[b] < 0.4)) return false;
    const mx = (x[a] + x[b]) / 2, my = (y[a] + y[b]) / 2, r = len / 2 + PARED / 2;
    return P.some(p => { const [u, v] = aDibujo(p.d, mx, my); return Math.abs(p.tinta(u, v)) <= r || (p.d.forma === 'sello' && Math.abs(p.sello(u, v)) <= r); });
  };
  for (let vuelta = 0; vuelta < 9; vuelta++) {
    const medio = new Map(), N = []; let hubo = false;
    const m = (a, b) => {
      const c = a < b ? a * 67108864 + b : b * 67108864 + a; let q = medio.get(c); if (q !== undefined) return q;
      if (!parte(a, b)) q = -1; else { q = x.length; hubo = true; for (const A of [x, y, zt, zb, dc]) A.push((A[a] + A[b]) / 2); }
      medio.set(c, q); return q;
    };
    for (let t = 0; t < T.length; t += 3) {
      let a = T[t], b = T[t + 1], c = T[t + 2], ab = m(a, b), bc = m(b, c), ca = m(c, a); const k = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (!k) { fijos.push(a, b, c); continue; }
      if (k === 3) { N.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); continue; }
      // se gira hasta que la arista partida (o la única sin partir) quede primera
      for (let i = 0; i < 2 && (k === 1 ? ab < 0 : ab >= 0); i++) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab];
      if (k === 1) N.push(a, ab, c, ab, b, c); else N.push(a, b, bc, a, bc, ca, ca, bc, c);
    }
    T = N; if (!hubo) break;
  }
  const idx = Uint32Array.from([...troceado(fijos), ...troceado(T)].flat()), N = x.length, zb1 = Float32Array.from(zb), marca = new Float32Array(N).fill(-9), quien = new Int8Array(N).fill(-1);
  for (let q = 0; q < N; q++) { const r = mover(P, x[q], y[q], zt[q], zb[q], Math.min(Math.max((dc[q] - 0.4) / 0.6, 0), 1), plano); if (r.h) zb1[q] = zb[q] + r.h; marca[q] = r.marca; quien[q] = r.quien; }
  return { x: Float32Array.from(x), y: Float32Array.from(y), zb0: Float32Array.from(zb), zt: Float32Array.from(zt), zb: zb1, marca, quien, idx };
}
const troceado = a => { const R = []; for (let i = 0; i < a.length; i += 50000) R.push(a.slice(i, i + 50000)); return R; };

// La pieza del dibujo de "dos colores": llena justo lo que la plantilla deja hundido (mismo lugar, se cargan juntas).
export function piezaDibujo(g) {
  const svg = (g.svg ?? []).filter(d => d.forma === 'colores'); if (!svg.length) return null;
  const b = baseConDibujo({ ...g, svg }), { x, y, zb0, zb, idx } = b, tri = []; let area = 0;
  for (let i = 0; i < g.ns; i++) { const j = ((i + 1) % g.ns) * g.nr; area += g.x[i * g.nr] * g.y[j] - g.x[j] * g.y[i * g.nr]; }
  const cara = (A, B, C) => { if (igual(A, B) || igual(B, C) || igual(A, C)) return; if (area > 0) tri.push(...A, ...B, ...C); else tri.push(...A, ...C, ...B); };
  // triángulos con algo hundido; donde dos trazos casi se tocan, una arista sin hundir queda entre dos de ellos y la
  // pieza se pellizcaba ahí: se le da 0,02 mm en el medio
  const L = [], usos = new Map(), clave = (a, b) => { const A = x[a] + ',' + y[a], B = x[b] + ',' + y[b]; return A < B ? A + '|' + B : B + '|' + A; };
  const seca = q => zb[q] === zb0[q], mismo = (a, b) => x[a] === x[b] && y[a] === y[b];
  for (let t = 0; t < idx.length; t += 3) {
    const [p, q, r] = [idx[t], idx[t + 1], idx[t + 2]]; if ((seca(p) && seca(q) && seca(r)) || mismo(p, q) || mismo(q, r) || mismo(p, r)) continue;
    L.push([p, q, r]); for (const [a, c] of [[p, q], [q, r], [r, p]]) if (seca(a) && seca(c)) { const k = clave(a, c); usos.set(k, (usos.get(k) ?? 0) + 1); }
  }
  for (const [p, q, r] of L) {
    const F = [];   // vuelta del triángulo: [x, y, abajo, arriba]
    let desde = -1;
    for (const [a, c] of [[p, q], [q, r], [r, p]]) {
      F.push([x[a], y[a], zb0[a], zb[a]]);
      if (seca(a) && seca(c) && usos.get(clave(a, c)) > 1) { const z = (zb0[a] + zb0[c]) / 2; if (desde < 0) desde = F.length; F.push([(x[a] + x[c]) / 2, (y[a] + y[c]) / 2, z, z + 0.02]); }
    }
    const V = desde > 0 ? [...F.slice(desde), ...F.slice(0, desde)] : F, ab = v => [v[0], v[1], v[2]], ar = v => [v[0], v[1], v[3]];
    for (let i = 1; i < V.length - 1; i++) { cara(ar(V[0]), ar(V[i]), ar(V[i + 1])); cara(ab(V[0]), ab(V[i + 1]), ab(V[i])); }
  }
  return tri.length ? new Float32Array(tri) : null;
}
const igual = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

// ---- para las colas: el dibujo viaja con la forma de la plantilla ----
export const svgACola = g => g.svg?.length ? g.svg.map(({ campo, ...d }) => ({ ...d, W: campo.W0, H: campo.H0, tinta: campo.texto })) : undefined;
const campos = new Map();
export function campoDe(tinta, W, H) {
  const k = W + 'x' + H + ':' + tinta; let c = campos.get(k);
  if (!c) { c = campoDibujo(leerTinta(tinta, W * H), W, H); c.texto = tinta; if (campos.size > 24) campos.delete(campos.keys().next().value); campos.set(k, c); }
  return c;
}
export const svgDeCola = l => Array.isArray(l) && l.length ? l.map(({ W, H, tinta, ...d }) => ({ ...d, campo: campoDe(tinta, W, H) })) : undefined;
