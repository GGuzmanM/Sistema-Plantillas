// Maqueta: propuestas de interfaz (eran 10; el 15/12 Ernesto dejó 2, 3, 7 y 9) para la pantalla de diseño (Ernesto, 2026-12-11). No toca el programa: usa el motor
// y el visor de verdad con la horma de la biblioteca, sin datos de pacientes. Todo lo que tiene data-k cambia el 3D.
import { prepararHorma, hormaConContorno, prepararElemento, generar, medidas } from '../motor/plantilla.js';
import { crearVisor, crearCubo } from '../app/visor.js';

const $ = s => document.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const leer = async r => (await fetch('../biblioteca/' + r)).json();
const n1 = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
const lim = (v, a, b) => Math.min(Math.max(v, a), b);

// ---------- Biblioteca ----------
const bib = await leer('biblioteca.json'), tallasUSA = await leer(bib.cuadroTallas);
// las tres hormas que se eligen en el programa (Guía de tallas, Chimpunes, Crocs)
const HORMAS = Object.fromEntries(await Promise.all(['guia_tallas', 'chimpunes', 'crocs'].map(async id => {
  const mh = bib.hormas.find(h => h.id === id), b = mh.base ? bib.hormas.find(h => h.id === mh.base) : mh;
  let h = prepararHorma(await leer(b.archivo), b.ref, { ...b.op, relieve: mh.relieve, copaLado: mh.copaLado });
  if (mh.contorno) h = { ...hormaConContorno(h, (await leer(mh.contorno)).puntos), deMuestra: false };
  return [id, { h, nombre: mh.nombre, tipo: mh.tipo }];
})));
const hormaDe = s => (HORMAS[s.horma] ?? HORMAS.guia_tallas).h;
const catalogo = (await leer('elementos.json')).elementos, formas = Object.fromEntries(catalogo.map(e => [e.id, prepararElemento(e)]));
const ELEM = Object.fromEntries(catalogo.map(e => [e.id, { nombre: e.nombre, alto: e.altura ?? 3, baja: /^descarga/.test(e.id) }]));
const TALLAS = tallasUSA.hombre.map(t => ({ us: String(t.us), eu: t.eu, largo: t.largo }));

// ---------- Estado compartido por las 10 propuestas ----------
// I / D = pie izquierdo / derecho. Pedir "copa" lee el izquierdo; escribir "copa" cambia los dos.
const PAR = {
  copa: { nombre: 'Copa', min: 4, max: 22, paso: .5 }, arco: { nombre: 'Alto de arco', min: 12, max: 32, paso: .5 },
  antepie: { nombre: 'Antepié', min: 1, max: 6, paso: .1 }, arcoMed: { nombre: 'Corrección del arco', min: -8, max: 8, paso: .5 },
  apice: { nombre: 'Mover ápice', min: -25, max: 25, paso: 1 }, alza: { nombre: 'Alza de talón', min: 0, max: 12, paso: .5 },
  largo: { nombre: 'Largo', min: 220, max: 310, paso: 1, uno: true }, margen: { nombre: 'Margen para pulir', min: 0, max: 15, paso: .5, uno: true },
  margenLados: { nombre: 'Margen a cada costado', min: 0, max: 10, paso: .5, uno: true }, margenTalon: { nombre: 'Margen del retropié', min: 0, max: 10, paso: .5, uno: true },
  ancho: { nombre: 'Ancho antepié', min: 60, max: 140, paso: .5, uno: true }, arcoPos: { nombre: 'Ubicación del arco', min: 28, max: 52, paso: 1, uno: true, u: '%' },
  largoArco: { nombre: 'Largo del arco', min: 60, max: 160, paso: 5, uno: true, u: '%' }, canto: { nombre: 'Canto del borde', min: .8, max: 4, paso: .1, uno: true },
  bloque: { nombre: 'Alto del bloque', min: 10, max: 60, paso: 1, uno: true },
};
const U = k => PAR[k.replace(/[ID]$/, '')]?.u ?? 'mm';
const INICIO = { metodo: 'Fresado EVA', material: 'Relax S20', calzado: 'Deportivas', tipo: 'Estándar', tipoArco: 'Neutro', talla: '9', horma: 'guia_tallas',
  medidaDesde: 'Guía de tallas', ancho: 0, arcoPos: 35, largoArco: 100, canto: 1.2, alzaTipo: 'talon', bloque: 30,
  largo: TALLAS.find(t => t.us === '9').largo, margen: 0, copaI: 14, copaD: 14, arcoI: 20, arcoD: 20, antepieI: 2, antepieD: 2,
  arcoMedI: 0, arcoMedD: 0, apiceI: 0, apiceD: 0, alzaI: 0, alzaD: 0, el: { oliva: { I: 4, D: 4 }, cuna_int_retropie: { I: 4, D: 4 } } };
const copia = o => JSON.parse(JSON.stringify(o));
// margen para pulir: con el interruptor (margenOn) manda; las propuestas que no lo tienen siguen con "margen > 0"
const margenSi = s => s.margenOn ?? s.margen > 0;
let S = copia(INICIO), previos = [];
const MATERIALES = { 'Fresado EVA': ['Relax S20', 'Protection S40', 'Dynamic S50'], 'Impresión 3D': ['Class TPU', 'Glam TPU', 'Resina 3D'], 'Plantilla 3/4': ['Motion', 'Polipropileno'] };
const CALZADOS = ['Zapatos', 'Urbanas', 'Deportivas', 'Chimpunes', 'Running', 'Botas', 'Botines', 'Sandalias', 'Mocasines'];
const ARCOS = { Plano: 21, Neutro: 20, Cavo: 23 }, TIPOS = { Delgado: [7, 1.5], 'Estándar': [14, 2] };

function get(k, s = S) {
  if (k.startsWith('el:')) { const [, id, p] = k.split(':'), e = s.el[id]; return e ? (p ? e[p] : e.I) : 0; }
  if (k === 'ancho' && !s.ancho) return M ? Math.round(M.I.anchoAntepie * 2) / 2 : 0;   // automático: el de la talla
  if (k in s) return s[k];
  return s[k + 'I'];
}
function poner(k, v, s = S) {
  if (k.startsWith('el:')) { const [, id, p] = k.split(':'); s.el[id] ??= { I: ELEM[id].alto, D: ELEM[id].alto }; if (p) s.el[id][p] = v; else s.el[id].I = s.el[id].D = v; return; }
  if (PAR[k] && !PAR[k].uno) s[k + 'I'] = s[k + 'D'] = v; else s[k] = v;
  if (k === 'metodo') s.material = MATERIALES[v][0];
  if (k === 'talla') { s.largo = TALLAS.find(t => t.us === v)?.largo ?? s.largo; s.ancho = 0; }
  if (k === 'horma') poner('tipo', HORMAS[v]?.tipo === 'delgado' ? 'Delgado' : 'Estándar', s);
  if (k === 'tipo') { [s.copaI, s.antepieI] = TIPOS[v]; s.copaD = s.copaI; s.antepieD = s.antepieI; }
  if (k === 'tipoArco') s.arcoI = s.arcoD = ARCOS[v];
  if (/^arco[ID]?$/.test(k)) s.tipoArco = Object.keys(ARCOS).find(a => ARCOS[a] === v) ?? 'A mano';
}
const defDe = k => k.startsWith('el:') ? { nombre: ELEM[k.split(':')[1]].nombre, min: 0, max: 10, paso: .5 } : PAR[k] ?? PAR[k.replace(/[ID]$/, '')];
let tRec = 0;
let futuros = [], tG;
function cambiar(k, v) {
  if (Date.now() - tRec > 600) { previos.push(copia(S)); if (previos.length > 60) previos.shift(); futuros = []; } tRec = Date.now();
  const es = $('#estado'); es.textContent = 'Guardando…'; clearTimeout(tG); tG = setTimeout(() => { es.textContent = 'Guardado'; }, 700);
  const d = defDe(k) ?? (k.startsWith('el:') ? {} : null);
  if (d?.min != null) v = lim(Math.round((+v || 0) / d.paso) * d.paso, d.min, d.max), v = Math.round(v * 100) / 100;
  poner(k, v); ultimoK = k; refrescar();
}
let ultimoK = 'arco';
function deshacer() { if (!previos.length) { aviso('No hay nada que deshacer.'); return; } futuros.push(copia(S)); S = previos.pop(); tRec = 0; refrescar(); }
function rehacer() { if (!futuros.length) { aviso('No hay nada que rehacer.'); return; } previos.push(copia(S)); S = futuros.pop(); tRec = 0; refrescar(); }

// ---------- Plantilla de verdad ----------
const OX = { izq: -62, der: 62 };
function pies(s, calidad = {}) {
  const pie = (lado, L) => generar(hormaDe(s), { lado, largo: s.largo, copa: s['copa' + L], arco: Math.max(s['arco' + L], s['copa' + L] + 2), antepie: s['antepie' + L],
    arcoPos: s.arcoPos / 100, largoArco: s.largoArco !== 100 ? s.largoArco / 100 : null, canto: s.canto, ...(s.ancho ? { ancho: s.ancho } : {}),
    ...(s.metodo === 'Plantilla 3/4' ? { tresCuartos: { externo: .63, interno: .7, mezcla: 30, grosor: .9, forma: s.material === 'Polipropileno' ? 'cascaron' : 'llena', espesor: 2, corte: 'diagonal' } } : {}),
    arcoMedial: s['arcoMed' + L], moverApice: s['apice' + L], alza: s['alza' + L], alzaTipo: s.alzaTipo, margenPunta: margenSi(s) ? s.margen : 0, margenLados: margenSi(s) ? s.margenLados ?? s.margen * .6 : 0, margenTalon: margenSi(s) ? s.margenTalon ?? 0 : 0,
    elementos: Object.entries(s.el).filter(([, e]) => e[L] > 0).map(([id, e], ref) => ({ forma: formas[id], altura: e[L], ref, giro: 0, escala: [1, 1] })), ...calidad });
  return { izq: pie('izq', 'I'), der: pie('der', 'D') };
}
function malla(g, ox, col0) {
  const { ns, nr, x, y, z } = g, n = ns * nr, N = 2 * n + 2 * ns, pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), col = new Float32Array(N * 3), col2 = new Float32Array(N * 3), marca = new Float32Array(N);
  const zb = q => z[q] - 1.1;
  for (let q = 0; q < n; q++) { pos.set([x[q] + ox, y[q], z[q]], 3 * q); pos.set([x[q] + ox, y[q], zb(q)], 3 * (n + q)); }
  for (let i = 0; i < ns; i++) { const q = i * nr; pos.set([x[q] + ox, y[q], z[q]], 3 * (2 * n + i)); pos.set([x[q] + ox, y[q], zb(q)], 3 * (2 * n + ns + i)); }
  const idx = []; const b = 2 * n;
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
  for (let v = 0; v < N; v++) col.set(v < n ? col0 : col0.map(c => c * SOMBRA), 3 * v);
  g.p.elementos?.forEach((el, k) => {
    const ap = g.aportes[k], c = el.forma.descarga ? [0, .48, 1] : COLOR_EL;
    for (let q = 0; q < n; q++) { const m = Math.min(ap[q] / .5, 1); if (m > marca[q]) marca[q] = m; if (ap[q] > .02) col2.set(c, 3 * q); }
  });
  for (let q = 0; q < n; q++) if (!col2[3 * q + 2]) col2.set(COLOR_EL, 3 * q);
  if (VER.mapa) { let a = 1e9, b = -1e9; for (let q = 0; q < n; q++) { a = Math.min(a, z[q]); b = Math.max(b, z[q]); } MAPA = [Math.min(a, MAPA[0]), Math.max(b, MAPA[1])]; for (let q = 0; q < n; q++) col.set(rampa((z[q] - a) / ((b - a) || 1)), 3 * q); marca.fill(0); }
  return { pos, nor, idx: new Uint32Array(idx), col, col2, marca };
}
let SOMBRA = .55, COLOR_EL = [.22, .62, 1], MAPA = [1e9, -1e9];
const RAMPA = [[.08, .27, .75], [.1, .7, .95], [.35, .8, .4], [.98, .82, .2], [.88, .24, .14]];
const rampa = t => { const f = Math.min(Math.max(t, 0), 1) * 4, i = Math.min(3, Math.floor(f)), q = f - i; return RAMPA[i].map((c, j) => c + (RAMPA[i + 1][j] - c) * q); };
const cajaDe = (r, f = 1, asp = 1) => {
  const L = r.izq.p.largo, medioH = L / 2 * 1.02, medioW = 118, k = Math.max(medioH, medioW / asp) * f / .9525 / Math.sqrt(3);
  return [-k, L / 2 - k, 8 - k, k, L / 2 + k, 8 + k];
};

// ---------- 3D vivo (un solo lienzo que se muda a cada propuesta) y fotos ----------
const lienzo = document.createElement('canvas'); lienzo.className = 'lienzo'; lienzo.setAttribute('aria-label', 'Plantillas en 3D'); document.body.append(lienzo);
const visor = crearVisor(lienzo);
// cubo de vistas, el mismo del programa (app/visor.js): clic en una cara o esquina para mirar desde ahí; arrastrar gira
const cubo = document.createElement('canvas'); cubo.className = 'cubo-vistas'; cubo.title = 'Clic en una cara o esquina para mirar desde ahí; arrastrar para girar'; cubo.setAttribute('aria-label', 'Cubo de vistas');
crearCubo(cubo, visor);
const cuarto = document.createElement('canvas'); cuarto.style.cssText = 'position:fixed;left:-4000px;top:0;width:600px;height:400px'; document.body.append(cuarto);
const visorFoto = crearVisor(cuarto);
let R = null, M = null, actual = null, limpiar = [];
// foto de una vista fija; px por mm conocido para dibujar cotas encima
function foto(r, vista, w, h, medio, col = [.95, .95, .94], solo = null) {
  cuarto.style.width = w + 'px'; cuarto.style.height = h + 'px';
  const L = r.izq.p.largo, k = medio / .9525 / Math.sqrt(3), cx = solo ? OX[solo] : 0;
  visorFoto.poner((solo ? [solo] : ['izq', 'der']).map(p => malla(r[p], OX[p], col)));
  visorFoto.encuadrar([cx - k, L / 2 - k, 12 - k, cx + k, L / 2 + k, 12 + k]);
  return { url: visorFoto.captura(vista), esc: h / 2 / medio, cx, cy: L / 2, cz: 12, w, h };
}
let pend = 0;
function refrescar() {
  pintarValores(); actual?.antes?.();
  clearTimeout(pend); pend = setTimeout(() => { generarYa(); actual?.al?.(); }, 25);
}
function generarYa(reencuadra) {
  const s = actual?.estado ? actual.estado(S) : S;
  R = pies(s); M = { I: medidas(R.izq), D: medidas(R.der) }; MAPA = [1e9, -1e9];
  visor.poner(['izq', 'der'].filter(p => VER[p]).map(p => malla(R[p], OX[p], actual?.color ?? [.99, .99, .985])));
  revisar(); dibujarCapa();
  if (reencuadra) { visor.encuadrar(cajaDe(R, actual?.encuadre ?? 1.1, (lienzo.clientWidth || 1) / (lienzo.clientHeight || 1))); visor.vista(actual?.vista ?? '3d'); }
  pintarValores();
}
function pintarValores() {
  const e = $('#prog');
  $$('[data-k]', e).forEach(i => { if (document.activeElement !== i || i.type === 'range' || i.tagName === 'SELECT') i.value = get(i.dataset.k); if (i.type === 'range') i.style.setProperty('--p', (i.value - i.min) / (i.max - i.min)); });
  $$('[data-v]', e).forEach(i => { const v = get(i.dataset.v); i.textContent = typeof v === 'number' ? n1(v) : v; });
  $('#tab3').textContent = S.metodo === 'Impresión 3D' ? '3. Imprimir' : '3. EVA';
  if (M) $$('[data-m]', e).forEach(i => { const [k, p] = i.dataset.m.split('.'); i.textContent = n1(M[p ?? 'I'][k]); });
  $$('[data-pon]', e).forEach(b => { const [k, v] = b.dataset.pon.split('='); const si = String(get(k)) === v; b.classList.toggle('si', si); b.setAttribute('aria-pressed', si); });
  $$('[data-elem]', e).forEach(b => { const si = !!S.el[b.dataset.elem]; b.classList.toggle('si', si); b.setAttribute('aria-pressed', si); });
}
let tAviso; function aviso(t) { const a = $('#aviso'); a.textContent = t; a.hidden = false; clearTimeout(tAviso); tAviso = setTimeout(() => { a.hidden = true; }, 3200); }

// =====================================================================================================================
// Lo que es igual en las 10 (como en el programa): barra de arriba, los 4 módulos, herramientas y vistas sobre el 3D,
// y la revisión con sus avisos. Las propuestas solo cambian cómo se ve el módulo 2. Diseño.
// =====================================================================================================================
const VER = { izq: true, der: true, piso: true, mapa: false, persp: true };
let HERR = null, MARCAS = [], PEND = null, CORTE = null, MOD = null, AVISOS = [];
const NADA = 'En la maqueta no se guarda ni se abre ningún archivo.';

// ---------- revisión ----------
function revisar() {
  const A = [], pie = p => p === 'I' ? 'izquierdo' : 'derecho';
  for (const p of ['I', 'D']) if (S['arco' + p] < S['copa' + p] + 2) A.push(['aviso', `Pie ${pie(p)}: el arco (${n1(S['arco' + p])} mm) no pasa la copa + 2 mm; se usa ${n1(S['copa' + p] + 2)} mm.`]);
  if (R && S.metodo !== 'Impresión 3D') { let zm = 0; for (const p of ['izq', 'der']) for (const z of R[p].z) if (z > zm) zm = z; if (zm > S.bloque - 2) A.push(['error', `La plantilla sube a ${n1(zm)} mm y el bloque de EVA es de ${n1(S.bloque)} mm: no entra. Suba el bloque en 3. EVA.`]); }
  for (const k of ['arco', 'copa', 'alza', 'apice']) { const d = Math.abs(S[k + 'I'] - S[k + 'D']); if (d >= 3) A.push(['info', `${PAR[k].nombre}: ${n1(d)} mm de diferencia entre los pies. ¿Es lo que pidió el doctor?`]); }
  if (S.el.oliva && S.el.barra_metatarsal) A.push(['info', 'Oliva y barra metatarsal van en la misma zona: revise que no se pisen.']);
  if (S.metodo === 'Fresado EVA' && !(margenSi(S) && (S.margen || S.margenLados || S.margenTalon))) A.push(['info', 'Sin margen para pulir: el borde sale justo a la medida.']);
  A.push(['info', 'Sin escaneo ni muestra: el largo y los anchos salen de la guía de tallas.']);
  AVISOS = A;
  const b = $('#rev'), malos = A.filter(a => a[0] !== 'info').length;
  b.className = 'rev ' + (A.some(a => a[0] === 'error') ? 'error' : malos ? 'aviso' : '');
  b.innerHTML = `Revisión <b>${malos ? malos + (malos > 1 ? ' avisos' : ' aviso') : 'sin avisos'}</b>`;
  if (MOD === 'revision') pintarModulo();
}
const listaAvisos = () => `<ul class="avs">${AVISOS.map(([t, x]) => `<li class="${t}">${x}</li>`).join('')}</ul>`;

// ---------- módulos 1, 3 y 4 (y todos los ajustes del 2), en un cajón sobre la propuesta ----------
const cf = (t, ctl) => `<label class="cf"><span>${t}</span>${ctl}</label>`;
const conU = k => `<span class="cu">${num(k)}<i>${U(k)}</i></span>`;
const opHormas = () => Object.entries(HORMAS).map(([id, x]) => [id, x.nombre]);
const medDesde = () => `<select aria-label="Medida desde">${['Guía de tallas', 'Muestra', 'Escaneo', 'A mano'].map(o => `<option ${o === 'Guía de tallas' ? 'selected' : 'disabled'}>${o}${o === 'Muestra' || o === 'Escaneo' ? ' (sin cargar)' : ''}</option>`).join('')}</select>`;
const nombreArch = l => `Paciente de ejemplo - ${S.calzado} - ${S.material} - ${l}`;
const MODS = {
  base: () => `<h2>1. Base</h2>
    <h3>Paciente</h3><p class="cn"><b>Paciente de ejemplo</b> · diseño 1 · creado hoy</p>
    <button class="cb prim" data-nada="Abriría la carpeta del paciente en Baro con el escaneo y las muestras. ${NADA}">Abrir carpeta del paciente…</button>
    <p class="cn">También se puede arrastrar la carpeta sobre el 3D.</p>
    <h3>Escaneo y muestra</h3>
    <div class="carga"><div><b>Escaneo del pie (3D)</b><span>Sin cargar</span></div><button data-nada="${NADA}">Abrir…</button></div>
    <div class="carga"><div><b>Muestra 2D</b><span>Sin cargar</span></div><button data-nada="${NADA}">Abrir…</button></div>
    ${cf('Pie de la muestra', '<select disabled><option>Derecho</option></select>')}${cf('Borde', '<select disabled><option>Afuera de la línea</option></select>')}
    <h3>Plantilla</h3>${cf('Método de producción', lista('metodo', Object.keys(MATERIALES)))}${cf('Material', lista('material', MATERIALES[S.metodo]))}
    ${cf('Tipo de calzado', lista('calzado', CALZADOS))}${cf('Horma', lista('horma', opHormas()))}
    <h3>Revisión</h3>${listaAvisos()}`,
  todo: () => `<h2>2. Diseño · todos los ajustes</h2>
    <h3>Medidas y alturas</h3>${cf('Medida desde', medDesde())}${cf('Talla', lista('talla', opTallas))}${cf('Largo', conU('largo'))}${cf('Ancho antepié', conU('ancho'))}${cf('Margen para pulir', conU('margen'))}
    <h3>Más ajustes</h3>${cf('Ubicación del arco', conU('arcoPos'))}${cf('Largo del arco', conU('largoArco'))}${cf('Canto del borde', conU('canto'))}
    <h3>Alturas y correcciones</h3><table class="ct"><thead><tr><th></th><th>Izq.</th><th>Der.</th></tr></thead><tbody>
      ${['copa', 'arco', 'antepie', 'arcoMed', 'apice', 'alza'].map(k => `<tr><td>${PAR[k].nombre}</td><td>${num(k + 'I')}</td><td>${num(k + 'D')}</td></tr>`).join('')}
      ${Object.keys(S.el).map(id => `<tr><td>${ELEM[id].nombre} <button data-elem="${id}" aria-label="Quitar ${ELEM[id].nombre}">×</button></td><td>${num('el:' + id + ':I')}</td><td>${num('el:' + id + ':D')}</td></tr>`).join('')}</tbody></table>
    ${cf('Tipo de alza', lista('alzaTipo', [['talon', 'De talón'], ['completa', 'Completa']]))}
    <h3>Elementos</h3><div class="cel">${catalogo.filter(x => !S.el[x.id]).map(x => `<button data-elem="${x.id}">+ ${corto[x.id] ?? x.nombre}</button>`).join('')}</div>
    <div class="dz"><button data-nada="Se dibujaría el contorno de la descarga con clics sobre la plantilla; Enter la cierra.">Descarga</button><button data-nada="Se dibujaría el contorno de la prótesis con clics sobre la plantilla; Enter la cierra.">Prótesis</button></div>
    <select aria-label="Combinaciones guardadas" class="combo"><option>Combinaciones guardadas…</option><option>Pie plano (cuña interna + oliva)</option><option>Metatarsalgia (barra)</option></select>`,
  produccion: () => S.metodo === 'Impresión 3D'
    ? `<h2>3. Imprimir</h2>${cf('Impresora', '<select><option>Bambu Lab H2D (TPU)</option></select>')}${cf('Material', lista('material', MATERIALES[S.metodo]))}
      ${cf('Impresora de cinta <span class="beta">beta</span>', '<select><option>PodoTec3D Model 1 (PLANTAR3D 08-OCT25)</option></select>')}<p class="cn">El par va a la impresora de cinta, una plantilla detrás de la otra.</p><h3>Revisión</h3>${listaAvisos()}`
    : `<h2>3. EVA</h2>${cf('Alto del bloque de EVA', conU('bloque'))}${cf('Mesa de trabajo', '<select><option>Sensor Medica VX1R – estilo Aspire</option></select>')}
      ${cf('Material EVA', lista('material', MATERIALES[S.metodo]))}<p class="cn">Par en un bloque de 350 × 260 mm, cero en el centro y Z 0 en la base; fresa de bola de 10 mm.</p><h3>Revisión</h3>${listaAvisos()}`,
  exportar: () => { const imp = S.metodo === 'Impresión 3D'; return `<h2>4. Exportar</h2><h3>Archivos</h3><div class="arch">
      <button class="cb prim" data-nada="${NADA}">Exportar STL (izquierdo y derecho)</button>
      <button class="cb prim" data-nada="${NADA}">${imp ? 'G-code para la impresora de cinta <span class="beta">beta</span>' : 'G-code para la fresadora (EVA)'}</button>
      <button class="cb" data-nada="Mandaría el par a ${imp ? 'Inicio → Impresión' : 'Inicio → Fresado'} para hacerlo con otros en ${imp ? 'la misma cinta' : 'el mismo taco'}.">${imp ? 'Enviar a cola de impresión' : 'Enviar a cola de fresado'}</button>
      <button class="cb" data-nada="${NADA}">Hoja del diseño (imprimir / PDF) <span class="beta">beta</span></button>
      <div class="dos"><button class="cb" data-nada="${NADA}">Guardar receta</button><button class="cb" data-nada="${NADA}">Abrir receta…</button></div></div>
      <label class="chk"><input type="checkbox" checked> Preguntar en qué carpeta guardar el STL y el G-code</label>
      <h3>Así se van a llamar</h3><ul class="nom"><li>${nombreArch('izquierdo.stl')}</li><li>${nombreArch('derecho.stl')}</li><li>${nombreArch(imp ? 'cinta.gcode' : 'par.nc')}</li></ul><h3>Revisión</h3>${listaAvisos()}`; },
  revision: () => `<h2>Revisión</h2><p class="cn">Se revisa sola con cada cambio, en los cuatro módulos.</p>${listaAvisos()}`,
};
function abrirModulo(m) {
  if (actual?.alModulo && m !== 'todo') { MOD = null; pintarModulo(); actual.alModulo(m); return; }
  MOD = m === 'diseno' || m === MOD && m === 'revision' ? null : m;
  $$('.mods [data-modulo]').forEach(b => b.setAttribute('aria-selected', b.dataset.modulo === (MOD && MOD !== 'revision' && MOD !== 'todo' ? MOD : 'diseno')));
  pintarModulo();
}
function pintarModulo() {
  const c = $('#cajonMod'); c.hidden = !MOD; if (!MOD) return;
  const y = c.scrollTop, f = document.activeElement, k = c.contains(f) ? f.dataset?.k : null;
  c.innerHTML = `<button class="cerrar" data-modulo="diseno" aria-label="Cerrar">×</button>` + MODS[MOD](); c.scrollTop = y;
  if (k) c.querySelector(`[data-k="${k}"]`)?.focus(); pintarValores();
}

// ---------- herramientas sobre el 3D ----------
const capa = document.createElement('div'); capa.className = 'capa3d'; capa.innerHTML = '<svg></svg><div class="rot"></div><div class="perfil" hidden></div><div class="leyenda" hidden></div>';
function ponerHerr(h) {
  if (h === 'linea') { aviso('Línea de corte: se mueven los puntos del contorno, como en LutraCAD. En la maqueta no está.'); return; }
  if (h === 'mapa') { VER.mapa = !VER.mapa; generarYa(); pintarHerr(); return; }
  HERR = HERR === h ? null : h; PEND = null; pintarHerr();
  if (HERR) aviso({ medir: 'Medir: clic en la plantilla para ver la altura en ese punto.', regla: 'Regla: clic en un punto y clic en otro. Esc la apaga.', corte: 'Corte: clic en la plantilla para ver su perfil por ese punto.' }[HERR]);
}
function pintarHerr() {
  $$('[data-herr]').forEach(b => b.setAttribute('aria-pressed', b.dataset.herr === HERR || b.dataset.herr === 'mapa' && VER.mapa));
  $$('[data-ver]').forEach(b => b.setAttribute('aria-pressed', !!VER[b.dataset.ver]));
  $('#borrarMed').hidden = !MARCAS.length && !CORTE && !PEND; lienzo.classList.toggle('mira', !!HERR); dibujarCapa();
}
// punto de la plantilla bajo el ratón: el vértice más cercano al rayo, el primero que encuentra
function tocarPlantilla(px, py) {
  if (!R) return null; const { o, d } = visor.rayo(px, py), l = Math.hypot(...d), u = d.map(x => x / l); let mejor = null;
  for (const lado of ['izq', 'der']) {
    if (!VER[lado]) continue; const g = R[lado], n = g.ns * g.nr;
    for (let q = 0; q < n; q += 2) {
      const v = [g.x[q] + OX[lado], g.y[q], g.z[q]], w = [v[0] - o[0], v[1] - o[1], v[2] - o[2]], t = w[0] * u[0] + w[1] * u[1] + w[2] * u[2];
      const pp = Math.hypot(w[0] - t * u[0], w[1] - t * u[1], w[2] - t * u[2]); if (pp > 3) continue;
      const nota = t + pp * 4; if (!mejor || nota < mejor.nota) mejor = { nota, v, lado };
    }
  }
  return mejor;
}
visor.alClic((x, y) => {
  if (!HERR || !actual) return; const m = tocarPlantilla(x, y); if (!m) { aviso('Haga clic sobre la plantilla.'); return; }
  if (HERR === 'medir') MARCAS.push({ a: m.v, t: `${n1(m.v[2])} mm` });
  else if (HERR === 'regla') { if (!PEND) PEND = m.v; else { MARCAS.push({ a: PEND, b: m.v, t: `${n1(Math.hypot(m.v[0] - PEND[0], m.v[1] - PEND[1], m.v[2] - PEND[2]))} mm` }); PEND = null; } }
  else if (HERR === 'corte') CORTE = { lado: m.lado, x: m.v[0] - OX[m.lado], y: m.v[1] };
  pintarHerr();
});
const grafico = (P, t, desde) => {
  P.sort((a, b) => a[0] - b[0]); if (P.length < 2) return '';
  const x0 = P[0][0], x1 = P.at(-1)[0], zm = Math.max(...P.map(p => p[1]), 1), W = 250, H = 70, X = x => 6 + (x - x0) / ((x1 - x0) || 1) * (W - 12), Y = z => H - 6 - z / zm * (H - 16);
  return `<div class="gr"><span>${t} · más alto ${n1(zm)} mm</span><svg viewBox="0 0 ${W} ${H}"><path class="base" d="M6 ${H - 6}H${W - 6}"/><path d="M${P.map(p => X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('L')}"/>${desde != null ? `<path class="aqui" d="M${X(desde).toFixed(1)} 4V${H - 6}"/>` : ''}</svg></div>`;
};
function dibujarCapa() {
  if (!capa.isConnected || !R) return;
  const c = capa.getBoundingClientRect(), v = lienzo.getBoundingClientRect(), dx = v.left - c.left, dy = v.top - c.top;
  const P = a => { const q = visor.proyectar(a); return q ? [q.x + dx, q.y + dy] : null; }, svg = [], rot = [];
  if (VER.piso) for (const lado of ['izq', 'der']) {
    if (!VER[lado]) continue; const g = R[lado], pts = [];
    for (let i = 0; i < g.ns; i += 3) { const q = P([g.x[i * g.nr] + OX[lado], g.y[i * g.nr], 0]); if (q) pts.push(q.map(x => x.toFixed(1)).join(' ')); }
    if (pts.length) svg.push(`<path class="piso" d="M${pts.join('L')}Z"/>`);
  }
  if (CORTE && VER[CORTE.lado]) {
    const g = R[CORTE.lado], n = g.ns * g.nr, A = [], B = [];
    // por tramos de 1,5 mm, el punto más cercano a la línea del corte (si no, el perfil sale en zigzag)
    const TA = new Map(), TB = new Map();
    for (let q = 0; q < n; q++) {
      const dy = Math.abs(g.y[q] - CORTE.y), dx = Math.abs(g.x[q] - CORTE.x), ka = Math.round(g.x[q] / 1.5), kb = Math.round(g.y[q] / 1.5);
      if (dy < 4 && !(TA.get(ka)?.[2] <= dy)) TA.set(ka, [g.x[q], g.z[q], dy]); if (dx < 4 && !(TB.get(kb)?.[2] <= dx)) TB.set(kb, [g.y[q], g.z[q], dx]);
    }
    A.push(...TA.values()); B.push(...TB.values());
    const linea = (L, f) => { const pts = L.slice().sort((a, b) => a[0] - b[0]).map(f).map(P).filter(Boolean); return pts.length ? `<path class="corte" d="M${pts.map(p => p.map(x => x.toFixed(1)).join(' ')).join('L')}"/>` : ''; };
    svg.push(linea(A, ([x, z]) => [x + OX[CORTE.lado], CORTE.y, z + .3]), linea(B, ([y, z]) => [CORTE.x + OX[CORTE.lado], y, z + .3]));
    const pf = capa.querySelector('.perfil'); pf.hidden = false;
    pf.innerHTML = `<div class="pc"><b>Corte · pie ${CORTE.lado === 'izq' ? 'izquierdo' : 'derecho'}</b><button data-hacer="borrarMed" aria-label="Quitar el corte">×</button></div>${grafico(A, 'A lo ancho', CORTE.x)}${grafico(B, `A lo largo (a ${n1(CORTE.y)} mm del talón)`, CORTE.y)}`;
  } else capa.querySelector('.perfil').hidden = true;
  for (const m of MARCAS) {
    const a = P(m.a); if (!a) continue;
    if (m.b) { const b = P(m.b); if (!b) continue; svg.push(`<path class="regla" d="M${a.join(' ')}L${b.join(' ')}"/><circle class="pt" cx="${a[0]}" cy="${a[1]}" r="4"/><circle class="pt" cx="${b[0]}" cy="${b[1]}" r="4"/>`); rot.push(`<span style="left:${(a[0] + b[0]) / 2}px;top:${(a[1] + b[1]) / 2}px">${m.t}</span>`); }
    else { svg.push(`<circle class="pt" cx="${a[0]}" cy="${a[1]}" r="4"/>`); rot.push(`<span style="left:${a[0]}px;top:${a[1] - 16}px">${m.t}</span>`); }
  }
  if (PEND) { const a = P(PEND); if (a) svg.push(`<circle class="pt" cx="${a[0]}" cy="${a[1]}" r="5"/>`); }
  capa.querySelector('svg').innerHTML = svg.join(''); capa.querySelector('.rot').innerHTML = rot.join('');
  const ley = capa.querySelector('.leyenda'); ley.hidden = !VER.mapa;
  if (VER.mapa && MAPA[1] > MAPA[0]) ley.innerHTML = `<span>Alturas</span><i style="background:linear-gradient(90deg,${RAMPA.map(c => `rgb(${c.map(x => Math.round(x * 255)).join(',')})`).join(',')})"></i><span>${n1(MAPA[0])} – ${n1(MAPA[1])} mm</span>`;
}

// controles comunes
$('#prog').addEventListener('input', ev => { const i = ev.target.closest('[data-k]'); if (i && i.tagName !== 'SELECT' && !i.classList.contains('escribe') && i.value !== '') cambiar(i.dataset.k, +i.value); });
$('#prog').addEventListener('change', ev => { const i = ev.target.closest('input.escribe[data-k]'); if (!i) return; if (i.value === '' || !Number.isFinite(+i.value)) { i.value = get(i.dataset.k); return; } const v = Math.min(+i.max, Math.max(+i.min, +i.value)); cambiar(i.dataset.k, v); i.value = get(i.dataset.k); });
$('#prog').addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches?.('input.escribe')) { ev.preventDefault(); ev.stopImmediatePropagation(); ev.target.blur(); } if (ev.key === 'Escape' && ev.target.matches?.('input.escribe')) { ev.target.value = get(ev.target.dataset.k); ev.target.blur(); } }, true);
$('#prog').addEventListener('change', ev => { const i = ev.target.closest('select[data-k]'); if (i) { cambiar(i.dataset.k, i.value); actual?.rehacer?.(); if (MOD) pintarModulo(); } });
$('#prog').addEventListener('click', ev => {
  const b = ev.target.closest('button, [data-nada]'); if (!b) return; const d = b.dataset;
  if (d.pon) { const [k, v] = d.pon.split('='); cambiar(k, v); actual?.rehacer?.(); }
  else if (d.mas) { const [k, v] = d.mas.split('='); cambiar(k, get(k) + +v); }
  else if (d.elem) { alternar(d.elem); }
  else if (d.vista) visor.vista(d.vista);
  else if (d.modulo) abrirModulo(d.modulo);
  else if (d.herr) ponerHerr(d.herr);
  else if (d.ver) { if (d.ver === 'persp') { VER.persp = !VER.persp; visor.perspectivaSiNo(VER.persp); } else { VER[d.ver] = !VER[d.ver]; generarYa(); } pintarHerr(); }
  else if (d.hacer === 'deshacer') { deshacer(); actual?.rehacer?.(); if (MOD) pintarModulo(); }
  else if (d.hacer === 'rehacer') { rehacer(); actual?.rehacer?.(); if (MOD) pintarModulo(); }
  else if (d.hacer === 'borrarMed') { MARCAS = []; PEND = null; CORTE = null; pintarHerr(); }
  else if (d.nada != null) aviso(d.nada || 'Es una maqueta: este botón todavía no hace nada.');
});
$('#prog').addEventListener('focusout', ev => { if (ev.target.matches('input[data-k]')) setTimeout(() => { pintarValores(); actual?.alSalir?.(); }); });
function alternar(id) {
  previos.push(copia(S)); if (S.el[id]) delete S.el[id]; else S.el[id] = { I: ELEM[id].alto, D: ELEM[id].alto };
  refrescar(); actual?.rehacer?.();
}
const num = (k, extra = '') => { const d = defDe(k); return `<input type="number" data-k="${k}" min="${d.min}" max="${d.max}" step="${d.paso}" aria-label="${d.nombre}" ${extra}>`; };
const barra = (k, extra = '') => { const d = defDe(k); return `<input type="range" data-k="${k}" min="${d.min}" max="${d.max}" step="${d.paso}" aria-label="${d.nombre}${/I$/.test(k) ? ', izquierdo' : /D$/.test(k) ? ', derecho' : ''}" ${extra}>`; };
const lista = (k, ops, extra = '') => `<select data-k="${k}" aria-label="${k}" ${extra}>${ops.map(o => Array.isArray(o) ? `<option value="${o[0]}">${o[1]}</option>` : `<option>${o}</option>`).join('')}</select>`;
const opTallas = TALLAS.map(t => [t.us, `US ${t.us} · EU ${t.eu}`]);
const corto = { cuna_int_retropie: 'Cuña interna', cuna_ext_retropie: 'Cuña externa', cuna_int_antepie: 'Cuña int. antepié', cuna_ext_antepie: 'Cuña ext. antepié', cuna_antisupinacion: 'Antisupinación', barra_metatarsal: 'Barra metatarsal', arco_lateral: 'Arco lateral', oliva: 'Oliva', descarga_1mtt: 'Descarga 1.er meta', descarga_5mtt: 'Descarga 5.º meta', descarga_talon: 'Descarga de talón' };
const POSEL = { cuna_int_retropie: [.72, .14], cuna_ext_retropie: [.25, .14], cuna_int_antepie: [.8, .72], cuna_ext_antepie: [.2, .68], cuna_antisupinacion: [.2, .4], barra_metatarsal: [.5, .64], arco_lateral: [.2, .42], oliva: [.5, .6], descarga_1mtt: [.78, .72], descarga_5mtt: [.2, .63], descarga_talon: [.5, .1] };
// punto de la plantilla: v a lo ancho (0 externo, 1 interno), u a lo largo
function puntoDe(lado, v, u) {
  const horma = hormaDe(S), g = R[lado], y = u * g.p.largo, e = horma.largo ? g.p.largo / horma.largo : 1, [a, b] = horma.borde(lim(y / e, horma.largo * .05, horma.largo * .95));
  let x = (a + v * (b - a)) * e; if (lado === 'der') x = -x;
  let mejor = 1e9, z = 5; for (let q = 0; q < g.x.length; q += 3) { const d = (g.x[q] - x) ** 2 + (g.y[q] - y) ** 2; if (d < mejor) { mejor = d; z = g.z[q]; } }
  return [x + OX[lado], y, z];
}

// =====================================================================================================================
const PROPUESTAS = [
// 1 (era la 2) -----------------------------------------------------------------------------------------------------------
// Elegida por Ernesto el 15/12: los submódulos del programa (Paciente, Escaneo y muestra, Plantilla, Medidas y alturas…), uno a la vez
// en el panel azul, con las pestañas de los submódulos arriba del panel (sin lista a la izquierda, 15/12) y un modo para ver todo en una lista.
{ id: 'pasos', nombre: 'Un submódulo a la vez', idea: 'Los submódulos del programa, uno a la vez en el panel azul (arriba, las pestañas de los submódulos) y el 3D a la derecha.',
  gana: 'Cada submódulo tiene espacio y se ve qué falta.', pierde: 'Para ver todo junto está "Ver todo en una lista".',
  encuadre: 1.15, mini: ['#0044ab', '#fff', '<rect x="0" y="0" width="34" height="90" fill="#fff"/><path d="M6 14h20M6 28h20M6 42h20M6 56h20" stroke="#0044ab" stroke-width="4"/><rect x="34" y="0" width="64" height="90" fill="#0044ab"/><rect x="98" y="0" width="82" height="90" fill="#e6eefa"/><path d="M42 22h44M42 34h30" stroke-width="6"/><path d="M42 54h20v14H42zM66 54h20v14H66z" stroke-width="2"/>'],
  html: () => `<div class="p2"><div class="pregunta"></div><div class="lado3d"><div class="vaa" aria-label="Lo que va del diseño"></div><div data-3d><svg class="cotas" aria-hidden="true"></svg></div></div></div>`,
  montar(e) {
    const self = this; let paso = 0, todo = false; const POR = new Set(), VISTO = new Set([0]);
    const op = (k, v, t, sub = '') => `<button class="op" data-pon="${k}=${v}"><b>${t ?? v}</b>${sub ? `<span>${sub}</span>` : ''}</button>`;
    const escribe = k => `<span class="nval">${num(k, 'class="escribe"')}<small>${U(k)}</small></span>`;
    const c1 = v => String(v).replace('.', ',');
    let margenAbierto = false;
    const estMargen = () => { const on = !!S.margenOn, m = on ? S.margen : 0, l = on ? S.margenLados ?? 3 : 0, t = on ? S.margenTalon ?? 0 : 0;
      return [m || l || t ? `punta ${c1(m)} · costados ${c1(l)}${t ? ` · retropié ${c1(t)}` : ''} mm` : 'no', !!(m || l || t)]; };
    const cajaMargen = () => {
      const on = !!S.margenOn, [est, hay] = estMargen(), m = hay, l = 0, t = 0;
      const fila = (k, n) => `<div class="mfila"><span>${n}</span>${on ? escribe(k) : `<span class="nval"><input type="number" value="${get(k) ?? 0}" disabled aria-label="${n}"><small>mm</small></span>`}</div>`;
      return `<details class="cmargen" ${margenAbierto ? 'open' : ''}><summary><span>Margen para pulir</span><b class="${m || l || t ? 'si' : ''}">${est}</b></summary>
        <label class="msw"><input type="checkbox" role="switch" class="cmar" ${on ? 'checked' : ''}><i aria-hidden="true"></i> Margen para pulir en la punta</label>
        ${fila('margen', 'En la punta')}${fila('margenLados', 'A cada costado')}${fila('margenTalon', 'Retropié (costados y atrás)')}
        <p class="nota">Se suma para pulir al armar (muestras en EVA o impresas), con guía de tallas o con muestra. El borde sale como una banda seguida: a los costados del retropié y atrás del talón, la medida del retropié; a los costados del antepié y en la punta, las del antepié; en el arco pasa suave de una a otra. El relieve no cambia.</p></details>`;
    };
    const CATS = ['Cuñas', 'Barras y olivas', 'Arcos', 'Talón', 'Descargas', 'Otros'];
    const CON_IMAGEN = ['cuna_ext_antepie', 'cuna_int_antepie', 'cuna_ext_retropie', 'cuna_int_retropie', 'cuna_antisupinacion', 'arco_lateral', 'oliva', 'barra_metatarsal'];
    const abrirVentana = () => {
      document.querySelector('dialog.velem')?.remove();
      const d = document.createElement('dialog'); d.className = 'velem'; d.setAttribute('aria-labelledby', 'velemT');
      const ficha = x => { const ya = !!S.el[x.id]; return `<button class="vficha ${x.descarga ? 'baja' : ''}" data-add="${x.id}" ${ya ? 'disabled' : ''} data-nombre="${x.nombre.toLowerCase()}">
          <i class="sil" style="${CON_IMAGEN.includes(x.id) ? `--im:url(../biblioteca/imagenes/${x.id}.png)` : ''}"></i><b>${x.nombre}</b>
          <span class="pie-f"><span>${ya ? '✓ Ya está' : x.descarga ? 'Hunde la plantilla' : ''}</span><span class="num">${String(x.altura ?? 3).replace('.', ',')} mm</span></span></button>`; };
      const grupos = CATS.map(c => [c, catalogo.filter(x => (x.categoria || 'Otros') === c)]).filter(([, l]) => l.length);
      d.innerHTML = `<div class="vcab"><h2 id="velemT">Agregar elemento</h2><input type="search" class="vbus" placeholder="Buscar elemento…" aria-label="Buscar elemento"><button class="vx" aria-label="Cerrar">×</button></div>
        <div class="vcuerpo">${grupos.map(([c, l]) => `<section><h3>${c}</h3><div class="vgrid">${l.map(ficha).join('')}</div></section>`).join('')}<p class="vnada" hidden>Nada coincide con la búsqueda.</p></div>`;
      document.body.append(d); d.showModal(); d.querySelector('.vbus').focus();
      d.addEventListener('click', ev => {
        if (ev.target === d || ev.target.closest('.vx')) { d.close(); return; }
        const b = ev.target.closest('[data-add]'); if (b && !b.disabled) { d.close(); alternar(b.dataset.add); }
      });
      d.addEventListener('input', ev => {
        const q = ev.target.value.trim().toLowerCase(); let hay = 0;
        d.querySelectorAll('section').forEach(sec => { let n = 0; sec.querySelectorAll('[data-add]').forEach(b => { const si = !q || b.dataset.nombre.includes(q); b.hidden = !si; n += si; }); sec.hidden = !n; hay += n; });
        d.querySelector('.vnada').hidden = !!hay;
      });
      d.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches('.vbus')) { ev.preventDefault(); ev.stopImmediatePropagation(); d.querySelector('[data-add]:not([hidden]):not(:disabled)')?.click(); } }, true);
      d.addEventListener('close', () => d.remove());
    };
    limpiar.push(() => document.querySelector('dialog.velem')?.remove());
    const COMBOS = [{ n: 'Pie plano (cuña interna + oliva)', el: { cuna_int_retropie: { I: 4, D: 4 }, oliva: { I: 4, D: 4 } } }, { n: 'Metatarsalgia (barra)', el: { barra_metatarsal: { I: 3, D: 3 } } }];
    let comboSel = '', guardando = false;
    const combos = () => `<h3>Combinaciones guardadas</h3><div class="combos2"><select class="ccombo" aria-label="Combinaciones guardadas"><option value="">Elegir combinación…</option>${COMBOS.map((c, i) => `<option value="${i}" ${String(i) === comboSel ? 'selected' : ''}>${c.n}</option>`).join('')}</select>
        <button class="cb2" data-capl ${comboSel === '' ? 'disabled' : ''} title="Poner los elementos de la combinación elegida">Aplicar</button><button class="cb2" data-cgua title="Guardar los elementos actuales con un nombre">Guardar…</button><button class="cb2 x2" data-cbor ${comboSel === '' ? 'disabled' : ''} aria-label="Borrar la combinación elegida" title="Borrar la combinación elegida">×</button></div>
      ${guardando ? `<div class="cnuevo"><input type="text" class="cnombre" placeholder="Nombre, por ejemplo: Pie cavo deportivo" aria-label="Nombre de la combinación" maxlength="60"><button class="cb2 si" data-cok>Guardar</button><button class="cb2" data-cno>Cancelar</button></div><p class="nota">Se guardan ${Object.keys(S.el).length} elemento${Object.keys(S.el).length === 1 ? '' : 's'} con sus alturas y en qué pie van.</p>` : ''}`;
    const guardarCombo = () => {
      const i = e.querySelector('.cnombre'), n = i?.value.trim(); if (!n) { i?.focus(); aviso('Escriba un nombre para la combinación.'); return; }
      if (!Object.keys(S.el).length) { aviso('No hay elementos para guardar.'); return; }
      COMBOS.push({ n, el: copia(S.el) }); comboSel = String(COMBOS.length - 1); guardando = false; armar(false); aviso(`Combinación "${n}" guardada.`);
    };
    const otro = () => !CALZADOS.includes(S.calzado);
    const fino = (k, t) => `<div class="fino"><span>${t}</span>${barra(k)}${escribe(k)}</div>`;
    const par = k => S[k + 'I'] === S[k + 'D'] ? n1(S[k + 'I']) : `${n1(S[k + 'I'])} / ${n1(S[k + 'D'])}`;
    const ladoDe = id => { const x = S.el[id]; return x.I > 0 && x.D > 0 ? 'ambos' : x.I > 0 ? 'I' : 'D'; };
    const filaEl = id => { const l = ladoDe(id), k = l === 'ambos' ? 'el:' + id : `el:${id}:${l}`;
      return `<div class="elf"><div class="elc"><b>${ELEM[id].nombre}</b><span class="seg3" role="group" aria-label="En qué pie">${[['ambos', 'Los dos'], ['I', 'Izq.'], ['D', 'Der.']].map(([v, t]) => `<button data-ellado="${id}=${v}" aria-pressed="${l === v}">${t}</button>`).join('')}</span><button class="x" data-quita="${id}" aria-label="Quitar ${ELEM[id].nombre}">×</button></div><div class="elr">${barra(k)}${escribe(k)}</div></div>`; };
    const imp = () => S.metodo === 'Impresión 3D';
    const icoTipo = g => `<svg viewBox="0 0 44 18" width="44" height="18" aria-hidden="true"><path d="M2 ${g ? 11 : 13.5} C8 ${g ? 11 : 13.5} 12 ${g ? 4 : 6} 20 ${g ? 4 : 6} C28 ${g ? 4 : 6} 30 ${g ? 11 : 13.5} 42 ${g ? 11 : 13.5} L42 15.5 L2 15.5 Z" fill="currentColor" opacity=".9"/></svg>`;
    const icoHorma = id => {
      const c = HORMAS[id].h.cont; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < c.x.length; i++) { x0 = Math.min(x0, c.x[i]); x1 = Math.max(x1, c.x[i]); y0 = Math.min(y0, c.y[i]); y1 = Math.max(y1, c.y[i]); }
      const k = 70 / (y1 - y0), pts = []; for (let i = 0; i < c.x.length; i += 4) pts.push(`${(1 + (c.y[i] - y0) * k).toFixed(1)},${(1 + (x1 - c.x[i]) * k).toFixed(1)}`);
      return `<svg viewBox="0 0 72 ${(2 + (x1 - x0) * k).toFixed(1)}" width="72" aria-hidden="true"><path d="M${pts.join('L')}Z" fill="currentColor" opacity=".9"/></svg>`;
    };
    const botonesHorma = () => `<div class="btipo tres" role="radiogroup" aria-label="Horma">${Object.entries(HORMAS).map(([id, x]) => `<button role="radio" data-pon="horma=${id}" aria-checked="${S.horma === id}">${icoHorma(id)}<b>${x.nombre}</b><span>${x.tipo === 'delgado' ? 'Delgada' : 'Estándar'}</span></button>`).join('')}</div>`;
    const botonesTipo = () => `<div class="btipo" role="radiogroup" aria-label="Tipo de diseño">${Object.entries(TIPOS).map(([t, [c, a]]) => `<button role="radio" data-pon="tipo=${t}" aria-checked="${S.tipo === t}">${icoTipo(t === 'Estándar')}<b>${t}</b><span>copa ${c} · espesor ${String(a).replace('.', ',')}</span></button>`).join('')}</div>`;
    // los submódulos son los mismos del programa (app/index.html), con el visual nuevo
    const PASOS = [
      { c: 'Paciente', m: 'base', t: 'Paciente', sub: 'La carpeta del paciente en Baro: carga el escaneo y las muestras.', v: '3d', res: () => 'Paciente de ejemplo',
        f: () => `<button class="op ancho" data-nada="${NADA}"><b>Abrir carpeta del paciente…</b><span>También se puede arrastrar la carpeta sobre el 3D</span></button>
          <label class="campo2"><span>Nombre</span><input type="text" value="Paciente de ejemplo" disabled></label><p class="nota">Diseño 1 · creado hoy</p>` },
      { c: 'Escaneo y muestra', m: 'base', t: 'Escaneo y muestra', sub: 'El escaneo se ve sobre la plantilla; la muestra, debajo en la vista Arriba.', v: '3d', res: () => 'Sin cargar',
        f: () => `<h3>Escaneo del pie (3D)</h3><div class="carga2"><div><b>Abrir escaneo (STL)…</b><span>Sin cargar</span></div><button data-nada="${NADA}">Abrir…</button></div>
          <h3>Muestra 2D</h3><div class="carga2"><div><b>Abrir muestra (PDF o PNG)…</b><span>Sin cargar</span></div><button data-nada="${NADA}">Abrir…</button></div>
          <label class="campo2"><span>Pie de la muestra</span><select disabled><option>Derecho</option></select></label><label class="campo2"><span>Borde</span><select disabled><option>Prolijo</option></select></label>
          <div class="ops chicas"><button class="op" data-nada="${NADA}"><b>Plantilla con la forma de la muestra</b></button><button class="op" data-nada="${NADA}"><b>Usar solo largo y ancho</b></button></div>` },
      { c: 'Plantilla', m: 'base', t: 'Plantilla', sub: 'Método, material, calzado, tipo de diseño y horma.', v: '3d', res: () => `${S.metodo} · ${S.material} · ${S.calzado}`,
        f: () => `<h3>Método de producción</h3><div class="ops chicas">${Object.keys(MATERIALES).map(m => op('metodo', m)).join('')}</div>
          <h3>Material</h3><div class="ops chicas">${MATERIALES[S.metodo].map(m => op('material', m)).join('')}</div>
          <h3>Tipo de calzado</h3><div class="ops chicas">${CALZADOS.map(c => op('calzado', c)).join('')}<button class="op ${otro() ? 'si' : ''}" data-cotro aria-pressed="${otro()}"><b>Otros</b></button></div>${otro() ? `<input type="text" class="cotro" maxlength="60" placeholder="Escriba el calzado" aria-label="Otro tipo de calzado" value="${S.calzado === 'Otros' ? '' : S.calzado.replace(/"/g, '&quot;')}">` : ''}
          <h3>Tipo de diseño</h3>${botonesTipo()}
          <h3>Horma</h3>${botonesHorma()}` },
      { c: 'Medidas y alturas', m: 'diseno', t: 'Medidas y alturas', sub: 'Talla, largo, anchos y alturas de la plantilla.', v: 'arriba', res: () => `US ${S.talla} · ${n1(S.largo)} mm · arco ${par('arco')}`,
        f: () => `<label class="campo2"><span>Medida desde</span><select disabled><option>Guía de tallas</option></select></label>
          <h3>Talla</h3><div class="tallas">${TALLAS.map(t => `<button data-pon="talla=${t.us}"><b>${t.us}</b><span>EU ${t.eu}</span></button>`).join('')}</div>
          <h3>Medidas</h3>${fino('largo', 'Largo')}${fino('ancho', 'Ancho antepié')}${fino('copa', 'Copa')}
          <h3>Tipo de arco</h3><div class="ops chicas">${Object.keys(ARCOS).map(a => op('tipoArco', a)).join('')}</div>${fino('arco', 'Alto de arco')}${fino('antepie', 'Antepié (espesor)')}${cajaMargen()}
          <h3>Más ajustes</h3>${fino('arcoPos', 'Ubicación del arco')}${fino('largoArco', 'Largo del arco')}${fino('canto', 'Canto del borde')}` },
      { c: 'Correcciones', m: 'diseno', t: 'Correcciones', sub: 'Se suman a la horma, en cada pie. Suben o bajan solo el arco, sin cambiar la copa, el talón ni el antepié.', v: 'lado', res: () => `Arco ${par('arcoMed')} · ápice ${par('apice')} · alza ${par('alza')}`,
        f: () => `<h3>Corrección del arco medial</h3>${fino('arcoMedI', 'Izquierdo')}${fino('arcoMedD', 'Derecho')}
          <h3>Mover ápice (hacia los dedos)</h3>${fino('apiceI', 'Izquierdo')}${fino('apiceD', 'Derecho')}
          <h3>Alza</h3>${fino('alzaI', 'Izquierdo')}${fino('alzaD', 'Derecho')}<div class="ops chicas">${op('alzaTipo', 'talon', 'De talón')}${op('alzaTipo', 'completa', 'Completa')}</div>` },
      { c: 'Elementos', m: 'diseno', t: 'Elementos', sub: 'Cada elemento puede ir en los dos pies o en uno solo.', v: '3d', res: () => { const k = Object.keys(S.el); return k.length ? k.map(i => corto[i] ?? ELEM[i].nombre).join(', ') : 'Ninguno'; },
        f: () => `<button class="op ancho" data-velem><b>+ Agregar elemento…</b><span>Cuñas, barras y olivas, arcos y descargas</span></button>
          <div class="dz2"><button class="op" data-nada="Se dibujaría el contorno de la descarga con clics sobre la plantilla; Enter la cierra."><b>Descarga</b><span>Hunde dentro del contorno</span></button><button class="op" data-nada="Se dibujaría el contorno de la prótesis con clics sobre la plantilla; Enter la cierra."><b>Prótesis</b><span>Sube dentro del contorno</span></button></div>
          ${combos()}
          ${Object.keys(S.el).map(filaEl).join('')}` },
      { c: imp() ? 'Impresión 3D' : 'Fresadora (EVA)', m: 'produccion', t: imp() ? 'Impresión 3D' : 'Fresadora (EVA)', sub: imp() ? 'La impresora y el material; el STL se genera en 4. Exportar.' : 'El bloque, la mesa y el material con que se arma el G-code.', v: 'lado', res: () => imp() ? 'Bambu Lab H2D' : `Bloque de ${n1(S.bloque)} mm`,
        f: () => imp() ? `<label class="campo2"><span>Impresora</span><select disabled><option>Bambu Lab H2D</option></select></label><label class="campo2"><span>Material</span><select disabled><option>${S.material}</option></select></label><label class="campo2"><span>Impresora de cinta <span class="beta">beta</span></span><select disabled><option>PodoTec3D</option></select></label>`
          : `${fino('bloque', 'Alto del bloque de EVA')}<label class="campo2"><span>Mesa de trabajo</span><select disabled><option>VX1R · 350 × 260 mm</option></select></label><label class="campo2"><span>Material EVA</span><select disabled><option>${S.material}</option></select></label><p class="nota">Fresa de bola de 10 mm, cero en el centro y Z 0 en la base.</p>` },
      { c: 'Revisión', m: 'exportar', t: 'Revisión', sub: 'Lo que conviene mirar antes de fabricar.', v: '3d', res: () => { const m = AVISOS.filter(a => a[0] !== 'info').length; return m ? `${m} aviso${m > 1 ? 's' : ''}` : 'Sin avisos'; },
        f: () => `<div class="avs-aqui">${listaAvisos()}</div><h3>Resumen</h3><div class="resumen">${PASOS.slice(0, -2).map((p, j) => `<button data-ir="${j}"><span>${p.c}</span><b>${p.res()}</b><i>Cambiar</i></button>`).join('')}</div>` },
      { c: 'Archivos', m: 'exportar', t: 'Archivos', sub: 'Los archivos del par, con el material y el calzado en el nombre.', v: '3d', res: () => imp() ? 'STL' : 'STL y G-code',
        f: () => `<div class="sale2"><button class="sale" data-nada="${NADA}">Exportar STL (izquierdo y derecho)</button>${imp() ? '' : `<button class="sale" data-nada="${NADA}">G-code para la fresadora</button>`}<button class="sec" data-nada="Mandaría el par a ${imp() ? 'Inicio → Impresión' : 'Inicio → Fresado'} para hacerlo junto con otros.">Enviar a cola de ${imp() ? 'impresión' : 'fresado'}</button><button class="sec" data-nada="${NADA}">Hoja del diseño (imprimir / PDF) <span class="beta">beta</span></button><button class="sec" data-nada="${NADA}">Guardar receta</button></div>` },
    ];
    const NOMMOD = { base: () => '1. Base', diseno: () => '2. Diseño', produccion: () => imp() ? '3. Imprimir' : '3. EVA', exportar: () => '4. Exportar' };
    const marcarTab = () => $$('.mods [data-modulo]').forEach(b => b.setAttribute('aria-selected', b.dataset.modulo === PASOS[paso].m));
    self.alModulo = m => { if (m === 'revision') m = 'exportar'; const i = PASOS.findIndex(p => p.m === m); if (i >= 0) ir(i); };
    // arriba del panel azul: los submódulos del módulo elegido (en vez de la lista de la izquierda)
    const riel = () => `<div class="subs"><div role="tablist" aria-label="Submódulos de ${NOMMOD[PASOS[paso].m]()}">${PASOS.map((p, i) => p.m === PASOS[paso].m ? `<button role="tab" data-ir="${i}" aria-selected="${i === paso}">${p.c}</button>` : '').join('')}</div><label class="vtodo"><input type="checkbox" class="ctodo" ${todo ? 'checked' : ''}> Ver todo</label></div>`;
    const pintarSubs = () => { const x = e.querySelector('.subs'); if (x) x.outerHTML = riel(); };
    const vaa = () => { e.querySelector('.vaa').innerHTML = PASOS.slice(1, 7).map(p => `<span><b>${p.c}</b> ${p.res()}</span>`).join(''); };
    const cuerpo = i => `<h2>${PASOS[i].t}</h2><p class="sub">${PASOS[i].sub}</p>${PASOS[i].f()}`;
    const armar = mueve => {
      vaa();
      const pr = e.querySelector('.pregunta'), y = pr.querySelector('.cuerpo')?.scrollTop ?? 0;
      pr.innerHTML = riel() + (todo ? `<div class="cuerpo todo">${PASOS.map((p, i) => `<section data-sec="${i}">${cuerpo(i)}</section>`).join('')}</div>`
        : `<div class="cuerpo">${cuerpo(paso)}</div>
          <div class="nav">${paso ? `<button data-ir="${paso - 1}">Atrás</button>` : '<span></span>'}${paso < PASOS.length - 1 ? `<button class="sig" data-ir="${paso + 1}">${POR.has(paso) ? 'Revisado, seguir' : 'Seguir'}${PASOS[paso + 1].m !== PASOS[paso].m ? ` a ${NOMMOD[PASOS[paso + 1].m]()}` : ''}<small>Enter</small></button>` : ''}</div>`);
      if (!mueve) pr.querySelector('.cuerpo').scrollTop = y;
      if (mueve) mirar(); pintarValores(); cotas(); marcarTab();
    };
    // cada vista se encuadra midiendo la pieza en pantalla, para que entre entera y grande
    const mirar = () => {
      const v = PASOS[paso].v, w = lienzo.clientWidth || 1, h = lienzo.clientHeight || 1; if (!R) { visor.vista(v); return; } let f = 1.1;
      for (let i = 0; i < 3; i++) {
        visor.encuadrar(cajaDe(R, f, w / h)); visor.captura(v); let m = 0;
        for (const p of ['izq', 'der']) { const g = R[p]; for (let q = 0; q < g.x.length; q += 9) { const t = visor.proyectar([g.x[q] + OX[p], g.y[q], g.z[q]]); if (t) m = Math.max(m, Math.abs(t.x - w / 2) / (w * .4), Math.abs(t.y - h / 2) / (h * .36)); } }
        if (m) f *= m;
      }
      visor.encuadrar(cajaDe(R, f, w / h)); visor.vista(v);
    };
    const ir = n => {
      n = lim(n, 0, PASOS.length - 1); if (n > paso) POR.delete(paso); paso = n; VISTO.add(n);
      if (todo) { e.querySelector(`[data-sec="${n}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); pintarSubs(); mirar(); cotas(); marcarTab(); }
      else armar(true);
    };
    // medidas dibujadas sobre el 3D según el paso
    const cotas = () => {
      const sv = e.querySelector('.cotas'); if (!R || !sv || !sv.isConnected) return;
      const P = a => { const q = visor.proyectar(a); return q ? [+q.x.toFixed(1), +q.y.toFixed(1)] : null; };
      const etq = (x, y, t) => { const w = t.length * 7 + 18; return `<g transform="translate(${x} ${y})"><rect x="${-w / 2}" y="-12" width="${w}" height="24" rx="12"/><text y="4.5">${t}</text></g>`; };
      const linea = (a, b, t) => { const A = P(a), B = P(b); return A && B ? `<path d="M${A}L${B}"/><circle cx="${A[0]}" cy="${A[1]}" r="3.5"/><circle cx="${B[0]}" cy="${B[1]}" r="3.5"/>${etq((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, t)}` : ''; };
      const c = PASOS[paso].c, g = R.izq; let h = '';
      if (c === 'Medidas y alturas') {
        let xm = 1e9; for (let q = 0; q < g.x.length; q += 5) xm = Math.min(xm, g.x[q]); const x = xm + OX.izq - 14, L = g.p.largo;
        h += linea([x, 0, 0], [x, L, 0], `Largo ${n1(S.largo)} mm`);
        // el ancho va arriba de la punta (Ernesto, 16/12) para no tapar la plantilla. Se mide como el motor (medidas → banda
        // 0,55–0,9 del largo): el punto del borde más afuera de cada lado; las guías punteadas bajan justo a esos puntos
        const nr = g.nr; let y0 = 1e9, y1 = -1e9; for (let i = 0; i < g.ns; i++) { y0 = Math.min(y0, g.y[i * nr]); y1 = Math.max(y1, g.y[i * nr]); }
        const base = g.p?.tresCuartos && g.p.largo > 0 ? g.p.largo : y1 - y0; let a = null, b = null;
        for (let i = 0; i < g.ns; i++) { const q = i * nr, t = (g.y[q] - y0) / base; if (t > .55 && t < .9) { if (!a || g.x[q] < a[0]) a = [g.x[q], g.y[q]]; if (!b || g.x[q] > b[0]) b = [g.x[q], g.y[q]]; } }
        const yA = y1 + 14, A2 = [a[0] + OX.izq, yA, 0], B2 = [b[0] + OX.izq, yA, 0];
        for (const [p, q] of [[a, A2], [b, B2]]) { const X = P([p[0] + OX.izq, p[1], 0]), Y = P(q); if (X && Y) h += `<path class="guia" d="M${X}L${Y}"/><circle cx="${X[0]}" cy="${X[1]}" r="2.5"/>`; }
        h += linea(A2, B2, `Ancho ${n1(b[0] - a[0])} mm`);
      } else if (c === 'Plantilla') {
        for (const [lado, p] of [['izq', 'I'], ['der', 'D']]) { const a = puntoDe(lado, .02, .14); h += linea([a[0], a[1], 0], a, `Copa ${n1(S['copa' + p])}`); }
      } else if (c === 'Correcciones') {
        for (const [lado, p] of [['izq', 'I'], ['der', 'D']]) { const a = puntoDe(lado, .93, S.arcoPos / 100); h += linea([a[0], a[1], 0], a, `${p === 'I' ? 'Izq. ' : 'Der. '}${n1(S['arco' + p] + S['arcoMed' + p])} mm`); }
      } else if (c === 'Elementos') {
        for (const [id, x] of Object.entries(S.el)) for (const [lado, p] of [['izq', 'I'], ['der', 'D']]) { if (!(x[p] > 0) || !POSEL[id]) continue; const A = P(puntoDe(lado, ...POSEL[id])); if (A) h += `<circle cx="${A[0]}" cy="${A[1]}" r="4"/>${etq(A[0], A[1] - 20, `${corto[id] ?? ELEM[id].nombre} ${n1(x[p])}`)}`; }
      }
      sv.innerHTML = h;
    };
    e.addEventListener('click', ev => {
      const b = ev.target.closest('[data-ir]'); if (b) { ir(+b.dataset.ir); return; }
      if (ev.target.closest('[data-cotro]')) { if (!otro()) { previos.push(copia(S)); S.calzado = 'Otros'; refrescar(); } armar(false); e.querySelector('.cotro')?.focus(); return; }
      if (ev.target.closest('[data-velem]')) { abrirVentana(); return; }
      if (ev.target.closest('[data-capl]')) { const c = COMBOS[+comboSel]; if (c) { previos.push(copia(S)); S.el = copia(c.el); refrescar(); armar(false); aviso(`Se pusieron los elementos de "${c.n}".`); } return; }
      if (ev.target.closest('[data-cbor]')) { const c = COMBOS[+comboSel]; if (c) { COMBOS.splice(+comboSel, 1); comboSel = ''; armar(false); aviso(`Combinación "${c.n}" borrada.`); } return; }
      if (ev.target.closest('[data-cgua]')) { guardando = true; armar(false); e.querySelector('.cnombre')?.focus(); return; }
      if (ev.target.closest('[data-cno]')) { guardando = false; armar(false); return; }
      if (ev.target.closest('[data-cok]')) { guardarCombo(); return; }
      const l = ev.target.closest('[data-ellado]'); if (l) { const [id, v] = l.dataset.ellado.split('='), x = S.el[id], a = Math.max(x.I, x.D) || ELEM[id].alto; previos.push(copia(S)); S.el[id] = { I: v === 'D' ? 0 : a, D: v === 'I' ? 0 : a }; refrescar(); armar(false); return; }
      const q = ev.target.closest('[data-quita]'); if (q) alternar(q.dataset.quita);
    });
    e.addEventListener('change', ev => {
      if (ev.target.matches('.ccombo')) { comboSel = ev.target.value; armar(false); return; }
      if (ev.target.matches('.cmar')) { const on = ev.target.checked; previos.push(copia(S)); S.margenOn = on; if (on && !S.margen) S.margen = 5; S.margenLados ??= 3; S.margenTalon ??= 0; refrescar(); armar(false); return; }
      if (ev.target.matches('.ctodo')) { todo = ev.target.checked; armar(true); if (todo) e.querySelector(`[data-sec="${paso}"]`)?.scrollIntoView({ block: 'start' }); }
    });
    e.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches?.('.cnombre')) { ev.preventDefault(); guardarCombo(); } if (ev.key === 'Escape' && ev.target.matches?.('.cnombre')) { ev.stopPropagation(); guardando = false; armar(false); } });
    e.addEventListener('input', ev => { if (ev.target.matches('.cotro')) { S.calzado = ev.target.value.trim() || 'Otros'; refrescar(); } });
    e.addEventListener('toggle', ev => { if (ev.target.matches?.('.cmargen')) margenAbierto = ev.target.open; }, true);
    // en "todo en una lista", el paso que se ve marca la lista de la izquierda
    e.querySelector('.pregunta').addEventListener('scroll', ev => {
      if (!todo) return; const c = ev.target.closest('.cuerpo') ?? ev.target; const top = c.getBoundingClientRect().top + 60;
      let n = 0; $$('[data-sec]', e).forEach(s => { if (s.getBoundingClientRect().top < top) n = +s.dataset.sec; });
      if (n !== paso) { paso = n; VISTO.add(n); pintarSubs(); cotas(); marcarTab(); }
    }, true);
    const teclas = ev => {
      if (!e.isConnected || MOD) return;
      if (ev.altKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) { ev.preventDefault(); ev.stopImmediatePropagation(); ir(paso + (ev.key === 'ArrowRight' ? 1 : -1)); return; }
      if (ev.key === 'Enter' && !todo && !ev.target.closest?.('button, select, textarea, input, a')) { ev.preventDefault(); ev.stopImmediatePropagation(); ir(paso + 1); }
    };
    document.addEventListener('keydown', teclas, true); limpiar.push(() => document.removeEventListener('keydown', teclas, true));
    self.rehacer = () => armar(false);
    self.antes = () => vaa();
    self.al = () => { const cm = e.querySelector('.cmargen summary b'); if (cm) { const [t, si] = estMargen(); cm.textContent = t; cm.classList.toggle('si', si); } $$('.avs-aqui', e).forEach(a => { a.innerHTML = listaAvisos(); }); self.antes(); cotas(); };
    self.dibujo = cotas;
    armar(false);
  } },
// 3 ---------------------------------------------------------------------------------------------------------------------
{ id: 'opciones', nombre: 'Elegir entre hechas', idea: 'El programa ya armó varias plantillas para esa talla. Eliges la más parecida a lo que pide el doctor y solo corriges la diferencia.',
  gana: 'El trabajo repetido baja a dos clics; todos los diseñadores parten de lo mismo.', pierde: 'Hay que mantener al día la lista de plantillas base del área.',
  encuadre: 1.2, mini: ['#eef4f1', '#0b5d50', '<path d="M8 10h32v30H8zM46 10h32v30H46zM8 48h32v30H8zM46 48h32v30H46z" stroke-width="2"/><rect x="90" y="0" width="90" height="90" fill="#0b5d50" opacity=".14"/><rect x="46" y="10" width="32" height="30" fill="#0b5d50"/><path d="M100 64h66M100 76h44" stroke-width="5"/>'],
  html: () => `<div class="p3"><div class="izqda"><div class="cab"><h2>Plantillas para US <i data-v="talla"></i></h2><span>${lista('horma', opHormas())}${lista('talla', opTallas)}</span></div><div class="rejilla"></div></div>
    <div class="dcha"><div data-3d></div><div class="afinar"><h3 class="cual"></h3><div class="perillas">${['arco', 'copa', 'antepie', 'apice', 'alza', 'margen'].map(k => `<div><span>${PAR[k].nombre}</span><div class="pm"><button data-mas="${k}=-${PAR[k].paso}" aria-label="Menos">−</button><b data-v="${k}"></b><button data-mas="${k}=${PAR[k].paso}" aria-label="Más">+</button></div></div>`).join('')}</div>
      <div class="pie"><button data-modulo="todo">Ver todos los ajustes</button><button data-nada="Aquí se guardaría como plantilla base para todos.">Guardar como base</button><button class="fuerte" data-modulo="exportar">Usar y exportar</button></div></div></div></div>`,
  montar(e) {
    const B = [['Estándar neutro', 'La de todos los días', { tipo: 'Estándar', tipoArco: 'Neutro' }, []], ['Delgada', 'Zapato de vestir, chimpunes', { tipo: 'Delgado', tipoArco: 'Neutro' }, []],
      ['Pie plano', 'Arco firme y cuña interna', { tipo: 'Estándar', tipoArco: 'Plano' }, ['cuna_int_retropie']], ['Pie cavo', 'Arco alto y oliva', { tipo: 'Estándar', tipoArco: 'Cavo' }, ['oliva', 'cuna_ext_retropie']],
      ['Metatarsalgia', 'Barra detrás de las cabezas', { tipo: 'Estándar', tipoArco: 'Neutro' }, ['barra_metatarsal']], ['Espolón', 'Descarga en el talón', { tipo: 'Estándar', tipoArco: 'Neutro' }, ['descarga_talon', 'oliva']]];
    let sel = 2;
    const estadoDe = i => { const s = copia(S); for (const k in PAR) if (!PAR[k].uno) s[k + 'I'] = s[k + 'D'] = 0; for (const [k, v] of Object.entries(B[i][2])) poner(k, v, s); s.el = {}; for (const id of B[i][3]) s.el[id] = { I: ELEM[id].alto, D: ELEM[id].alto }; return s; };
    const fotos = () => {
      e.querySelector('.rejilla').innerHTML = B.map((b, i) => `<button class="carta ${i === sel ? 'si' : ''}" data-i="${i}" aria-pressed="${i === sel}"><img alt="" src="${foto(pies(estadoDe(i), { lados: 160, anillos: 34 }), '3d', 460, 300, 112, [.95, .95, .94]).url}"><span><b>${b[0]}</b>${b[1]}</span></button>`).join('');
    };
    const elegir = i => { sel = i; S = estadoDe(i); $$('.carta', e).forEach((c, k) => { c.classList.toggle('si', k === i); c.setAttribute('aria-pressed', k === i); }); e.querySelector('.cual').textContent = B[i][0]; refrescar(); };
    e.addEventListener('click', ev => { const c = ev.target.closest('.carta'); if (c) elegir(+c.dataset.i); });
    let t = S.talla; this.rehacer = () => { if (S.talla !== t) { t = S.talla; fotos(); } };
    fotos(); elegir(2);
  } },
// 7 ---------------------------------------------------------------------------------------------------------------------
{ id: 'espejo', nombre: 'Un lado para cada pie', idea: 'La pantalla está partida como el cuerpo: lo del pie izquierdo a la izquierda, lo del derecho a la derecha. Una cadena en el medio los une o los separa.',
  gana: 'Se acaba la duda de qué pie se está cambiando; las diferencias saltan a la vista.', pierde: 'Si los dos pies son iguales, se ve todo repetido.',
  encuadre: 1.12, vista: 'arriba', mini: ['#fff', '#333', '<rect width="54" height="90" fill="#ffe3d6"/><rect x="126" width="54" height="90" fill="#d8e8fb"/><path d="M10 18h34M10 36h34M10 54h34M136 18h34M136 36h34M136 54h34" stroke-width="5"/><path d="M68 20c8-8 18-2 16 12-2 10-4 16-2 28 0 8-12 8-12 0-2-12-8-30-2-40zM112 20c-8-8-18-2-16 12 2 10 4 16 2 28 0 8 12 8 12 0 2-12 8-30 2-40z" opacity=".3"/>'],
  html: () => `<div class="p7"><div class="lado i"><h2>Izquierdo</h2><div class="filas"></div></div><div class="centro"><div class="comun">${lista('horma', opHormas())}${lista('material', MATERIALES[S.metodo])}${lista('talla', opTallas)}${lista('calzado', CALZADOS)}</div><div data-3d></div><div class="bajo"><button class="copiar" data-c="ID">Copiar izquierdo al derecho</button><div class="vs"><button data-vista="arriba">Arriba</button><button data-vista="3d">3D</button><button data-vista="atras">Talón</button></div><button class="copiar" data-c="DI">Copiar derecho al izquierdo</button></div><div class="exp"><button class="fuerte" data-modulo="exportar">Exportar el par</button></div></div><div class="lado d"><h2>Derecho</h2><div class="filas"></div></div></div>`,
  montar(e) {
    const suelto = new Set(), K = () => [...['arco', 'apice', 'arcoMed', 'copa', 'antepie', 'alza'].map(k => [k, PAR[k].nombre]), ...Object.keys(S.el).map(id => ['el:' + id + ':', corto[id], id])];
    const armar = () => {
      for (const p of ['I', 'D']) e.querySelector('.lado.' + p.toLowerCase() + ' .filas').innerHTML = K().map(([k, t, id]) => { const igual = get(k + 'I') === get(k + 'D') && !suelto.has(k);
        return `<div class="f ${igual ? '' : 'dist'}"><div class="n"><span>${t}</span>${id ? `<button class="q" data-elem="${id}" aria-label="Quitar ${t}">×</button>` : ''}</div><div class="c">${barra(k + p)}${num(k + p)}</div><button class="cad" data-cad="${k}" aria-pressed="${igual}" title="${igual ? 'Unidos: cambian los dos. Clic para separarlos' : 'Separados. Clic para igualarlos'}"><svg viewBox="0 0 24 12"><rect x="1" y="2" width="${igual ? 12 : 8}" height="8" rx="4"/><rect x="${igual ? 11 : 15}" y="2" width="${igual ? 12 : 8}" height="8" rx="4"/></svg></button></div>`; }).join('') + `<select class="nuevo" aria-label="Agregar elemento"><option value="">Agregar elemento…</option>${catalogo.filter(x => !S.el[x.id]).map(x => `<option value="${x.id}">${x.nombre}</option>`).join('')}</select>`;
      pintarValores();
    };
    // unidos: el otro pie sigue
    e.addEventListener('input', ev => { const k = ev.target.dataset.k; if (!k || !/[ID]$/.test(k) || ev.target.tagName === 'SELECT') return; const b = k.slice(0, -1); if (ev.target.value === '' || suelto.has(b)) return; cambiar(k, +ev.target.value); poner(b + (k.endsWith('I') ? 'D' : 'I'), get(k)); ev.stopPropagation(); pintarValores(); });
    e.addEventListener('click', ev => {
      const c = ev.target.closest('[data-cad]'); if (c) { const k = c.dataset.cad; if (c.getAttribute('aria-pressed') === 'true') suelto.add(k); else { suelto.delete(k); previos.push(copia(S)); poner(k + 'D', get(k + 'I')); } refrescar(); armar(); }
      const q = ev.target.closest('.copiar'); if (q) { const [a, b] = q.dataset.c; previos.push(copia(S)); for (const [k] of K()) poner(k + b, get(k + a)); suelto.clear(); refrescar(); armar(); aviso(`Los dos pies quedaron como el ${a === 'I' ? 'izquierdo' : 'derecho'}.`); }
    });
    e.addEventListener('change', ev => { if (ev.target.matches('.nuevo') && ev.target.value) alternar(ev.target.value); });
    // un ejemplo con diferencia, para que se vea
    S.arcoD = 22; suelto.add('arco'); this.rehacer = armar; armar(); refrescar();
  } },
// 9 ---------------------------------------------------------------------------------------------------------------------
{ id: 'tiempo', nombre: 'Línea de construcción', idea: 'Abajo se ve cómo se fue armando la plantilla, paso por paso. Arrastras el marcador para volver atrás, y cada paso se edita o se apaga.',
  gana: 'Se ve qué hizo cada cambio; se prueba "¿y sin la cuña?" con un clic.', pierde: 'Es una forma nueva de pensar; hay que acostumbrarse.',
  encuadre: .98, mini: ['#f1f1ee', '#3a3a36', '<rect width="180" height="90" fill="#f1f1ee"/><rect x="10" y="62" width="24" height="16" fill="#7a7a72" stroke="none"/><rect x="37" y="62" width="24" height="16" fill="#d08700" stroke="none"/><rect x="64" y="62" width="24" height="16" fill="#d08700" stroke="none"/><rect x="91" y="62" width="24" height="16" fill="#5e5ce6" stroke="none"/><rect x="118" y="62" width="24" height="16" fill="#5e5ce6" opacity=".35" stroke="none"/><path d="M116.5 54v30" stroke="#d11" stroke-width="3"/>'],
  html: () => `<div class="p9"><div data-3d></div><div class="edit"></div><div class="linea"><div class="pista"></div><div class="pie"><button class="play">Ver cómo se arma</button><button data-nada="Se dibujaría el contorno con clics sobre la plantilla; queda como un paso más.">+ Descarga</button><button data-nada="Se dibujaría el contorno con clics sobre la plantilla; queda como un paso más.">+ Prótesis</button><span class="cuenta"></span><button data-hacer="deshacer">Deshacer</button><button class="fuerte" data-modulo="exportar">Exportar</button></div></div></div>`,
  montar(e) {
    const self = this, apag = new Set(); let cab = 99, sel = 'arco', reloj;
    const PS = () => [['horma', 'Horma', 'base', []], ['talla', 'Talla', 'base', ['largo', 'ancho']], ['copa', 'Copa', 'forma', ['copa']], ['antepie', 'Antepié', 'forma', ['antepie']], ['arco', 'Arco', 'forma', ['arco', 'apice', 'arcoMed', 'arcoPos', 'largoArco']], ...Object.keys(S.el).map(id => ['el:' + id, corto[id], ELEM[id].baja ? 'baja' : 'elem', ['el:' + id]]), ['alza', 'Alza', 'forma', ['alza']], ['margen', 'Margen y borde', 'fin', ['margen', 'canto']]];
    const vive = i => i < cab && !apag.has(PS()[i][0]);
    self.estado = s0 => { const s = copia(s0), L = PS(); L.forEach(([k], i) => { if (vive(i)) return; if (k === 'copa') s.copaI = s.copaD = 4; if (k === 'antepie') s.antepieI = s.antepieD = 2; if (k === 'arco') { s.arcoI = s.arcoD = 4; s.apiceI = s.apiceD = s.arcoMedI = s.arcoMedD = 0; } if (k.startsWith('el:')) delete s.el[k.slice(3)]; if (k === 'alza') s.alzaI = s.alzaD = 0; if (k === 'margen') s.margen = 0; }); return s; };
    const armar = () => {
      const L = PS(); cab = Math.min(cab, L.length);
      e.querySelector('.pista').innerHTML = L.map(([k, t, c], i) => `<button class="paso ${c} ${k === sel ? 'sel' : ''} ${vive(i) ? '' : 'no'}" data-i="${i}" data-s="${k}" aria-pressed="${k === sel}"><b>${t}</b><span>${k === 'talla' ? 'US ' + S.talla : k === 'horma' ? HORMAS[S.horma].nombre : n1(get(k)) + ' mm'}</span></button>`).join('') + `<button class="mas" title="Agregar un paso">+</button><input class="cab" type="range" min="1" max="${L.length}" value="${cab}" aria-label="Hasta qué paso se muestra" style="--n:${L.length}">`;
      const pista = e.querySelector('.pista'), ult = pista.querySelectorAll('.paso')[cab - 1]; pista.style.setProperty('--x', ult.offsetLeft + ult.offsetWidth + 2 + 'px');
      e.querySelector('.cuenta').textContent = cab < L.length ? `Se muestra hasta "${L[cab - 1][1]}" (${cab} de ${L.length})` : `${L.length} pasos`;
      const p = L.find(x => x[0] === sel) ?? L[3]; sel = p[0];
      e.querySelector('.edit').innerHTML = sel === 'nuevo' ? '' : `<h3>${p[1]}</h3>${sel === 'talla' ? lista('talla', opTallas) : sel === 'horma' ? lista('horma', opHormas()) : ''}${p[3].map(k => `<label><span>${defDe(k).nombre}${U(k) === '%' ? ', %' : ''}</span>${barra(k)}${num(k)}</label>`).join('')}${sel === 'alza' ? lista('alzaTipo', [['talon', 'Alza de talón'], ['completa', 'Alza completa']]) : ''}${sel === 'arco' ? `<div class="seg">${Object.keys(ARCOS).map(a => `<button data-pon="tipoArco=${a}">${a}</button>`).join('')}</div>` : ''}<div class="acc">${!['talla', 'horma'].includes(sel) ? `<button class="apagar">${apag.has(sel) ? 'Encender este paso' : 'Apagar este paso'}</button>` : ''}${sel.startsWith('el:') ? `<button data-elem="${sel.slice(3)}">Borrar</button>` : ''}</div>`;
      pintarValores();
    };
    const pista = e.querySelector('.pista');
    const saltar = c => { cab = lim(c, 1, PS().length); const f = document.activeElement?.matches('.cab'); armar(); if (f) e.querySelector('.cab').focus(); generarYa(); };
    e.addEventListener('input', ev => { if (ev.target.matches('.cab')) saltar(+ev.target.value); });
    let arr = false; pista.addEventListener('pointerdown', ev => { const r = pista.getBoundingClientRect(), x = ev.clientX - r.left + pista.scrollLeft, c = parseFloat(pista.style.getPropertyValue('--x')); if (Math.abs(x - c) < 11) { arr = true; pista.setPointerCapture(ev.pointerId); ev.preventDefault(); } });
    pista.addEventListener('pointermove', ev => { if (!arr) return; const r = pista.getBoundingClientRect(), x = ev.clientX - r.left + pista.scrollLeft; let m = 1, d = 1e9; $$('.paso', pista).forEach((b, i) => { const q = Math.abs(b.offsetLeft + b.offsetWidth - x); if (q < d) { d = q; m = i + 1; } }); if (m !== cab) saltar(m); });
    pista.addEventListener('pointerup', () => { arr = false; });
    e.addEventListener('click', ev => {
      const b = ev.target.closest('.paso'); if (b) { sel = b.dataset.s; armar(); }
      if (ev.target.closest('.apagar')) { apag.has(sel) ? apag.delete(sel) : apag.add(sel); armar(); generarYa(); }
      if (ev.target.closest('.mas')) { e.querySelector('.edit').innerHTML = `<h3>Agregar un paso</h3><div class="nuevos">${catalogo.filter(x => !S.el[x.id]).map(x => `<button data-suma="${x.id}">${corto[x.id] ?? x.nombre}</button>`).join('')}</div>`; }
      const n = ev.target.closest('[data-suma]'); if (n) { sel = 'el:' + n.dataset.suma; cab = 99; alternar(n.dataset.suma); }
      if (ev.target.closest('.play')) { clearInterval(reloj); cab = 1; saltar(1); reloj = setInterval(() => { if (!e.isConnected || cab >= PS().length) { clearInterval(reloj); return; } saltar(cab + 1); }, 650); }
    });
    limpiar.push(() => clearInterval(reloj)); self.rehacer = armar; self.antes = () => $$('.paso', e).forEach(b => { const k = b.dataset.s; b.querySelector('span').textContent = k === 'talla' ? 'US ' + S.talla : k === 'horma' ? HORMAS[S.horma].nombre : n1(get(k)) + ' mm'; }); armar();
  } },
];

// ---------- Galería ----------
const barraG = $('#galeria');
$('#chips').innerHTML = PROPUESTAS.map((p, i) => `<button data-n="${i}" title="${p.nombre}" aria-label="Propuesta ${i + 1}: ${p.nombre}">${i + 1}</button>`).join('');
$('#todas').innerHTML = `<div class="intro"><h1>4 maneras de ver la pantalla de diseño</h1><p>Las 4 tienen todo lo del programa: la barra de arriba, los módulos 1. Base, 3. EVA o Imprimir y 4. Exportar, las herramientas (Medir, Regla, Corte, Mapa de alturas), las vistas, la revisión con sus avisos y las tres hormas. Lo único que cambia es cómo se ve 2. Diseño. Los valores cambian la plantilla de verdad; con las flechas del teclado pasas a la siguiente.</p></div><ol>${PROPUESTAS.map((p, i) => `<li><button data-n="${i}"><svg viewBox="0 0 180 90" style="background:${p.mini[0]};stroke:${p.mini[1]};fill:${p.mini[1]}" aria-hidden="true"><g fill="none">${p.mini[2].replace(/opacity="\.(25|3)"/g, `opacity=".$1" fill="${p.mini[1]}" stroke="none"`)}</g></svg><h2>${i + 1}. ${p.nombre}</h2></button><p>${p.idea}</p><p><b>A favor:</b> ${p.gana}</p><p><b>En contra:</b> ${p.pierde}</p></li>`).join('')}</ol>`;
function abrir(i) {
  limpiar.forEach(f => f()); limpiar = [];
  if (actual) for (const k of ['rehacer', 'al', 'alSalir', 'antes', 'dibujo', 'estado', 'alModulo']) delete actual[k];
  actual = null; document.body.append(lienzo); capa.remove(); cubo.remove(); $('#escena').innerHTML = '';
  HERR = null; MARCAS = []; PEND = null; CORTE = null; VER.mapa = false; VER.izq = VER.der = true; MOD = null; abrirModulo('diseno'); futuros = [];
  const gal = i == null; $('#todas').hidden = !gal; $('#prog').hidden = gal; barraG.classList.toggle('en', !gal); lienzo.style.display = gal ? 'none' : '';
  $$('#chips button').forEach((b, k) => b.setAttribute('aria-current', k === i));
  if (gal) { $('#nom').textContent = ''; history.replaceState(null, '', location.pathname); return; }
  i = (i + PROPUESTAS.length) % PROPUESTAS.length; const p = PROPUESTAS[i];
  $$('#chips button').forEach((b, k) => b.setAttribute('aria-current', k === i));
  history.replaceState(null, '', '#' + (i + 1)); $('#nom').innerHTML = `<b>${p.nombre}</b> <span>${p.idea}</span>`; document.title = `${i + 1}. ${p.nombre} · Propuestas`;
  S = copia(INICIO); previos = []; tRec = 0; ultimoK = 'arco'; n = i; COLOR_EL = [.22, .62, 1];
  actual = p; const e = $('#escena'); e.innerHTML = p.html(); e.querySelector('[data-3d]').append(lienzo, capa, cubo); pintarHerr();
  const s = p.estado; delete p.estado; generarYa(true); if (s) p.estado = s;
  p.montar(e.firstElementChild); generarYa(); p.al?.();
}
let n = null;
visor.alDibujar(() => { actual?.dibujo?.(); dibujarCapa(); });
document.addEventListener('click', ev => { const b = ev.target.closest('[data-n]'); if (b) abrir(+b.dataset.n); if (ev.target.closest('#verTodas')) abrir(n = null); if (ev.target.closest('#ant')) abrir((n ?? 0) - 1); if (ev.target.closest('#sig')) abrir(n == null ? 0 : n + 1); });
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && (HERR || MOD)) { if (HERR) { if (PEND) PEND = null; else HERR = null; pintarHerr(); } else abrirModulo('diseno'); return; }
  if ((ev.ctrlKey || ev.metaKey) && !$('#prog').hidden && !ev.target.closest?.('input[type=text]')) { if (ev.key === 'z') { ev.preventDefault(); deshacer(); actual?.rehacer?.(); } if (ev.key === 'y') { ev.preventDefault(); rehacer(); actual?.rehacer?.(); } }
  if (ev.target.closest?.('input, select, textarea, .anillo')) return; if (ev.key === 'ArrowRight') abrir(n == null ? 0 : n + 1); if (ev.key === 'ArrowLeft' && n != null) abrir(n - 1); if (ev.key === 'Escape' && !$('#prog').hidden) abrir(n = null); });
let tR; addEventListener('resize', () => { clearTimeout(tR); tR = setTimeout(() => { if (actual && R) { visor.encuadrar(cajaDe(R, actual.encuadre ?? 1.1, lienzo.clientWidth / lienzo.clientHeight)); actual.al?.(); dibujarCapa(); } }, 120); });
$('#cargando').remove();
const h = parseInt(location.hash.slice(1)); abrir(h >= 1 && h <= PROPUESTAS.length ? h - 1 : null);
window.maqueta = { abrir, abrirModulo, ponerHerr, get S() { return S; }, get AVISOS() { return AVISOS; }, get MARCAS() { return MARCAS; } };
