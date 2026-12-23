// Plantilla en 3D de la portada de Inicio (rediseño, Ernesto 2026-12-14; salió de pruebas/maqueta_final). Desde el
// 2026-12-16 muestra siempre una plantilla de muestra (ver inicio.js), pintada como la foto de referencia de Ernesto, y solo
// el pie derecho. El lienzo cubre toda la portada, por detrás del texto, y se centra en el hueco libre de la derecha.
import { crearVisor } from './visor.js';

let lienzo = null, visor = null, medidas = null;   // medidas = { pies: [{ g, ox }], largo, zb }

// Plantilla de muestra como la foto que mandó Ernesto (2026-12-16): sólido de base plana, arriba azul con perforaciones,
// abajo rojo y los costados en franjas rojo, amarillo, verde y azul. Las franjas van en proporción a la altura del
// costado, así se afinan hacia los dedos como en la foto.
const AZUL = [.2, .5, .86], AGUJERO = [.1, .27, .56], FRANJAS = [[0, .16, [.9, .3, .36]], [.16, .44, [.98, .84, .2]], [.44, .72, [.22, .66, .34]], [.72, 1, AZUL]];
// exportada: la usa también la portada de la guía (app/guia.js), con los dos pies
export function malla(g, ox, zb) {
  const { ns, nr, x, y, z } = g, n = ns * nr, pos = [], col = [], marca = [], idx = [];
  const punto = (px, py, pz, c, m = 0) => { pos.push(px + ox, py, pz); col.push(...c); marca.push(m); return pos.length / 3 - 1; };
  const tapa = (base, abajo) => {   // cara de arriba (o de abajo, plana) sobre la grilla de la plantilla
    for (let i = 0; i < ns; i++) {
      const j = (i + 1) % ns;
      for (let k = 0; k < nr - 1; k++) {
        const a = base + i * nr + k, c = base + j * nr + k;
        if (abajo) idx.push(a, c + 1, c, a, a + 1, c + 1); else idx.push(a, c, c + 1, a, c + 1, a + 1);
      }
    }
  };
  for (let q = 0; q < n; q++) punto(x[q], y[q], z[q], AZUL, 1);
  tapa(0, false);
  const b = pos.length / 3;
  for (let q = 0; q < n; q++) punto(x[q], y[q], zb, FRANJAS[0][2]);
  tapa(b, true);
  for (const [f0, f1, c] of FRANJAS) {   // costados: una tira por franja, con su color liso
    const s0 = pos.length / 3;
    for (let i = 0; i < ns; i++) { const q = i * nr, h = z[q] - zb; punto(x[q], y[q], zb + h * f0, c); punto(x[q], y[q], zb + h * f1, c); }
    for (let i = 0; i < ns; i++) { const j = (i + 1) % ns, a = s0 + 2 * i, d = s0 + 2 * j; idx.push(a, d, d + 1, a, d + 1, a + 1); }
  }
  const P = new Float32Array(pos), nor = new Float32Array(P.length);
  for (let k = 0; k < idx.length; k += 3) {
    const [a, c, d] = [3 * idx[k], 3 * idx[k + 1], 3 * idx[k + 2]], u = [0, 1, 2].map(i => P[c + i] - P[a + i]), v = [0, 1, 2].map(i => P[d + i] - P[a + i]);
    const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const p of [a, c, d]) for (let i = 0; i < 3; i++) nor[p + i] += m[i];
  }
  for (let v = 0; v < nor.length; v += 3) { const l = Math.hypot(nor[v], nor[v + 1], nor[v + 2]) || 1; nor[v] /= l; nor[v + 1] /= l; nor[v + 2] /= l; }
  const M = new Float32Array(marca);
  for (let q = 0; q < n; q++) if (Math.abs(nor[3 * q + 2]) < .75) M[q] = 0;   // sin agujeros en las paredes de la copa
  const col2 = new Float32Array(P.length); for (let v = 0; v < col2.length; v += 3) col2.set(AGUJERO, v);
  return { pos: P, nor, idx: new Uint32Array(idx), col: new Float32Array(col), col2, marca: M, puntos: 5.5 };
}

// centra el lienzo en el hueco (#portadaLugar) y ajusta el tamaño para que el par entre entero. Desde el 2026-12-16
// (Ernesto: al girarla se cortaba a la derecha) el tamaño también cuida que, girada en cualquier sentido dentro de lo
// que deja la portada (ELEV), la plantilla no se salga del recuadro azul.
// vista con que aparece (Ernesto, 2026-12-16: como su captura, talón arriba a la derecha y dedos abajo a la izquierda)
const INICIAL = { giro: 210, elev: 35 };
const ELEV = [-20, 35], GIROS = [];
for (let gi = 0; gi < 360; gi += 30) for (const el of [ELEV[0], 0, 20, ELEV[1]]) GIROS.push([gi, el]);
function ubicar() {
  const caja = lienzo?.parentElement, hueco = caja?.querySelector('#portadaLugar'); if (!hueco || !medidas) return;
  const c = caja.getBoundingClientRect(), h = hueco.getBoundingClientRect(); if (!(c.width > 0 && h.width > 0)) return;
  const eje = (m, largo) => m >= largo / 2 ? [0, 2 * m] : [2 * m - largo, 2 * (largo - m)];
  const cx = h.left + h.width / 2 - c.left, cy = h.top + h.height / 2 - c.top;
  const [x, w] = eje(cx, c.width), [y, a] = eje(cy, c.height);
  Object.assign(lienzo.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: a + 'px' });
  const L = medidas.largo, libre = [h.width * .94, h.height * .86];
  // girada: hasta el borde de la portada, con un margen
  const suelto = [2 * (Math.min(cx, c.width - cx) - 14), 2 * (Math.min(cy, c.height - cy) - 8)];
  // el contorno (arriba y abajo) basta: lo más saliente siempre está en el borde
  const pts = [];
  for (const { g, ox } of medidas.pies) for (let i = 0; i < g.ns; i += 3) { const q = i * g.nr; pts.push([g.x[q] + ox, g.y[q], g.z[q]], [g.x[q] + ox, g.y[q], medidas.zb]); }
  // proyección hecha aquí, con la misma cámara que el visor (sin perspectiva: medio alto = distancia × tan 15°, centrada
  // en la caja de encuadrar), sin dibujar: medir 60 vistas dibujándolas tardaba 2 s
  const tf = Math.tan(Math.PI / 12), cen = [0, L / 2, 8];
  const medir = ([giro, elev], [lx, ly], k) => {
    const g = giro * Math.PI / 180, e = elev * Math.PI / 180, d = k * Math.sqrt(3) / Math.sin(Math.PI / 12) * .92;
    const dir = [Math.cos(e) * Math.sin(g), -Math.cos(e) * Math.cos(g), Math.sin(e)];
    const up = [-Math.sin(e) * Math.sin(g), Math.sin(e) * Math.cos(g), Math.cos(e)];
    const der = [up[1] * dir[2] - up[2] * dir[1], up[2] * dir[0] - up[0] * dir[2], up[0] * dir[1] - up[1] * dir[0]];
    const px = a / 2 / (d * tf);   // píxeles por mm
    let m = 0;
    for (const p of pts) {
      const r = [p[0] - cen[0], p[1] - cen[1], p[2] - cen[2]];
      const sx = (r[0] * der[0] + r[1] * der[1] + r[2] * der[2]) * px, sy = (r[0] * up[0] + r[1] * up[1] + r[2] * up[2]) * px;
      m = Math.max(m, Math.abs(sx) / (lx / 2), Math.abs(sy) / (ly / 2));
    }
    return m;
  };
  const ini = [INICIAL.giro, INICIAL.elev];
  let k = 160;
  const pone = () => visor.encuadrar([-k, L / 2 - k, 8 - k, k, L / 2 + k, 8 + k]);
  for (let v = 0; v < 4; v++) {
    let m = medir(ini, libre, k);
    for (const gv of GIROS) m = Math.max(m, medir(gv, suelto, k));
    if (m) k *= m;
  }
  pone(); visor.girarA(INICIAL.giro, INICIAL.elev, true);
}

// caja = la portada; par = { izq, der } de generar(). Sin placa 3D la portada queda igual, sin la plantilla.
export function montarPortada(caja, par) {
  if (!caja || !par) return;
  if (!lienzo) {
    lienzo = document.createElement('canvas'); lienzo.className = 'vivo'; lienzo.setAttribute('aria-label', 'Plantilla de muestra en 3D; arrastre para girarla');
    lienzo.style.cursor = 'grab';
    try { visor = crearVisor(lienzo); } catch { visor = null; }
    let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => lienzo.isConnected && ubicar(), 150); });
    // La plantilla queda fija en su lugar (Ernesto, 2026-12-15): con cualquier botón solo se gira; no se mueve ni se
    // acerca. Se atrapa antes que el visor (fase de captura en document) para que su "mover" y su zoom no actúen.
    document.addEventListener('wheel', ev => { if (ev.target === lienzo) ev.stopImmediatePropagation(); }, { capture: true, passive: true });
    let giro = null;
    document.addEventListener('pointerdown', ev => {
      if (ev.target !== lienzo) return;
      ev.stopImmediatePropagation(); ev.preventDefault();
      giro = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
      try { lienzo.setPointerCapture(ev.pointerId); } catch {}
      lienzo.style.cursor = 'grabbing';
    }, { capture: true });
    document.addEventListener('pointermove', ev => {
      if (ev.target !== lienzo) return;
      ev.stopImmediatePropagation();
      if (!giro || ev.pointerId !== giro.id || !visor) return;
      // la elevación queda entre ELEV[0] y ELEV[1], los límites con que se midió el tamaño (orbitar suma dy × 0,4)
      const e = visor.camara().elev, dy = Math.max((ELEV[0] - e) / .4, Math.min((ELEV[1] - e) / .4, ev.clientY - giro.y));
      visor.orbitar(ev.clientX - giro.x, dy); giro.x = ev.clientX; giro.y = ev.clientY;
    }, { capture: true });
    const soltar = ev => {
      if (ev.target === lienzo) ev.stopImmediatePropagation();
      if (giro && ev.pointerId === giro.id) { giro = null; lienzo.style.cursor = 'grab'; }
    };
    document.addEventListener('pointerup', soltar, { capture: true });
    document.addEventListener('pointercancel', soltar, { capture: true });
    lienzo.addEventListener('dblclick', ev => { ev.stopImmediatePropagation(); ubicar(); });   // doble clic: vuelve a la vista inicial
  }
  if (!visor) return;
  caja.prepend(lienzo);
  // solo la plantilla derecha (Ernesto, 2026-12-16: el par se veía chico), corrida para quedar centrada a lo ancho
  const g = par.der; let x0 = Infinity, x1 = -Infinity; for (const v of g.x) { x0 = Math.min(x0, v); x1 = Math.max(x1, v); }
  const pies = [{ g, ox: -(x0 + x1) / 2 }];
  let y1 = 0; for (const { g } of pies) for (const v of g.y) y1 = Math.max(y1, v);
  medidas = { pies, largo: y1 };
  let z0 = Infinity; for (const { g } of pies) for (const v of g.z) z0 = Math.min(z0, v);
  medidas.zb = z0 - 2.5;
  visor.poner(pies.map(({ g, ox }) => malla(g, ox, medidas.zb)));
  ubicar();
}
