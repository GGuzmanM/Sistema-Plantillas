// Cuentas del lote de la Fuse (2026-12-21): posición de cada pieza, choques, corte por capas y lugar de la etiqueta.
// Cada pieza guarda su forma sola ("tri", de pie, con la esquina en 0,0,0) y su lugar { m: giro 3×3 por filas, p: [x, y, z] }
// medido desde la esquina de la cámara: punto en la cámara = m · punto + p. Sin pantalla, para poder probarlo aparte.

export const IDENTIDAD = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const girarV = (m, v) => [0, 1, 2].map(i => m[3 * i] * v[0] + m[3 * i + 1] * v[1] + m[3 * i + 2] * v[2]);
export const porM = (a, b) => { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j]); return r; };
export function giroEje(eje, grados) {
  const a = grados * Math.PI / 180, recto = Math.abs(grados % 90) < 1e-9, c = recto ? Math.round(Math.cos(a)) : Math.cos(a), s = recto ? Math.round(Math.sin(a)) : Math.sin(a);
  return eje === 'x' ? [1, 0, 0, 0, c, -s, 0, s, c] : eje === 'y' ? [c, 0, s, 0, 1, 0, -s, 0, c] : [c, -s, 0, s, c, 0, 0, 0, 1];
}
export function enSuLugar(tri, { m, p }) {
  const o = new Float32Array(tri.length);
  for (let i = 0; i < tri.length; i += 3) {
    const x = tri[i], y = tri[i + 1], z = tri[i + 2];
    o[i] = m[0] * x + m[1] * y + m[2] * z + p[0]; o[i + 1] = m[3] * x + m[4] * y + m[5] * z + p[1]; o[i + 2] = m[6] * x + m[7] * y + m[8] * z + p[2];
  }
  return o;
}
export function caja3(tri) {
  const a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) { const v = tri[i + k]; if (v < a[k]) a[k] = v; if (v > b[k]) b[k] = v; }
  return [a, b];
}
// gira la pieza sobre su centro
export function girarPieza(lugar, tri, eje, grados) {
  const [a, b] = caja3(enSuLugar(tri, lugar)), c = a.map((v, i) => (v + b[i]) / 2), g = giroEje(eje, grados);
  const q = girarV(g, lugar.p.map((v, i) => v - c[i]));
  return { m: porM(g, lugar.m), p: q.map((v, i) => v + c[i]) };
}

// ---- choques: cada pieza se marca en una rejilla de 1,5 mm; si dos comparten una celda, se tocan o casi ----
const CELDA = 1.5, N = 512;
export function celdas(mundo) {
  const s = new Set(), pon = (x, y, z) => s.add((Math.floor(x / CELDA) + 128) + N * ((Math.floor(y / CELDA) + 128) + N * (Math.floor(z / CELDA) + 128)));
  for (let i = 0; i < mundo.length; i += 9) {
    const lado = (a, b) => Math.hypot(mundo[i + a] - mundo[i + b], mundo[i + a + 1] - mundo[i + b + 1], mundo[i + a + 2] - mundo[i + b + 2]);
    const n = Math.max(1, Math.ceil(Math.max(lado(3, 0), lado(6, 0), lado(6, 3)) / (CELDA * 0.8)));
    for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) {
      const u = a / n, v = b / n, w = 1 - u - v;
      pon(w * mundo[i] + u * mundo[i + 3] + v * mundo[i + 6], w * mundo[i + 1] + u * mundo[i + 4] + v * mundo[i + 7], w * mundo[i + 2] + u * mundo[i + 5] + v * mundo[i + 8]);
    }
  }
  return s;
}
export function choquesDe(ps) {   // ps: [{ id, caja, celdas }] → pares de id
  const r = [], cerca = (a, b) => [0, 1, 2].every(k => a[0][k] <= b[1][k] && b[0][k] <= a[1][k]);
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    if (!cerca(ps[i].caja, ps[j].caja)) continue;
    const [a, b] = ps[i].celdas.size < ps[j].celdas.size ? [ps[i], ps[j]] : [ps[j], ps[i]];
    for (const c of a.celdas) if (b.celdas.has(c)) { r.push([ps[i].id, ps[j].id]); break; }
  }
  return r;
}
// ¿está dentro de la cámara? Medido contra PreForm con los 9 materiales (2026-12-23): el borde depende del material, hasta
// 2,17 mm menos en X y 0,5 en Y, con esquinas redondas de 16 mm; se usa el peor caso. El techo sí va por material.
export function dentro(mundo, M, techo = 6, BX = 2.2, BY = 0.55, R = 16) {
  const X = M.x - BX, Y = M.y - BY, QX = BX + R, QY = BY + R;
  for (let i = 0; i < mundo.length; i += 3) {
    const x = mundo[i], y = mundo[i + 1], z = mundo[i + 2];
    if (x < BX || y < BY || z < -0.01 || x > X || y > Y || z > M.z - techo + 0.01) return false;
    const dx = x < QX ? QX - x : x > X - R ? x - X + R : 0, dy = y < QY ? QY - y : y > Y - R ? y - Y + R : 0;
    if (dx && dy && dx * dx + dy * dy > R * R + 0.1) return false;
  }
  return true;
}

// ---- corte a una altura: tramos [x1, y1, x2, y2, …] de una pieza ----
export function tramosEn(mundo, z) {
  const r = []; z += 1.3e-4;   // para no caer justo en un vértice
  for (let i = 0; i < mundo.length; i += 9) {
    const a = mundo[i + 2] - z, b = mundo[i + 5] - z, c = mundo[i + 8] - z;
    if ((a > 0) === (b > 0) && (b > 0) === (c > 0)) continue;
    for (const [p, s, d, e] of [[0, 3, a, b], [3, 6, b, c], [6, 0, c, a]]) {
      if ((d > 0) === (e > 0)) continue;
      const t = d / (d - e); r.push(mundo[i + p] + t * (mundo[i + s] - mundo[i + p]), mundo[i + p + 1] + t * (mundo[i + s + 1] - mundo[i + p + 1]));
    }
  }
  return r;
}
// pinta el corte relleno, fila por fila (par/impar); devuelve el área en mm²
export function pintarCorte(ctx, tramos, color, esc, alto) {
  const filas = new Map(); let area = 0;
  for (let i = 0; i < tramos.length; i += 4) {
    let [x1, y1, x2, y2] = [tramos[i] * esc, tramos[i + 1] * esc, tramos[i + 2] * esc, tramos[i + 3] * esc]; if (y1 > y2) [x1, y1, x2, y2] = [x2, y2, x1, y1];
    for (let f = Math.ceil(y1 - 0.5); f + 0.5 < y2; f++) { if (!filas.has(f)) filas.set(f, []); filas.get(f).push(x1 + (f + 0.5 - y1) / (y2 - y1) * (x2 - x1)); }
  }
  ctx.fillStyle = color;
  for (const [f, xs] of filas) { xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) { ctx.fillRect(xs[i], alto - f - 1, xs[i + 1] - xs[i], 1.02); area += xs[i + 1] - xs[i]; } }
  return area / esc / esc;
}

// ---- lugar de la etiqueta: por debajo de la plantilla, donde el texto queda más plano ----
// abajo = −1 o 1: hacia qué lado de Y mira la cara de abajo en la pieza de pie (X = ancho, Z = largo). El texto va a lo largo.
export function lugarEtiqueta(tri, abajo, largo, alto) {
  const P = 2, [a, b] = caja3(tri), nx = Math.ceil((b[0] - a[0]) / P) + 1, nz = Math.ceil((b[2] - a[2]) / P) + 1, h = new Float32Array(nx * nz).fill(NaN);
  for (let i = 0; i < tri.length; i += 9) {   // altura de la cara de abajo, vista de frente
    const x0 = tri[i], z0 = tri[i + 2], x1 = tri[i + 3], z1 = tri[i + 5], x2 = tri[i + 6], z2 = tri[i + 8], D = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0); if (Math.abs(D) < 1e-9) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(x0, x1, x2) - a[0]) / P)), i1 = Math.min(nx - 1, Math.floor((Math.max(x0, x1, x2) - a[0]) / P));
    const k0 = Math.max(0, Math.ceil((Math.min(z0, z1, z2) - a[2]) / P)), k1 = Math.min(nz - 1, Math.floor((Math.max(z0, z1, z2) - a[2]) / P));
    for (let k = k0; k <= k1; k++) for (let j = i0; j <= i1; j++) {
      const x = a[0] + j * P, z = a[2] + k * P, u = ((x - x0) * (z2 - z0) - (x2 - x0) * (z - z0)) / D, v = ((x1 - x0) * (z - z0) - (x - x0) * (z1 - z0)) / D;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = tri[i + 1] + u * (tri[i + 4] - tri[i + 1]) + v * (tri[i + 7] - tri[i + 1]), q = k * nx + j;
      if (Number.isNaN(h[q]) || y * abajo > h[q] * abajo) h[q] = y;
    }
  }
  const mx = Math.ceil((alto / 2 + 3) / P), mz = Math.ceil((largo / 2 + 3) / P); let mejor = null;
  for (let k = mz; k < nz - mz; k += 2) for (let j = mx; j < nx - mx; j++) {
    // plano que mejor calza: y = c + px·x + pz·z
    let n = 0, sy = 0, sxy = 0, szy = 0, sxx = 0, szz = 0, ok = true;
    for (let dk = -mz; dk <= mz && ok; dk++) for (let dj = -mx; dj <= mx; dj++) { const y = h[(k + dk) * nx + j + dj]; if (Number.isNaN(y)) { ok = false; break; } n++; sy += y; sxy += dj * y; szy += dk * y; sxx += dj * dj; szz += dk * dk; }
    if (!ok) continue;
    const c = sy / n, px = sxy / sxx, pz = szy / szz; let peor = 0;
    for (let dk = -mz; dk <= mz; dk++) for (let dj = -mx; dj <= mx; dj++) peor = Math.max(peor, Math.abs(h[(k + dk) * nx + j + dj] - c - px * dj - pz * dk));
    const nota = peor + 0.003 * P * Math.hypot(j - nx / 2, k - nz / 2);   // a igual planitud, cerca del medio
    if (!mejor || nota < mejor.nota) mejor = { nota, peor, j, k, px: px / P, pz: pz / P };
  }
  if (!mejor) return null;
  const u = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  return { punto: [a[0] + mejor.j * P, h[mejor.k * nx + mejor.j], a[2] + mejor.k * P], normal: u([-mejor.px * abajo, abajo, -mejor.pz * abajo]), lado: u([0, mejor.pz, 1]), desvio: mejor.peor };
}
