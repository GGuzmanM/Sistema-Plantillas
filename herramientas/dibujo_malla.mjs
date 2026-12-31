// Dibuja una malla sin perspectiva en un PNG (2026-12-26). Lo usan guia_rostro.mjs y guia_miembro.mjs.
// v = { x: p → mm a la derecha, prof: p → cercanía, x0, x1, y1: alto de arriba, luz }. Devuelve punto → [%, %] en la imagen.
import fs from 'fs'; import zlib from 'zlib';
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
const png = (w, h, rgb) => {
  const parte = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), r = Buffer.alloc(d.length + 12); r.writeUInt32BE(d.length); b.copy(r, 4); r.writeUInt32BE(crc(b), d.length + 8); return r; };
  const c = Buffer.alloc(13); c.writeUInt32BE(w); c.writeUInt32BE(h, 4); c.set([8, 2, 0, 0, 0], 8); const f = Buffer.alloc(h * (w * 3 + 1)); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(f, y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), parte('IHDR', c), parte('IDAT', zlib.deflateSync(f, { level: 9 })), parte('IEND', Buffer.alloc(0))]);
};
export function dibujar(archivo, { V, F, N }, v, W, H, E = 2) {
  const w = W * E, h = H * E, e = w / (v.x1 - v.x0), prof = new Float32Array(w * h).fill(-1e9), luz = new Float32Array(w * h).fill(-1), L = v.luz.map(x => x / Math.hypot(...v.luz));
  const P = i => [V[3 * i], V[3 * i + 1], V[3 * i + 2]], X = p => (v.x(p) - v.x0) * e, Y = p => (v.y1 - p[2]) * e;
  for (let f = 0; f < F.length; f += 3) {
    const t = [F[f], F[f + 1], F[f + 2]], p = t.map(P), x = p.map(X), y = p.map(Y), z = p.map(v.prof), s = t.map(i => .3 + .72 * Math.max(0, N[3 * i] * L[0] + N[3 * i + 1] * L[1] + N[3 * i + 2] * L[2])), det = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]); if (Math.abs(det) < 1e-9) continue;
    for (let j = Math.max(0, Math.ceil(Math.min(...y))); j <= Math.min(h - 1, Math.max(...y)); j++) for (let i = Math.max(0, Math.ceil(Math.min(...x))); i <= Math.min(w - 1, Math.max(...x)); i++) {
      const b = ((i - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (j - y[0])) / det, c = ((x[1] - x[0]) * (j - y[0]) - (i - x[0]) * (y[1] - y[0])) / det; if (b < 0 || c < 0 || b + c > 1) continue;
      const q = z[0] + b * (z[1] - z[0]) + c * (z[2] - z[0]), k = j * w + i; if (q > prof[k]) { prof[k] = q; luz[k] = s[0] + b * (s[1] - s[0]) + c * (s[2] - s[0]); }
    }
  }
  const rgb = new Uint8Array(W * H * 3), piel = [222, 189, 168], fondo = [225, 236, 234];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) for (let k = 0; k < 3; k++) { let s = 0; for (let q = 0; q < E * E; q++) { const l = luz[(j * E + (q >> 1)) * w + i * E + (q & 1)]; s += l < 0 ? fondo[k] : Math.min(255, piel[k] * l * 1.08); } rgb[(j * W + i) * 3 + k] = s / (E * E); }
  fs.writeFileSync(archivo, png(W, H, rgb));
  return p => [X(p) / w * 100, Y(p) / h * 100].map(x => +x.toFixed(1));
}
