// Plantilla en 3D de la portada de Inicio (rediseño, Ernesto 2026-12-14; salió de pruebas/maqueta_final). Muestra el
// último diseño guardado. El lienzo cubre toda la portada, por detrás del texto, y se centra en el hueco libre de la
// derecha: así al mover la plantilla nunca se corta.
import { crearVisor } from './visor.js';

let lienzo = null, visor = null, medidas = null;   // medidas = { pies: [{ g, ox }], largo }
const OX = { izq: -60, der: 60 };

// Par en blanco; los elementos en celeste
function malla(g, ox) {
  const { ns, nr, x, y, z } = g, n = ns * nr, N = 2 * n + 2 * ns;
  const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), col = new Float32Array(N * 3), col2 = new Float32Array(N * 3), marca = new Float32Array(N);
  const zb = q => z[q] - 1.4, b = 2 * n, idx = [];   // lámina fina, como al diseñar
  for (let q = 0; q < n; q++) { pos.set([x[q] + ox, y[q], z[q]], 3 * q); pos.set([x[q] + ox, y[q], zb(q)], 3 * (n + q)); }
  for (let i = 0; i < ns; i++) { const q = i * nr; pos.set([x[q] + ox, y[q], z[q]], 3 * (b + i)); pos.set([x[q] + ox, y[q], zb(q)], 3 * (b + ns + i)); }
  for (let i = 0; i < ns; i++) {
    const j = (i + 1) % ns;
    for (let k = 0; k < nr - 1; k++) { const a = i * nr + k, c = j * nr + k; idx.push(a, c, c + 1, a, c + 1, a + 1, n + a, n + c, n + c + 1, n + a, n + c + 1, n + a + 1); }
    idx.push(b + i, b + ns + i, b + ns + j, b + i, b + ns + j, b + j);
  }
  for (let k = 0; k < idx.length; k += 3) {
    const [a, c, d] = [3 * idx[k], 3 * idx[k + 1], 3 * idx[k + 2]], u = [0, 1, 2].map(i => pos[c + i] - pos[a + i]), v = [0, 1, 2].map(i => pos[d + i] - pos[a + i]);
    const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const p of [a, c, d]) for (let i = 0; i < 3; i++) nor[p + i] += m[i];
  }
  for (let v = 0; v < nor.length; v += 3) { const l = Math.hypot(nor[v], nor[v + 1], nor[v + 2]) || 1; nor[v] /= l; nor[v + 1] /= l; nor[v + 2] /= l; }
  for (let v = 0; v < N; v++) { const f = v < n ? 1 : .72; col.set([.99 * f, .99 * f, .985 * f], 3 * v); col2.set([.22, .62, 1], 3 * v); }
  for (const ap of g.aportes ?? []) for (let q = 0; q < n; q++) marca[q] = Math.max(marca[q], Math.min(Math.abs(ap[q]) / .5, 1));
  return { pos, nor, idx: new Uint32Array(idx), col, col2, marca };
}

// centra el lienzo en el hueco (#portadaLugar) y ajusta el tamaño para que el par entre entero
function ubicar() {
  const caja = lienzo?.parentElement, hueco = caja?.querySelector('#portadaLugar'); if (!hueco || !medidas) return;
  const c = caja.getBoundingClientRect(), h = hueco.getBoundingClientRect(); if (!(c.width > 0 && h.width > 0)) return;
  const eje = (m, largo) => m >= largo / 2 ? [0, 2 * m] : [2 * m - largo, 2 * (largo - m)];
  const [x, w] = eje(h.left + h.width / 2 - c.left, c.width), [y, a] = eje(h.top + h.height / 2 - c.top, c.height);
  Object.assign(lienzo.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: a + 'px' });
  const L = medidas.largo, libre = [h.width * .94, h.height * .86]; let k = 160;
  const pone = () => visor.encuadrar([-k, L / 2 - k, 8 - k, k, L / 2 + k, 8 + k]);
  for (let v = 0; v < 3; v++) {
    pone(); visor.captura('3d');   // dibuja en el acto con esa vista, para poder medir
    let m = 0;
    for (const { g, ox } of medidas.pies) for (let q = 0; q < g.ns * g.nr; q += 7) {
      const t = visor.proyectar([g.x[q] + ox, g.y[q], g.z[q]]);
      if (t) m = Math.max(m, Math.abs(t.x - w / 2) / (libre[0] / 2), Math.abs(t.y - a / 2) / (libre[1] / 2));
    }
    if (m) k *= m;
  }
  pone(); visor.vista('3d');
}

// caja = la portada; par = { izq, der } de generar(). Sin placa 3D la portada queda igual, sin la plantilla.
export function montarPortada(caja, par) {
  if (!caja || !par) return;
  if (!lienzo) {
    lienzo = document.createElement('canvas'); lienzo.className = 'vivo'; lienzo.setAttribute('aria-label', 'Último diseño en 3D; arrastre para moverlo y con el botón derecho para girarlo');
    try { visor = crearVisor(lienzo); } catch { visor = null; }
    let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => lienzo.isConnected && ubicar(), 150); });
    // en Inicio la rueda baja la página; para acercar la plantilla, Ctrl + rueda
    document.addEventListener('wheel', ev => { if (ev.target === lienzo && !ev.ctrlKey) ev.stopImmediatePropagation(); }, { capture: true, passive: true });
  }
  if (!visor) return;
  caja.prepend(lienzo);
  const pies = ['izq', 'der'].map(p => ({ g: par[p], ox: OX[p] }));
  let y1 = 0; for (const { g } of pies) for (const v of g.y) y1 = Math.max(y1, v);
  medidas = { pies, largo: y1 };
  visor.poner(pies.map(({ g, ox }) => malla(g, ox)));
  ubicar();
}
