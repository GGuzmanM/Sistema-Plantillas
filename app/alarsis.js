// Fresado → Alarsis FH250 · 2 caras (MAQUETA, solo visual). Ernesto 2026-12-15: "más que todo algo visual, como una
// maqueta". Todavía no genera G-code ni toma las plantillas de la cola: los tacos y pacientes son de ejemplo.
//
// Máquina (ficha técnica y cotas generales FH250E V01): router Alarsis FH250 MM, ref. FH250EV3ALM5T40. Control Tex
// Computer Power I EtherCAT, cabezal MTC 5 CV 24.000 rpm ER32, 20 m/min, resolución 0,005 mm, vacío con turbina de
// 2,2 kW. Mesa de 1469 de ancho útil: zona 1 de 1250 con 8 ventosas en 2 columnas y zona 2 de 1170 (1090 de rejilla)
// con 3 × 3 celdas de vacío. Un taco de 350 × 260 entra en cada ventosa y en cada celda.
//
// Los tacos de EVA se fresan por las dos caras (elegido por Ernesto): 1) boca abajo, la base (descargas); 2) se voltea
// cada taco; 3) boca arriba, la superficie del pie y el contorno que suelta las plantillas. Cómo se ubica el taco al
// voltearlo (topes o pernos) está por definir: se elige aquí para verlo.
//
// Coordenadas de la mesa: X a lo largo de la máquina (0 = inicio de la zona 1), Y a lo ancho, Z arriba. En cada taco:
// x a lo largo del taco (va a lo ancho de la mesa), y a lo ancho, z arriba con 0 en la base.

import { crearVisor, crearCubo } from './visor.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sm = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

// ---- la mesa ----
const ANCHO = 1469, ZONA1 = 1250, ZONA2 = 1170, LARGO = ZONA1 + ZONA2;
const UTIL_X = 2450, UTIL_Y = 1250, PASO_Z = 150;   // web de Alarsis (alarsis.com/fh250): área útil y altura bajo el puente
const POS = [];
for (let f = 0; f < 4; f++) for (const [c, cy] of [[0, 332], [1, ANCHO - 332]])
  POS.push({ id: 'V' + (f * 2 + c + 1), zona: 1, cx: 26 + 140 + f * 306, cy, w: 280, h: 462, z: 16 });
for (let f = 0; f < 3; f++) for (let c = 0; c < 3; c++)
  POS.push({ id: 'R' + (f * 3 + c + 1), zona: 2, cx: ZONA1 + 40 + 363.3 * (f + 0.5), cy: 114 + 413.3 * (c + 0.5), w: 355, h: 405, z: 6 });
const CASA = { x: -400, y: ANCHO / 2, z: 140 };   // donde descansa el cabezal

// colores
const ROJO = [0.92, 0.12, 0.12], EVA = [0.87, 0.88, 0.91], NARANJA = [0.96, 0.55, 0.18], AZUL = [0, 0.27, 0.67], AMBAR = [0.93, 0.68, 0.15];
const COLORES = [[0.33, 0.58, 0.93], [0.55, 0.5, 0.92], [0.25, 0.7, 0.55], [0.9, 0.55, 0.3], [0.88, 0.45, 0.6], [0.45, 0.7, 0.3], [0.8, 0.62, 0.25], [0.35, 0.7, 0.8]];

// ---- mallas: se arman en listas y se juntan por transparencia (menos llamadas a la placa de video) ----
function nueva() { return { pos: [], nor: [], col: [], idx: [] }; }
function quad(m, P, col) {
  const b = m.pos.length / 3, u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], v = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
  for (const p of P) { m.pos.push(...p); m.nor.push(n[0] / l, n[1] / l, n[2] / l); m.col.push(...col); }
  m.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
}
// caja con las esquinas pasadas por tf (para girar el taco al voltearlo)
function caja(m, x0, y0, z0, x1, y1, z1, col, tf = (x, y, z) => [x, y, z]) {
  const c = (i, j, k) => tf(i ? x1 : x0, j ? y1 : y0, k ? z1 : z0);
  for (const F of [[[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]]) quad(m, F.map(v => c(...v)), col);
}
function cerrar(m, alfa = 1) { return { pos: new Float32Array(m.pos), nor: new Float32Array(m.nor), col: new Float32Array(m.col), idx: new Uint32Array(m.idx), alfa }; }
function juntar(lista) {
  const grupos = new Map();
  for (const m of lista) { if (!m || !m.idx.length) continue; const a = m.alfa ?? 1; if (!grupos.has(a)) grupos.set(a, []); grupos.get(a).push(m); }
  return [...grupos].map(([alfa, ms]) => {
    let nv = 0, ni = 0; for (const m of ms) { nv += m.pos.length; ni += m.idx.length; }
    const pos = new Float32Array(nv), nor = new Float32Array(nv), col = new Float32Array(nv), idx = new Uint32Array(ni);
    let o = 0, oi = 0;
    for (const m of ms) { pos.set(m.pos, o); nor.set(m.nor, o); col.set(m.col, o); const b = o / 3; for (let k = 0; k < m.idx.length; k++) idx[oi + k] = m.idx[k] + b; o += m.pos.length; oi += m.idx.length; }
    return { pos, nor, col, idx, alfa };
  });
}

// ---- la máquina (fija): mueble, mesa, ventosas, rejilla, panel ----
function mallaMaquina() {
  const m = nueva(), G1 = [0.8, 0.81, 0.84], G2 = [0.55, 0.57, 0.62], G3 = [0.36, 0.38, 0.43];
  caja(m, -620, -70, -720, LARGO + 60, ANCHO + 70, -24, G1);                 // mueble
  caja(m, -620, -110, -24, LARGO + 60, ANCHO + 110, 0, G2);                   // tablero
  caja(m, -620, -110, 0, LARGO + 60, -60, 46, G3); caja(m, -620, ANCHO + 60, 0, LARGO + 60, ANCHO + 110, 46, G3);   // guías
  caja(m, ZONA1 - 3, -60, 0, ZONA1 + 3, ANCHO + 60, 2, G3);                   // división de zonas
  // área útil de la web de Alarsis (2450 × 1250), centrada a lo ancho: línea azul sobre el tablero
  { const y0 = (ANCHO - UTIL_Y) / 2, y1 = y0 + UTIL_Y, x0 = (LARGO - UTIL_X) / 2, x1 = x0 + UTIL_X, e = 3;
    caja(m, x0, y0 - e, 0, x1, y0 + e, 3, AZUL); caja(m, x0, y1 - e, 0, x1, y1 + e, 3, AZUL);
    caja(m, x0 - e, y0, 0, x0 + e, y1, 3, AZUL); caja(m, x1 - e, y0, 0, x1 + e, y1, 3, AZUL); }
  for (const p of POS) {
    if (p.zona === 1) {
      // ventosa con sus dos bridas
      caja(m, p.cx - p.w / 2, p.cy - p.h / 2, 0, p.cx + p.w / 2, p.cy + p.h / 2, p.z, [0.45, 0.47, 0.52]);
      for (const s of [-1, 1]) caja(m, p.cx - 30, p.cy + s * (p.h / 2 + 4) - 22, 0, p.cx + 30, p.cy + s * (p.h / 2 + 4) + 22, 22, [0.2, 0.21, 0.24]);
    } else {
      // celda de rejilla con su cuadriculado
      caja(m, p.cx - p.w / 2, p.cy - p.h / 2, 0, p.cx + p.w / 2, p.cy + p.h / 2, p.z - 0.6, [0.5, 0.52, 0.57]);
      for (let k = 1; k < 8; k++) {
        const x = p.cx - p.w / 2 + (p.w * k) / 8, y = p.cy - p.h / 2 + (p.h * k) / 8;
        caja(m, x - 1.2, p.cy - p.h / 2, 0, x + 1.2, p.cy + p.h / 2, p.z, G3);
        caja(m, p.cx - p.w / 2, y - 1.2, 0, p.cx + p.w / 2, y + 1.2, p.z, G3);
      }
    }
  }
  // panel de control (Tex Computer, pantalla de 10") en su brazo
  caja(m, -560, -330, -720, -520, -290, 330, G2); caja(m, -560, -330, 290, -520, -70, 330, G2);
  caja(m, -590, -470, 330, -500, -270, 520, [0.15, 0.16, 0.19]);
  caja(m, -502, -450, 350, -496, -290, 500, [0.3, 0.45, 0.65]);
  return m;
}

// ---- pórtico y cabezal, con la punta de la fresa en (x, y, z) ----
function mallaCabezal(x, y, z) {
  const m = nueva(), Gb = [0.86, 0.87, 0.9], Gs = [0.72, 0.74, 0.77];
  for (const [y0, y1] of [[-110, -60], [ANCHO + 60, ANCHO + 110]]) caja(m, x - 190, y0, 46, x - 40, y1, 600, Gb);   // montantes
  caja(m, x - 190, -110, 470, x - 70, ANCHO + 110, 600, Gb);                                                   // viga
  caja(m, x - 70, y - 110, 300, x + 40, y + 110, 640, AZUL);                                                   // carro
  caja(m, x - 45, y - 45, z + 70, x + 45, y + 45, z + 300, Gs);                                                // motor 5 CV
  caja(m, x - 20, y - 20, z + 40, x + 20, y + 20, z + 70, [0.4, 0.42, 0.46]);                                  // pinza ER32
  caja(m, x - 5, y - 5, z, x + 5, y + 5, z + 40, [0.18, 0.18, 0.2]);                                           // fresa Ø 10
  return m;
}

// ---- plantilla de ejemplo (un pie del par), en coordenadas del taco ----
// s: talón (0) → dedos (1); u: lado externo (-1) → interno (+1). Base (B) con dos descargas: metatarsal y talón.
function plantillaDemo(Lp, lado) {
  const ns = 44, nr = 15, sg = lado === 'izq' ? 1 : -1, yc = sg * 57, n = ns * nr;
  const X = new Float32Array(n), Y = new Float32Array(n), T = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < ns; i++) {
    const s = i / (ns - 1);
    const redondo = s < 0.12 ? Math.sqrt(Math.max(0.006, 1 - ((0.12 - s) / 0.12) ** 2)) : s > 0.78 ? Math.sqrt(Math.max(0.006, 1 - ((s - 0.78) / 0.22) ** 2)) : 1;
    for (let j = 0; j < nr; j++) {
      const u = -1 + (2 * j) / (nr - 1), q = i * nr + j;
      let hw = (31 + 17 * sm(0.18, 0.66, s)) * redondo;
      if (u > 0) hw *= 1 - 0.2 * Math.exp(-(((s - 0.42) / 0.12) ** 2));   // el arco entra un poco del lado interno
      X[q] = -Lp / 2 + s * Lp; Y[q] = yc - sg * u * hw;
      T[q] = 3 + 4 * (1 - sm(0.3, 0.65, s)) + 9 * Math.abs(u) ** 3 * (1 - sm(0.22, 0.5, s)) + 13 * Math.max(0, u) ** 1.5 * Math.exp(-(((s - 0.42) / 0.13) ** 2));
      const d = 2.4 * Math.exp(-(((s - 0.71) / 0.065) ** 2) - (u / 0.5) ** 2) + 2 * Math.exp(-(((s - 0.14) / 0.06) ** 2) - (u / 0.42) ** 2);
      B[q] = d > 0.15 ? Math.min(d, T[q] - 1.5) : 0;
    }
  }
  return { ns, nr, X, Y, T, B };
}
// borde de la plantilla (vuelta cerrada por la orilla de la grilla)
function bordeDe(P) {
  const { ns, nr } = P, b = [];
  for (let i = 0; i < ns; i++) b.push(i * nr);
  for (let j = 1; j < nr; j++) b.push((ns - 1) * nr + j);
  for (let i = ns - 2; i >= 0; i--) b.push(i * nr + nr - 1);
  for (let j = nr - 2; j > 0; j--) b.push(j);
  return b;
}
// sólido de la plantilla: arriba T, abajo B y la pared; colArriba, colAbajo(q)
function mallaPlantilla(m, P, tf, colArriba, colAbajo) {
  const { ns, nr, X, Y, T, B } = P, n = ns * nr, b0 = m.pos.length / 3;
  const pos = [], col = [];
  for (let q = 0; q < n; q++) { pos.push(tf(X[q], Y[q], T[q])); col.push(colArriba); }
  for (let q = 0; q < n; q++) { pos.push(tf(X[q], Y[q], B[q])); col.push(colAbajo(q)); }
  const idx = [];
  for (let i = 0; i < ns - 1; i++) for (let j = 0; j < nr - 1; j++) {
    const a = i * nr + j, b = (i + 1) * nr + j, c = b + 1, d = a + 1;
    idx.push(a, b, c, a, c, d, n + a, n + c, n + b, n + a, n + d, n + c);
  }
  const borde = bordeDe(P);
  for (let k = 0; k < borde.length; k++) { const a = borde[k], c = borde[(k + 1) % borde.length]; idx.push(a, c, n + c, a, n + c, n + a); }
  // normales sumando las de los triángulos
  const nor = pos.map(() => [0, 0, 0]);
  for (let k = 0; k < idx.length; k += 3) {
    const [A, Bp, C] = [pos[idx[k]], pos[idx[k + 1]], pos[idx[k + 2]]];
    const u = [Bp[0] - A[0], Bp[1] - A[1], Bp[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const t of [idx[k], idx[k + 1], idx[k + 2]]) { nor[t][0] += N[0]; nor[t][1] += N[1]; nor[t][2] += N[2]; }
  }
  for (let t = 0; t < pos.length; t++) { const l = Math.hypot(...nor[t]) || 1; m.pos.push(...pos[t]); m.nor.push(nor[t][0] / l, nor[t][1] / l, nor[t][2] / l); m.col.push(...col[t]); }
  for (const v of idx) m.idx.push(b0 + v);
}
// corte del contorno visto desde arriba: una banda oscura de una fresa de ancho alrededor de la plantilla
function mallaContorno(m, P, tf, z, r = 5) {
  const borde = bordeDe(P), pts = borde.map(q => [P.X[q], P.Y[q]]), n = pts.length;
  let area = 0; for (let k = 0; k < n; k++) { const [a, b] = pts[k], [c, d] = pts[(k + 1) % n]; area += a * d - c * b; }
  const s = area > 0 ? 1 : -1;
  const fuera = pts.map((p, k) => {
    const a = pts[(k - 2 + n) % n], b = pts[(k + 2) % n], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    return [s * ty / l, -s * tx / l];
  });
  for (let k = 0; k < n; k++) {
    const k2 = (k + 1) % n, P0 = pts[k], P1 = pts[k2], N0 = fuera[k], N1 = fuera[k2];
    quad(m, [tf(P0[0] + N0[0] * 0.6, P0[1] + N0[1] * 0.6, z), tf(P1[0] + N1[0] * 0.6, P1[1] + N1[1] * 0.6, z),
      tf(P1[0] + N1[0] * 2 * r, P1[1] + N1[1] * 2 * r, z), tf(P0[0] + N0[0] * 2 * r, P0[1] + N0[1] * 2 * r, z)], [0.1, 0.2, 0.42]);
  }
}

// ---- estado (se mantiene al ir y volver de la pantalla) ----
const DEMO = ['Paciente demo A', 'Paciente demo B', 'Paciente demo C', 'Paciente demo D', 'Paciente demo E', 'Paciente demo F', 'Paciente demo G', 'Paciente demo H', 'Paciente demo I'];
const E = {
  taco: { largo: 350, ancho: 260, alto: 26 }, eje: 'largo', ref: 'topes', etapa: 1,
  tacos: new Map(),          // id de la posición → { paciente, talla, color, c1, vol, c2, giro (0 = boca arriba … 1 = boca abajo) }
  cab: { ...CASA }, ocupado: false,
};
let contador = 0;
function ponerTaco(id) {
  const k = contador++;
  E.tacos.set(id, { paciente: DEMO[k % DEMO.length], talla: 36 + ((k * 5) % 9), color: COLORES[k % COLORES.length], c1: false, vol: false, c2: false });
  ajustarEtapa();
}
// al cambiar de paso, los tacos quedan como corresponde a ese paso (sin hacer lo de ese paso)
function ajustarEtapa() {
  for (const t of E.tacos.values()) {
    if (E.etapa === 1) { t.c1 = false; t.vol = false; t.c2 = false; }
    if (E.etapa === 2) { t.c1 = true; t.vol = false; t.c2 = false; }
    if (E.etapa === 3) { t.c1 = true; t.vol = true; t.c2 = false; }
    t.giro = t.vol ? 0 : 1;
  }
}
if (!E.tacos.size) for (const id of ['R1', 'R2', 'R4', 'R5', 'V1', 'V2']) ponerTaco(id);

let soltarActual = null;
export function soltarAlarsis() { soltarActual?.(); soltarActual = null; }

export function pintarAlarsis(cuerpo) {
  soltarAlarsis();
  cuerpo.innerHTML = `<div class="inicio-titulo"><h2>Alarsis FH250 · 2 caras <span class="etq-beta">maqueta</span></h2>
      <span class="nota-fresado">Solo visual: los tacos son de ejemplo y todavía no se genera G-code.</span></div>
    <div class="fresado alarsis">
      <div class="fr-cola">
        <div class="fr-tit">Mesa de la máquina</div>
        <div id="alPos"></div>
        <button id="alLlenar">Llenar la rejilla (zona 2)</button>
        <button id="alVaciar">Vaciar la mesa</button>
        <p class="al-nota">Clic en una ventosa o celda del 3D para poner o quitar un taco.</p>
      </div>
      <div class="fr-centro">
        <div class="al-pasos" role="tablist">${[[1, 'Cara de abajo'], [2, 'Voltear'], [3, 'Cara de arriba']].map(([n, t]) =>
          `<button role="tab" data-etapa="${n}"><b>${n}</b> ${t}</button>`).join('<span class="al-flecha">→</span>')}</div>
        <div class="fr-visor"><canvas id="alLienzo"></canvas><canvas id="alCubo" class="fr-cubo" title="Clic en una cara o esquina para mirar desde ahí; arrastrar para girar"></canvas>
          <div class="fr-ayuda">Izquierdo: mover la vista · derecho: girar · rueda: acercar</div></div>
        <div class="al-explica" id="alExplica"></div>
        <div class="al-botones"><button class="primario" id="alSimular">▶ Simular este paso</button><button id="alSaltar">Ver terminado</button><button id="alReiniciar">Volver a empezar</button></div>
      </div>
      <div class="fr-opciones">
        <div class="fr-tit">Taco de EVA (mm)</div>
        <div class="fr-med">
          <label>Largo<input type="number" id="alLargo" min="150" max="460" step="1"></label>
          <label>Ancho<input type="number" id="alAncho" min="100" max="350" step="1"></label>
          <label>Alto<input type="number" id="alAlto" min="10" max="60" step="0.5"></label>
        </div>
        <div class="fr-tit">Volteo del taco</div>
        <select id="alEje"><option value="largo">A lo largo (gira sobre su eje largo)</option><option value="ancho">A lo ancho (gira sobre su eje corto)</option></select>
        <div class="fr-tit">Ubicación al voltear</div>
        <select id="alRef"><option value="topes">Topes en una esquina</option><option value="pernos">Pernos de centrado</option><option value="laser">Solo con el puntero láser</option><option value="nada">Por definir</option></select>
        <div class="fr-tit">La máquina</div>
        <dl class="al-ficha">
          <dt>Modelo</dt><dd>Alarsis FH250 MM</dd>
          <dt>Control</dt><dd>Tex Computer Power I EtherCAT</dd>
          <dt>Cabezal</dt><dd>ELTE 5 CV · 6.000–24.000 rpm · ER32</dd>
          <dt>Velocidad</dt><dd>20 m/min · resolución 0,005 mm (ajustable a 0,001)</dd>
          <dt>Área útil</dt><dd>2450 × 1250 mm (línea azul en el 3D) · 150 mm de paso bajo el puente</dd>
          <dt>Mesa</dt><dd>zona 1 de 1250 (8 ventosas) · zona 2 de 1170 (rejilla 3 × 3) · vacío con turbina de 2,2 kW</dd>
          <dt>Cero</dt><dd>palpador para Z · puntero láser para revisar X e Y</dd>
        </dl>
        <button id="alGcode" disabled title="Falta un G-code real del control Tex para copiar su formato">Generar G-code (pendiente)</button>
        <p class="al-nota">Para pasar de la maqueta a lo real falta: un G-code que ya haya corrido en esta máquina y decidir cómo se ubica el taco al voltearlo.</p>
      </div>
    </div>`;
  const $ = id => cuerpo.querySelector('#' + id);
  const lienzo = $('alLienzo');
  let visor;
  try { visor = crearVisor(lienzo); } catch (e) { cuerpo.querySelector('.fr-visor').innerHTML = `<p class="fr-mal">${esc(e.message)}</p>`; return; }
  crearCubo($('alCubo'), visor);
  let anim = 0, vivo = true;
  soltarActual = () => { vivo = false; cancelAnimationFrame(anim); E.ocupado = false; try { lienzo.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* ya suelto */ } };

  const fija = cerrar(mallaMaquina());
  const plantillas = new Map();   // talla:lado → plantilla de ejemplo
  const plantilla = (talla, lado) => { const k = talla + ':' + lado; if (!plantillas.has(k)) plantillas.set(k, plantillaDemo(talla * 6.67 - 2, lado)); return plantillas.get(k); };

  // de las coordenadas del taco a la mesa, con el volteo (giro 0 = boca arriba, 1 = boca abajo)
  function transformacion(p, giro) {
    const { largo: L, ancho: W, alto: H } = E.taco, a = Math.PI * giro, c = Math.cos(a), s = Math.sin(a);
    const lev = (E.eje === 'largo' ? W : L) / 2 * Math.sin(a) + 30 * Math.sin(a);   // se levanta para girar sin chocar con la mesa
    return (x, y, z) => {
      let lx = x, ly = y, lz = z - H / 2;
      if (E.eje === 'largo') { const ny = ly * c - lz * s, nz = ly * s + lz * c; ly = ny; lz = nz; }
      else { const nx = lx * c - lz * s, nz = lx * s + lz * c; lx = nx; lz = nz; }
      return [p.cx - ly, p.cy + lx, p.z + H / 2 + lz + lev];
    };
  }
  const fijo = p => (x, y, z) => [p.cx - y, p.cy + x, p.z + z];

  function mallasTaco(p, t) {
    const { largo: L, ancho: W, alto: H } = E.taco, tf = transformacion(p, t.giro), solido = nueva(), bloque = nueva();
    const hecho = E.etapa === 1 ? t.c1 : E.etapa === 3 ? t.c2 : true;
    // el EVA: macizo hasta que se fresa la cara de este paso; después transparente para ver las plantillas
    caja(bloque, -L / 2, -W / 2, 0, L / 2, W / 2, H, EVA, tf);
    const alfa = !hecho ? 0.94 : E.etapa === 3 ? 0.2 : 0.42;
    if (hecho) {
      const P = [plantilla(t.talla, 'izq'), plantilla(t.talla, 'der')];
      const arriba = E.etapa === 3 ? t.color : [0.78, 0.8, 0.85];
      for (const pl of P) mallaPlantilla(solido, pl, tf, arriba, q => (pl.B[q] > 0 ? NARANJA : [0.7, 0.72, 0.77]));
      if (E.etapa === 3) for (const pl of P) mallaContorno(solido, pl, tf, H + 0.4);
    }
    // referencia en la mesa (no gira con el taco)
    const ref = nueva(), f = fijo(p);
    if (E.ref === 'topes') { caja(ref, -L / 2 - 8, -W / 2 - 8, 0, -L / 2 + 90, -W / 2, 14, AMBAR, f); caja(ref, -L / 2 - 8, -W / 2, 0, -L / 2, -W / 2 + 90, 14, AMBAR, f); }
    // láser: el punto rojo de la máquina marca la esquina del taco (cruz en la esquina y el haz que baja del cabezal)
    if (E.ref === 'laser') {
      const x = -L / 2, y = -W / 2, z = H + 0.6;
      caja(ref, x - 18, y - 1.5, z, x + 18, y + 1.5, z + 0.6, ROJO, f); caja(ref, x - 1.5, y - 18, z, x + 1.5, y + 18, z + 0.6, ROJO, f);
      caja(ref, x - 4, y - 4, z, x + 4, y + 4, z + 1, ROJO, f);
      caja(ref, x - 1, y - 1, z, x + 1, y + 1, z + 420, [1, 0.45, 0.42], f);
    }
    if (E.ref === 'pernos') for (const [x, y] of E.eje === 'largo' ? [[-L / 2 + 14, 0], [L / 2 - 14, 0]] : [[0, -W / 2 + 14], [0, W / 2 - 14]]) caja(ref, x - 4, y - 4, -2, x + 4, y + 4, H + 8, AZUL, f);
    return [cerrar(solido), cerrar(ref), cerrar(bloque, alfa)];
  }

  // ---- dibujo (los tacos se rearman solo si cambian) ----
  const cache = new Map();
  function dibujar() {
    if (!vivo) return;
    const lista = [fija];
    for (const p of POS) {
      const t = E.tacos.get(p.id); if (!t) continue;
      const k = JSON.stringify([E.taco, E.eje, E.ref, E.etapa, t.c1, t.c2, t.giro]);
      if (cache.get(p.id)?.k !== k) cache.set(p.id, { k, m: mallasTaco(p, t) });
      lista.push(...cache.get(p.id).m);
    }
    lista.push(cerrar(mallaCabezal(E.cab.x, E.cab.y, E.cab.z)));
    visor.poner(juntar(lista));
  }
  const vistaInicial = () => { visor.girarA(-38, 34); visor.encuadrar([-500, -150, -150, LARGO + 80, ANCHO + 150, 500]); };

  // ---- paneles ----
  function pintarPos() {
    const fila = p => { const t = E.tacos.get(p.id);
      return `<label class="al-pos ${t ? 'si' : ''}"><input type="checkbox" data-pos="${p.id}" ${t ? 'checked' : ''} ${E.ocupado ? 'disabled' : ''}>
        <b>${p.id}</b>${t ? `<span class="fr-punto" style="background:rgb(${t.color.map(v => Math.round(v * 255))})"></span><span>${esc(t.paciente)} <small>T${t.talla}</small></span>` : '<span class="al-libre">libre</span>'}</label>`; };
    $('alPos').innerHTML = `<div class="al-zona">Zona 1 · ventosas</div>${POS.filter(p => p.zona === 1).map(fila).join('')}
      <div class="al-zona">Zona 2 · rejilla de vacío</div>${POS.filter(p => p.zona === 2).map(fila).join('')}`;
    $('alPos').querySelectorAll('[data-pos]').forEach(c => c.onchange = () => alternar(c.dataset.pos));
  }
  function alternar(id) {
    if (E.ocupado) return;
    if (E.tacos.has(id)) E.tacos.delete(id); else ponerTaco(id);
    pintarTodo();
  }
  function pintarExplica() {
    const n = E.tacos.size, eje = E.eje === 'largo' ? 'a lo largo' : 'a lo ancho';
    const ref = { topes: 'contra los topes de la esquina (amarillos)', pernos: 'encajándolo en los pernos de centrado (azules)', laser: 'a mano, sin topes, haciendo coincidir su esquina con el punto del puntero láser (rojo)', nada: '(cómo se ubica está por definir)' }[E.ref];
    const txt = {
      1: `<b>Cara de abajo.</b> El taco va boca abajo. La fresa hace las descargas de la base (en naranja). Como el taco está volteado, el programa refleja las coordenadas ${E.eje === 'largo' ? 'a lo ancho' : 'a lo largo'} del taco.`,
      2: `<b>Voltear.</b> Se gira cada taco ${eje} y se vuelve a apoyar ${ref}. Las descargas quedan abajo. Antes de seguir, ${E.ref === 'laser' ? '' : 'con el puntero láser de la máquina se revisa que el cero en X e Y caiga en la esquina del taco, y '}con el palpador se toma el cero en Z.`,
      3: `<b>Cara de arriba.</b> La superficie del pie y el contorno (en azul oscuro) que suelta las plantillas.`,
    }[E.etapa];
    $('alExplica').innerHTML = `${txt}<span>${n} ${n === 1 ? 'taco' : 'tacos'} · ${2 * n} plantillas</span>`;
    cuerpo.querySelectorAll('[data-etapa]').forEach(b => { const si = +b.dataset.etapa === E.etapa; b.classList.toggle('activo', si); b.setAttribute('aria-selected', si); });
    for (const id of ['alSimular', 'alSaltar', 'alReiniciar', 'alLlenar', 'alVaciar', 'alLargo', 'alAncho', 'alAlto', 'alEje', 'alRef']) $(id).disabled = E.ocupado;
    cuerpo.querySelectorAll('[data-etapa]').forEach(b => { b.disabled = E.ocupado; });
    const terminado = [...E.tacos.values()].every(t => (E.etapa === 1 ? t.c1 : E.etapa === 2 ? t.vol : t.c2));
    $('alSimular').textContent = E.ocupado ? 'Simulando…' : terminado && E.etapa < 3 && n ? `Seguir al paso ${E.etapa + 1} →` : '▶ Simular este paso';
  }
  function avisoMedidas() {
    const { largo: L, ancho: W } = E.taco, malas = [];
    if (W > 280 || L > 462) malas.push('no entra en las ventosas (280 × 462)');
    if (W > 355 || L > 405) malas.push('no entra en las celdas de la rejilla (355 × 405)');
    if (E.taco.alto + 16 > PASO_Z) malas.push(`no pasa bajo el puente (${PASO_Z} mm)`);
    return malas.length ? `El taco de ${L} × ${W} ${malas.join(' y ')}.` : '';
  }
  function pintarTodo() {
    pintarPos(); pintarExplica(); dibujar();
    const a = avisoMedidas(); let el = cuerpo.querySelector('.al-aviso');
    if (a && !el) { el = document.createElement('div'); el.className = 'fr-mal al-aviso'; $('alExplica').after(el); }
    if (el) { if (a) el.textContent = a; else el.remove(); }
  }

  // ---- animación ----
  const ordenados = () => POS.filter(p => E.tacos.has(p.id));
  const tween = (dur, fn) => new Promise(ok => {
    const t0 = performance.now();
    const paso = ahora => { if (!vivo) return ok(); const u = Math.min(1, (ahora - t0) / dur); fn(u * u * (3 - 2 * u)); dibujar(); if (u < 1) anim = requestAnimationFrame(paso); else ok(); };
    anim = requestAnimationFrame(paso);
  });
  async function irA(x, y, z) {
    const a = { ...E.cab }, d = Math.hypot(x - a.x, y - a.y);
    if (a.z < 120) await tween(250, u => { E.cab.z = a.z + (120 - a.z) * u; });
    const b = { ...E.cab };
    await tween(Math.min(1300, 250 + d * 0.5), u => { E.cab.x = b.x + (x - b.x) * u; E.cab.y = b.y + (y - b.y) * u; });
    const c = { ...E.cab };
    await tween(220, u => { E.cab.z = c.z + (z - c.z) * u; });
  }
  async function fresar(p) {
    // pasadas en zigzag sobre el taco (dibujo, no el recorrido real)
    const { largo: L, ancho: W, alto: H } = E.taco, zc = p.z + H - (E.etapa === 1 ? 1.5 : 6), filas = 5;
    await irA(p.cx - W / 2 + 25, p.cy - L / 2 + 25, zc);
    for (let k = 0; k < filas && vivo; k++) {
      const x = p.cx - W / 2 + 25 + ((W - 50) * k) / (filas - 1), x0 = E.cab.x;
      if (k) await tween(60, u => { E.cab.x = x0 + (x - x0) * u; });
      const y0 = E.cab.y, y1 = k % 2 ? p.cy - L / 2 + 25 : p.cy + L / 2 - 25;
      await tween(130, u => { E.cab.y = y0 + (y1 - y0) * u; });
    }
  }
  async function simular() {
    if (E.ocupado || !E.tacos.size) return;
    const terminado = [...E.tacos.values()].every(t => (E.etapa === 1 ? t.c1 : E.etapa === 2 ? t.vol : t.c2));
    if (terminado && E.etapa < 3) { E.etapa++; ajustarEtapa(); pintarTodo(); return; }
    if (terminado) { ajustarEtapa(); dibujar(); }
    E.ocupado = true; pintarTodo();
    try {
      for (const p of ordenados()) {
        if (!vivo) return;
        const t = E.tacos.get(p.id);
        if (E.etapa === 2) { await tween(900, u => { t.giro = 1 - u; }); t.vol = true; t.giro = 0; }
        else { await fresar(p); if (E.etapa === 1) t.c1 = true; else t.c2 = true; dibujar(); }
      }
      if (E.etapa !== 2) await irA(CASA.x, CASA.y, CASA.z);
    } finally { E.ocupado = false; if (vivo) pintarTodo(); }
  }
  function saltar() {
    for (const t of E.tacos.values()) { if (E.etapa === 1) t.c1 = true; else if (E.etapa === 2) { t.vol = true; t.giro = 0; } else t.c2 = true; }
    Object.assign(E.cab, CASA); pintarTodo();
  }

  // ---- controles ----
  cuerpo.querySelectorAll('[data-etapa]').forEach(b => b.onclick = () => { if (E.ocupado) return; E.etapa = +b.dataset.etapa; ajustarEtapa(); Object.assign(E.cab, CASA); pintarTodo(); });
  $('alSimular').onclick = simular;
  $('alSaltar').onclick = saltar;
  $('alReiniciar').onclick = () => { E.etapa = 1; ajustarEtapa(); Object.assign(E.cab, CASA); pintarTodo(); };
  $('alLlenar').onclick = () => { for (const p of POS) if (p.zona === 2 && !E.tacos.has(p.id)) ponerTaco(p.id); pintarTodo(); };
  $('alVaciar').onclick = () => { E.tacos.clear(); pintarTodo(); };
  for (const [id, k] of [['alLargo', 'largo'], ['alAncho', 'ancho'], ['alAlto', 'alto']]) {
    const inp = $(id); inp.value = E.taco[k];
    inp.onchange = () => { const v = parseFloat(inp.value); E.taco[k] = Number.isFinite(v) ? Math.min(+inp.max, Math.max(+inp.min, v)) : E.taco[k]; inp.value = E.taco[k]; pintarTodo(); };
  }
  $('alEje').value = E.eje; $('alEje').onchange = () => { E.eje = $('alEje').value; pintarTodo(); };
  $('alRef').value = E.ref; $('alRef').onchange = () => { E.ref = $('alRef').value; pintarTodo(); };
  // clic en el 3D: poner o quitar un taco en esa ventosa o celda
  visor.alClic((px, py) => {
    if (E.ocupado) return;
    const { o, d } = visor.rayo(px, py); if (Math.abs(d[2]) < 1e-6) return;
    const t = (10 - o[2]) / d[2], X = o[0] + t * d[0], Y = o[1] + t * d[1];
    const p = POS.find(q => Math.abs(X - q.cx) < q.w / 2 && Math.abs(Y - q.cy) < q.h / 2);
    if (p) alternar(p.id);
  });

  Object.assign(E.cab, CASA);
  pintarTodo(); vistaInicial();
}
