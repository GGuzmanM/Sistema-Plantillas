// Propuesta del arco desde el escaneo (Ernesto, 2026-12-01). En vez de deformar la superficie con el escaneo (eso
// hace el contacto total), busca el "Alto de arco" y el "Mover ápice" con que el arco de la horma se parece más a la
// planta del pie. El arco sigue siendo la curva limpia de la horma y la cima solo se mueve con esos dos valores, que
// el técnico ve y puede cambiar.

const suave = t => { t = Math.min(Math.max(t, 0), 1); return t * t * (3 - 2 * t); };

// Diferencia entre la planta del pie y la cara de arriba de la plantilla en la zona del arco.
// g = plantilla generada (x, y, z de la cara de arriba); altura(x, y) = planta del pie alineada (o null).
// c: { largoPie, interno (1 = pie izquierdo, -1 = derecho), desde, hasta, transicion, pendienteMax }
// Misma zona que el contacto total: del 24 % al 66 % del largo del pie, solo del lado interno, sin el costado del
// pie (escaneo con más de 45°). Devuelve rms y media (mm; media > 0 = el pie queda más alto que la plantilla).
export function diferenciaArco(g, altura, c) {
  const { x, y, z } = g, n = z.length, base = c.largoPie;
  const a0 = c.desde ?? 0.24, a1 = c.hasta ?? 0.66, tr = c.transicion ?? 0.1;
  const zona = yy => { const u = yy / base; return suave((u - a0) / tr) * (1 - suave((u - (a1 - tr)) / tr)); };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let q = 0; q < n; q++) { x0 = Math.min(x0, x[q]); x1 = Math.max(x1, x[q]); y0 = Math.min(y0, y[q]); y1 = Math.max(y1, y[q]); }
  const paso = 2, nx = Math.ceil((x1 - x0) / paso) + 1, ny = Math.ceil((y1 - y0) / paso) + 1;
  const fx0 = new Float64Array(ny).fill(Infinity), fx1 = new Float64Array(ny).fill(-Infinity);
  for (let q = 0; q < n; q++) { const j = Math.round((y[q] - y0) / paso); fx0[j] = Math.min(fx0[j], x[q]); fx1[j] = Math.max(fx1[j], x[q]); }
  // por celda de 2 mm (los puntos de la plantilla no están parejos): diferencia media y peso medio
  const sd = new Float64Array(nx * ny), sw = new Float64Array(nx * ny), k = new Float64Array(nx * ny);
  for (let q = 0; q < n; q++) {
    let w = zona(y[q]); if (w <= 0) continue;
    if (c.interno) {
      const j = Math.round((y[q] - y0) / paso), a = fx0[j], b = fx1[j], v = b > a ? (x[q] - a) / (b - a) : 0.5;
      w *= suave(((c.interno > 0 ? v : 1 - v) - 0.3) / 0.3);
    }
    if (w <= 0.02) continue;
    const zp = altura(x[q], y[q]); if (zp == null) continue;
    const ax = altura(x[q] + 1.5, y[q]), bx = altura(x[q] - 1.5, y[q]), ay = altura(x[q], y[q] + 1.5), by = altura(x[q], y[q] - 1.5);
    if (ax == null || bx == null || ay == null || by == null) continue;
    if (Math.hypot(ax - bx, ay - by) / 3 > (c.pendienteMax ?? 1)) continue;
    const s = Math.round((y[q] - y0) / paso) * nx + Math.round((x[q] - x0) / paso);
    sd[s] += zp - z[q]; sw[s] += w; k[s]++;
  }
  let e2 = 0, e1 = 0, W = 0, celdas = 0;
  for (let s = 0; s < sd.length; s++) if (k[s]) {
    const d = sd[s] / k[s], w = sw[s] / k[s];
    e2 += w * d * d; e1 += w * d; W += w; celdas++;
  }
  return W > 0 ? { rms: Math.sqrt(e2 / W), media: e1 / W, celdas } : { rms: Infinity, media: 0, celdas: 0 };
}

// Busca alto y ápice. gen(alto, apice) → plantilla; inicio = { alto, apice } (los valores de ahora).
// Barrido grueso y después fino, alternando los dos valores (el alto se redondea a 0,5 mm y el ápice a 1 mm).
export function proponerArco(gen, altura, c, inicio, lim = {}) {
  const [aMin, aMax] = lim.alto ?? [4, 35], [mMin, mMax] = lim.apice ?? [-30, 30];
  const memo = new Map();
  const err = (a, m) => {
    a = Math.min(Math.max(Math.round(a * 2) / 2, aMin), aMax); m = Math.min(Math.max(Math.round(m), mMin), mMax);
    const key = a + '|' + m;
    if (!memo.has(key)) { let r; try { r = diferenciaArco(gen(a, m), altura, c); } catch { r = { rms: Infinity, media: 0, celdas: 0 }; } memo.set(key, { a, m, ...r }); }
    return memo.get(key);
  };
  const mejor = lista => lista.reduce((b, r) => (r.rms < b.rms ? r : b));
  const barrer = (desde, hasta, paso, f) => { const l = []; for (let v = desde; v <= hasta + 1e-9; v += paso) l.push(f(v)); return mejor(l); };
  const antes = err(inicio.alto, inicio.apice);
  let b = antes;
  b = barrer(Math.max(aMin, 6), Math.min(aMax, 30), 2, a => err(a, b.m));
  b = barrer(Math.max(mMin, -25), Math.min(mMax, 25), 5, m => err(b.a, m));
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    b = barrer(b.a - 1.5, b.a + 1.5, 0.5, a => err(a, b.m));
    b = barrer(b.m - 4, b.m + 4, 1, m => err(b.a, m));
  }
  return { alto: b.a, apice: b.m, rms: b.rms, media: b.media, celdas: b.celdas, antes, evaluaciones: memo.size };
}
