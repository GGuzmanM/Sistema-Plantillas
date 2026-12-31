// Pantalla de diseño: lee los valores, genera los dos pies con el motor, los muestra en 3D y exporta.
import { bordeExterno, prepararHorma, hormaConContorno, prepararAcabado, prepararElemento, generar, medidas, solido, volumen, aSTL } from '../motor/plantilla.js';
import { FORMAS_DIBUJO, aDibujo, deDibujo, altoDibujo, mediosDibujo, baseConDibujo, piezaDibujo, comprimirTinta, campoDe, svgACola } from '../motor/dibujoBase.js';
import { TEXTURAS, huecosDe, huecosACola, campoHuecos, cortar, redondear, BORDE_HUECO } from '../motor/texturas.js';
import { crearAros, entrePoses } from './aros.js';
import { crearPanelHistorial, describir, desempaquetar, empaquetar } from './historial.js';
import { crearVisor, crearCubo } from './visor.js';
import { leerSTL, ladoPorNombre, orientar, medirEscaneo, mallaEscaneo, piezasEscaneo, editarEscaneo } from '../motor/escaneo.js';
import { escalaPNG, analizarMuestra, contornoParaReceta, contornoProlijo } from '../motor/muestra.js';
import { imagenDePDF } from '../motor/pdf.js';
import { leerIndicacion, esDeTaller, limpiarPlantilla, textoElemento, detalleElemento, SOLO_AVISO, FASCITIS, CUT_OUT, tallaEU, textoPlantilla, LADOS as LADOS_IND } from '../motor/indicacion.js';
import { crearInicio } from './inicio.js';
import { COLORES, SITIOS, aRGB, fichaHTML, textoFicha, textoZona, vistaArriba } from './ficha.js';
import { abrirVentanaReporte, anotarError } from './reportes.js';
import { gcodeEVA } from '../motor/fresado.js';
import { pedidoDeIndicacion, validarIndicacion, ErrorIndicacion } from '../motor/validarIndicacion.js';
import { proponerArco as buscarArco } from '../motor/arcoEscaneo.js';
import { listaMaquinas, MATERIALES_34, opcionesCalzado, valorCalzado, verCalzado, vaciarCalzado, CALZADO_OTRO, opcionesGcode, opcionesConAjustes, ajustesDeCinta } from './maquinas.js';

const $ = id => document.getElementById(id);
// texto seguro dentro de HTML (auditoría 2026-11-18: nombres de archivos, de elementos y recetas que vienen de otras PC)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const estado = $('estado');
const leer = async ruta => { const r = await fetch(ruta); if (!r.ok) throw new Error('No se pudo leer ' + ruta); return r.json(); };

// ---- Biblioteca ----
const bib = await leer('../biblioteca/biblioteca.json');
// Cuadros de tallas: Hombre y Dama (US → EU → mm, guía de tallas de Lima Blue, 2026-11-13) y la tabla Baroflex
// en EU (27 a 48, incluye niños). `talla` es texto ("9", "7.5", "38").
const baroflex = (await leer('../biblioteca/' + bib.tallas)).tallas, cuadroUSA = await leer('../biblioteca/' + bib.cuadroTallas);
const deUSA = (lista, quien) => lista.map(t => ({ talla: t.us, eu: t.eu, us: t.us, etq: `US ${t.us} · EU ${t.eu}`, corta: `US ${t.us} ${quien}`, largo: t.largo }));
const CUADROS = {
  hombre: { nombre: 'Hombre (US)', tallas: deUSA(cuadroUSA.hombre, 'hombre') },
  dama: { nombre: 'Dama (US)', tallas: deUSA(cuadroUSA.dama, 'dama') },
  eu: { nombre: 'EU Baroflex (27 a 48)', tallas: baroflex.map(t => ({ talla: String(t.talla), eu: t.talla, etq: `EU ${t.talla}`, corta: `EU ${t.talla}`, largo: t.largo })) },
};
const todasTallas = Object.values(CUADROS).flatMap(c => c.tallas);
const LARGO_MIN = Math.min(...todasTallas.map(t => t.largo)), LARGO_MAX = Math.max(...todasTallas.map(t => t.largo));
let tallas = CUADROS.hombre.tallas;   // las del cuadro elegido
// Biblioteca de hormas (Ernesto, 2026-11-16): cada horma es delgada o estándar (bib.tiposHorma) o sirve para las
// dos (la guía de tallas: copa y antepié del producto). Una horma con `base` toma el relieve de esa horma con sus
// factores (`relieve`) y, con `contorno`, el borde propio repartiendo el relieve en proporción.
// puntosHorma: contorno de cada horma (para dibujarla y editarla). Las propias (editor de hormas, 2026-11-17) traen
// sus puntos adentro y se guardan en la carpeta compartida (Biblioteca/hormas.json).
const hormas = {}, acabados = {}, hormaInfo = {}, puntosHorma = {}, datosDe = {};
for (const m of bib.hormas.filter(m => !m.base)) {
  datosDe[m.archivo] = await leer('../biblioteca/' + m.archivo);
  hormas[m.id] = prepararHorma(datosDe[m.archivo], m.ref, m.op); hormaInfo[m.id] = m;   // op: suavizado propio (STL limpio)
}
for (const m of bib.hormas.filter(m => m.contorno)) puntosHorma[m.id] = (await leer('../biblioteca/' + m.contorno)).puntos;
// arma una horma desde su definición: relieve de su base con sus factores y, si tiene, su contorno
function construirHorma(m, puntos) {
  const b = hormaInfo[m.base];
  if (!b || !datosDe[b.archivo]) throw new Error('base de horma desconocida: ' + m.base);
  let h = m.relieve || m.copaLado ? prepararHorma(datosDe[b.archivo], b.ref, { ...b.op, relieve: m.relieve, copaLado: m.copaLado }) : hormas[m.base];
  if (puntos?.length > 20) h = { ...hormaConContorno(h, puntos), deMuestra: false };
  return h;
}
for (const m of bib.hormas.filter(m => m.base)) { hormas[m.id] = construirHorma(m, puntosHorma[m.id]); hormaInfo[m.id] = m; }
// las del programa tal como vienen: si en la carpeta compartida se sobrescribe una, se puede volver a esta
const ORIGINALES_HORMA = Object.fromEntries(bib.hormas.map(m => [m.id, { meta: m, h: hormas[m.id], puntos: puntosHorma[m.id] }]));
for (const a of bib.acabados) acabados[a.id] = prepararAcabado(await leer('../biblioteca/' + a.archivo));
const catalogo = (await leer('../biblioteca/elementos.json')).elementos;
const formas = Object.fromEntries(catalogo.map(e => [e.id, prepararElemento(e)]));
// Caja del elemento en el diseño (Ernesto, 2026-11-19): cada elemento puesto puede llevar su propia caja por pie
// (e.caja = { izq, der }, la misma forma que la caja de la biblioteca: { u0, u1, v0, v1, nf, nc, d }). Reemplaza a la
// caja de la biblioteca solo en este diseño. Las formas se guardan por caja para no rehacerlas en cada dibujo.
let cajaEl = null;   // caja abierta: { i (elemento), pie, herr, sel, hist, lazo }
// escaneo o muestra elegidos para correrlos o girarlos con el ratón (2026-11-19): { tipo: 'escaneo', pie } | { tipo: 'muestra' }
let objElegido = null, modoObj = 'mover';
// aros para girar el escaneo (2026-12-22): giroVivo = lo que se está girando; aroSobre = aro bajo el ratón
let aros = null, giroVivo = null, aroSobre = null, mallasVista = [];
// escaneo y muestra de cada proyecto ya abierto en esta sesión (clave "diseñador/carpeta"); ver crearInicio
const archivosAbiertos = new Map(); let claveArchivos = null;
// zonas dibujadas a mano (2026-11-22): [{ pie, tipo: 'relleno' | 'descarga', puntos: [[x, y], …] mm, altura, borde }]
// zonando = herramienta prendida; dibujoZona = { pie, puntos, rehace (índice de la zona que se redibuja) } a medio
// dibujar; zonaElegida = índice de la zona con el panel abierto (-1 ninguna)
// dibujos SVG en la base (2026-12-21); dibElegido = { i, pie } con el panel abierto, o null
let dibujosBase = [], dibElegido = null;
let zonas = [], zonando = false, dibujoZona = null, zonaElegida = -1, cursorZona = null;
let materialDiseno = '';   // material del diseño elegido a mano (EVA o de impresión); '' = el del tipo de producto
const formasCaja = new Map();
function formaConCaja(e, pie) {
  const c = e.caja?.[pie], base = formas[e.id];
  if (!c || !base) return base;
  const clave = e.id + '|' + JSON.stringify(c);
  let f = formasCaja.get(clave);
  if (!f) {
    const def = catalogo.find(x => x.id === e.id); if (!def) return base;
    f = prepararElemento({ ...def, caja: c });
    if (formasCaja.size > 40) formasCaja.delete(formasCaja.keys().next().value);
    formasCaja.set(clave, f);
  }
  return f;
}
// caja guardada en una receta: se acepta solo si tiene la forma esperada (5 × 5 puntos, números finitos)
function cajaValida(c) {
  if (!c || typeof c !== 'object') return null;
  const n = v => Number.isFinite(+v), lim = (v, a, b) => Math.min(Math.max(+v, a), b);
  if (![c.u0, c.u1, c.v0, c.v1].every(n) || !Array.isArray(c.d) || c.d.length !== 25 || !c.d.every(p => Array.isArray(p) && n(p[0]) && n(p[1]))) return null;
  if (c.d.every(p => !+p[0] && !+p[1])) return null;   // sin cambios: no hace falta guardarla
  return { u0: lim(c.u0, 0, 1), u1: lim(c.u1, 0, 1), v0: lim(c.v0, 0, 1), v1: lim(c.v1, 0, 1), nf: 5, nc: 5, d: c.d.map(p => [lim(p[0], -1, 1), lim(p[1], -1, 1)]) };
}
// los del programa tal como vienen: si en la biblioteca compartida se sobrescribe uno, se puede volver a este
const ORIGINALES = Object.fromEntries(catalogo.map(e => [e.id, JSON.parse(JSON.stringify(e))]));

let visor;
try { visor = crearVisor($('lienzo')); }
catch (e) { $('lienzo').insertAdjacentHTML('afterend', `<div class="error">${esc(e.message)}</div>`); }

// ---- Formulario ----
// "Método de producción" como LutraCAD (2026-11-17): con acabado de resina = impresión 3D; sin acabado = fresado EVA
for (const p of bib.productos) $('producto').add(new Option((p.acabado ? 'Impresión 3D: ' : 'Fresado: ') + p.nombre, p.id));
// textos cortos (Ernesto, 2026-12-10): "Impresión 3D", "Fresado EVA" y "3/4"
for (const p of bib.productos) $('metodo').add(new Option(p.acabado ? 'Impresión 3D' : 'Fresado EVA', p.id));
$('metodo').add(new Option('3/4', 'tres_cuartos'));
for (const m of MATERIALES_34) $('material34').add(new Option(`${m.nombre} (${m.producto === 'resina' ? 'impresión 3D' : 'fresado'})`, m.id));
const esMaterial34 = id => MATERIALES_34.some(m => m.id === id);
// Motion (poliamida) se imprime en la Fuse 30W: producto de impresión 3D; polipropileno se fresa: producto EVA
// 2026-12-21 (Ernesto): la 3/4 también va en EVA y se fresa: base plana y pared recta, como el EVA completo
const evas = () => { try { return maquinas.materiales; } catch { return []; /* al cargar, antes de las máquinas */ } };
const esMaterialEVA = id => evas().some(m => m.id === id);
const producto34 = id => MATERIALES_34.find(m => m.id === id)?.producto ?? (esMaterialEVA(id) ? bib.productos.find(p => !p.acabado).id : 'resina');
const esEVA = () => !bib.productos.find(p => p.id === $('producto').value)?.acabado;
// módulo 3: "EVA" o "Imprimir" según el método, y su sección
function pintarModuloProduccion() {
  const eva = esEVA();
  $('tabProduccion').textContent = eva ? '3. EVA' : '3. Imprimir';
  if (typeof modulo !== 'undefined' && modulo === 'produccion') { $('seccionEVA').hidden = !eva; $('seccionImprimir').hidden = eva; }
}
for (const [id, c] of Object.entries(CUADROS)) $('cuadro').add(new Option(c.nombre, id));
// hormas agrupadas: delgadas, estándar y las que sirven para las dos (se rehace al cargar o guardar hormas propias)
function pintarOpcionesHorma() {
  const s = $('horma'), v = s.value; s.innerHTML = '';
  const grupos = [['', { nombre: 'Para delgadas y estándar' }], ...Object.entries(bib.tiposHorma ?? {}).filter(([, t]) => t?.nombre)];
  for (const [tipo, t] of grupos) {
    const hs = Object.values(hormaInfo).filter(m => !m.oculta && (m.tipo ?? '') === tipo); if (!hs.length) continue;
    const g = document.createElement('optgroup'); g.label = t.nombre;
    for (const m of hs) g.append(new Option(m.nombre + (m.propia ? ' · propia' : ''), m.id));
    s.append(g);
  }
  if (v && hormas[v]) s.value = v;
}
pintarOpcionesHorma();
// Hormas propias de la carpeta compartida (Biblioteca/hormas.json): las nuevas se suman; las que tienen el id de una
// del programa la reemplazan (se puede volver al original). Una definición rota se omite.
function ponerHormasPropias({ hormas: lista = [] } = {}) {
  for (const [id, o] of Object.entries(ORIGINALES_HORMA)) { hormas[id] = o.h; hormaInfo[id] = o.meta; puntosHorma[id] = o.puntos; }
  for (const id of Object.keys(hormaInfo)) if (hormaInfo[id].propia) { delete hormas[id]; delete hormaInfo[id]; delete puntosHorma[id]; }
  for (const def of lista) {
    try {
      if (!def?.id || !def.base || hormaInfo[def.id]?.oculta) continue;
      const h = construirHorma(def, def.puntos), meta = { ...def }; delete meta.puntos;
      if (ORIGINALES_HORMA[def.id]) meta.modificado = true; else meta.propia = true;
      hormas[def.id] = h; hormaInfo[def.id] = meta; puntosHorma[def.id] = def.puntos;
    } catch { /* definición rota: se omite */ }
  }
  hormasMuestra.clear();
  if (!hormas[$('horma').value]) $('horma').value = 'guia_tallas';
  pintarOpcionesHorma(); try { pedir(); } catch { /* al cargar, antes de que exista la pantalla */ }
}
// definición completa de una horma para editarla (con sus puntos), sin las marcas de propia/modificada
function defHorma(id) {
  const m = JSON.parse(JSON.stringify(hormaInfo[id])); delete m.propia; delete m.modificado; delete m.contorno; delete m.origen;
  m.puntos = JSON.parse(JSON.stringify(puntosHorma[id] ?? null));
  // sin archivo de contorno (Guía de tallas desde el STL, 2026-11-17): el contorno de la propia horma, cada 16 puntos
  if (!m.puntos && hormas[id]?.cont) { const c = hormas[id].cont; m.puntos = []; for (let i = 0; i < c.x.length; i += 16) m.puntos.push([+c.x[i].toFixed(1), +c.y[i].toFixed(1)]); }
  if (!m.relieve) m.relieve = {};
  return m;
}

// tipo de diseño (Ernesto, 2026-11-16): delgado (copa 7 desde el 2026-12-15, antes 10; espesor 1,5) o estándar (copa 14, espesor 2)
for (const [id, t] of Object.entries(bib.tiposHorma ?? {})) if (t?.copa) $('tipoDiseno').add(new Option(`${t.nombre.replace(/s$/, '').replace(/a$/, 'o')} · copa ${t.copa} · espesor ${String(t.antepie).replace('.', ',')} mm`, id));
// tipo de arco (Ernesto, 2026-11-16): neutro 20, plano 21, cavo 23 mm, o a mano; "proporcional" solo para recetas de
// antes, que no tenían tipo de arco
// botones del tipo de diseño (como LutraCAD: un clic elige, sin desplegable). Dibujo: la plantilla de costado,
// fina o gruesa. Cambian el desplegable oculto, que sigue siendo el que usa el resto del programa.
{
  const icono = grueso => `<svg viewBox="0 0 44 18" width="44" height="18" aria-hidden="true"><path d="M2 ${grueso ? 11 : 13.5} C8 ${grueso ? 11 : 13.5} 12 ${grueso ? 4 : 6} 20 ${grueso ? 4 : 6} C28 ${grueso ? 4 : 6} 30 ${grueso ? 11 : 13.5} 42 ${grueso ? 11 : 13.5} L42 15.5 L2 15.5 Z" fill="currentColor" opacity=".9"/></svg>`;
  $('botonesTipo').innerHTML = Object.entries(bib.tiposHorma ?? {}).filter(([, t]) => t?.copa).map(([id, t]) =>
    `<button type="button" role="radio" data-tipo="${id}" title="${t.calzados?.join(', ') ?? ''}">${icono(id === 'estandar')}
      <span class="bt-nombre">${id === 'estandar' ? 'Estándar' : 'Delgado'}</span>
      <span class="bt-dato">copa ${t.copa} · espesor ${String(t.antepie).replace('.', ',')}</span></button>`).join('');
  $('botonesTipo').addEventListener('click', ev => {
    const b = ev.target.closest('[data-tipo]'); if (!b || b.disabled || $('tipoDiseno').value === b.dataset.tipo) return;
    $('tipoDiseno').value = b.dataset.tipo; $('tipoDiseno').dispatchEvent(new Event('change')); pintarBotonesTipo();
  });
}
function pintarBotonesTipo() {
  for (const b of document.querySelectorAll('#botonesTipo [data-tipo]')) {
    const si = b.dataset.tipo === $('tipoDiseno').value;
    b.classList.toggle('activo', si); b.setAttribute('aria-checked', String(si));
  }
}
const TIPOS_ARCO =Object.fromEntries(Object.entries(bib.tiposArco ?? {}).filter(([, t]) => t?.altura));
for (const [id, t] of Object.entries(TIPOS_ARCO)) $('tipoArco').add(new Option(`${t.nombre} (${t.altura} mm)`, id));
$('tipoArco').add(new Option('A mano', 'mano'));
{ const o = new Option('Proporcional a la copa (diseño antiguo)', 'horma'); o.hidden = true; $('tipoArco').add(o); }
// botones del tipo de arco (Ernesto, 2026-11-16): neutro, plano y cavo con un clic. "A mano" ya no es un botón: se
// pasa a mano haciendo clic en el número del alto de arco. El desplegable oculto sigue guardando el tipo.
{
  const icono = h => `<svg viewBox="0 0 44 18" width="44" height="18" aria-hidden="true"><path d="M2 15 C9 15 13 ${15 - h} 21 ${15 - h} C29 ${15 - h} 33 15 42 15 L42 16.5 L2 16.5 Z" fill="currentColor" opacity=".9"/></svg>`;
  $('botonesArco').innerHTML = Object.entries(TIPOS_ARCO).map(([id, t]) =>
    `<button type="button" role="radio" data-arco="${id}">${icono(Math.round((t.altura - 14) * 1.1))}
      <span class="bt-nombre">${t.nombre}</span><span class="bt-dato">${t.altura} mm</span></button>`).join('');
  $('botonesArco').addEventListener('click', ev => {
    const b = ev.target.closest('[data-arco]'); if (!b || b.disabled || $('tipoArco').value === b.dataset.arco) return;
    $('tipoArco').value = b.dataset.arco; $('tipoArco').dispatchEvent(new Event('change'));
  });
}

const num = id => parseFloat($(id).value);
const producto = () => bib.productos.find(p => p.id === $('producto').value);
const hormaId = () => (hormas[$('horma').value] ? $('horma').value : producto().horma);
const tipoHorma = () => bib.tiposHorma?.[$('tipoDiseno').value] ?? null;
const arcoPosDefecto = () => hormaInfo[hormaId()]?.valores?.arcoPos ?? ARCO_POS;
const recordar = (k, v) => { try { localStorage.setItem('plantillas.' + k, v); } catch { /* sin almacenamiento */ } };
const recordado = k => { try { return localStorage.getItem('plantillas.' + k); } catch { return null; } };

// Medida desde la guía de tallas o desde la muestra / escaneo (Ernesto, 2026-11-13). Con guía de tallas el largo
// sale del cuadro y abrir el escaneo no lo cambia; con muestra o escaneo el largo sale del pie o de la muestra.
// Margen para pulir (2026-11-19): ya no se suma al largo según el producto; es un interruptor en Plantilla que alarga
// solo la punta (en EVA o impresa, cuando Ernesto lo pide). El largo sigue siendo el de la talla.
const margenPunta = () => $('margenActivo').checked ? Math.min(Math.max(num('margenMm') || 0, 0), 15) : 0;
// y a cada costado del antepié (Ernesto, 2026-11-19: 3 mm por lado)
const margenLados = () => $('margenActivo').checked ? Math.min(Math.max(num('margenLados') || 0, 0), 10) : 0;
// y en el retropié, a los costados y atrás del talón (2026-11-19; 0 por defecto, Ernesto lo pone cuando quiere)
const margenTalon = () => $('margenActivo').checked ? Math.min(Math.max(num('margenTalon') || 0, 0), 10) : 0;
function pintarMargen() {
  const m = margenPunta(), l = margenLados(), t = margenTalon(), e = $('estadoMargen'), c = v => String(v).replace('.', ',');
  e.textContent = m || l || t ? `punta ${c(m)} · costados ${c(l)}${t ? ` · retropié ${c(t)}` : ''} mm` : 'no'; e.classList.toggle('si', !!(m || l || t));
  $('margenMm').disabled = $('margenLados').disabled = $('margenTalon').disabled = !$('margenActivo').checked;
}
// Plantilla 3/4 (Ernesto, 2026-12-10, como LutraCAD): null = completa. Dónde termina cada lado (fracción del largo
// de la talla) y el frente delgado (mezcla 0 = sin frente delgado: la punta queda con el espesor del antepié).
const tresCuartos = () => {
  if (!$('tresCuartosActivo').checked) return null;
  const v = (id, a, b, d) => { const n = num(id); return Math.min(Math.max(Number.isFinite(n) ? n : d, a), b); };
  return { externo: v('tcExterno', 50, 85, 63) / 100, interno: v('tcInterno', 50, 88, 70) / 100,
           mezcla: $('tcFrente').checked ? v('tcMezcla', 5, 50, 30) : 0, grosor: v('tcGrosor', 0.5, 3, 0.9),
           ...($('tcForma').value === 'cascaron' ? { forma: 'cascaron', espesor: v('tcEspesor', 1, 6, 2), ...($('tcTextura').value ? { nervaduras: true, ...($('tcTextura').value !== 'nervaduras' ? { textura: $('tcTextura').value } : {}) } : {}), ...($('tcTalonPlano').checked ? { talonPlano: true } : {}) } : {}),
           ...($('tcCorte').value === 'redondeado' ? { corte: 'redondeado' } : {}) };
};
function pintarTresCuartos() {
  const t = tresCuartos(), e = $('estadoTresCuartos'), c = v => String(Math.round(v * 1000) / 10).replace('.', ',');
  e.textContent = t ? `${t.forma === 'cascaron' ? `hueca por debajo ${String(t.espesor).replace('.', ',')} mm${t.nervaduras ? ` con ${(TEXTURAS[t.textura] ?? 'Nervaduras').replace(/^(?!Y )./, c => c.toLowerCase())}` : ''}${t.talonPlano ? ' · talón plano' : ''} · ` : ''}${t.corte === 'redondeado' ? 'corte redondeado · ' : ''}afuera ${c(t.externo)} · adentro ${c(t.interno)} %${t.mezcla ? ` · frente ${String(t.grosor).replace('.', ',')} mm` : ''}` : 'no';
  e.classList.toggle('si', !!t);
  const on = $('tresCuartosActivo').checked;
  for (const id of ['tcExterno', 'tcInterno', 'tcFrente', 'tcForma', 'tcCorte', 'tcTextura', 'tcTalonPlano']) $(id).disabled = !on;
  // en EVA la fresadora solo trabaja la cara de arriba: la 3/4 es siempre llena, con la base plana
  if (on && esMaterialEVA(materialDiseno)) { $('tcForma').value = 'llena'; $('tcForma').disabled = true; $('tcForma').title = 'En EVA la 3/4 es siempre maciza: la fresadora no ahueca por debajo'; } else $('tcForma').title = '';
  $('filaTcEspesor').style.display = $('tcForma').value === 'cascaron' ? '' : 'none';
  $('filaTcTalon').style.display = $('tcForma').value === 'cascaron' ? '' : 'none';
  $('filaTcTextura').style.display = $('tcForma').value === 'cascaron' ? '' : 'none';
  $('tcMezcla').disabled = $('tcGrosor').disabled = !on || !$('tcFrente').checked;
  pintarMetodo();
}
// "Método de producción" (2026-12-10): EVA, resina o 3/4; la 3/4 lleva su material en #producto
function pintarMetodo() {
  const tc = $('tresCuartosActivo').checked;
  $('metodo').value = tc ? 'tres_cuartos' : $('producto').value;
  // la fila "Material de la 3/4" ya no se muestra (2026-12-11): su lista está en "Material", que cambia con el método
  $('cajaTresCuartos').hidden = !tc;
  if (tc && (esMaterial34(materialDiseno) || esMaterialEVA(materialDiseno))) $('material34').value = materialDiseno;
  pintarMaterialPlantilla();
}
// pasa a 3/4 (con su material) o a un diseño completo; en 3/4 el producto es el fresado
function ponerMetodo(v) {
  const tc = v === 'tres_cuartos', prod = tc ? producto34($('material34').value) : v;
  $('tresCuartosActivo').checked = tc;
  if (tc) {
    $('cajaTresCuartos').open = true; materialDiseno = $('material34').value;
    if (esMaterialEVA(materialDiseno)) { $('materialEva').value = materialDiseno; delete $('materialEva').dataset.pedida; }   // el del G-code
  }
  else if (esMaterial34(materialDiseno)) materialDiseno = '';
  if ($('producto').value !== prod) { $('producto').value = prod; $('producto').dispatchEvent(new Event('change')); }
  pintarTresCuartos(); pedir();
}
$('metodo').addEventListener('change', () => {
  // de EVA completa a 3/4: sigue con el mismo EVA
  if ($('metodo').value === 'tres_cuartos' && !$('tresCuartosActivo').checked && esEVA() && $('materialEva').value) $('material34').value = $('materialEva').value;
  ponerMetodo($('metodo').value);
});
$('material34').addEventListener('change', () => ponerMetodo('tres_cuartos'));
const conGuia = () => $('medidaDesde').value === 'guia';
// Talla (Ernesto, 2026-11-16): primero la EU en negrita, después el largo en mm y al final la US. El desplegable
// del navegador no deja poner negrita, así que se muestra una lista propia; el <select> oculto sigue siendo el
// que guarda la talla (y el que lee el resto del programa).
const textoTalla = t => `EU ${t.eu} · ${t.largo} mm${t.us ? ' · US ' + t.us : ''}`;
// 2026-11-21 (Ernesto): sin fila "Cuadro de tallas"; la US dice si es de hombre (H) o dama (D) y el cuadro se cambia
// con los botones de arriba de la lista
const sexoCuadro = () => ({ hombre: ' H', dama: ' D' })[$('cuadro').value] ?? '';
const htmlTalla = t => `<b>EU ${t.eu}</b><span class="tl-mm">${t.largo} mm</span>${t.us ? `<span class="tl-us">US ${t.us}${sexoCuadro()}</span>` : ''}`;
const CUADRO_CORTO = { hombre: 'Hombre', dama: 'Dama', eu: 'EU' };
function pintarCuadro() {
  const s = $('talla'), v = s.value; s.innerHTML = '';
  for (const t of tallas) s.add(new Option(textoTalla(t), t.talla));
  s.add(new Option('Personalizada', 'otra'));
  s.value = tallas.some(t => t.talla === v) ? v : 'otra';
  pintarSelTalla();
}
function pintarSelTalla() {
  const caja = $('selTalla'); if (!caja) return;
  const t = tallas.find(x => x.talla === $('talla').value);
  caja.querySelector('.st-actual').innerHTML = t ? htmlTalla(t) : '<span class="tl-otra">Personalizada</span>';
  caja.querySelector('.st-boton').setAttribute('aria-label', 'Talla: ' + (t ? textoTalla(t) : 'personalizada'));
  if (!caja.querySelector('.st-lista').hidden) pintarListaTallas();
}
function pintarListaTallas() {
  const lista = $('selTalla').querySelector('.st-lista'), v = $('talla').value;
  const cu = $('cuadro').value;
  lista.innerHTML = [`<li class="st-cuadros" role="presentation">${Object.keys(CUADROS).map(id =>
      `<button type="button" data-cuadro="${id}" class="${id === cu ? 'activo' : ''}" aria-pressed="${id === cu}" title="${esc(CUADROS[id].nombre)}">${CUADRO_CORTO[id] ?? CUADROS[id].nombre}</button>`).join('')}</li>`,
    ...tallas.map(t =>`<li role="option" data-talla="${t.talla}" aria-selected="${t.talla === v}">${htmlTalla(t)}</li>`),
    `<li role="option" data-talla="otra" aria-selected="${v === 'otra'}"><span class="tl-otra">Personalizada</span></li>`].join('');
}
function abrirListaTallas(si) {
  const caja = $('selTalla'), lista = caja.querySelector('.st-lista'), boton = caja.querySelector('.st-boton');
  if (si === undefined) si = lista.hidden;
  if (si) { pintarListaTallas(); lista.hidden = false; lista.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' }); }
  else lista.hidden = true;
  boton.setAttribute('aria-expanded', String(si)); caja.classList.toggle('abierta', si);
}
function elegirTalla(v) {
  abrirListaTallas(false);
  if ($('talla').value !== v) { $('talla').value = v; $('talla').dispatchEvent(new Event('change')); }
  pintarSelTalla(); $('selTalla').querySelector('.st-boton').focus();
}
{
  const caja = $('selTalla'), boton = caja.querySelector('.st-boton'), lista = caja.querySelector('.st-lista');
  boton.addEventListener('click', () => abrirListaTallas());
  lista.addEventListener('click', ev => {
    // cambiar de cuadro deja la lista abierta, con la talla más cercana al largo de ahora
    const cu = ev.target.closest('[data-cuadro]');
    if (cu) { if ($('cuadro').value !== cu.dataset.cuadro) { $('cuadro').value = cu.dataset.cuadro; $('cuadro').dispatchEvent(new Event('change')); } pintarListaTallas(); lista.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' }); return; }
    const li = ev.target.closest('[data-talla]'); if (li) elegirTalla(li.dataset.talla);
  });
  // teclado: flechas cambian de talla, Enter o espacio abren, Esc cierra
  caja.addEventListener('keydown', ev => {
    const opciones = [...tallas.map(t => t.talla), 'otra'], i = opciones.indexOf($('talla').value);
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault(); const n = opciones[Math.min(Math.max(i + (ev.key === 'ArrowDown' ? 1 : -1), 0), opciones.length - 1)];
      if (n !== $('talla').value) { $('talla').value = n; $('talla').dispatchEvent(new Event('change')); pintarSelTalla(); }
      lista.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'Escape' && !lista.hidden) { ev.preventDefault(); ev.stopPropagation(); abrirListaTallas(false); }
    else if (ev.key === 'Enter' && !lista.hidden) { ev.preventDefault(); abrirListaTallas(false); }
  });
  document.addEventListener('pointerdown', ev => { if (!caja.contains(ev.target)) abrirListaTallas(false); });
}
function ponerCuadro(id) {
  if (!CUADROS[id]) id = 'hombre';
  $('cuadro').value = id; tallas = CUADROS[id].tallas; pintarCuadro(); recordar('cuadro', id);
}
const tallaDeLargo = largo => tallas.find(t => t.largo === largo)?.talla ?? 'otra';
const tallaCercana = largo => tallas.reduce((a, b) => (Math.abs(b.largo - largo) < Math.abs(a.largo - largo) ? b : a));
function pintarNotaLargo() {
  const t = tallas.find(x => x.talla === $('talla').value), m = margenPunta();
  $('notaLargo').textContent = !t ? '' : m ? `${t.largo} mm del cuadro + ${String(m).replace('.', ',')} mm para pulir en la punta` : `${t.largo} mm del cuadro`;
  $('notaLargo').hidden = true;   // 2026-11-21 (Ernesto): la nota "… mm del cuadro" no hace falta (el margen se ve en "Margen para pulir")
  pintarSelTalla();   // la lista propia de tallas sigue a la talla elegida
}
function ponerMedidaDesde(modo, aplicar = true) {
  $('medidaDesde').value = modo === 'muestra' ? 'muestra' : 'guia'; recordar('medidaDesde', $('medidaDesde').value);
  if (!aplicar || !conGuia()) return;
  // a guía de tallas: la talla elegida (o la más cercana al largo de ahora), ancho proporcional y forma de la horma
  const t = tallas.find(x => x.talla === $('talla').value) ?? tallaCercana(num('largo'));
  ponerTalla(t.talla); $('anchoAuto').checked = true; escalaTalon = null; talonPedido = null; $('anchoTalonAuto').checked = true;
  if (contornoActual) { contornoActual = null; pintarContorno(); }
  mensaje(`Con guía de tallas: ${t.corta}, largo ${num('largo')} mm.`);
}

// copa y espesor: los del tipo de diseño (delgado o estándar), salvo que la horma traiga los suyos
function valoresDeProducto() {
  const p = producto(), t = tipoHorma(), v = hormaInfo[hormaId()]?.valores ?? {};
  const copa = v.copa ?? t?.copa ?? p.copa, antepie = v.antepie ?? t?.antepie ?? p.antepie;
  for (const s of ['', 'Der']) { $('copa' + s).value = copa; $('antepie' + s).value = antepie; $('canto' + s).value = p.canto ?? 1.2; }
}
// tipo de arco: con neutro, plano o cavo el alto queda fijo (los dos pies); "a mano" deja escribirlo (y separarlo)
function pintarTipoArco() {
  const t = $('tipoArco').value, fijo = TIPOS_ARCO[t];
  if (fijo) { $('arco').value = $('arcoDer').value = fijo.altura; ponerSeparado('arco', false); }
  // con un tipo elegido el número queda bloqueado (solo lectura, así recibe el clic que lo desbloquea)
  const bloqueado = t !== 'mano';
  for (const el of [$('arco'), $('arcoDer')]) {
    el.disabled = false; el.readOnly = bloqueado; el.classList.toggle('bloqueado', bloqueado);
    el.title = bloqueado ? 'Clic para escribir el alto de arco a mano' : '';
  }
  for (const b of document.querySelectorAll('#botonesArco [data-arco]')) {
    const si = b.dataset.arco === t; b.classList.toggle('activo', si); b.setAttribute('aria-checked', String(si));
  }
}
// clic en el alto de arco bloqueado: pasa a "a mano" con el mismo número, listo para escribir
// (en la fila: el casillero del pie derecho se crea después, con el candado)
$('arco').closest('.fila').addEventListener('click', ev => {
  const el = ev.target; if ((el.id !== 'arco' && el.id !== 'arcoDer') || !el.readOnly || el.disabled) return;
  $('tipoArco').value = 'mano'; $('tipoArco').dispatchEvent(new Event('change'));
  el.focus(); el.select();
});
function ponerTalla(talla) {
  const t = tallas.find(x => x.talla === String(talla));
  if (t) { $('talla').value = t.talla; $('largo').value = t.largo; }
  pintarNotaLargo();
}

// Valores por pie, como el candado de LutraCAD: cerrado (por defecto) = un solo valor para los dos pies;
// abierto = el primer casillero es el pie izquierdo y aparece otro para el derecho (Ernesto, 2026-11-12)
const POR_PIE = ['copa', 'antepie', 'arco', 'arcoPos', 'canto'];
const separado = new Set();
for (const id of POR_PIE) {
  const a = $(id), fila = a.closest('.fila'), b = a.cloneNode(), nombre = fila.querySelector('label').textContent;
  b.id = id + 'Der'; b.hidden = true; b.setAttribute('aria-label', nombre + ', pie derecho'); a.after(b);
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'candado'; btn.dataset.candado = id;
  fila.querySelector('.campo').after(btn);
  fila.querySelector('label').insertAdjacentHTML('beforeend', '<small class="izqder"> izq · der</small>');
  fila.classList.add('por-pie');
  b.addEventListener('input', pedir);
  btn.addEventListener('click', () => {
    // 19/12 (Ernesto): el candado del arco se ve siempre; con neutro, plano o cavo, abrirlo pasa a "a mano" con ese alto
    if (id === 'arco' && $('tipoArco').value !== 'mano') { $('tipoArco').value = 'mano'; pintarTipoArco(); }
    ponerSeparado(id, !separado.has(id)); pedir();
  });
  ponerSeparado(id, false);
}
function ponerSeparado(id, si) {
  const btn = document.querySelector(`[data-candado="${id}"]`), nombre = $(id).closest('.fila').querySelector('label').firstChild.textContent.trim();
  if (si && !separado.has(id)) $(id + 'Der').value = $(id).value;
  if (si) separado.add(id); else separado.delete(id);
  $(id + 'Der').hidden = !si;
  $(id).setAttribute('aria-label', si ? nombre + ', pie izquierdo' : nombre);
  $(id).closest('.fila').classList.toggle('separado', si);
  btn.textContent = si ? '🔓' : '🔒';
  btn.title = si ? 'Izquierdo y derecho por separado. Clic para usar el mismo valor en los dos pies (toma el del izquierdo).'
                 : 'El mismo valor en los dos pies. Clic para poner un valor distinto en cada pie.';
  btn.setAttribute('aria-pressed', String(si));
}

// ---- Secciones desplegables (Ernesto, 2026-11-13) ----
// Cada título del panel abre o cierra su sección; empiezan cerradas y el programa recuerda cuáles quedaron
// abiertas. Cerrada, el título muestra un resumen corto (paciente, talla, alturas…).
const seccionesAbiertas = new Set((() => { try { return JSON.parse(recordado('secciones') ?? '[]'); } catch { return []; } })());
const secciones = {};
document.querySelectorAll('aside section > h2').forEach(h => {
  const sec = h.parentElement, clave = h.textContent.trim();
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'plegar';
  b.innerHTML = '<span class="flecha" aria-hidden="true">▸</span><span class="texto"></span><span class="resumen"></span>';
  b.querySelector('.texto').textContent = h.textContent;
  h.textContent = ''; h.appendChild(b);
  secciones[clave] = sec;
  b.addEventListener('click', () => abrirSeccion(clave, sec.classList.contains('cerrada'), true));
  abrirSeccion(clave, seccionesAbiertas.has(clave), false);
});
function abrirSeccion(clave, si = true, guardarlo = true) {
  const sec = secciones[clave]; if (!sec) return;
  sec.classList.toggle('cerrada', !si);
  sec.querySelector('.plegar').setAttribute('aria-expanded', String(si));
  if (si) seccionesAbiertas.add(clave); else seccionesAbiertas.delete(clave);
  if (guardarlo) recordar('secciones', JSON.stringify([...seccionesAbiertas]));
}
const resumenSeccion = (clave, texto) => { const r = secciones[clave]?.querySelector('.resumen'); if (r) { r.textContent = texto; r.title = texto; } };

const nombreTipo = id => ({ delgado: 'delgado', estandar: 'estándar' }[id] ?? id);
// al abrir: la guía de tallas con su tipo (estándar, Ernesto 2026-11-17); una horma sin tipo toma el del producto
$('producto').value = 'resina'; $('horma').value = 'guia_tallas';
$('tipoDiseno').value = hormaInfo.guia_tallas?.tipo ?? producto().tipo ?? 'delgado'; valoresDeProducto();
$('tipoArco').value = 'neutro'; pintarTipoArco();
// cambiar de horma: si es delgada o estándar pone ese tipo de diseño; la línea de corte editada o la muestra se mantienen
$('horma').addEventListener('change', () => {
  const m = hormaInfo[hormaId()];
  if (m.tipo && bib.tiposHorma?.[m.tipo]) $('tipoDiseno').value = m.tipo;
  valoresDeProducto();
  mensaje(`Horma ${m.nombre} (diseño ${nombreTipo($('tipoDiseno').value)}): copa ${$('copa').value.replace('.', ',')} mm, espesor ${$('antepie').value.replace('.', ',')} mm, arco al ${Math.round(arcoPosDefecto() * 100)} %.` +
    (contornoActual ? ' La plantilla mantiene el contorno editado o la muestra elegida; el relieve es el de esta horma.' : ''));
  pedir();
});
$('tipoDiseno').addEventListener('change', () => {
  valoresDeProducto();
  mensaje(`Diseño ${nombreTipo($('tipoDiseno').value)}: copa ${$('copa').value.replace('.', ',')} mm y espesor ${$('antepie').value.replace('.', ',')} mm.`);
  pedir();
});
$('tipoArco').addEventListener('change', () => { pintarTipoArco(); pedir(); });
ponerCuadro(recordado('cuadro') ?? 'hombre'); ponerTalla(tallas.some(t => t.talla === '9') ? '9' : '43');   // el cuadro EU no tiene 9: el largo quedaba vacío
$('medidaDesde').value = recordado('medidaDesde') === 'muestra' ? 'muestra' : 'guia';

// cambiar de producto: con una talla elegida el largo se rehace
$('producto').addEventListener('change', () => {
  // cada producto trae su tipo de diseño (resina: delgado; EVA urbanas: estándar), salvo una horma delgada o estándar
  if (producto().tipo && !hormaInfo[hormaId()]?.tipo) $('tipoDiseno').value = producto().tipo;
  valoresDeProducto();
  // margen para pulir (Ernesto, 2026-11-19): en EVA viene prendido (margenPulido del producto, 5 mm); en impresión 3D
  // apagado, lo elige él
  { const m = producto().margenPulido ?? 0; $('margenActivo').checked = m > 0; if (m > 0) { $('margenMm').value = m; $('margenLados').value = producto().margenLados ?? 3; } pintarMargen(); }
  if ($('talla').value !== 'otra' && conGuia()) ponerTalla($('talla').value); else pintarNotaLargo();
  ajustarMaterialAlMetodo(); pintarMetodo(); pedir();
});
$('cuadro').addEventListener('change', () => {
  const largo = num('largo'); ponerCuadro($('cuadro').value);
  if (conGuia()) ponerTalla(tallaCercana(largo).talla); else { $('talla').value = tallaDeLargo(num('largo')); pintarNotaLargo(); }
  pedir();
});
// elegir una talla es trabajar con la guía de tallas
$('talla').addEventListener('change', () => {
  // sin las casillas de ancho automático (2026-12-11): una talla nueva trae sus anchos (los escritos a mano se pierden)
  if ($('talla').value !== 'otra') { if (conGuia()) { ponerTalla($('talla').value); $('anchoAuto').checked = true; $('anchoTalonAuto').checked = true; escalaTalon = null; talonPedido = null; } else ponerMedidaDesde('guia'); }
  pintarNotaLargo(); pedir();
});
$('medidaDesde').addEventListener('change', () => { ponerMedidaDesde($('medidaDesde').value); pedir(); });
$('largo').addEventListener('input', () => { $('talla').value = tallaDeLargo(num('largo')); pintarNotaLargo(); pedir(); });
for (const id of ['copa', 'antepie', 'arco', 'arcoPos', 'largoArco', 'canto', 'paciente', 'contactoPct', 'corrArcoIzq', 'corrArcoDer', 'corrApiceIzq', 'corrApiceDer', 'alzaIzq', 'alzaDer']) $(id).addEventListener('input', pedir);
$('alzaATalon').addEventListener('click', () => { $('alzaTipo').value = 'talon'; pedir(); });
$('margenActivo').addEventListener('change', () => { pintarMargen(); pintarNotaLargo(); pedir(); });
for (const id of ['tresCuartosActivo', 'tcFrente', 'tcForma', 'tcCorte', 'tcTextura', 'tcTalonPlano']) $(id).addEventListener('change', () => { pintarTresCuartos(); pedir(); });
for (const id of ['tcExterno', 'tcInterno', 'tcMezcla', 'tcGrosor', 'tcEspesor']) $(id).addEventListener('input', () => { pintarTresCuartos(); pedir(); });
pintarTresCuartos();
for (const id of ['margenMm', 'margenLados', 'margenTalon']) $(id).addEventListener('input', () => { pintarMargen(); pintarNotaLargo(); pedir(); });
pintarMargen();
for (const id of ['arcoPosAuto', 'contactoActivo', 'contactoForma']) $(id).addEventListener('change', pedir);
// Anchos (Ernesto, 2026-11-16): se escriben como se miden en la plantilla. El ancho del antepié se pasa al ancho de
// la horma ("ancho", oculto) con la proporción de la última plantilla; el del talón, a un factor solo del talón.
// Auditoría 2026-11-16: la proporción se toma de la última plantilla generada (ultimoAncho), no del casillero que la
// tecla anterior ya cambió: antes, escribir "90,5" dejaba 77,5 mm y "100" y "110" seguidos dejaban 141,8 mm.
// Fuera del rango del casillero (40 a 140 mm el antepié, 30 a 110 el talón) no se aplica hasta que se corrija.
let escalaTalon = null;   // null = el talón de la horma
let talonPedido = null;   // ancho del talón escrito: se afina en la plantilla siguiente (la escala no es lineal)
const enRango = (id, v) => Number.isFinite(v) && v >= parseFloat($(id).min) && v <= parseFloat($(id).max);
$('anchoAntepie').addEventListener('input', () => {
  const v = num('anchoAntepie');
  // fuera de rango (QA-02, 2026-11-18): queda escrito a mano y valoresFuera() lo marca y bloquea exportar
  if (!enRango('anchoAntepie', v)) { $('anchoAuto').checked = false; pedir(); return; }
  if (!ultimoAncho) return;
  $('ancho').value = (v * ultimoAncho.ancho / ultimoAncho.antepie).toFixed(2); $('anchoAuto').checked = false; pedir();
});
$('anchoAuto').addEventListener('change', pedir);
$('anchoTalon').addEventListener('input', () => {
  const v = num('anchoTalon');
  if (!enRango('anchoTalon', v)) { $('anchoTalonAuto').checked = false; pedir(); return; }
  if (!ultimoAncho) return;
  talonPedido = v;
  escalaTalon = Math.min(Math.max(v / (ultimoAncho.talon / ultimoAncho.escala), 0.6), 1.5); $('anchoTalonAuto').checked = false; pedir();
});
$('anchoTalonAuto').addEventListener('change', () => { if ($('anchoTalonAuto').checked) { escalaTalon = null; talonPedido = null; } pedir(); });

// ---- Elementos ----
// cada uno con su altura por pie (0 en un pie = ese pie no lo lleva) y su posición por pie:
// mov.izq = [adelante, hacia interno] en mm respecto de donde lo pone la biblioteca
let elegidos = [], activo = -1;
// pie del elemento elegido (verde en ese pie, rojo el mismo elemento en el otro, como LutraCAD) y qué hace arrastrarlo
let activoPie = 'izq', modoElem = 'mover';
let ladoPedido = null;   // pie de la muestra guardado en el diseño (16/12)
let contornoActual = null, alturaBordeActual = null;   // { archivo, puntos } cuando la plantilla tiene la forma de la muestra
// Lista de "Agregar elemento": favoritos primero y después por categoría (Biblioteca, 2026-11-13)
const CATEGORIAS = ['Cuñas', 'Barras y olivas', 'Arcos', 'Talón', 'Otros'];
let favoritos = [];
// Descarga de apófisis (Ernesto, 21/12): sale en la biblioteca con las demás descargas, pero no es una forma de
// elementos.json sino una zona pegada al borde de afuera (z.apofisis): al elegirla se marca su lugar con un clic
const DE_ZONA = [{ id: 'descarga_apofisis', nombre: 'Descarga de apófisis', categoria: 'Descargas', descarga: true, altura: 1.5, zona: 'apofisis' }];
const catalogoCompleto = () => [...catalogo, ...DE_ZONA];
function pintarListaElementos() {
  const s = $('agregarElemento'); while (s.children.length > 1) s.lastChild.remove();
  const grupo = (etq, lista) => {
    if (!lista.length) return;
    const g = document.createElement('optgroup'); g.label = etq;
    for (const e of lista) g.append(new Option(e.nombre + (e.propio ? ' · propio' : ''), e.id));
    s.append(g);
  };
  grupo('★ Favoritos', favoritos.map(id => catalogoCompleto().find(e => e.id === id)).filter(Boolean));
  const cats = [...CATEGORIAS, ...new Set(catalogo.map(e => e.categoria).filter(c => c && !CATEGORIAS.includes(c)))];
  for (const c of cats) grupo(c, catalogoCompleto().filter(e => (e.categoria || 'Otros') === c));
}
pintarListaElementos();
// Ventana "Agregar elemento" con el dibujo de cada uno sobre la plantilla, como la de LutraCAD (Ernesto, 2026-11-19):
// favoritos primero y después por categoría; clic en uno lo agrega (por la lista oculta, igual que antes).
let veFiltro = '';
function pintarVentanaElementos() {
  const cats = [...CATEGORIAS, ...new Set(catalogo.map(e => e.categoria).filter(c => c && !CATEGORIAS.includes(c)))];
  const pasa = e => !veFiltro || e.nombre.toLowerCase().includes(veFiltro);
  const grupos = [['★ Favoritos', favoritos.map(id => catalogoCompleto().find(e => e.id === id)).filter(Boolean)],
                  ...cats.map(c => [c, catalogoCompleto().filter(e => (e.categoria || 'Otros') === c)])]
    .map(([t, l]) => [t, l.filter(pasa)]).filter(([, l]) => l.length);
  const tarjeta = e => `<button class="ve-tarjeta${e.descarga ? ' descarga' : ''}" data-agregar="${esc(e.id)}" title="${esc(e.nombre)} · ${String(e.altura ?? '').replace('.', ',')} mm${e.descarga ? ' de profundidad' : ''}">
      <canvas width="96" height="134" data-ve-mini="${esc(e.id)}" aria-hidden="true"></canvas>
      <span>${esc(e.nombre)}${e.propio ? ' <em>propio</em>' : ''}</span></button>`;
  $('veLista').innerHTML = grupos.length
    ? grupos.map(([t, l]) => `<h3>${esc(t)}</h3><div class="ve-grilla">${l.map(tarjeta).join('')}</div>`).join('')
    : '<p class="ve-vacio">Nada coincide con la búsqueda.</p>';
  // dibujos de a uno, para no trabar la pantalla
  const minis = [...$('veLista').querySelectorAll('[data-ve-mini]')];
  const sig = () => { const cv = minis.shift(); if (!cv || !$('ventanaElementos').open) return; const def = catalogoCompleto().find(e => e.id === cv.dataset.veMini); if (def) miniaturaElemento(def, cv); requestAnimationFrame(sig); };
  requestAnimationFrame(sig);
}
$('abrirElementos').addEventListener('click', () => {
  veFiltro = ''; $('veBuscar').value = ''; $('ventanaElementos').showModal(); pintarVentanaElementos(); $('veBuscar').focus();
});
$('veBuscar').addEventListener('input', () => { veFiltro = $('veBuscar').value.trim().toLowerCase(); pintarVentanaElementos(); });
$('veCerrar').addEventListener('click', () => $('ventanaElementos').close());
// clic fuera de la ventana (en el fondo oscuro) la cierra
$('ventanaElementos').addEventListener('click', ev => { if (ev.target === $('ventanaElementos')) $('ventanaElementos').close(); });
$('veLista').addEventListener('click', ev => {
  const b = ev.target.closest('[data-agregar]'); if (!b) return;
  $('ventanaElementos').close();
  const s = $('agregarElemento'); s.value = b.dataset.agregar; s.dispatchEvent(new Event('change'));
});
// Elementos propios de Lima Blue (de la carpeta compartida, Biblioteca/elementos.json): se suman al catálogo
function ponerElementosPropios({ elementos = [], favoritos: fav = [] } = {}) {
  formasCaja.clear();   // las formas con caja salen de la biblioteca: se rehacen con la biblioteca nueva
  // primero vuelve todo a como viene el programa
  for (let i = catalogo.length - 1; i >= 0; i--) {
    const e = catalogo[i];
    if (ORIGINALES[e.id]) { if (e.modificado) { catalogo[i] = JSON.parse(JSON.stringify(ORIGINALES[e.id])); formas[e.id] = prepararElemento(catalogo[i]); } }
    else if (e.propio) { delete formas[e.id]; catalogo.splice(i, 1); }
  }
  for (const def of elementos) {
    try {
      const forma = prepararElemento(def), i = catalogo.findIndex(e => e.id === def.id);
      // uno del programa sobrescrito desde la Biblioteca (Ernesto, 2026-11-14): reemplaza al original
      if (i >= 0 && ORIGINALES[def.id]) catalogo[i] = { ...def, modificado: true };
      else if (i < 0) catalogo.push({ ...def, propio: true });
      else continue;
      formas[def.id] = forma;
    } catch { /* definición rota: se omite */ }
  }
  favoritos = fav.filter(id => catalogoCompleto().some(e => e.id === id));
  pintarListaElementos(); pedir();
}
// Dibujo de un elemento visto desde arriba sobre una plantilla izquierda de 240 mm (tarjetas de la Biblioteca)
function miniaturaElemento(def, cv, opciones = {}) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height; c.clearRect(0, 0, W, H);
  let g;
  try {
    const h = hormas[bib.productos[0].horma];
    if (def.zona === 'apofisis') {
      // el dibujo es su óvalo pegado al borde de afuera
      const b = { largo: 240, antepie: 1.5, copa: 10, canto: 1.2, lado: 'izq', lados: 220, arcos: 50, anillos: 40, arcoPos: ARCO_POS }, y = 70;
      const g0 = generar(h, b), o = { ...APOFISIS_NUEVA };
      g = generar(h, { ...b, zonas: [{ tipo: 'descarga', apofisis: true, altura: 6, borde: SUBIDA_APOFISIS, hueco: def.altura, ovalo: o, puntos: puntosOvalo(filaExterna(g0, 'izq', y).x, y, o, 'izq') }] });
      g.aportes = [g.distZonas[0].map(d => Math.max(d, 0) / 4)];
    } else {
    const forma = prepararElemento(def);
    // los guardados desde un diseño se dibujan con su tamaño, giro y posición (salvo al editar su forma con la caja)
    const ini = opciones.sinInicial ? null : def.inicial;
    g = generar(h, { largo: 240, antepie: 1.5, copa: 10, canto: 1.2, lado: 'izq', lados: opciones.zona || opciones.silueta ? 220 : 120, arcos: opciones.zona || opciones.silueta ? 50 : 30, anillos: opciones.zona || opciones.silueta ? 40 : 18, arcoPos: ARCO_POS,
                     elementos: [{ forma, altura: Math.max(ini?.altura ?? def.altura ?? 3, 1), mover: ini?.mov, giro: ini?.giro ?? 0,
                                   escala: ini?.tam ? [ini.tam[0] / 100, ini.tam[1] / 100] : [1, 1] }] });
    }
  } catch { c.fillStyle = '#b3261e'; c.font = '12px system-ui'; c.fillText('Forma con error', 10, 20); return; }
  const { ns, nr, x, y, aportes } = g, ap = aportes[0];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  // silueta (Biblioteca, Ernesto 2026-11-17, como LutraCAD): solo la forma del elemento, sin la plantilla
  if (opciones.silueta) {
    for (let q = 0; q < x.length; q++) if (ap[q] > ELEM_BORDE + 0.05) { x0 = Math.min(x0, x[q]); x1 = Math.max(x1, x[q]); y0 = Math.min(y0, y[q]); y1 = Math.max(y1, y[q]); }
    if (!(x1 > x0)) return;
    const mg = opciones.margen ?? 6, k = Math.min((W - mg) / (x1 - x0), (H - mg) / (y1 - y0)), ox = (W - k * (x1 - x0)) / 2, oy = (H - k * (y1 - y0)) / 2;
    const P = q => [ox + (x[q] - x0) * k, H - oy - (y[q] - y0) * k];
    for (let i = 0; i < ns; i++) {
      const j = (i + 1) % ns;
      for (let kk = 0; kk < nr - 1; kk++) {
        const a = i * nr + kk, b = j * nr + kk, cc = j * nr + kk + 1, d = i * nr + kk + 1;
        // recorta cada celda justo donde el elemento empieza (interpolando), así el borde sale liso y sin escalones
        const vs = [a, b, cc, d], pts = [];
        for (let n = 0; n < 4; n++) {
          const p = vs[n], q = vs[(n + 1) % 4], hp = ap[p] - ELEM_BORDE, hq = ap[q] - ELEM_BORDE;
          if (hp > 0) pts.push(P(p));
          if ((hp > 0) !== (hq > 0)) { const t = hp / (hp - hq), [px, py] = P(p), [qx, qy] = P(q); pts.push([px + t * (qx - px), py + t * (qy - py)]); }
        }
        if (pts.length < 3) continue;
        const col = SILUETA.map(u => Math.min(255, Math.round(255 * u * luzCara(g, a, b, cc, d))));
        c.fillStyle = c.strokeStyle = `rgb(${col.join(',')})`; c.lineWidth = 0.5;
        c.beginPath(); pts.forEach(([px, py], n) => n ? c.lineTo(px, py) : c.moveTo(px, py)); c.closePath(); c.fill(); c.stroke();
      }
    }
    return;
  }
  for (let q = 0; q < x.length; q++) { x0 = Math.min(x0, x[q]); x1 = Math.max(x1, x[q]); y0 = Math.min(y0, y[q]); y1 = Math.max(y1, y[q]); }
  // zona = { u0, u1 } (fracciones del largo): se acerca a ese tramo de la plantilla, de borde a borde (caja del editor)
  if (opciones.zona) {
    const ya = Math.max(opciones.zona.u0 * 240, y0), yb = Math.min(opciones.zona.u1 * 240, y1);
    let xa = Infinity, xb = -Infinity;
    for (let i = 0; i < ns; i++) { const q = i * nr; if (y[q] >= ya - 5 && y[q] <= yb + 5) { xa = Math.min(xa, x[q]); xb = Math.max(xb, x[q]); } }
    if (xb > xa) { x0 = xa - 4; x1 = xb + 4; y0 = ya; y1 = yb; }
  }
  const k = Math.min((W - 16) / (x1 - x0), (H - 16) / (y1 - y0)), ox = (W - k * (x1 - x0)) / 2, oy = (H - k * (y1 - y0)) / 2;
  const P = q => [ox + (x[q] - x0) * k, H - oy - (y[q] - y0) * k];   // dedos arriba
  const alto = Math.max(...ap) || 1, colorE = def.descarga ? COLOR_DESCARGA : COLOR_ELEMENTO, sil = !!opciones.silueta;
  for (let i = 0; i < ns; i++) {
    const j = (i + 1) % ns;
    for (let kk = 0; kk < nr - 1; kk++) {
      const a = i * nr + kk, b = j * nr + kk, cc = j * nr + kk + 1, d = i * nr + kk + 1;
      const m = (ap[a] + ap[b] + ap[cc] + ap[d]) / 4, t = m > ELEM_BORDE ? 0.55 + 0.45 * Math.min(m / alto, 1) : 0;
      const s = sil ? luzCara(g, a, b, cc, d) : 1, base = sil ? SILUETA : COLOR_PLANTILLA;
      const col = base.map((v, n) => Math.round(255 * s * (v + t * (colorE[n] - v))));
      c.fillStyle = c.strokeStyle = `rgb(${col.join(',')})`; c.lineWidth = 0.6;
      c.beginPath(); for (const q of [a, b, cc, d]) { const [px, py] = P(q); q === a ? c.moveTo(px, py) : c.lineTo(px, py); } c.closePath(); c.fill(); c.stroke();
    }
  }
  c.strokeStyle = sil ? 'rgba(120,130,140,.7)' : '#0d6122'; c.lineWidth = sil ? 0.8 : 1.4; c.beginPath();
  for (let i = 0; i <= ns; i++) { const [px, py] = P((i % ns) * nr); i ? c.lineTo(px, py) : c.moveTo(px, py); }
  c.stroke();
  // para la caja del editor: de (u, v) del elemento a píxeles del dibujo y de vuelta (como lo lee el motor: v es la
  // fracción del ancho de la fila, con el ancho tomado entre el 10 % y el 90 % del largo)
  const largo = 240, bordes = yy => {
    const yc = Math.min(Math.max(yy, 0.1 * largo), 0.9 * largo); let a = Infinity, b = -Infinity;
    for (let i = 0; i < ns; i++) {
      const p = i * nr, q = ((i + 1) % ns) * nr;
      if ((y[p] - yc) * (y[q] - yc) <= 0 && y[p] !== y[q]) { const xx = x[p] + ((yc - y[p]) / (y[q] - y[p])) * (x[q] - x[p]); a = Math.min(a, xx); b = Math.max(b, xx); }
    }
    return [a, b];
  };
  cv._mapa = {
    aPx: (u, v) => { const yy = u * largo, [a, b] = bordes(yy), xx = a + v * (b - a); return [ox + (xx - x0) * k, H - oy - (yy - y0) * k]; },
    dePx: (px, py) => { const yy = (H - oy - py) / k + y0, xx = (px - ox) / k + x0, [a, b] = bordes(yy); return [yy / largo, (xx - a) / (b - a)]; },
  };
}
// Hormas para la Biblioteca (2026-11-16): nombre, tipo, valores y dibujo (de arriba, con el relieve en tonos, y de
// costado, la silueta del lado interno), con la copa y el antepié de su tipo a 260 mm
function listaHormas() {
  return Object.values(hormaInfo).filter(m => !m.oculta).map(m => {
    const t = bib.tiposHorma?.[m.tipo], p = bib.productos.find(x => x.horma === m.id) ?? bib.productos[0];
    const copa = m.valores?.copa ?? t?.copa ?? p.copa, antepie = m.valores?.antepie ?? t?.antepie ?? p.antepie;
    return { id: m.id, nombre: m.nombre, tipo: m.tipo ?? '', tipoNombre: t?.nombre ?? 'Para delgadas y estándar', nota: m.nota ?? '',
             calzados: t?.calzados ?? [], copa, antepie, arco: m.valores?.arco ?? null, arcoPos: m.valores?.arcoPos ?? ARCO_POS,
             propia: !!m.propia, modificado: !!m.modificado, editable: !!m.base,
             dibujar: cv => miniaturaHorma(hormas[m.id], cv, { copa, antepie, arco: m.valores?.arco, arcoPos: m.valores?.arcoPos ?? ARCO_POS }) };
  });
}
// ---- Editor de hormas (Biblioteca, 2026-11-17) ----
// Lo que el editor necesita del programa: armar la horma de una definición, generar la plantilla de muestra (260 mm,
// con la copa y el espesor de su tipo y arco neutro), medir su costado y mostrarla en 3D.
const editorHorma = {
  tipos: () => Object.fromEntries(Object.entries(bib.tiposHorma ?? {}).filter(([, t]) => t?.copa)),
  def: defHorma,
  construir: def => construirHorma(def, def.puntos),
  // Nueva horma desde una muestra (Ernesto, 2026-12-21): se lee igual que en el diseño y su contorno pasa a ser el de la horma
  leerMuestra: f => leerMuestra(f, true),
  puntosMuestra: (m, lado, borde) => contornoParaReceta(contornoProlijo(m.a.contorno.map(([x, y]) => [lado === m.a.lado ? x : -x, y]), borde)),
  dibujar: (def, cv) => { const v = editorHorma.valores(def); miniaturaHorma(construirHorma(def, def.puntos), cv, { copa: v.copa, antepie: v.antepie, arcoPos: def.valores?.arcoPos ?? ARCO_POS }); },
  valores: def => { const t = bib.tiposHorma?.[def.tipo] ?? bib.tiposHorma?.estandar; return { copa: def.valores?.copa ?? t.copa, antepie: def.valores?.antepie ?? t.antepie, arco: TIPOS_ARCO.neutro?.altura ?? 20 }; },
  generar(h, def, rapido = false) {
    const v = editorHorma.valores(def);
    return generar(h, { largo: 260, ...v, canto: 1.2, lado: 'izq', arcoPos: def.valores?.arcoPos ?? ARCO_POS,
                        acabado: rapido ? undefined : acabados[bib.productos[0].acabado], ...(rapido ? { lados: 160, anillos: 24 } : {}) });
  },
  // costado: lo más alto en cada tramo del largo (lado interno) y la altura del borde externo, cada 1 % del largo
  perfil(g) {
    const N = 100, L = 260, sil = new Array(N + 1).fill(0), int = new Array(N + 1).fill(0), ext = new Array(N + 1).fill(null), xmin = new Array(N + 1).fill(Infinity);
    for (let q = 0; q < g.x.length; q++) { const k = Math.round(g.y[q] / L * N); if (k >= 0 && k <= N) { sil[k] = Math.max(sil[k], g.z[q]); if (g.x[q] > 0) int[k] = Math.max(int[k], g.z[q]); } }
    for (let i = 0; i < g.ns; i++) { const q = i * g.nr, k = Math.round(g.y[q] / L * N); if (k >= 0 && k <= N && g.x[q] < 0 && g.x[q] < xmin[k]) { xmin[k] = g.x[q]; ext[k] = g.z[q]; } }
    for (let k = 0; k <= N; k++) { if (!sil[k]) sil[k] = sil[k - 1] ?? sil[k + 1] ?? 0; if (ext[k] == null) ext[k] = ext[k - 1] ?? sil[k]; if (!int[k]) int[k] = int[k - 1] || sil[k]; }
    return { sil, int, ext, N };   // int = lo más alto del lado interno (los puntos rojos)
  },
  vista3D(cv, cubo) {
    const v = crearVisor(cv); if (cubo) crearCubo(cubo, v);
    let primera = true;
    return {
      poner(g) {
        const mm = modoMapa; modoMapa = null;
        try { v.poner([malla(g, 0), contornoPlantilla(g, 0)]); } finally { modoMapa = mm; }
        if (primera) { let x0 = Infinity, x1 = -Infinity; for (const xx of g.x) { x0 = Math.min(x0, xx); x1 = Math.max(x1, xx); } v.encuadrar([x0, 0, 0, x1, 260, 22]); primera = false; }
      },
      vista: n => v.vista(n),
      visor: v,   // para los puntos de edición sobre el 3D (proyectar, rayo, alDibujar, alClic, alAgarrar)
      cerrar() { try { cv.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* ya cerrado */ } },
    };
  },
};
// Miniaturas tipo silueta (Biblioteca): color claro y una luz desde arriba a la izquierda; lo inclinado se oscurece
const SILUETA = [0.6, 0.61, 0.66];   // gris grafito sobre fondo blanco (tema 2026-11-23; antes casi blanco, para el fondo azul)
function luzCara(g, a, b, cc, d) {
  const { x, y, z } = g;
  const u = [x[cc] - x[a], y[cc] - y[a], (z[cc] - z[a]) * 1.6], w = [x[d] - x[b], y[d] - y[b], (z[d] - z[b]) * 1.6];
  let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  if (n[2] < 0) n = n.map(v => -v);
  const ln = Math.hypot(...n) || 1, L = [-0.45, 0.35, 0.82];
  return 0.8 + 0.24 * Math.max(0, (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / ln);
}
function miniaturaHorma(h, cv, v) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height; c.clearRect(0, 0, W, H);
  let g; try { g = generar(h, { largo: 260, antepie: v.antepie, copa: v.copa, ...(v.arco ? { arco: v.arco } : {}), canto: 1.2, lado: 'izq', lados: 120, arcos: 30, anillos: 18, arcoPos: v.arcoPos }); }
  catch { c.fillStyle = '#b3261e'; c.font = '12px system-ui'; c.fillText('Horma con error', 10, 20); return; }
  // Solo la vista de arriba (Ernesto, 2026-11-16), en proporción y centrada
  const { ns, nr, x, y, z } = g;
  let x0 = Infinity, x1 = -Infinity, zMax = 0;
  for (let q = 0; q < x.length; q++) { x0 = Math.min(x0, x[q]); x1 = Math.max(x1, x[q]); zMax = Math.max(zMax, z[q]); }
  const k = Math.min((W - 20) / (x1 - x0), (H - 20) / 260);
  const ox = (W - k * (x1 - x0)) / 2, oy = (H - 260 * k) / 2;
  const P = q => [ox + (x[q] - x0) * k, H - oy - y[q] * k];
  // silueta clara con luz, como la biblioteca de LutraCAD (Ernesto, 2026-11-17): el relieve se ve por la sombra
  for (let i = 0; i < ns; i++) {
    const j = (i + 1) % ns;
    for (let kk = 0; kk < nr - 1; kk++) {
      const a = i * nr + kk, b = j * nr + kk, cc = j * nr + kk + 1, d = i * nr + kk + 1;
      const s = luzCara(g, a, b, cc, d), col = SILUETA.map(u => Math.round(255 * u * s));
      c.fillStyle = c.strokeStyle = `rgb(${col.join(',')})`; c.lineWidth = 0.6;
      c.beginPath(); for (const q of [a, b, cc, d]) { const [px, py] = P(q); q === a ? c.moveTo(px, py) : c.lineTo(px, py); } c.closePath(); c.fill(); c.stroke();
    }
  }
  c.strokeStyle = 'rgba(120,130,140,.7)'; c.lineWidth = 0.8; c.beginPath();
  for (let i = 0; i <= ns; i++) { const [px, py] = P((i % ns) * nr); i ? c.lineTo(px, py) : c.moveTo(px, py); }
  c.stroke();
}
// Vista 3D del editor de elementos (Biblioteca, pantalla completa; Ernesto 2026-11-14): la plantilla izquierda de
// 240 mm con el elemento, en un visor propio que se gira, acerca y mueve igual que el del diseño.
// De (u, v) del elemento a mm de una plantilla generada (pie izquierdo) y de vuelta, como lo lee el motor: v es la
// fracción del ancho de la fila, con el ancho tomado entre el 10 % y el 90 % del largo.
function mapaUV(g) {
  const { ns, nr, x, y } = g; let largo = 0; for (let i = 0; i < ns; i++) largo = Math.max(largo, y[i * nr]);
  const bordes = yy => {
    const yc = Math.min(Math.max(yy, 0.1 * largo), 0.9 * largo); let a = Infinity, b = -Infinity;
    for (let i = 0; i < ns; i++) {
      const p = i * nr, q = ((i + 1) % ns) * nr;
      if ((y[p] - yc) * (y[q] - yc) <= 0 && y[p] !== y[q]) { const xx = x[p] + ((yc - y[p]) / (y[q] - y[p])) * (x[q] - x[p]); a = Math.min(a, xx); b = Math.max(b, xx); }
    }
    return [a, b];
  };
  return {
    largo,
    aMundo: (u, v) => { const yy = u * largo, [a, b] = bordes(yy); return [a + v * (b - a), yy]; },
    deMundo: (xx, yy) => { const [a, b] = bordes(yy); return [yy / largo, (xx - a) / (b - a)]; },
  };
}
function vista3DElemento(cv, cubo) {
  const v = crearVisor(cv), h = hormas[bib.productos[0].horma];
  if (cubo) crearCubo(cubo, v);
  let primera = true, g = null, mapa = null;
  return {
    visor: v,
    mapa: () => mapa,
    // lo más alto del elemento a lo largo, en u: { x, y, z (arriba), base (z de la plantilla), alto (mm del elemento) }
    cresta(u) {
      if (!g) return null;
      const yy = u * mapa.largo, ap = g.aportes[0]; let mejor = -1, qm = -1;
      for (let q = 0; q < ap.length; q++) if (Math.abs(g.y[q] - yy) < 2.5 && ap[q] > mejor) { mejor = ap[q]; qm = q; }
      if (qm < 0) return null;
      return { x: g.x[qm], y: yy, z: g.z[qm], base: g.z[qm] - ap[qm], alto: ap[qm] };
    },
    poner(def) {
      try {
        g = generar(h, { largo: 240, antepie: 1.5, copa: 10, canto: 1.2, lado: 'izq', arcoPos: ARCO_POS,
                         acabado: bib.productos[0].acabado ? acabados[bib.productos[0].acabado] : undefined,
                         elementos: [{ forma: prepararElemento(def), altura: Math.max(def.altura ?? 3, 0.5) }] });
      } catch { return; }
      mapa = mapaUV(g);
      const mm = modoMapa; modoMapa = null;   // en el editor, siempre con los colores normales
      try { v.poner([malla(g, 0), contornoPlantilla(g, 0)]); } finally { modoMapa = mm; }
      if (primera) {
        let x0 = Infinity, x1 = -Infinity; for (const xx of g.x) { x0 = Math.min(x0, xx); x1 = Math.max(x1, xx); }
        v.encuadrar([x0, 0, 0, x1, 240, 14]); primera = false;
      }
    },
    vista: n => v.vista(n),
    // acerca la cámara al tramo [u0, u1] del largo (de borde a borde): la caja se ve grande
    acercar(u0, u1) {
      if (!g) return;
      let x0 = Infinity, x1 = -Infinity; const ya = u0 * 240, yb = u1 * 240;
      for (let q = 0; q < g.x.length; q++) if (g.y[q] >= ya && g.y[q] <= yb) { x0 = Math.min(x0, g.x[q]); x1 = Math.max(x1, g.x[q]); }
      if (x1 > x0) v.encuadrar([x0, ya, 0, x1, yb, 12]);
    },
    cerrar() { try { cv.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* ya cerrado */ } },
  };
}
// Recuadro del elemento en (u, v) sin la caja, con un margen: donde se arma la caja la primera vez
function recuadroElemento(def) {
  const d = { ...def }; delete d.caja;
  const f = prepararElemento(d).para(hormas[bib.productos[0].horma]);
  let u0 = 1, u1 = 0, v0 = 1, v1 = 0, max = 0;
  for (let i = 0; i <= 150; i++) for (let j = 0; j <= 60; j++) max = Math.max(max, f(i / 150, j / 60));
  for (let i = 0; i <= 150; i++) for (let j = 0; j <= 60; j++) if (f(i / 150, j / 60) > 0.04 * max) { u0 = Math.min(u0, i / 150); u1 = Math.max(u1, i / 150); v0 = Math.min(v0, j / 60); v1 = Math.max(v1, j / 60); }
  if (u1 <= u0) return { u0: 0.3, u1: 0.7, v0: 0.2, v1: 0.8 };
  const mu = 0.02, mv = 0.06;
  return { u0: Math.max(u0 - mu, 0), u1: Math.min(u1 + mu, 1), v0: Math.max(v0 - mv, 0), v1: Math.min(v1 + mv, 1) };
}
const nombreElemento = id => catalogo.find(e => e.id === id)?.nombre ?? id;
const esDescargaId = id => !!catalogo.find(e => e.id === id)?.descarga;
const fmtMov = v => String(Math.round(v * 10) / 10);
// Ajustes de cada elemento por pie: posición, giro y tamaño (se ven en "Posición, giro y tamaño")
const CAMPOS = [
  { k: 'adelante', etq: 'Hacia los dedos (mm)', paso: 1, min: -80, max: 80, leer: (e, p) => e.mov[p][0], poner: (e, p, v) => { e.mov[p][0] = v; } },
  { k: 'interno', etq: 'Hacia interno (mm)', paso: 1, min: -80, max: 80, leer: (e, p) => e.mov[p][1], poner: (e, p, v) => { e.mov[p][1] = v; } },
  { k: 'giro', etq: 'Giro (°, + frente hacia interno)', paso: 5, min: -90, max: 90, leer: (e, p) => e.giro[p], poner: (e, p, v) => { e.giro[p] = v; } },
  { k: 'largo', etq: 'Largo (%)', paso: 5, min: 40, max: 250, leer: (e, p) => e.tam[p][0], poner: (e, p, v) => { e.tam[p][0] = v; } },
  { k: 'ancho', etq: 'Ancho (%)', paso: 5, min: 40, max: 250, leer: (e, p) => e.tam[p][1], poner: (e, p, v) => { e.tam[p][1] = v; } },
];
const campo = k => CAMPOS.find(c => c.k === k);
const abiertos = new Set();   // tarjetas con los ajustes desplegados
function pintarElementos() {
  try { pintarZonasRevisar(); } catch (err) { if (!(err instanceof ReferenceError)) throw err; /* al cargar */ }
  $('listaElementos').innerHTML = elegidos.map((e, i) => `
    <div class="elemento${i === activo ? ' activo' : ''}${esDescargaId(e.id) ? ' descarga' : ''}" data-tarjeta="${i}">
      <div class="cab"><span>${esc(nombreElemento(e.id))}</span><button class="quitar" data-quitar="${i}" title="Quitar (Supr)" aria-label="Quitar ${esc(nombreElemento(e.id))}">×</button></div>
      ${e.revisar ? `<div class="por-revisar">De la indicación: revise su ubicación (arrástrelo en el 3D) <button data-revisado="${i}">Ubicación revisada</button></div>` : ''}
      <div class="alturas">
        <label for="el-izq-${i}">Izq</label><input type="number" id="el-izq-${i}" data-i="${i}" data-pie="izq" min="0" max="15" step="0.5" value="${+e.izq || 0}">
        <label for="el-der-${i}">Der</label><input type="number" id="el-der-${i}" data-i="${i}" data-pie="der" min="0" max="15" step="0.5" value="${+e.der || 0}">
        <span>${esDescargaId(e.id) ? 'mm hondo' : 'mm'}</span>
      </div>
      <label class="auto juntos"><input type="checkbox" data-juntos="${i}"${e.juntos !== false ? ' checked' : ''}> Mover igual en los dos pies</label>
      <details class="ajustes" data-det="${i}"${abiertos.has(i) ? ' open' : ''}>
        <summary>Posición, giro y tamaño</summary>
        <div class="posicion">
          <span></span><span class="cab-pie">Izq</span><span class="cab-pie">Der</span>
          ${CAMPOS.map(c => `<label>${c.etq}</label>` + ['izq', 'der'].map(p =>
            `<input type="number" step="${c.paso}" min="${c.min}" max="${c.max}" data-i="${i}" data-campo="${c.k}" data-lado="${p}" value="${fmtMov(c.leer(e, p))}" aria-label="${c.etq}, ${p === 'izq' ? 'izquierdo' : 'derecho'}">`).join('')).join('')}
        </div>
        <button class="centrar" data-centrar="${i}">Volver a su lugar y tamaño</button>
      </details>
    </div>`).join('');
  pintarPanelElemento();
}
// mientras se arrastra no se redibuja la lista (perdería el foco): solo se cambian los números
function refrescarPosiciones() {
  if (activo >= 0 && dibElegido) { dibElegido = null; pintarDibujos(); }
  document.querySelectorAll('[data-campo]').forEach(inp => {
    if (inp === document.activeElement) return;
    const e = elegidos[+inp.dataset.i]; if (e) inp.value = fmtMov(campo(inp.dataset.campo).leer(e, inp.dataset.lado));
  });
  document.querySelectorAll('[data-tarjeta]').forEach(t => t.classList.toggle('activo', +t.dataset.tarjeta === activo));
  // el elemento elegido se pinta distinto en el 3D
  if (activo !== activoPintado || activoPie !== piePintado) { activoPintado = activo; piePintado = activoPie; pedir(); }
  pintarPanelElemento();
}
let activoPintado = -1, piePintado = 'izq';
$('listaElementos').addEventListener('toggle', ev => {
  const d = ev.target.closest?.('[data-det]'); if (!d) return;
  if (d.open) abiertos.add(+d.dataset.det); else abiertos.delete(+d.dataset.det);
}, true);
$('agregarElemento').addEventListener('change', () => {
  const id = $('agregarElemento').value; if (!id) return;
  const deZona = DE_ZONA.find(x => x.id === id);
  if (deZona) { $('agregarElemento').value = ''; empezarZona(deZona.zona); return; }
  const e = catalogo.find(x => x.id === id), ini = e.inicial;
  // un elemento guardado desde el diseño ("Añadir a la biblioteca") trae su tamaño, giro y posición
  const alto = ini?.altura ?? e.altura;
  elegidos.push(normalizarElemento(ini ? { id, izq: alto, der: alto, mov: { izq: ini.mov, der: ini.mov }, giro: { izq: ini.giro, der: ini.giro }, tam: { izq: ini.tam, der: ini.tam } }
                                       : { id, izq: alto, der: alto }));
  activo = elegidos.length - 1; activoPie = 'izq';
  $('agregarElemento').value = ''; pintarElementos(); pedir();
});
$('listaElementos').addEventListener('input', ev => {
  const t = ev.target;
  // 0 a 15 mm, como en el panel del elemento (auditoría 2026-11-16: aquí se podían poner 500 mm)
  if (t.dataset.juntos != null) { const e = elegidos[+t.dataset.juntos]; if (e) { e.juntos = t.checked; activo = +t.dataset.juntos; refrescarPosiciones(); pedir(); } return; }
  if (t.dataset.pie) { elegidos[+t.dataset.i][t.dataset.pie] = Math.min(15, Math.max(0, parseFloat(t.value) || 0)); pedir(); return; }
  if (t.dataset.campo) {
    const c = campo(t.dataset.campo), e = elegidos[+t.dataset.i], n = parseFloat(t.value);
    if (!Number.isFinite(n)) return;   // campo a medio escribir: se espera
    const val = Math.max(c.min, Math.min(c.max, n));
    c.poner(e, t.dataset.lado, val);
    if (e.juntos !== false) c.poner(e, t.dataset.lado === 'izq' ? 'der' : 'izq', val);
    activo = +t.dataset.i; refrescarPosiciones(); pedir();
  }
});
$('listaElementos').addEventListener('click', ev => {
  const b = ev.target.closest('[data-quitar]');
  if (b) { elegidos.splice(+b.dataset.quitar, 1); activo = -1; abiertos.clear(); pintarElementos(); pedir(); return; }
  const rv = ev.target.closest('[data-revisado]');
  if (rv) { const e = elegidos[+rv.dataset.revisado]; if (e) { delete e.revisar; pintarElementos(); pedir(); } return; }
  const c = ev.target.closest('[data-centrar]');
  if (c) {
    const i = +c.dataset.centrar, e = elegidos[i];
    elegidos[i] = normalizarElemento({ id: e.id, izq: e.izq, der: e.der });
    activo = i; refrescarPosiciones(); pedir(); return;
  }
  // clic en una tarjeta: ese elemento queda elegido (para Supr o para verlo resaltado)
  const tj = ev.target.closest('[data-tarjeta]');
  if (tj && !ev.target.closest('input, summary, button')) { activo = +tj.dataset.tarjeta; activoPie = 'izq'; refrescarPosiciones(); }
});

// ---- Diseño actual ----
function diseno() {
  return {
    version: 1,
    paciente: $('paciente').value.trim(),
    producto: $('producto').value,
    horma: hormaId(),
    medidaDesde: $('medidaDesde').value,
    cuadro: $('cuadro').value,
    talla: $('talla').value === 'otra' ? null : $('talla').value,
    largo: num('largo'),
    // mm de más en la punta para pulir (0 = sin margen); el largo de arriba no los incluye
    margenPulido: margenPunta(), margenLados: margenLados(), margenTalon: margenTalon(),
    // plantilla 3/4 (2026-12-10): null = completa
    tresCuartos: tresCuartos(),
    // máquina elegida (Inicio → Máquinas, 2026-11-19)
    mesa: $('mesaElegida').value, materialEva: $('materialEva').value, impresora: $('impresoraElegida').value, cinta: $('cintaElegida').value,
    // material de impresión y el material del diseño (el que se ve en Inicio): el último elegido, o el del tipo de
    // producto si nunca se eligió (2026-11-22)
    materialResina: $('materialResina').value, material: materialDiseno || (esEVA() ? $('materialEva').value : $('materialResina').value),
    ancho: $('anchoAuto').checked ? null : num('ancho'),
    tipoDiseno: $('tipoDiseno').value,
    escalaTalon,
    copa: num('copa'), antepie: num('antepie'),
    tipoArco: $('tipoArco').value,
    arco: $('tipoArco').value === 'horma' ? null : num('arco'),
    arcoPos: $('arcoPosAuto').checked || !(num('arcoPos') > 0) ? null : num('arcoPos') / 100,
    // largo de la loma del arco (2026-12-04): null = 100 %, como la horma
    largoArco: num('largoArco') > 0 && num('largoArco') !== 100 ? num('largoArco') / 100 : null,
    canto: num('canto'),
    // correcciones como LutraCAD (2026-11-17): [izquierdo, derecho] en mm
    correcciones: { arcoMedial: [num('corrArcoIzq') || 0, num('corrArcoDer') || 0], moverApice: [num('corrApiceIzq') || 0, num('corrApiceDer') || 0],
                    alza: [num('alzaIzq') || 0, num('alzaDer') || 0], alzaTipo: $('alzaTipo').value === 'completa' ? 'completa' : 'talon' },
    elementos: JSON.parse(JSON.stringify(elegidos)),
    zonas: JSON.parse(JSON.stringify(zonas)),
    dibujosBase: JSON.parse(JSON.stringify(dibujosBase)),
    // archivos del escaneo con que se hizo (solo el nombre: el escaneo se abre de la carpeta del paciente)
    escaneo: escaneos.izq || escaneos.der ? { izq: escaneos.izq?.nombre ?? null, der: escaneos.der?.nombre ?? null } : null,
    // lo corregido a mano en cada escaneo (2026-12-22)
    escaneoAjuste: (e => (e.izq || e.der ? e : null))({ izq: correccionDe('izq'), der: correccionDe('der') }),
    orden: ordenActual, indicadaPor,
    // forma de la muestra (si se usa): contorno como pie izquierdo, en mm, talón en y = 0
    contorno: contornoActual,
    // archivo de la muestra elegida (2026-12-02): con varias muestras en la carpeta, cada diseño recuerda la suya
    muestra: muestra?.nombre ?? muestraPedida ?? null,
    // borde (fiel / prolijo / muy prolijo) y pie de la muestra (16/12, Ernesto: al reabrir volvía a "Prolijo")
    muestraBorde: $('muestraBorde').value, muestraLado: muestra ? $('muestraLado').value : ladoPedido,
    // altura del borde editada en la vista de costado: { izq, der } con { interno, externo } (mm a lo largo), o null
    alturaBorde: alturaBordeActual,
    // contacto total en el arco con el escaneo (%), o null; necesita el escaneo abierto
    contacto: $('contactoActivo').checked ? Math.min(Math.max(num('contactoPct') || 0, 0), 100) : null,
    contactoForma: $('contactoForma').value,
    // valores del pie derecho que se separaron con el candado (los de arriba son los del izquierdo)
    separados: POR_PIE.filter(id => separado.has(id)),
    der: valoresDer(),
  };
}
function valoresDer() {
  const der = {};
  for (const id of POR_PIE) {
    if (!separado.has(id)) continue;
    if (id === 'arco') { if ($('tipoArco').value === 'mano') der.arco = num('arcoDer'); }
    else if (id === 'arcoPos') { if (!$('arcoPosAuto').checked && num('arcoPosDer') > 0) der.arcoPos = num('arcoPosDer') / 100; }
    else der[id] = num(id + 'Der');
  }
  return Object.keys(der).length ? der : null;
}

let pies = 'ambos', actual = null;
let noSeGenero = '';   // por qué no se pudo generar lo que está en pantalla ('' = se generó); con esto no se exporta
const ARCO_POS = 0.35;   // cima del arco por defecto, fracción del largo desde el talón (como LutraCAD)

// Forma de la plantilla: la horma del producto o, si se eligió, el contorno de la muestra con el relieve de esa
// horma. Se guarda una por contorno para no rehacerla (ni los elementos) en cada cambio.
const hormasMuestra = new Map();
function hormaDe(idHorma, cont) {
  if (!cont) return hormas[idHorma];
  const clave = idHorma + '|' + JSON.stringify(cont.puntos);
  if (!hormasMuestra.has(clave)) {
    if (hormasMuestra.size > 8) hormasMuestra.clear();
    hormasMuestra.set(clave, hormaConContorno(hormas[idHorma], cont.puntos));
  }
  return hormasMuestra.get(clave);
}

// Datos de cada pie para generar (sin el contacto total). Lo usan generarPies y la propuesta del arco desde el escaneo.
function prepararPies(d) {
  const p = producto(), idH = hormas[d.horma] ? d.horma : p.horma, h = hormaDe(idH, d.contorno);
  const base = { largo: d.largo, antepie: d.antepie, copa: d.copa, canto: d.canto,
                 acabado: p.acabado ? acabados[p.acabado] : undefined };
  if (d.ancho) base.ancho = d.ancho;
  if (d.arco) base.arco = d.arco;
  if (d.escalaTalon) base.escalaTalon = d.escalaTalon;
  if (d.largoArco) base.largoArco = d.largoArco;
  if (d.margenPulido > 0) base.margenPunta = d.margenPulido;
  if (d.margenLados > 0) base.margenLados = d.margenLados;
  if (d.margenTalon > 0) base.margenTalon = d.margenTalon;
  if (d.tresCuartos) base.tresCuartos = d.tresCuartos;
  // ubicación del arco: la pedida o, por defecto, la de la horma (guía de tallas: al 35 % del largo como LutraCAD,
  // Ernesto 2026-11-12)
  base.arcoPos = d.arcoPos || (hormaInfo[idH]?.valores?.arcoPos ?? ARCO_POS);
  // ref = posición en la lista de elementos, para saber cuál se agarra en el 3D
  // con caja propia en este diseño (2026-11-19) la forma sale de la caja; el elemento con la caja abierta pide sus (u, v)
  const de = pie => d.elementos.map((e, ref) => ({ forma: formaConCaja(e, pie), altura: e[pie], mover: e.mov?.[pie], ref,
      conUV: !!cajaEl && cajaEl.i === ref && cajaEl.pie === pie,
      giro: e.giro?.[pie] ?? 0, escala: e.tam ? [e.tam[pie][0] / 100, e.tam[pie][1] / 100] : [1, 1] }))
    .filter(e => e.forma && e.altura > 0);
  // contacto total: primero la plantilla sin contacto para alinear el escaneo (el contorno no cambia), después la
  // definitiva con la cara de arriba llevada a la planta del pie en el arco
  // línea de corte propia del pie derecho (editada por separado): su horma sale de su contorno y su largo y ancho
  // guardan la proporción con el izquierdo (el izquierdo es el que marca "Largo" y "Ancho")
  const hDer = d.contorno?.puntosDer ? hormaDe(idH, { puntos: d.contorno.puntosDer }) : h;
  const datos = lado => {
    let b = lado === 'der' && d.der ? { ...base, ...d.der } : base;
    if (lado === 'der' && hDer !== h) {
      b = { ...b, largo: base.largo * hDer.largo / h.largo };
      if (base.ancho) b.ancho = base.ancho * hDer.ancho / h.ancho;
    }
    const hp = lado === 'der' ? hDer : h;
    // 2026-11-19: ya no se fuerza el arco a 6 mm sobre la copa. Con copa y arco por capas el arco no se aplana, y
    // Ernesto pidió poder bajarlo de ahí (aviso en la pantalla si no llega a lo pedido).
    // correcciones de este pie (se suman a la horma, sin reescalarla)
    { const k = lado === 'izq' ? 0 : 1, c = d.correcciones; if (c) b = { ...b, arcoMedial: c.arcoMedial?.[k] || 0, moverApice: c.moverApice?.[k] || 0, alza: c.alza?.[k] || 0, alzaTipo: c.alzaTipo }; }
    // zonas dibujadas de este pie; i = su lugar en la lista (para pintarla y elegirla)
    const zs = (d.zonas ?? []).map((z, i) => ({ ...z, i, puntos: contornoZona(z), ...(z.curva || z.ovalo ? { suave: true } : {}) })).filter(z => z.pie === lado);
    const p = { ...b, lado, elementos: de(lado), alturaBorde: d.alturaBorde?.[lado] ?? undefined, zonas: zs };    return { hp, b, p, es: escaneos[lado] };
  };
  return { h, datos };
}
// Par del último diseño guardado para la portada de Inicio (2026-12-14): se genera aparte, sin tocar el diseño abierto.
// Sin escaneo (no se vuelve a leer la carpeta del paciente); si la receta no se puede armar, la guía de tallas sola.
function piesDeReceta(r) {
  const base = { horma: 'guia_tallas', largo: 270, copa: 14, antepie: 2, canto: 1.2, arco: 20, elementos: [] };
  const armar = d => { const { datos } = prepararPies(d); return Object.fromEntries(['izq', 'der'].map(l => { const { hp, p } = datos(l); return [l, generar(hp, p)]; })); };
  if (r) {
    try {
      const c = limpiarReceta(r), d = { ...base };
      for (const [k, v] of Object.entries(c)) if (v != null) d[k] = v;
      if (c.arco == null && c.tipoArco === 'horma') d.arco = null;
      d.elementos = c.elementos.filter(e => formas[e.id]).map(normalizarElemento);
      return armar(d);
    } catch (e) { console.warn('Portada: no se pudo armar el último diseño', e); }
  }
  return armar(base);
}
function generarPies(d) {
  const { h, datos } = prepararPies(d);
  const pie = lado => {
    const { hp, b, p, es } = datos(lado);
    if (!(d.contacto > 0 && es)) return generar(hp, p);
    const al = alinearEscaneo(es, generar(hp, { ...b, lado, lados: 120, anillos: 20 }), b.antepie);
    // arco "natural" (por defecto): se alisa a lo largo y se rellenan los pozos, como el borde prolijo de la muestra;
    // "fiel": copia el escaneo tal cual (solo sin el ruido fino)
    // solo el arco (pedido de Ernesto): del 24 % al 66 % del largo del pie y del lado interno; la copa, el lado externo y el
    // antepié quedan como la horma
    // soloSubir (Ernesto, 2026-11-12): el arco nunca queda más bajo que la horma; con pie cavo sube hasta el pie
    // (fracciones del largo del pie; termina al 66 %, antes de las cabezas de los metatarsianos)
    const forma = d.contactoForma === 'fiel' ? { sx: 5, sy: 5, desde: 0.24, transicion: 0.08, hasta: 0.66, extender: true, soloSubir: true }
      : { sx: 5, sy: 15, desde: 0.24, transicion: 0.1, hasta: 0.66, alisar: 25, alisarAncho: 6, extender: true, soloSubir: true };
    // la zona del arco se mide sobre el largo del pie, no de la plantilla: con una talla más larga que el pie la zona
    // llegaba al juanete y dejaba un escalón en el borde interno del antepié
    const g = generar(hp, { ...p, contacto: { altura: al.altura, pct: d.contacto / 100, interno: lado === 'izq' ? 1 : -1,
      largoPie: es.m.largo, ...forma } });
    g.al = al; return g;
  };
  const conDib = lado => { const g = pie(lado), s = svgDelPie(d, lado); if (s.length) g.svg = s; return g; };
  return { h, izq: conDib('izq'), der: conDib('der') };
}

// Escala de colores del mapa de alturas: azul (0 mm) → celeste → verde → amarillo → rojo (ALTO_MAPA mm o más).
const ALTO_MAPA = 20;
const PASOS_MAPA = [[0.16, 0.27, 0.62], [0.18, 0.62, 0.86], [0.3, 0.72, 0.42], [0.96, 0.84, 0.25], [0.86, 0.27, 0.2]];
function colorMapa(zv) {
  const t = Math.min(Math.max(zv / ALTO_MAPA, 0), 1) * (PASOS_MAPA.length - 1), i = Math.min(Math.floor(t), PASOS_MAPA.length - 2), f = t - i;
  return PASOS_MAPA[i].map((c, k) => c + f * (PASOS_MAPA[i + 1][k] - c));
}
// Mapa de ajuste al pie: diferencia entre la planta del pie (escaneo) y la cara de arriba de la plantilla.
// Azul = hueco (el pie queda por encima, la plantilla no lo toca), blanco = toca, rojo = la plantilla queda más
// alta que la planta del pie (en la copa es normal: envuelve el talón; en el arco o el antepié, presiona).
const PASOS_AJUSTE = [[0.86, 0.27, 0.2], [0.98, 0.97, 0.95], [0.2, 0.45, 0.85]];   // -3, 0, +6 mm
const AJUSTE_MIN = -3, AJUSTE_MAX = 6;
function colorAjuste(dz) {
  if (dz <= 0) { const f = Math.min(-dz / -AJUSTE_MIN, 1); return PASOS_AJUSTE[1].map((c, k) => c + f * (PASOS_AJUSTE[0][k] - c)); }
  const f = Math.min(dz / AJUSTE_MAX, 1); return PASOS_AJUSTE[1].map((c, k) => c + f * (PASOS_AJUSTE[2][k] - c));
}
let modoMapa = null;   // null, 'alturas' o 'ajuste'
const modoMapaVista = () => modoMapa;

// Lámina para ver el diseño (Base y Diseño, como LutraCAD, 2026-11-17): la misma cara de arriba y la de abajo
// paralela, casi sin espesor. 2026-11-19, con la captura de LutraCAD de Ernesto: una superficie (blanca arriba,
// gris oscura abajo, sin canto verde) y la huella del contorno dibujada en el piso. Solo para ver: lo que se
// exporta es el sólido.
// 16/12 (Ernesto): más clara (antes 0,2): mirando desde abajo era casi negra y no se veían los detalles
const COLOR_LAMINA = [0.5, 0.52, 0.57];
const ESPESOR_LAMINA = 0.15;
// Huella del contorno en el piso (z = 0), como la línea oscura que LutraCAD dibuja debajo de la plantilla.
// 2026-12-10 (Ernesto, con capturas de LutraCAD): que se vea también de costado, para ver dónde empieza la plantilla
// desde abajo (en resina la base curva sube en el canto y la línea queda en el piso, debajo). Por eso, además de la
// cinta acostada (se ve desde arriba), lleva una cinta parada de ALTO mm por el borde de afuera.
let verPiso = true;
try { verPiso = localStorage.getItem('verPiso') !== 'no'; } catch {}
function huellaEnPiso(g, ox) {
  const { ns, nr, x, y } = g, ANCHO = 1.4, ALTO = 0.5, Z = 0.05, AFUERA = 0.05;
  const pos = new Float32Array(ns * 12), nor = new Float32Array(ns * 12), idx = new Uint32Array(ns * 12), col = new Float32Array(ns * 12);
  // centro de la huella, para saber hacia dónde es afuera
  let cx = 0, cy = 0; for (let i = 0; i < ns; i++) { cx += x[i * nr]; cy += y[i * nr]; } cx /= ns; cy /= ns;
  for (let i = 0; i < ns; i++) {
    const q0 = i * nr; let q1 = q0 + 1;
    while (q1 < q0 + nr - 1 && Math.hypot(x[q1] - x[q0], y[q1] - y[q0]) < ANCHO) q1++;
    const d = Math.hypot(x[q1] - x[q0], y[q1] - y[q0]) || 1, f = Math.min(ANCHO / d, 1);
    // normal hacia afuera del contorno (para la cinta parada y su luz)
    const a = ((i - 1 + ns) % ns) * nr, b = ((i + 1) % ns) * nr;
    let nx = y[b] - y[a], ny = -(x[b] - x[a]); const ln = Math.hypot(nx, ny) || 1; nx /= ln; ny /= ln;
    if (nx * (x[q0] - cx) + ny * (y[q0] - cy) < 0) { nx = -nx; ny = -ny; }
    const ex = x[q0] + nx * AFUERA + ox, ey = y[q0] + ny * AFUERA;
    // 4 puntos por punto del contorno: 0-1 cinta acostada (afuera, adentro); 2-3 cinta parada (abajo, arriba)
    pos.set([x[q0] + ox, y[q0], Z, x[q0] + (x[q1] - x[q0]) * f + ox, y[q0] + (y[q1] - y[q0]) * f, Z, ex, ey, 0, ex, ey, ALTO], 12 * i);
    nor.set([0, 0, 1, 0, 0, 1, nx, ny, 0, nx, ny, 0], 12 * i);
    for (let k = 0; k < 4; k++) col.set([0.06, 0.07, 0.1], 12 * i + 3 * k);
    const j = (i + 1) % ns, A = 4 * i, B = 4 * j;
    idx.set([A, B, B + 1, A, B + 1, A + 1, A + 2, B + 2, B + 3, A + 2, B + 3, A + 3], 12 * i);
  }
  return { pos, nor, idx, col };
}
function pintarVerPiso() {
  const b = $('verPisoBarra'); b.classList.toggle('activo', verPiso); b.setAttribute('aria-pressed', String(verPiso));
}
$('verPisoBarra').addEventListener('click', () => {
  verPiso = !verPiso; try { localStorage.setItem('verPiso', verPiso ? 'si' : 'no'); } catch {}
  pintarVerPiso(); pedir();
});
pintarVerPiso();
function lamina(g) {
  const zb = new Float32Array(g.z.length);
  for (let q = 0; q < zb.length; q++) zb[q] = g.z[q] - ESPESOR_LAMINA;
  return { ...g, zb, lamina: true };
}
// Malla para el visor: cara de arriba, cara de abajo y pared, con normales suaves en cada cara y canto marcado.
// `al` = escaneo alineado con este pie (para el mapa de ajuste).
// ficha = { el(ref), zona(i) } → [r, g, b]: colores de la ficha del médico, sin mapa ni lo elegido (28/12/2026)
function malla(g, ox, al, ficha = null) { const m = mallaLisa(g, ox, al, ficha); return g.huecos?.length ? perforar(m, g, ox) : m; }
// 3/4 con huecos de lado a lado (30/12, motor/texturas.js): se cortan aquí, con todos sus colores, y se les pone pared.
// base = la cara de abajo que sale aparte cuando hay un dibujo o texto (mallaBase)
function perforar(m, g, ox, base = null) {
  const H = huecosDe(g); if (!H.length) return m;
  const campo = campoHuecos(H), n = base ? base.x.length : g.ns * g.nr, nv = m.pos.length / 3, dos = !base && !g.svg?.length, T = [], otros = [];
  for (let k = 0; k < m.idx.length; k += 3) { const [a, b, c] = [m.idx[k], m.idx[k + 1], m.idx[k + 2]]; if (a < n && b < n && c < n) T.push(a, b, c); else if (!(a < 2 * n && b < 2 * n && c < 2 * n)) otros.push(a, b, c); }
  const c = cortar(base ? base.x : g.x, base ? base.y : g.y, T, campo, { paso: 0.3, borde: BORDE_HUECO }), E = c.total - n, muros = base ? 0 : c.pared.length / 2;
  const total = nv + E * (dos ? 2 : 1) + 4 * muros, R = {}, zt = c.extender(base ? base.zt : g.z), zb = c.extender(base ? base.zb : g.zb);
  redondear(c, zt, zb);
  const arriba = q => (q < n ? q : nv + q - n), abajo = q => (q < n ? n + q : nv + E + q - n);
  for (const [k, A] of Object.entries(m)) {
    if (k === 'idx') continue; const t = A.length / nv, B = R[k] = new Float32Array(total * t); B.set(A);
    B.set(c.extender(A, t).subarray(n * t), nv * t); if (dos) B.set(c.extender(A.subarray(n * t, 2 * n * t), t).subarray(n * t), (nv + E) * t);
  }
  const idx = [], { pos, nor } = R;
  for (let q = 0; q < c.total; q++) { if (c.s[q] <= -BORDE_HUECO) continue; if (!base) pos[3 * arriba(q) + 2] = zt[q]; else pos[3 * arriba(q) + 2] = zb[q]; if (dos) pos[3 * abajo(q) + 2] = zb[q]; }
  // el borde redondeado del hueco se ve redondo: ahí la normal sale de los triángulos ya cortados
  const suma = new Float32Array(3 * total), cara = (a, b, d) => {
    idx.push(a, b, d); const [A, B, D] = [3 * a, 3 * b, 3 * d], ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2], vx = pos[D] - pos[A], vy = pos[D + 1] - pos[A + 1], vz = pos[D + 2] - pos[A + 2];
    const X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx; for (const o of [A, B, D]) { suma[o] += X; suma[o + 1] += Y; suma[o + 2] += Z; }
  };
  for (let k = 0; k < c.cara.length; k += 3) { const [a, b, d] = [c.cara[k], c.cara[k + 1], c.cara[k + 2]]; cara(arriba(a), arriba(b), arriba(d)); if (dos) cara(abajo(a), abajo(b), abajo(d)); }
  for (let q = 0; q < c.total; q++) { if (c.s[q] <= -BORDE_HUECO) continue; for (const v of dos ? [arriba(q), abajo(q)] : [arriba(q)]) { const o = 3 * v, l = Math.hypot(suma[o], suma[o + 1], suma[o + 2]); if (l > 0) for (let i = 0; i < 3; i++) nor[o + i] = suma[o + i] / l; } }
  for (let i = 0; i < muros; i++) {
    const a = c.pared[2 * i], b = c.pared[2 * i + 1], v = nv + E * (dos ? 2 : 1) + 4 * i, X = c.x[b] - c.x[a], Y = c.y[b] - c.y[a], l = Math.hypot(X, Y) || 1;
    [[a, zt], [b, zt], [b, zb], [a, zb]].forEach(([q, z], k) => { pos.set([c.x[q] + ox, c.y[q], z[q]], 3 * (v + k)); nor.set([Y / l, -X / l, 0], 3 * (v + k)); for (const [A, t] of [[R.col, 3], [R.col2, 3], [R.marca, 1]]) if (A) for (let j = 0; j < t; j++) A[(v + k) * t + j] = A[arriba(q) * t + j]; });
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  for (const q of otros) idx.push(q);
  R.idx = Uint32Array.from(idx); return R;
}
function mallaLisa(g, ox, al, ficha = null) {
  const modoMapa = ficha ? null : modoMapaVista();
  const { ns, nr, x, y, z, zb } = g, n = ns * nr, base = 2 * n, nv = 2 * n + 2 * ns;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
  for (let q = 0; q < n; q++) {
    pos[3 * q] = x[q] + ox; pos[3 * q + 1] = y[q]; pos[3 * q + 2] = z[q];
    pos[3 * (n + q)] = x[q] + ox; pos[3 * (n + q) + 1] = y[q]; pos[3 * (n + q) + 2] = zb[q];
  }
  for (let i = 0; i < ns; i++) {
    const q = i * nr;
    pos.set([x[q] + ox, y[q], z[q]], 3 * (base + i));
    pos.set([x[q] + ox, y[q], zb[q]], 3 * (base + ns + i));
  }
  const idx = new Uint32Array(ns * (nr - 1) * 12 + ns * 6);
  let t = 0;
  const tri = (a, b, c) => { idx[t++] = a; idx[t++] = b; idx[t++] = c; };
  for (let i = 0; i < ns; i++) {
    const j = (i + 1) % ns;
    for (let k = 0; k < nr - 1; k++) {
      const a = i * nr + k, b = j * nr + k, c = j * nr + k + 1, d = i * nr + k + 1;
      tri(a, b, c); tri(a, c, d);
      if (!g.svg?.length) { tri(n + a, n + b, n + c); tri(n + a, n + c, n + d); }   // con dibujo en la base: mallaBase
    }
    tri(base + i, base + ns + i, base + ns + j); tri(base + i, base + ns + j, base + j);
  }
  for (let k = 0; k < idx.length; k += 3) {
    const a = 3 * idx[k], b = 3 * idx[k + 1], c = 3 * idx[k + 2];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) { nor[v] += nx; nor[v + 1] += ny; nor[v + 2] += nz; }
  }
  for (let v = 0; v < nor.length; v += 3) {
    const l = Math.hypot(nor[v], nor[v + 1], nor[v + 2]);
    if (l > 0) { nor[v] /= l; nor[v + 1] /= l; nor[v + 2] /= l; } else nor[v + 2] = 1;
  }
  // color: plantilla en blanco; cada elemento de un color liso con borde nítido, como LutraCAD (Ernesto,
  // 2026-11-13): turquesa, y el elegido en verde. El borde del elemento es donde sube ELEM_BORDE mm; el corte lo hace
  // el visor en cada píxel (col2 + marca), no los puntos de la malla.
  const col = new Float32Array(nv * 3), col2 = new Float32Array(nv * 3), marca = new Float32Array(nv);
  for (let q = 0; q < nv; q++) {
    if (modoMapa === 'alturas' && q < n) { col.set(colorMapa(z[q]), 3 * q); continue; }
    if (modoMapa === 'ajuste' && q < n && al) {
      const zp = al.altura(g.x[q], g.y[q]);
      // fuera del escaneo: el color de la plantilla
      col.set(zp == null ? COLOR_PLANTILLA : colorAjuste(zp - z[q]), 3 * q); continue;
    }
    col.set(COLOR_PLANTILLA, 3 * q);
  }
  if (g.lamina) for (let q = n; q < nv; q++) col.set(COLOR_LAMINA, 3 * q);
  // en Imprimir y Exportar la plantilla es un solo cuerpo, como LutraCAD (Ernesto, 2026-11-19): elementos y descargas ya
  // son parte del sólido y se ven del mismo color que la plantilla
  let unCuerpo = false; if (!ficha) try { unCuerpo = fijoModulo(); } catch { /* al cargar, antes de que existan los módulos */ }
  // el botón "Elementos" de abajo del 3D (diseno.js, Ernesto 2026-12-16) los oculta: la plantilla queda de un color
  if (!modoMapa && g.p.elementos?.length && !unCuerpo && (ficha || window.plantillasVerElementos !== false)) {
    // en cada punto, el elemento que más sube
    const quien = new Int16Array(n).fill(-1);
    for (let q = 0; q < n; q++) {
      let mejor = 0;
      // cuñas que llenan (2026-11-24, Ernesto: "¿por qué se ve así?"): su relleno se apaga muy de a poco y una franja
      // de décimas de mm salía pintada como un cuerno; se pintan desde el 15 % de su altura (la forma que se ve)
      let umbral = ELEM_BORDE;
      g.p.elementos.forEach((el, k) => {
        // cuña interna que se mete en el arco (2026-11-25, Ernesto: "arriba se debe ver como antes"): se pinta su forma
        // completa, no lo que queda sumado después de meterse en el arco
        const u = el.forma?.llenar ? Math.max(ELEM_BORDE, 0.15 * (el.altura || 0)) : ELEM_BORDE, a = (g.dibujos?.[k] ?? g.aportes[k])[q];
        // en la ficha las descargas van encima: una cuña más alta las tapaba (28/12)
        const encima = ficha && el.forma?.descarga && a > u, debajo = ficha && quien[q] >= 0 && g.p.elementos[quien[q]].forma?.descarga && mejor > umbral;
        if (!debajo && (encima || a / u > mejor / umbral)) { mejor = a; umbral = u; quien[q] = k; }
      });
      marca[q] = mejor / (2 * umbral);
    }
    // descargas en naranja (hunden), elementos en turquesa (suben); el elegido en verde y su par en rojo
    // color propio del elemento (16/12, Ernesto: solo estético): se ve cuando no está elegido
    const colorDe = k => ficha ? ficha.el(g.p.elementos[k].ref) : (g.p.elementos[k].ref !== activo ? (colorPropio(elegidos[g.p.elementos[k].ref])
        ?? (g.p.elementos[k].forma?.descarga ? COLOR_DESCARGA : COLOR_ELEMENTO))
      : g.p.lado === activoPie ? COLOR_ELEGIDO : COLOR_PAR);
    for (let q = 0; q < n; q++) if (quien[q] >= 0) col2.set(colorDe(quien[q]), 3 * q);
    // los puntos de alrededor del elemento llevan su color: si no, el borde se mezclaría con negro
    for (let i = 0; i < ns; i++) for (let k = 0; k < nr; k++) {
      const q = i * nr + k; if (quien[q] >= 0) continue;
      for (let di = -1; di <= 1 && quien[q] < 0; di++) for (let dk = -1; dk <= 1; dk++) {
        const kk = k + dk; if (kk < 0 || kk >= nr) continue;
        const r = ((i + di + ns) % ns) * nr + kk;
        if (quien[r] >= 0) { col2.set(colorDe(quien[r]), 3 * q); break; }
      }
    }
  }
  // zonas dibujadas (2026-11-22): relleno en rojo, descarga hueca en naranja, la elegida en verde. El borde nítido va
  // justo en el contorno dibujado (marca pasa 0,5 donde distZonas = 0). Donde un elemento ya se ve, manda el elemento.
  if (!modoMapa && !unCuerpo && g.distZonas?.length) {
    g.distZonas.forEach((dz, k) => {
      const zn = g.p.zonas?.[k]; if (!zn) return;
      const color = ficha ? ficha.zona(zn.i) : zn.i === zonaElegida && enLamina() ? COLOR_ELEGIDO : zn.tipo === 'relleno' ? COLOR_RELLENO : COLOR_DESCARGA;
      const pone = (v, q) => { col2.set(color, 3 * v); marca[v] = Math.min(Math.max(0.5 + dz[q] * 0.5, 0), 1); };
      for (let q = 0; q < n; q++) if (dz[q] > -3 && (dz[q] > 0 || marca[q] < 0.5)) pone(q, q);
      for (let i = 0; i < ns; i++) if (dz[i * nr] > -3) { pone(base + i, i * nr); pone(base + ns + i, i * nr); }
    });
  }
  return { pos, nor, idx, col, col2, marca };
}
const COLOR_RELLENO = [0.86, 0.2, 0.2];   // zona de relleno (prótesis de dedos), rojo como el de las fotos de Ernesto
// tema "Blanco grafito" (2026-11-23): lo que era naranja pasa a azul (Ernesto)
const COLOR_DESCARGA = [0.0, 0.48, 1.0];   // descargas y descargas huecas: azul #007AFF
// color elegido a mano para un elemento (16/12): "#rrggbb" en e.color → [r, g, b] de 0 a 1; lo demás no vale
const colorPropio = e => /^#[0-9a-f]{6}$/i.test(e?.color ?? '') ? [1, 3, 5].map(i => parseInt(e.color.slice(i, i + 2), 16) / 255) : null;
const aHex = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const COLOR_PULIDO = [0.0, 0.48, 1.0];     // línea punteada del borde final (ya pulido), azul

// Línea de pulido (Ernesto, 2026-11-22, propuesta C): con margen para pulir, una línea punteada naranja sobre la cara
// de arriba marca dónde queda el borde de la plantilla una vez pulida (el contorno sin margen). La plantilla queda
// de un solo color. En cada rayo de la malla se busca dónde g.margen pasa por 0 (sale del motor: mm afuera del
// contorno sin margen); donde no hay margen, la línea va por el borde.
function lineaPulido(g, ox) {
  const { ns, nr, x, y, z, margen } = g;
  if (!margen) return null;
  const P = [];
  for (let i = 0; i < ns; i++) {
    const q0 = i * nr; let p = [x[q0], y[q0], z[q0]];
    if (margen[q0] > 0.05) for (let k = 0; k < nr - 1; k++) {
      const a = q0 + k, b = a + 1;
      if (margen[a] > 0 && margen[b] <= 0) {
        const t = margen[a] / (margen[a] - margen[b]);
        p = [x[a] + t * (x[b] - x[a]), y[a] + t * (y[b] - y[a]), z[a] + t * (z[b] - z[a])]; break;
      }
    }
    P.push(p);
  }
  // remuestreo cada 0,5 mm y trazos de 6 mm con 4 mm de espacio; cinta de 0,6 mm apenas sobre la superficie
  // (2026-12-07, Ernesto: más delgada; antes 1,2 mm)
  const RAYA = 6, HUECO = 4, PASO = 0.5, MEDIO = 0.3, SOBRE = 0.15, pos = [], idx = [];
  let s = 0;
  for (let i = 0; i < ns; i++) {
    const a = P[i], b = P[(i + 1) % ns], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue;
    const nx = -(b[1] - a[1]) / L * MEDIO, ny = (b[0] - a[0]) / L * MEDIO, n = Math.max(1, Math.ceil(L / PASO));
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n, sm = s + ((t0 + t1) / 2) * L;
      if (sm % (RAYA + HUECO) < RAYA) {
        const e = t => [a[0] + t * (b[0] - a[0]) + ox, a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2]) + SOBRE];
        const [p0, p1] = [e(t0), e(t1)], v = pos.length / 3;
        pos.push(p0[0] - nx, p0[1] - ny, p0[2], p0[0] + nx, p0[1] + ny, p0[2], p1[0] + nx, p1[1] + ny, p1[2], p1[0] - nx, p1[1] - ny, p1[2]);
        idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      }
    }
    s += L;
  }
  if (!idx.length) return null;
  const nv = pos.length / 3, nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++) { nor[3 * v + 2] = 1; col.set(COLOR_PULIDO, 3 * v); }
  return { pos: new Float32Array(pos), nor, idx: new Uint32Array(idx), col };
}
// elementos que suben en índigo (#5E5CE6), para no confundirlos con las descargas azules; elegido verde, su par rojo
const COLOR_PLANTILLA = [0.95, 0.95, 0.94], COLOR_ELEMENTO = [0.37, 0.36, 0.9], COLOR_ELEGIDO = [0.2, 0.7, 0.32], COLOR_PAR = [0.9, 0.2, 0.17];
const ELEM_BORDE = 0.12;   // mm: desde ahí se pinta el elemento

// Contorno de la plantilla: una cinta fina verde oscuro por el borde de la cara de arriba (como LutraCAD), apenas
// levantada para que se vea sobre la superficie.
function contornoPlantilla(g, ox) {
  const { ns, nr, x, y, z } = g, ANCHO = 0.9, ALTO = 0.12;
  const pos = new Float32Array(ns * 6), nor = new Float32Array(ns * 6), idx = new Uint32Array(ns * 6), col = new Float32Array(ns * 6);
  for (let i = 0; i < ns; i++) {
    // hacia adentro por los anillos hasta ANCHO mm; la cinta va por encima del punto más alto de ese tramo (el canto
    // es redondeado y una cinta recta quedaría debajo de la superficie)
    const q0 = i * nr; let k = 1, zMax = z[q0], px = x[q0], py = y[q0];
    for (; k < nr - 1; k++) {
      const q = q0 + k; zMax = Math.max(zMax, z[q]);
      if (Math.hypot(x[q] - x[q0], y[q] - y[q0]) >= ANCHO) break;
    }
    const qa = q0 + k - 1, qb = q0 + k, da = Math.hypot(x[qa] - x[q0], y[qa] - y[q0]), db = Math.hypot(x[qb] - x[q0], y[qb] - y[q0]);
    const f = db > da ? Math.min(Math.max((ANCHO - da) / (db - da), 0), 1) : 1;
    px = x[qa] + (x[qb] - x[qa]) * f; py = y[qa] + (y[qb] - y[qa]) * f;
    zMax = Math.max(zMax, z[qa] + (z[qb] - z[qa]) * f) + ALTO;
    pos.set([x[q0] + ox, y[q0], zMax, px + ox, py, zMax], 6 * i);
    nor.set([0, 0, 1, 0, 0, 1], 6 * i); col.set([0.24, 0.24, 0.26, 0.24, 0.24, 0.26], 6 * i);   // grafito (tema 2026-11-23)
    const j = (i + 1) % ns;
    idx.set([2 * i, 2 * j, 2 * j + 1, 2 * i, 2 * j + 1, 2 * i + 1], 6 * i);
  }
  return { pos, nor, idx, col };
}

const f1 = v => v.toFixed(1).replace('.', ','), f2 = v => v.toFixed(2).replace('.', ',');
let primeraVez = true;

// en Exportar el diseño queda fijo: Medidas y alturas se ve pero no se edita
function bloquearMedidas() {
  pintarBotonesTipo();   // los botones siguen al tipo elegido (también al abrir una receta, deshacer o cambiar de horma)
  let fijo = false; try { fijo = fijoModulo(); } catch { /* al cargar, antes de que exista "modulo" */ }
  for (const id of ['largo', 'anchoAntepie', 'anchoTalon', 'copa', 'copaDer', 'antepie', 'antepieDer', 'tipoArco', 'anchoAuto', 'anchoTalonAuto',
                    'arcoPosAuto', 'largoArco', 'canto', 'cantoDer'])
    $(id).disabled = fijo;
  document.querySelectorAll('#botonesArco button, #botonesTipo button').forEach(b => { b.disabled = fijo; });
  document.querySelectorAll('.medidas-alturas .candado').forEach(b => { b.disabled = fijo; });
  if (fijo) $('arco').disabled = $('arcoDer').disabled = $('arcoPos').disabled = $('arcoPosDer').disabled = true;
  else { pintarTipoArco(); $('arcoPos').disabled = $('arcoPosDer').disabled = $('arcoPosAuto').checked; }
}
// Auditoría 2026-11-16: antes solo se pedía que los valores fueran mayores que cero; un largo de 9999 mm o un arco de
// 500 mm (antepié en −13 mm) se generaban igual. Ahora cada casillero tiene que estar entre su mínimo y su máximo.
function valoresFuera() {
  const ids = ['largo', 'copa', 'antepie', 'canto', 'largoArco'];
  // anchos (QA-02, 2026-11-18): solo los escritos a mano; en automático el número lo pone la plantilla
  if (!$('anchoAuto').checked) ids.push('anchoAntepie');
  if (!$('anchoTalonAuto').checked) ids.push('anchoTalon');
  if ($('tipoArco').value !== 'horma') ids.push('arco');
  if (!$('arcoPosAuto').checked) ids.push('arcoPos');
  const fuera = [];
  for (const id of ids) for (const s of ['', 'Der']) {
    const el = $(id + s); if (!el || (s && el.hidden)) continue;
    const v = parseFloat(el.value), lo = parseFloat(el.min), hi = parseFloat(el.max);
    if (!Number.isFinite(v) || v < lo || v > hi) {
      const nombre = el.closest('.fila')?.querySelector('label')?.firstChild?.textContent.trim() ?? id;
      fuera.push(`${nombre}${s ? ' der' : ''} (${String(lo).replace('.', ',')} a ${String(hi).replace('.', ',')})`);
    }
  }
  // correcciones (auditoría 2026-11-18: antes aceptaban 999 mm de arco medial sin avisar)
  for (const [id, nombre] of [['corrArcoIzq', 'Subir o bajar el arco izq'], ['corrArcoDer', 'Subir o bajar el arco der'], ['corrApiceIzq', 'Mover sali izq'], ['corrApiceDer', 'Mover sali der'], ['alzaIzq', 'Alza izq'], ['alzaDer', 'Alza der']]) {
    const el = $(id); if (!el) continue;
    const v = el.value === '' ? 0 : parseFloat(el.value), lo = parseFloat(el.min), hi = parseFloat(el.max);
    if (!Number.isFinite(v) || v < lo || v > hi) fuera.push(`${nombre} (${String(lo).replace('.', ',')} a ${String(hi).replace('.', ',')})`);
  }
  return fuera;
}
let ultimoAncho = null;   // anchos de la última plantilla generada: para pasar lo escrito a la escala sin acumular
function actualizar() {
  adaptarFascitis();
  const d = diseno(), dd = { ...d, ...d.der };
  const fuera = valoresFuera();
  // tipo de alza (16/12, Ernesto): solo se muestra si algún pie lleva alza; con 0 y 0 no tiene sentido
  { const hay = (num('alzaIzq') || 0) > 0 || (num('alzaDer') || 0) > 0; if (!hay) $('alzaTipo').value = 'talon'; const talon = $('alzaTipo').value === 'talon'; $('filaAlzaTipo').hidden = !hay || talon; $('notaAlza').hidden = !hay || !talon; }
  if (fuera.length) { estado.textContent = 'Revise: ' + fuera.join(', '); estado.title = estado.textContent; return; }
  estado.title = '';
  const t0 = performance.now();
  let r, m, mDer;
  // una receta o línea de corte rota no deja trabado el programa: se avisa y queda la plantilla anterior
  try { r = generarPies(d); m = medidas(r.izq);
    // el derecho se mide aparte también con su propia línea de corte (QA-02c, 2026-11-18: antes tomaba las del izquierdo)
    mDer = d.der || d.contorno?.puntosDer ? medidas(r.der) : m; }
  catch (err) { noSeGenero = err.message || 'error'; estado.textContent = 'No se pudo generar'; estado.title = err.message; mensaje('No se pudo generar la plantilla: ' + err.message, false); return; }
  noSeGenero = '';
  try { pegarApofisis(r); } catch (err) { if (!(err instanceof ReferenceError)) throw err; /* al cargar */ }
  if ($('anchoAuto').checked) $('ancho').value = (r.h.ancho * d.largo / r.h.largo).toFixed(1);
  // G-code de la fresadora solo para EVA (sin acabado de resina: base plana)
  { const eva = !producto().acabado; $('exportarGcode').hidden = !eva; $('enviarCola').hidden = !eva; $('exportarCinta').hidden = eva; $('exportarCintaPrueba').hidden = eva;
    $('enviarColaImpresion').hidden = eva; pintarModuloProduccion(); }
  // arco pedido más bajo de lo que da la horma sin su capa de arco (2026-11-19): se avisa al lado del alto de arco
  { const min = r.izq.p.arcoMin, av = $('avisoArcoSube'), sube = min != null && d.arco != null && min > d.arco + 0.05;
    av.hidden = !sube; if (sube) av.textContent = `Con esta horma y copa ${String(d.copa).replace('.', ',')} el arco no baja de ${f1(min)} mm: queda sin subida propia del arco.`; }
  // ancho del antepié sin el margen para pulir de los costados (como el largo, que no lleva el de la punta)
  const anchoSinMargen = m.anchoAntepie - 2 * (d.margenLados || 0), talonSinMargen = m.anchoTalon - 2 * (d.margenTalon || 0);
  ultimoAncho = { ancho: num('ancho'), antepie: anchoSinMargen, escala: d.escalaTalon ?? 1, talon: talonSinMargen };
  // el talón no escala parejo (pasa suave al antepié): con un ancho escrito se afina una vez más hasta ±0,2 mm
  if (talonPedido && escalaTalon && Math.abs(m.anchoTalon - talonPedido) > 0.2) {
    const nueva = Math.min(Math.max(escalaTalon * talonPedido / m.anchoTalon, 0.6), 1.5);
    if (Math.abs(nueva - escalaTalon) > 1e-4) { escalaTalon = nueva; pedir(); }
    else talonPedido = null;
  } else talonPedido = null;
  if ($('tipoArco').value === 'horma') { $('arco').value = r.izq.p.arco.toFixed(1); $('arcoDer').value = r.der.p.arco.toFixed(1); }
  if ($('arcoPosAuto').checked) $('arcoPos').value = $('arcoPosDer').value = Math.round(arcoPosDefecto() * 100);
  $('arcoPos').disabled = $('arcoPosDer').disabled = $('arcoPosAuto').checked;
  // Medidas y alturas (Ernesto, 2026-11-16): los anchos se muestran como quedan en la plantilla (pie izquierdo);
  // mientras se escribe en el casillero no se pisa
  if (document.activeElement !== $('anchoAntepie')) $('anchoAntepie').value = anchoSinMargen.toFixed(1);
  if (document.activeElement !== $('anchoTalon')) $('anchoTalon').value = talonSinMargen.toFixed(1);
  bloquearMedidas();
  const dos = (f, k) => d.der ? `${f(m[k])} / ${f(mDer[k])}` : f(m[k]);
  // resumen en el título de cada sección (se ve cuando está cerrada)
  const tallaElegida = tallas.find(t => t.talla === $('talla').value);
  resumenSeccion('Paciente', d.paciente);
  resumenSeccion('Plantilla', `${conGuia() ? (tallaElegida?.corta ?? 'guía') : 'muestra/escaneo'} · ${nombreTipo(d.tipoDiseno)}`);
  resumenSeccion('Medidas y alturas', `${f1(m.largo)} mm · copa ${dos(f1, 'copa')} · arco ${dos(f1, 'arco')}`);
  // escaneo y muestra en un módulo (2026-11-21)
  resumenSeccion('Escaneo y muestra', [[escaneos.izq && 'izq', escaneos.der && 'der'].filter(Boolean).join(' y ') && 'escaneo ' + [escaneos.izq && 'izq', escaneos.der && 'der'].filter(Boolean).join(' y '), muestra && 'muestra'].filter(Boolean).join(' · ') || 'sin escaneo ni muestra');
  resumenSeccion('Elementos', d.elementos.length ? `${d.elementos.length} elemento${d.elementos.length > 1 ? 's' : ''}` : 'sin elementos');
  actual = { d, ...r, m, mDer };

  const avisos = [];
  if (d.largo < LARGO_MIN || d.largo > LARGO_MAX) avisos.push(`El largo está fuera de los cuadros de tallas (${LARGO_MIN} a ${LARGO_MAX} mm).`);
  if (m.espesor < 1) avisos.push(`Hay zonas de ${f2(m.espesor)} mm: muy finas para imprimir.`);
  if (Math.min(d.antepie, dd.antepie) < 1.2) avisos.push('El antepié es menor a 1,2 mm.');
  if (m.arco <= d.copa) avisos.push(`El arco quedó igual o más bajo que la copa${d.der ? ' (izq)' : ''}.`);
  if (d.der && mDer.arco <= dd.copa) avisos.push('El arco quedó igual o más bajo que la copa (der).');
  for (const e of d.elementos) for (const pie of ['izq', 'der'])
    if (e[pie] > 10) avisos.push(`${nombreElemento(e.id)} (${pie}): ${f1(e[pie])} mm es muy alto, revise.`);
  // elemento corrido fuera de la plantilla: en ningún punto llega al 70 % de su altura
  for (const pie of ['izq', 'der']) {
    const g = r[pie];
    g.p.elementos?.forEach((el, k) => {
      let max = 0; for (const a of g.aportes[k]) if (a > max) max = a;
      // descarga: cuánto hundió de verdad (el espesor mínimo de 1 mm la puede frenar)
      if (el.forma?.descarga && max >= 0.7 * el.altura) {
        let hondo = 0; const ap = g.aportes[k];
        for (let q = 0; q < ap.length; q++) if (ap[q] > 0.5 * max) hondo = Math.max(hondo, -g.he[q]);
        if (hondo < el.altura - 0.3)
          avisos.push(`${nombreElemento(d.elementos[el.ref].id)} (${pie}): el espesor solo deja hundir ${f1(hondo)} de ${f1(el.altura)} mm (la plantilla no queda más fina que 1 mm).`);
      }
      if (el.altura > 0 && max < 0.7 * el.altura)
        avisos.push(`${nombreElemento(d.elementos[el.ref].id)} (${pie}): quedó fuera de la plantilla o pegado al borde (llega a ${f1(max)} de ${f1(el.altura)} mm).`);
      // 3/4: el elemento llega al corte (2026-12-10): se recorta ahí y el frente delgado lo baja
      else if (g.cortados?.includes(k))
        avisos.push(`${nombreElemento(d.elementos[el.ref].id)} (${pie}): pasa la línea de la 3/4; se recorta en el corte${d.tresCuartos?.mezcla ? ' y el frente delgado lo baja' : ''}.`);
    });
  }
  // con escaneo: la plantilla mucho más chica que el pie, o pies muy distintos entre sí
  const conEscaneo = [escaneos.izq, escaneos.der].filter(Boolean);
  if (conEscaneo.length) {
    const largoPie = Math.max(...conEscaneo.map(e => e.m.largo)), anchoPie = Math.max(...conEscaneo.map(e => e.m.anchoAntepie));
    if (!d.tresCuartos && m.largo < largoPie - 5) avisos.push(`La plantilla es ${f1(largoPie - m.largo)} mm más corta que el pie del escaneo.`);
    if (m.anchoAntepie < anchoPie - 6) avisos.push(`La plantilla es ${f1(anchoPie - m.anchoAntepie)} mm más angosta que el antepié del escaneo.`);
    if (escaneos.izq && escaneos.der && Math.abs(escaneos.izq.m.largo - escaneos.der.m.largo) > 6)
      avisos.push(`Los pies del escaneo miden distinto: izquierdo ${f1(escaneos.izq.m.largo)} mm, derecho ${f1(escaneos.der.m.largo)} mm.`);
  }
  // impresora 3D elegida (auditoría 2026-11-19: la nota decía que se avisaba y no se hacía): ¿entra la plantilla?
  if (producto().acabado) {
    try {
      const imp = impresoraElegida(), ancho = Math.max(m.anchoAntepie, mDer?.anchoAntepie ?? 0), largo = Math.max(m.largo, mDer?.largo ?? 0);
      let alto = 0; for (const g of [r.izq, r.der]) for (let q = 0; q < g.z.length; q++) alto = Math.max(alto, g.z[q]);
      const entra = (largo <= imp.x && ancho <= imp.y) || (largo <= imp.y && ancho <= imp.x);
      if (!entra) avisos.push(`La plantilla (${f1(largo)} × ${f1(ancho)} mm) no entra acostada en el área de "${imp.nombre}" (${imp.x} × ${imp.y} mm).`);
      if (alto > imp.z) avisos.push(`La plantilla mide ${f1(alto)} mm de alto y "${imp.nombre}" imprime hasta ${imp.z} mm.`);
    } catch (err) { if (!(err instanceof ReferenceError)) throw err; /* al cargar, antes de la lista de máquinas */ }
  }
  if (!d.paciente) avisos.push('Falta el nombre del paciente (se usa en el nombre de los archivos).');
  { const n = d.elementos.filter(e => e.revisar).length + d.zonas.filter((z, k) => z.revisar && !(z.fascitis && d.zonas.findIndex(q => q.fascitis && q.revisar && q.pie === z.pie) < k)).length; if (n) avisos.push(`${n} ${n === 1 ? 'elemento' : 'elementos'} de la indicación del doctor sin revisar la ubicación (no se exporta hasta revisarlos).`); }
  // lo que pidió el doctor de la plantilla y ya no es así (28/12): cambiar la horma o el tipo de diseño pone otra copa
  try { avisos.push(...distintoDeLoPedido(d)); } catch (err) { if (!(err instanceof ReferenceError)) throw err; /* al cargar */ }
  try {
    for (const [i, b] of dibujosBase.entries()) { const t = new Set(['izq', 'der'].flatMap(p => { const w = r[p].svg ? avisosDibujo(b, i, p) : []; return w; })); for (const a of t) avisos.push(`${b.nombre} (base): ${a}`); }
    pintarDibujos();
  } catch (err) { if (!(err instanceof ReferenceError)) throw err; /* al cargar */ }
  resumenSeccion('Revisión', avisos.length ? `${avisos.length} aviso${avisos.length > 1 ? 's' : ''}` : 'sin observaciones');
  $('avisos').innerHTML = avisos.length ? avisos.map(a => `<li>${esc(a)}</li>`).join('') : '<li class="sinavisos" style="background:none;border:0;padding:0">Sin observaciones.</li>';

  if (visor) {
    // lo que queda pintado como elegido (16/12): sin esto, tras agregar un elemento el primer "soltar" no repintaba
    try { activoPintado = activo; piePintado = activoPie; } catch { /* al cargar, antes de declararse */ }
    const sep = m.anchoAntepie / 2 + 14, lista = [];
    enVista = [];
    pintarVerEscaneo();   // se abrió o se cerró un escaneo
    if (pies !== 'der') enVista.push({ pie: 'izq', g: r.izq, ox: pies === 'ambos' ? -sep : 0 });
    if (pies !== 'izq') enVista.push({ pie: 'der', g: r.der, ox: pies === 'ambos' ? sep : 0 });
    for (const v of enVista) {
      v.al = v.g.al ?? (escaneos[v.pie] ? alinearEscaneo(escaneos[v.pie], v.g, v.g.p.antepie) : null);
      // en Base y Diseño, lámina de espesor parejo (como LutraCAD); en EVA/Imprimir y Exportar, el sólido real
      let lam = false; try { lam = enLamina(); } catch { /* al cargar, antes de que existan los módulos */ }
      // plantilla 3/4 (16/12, Ernesto): también en Base y Diseño se ve acabada (el sólido: cascarón, nervaduras, frente
      // delgado), no la lámina; los elementos y las zonas se siguen viendo y moviendo igual
      if (lam && (v.g.p?.tresCuartos || v.g.svg?.length)) lam = false;   // y con un dibujo en la base, para verlo por debajo
      if (v.g.svg?.length) lista.push(mallaBase(v.g, v.ox));
      lista.push(malla(lam ? lamina(v.g) : v.g, v.ox, v.al), contornoPlantilla(v.g, v.ox));
      { const lp = lineaPulido(v.g, v.ox); if (lp) lista.push(lp); }
      if (verPiso) lista.push(huellaEnPiso(v.g, v.ox));   // en todos los módulos (Ernesto, 2026-12-10)
      // con el mapa de ajuste el escaneo no se dibuja: taparía los colores
      if (v.al && $('verEscaneo').checked && modoMapa !== 'ajuste') { v.iEscaneo = lista.length; lista.push(escaneoSobre(v.al, v.ox, objElegido?.tipo === 'escaneo' && objElegido.pie === v.pie)); }
    }
    mallasVista = lista;
    visor.poner(lista);
    if (primeraVez || cambioPies) {
      const w = pies === 'ambos' ? 2 * sep + m.anchoAntepie : m.anchoAntepie;
      visor.encuadrar([-w / 2, 0, 0, w / 2, m.largo, m.arco]);
      primeraVez = false; cambioPies = false;
    }
  }
  estado.textContent = `Listo · ${Math.round(performance.now() - t0)} ms`;
  if (corte) dibujarCorte();   // el corte sigue al diseño mientras se ajusta
  registrarHistorial();
}

// ---- Escaneo del pie (STL del Podoscan que llega de Baro a la carpeta del paciente) ----
// Se guarda ya orientado (talón en y = 0, dedos hacia +Y, apoyo en z = 0). Para verlo se alinea con cada
// plantilla: el talón con el talón, y el eje talón → antepié del pie con el de la plantilla. El pie se apoya
// sobre el antepié de la plantilla, así se ve dónde el arco del pie queda por encima o por debajo.
const escaneos = { izq: null, der: null };
// Lo corregido a mano en el escaneo se guarda con el diseño (2026-12-22): lugar, giro, inclinación y lo borrado.
// Con el escaneo todavía sin abrir queda pedido, y se le pone cuando se abre el mismo archivo.
const escPedido = { izq: null, der: null }, borradoTexto = new WeakMap();
// lo borrado (1 por triángulo) como largos de tramos: "se queda, se borra, se queda…"
function textoBorrado(q) {
  if (!q) return null; if (borradoTexto.has(q)) return borradoTexto.get(q);
  const r = []; let v = 0, n = 0, algo = false; for (const x of q) { if (x) algo = true; if (x === v) n++; else { r.push(n.toString(36)); v = x; n = 1; } } r.push(n.toString(36));
  const t = algo ? r.join(',') : null; borradoTexto.set(q, t); return t;
}
function leerBorrado(t, n) {
  if (!t) return null; const q = new Uint8Array(n); let i = 0, v = 0;
  for (const x of t.split(',')) { const k = parseInt(x, 36); if (!(k >= 0) || i + k > n) return null; if (v) q.fill(1, i, i + k); i += k; v ^= 1; }
  return q;
}
const NUM_ESC = ['dx', 'dy', 'dz', 'giro', 'comp', 'cx', 'cy', 'inclX', 'inclY'];
function correccionDe(pie) {
  const es = escaneos[pie]; if (!es) return escPedido[pie];
  const v = { ...es.ajuste, inclX: es.ed?.inclX, inclY: es.ed?.inclY }, quitar = textoBorrado(es.ed?.quitar);
  if (!quitar && NUM_ESC.every(k => !v[k])) return null;
  return { archivo: es.nombre, n: (es.t0 ?? es.t).length / 9, ...Object.fromEntries(NUM_ESC.map(k => [k, v[k] || 0])), quitar };
}
function ponerCorreccion(pie, c) {
  escPedido[pie] = c; const es = escaneos[pie]; if (!es) return;
  if (c && (c.archivo !== es.nombre || c.n !== (es.t0 ?? es.t).length / 9)) c = null;   // es de otro escaneo
  const ed = es.ed ?? {}, rehacer = (c?.inclX ?? 0) !== (ed.inclX ?? 0) || (c?.inclY ?? 0) !== (ed.inclY ?? 0) || (c?.quitar ?? null) !== textoBorrado(ed.quitar);
  es.ajuste = c ? { dx: c.dx, dy: c.dy, dz: c.dz, giro: c.giro, comp: c.comp, cx: c.cx, cy: c.cy } : null;
  if (rehacer) { es.ed = { quitar: leerBorrado(c?.quitar, (es.t0 ?? es.t).length / 9), inclX: c?.inclX ?? 0, inclY: c?.inclY ?? 0 }; rehacerEscaneo(es); }
}
const correccionValida = c => esObj(c) && typeof c.archivo === 'string' && Number.isInteger(c.n) && NUM_ESC.every(k => numFin(c[k])) && (c.quitar == null || typeof c.quitar === 'string')
  ? { archivo: c.archivo, n: c.n, ...Object.fromEntries(NUM_ESC.map(k => [k, +c[k]])), quitar: c.quitar || null } : null;
let propuestaArco = null;   // alto y ápice propuestos desde el escaneo, hasta que se usan o se descartan
function centroPlantilla(g, f) {
  let y1 = 0; for (let q = 0; q < g.y.length; q++) y1 = Math.max(y1, g.y[q]);
  let lo = Infinity, hi = -Infinity;
  for (let q = 0; q < g.y.length; q++) if (Math.abs(g.y[q] / y1 - f) < 0.03) { lo = Math.min(lo, g.x[q]); hi = Math.max(hi, g.x[q]); }
  return [(lo + hi) / 2, f * y1];
}
// Escaneo puesto sobre una plantilla (sin el corrimiento ox de la vista): puntos, normales y una grilla de alturas
// de la planta del pie cada 1,5 mm, para comparar con la plantilla punto por punto.
function alinearEscaneo(es, g, apoyo) {
  const m = es.m, S1 = [m.centro(0.15), 0.15 * m.largo], S2 = [m.centro(0.7), 0.7 * m.largo];
  const I1 = centroPlantilla(g, 0.15), I2 = centroPlantilla(g, 0.7);
  const giro = Math.atan2(I2[0] - I1[0], I2[1] - I1[1]) - Math.atan2(S2[0] - S1[0], S2[1] - S1[1]);
  const c = Math.cos(giro), s = Math.sin(giro), { pos, nor, idx } = es.malla;
  // corrido y girado a mano (Ernesto, 2026-11-19, como "Girar" de LutraCAD): es.ajuste = { dx, dy (mm), giro (rad, a la
  // izquierda en la vista Arriba) }, alrededor del medio del pie ya alineado. El contacto total lo sigue.
  // comp (rad): lo que cambió la alineación automática al inclinarlo, para que el pie no se mueva solo (2026-12-22)
  const aj = es.ajuste ?? { dx: 0, dy: 0, giro: 0 }, gm = aj.giro + (aj.comp || 0), ca = Math.cos(gm), sa = Math.sin(gm);
  // cx, cy (mm): lo mismo para el lugar; dz (mm): subido o bajado a mano con la flecha azul
  const mx = aj.dx + (aj.cx || 0), my = aj.dy + (aj.cy || 0), mz = aj.dz || 0;
  const Sm = [m.centro(0.45) - S1[0], 0.45 * m.largo - S1[1]], Cm = [Sm[0] * c + Sm[1] * s + I1[0], -Sm[0] * s + Sm[1] * c + S1[1]];
  const P = new Float32Array(pos.length), N = new Float32Array(nor.length);
  for (let i = 0; i < pos.length; i += 3) {
    const a = pos[i] - S1[0], b = pos[i + 1] - S1[1];
    const x0 = a * c + b * s + I1[0] - Cm[0], y0 = -a * s + b * c + S1[1] - Cm[1];
    P[i] = x0 * ca - y0 * sa + Cm[0] + mx; P[i + 1] = x0 * sa + y0 * ca + Cm[1] + my; P[i + 2] = pos[i + 2] + apoyo + mz;
    const n0 = nor[i] * c + nor[i + 1] * s, n1 = -nor[i] * s + nor[i + 1] * c;
    N[i] = n0 * ca - n1 * sa; N[i + 1] = n0 * sa + n1 * ca; N[i + 2] = nor[i + 2];
  }
  // grilla: en cada celda, lo más bajo del escaneo (la planta), por triángulos
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); }
  const paso = 1.5, nx = Math.ceil((x1 - x0) / paso) + 1, ny = Math.ceil((y1 - y0) / paso) + 1, G = new Float32Array(nx * ny).fill(Infinity);
  for (let k = 0; k < idx.length; k += 3) {
    const A = 3 * idx[k], B = 3 * idx[k + 1], C = 3 * idx[k + 2];
    const ia = Math.floor((Math.min(P[A], P[B], P[C]) - x0) / paso), ib = Math.ceil((Math.max(P[A], P[B], P[C]) - x0) / paso);
    const ja = Math.floor((Math.min(P[A + 1], P[B + 1], P[C + 1]) - y0) / paso), jb = Math.ceil((Math.max(P[A + 1], P[B + 1], P[C + 1]) - y0) / paso);
    const den = (P[B + 1] - P[C + 1]) * (P[A] - P[C]) + (P[C] - P[B]) * (P[A + 1] - P[C + 1]);
    if (Math.abs(den) < 1e-9) continue;
    for (let i = ia; i <= ib; i++) for (let j = ja; j <= jb; j++) {
      const px = x0 + i * paso, py = y0 + j * paso;
      const w0 = ((P[B + 1] - P[C + 1]) * (px - P[C]) + (P[C] - P[B]) * (py - P[C + 1])) / den;
      const w1 = ((P[C + 1] - P[A + 1]) * (px - P[C]) + (P[A] - P[C]) * (py - P[C + 1])) / den, w2 = 1 - w0 - w1;
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4 || i < 0 || j < 0 || i >= nx || j >= ny) continue;
      const z = w0 * P[A + 2] + w1 * P[B + 2] + w2 * P[C + 2], q = j * nx + i;
      if (z < G[q]) G[q] = z;
    }
  }
  // altura de la planta del pie en (x, y), o null fuera del escaneo
  const altura = (x, y) => {
    const fi = (x - x0) / paso, fj = (y - y0) / paso, i = Math.floor(fi), j = Math.floor(fj);
    if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return null;
    const v = [G[j * nx + i], G[j * nx + i + 1], G[(j + 1) * nx + i], G[(j + 1) * nx + i + 1]];
    const tx = fi - i, ty = fj - j, w = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
    // en el borde del escaneo faltan esquinas: promedio pesado de las que hay (sin escalones)
    let s = 0, sw = 0; for (let k = 0; k < 4; k++) if (isFinite(v[k])) { s += w[k] * v[k]; sw += w[k]; }
    return sw > 0.15 ? s / sw : null;
  };
  // centro: donde se gira a mano (el medio del pie, ya corrido)
  return { P, N, idx, altura, base: giro, giro: gm - giro, centro: [Cm[0] + mx, Cm[1] + my], dz: mz };
}
function escaneoSobre(al, ox, elegido = false) {
  const P = new Float32Array(al.P);
  if (ox) for (let i = 0; i < P.length; i += 3) P[i] += ox;
  const col = new Float32Array(P.length);
  // elegido (para correrlo o girarlo): verde, como LutraCAD
  for (let i = 0; i < col.length; i += 3) col.set(elegido ? [0.25, 0.78, 0.35] : [0.3, 0.52, 0.88], i);
  return { pos: P, nor: al.N, idx: al.idx, col, alfa: 0.72 };
}
function pintarEscaneo() {
  // arco en base al escaneo (contacto total y propuesta) guardado para más adelante (Ernesto, 2026-12-11): todavía no sale bien,
  // así que no se muestra; el arco es siempre la loma de la horma. Para volver: mostrar si hay escaneo.
  $('filaContacto').hidden = true; $('contactoActivo').checked = false;
  $('filaPropuestaArco').hidden = true; propuestaArco = null; $('propuestaArco').hidden = true;
  // 2026-11-19 (Ernesto): la sección queda solo para abrir el escaneo; las medidas del pie, la sugerida y el botón
  // "Usar las medidas del escaneo" se quitaron. Solo se muestra qué archivo está abierto en cada pie.
  // 2026-12-01 (Ernesto: "debería ver una opción para corregir y girar los escaneos"): botón por pie que abre el panel
  const filas = [];
  for (const pie of ['izq', 'der']) { const e = escaneos[pie]; if (e) filas.push([pie, pie === 'izq' ? 'Izquierdo' : 'Derecho', e.nombre + (escaneoEditado(e) ? ' (corregido)' : '')]); }
  $('medidasEscaneo').innerHTML = filas.map(([p, a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td><button class="esc-corregir" data-corregir="${p}" title="Mover, girar, inclinar o borrar partes del escaneo">Corregir…</button></td></tr>`).join('');
}
const escaneoEditado = e => !!(e.ed && (e.ed.quitar || e.ed.inclX || e.ed.inclY));
$('medidasEscaneo').addEventListener('click', ev => {
  const b = ev.target.closest('[data-corregir]'); if (!b || !escaneos[b.dataset.corregir]) return;
  if (!$('verEscaneo').checked) { $('verEscaneo').checked = true; pintarVerEscaneo(); }
  elegirObjeto({ tipo: 'escaneo', pie: b.dataset.corregir });
});
// Vuelve a armar el escaneo con lo corregido (borrado e inclinación) desde el original: medidas y malla nuevas
function rehacerEscaneo(es) {
  es.t0 ??= es.t; es.ed ??= { quitar: null, inclX: 0, inclY: 0 };
  const r = editarEscaneo(es.t0, es.ed);
  if (r.t.length < 9 * 50) { mensaje('Así no queda casi nada del escaneo: no se borró.', false); return false; }
  es.t = r.t; es.origen = r.origen; es.m = medirEscaneo(es.t); es.malla = mallaEscaneo(es.t);
  pintarEscaneo(); propuestaArco = null; pedir(); return true;
}
// "Quitar partes sueltas": deja solo la pieza más grande (el pie)
function quitarSueltas(es) {
  const { pieza, tam } = piezasEscaneo(es.t);
  let mayor = 0; for (let p = 1; p < tam.length; p++) if (tam[p] > tam[mayor]) mayor = p;
  const n0 = es.t0.length / 9, q = es.ed.quitar ? new Uint8Array(es.ed.quitar) : new Uint8Array(n0);
  let quitados = 0;
  for (let i = 0; i < pieza.length; i++) if (pieza[i] !== mayor) { q[es.origen ? es.origen[i] : i] = 1; quitados++; }
  if (!quitados) { mensaje('El escaneo es una sola pieza: no hay partes sueltas.'); return; }
  const antes = es.ed.quitar; es.ed.quitar = q;
  const np = tam.length - 1;
  if (rehacerEscaneo(es)) mensaje(`${np === 1 ? 'Se quitó 1 parte suelta' : `Se quitaron ${np} partes sueltas`} (${quitados} triángulos). "Recuperar el escaneo" lo deja como llegó.`);
  else es.ed.quitar = antes;
}
// "Borrar": lo del escaneo cuyo centro, visto en pantalla, cae dentro del rectángulo
let rectBorrar = null;
function borrarEnRect(pie, R) {
  const es = escaneos[pie], v = enVista.find(e => e.pie === pie); if (!es || !v?.al) return;
  const xa = Math.min(R.x0, R.x1), xb = Math.max(R.x0, R.x1), ya = Math.min(R.y0, R.y1), yb = Math.max(R.y0, R.y1);
  if (xb - xa < 3 || yb - ya < 3) return;
  const { P, idx } = v.al, n0 = es.t0.length / 9, q = es.ed.quitar ? new Uint8Array(es.ed.quitar) : new Uint8Array(n0);
  let quitados = 0;
  for (let k = 0; k < idx.length; k += 3) {
    const A = 3 * idx[k], B = 3 * idx[k + 1], C = 3 * idx[k + 2];
    const s = visor.proyectar([(P[A] + P[B] + P[C]) / 3 + v.ox, (P[A + 1] + P[B + 1] + P[C + 1]) / 3, (P[A + 2] + P[B + 2] + P[C + 2]) / 3]);
    if (s && s.x >= xa && s.x <= xb && s.y >= ya && s.y <= yb) { const i = k / 3; q[es.origen ? es.origen[i] : i] = 1; quitados++; }
  }
  if (!quitados) { mensaje('No había escaneo dentro del rectángulo.'); return; }
  const antes = es.ed.quitar; es.ed.quitar = q;
  if (rehacerEscaneo(es)) mensaje(`Se borraron ${quitados} triángulos del escaneo. "Recuperar el escaneo" lo deja como llegó.`);
  else es.ed.quitar = antes;
}
// Largo y ancho que salen del escaneo: la plantilla mide igual que el pie (Ernesto, 2026-11-11), con el pie más
// grande de los dos para que el par salga igual. Se pueden cambiar a mano después; el escaneo no los vuelve a
// pisar salvo con el botón "Volver a usar…". `talla` = la de la tabla más cercana, solo como referencia.
const MARGEN_LARGO = 0;   // mm que se suman al largo del pie
function sugerenciaEscaneo() {
  const lista = [escaneos.izq, escaneos.der].filter(Boolean); if (!lista.length) return null;
  const largo = Math.round((Math.max(...lista.map(e => e.m.largo)) + MARGEN_LARGO) * 2) / 2;
  const ancho = Math.round(Math.max(...lista.map(e => e.m.anchoAntepie)) * 2) / 2;
  const talla = tallaCercana(largo);
  // ubicación del arco: el promedio de los dos pies (la plantilla del par la comparte), de 28 a 52 %
  const arcoPos = Math.min(52, Math.max(28, Math.round(100 * lista.reduce((a, e) => a + e.m.arcoPos, 0) / lista.length)));
  return { talla, ancho, largo, arcoPos };
}
function aplicarEscaneo() {
  const s = sugerenciaEscaneo(); if (!s) return;
  ponerMedidaDesde('muestra');   // usar las medidas del pie es trabajar con el escaneo, no con la guía de tallas
  $('largo').value = s.largo; $('talla').value = tallaDeLargo(s.largo); pintarNotaLargo();
  escalaTalon = null; talonPedido = null; $('anchoTalonAuto').checked = true; $('anchoAuto').checked = false; $('ancho').value = s.ancho;
  // la cima del arco queda al 35 % (como LutraCAD); dónde está el arco del pie se muestra como dato
  $('arcoPosAuto').checked = true;
  mensaje(`Del escaneo: largo ${f1(s.largo)} mm y ancho ${f1(s.ancho)} mm, como el pie (cerca de ${s.talla.corta}). El arco del pie está al ${s.arcoPos} % del talón; la plantilla lo pone al ${Math.round(arcoPosDefecto() * 100)} % (se cambia en "Alturas").`);
  pedir();
}
// ---- Propuesta del arco desde el escaneo (Ernesto, 2026-12-01) ----
// Busca, para cada pie con escaneo, el "Alto de arco" y el "Mover ápice" con que el arco de la horma se parece más a la
// planta del pie (misma zona que el contacto total). No cambia nada hasta que se aprieta "Usar estos valores".
function calcularPropuestaArco() {
  const d = diseno(), { datos } = prepararPies(d), r = {};
  for (const lado of ['izq', 'der']) {
    const { hp, b, p, es } = datos(lado); if (!es) continue;
    const k = lado === 'izq' ? 0 : 1;
    // sin elementos, zonas ni alza: se compara solo el arco de la horma con la planta del pie
    const q = { ...p, elementos: [], zonas: [], alza: 0, lados: 120, anillos: 20 };
    const al = alinearEscaneo(es, generar(hp, { ...b, lado, lados: 120, anillos: 20 }), b.antepie);
    const alto = lado === 'der' && separado.has('arco') ? num('arcoDer') : num('arco');
    const inicio = { alto: alto > 0 ? alto : generar(hp, q).p.arco, apice: d.correcciones?.moverApice?.[k] || 0 };
    const c = { largoPie: es.m.largo, interno: lado === 'izq' ? 1 : -1 };
    r[lado] = { ...buscarArco((arco, moverApice) => generar(hp, { ...q, arco, moverApice }), al.altura, c, inicio), inicio };
  }
  return r;
}
function pintarPropuestaArco() {
  const r = propuestaArco, caja = $('propuestaArco'); if (!r) { caja.hidden = true; return; }
  const mm = v => (Math.round(v * 2) / 2).toString().replace('.', ','), sg = v => (v > 0 ? '+' : '') + Math.round(v);
  const filas = ['izq', 'der'].filter(l => r[l]).map(l => {
    const x = r[l], baja = x.alto < x.inicio.alto - 0.25;
    return `<p><b>${l === 'izq' ? 'Izquierdo' : 'Derecho'}:</b> alto ${mm(x.alto)} mm (ahora ${mm(x.inicio.alto)}), sali ${sg(x.apice)} mm (ahora ${sg(x.inicio.apice)}).<br>` +
      `Diferencia con el pie en el arco: ${f1(x.antes.rms)} → <b>${f1(x.rms)} mm</b>.` +
      (baja ? '<br><span class="pa-aviso">Propone un arco más bajo que el de ahora: si el escaneo es con carga, el pie está aplastado.</span>' : '') + '</p>';
  });
  const unSolo = !(r.izq && r.der) && !separado.has('arco'), conContacto = $('contactoActivo').checked && num('contactoPct') > 0;
  caja.innerHTML = filas.join('') +
    (unSolo ? '<p class="pa-nota">Hay escaneo de un solo pie: el alto de arco se pone en los dos pies (el candado los separa).</p>' : '') +
    (conContacto ? '<p class="pa-nota">El contacto total sigue encendido y se suma encima; para ver solo la propuesta, apáguelo.</p>' : '') +
    '<div class="pa-botones"><button id="usarPropuestaArco" class="primario">Usar estos valores</button><button id="descartarPropuestaArco">Descartar</button></div>';
  caja.hidden = false;
  $('usarPropuestaArco').addEventListener('click', usarPropuestaArco);
  $('descartarPropuestaArco').addEventListener('click', () => { propuestaArco = null; pintarPropuestaArco(); });
}
function usarPropuestaArco() {
  const r = propuestaArco; if (!r) return;
  $('tipoArco').value = 'mano'; pintarTipoArco();
  if (r.izq && r.der) {
    if (Math.abs(r.izq.alto - r.der.alto) >= 1) { ponerSeparado('arco', true); $('arco').value = r.izq.alto; $('arcoDer').value = r.der.alto; }
    else { ponerSeparado('arco', false); $('arco').value = $('arcoDer').value = Math.round(r.izq.alto + r.der.alto) / 2; }
  } else {
    const l = r.izq ? 'izq' : 'der';
    if (separado.has('arco')) $(l === 'izq' ? 'arco' : 'arcoDer').value = r[l].alto; else $('arco').value = $('arcoDer').value = r[l].alto;
  }
  if (r.izq) $('corrApiceIzq').value = r.izq.apice;
  if (r.der) $('corrApiceDer').value = r.der.apice;
  propuestaArco = null; pintarPropuestaArco();
  mensaje('Arco del escaneo puesto en "Alto de arco" y "Mover sali" (se puede deshacer con Ctrl+Z).');
  pedir();
}
$('proponerArco').addEventListener('click', () => {
  const caja = $('propuestaArco'), btn = $('proponerArco');
  caja.innerHTML = '<p>Calculando…</p>'; caja.hidden = false; btn.disabled = true;
  setTimeout(() => {
    try { propuestaArco = calcularPropuestaArco(); pintarPropuestaArco(); }
    catch (e) { caja.innerHTML = `<p class="pa-aviso">No se pudo calcular: ${esc(e.message)}</p>`; }
    btn.disabled = false;
  }, 30);
});
$('abrirEscaneo').addEventListener('click', () => $('archivoEscaneo').click());
$('verEscaneo').addEventListener('change', () => { pintarVerEscaneo(); pedir(); });
// botón "👁 Escaneo" en la barra de vistas (Ernesto, 2026-11-19): ocultar o mostrar el escaneo en cualquier módulo, sin
// bajar a la sección; va junto con la casilla "Mostrar sobre la plantilla" y solo aparece con un escaneo abierto
function pintarVerEscaneo() {
  const b = $('verEscaneoBarra'), si = $('verEscaneo').checked;
  b.hidden = !escaneos.izq && !escaneos.der; b.classList.toggle('activo', si); b.setAttribute('aria-pressed', String(si));
}
$('verEscaneoBarra').addEventListener('click', () => { $('verEscaneo').checked = !$('verEscaneo').checked; pintarVerEscaneo(); pedir(); });
// Abre los STL del escaneo (uno o los dos pies). `aplicar` = poner largo, ancho y arco del escaneo.
async function cargarEscaneos(archivos, aplicar = true) {
  const avisos = [];
  for (const f of archivos) {
    try {
      const t = orientar(leerSTL(await f.arrayBuffer())), m = medirEscaneo(t);
      // el lado sale del nombre (IZ / DC); si no lo dice, de dónde sube el arco
      const lado = ladoPorNombre(f.name) ?? (m.internoHaciaMasX ? 'izq' : 'der');
      if ((lado === 'izq') !== m.internoHaciaMasX) avisos.push(`${f.name}: el arco no está del lado que dice el nombre, revise.`);
      // t0 = el escaneo como llegó (ya orientado); ed = lo corregido a mano (borrado e inclinación)
      const corr = correccionDe(lado);   // el mismo archivo otra vez (o el que esperaba el diseño): con lo corregido
      escaneos[lado] = { nombre: f.name, t0: t, ed: { quitar: null, inclX: 0, inclY: 0 }, t, origen: null, m, malla: mallaEscaneo(t) };
      ponerCorreccion(lado, corr);
    } catch (e) { avisos.push(`${f.name}: ${e.message}`); }
  }
  pintarEscaneo();
  document.querySelector('[data-herr=ajuste]').hidden = !(escaneos.izq || escaneos.der);
  abrirSeccion('Escaneo y muestra');
  if (avisos.length) { mensaje(avisos.join(' '), false); pedir(); }
  // con guía de tallas el escaneo no cambia el largo ni el ancho (sirve para el arco y para comparar)
  else if (aplicar && conGuia()) {
    const s = sugerenciaEscaneo();
    mensaje(`Escaneo abierto. Se trabaja con guía de tallas: el largo queda en ${num('largo')} mm (el pie mide ${f1(s.largo)} mm, cerca de ${s.talla.corta}).`);
    pedir();
  } else if (aplicar) aplicarEscaneo(); else pedir();
}
$('archivoEscaneo').addEventListener('change', async ev => { await cargarEscaneos([...ev.target.files]); ev.target.value = ''; });

// ---- Muestra 2D (PNG con regla de 100 mm, de muestra_a_png.ps1) ----
// Se dibuja debajo de la plantilla en la vista de arriba, alineada como el escaneo (talón con talón y el eje
// talón → antepié con el de la plantilla). Se puede correr y girar a mano. En el otro pie va en espejo.
let muestra = null, muestrasCarpeta = [];
// muestraPedida: nombre del archivo que usaba el diseño abierto (se elige al leer la carpeta); muestrasNoLeidas: los
// archivos de la carpeta que parecían muestras pero no se pudieron leer, con el motivo (2026-12-02)
let muestraPedida = null, muestrasNoLeidas = [];
// Lee una muestra: PNG con su escala (nombre _<dpi>dpi o resolución guardada) o el PDF del escáner tal cual.
// conHoja: además devuelve la hoja entera en chico, sin recortar (Nueva horma desde una muestra, 2026-12-21)
async function leerMuestra(f, conHoja = false) {
  const buf = await f.arrayBuffer();
  let bmp, ppmm;
  if (/\.pdf$/i.test(f.name)) ({ bmp, ppmm } = await imagenDePDF(buf));
  else {
    ppmm = escalaPNG(buf, f.name);
    if (!ppmm) throw new Error('no se sabe la escala de la imagen (use el PDF del escáner o un PNG que termine en _<dpi>dpi.png)');
    bmp = await createImageBitmap(new Blob([buf]));
  }
  const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
  const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(bmp, 0, 0);
  let hoja = null;
  if (conHoja) {
    const k = Math.min(1, 1100 / Math.max(bmp.width, bmp.height)), h2 = document.createElement('canvas');
    h2.width = Math.round(bmp.width * k); h2.height = Math.round(bmp.height * k);
    const x2 = h2.getContext('2d'); x2.imageSmoothingQuality = 'high'; x2.drawImage(bmp, 0, 0, h2.width, h2.height); hoja = { cv: h2, k };
  }
  const a = analizarMuestra(c.getImageData(0, 0, bmp.width, bmp.height), ppmm);
  // contorno encontrado, en píxeles de la imagen (para dibujarlo en rojo encima de la muestra)
  const o = a.aOrientado(0, 0), ex = a.aOrientado(1, 0), ey = a.aOrientado(0, 1);
  const A = [ex[0] - o[0], ey[0] - o[0], ex[1] - o[1], ey[1] - o[1]], det = A[0] * A[3] - A[1] * A[2], esp = a.lado === 'der' ? -1 : 1;
  const contornoPx = a.contorno.filter((_, i) => i % 3 === 0).map(([x, y]) => {
    const X = esp * x - o[0], Y = y - o[1]; return [(A[3] * X - A[1] * Y) / det, (-A[2] * X + A[0] * Y) / det];
  });
  // para verla debajo de la plantilla: lo blanco de la hoja queda transparente (2026-12-02: la hoja entera, girada,
  // tapaba el otro pie y no dejaba comparar). Lo claro pasa a transparente de a poco, así el borde no queda dentado.
  // El papel no siempre sale blanco (en el escáner de Baro sale gris, ~205): se toma el gris más común de lo claro
  // como papel, y desde 30 por debajo de ese gris ya es transparente.
  { const id = c.getImageData(0, 0, cv.width, cv.height), d = id.data, hist = new Uint32Array(256);
    for (let k = 0; k < d.length; k += 16) hist[Math.round(0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2])]++;
    let papel = 255; for (let v = 121, max = 0; v < 256; v++) if (hist[v] > max) { max = hist[v]; papel = v; }
    const t1 = papel - 30, t0 = papel - 70;
    for (let k = 0; k < d.length; k += 4) {
      const lum = 0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2];
      if (lum > t1) d[k + 3] = 0; else if (lum > t0) d[k + 3] = Math.round(255 * (t1 - lum) / (t1 - t0));
    }
    c.putImageData(id, 0, 0); }
  // y además se recorta a la silueta encontrada (+3 mm): fuera de la muestra no queda nada de la hoja, aunque el
  // papel salga manchado o con sombra, y la imagen del otro pie no tapa a este.
  if (contornoPx.length > 10) {
    const mc = document.createElement('canvas'); mc.width = cv.width; mc.height = cv.height;
    const m = mc.getContext('2d'); m.beginPath();
    contornoPx.forEach(([x, y], i) => (i ? m.lineTo(x, y) : m.moveTo(x, y))); m.closePath();
    m.fillStyle = m.strokeStyle = '#000'; m.fill(); m.lineWidth = 6 * ppmm; m.lineJoin = 'round'; m.stroke();
    c.save(); c.globalCompositeOperation = 'destination-in'; c.drawImage(mc, 0, 0); c.restore();
  }
  bmp.close?.();
  // dudosa: el trazo tenía huecos grandes o es lápiz gris; conviene mirar el contorno rojo antes de usarla
  return { nombre: f.name, bmp: cv, a, ppmm, contornoPx, ...(hoja ? { hoja } : {}), dudosa: a.cierre >= 6 || a.tinta === 'gris' || a.tinta === 'tenue' };
}
function ponerMuestra(m) {
  muestra = m; const a = m.a;
  abrirSeccion('Escaneo y muestra');
  for (const id of ['muestraX', 'muestraY', 'muestraGiro']) $(id).value = 0;
  // el pie que se eligió a mano en este diseño (guardado en la receta) gana al que reconoce el programa
  $('muestraLado').value = ladoPedido && m.nombre === muestraPedida ? ladoPedido : a.lado;
  $('datosMuestra').hidden = false;
  $('medidasMuestra').innerHTML = [['Archivo', m.nombre], ['Largo', f1(a.largo) + ' mm'], ['Ancho antepié', f1(a.ancho) + ' mm'],
    ['Ancho talón', f1(a.anchoTalon) + ' mm'], ['Escala', `${Math.round(m.ppmm * 25.4)} dpi`]]
    .map(([x, y]) => `<tr><td>${esc(x)}</td><td>${esc(y)}</td></tr>`).join('');
  $('avisoMuestra').hidden = !m.dudosa && !a.ladoDudoso;
  $('avisoMuestra').textContent = [m.dudosa ? 'Trazo muy cortado o a lápiz: revise en la vista Arriba que la línea roja siga la muestra antes de usar su forma.' : '',
    a.ladoDudoso ? 'No está claro de qué pie es la muestra: revise "Pie de la muestra".' : ''].filter(Boolean).join(' ');
  visor?.pedir();
}
async function cargarMuestra(f) {
  try {
    const m = await leerMuestra(f); ponerMuestra(m); muestrasCarpeta = [m]; muestrasNoLeidas = []; muestraPedida = m.nombre; pintarListaMuestras(); pedir();
    mensaje(`Muestra abierta: ${f1(m.a.largo)} × ${f1(m.a.ancho)} mm, pie ${m.a.lado === 'izq' ? 'izquierdo' : 'derecho'}. Se ve en la vista Arriba (tecla 2). ` +
      `"Plantilla con la forma de la muestra" copia su contorno.`, !m.dudosa);
  } catch (e) { mensaje(`${f.name}: ${e.message}`, false); }
}
function pintarListaMuestras() {
  $('filaListaMuestras').hidden = muestrasCarpeta.length < 2;
  $('listaMuestras').innerHTML = muestrasCarpeta.map((m, i) =>
    `<option value="${i}"${m === muestra ? ' selected' : ''}>${esc(m.nombre.replace(/\.(pdf|png)$/i, ''))} (${f1(m.a.largo)} mm)</option>`).join('');
  // los que no se pudieron leer, con el motivo (2026-12-02: antes se saltaban sin avisar)
  $('muestrasNoLeidas').hidden = !muestrasNoLeidas.length;
  $('muestrasNoLeidas').innerHTML = muestrasNoLeidas.length ? '<b>No se pudieron leer:</b> ' +
    muestrasNoLeidas.map(x => `${esc(x.nombre)} <span>(${esc(x.motivo)})</span>`).join('; ') : '';
  $('disenoPorMuestra').hidden = muestrasCarpeta.length < 2 || !proyectoAbierto();
}
$('listaMuestras').addEventListener('change', () => {
  const m = muestrasCarpeta[+$('listaMuestras').value]; if (!m) return;
  ponerMuestra(m); muestraPedida = m.nombre;
  // la línea de corte editada a mano no se pisa (16/12); solo se vuelve a tomar la forma si venía de una muestra
  if (contornoActual && contornoActual.borde !== 'editada') usarContornoMuestra(true);
  mensaje(`Muestra: ${m.nombre}.`);
  pedir();   // el diseño recuerda la muestra elegida
});
// Muestra para el diseño abierto (2026-12-02): la que usaba (por el nombre del archivo); si no tenía, la que dice su
// tipo de calzado en el nombre ("Botas" → "…BOTAS.pdf"); si no, la primera. Devuelve { m, como }.
// proyecto abierto en Inicio (o null; también antes de que se cree la pantalla de inicio)
function proyectoAbierto() { try { return inicio?.proyecto?.() ?? null; } catch { return null; } }
const sinTildes = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function muestraParaDiseno(lista) {
  if (!lista.length) return { m: null, como: '' };
  const pedida = muestraPedida && lista.find(m => m.nombre === muestraPedida);
  if (pedida) return { m: pedida, como: 'la que usaba este diseño' };
  const calzado = proyectoAbierto()?.datos?.tipoCalzado ?? '';
  const raices = sinTildes(calzado).split(/[^a-z0-9]+/).filter(w => w.length >= 3).map(w => w.replace(/(es|s)$/, ''));
  if (raices.length) {
    const puntos = lista.map(m => { const n = sinTildes(m.nombre); return raices.filter(r => r.length >= 3 && n.includes(r)).length; });
    const max = Math.max(...puntos);
    if (max > 0 && puntos.filter(p => p === max).length === 1) return { m: lista[puntos.indexOf(max)], como: `por el tipo de calzado "${calzado}"` };
  }
  return { m: lista[0], como: lista.length > 1 ? 'la primera; elija la que corresponde' : '' };
}

// ---- Abrir la carpeta del paciente (la que llena Baro: escaneos del Podoscan y muestras escaneadas) ----
// El nombre del paciente sale de la carpeta ("Nombre Apellido-DNI"). Se cargan los dos escaneos y todas las
// muestras que se puedan leer (PDF del escáner o PNG); los reportes, recetas e incidencias no se miran.
const NO_ES_MUESTRA = /reporte|incidencia|receta|rmn|lesi[oó]n|orden|factura|boleta|solucion|consentimiento/i;
// Plantilla exportada por este programa (aSTL escribe el nombre del archivo en el encabezado de 80 bytes: "… izq.stl"
// o "… der.stl", cortado a 79 letras si es largo). El Podoscan no pone eso. Sirve aunque se haya renombrado el archivo.
async function esPlantillaExportada(f) {
  try {
    const b = new Uint8Array(await f.slice(0, 80).arrayBuffer());
    let cab = ''; for (const c of b) { if (!c) break; cab += String.fromCharCode(c); }
    // (aSTL guarda cada letra con & 0x7f: las tildes cambian; se compara el nombre pasado igual)
    const nom = Array.from(f.name, c => String.fromCharCode(c.charCodeAt(0) & 0x7f)).join('');
    return /\s(izq|der)\.stl$/i.test(cab.trim()) || (cab.length >= 79 && nom.startsWith(cab));
  } catch { return false; }
}
async function abrirCarpeta(archivos) {
  // auditoría 2026-11-19: el escaneo o la muestra elegidos se reemplazan: su panel se cierra
  if (objElegido) { objElegido = null; pintarPanelObjeto(); }
  const ruta = f => f.webkitRelativePath || f.name, carpeta = ruta(archivos[0]).split('/')[0];
  const directos = archivos.filter(f => ruta(f).split('/').length <= 2);   // sin entrar a subcarpetas
  // sin proyecto: paciente nuevo, se empieza de cero (deshacer lo devuelve). Con un proyecto abierto solo se cargan
  // el escaneo y las muestras: el diseño guardado se conserva (así se retoma un proyecto)
  const conProyecto = !!inicio?.proyecto();
  if (!conProyecto || !$('paciente').value.trim()) $('paciente').value = carpeta.replace(/\s*-\s*\d{6,}\s*$/, '').trim();
  if (conProyecto) { for (const p of ['izq', 'der']) escPedido[p] = correccionDe(p); escaneos.izq = null; escaneos.der = null; muestra = null; muestrasCarpeta = []; $('datosMuestra').hidden = true; pintarListaMuestras(); }
  else limpiarPaciente();
  mensaje(`Abriendo la carpeta de ${$('paciente').value}…`);
  // 2026-12-05 (Ernesto: "ese no era el escaneo que estaba en un inicio"): las plantillas que exporta el programa se
  // llaman "… izq.stl" / "… der.stl" y, si se guardaron en la carpeta del paciente, al volver a abrirla tapaban al
  // escaneo del Podoscan (y el contacto total copiaba la plantilla vieja). Se reconocen y no se cargan como escaneo.
  const stlTodos = directos.filter(f => /\.stl$/i.test(f.name) && ladoPorNombre(f.name)), exportadas = [];
  const stl = [];
  for (const f of stlTodos) (await esPlantillaExportada(f) ? exportadas : stl).push(f);
  if (stl.length) await cargarEscaneos(stl, true); else { pintarEscaneo(); pedir(); }
  // indicación del doctor en la carpeta (2026-11-24): se lee primero y no se toma como muestra
  let indicacion = null;
  for (const f of directos.filter(f => /\.pdf$/i.test(f.name) && f.size < 2e6)) {
    try { const ind = leerIndicacion(await f.arrayBuffer()); if (ind) { indicacion = f; break; } } catch { /* PDF dañado: sigue como posible muestra */ }
  }
  muestrasNoLeidas = [];
  const cand = directos.filter(f => f !== indicacion && /\.(pdf|png|jpe?g|bmp|tiff?|webp)$/i.test(f.name) && !NO_ES_MUESTRA.test(f.name));
  for (const f of cand) {
    // fotos (JPG y otras): no traen la escala; se avisan para guardarlas como PDF del escáner o PNG con los dpi
    if (!/\.(pdf|png)$/i.test(f.name)) { muestrasNoLeidas.push({ nombre: f.name, motivo: /\.jpe?g$/i.test(f.name) ? 'es una foto (JPG): no trae la escala y la cámara deforma la forma; pida la muestra escaneada (el PDF del escáner, a 200 dpi)' : 'imagen sin escala: use el PDF del escáner o un PNG que termine en _<dpi>dpi.png' }); continue; }
    if (f.size >= 8e6) { muestrasNoLeidas.push({ nombre: f.name, motivo: 'archivo muy grande' }); continue; }
    try { muestrasCarpeta.push(await leerMuestra(f)); }
    // el motivo real (2026-12-02: "no parece una muestra" no decía si era el formato del PDF o el contorno)
    catch (e) { muestrasNoLeidas.push({ nombre: f.name, motivo: /escala/.test(e.message) ? 'PNG sin los dpi en el nombre' : e.message }); }
  }
  const elegida = muestraParaDiseno(muestrasCarpeta);
  if (elegida.m) ponerMuestra(elegida.m);
  pintarListaMuestras();
  const partes = [`${$('paciente').value}`,
    stl.length ? `escaneo ${stl.map(f => f.name).join(' y ')}` : 'sin escaneo del Podoscan',
    muestrasCarpeta.length ? `${muestrasCarpeta.length} muestra${muestrasCarpeta.length > 1 ? 's' : ''} (${muestrasCarpeta.map(m => m.nombre).join(', ')})` : 'sin muestras escaneadas'];
  if (muestrasNoLeidas.length) partes.push(`${muestrasNoLeidas.length} sin leer (${muestrasNoLeidas.map(x => x.nombre).join(', ')})`);
  if (exportadas.length) partes.push(`no se tomaron como escaneo (son plantillas exportadas): ${exportadas.map(f => f.name).join(', ')}`);
  mensaje(partes.join(' · ') + '.' + (muestrasCarpeta.length > 1 ? ` Muestra puesta: ${elegida.m.nombre} (${elegida.como}); se cambia en "Escaneo y muestra".` : ''), true);
  // con indicación: si el diseño todavía no tiene elementos, se ofrece aplicarla (si ya tiene, se avisa nomás)
  if (indicacion) {
    if (!elegidos.length) await probarIndicacion(indicacion);
    else mensaje(partes.join(' · ') + `. Hay una indicación del doctor (${indicacion.name}); el diseño ya tiene elementos: para usarla, ábrala con "Abrir diseño o indicación…".`, true);
  }
}
// ---- Carpeta del paciente recordada por proyecto (Ernesto, 2026-11-19: al cerrar o recargar y volver a abrir el
// proyecto desaparecían el escaneo y la muestra) ----
// Con Chrome/Edge se elige la carpeta con showDirectoryPicker y el navegador guarda el acceso (IndexedDB, en esta PC):
// no se copia ningún archivo del paciente. Al abrir el proyecto se vuelve a leer la carpeta; si el navegador pide
// permiso de nuevo, aparece "Volver a abrir la carpeta de …" (un clic).
const BD_PAC = 'plantillas-lima-blue', T_PAC = 'ajustes';
function bdPac() {
  return new Promise((ok, mal) => { const r = indexedDB.open(BD_PAC, 1); r.onupgradeneeded = () => r.result.createObjectStore(T_PAC); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
}
async function carpetaPacienteGuardada(clave) {
  try { const b = await bdPac(); return await new Promise(ok => { const r = b.transaction(T_PAC).objectStore(T_PAC).get('paciente:' + clave); r.onsuccess = () => ok(r.result ?? null); r.onerror = () => ok(null); }); } catch { return null; }
}
async function guardarCarpetaPaciente(clave, h) {
  try { const b = await bdPac(); await new Promise(ok => { const t = b.transaction(T_PAC, 'readwrite'); t.objectStore(T_PAC).put(h, 'paciente:' + clave); t.oncomplete = ok; t.onerror = ok; }); } catch { /* sin almacenamiento */ }
}
// archivos de la carpeta (solo los de adentro, sin subcarpetas), con su ruta como los de <input webkitdirectory>
async function archivosDeCarpeta(h) {
  const fs = [];
  for await (const [n, e] of h.entries()) if (e.kind === 'file') { const f = await e.getFile(); Object.defineProperty(f, 'webkitRelativePath', { value: h.name + '/' + n }); fs.push(f); }
  return fs;
}
// elegir la carpeta del paciente: { archivos, handle } (handle null si el navegador no deja recordarla) o null
async function elegirCarpetaPaciente() {
  if (!window.showDirectoryPicker) return null;
  try { const h = await window.showDirectoryPicker({ id: 'paciente', mode: 'read' }); return { archivos: await archivosDeCarpeta(h), handle: h }; }
  catch (e) { if (e.name === 'AbortError') return { cancelado: true }; return null; }
}
async function abrirCarpetaRecordando(archivos, handle) {
  // auditoría 2026-11-19: la carpeta vacía no hacía nada y sin aviso
  if (!archivos?.length) { mensaje('La carpeta elegida está vacía: no hay escaneo ni muestras.', false); return; }
  // auditoría 2026-11-19: la clave se toma ANTES de cargar (si se cambiaba de proyecto mientras cargaba, quedaba
  // recordada en el otro proyecto)
  const clave = claveArchivos;
  await abrirCarpeta(archivos);
  if (handle && clave) { await guardarCarpetaPaciente(clave, handle); if (claveArchivos === clave) $('reabrirCarpeta').hidden = true; }
}
// proyecto eliminado: se olvidan el acceso a la carpeta del paciente y su escaneo en memoria (auditoría 2026-11-19)
// Paciente renombrado en Inicio (2026-12-07): el escaneo en memoria y la carpeta del paciente recordada pasan a la
// clave nueva del diseño; si ese diseño está abierto, su nombre en pantalla cambia (y se guarda con el nuevo)
async function renombrarProyecto(vieja, nueva, nombre) {
  if (archivosAbiertos.has(vieja)) { archivosAbiertos.set(nueva, archivosAbiertos.get(vieja)); archivosAbiertos.delete(vieja); }
  try {
    const b = await bdPac();
    const v = await new Promise(ok => { const r = b.transaction(T_PAC).objectStore(T_PAC).get('paciente:' + vieja); r.onsuccess = () => ok(r.result ?? null); r.onerror = () => ok(null); });
    if (v) await new Promise(ok => { const t = b.transaction(T_PAC, 'readwrite'), s = t.objectStore(T_PAC); s.put(v, 'paciente:' + nueva); s.delete('paciente:' + vieja); t.oncomplete = ok; t.onerror = ok; });
  } catch { /* sin almacenamiento */ }
  if (claveArchivos === vieja) { claveArchivos = nueva; $('paciente').value = nombre; pedir(); }
}
async function olvidarProyecto(clave) {
  archivosAbiertos.delete(clave);
  try { const b = await bdPac(); await new Promise(ok => { const t = b.transaction(T_PAC, 'readwrite'); t.objectStore(T_PAC).delete('paciente:' + clave); t.oncomplete = ok; t.onerror = ok; }); } catch { /* sin almacenamiento */ }
}
// al abrir un proyecto sin el escaneo en memoria: se vuelve a leer su carpeta (o se ofrece el botón)
async function reabrirCarpetaGuardada(clave) {
  $('reabrirCarpeta').hidden = true;
  const h = clave && await carpetaPacienteGuardada(clave); if (!h || claveArchivos !== clave) return;
  let permiso = 'denied'; try { permiso = await h.queryPermission({ mode: 'read' }); } catch { /* handle viejo */ }
  // auditoría 2026-11-19: si mientras se leía la carpeta se abrió otro proyecto, no se carga en ese
  if (permiso === 'granted') { try { const fs = await archivosDeCarpeta(h); if (claveArchivos !== clave) return; await abrirCarpeta(fs); return; } catch { /* la carpeta ya no está */ } }
  if (claveArchivos !== clave) return;
  const b = $('reabrirCarpeta'); b.textContent = `Volver a abrir la carpeta "${h.name}"`; b.hidden = false;
  b.onclick = async () => {
    try {
      if ((await h.requestPermission({ mode: 'read' })) !== 'granted') return;
      const fs = await archivosDeCarpeta(h); if (claveArchivos !== clave) return;
      b.hidden = true; await abrirCarpeta(fs);
    } catch (e) { mensaje('No se pudo abrir la carpeta (¿se movió o se borró?): ' + e.message, false); }
  };
  mensaje(`Para ver el escaneo y la muestra, use "Volver a abrir la carpeta" en Paciente (el navegador pide permiso).`);
}
$('abrirCarpeta').addEventListener('click', async () => {
  const r = await elegirCarpetaPaciente();
  if (r?.cancelado) return;
  if (r?.archivos) await abrirCarpetaRecordando(r.archivos, r.handle); else if (!r) $('archivoCarpeta').click();   // vacía: avisa
});
$('archivoCarpeta').addEventListener('change', async ev => {
  const fs = [...ev.target.files]; ev.target.value = '';
  if (fs.length) await abrirCarpeta(fs);
});
// pie de la muestra: lo reconoce el programa por la curva del arco; si se equivoca, se cambia a mano
const ladoMuestra = () => $('muestraLado').value || muestra?.a.lado;
$('muestraBorde').addEventListener('change', () => {
  if (contornoActual && muestra && contornoActual.archivo === muestra.nombre) usarContornoMuestra(true);
  else pedir();   // sin la forma de la muestra igual se guarda la elección (16/12)
});
$('muestraLado').addEventListener('change', () => {
  // si la plantilla ya tiene la forma de esta muestra, se vuelve a tomar con el lado nuevo
  if (contornoActual && muestra && contornoActual.archivo === muestra.nombre) usarContornoMuestra(true); else visor?.pedir();
});

// Plantilla con la forma de la muestra: el borde es el contorno de la muestra (solo se suaviza el temblor del
// trazo) y la copa, el arco y el antepié son los de la horma del producto, repartidos en ese contorno. El largo
// y el ancho quedan iguales a la muestra (se pueden cambiar: la forma se estira).
function usarContornoMuestra(silencio) {
  if (!muestra) return;
  const esp = ladoMuestra() === muestra.a.lado ? 1 : -1;   // el contorno viene como pie izquierdo
  const borde = $('muestraBorde').value;
  const limpio = contornoProlijo(muestra.a.contorno.map(([x, y]) => [esp * x, y]), borde);
  contornoActual = { archivo: muestra.nombre, borde, puntos: contornoParaReceta(limpio) };
  const h = hormaDe(hormaId(), contornoActual), largo = Math.round(h.largo * 10) / 10, ancho = Math.round(h.ancho * 10) / 10;
  ponerMedidaDesde('muestra');
  $('largo').value = largo; $('talla').value = tallaDeLargo(largo); pintarNotaLargo();
  escalaTalon = null; talonPedido = null; $('anchoTalonAuto').checked = true; $('anchoAuto').checked = false; $('ancho').value = ancho;
  pintarContorno();
  if (!silencio) mensaje(`Plantilla con la forma de la muestra: largo ${f1(largo)} mm, ancho ${f1(ancho)} mm. La copa, el arco y el antepié son los del producto.`);
  pedir();
}
// los diseños de antes del 28/12 guardaron "línea de corte editada"
function nombreContorno(c) { return String(c.archivo ?? '').replace('línea de corte editada', 'contorno editado'); }
function pintarContorno() {
  $('estadoContorno').hidden = !contornoActual && !alturaBordeActual;
  $('nombreContorno').textContent = [contornoActual && nombreContorno(contornoActual) +
    ({ fiel: ' (tal cual)', prolijo: ' (borde limpio)', muy: ' (borde muy limpio)' }[contornoActual.borde] ?? ''),
    alturaBordeActual && 'altura del borde editada'].filter(Boolean).join(' + ');
}
$('contornoMuestra').addEventListener('click', () => usarContornoMuestra(false));

// ---- Un diseño por cada muestra de la carpeta (Ernesto, 2026-12-02: un paciente con botas, urbanas y tacos) ----
// calzado que dice el nombre del archivo: lo que queda sin el nombre del paciente ("…BOTAS.pdf" → "Botas")
function calzadoDeMuestra(nombre) {
  const pac = new Set(sinTildes($('paciente').value).split(/[^a-z0-9]+/).filter(Boolean));
  const fuera = new Set(['muestra', 'muestras', 'de', 'del', 'la', 'el', 'para', 'pdf', 'png']);
  return nombre.replace(/\.(pdf|png)$/i, '').replace(/_\d+dpi$/i, '').split(/[\s_-]+/)
    .filter(w => w && !pac.has(sinTildes(w)) && !fuera.has(sinTildes(w)) && !/^\d+dpi$/i.test(w))
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ').slice(0, 60);
}
// receta igual al diseño abierto pero con otra muestra; si este usa la forma de su muestra, la copia toma la forma
// de la suya (mismo borde), con su largo y ancho
function recetaConMuestra(base, m) {
  const r = { ...JSON.parse(JSON.stringify(base)), muestra: m.nombre };
  if (contornoActual && muestra && contornoActual.archivo === muestra.nombre) {
    const borde = contornoActual.borde, contorno = { archivo: m.nombre, borde, puntos: contornoParaReceta(contornoProlijo(m.a.contorno.map(p => [...p]), borde)) };
    const h = hormaDe(hormaId(), contorno), largo = Math.round(h.largo * 10) / 10, t = tallaDeLargo(largo);
    Object.assign(r, { contorno, alturaBorde: null, medidaDesde: 'muestra', largo, talla: t === 'otra' ? null : t, ancho: Math.round(h.ancho * 10) / 10, escalaTalon: null });
  } else { r.contorno = null; r.alturaBorde = null; }
  return r;
}
$('disenoPorMuestra').addEventListener('click', async () => {
  const p = inicio?.proyecto?.(), otras = muestrasCarpeta.filter(m => m !== muestra);
  if (!p || !muestra || !otras.length) return;
  const lista = otras.map(m => ({ m, tipoCalzado: calzadoDeMuestra(m.nombre) }));
  const calzadoEste = p.datos.tipoCalzado || calzadoDeMuestra(muestra.nombre);
  const conForma = contornoActual && contornoActual.archivo === muestra.nombre;
  if (!confirm(`Este diseño queda con la muestra ${muestra.nombre}${calzadoEste ? ` (calzado "${calzadoEste}")` : ''}.\n\n` +
    `Se crean ${lista.length} diseño${lista.length > 1 ? 's' : ''} más de ${p.datos.paciente}, iguales a este (elementos, arco, material), cada uno con su muestra:\n` +
    lista.map(x => `• ${x.m.nombre} → calzado "${x.tipoCalzado || '—'}"`).join('\n') +
    `\n\n${conForma ? 'Cada uno toma la forma de su muestra.' : 'La forma de la muestra se pone en cada uno con "Plantilla con la forma de la muestra".'} El tipo de calzado se cambia en Inicio. ¿Crearlos?`)) return;
  const base = diseno();
  try {
    if (!p.datos.tipoCalzado && calzadoEste) { await inicio.ponerTipoCalzado(calzadoEste); pintarCalzado(); }
    const claves = await inicio.agregarDisenos(lista.map(x => ({ receta: recetaConMuestra(base, x.m), tipoCalzado: x.tipoCalzado })));
    // el escaneo y las muestras ya leídos quedan en memoria para esos diseños, y también la carpeta del paciente
    const h = claveArchivos ? await carpetaPacienteGuardada(claveArchivos) : null;
    claves.forEach((k, i) => {
      archivosAbiertos.set(k, { izq: escaneos.izq, der: escaneos.der, muestra: lista[i].m, muestrasCarpeta: [...muestrasCarpeta], muestrasNoLeidas: [...muestrasNoLeidas], verEscaneo: $('verEscaneo').checked });
      if (h) guardarCarpetaPaciente(k, h);
    });
    mensaje(`Listo: ${claves.length} diseño${claves.length > 1 ? 's' : ''} más de ${p.datos.paciente} (${lista.map(x => x.tipoCalzado || x.m.nombre).join(', ')}). Están en Inicio, en la lista de diseños del paciente.`);
  } catch (e) { mensaje('No se crearon los diseños: ' + e.message, false); }
});
$('quitarContorno').addEventListener('click', () => {
  contornoActual = null; alturaBordeActual = null; pintarContorno();
  mensaje('La plantilla vuelve a la forma de la horma del producto (el largo y el ancho no cambian).'); pedir();
});
$('abrirMuestra').addEventListener('click', () => $('archivoMuestra').click());
$('archivoMuestra').addEventListener('change', async ev => { if (ev.target.files[0]) await cargarMuestra(ev.target.files[0]); ev.target.value = ''; });
for (const id of ['muestraX', 'muestraY', 'muestraGiro']) $(id).addEventListener('input', () => visor?.pedir());
for (const id of ['verMuestra', 'muestraEspejo']) $(id).addEventListener('change', () => { pintarVerMuestra(); visor?.pedir(); });
// botón "👁 Muestra" en la barra de vistas (Ernesto, 2026-11-13): ocultar o mostrar la muestra sin bajar a la sección;
// va junto con la casilla "Mostrar debajo" y solo aparece cuando hay una muestra abierta
function pintarVerMuestra() {
  const b = $('verMuestraBarra'), si = $('verMuestra').checked;
  b.hidden = !muestra; b.classList.toggle('activo', si); b.setAttribute('aria-pressed', String(si));
}
$('verMuestraBarra').addEventListener('click', () => {
  $('verMuestra').checked = !$('verMuestra').checked; pintarVerMuestra(); visor?.pedir();
});
$('aplicarMuestra').addEventListener('click', () => {
  if (!muestra) return;
  const largo = Math.round(muestra.a.largo * 2) / 2, ancho = Math.round(muestra.a.ancho * 2) / 2;
  ponerMedidaDesde('muestra');
  $('largo').value = largo; $('talla').value = tallaDeLargo(largo); pintarNotaLargo();
  escalaTalon = null; talonPedido = null; $('anchoTalonAuto').checked = true; $('anchoAuto').checked = false; $('ancho').value = ancho;
  mensaje(`De la muestra: largo ${f1(largo)} mm y ancho ${f1(ancho)} mm.`); pedir();
});
function dibujarMuestra() {
  const cv = $('lienzoMuestra'), dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
  if ($('verMuestraBarra').hidden === !!muestra) pintarVerMuestra();   // se abrió o se cerró una muestra
  // solo mirando desde arriba: la imagen es plana y en otras vistas no coincidiría
  if (!muestra || !$('verMuestra').checked || !visor || visor.camara().elev < 70) return;
  const a = muestra.a, W = muestra.bmp.width, H = muestra.bmp.height;
  // con el lado cambiado a mano, la imagen se dibuja en espejo respecto de lo que se reconoció
  const voltear = ladoMuestra() !== a.lado;
  for (const v of enVista) {
    const espejo = (v.pie !== a.lado) !== voltear;
    if (espejo && !$('muestraEspejo').checked) continue;
    const sx = espejo ? -1 : 1, S1 = [sx * a.centro(0.15), 0.15 * a.largo], S2 = [sx * a.centro(0.7), 0.7 * a.largo];
    const I1 = centroPlantilla(v.g, 0.15), I2 = centroPlantilla(v.g, 0.7);
    // correr y girar a mano: positivo = hacia el lado interno de cada pie (en el derecho es hacia -X)
    const haciaInterno = v.pie === 'izq' ? 1 : -1;
    const giro = Math.atan2(I2[0] - I1[0], I2[1] - I1[1]) - Math.atan2(S2[0] - S1[0], S2[1] - S1[1]) + haciaInterno * (num('muestraGiro') || 0) * Math.PI / 180;
    const cg = Math.cos(giro), sg = Math.sin(giro), dx = haciaInterno * (num('muestraX') || 0), dy = num('muestraY') || 0;
    const aMundo = (px, py) => {
      const [x0, y0] = a.aOrientado(px, py), x = sx * x0 - S1[0], y = y0 - S1[1];
      return [x * cg + y * sg + I1[0] + v.ox + dx, -x * sg + y * cg + S1[1] + dy, 0];
    };
    const p0 = visor.proyectar(aMundo(0, 0)), p1 = visor.proyectar(aMundo(W, 0)), p2 = visor.proyectar(aMundo(0, H));
    if (!p0 || !p1 || !p2) continue;
    c.setTransform(dpr * (p1.x - p0.x) / W, dpr * (p1.y - p0.y) / W, dpr * (p2.x - p0.x) / H, dpr * (p2.y - p0.y) / H, dpr * p0.x, dpr * p0.y);
    c.globalAlpha = 0.9; c.drawImage(muestra.bmp, 0, 0); c.globalAlpha = 1;
    // el contorno que encontró el programa, en rojo fino (para ver si siguió bien el trazo)
    if (muestra.contornoPx?.length) {
      c.strokeStyle = 'rgba(220,30,30,0.85)'; c.lineWidth = muestra.ppmm * 0.5; c.beginPath();
      muestra.contornoPx.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.stroke();
    }
  }
}

let espera = null, cambioPies = false;
function pedir() { clearTimeout(espera); espera = setTimeout(() => { espera = null; actualizar(); }, 50); }

// ---- Medir alturas ----
// Cada medida guarda el pie y el punto (x, y) en ese pie; la altura se vuelve a leer en cada cambio del diseño,
// así el número sigue a la cuña mientras se ajusta.
let enVista = [], medidasTomadas = [], midiendo = false, cortando = false, corte = null;
// Regla (Ernesto, 2026-11-13): dos clics = distancia entre esos puntos. Los puntos van en coordenadas del visor
// (sobre la plantilla o, si el clic no la toca, sobre el piso, donde está la muestra).
let reglando = false, reglas = [], cursorRegla = null;
// Punto de la regla en un píxel. Con Mayús (como en LutraCAD) la línea queda recta en la vista que se mira:
// horizontal o vertical en la pantalla desde el primer punto, la que esté más cerca del ratón.
function rectaRegla(px, py, recta) {
  const ult = reglas[reglas.length - 1], A = ult && !ult.b ? visor.proyectar(ult.a) : null;
  if (recta && A) { if (Math.abs(px - A.x) >= Math.abs(py - A.y)) py = A.y; else px = A.x; }
  return [px, py];
}
function puntoRegla(px, py, recta) {
  [px, py] = rectaRegla(px, py, recta);
  const p = puntoDelClic(px, py);
  if (p) return [p.x + enVista.find(e => e.pie === p.pie).ox, p.y, p.z];
  // fuera de la plantilla: mirando desde arriba, el punto del piso (z = 0, donde está la muestra); mirando de costado
  // (2026-11-25, Ernesto: "¿por qué desaparece la regla cuando apunto al vacío?") el rayo casi no baja y no toca el
  // piso: ahí el punto va en el plano de la pantalla que pasa por el primer punto (o por el centro, si es el primero)
  const { o, d } = visor.rayo(px, py), ld = Math.hypot(...d) || 1;
  if (Math.abs(d[2]) / ld > 0.5) {
    const t = -o[2] / d[2]; if (t > 0) return [o[0] + t * d[0], o[1] + t * d[1], 0];
  }
  const ult = reglas[reglas.length - 1], M = ult && !ult.b ? ult.a : [0, 0, 0];
  const t = ((M[0] - o[0]) * d[0] + (M[1] - o[1]) * d[1] + (M[2] - o[2]) * d[2]) / (ld * ld);
  return o.map((v, i) => v + t * d[i]);
}

// Punto de la cara de arriba en (x, y) de un pie: altura, base y lo que suman los elementos.
function leerPunto(g, px, py) {
  const { ns, nr, x, y, z, zb, he } = g;
  for (let i = 0; i < ns; i++) {
    const j = (i + 1) % ns;
    for (let k = 0; k < nr - 1; k++) {
      const a = i * nr + k, b = j * nr + k, c = j * nr + k + 1, d = i * nr + k + 1;
      for (const [p, q, r] of [[a, b, c], [a, c, d]]) {
        const den = (y[q] - y[r]) * (x[p] - x[r]) + (x[r] - x[q]) * (y[p] - y[r]);
        if (Math.abs(den) < 1e-12) continue;
        const w0 = ((y[q] - y[r]) * (px - x[r]) + (x[r] - x[q]) * (py - y[r])) / den;
        const w1 = ((y[r] - y[p]) * (px - x[r]) + (x[p] - x[r]) * (py - y[r])) / den, w2 = 1 - w0 - w1;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        const mix = A => w0 * A[p] + w1 * A[q] + w2 * A[r];
        return { z: mix(z), zb: mix(zb), he: mix(he) };
      }
    }
  }
  return null;
}

// Grilla de 0,5 mm de la cara de arriba de un pie (altura, base y elemento), para leer muchos puntos rápido
// (vista de corte). Se arma una vez por diseño y queda guardada en el pie.
function grillaDe(g) {
  if (g._grilla) return g._grilla;
  const { ns, nr, x, y, z, zb, he } = g, paso = 0.5;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let q = 0; q < x.length; q++) { x0 = Math.min(x0, x[q]); x1 = Math.max(x1, x[q]); y0 = Math.min(y0, y[q]); y1 = Math.max(y1, y[q]); }
  const nx = Math.ceil((x1 - x0) / paso) + 1, ny = Math.ceil((y1 - y0) / paso) + 1, n = nx * ny;
  const Z = new Float32Array(n).fill(NaN), ZB = new Float32Array(n), HE = new Float32Array(n);
  for (let i = 0; i < ns; i++) {
    const j = (i + 1) % ns;
    for (let k = 0; k < nr - 1; k++) {
      const a = i * nr + k, b = j * nr + k, c = j * nr + k + 1, d = i * nr + k + 1;
      for (const [p, q, r] of [[a, b, c], [a, c, d]]) {
        const den = (y[q] - y[r]) * (x[p] - x[r]) + (x[r] - x[q]) * (y[p] - y[r]); if (Math.abs(den) < 1e-12) continue;
        const ia = Math.max(0, Math.floor((Math.min(x[p], x[q], x[r]) - x0) / paso)), ib = Math.min(nx - 1, Math.ceil((Math.max(x[p], x[q], x[r]) - x0) / paso));
        const ja = Math.max(0, Math.floor((Math.min(y[p], y[q], y[r]) - y0) / paso)), jb = Math.min(ny - 1, Math.ceil((Math.max(y[p], y[q], y[r]) - y0) / paso));
        for (let ii = ia; ii <= ib; ii++) for (let jj = ja; jj <= jb; jj++) {
          const px = x0 + ii * paso, py = y0 + jj * paso;
          const w0 = ((y[q] - y[r]) * (px - x[r]) + (x[r] - x[q]) * (py - y[r])) / den;
          const w1 = ((y[r] - y[p]) * (px - x[r]) + (x[p] - x[r]) * (py - y[r])) / den, w2 = 1 - w0 - w1;
          if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
          const s = jj * nx + ii;
          Z[s] = w0 * z[p] + w1 * z[q] + w2 * z[r]; ZB[s] = w0 * zb[p] + w1 * zb[q] + w2 * zb[r]; HE[s] = w0 * he[p] + w1 * he[q] + w2 * he[r];
        }
      }
    }
  }
  const leer = (px, py) => {
    const ii = Math.round((px - x0) / paso), jj = Math.round((py - y0) / paso);
    if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) return null;
    const s = jj * nx + ii; return Number.isNaN(Z[s]) ? null : { z: Z[s], zb: ZB[s], he: HE[s] };
  };
  g._grilla = { leer, x0, x1, y0, y1 };
  return g._grilla;
}

// Clic en el visor: punto de la cara de arriba que toca el rayo (el más cercano a la cámara). Se avanza por el
// rayo sobre la grilla de alturas de cada pie hasta pasar por debajo de la superficie y se afina el cruce.
function puntoDelClic(px, py) {
  const { o, d } = visor.rayo(px, py);
  let mejor = null;
  for (const v of enVista) {
    const G = grillaDe(v.g); let zMax = 0; for (const zz of v.g.z) if (zz > zMax) zMax = zz;
    // tramo del rayo dentro de la caja del pie
    let t0 = 0, t1 = Infinity;
    const caja = [[G.x0 + v.ox, G.x1 + v.ox], [G.y0, G.y1], [-1, zMax + 1]];
    for (let k = 0; k < 3; k++) {
      if (Math.abs(d[k]) < 1e-9) { if (o[k] < caja[k][0] || o[k] > caja[k][1]) { t1 = -1; break; } continue; }
      let a = (caja[k][0] - o[k]) / d[k], b = (caja[k][1] - o[k]) / d[k]; if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
    if (!(t1 > t0)) continue;
    const debajo = t => { const p = G.leer(o[0] + t * d[0] - v.ox, o[1] + t * d[1]); return p && o[2] + t * d[2] <= p.z ? p : null; };
    let antes = t0;
    for (let t = t0; t <= t1; t += 0.4) {
      if (!debajo(t)) { antes = t; continue; }
      let a = antes, b = t;
      for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (debajo(m)) b = m; else a = m; }
      if (!mejor || b < mejor.t) mejor = { t: b, pie: v.pie, x: o[0] + b * d[0] - v.ox, y: o[1] + b * d[1], z: o[2] + b * d[2] };
      break;
    }
  }
  return mejor;
}
// Versión anterior (triángulo por triángulo): más lenta, queda para comparar desde la consola.
function puntoDelClicExacto(px, py) {
  const { o, d } = visor.rayo(px, py);
  let mejor = null;
  for (const v of enVista) {
    const { ns, nr, x, y, z } = v.g;
    for (let i = 0; i < ns; i++) {
      const j = (i + 1) % ns;
      for (let k = 0; k < nr - 1; k++) {
        const a = i * nr + k, b = j * nr + k, c = j * nr + k + 1, e = i * nr + k + 1;
        for (const [p, q, r] of [[a, b, c], [a, c, e]]) {
          const P = [x[p] + v.ox, y[p], z[p]], Q = [x[q] + v.ox, y[q], z[q]], R = [x[r] + v.ox, y[r], z[r]];
          const e1 = Q.map((t, n) => t - P[n]), e2 = R.map((t, n) => t - P[n]);
          const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
          const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (Math.abs(det) < 1e-9) continue;
          const s = o.map((t, n) => t - P[n]), u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det; if (u < 0 || u > 1) continue;
          const qv = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
          const w = (d[0] * qv[0] + d[1] * qv[1] + d[2] * qv[2]) / det; if (w < 0 || u + w > 1) continue;
          const t = (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) / det;
          if (t > 0 && (!mejor || t < mejor.t)) mejor = { t, pie: v.pie, x: o[0] + t * d[0] - v.ox, y: o[1] + t * d[1], z: o[2] + t * d[2] };
        }
      }
    }
  }
  return mejor;
}

// ---- Vista de corte ----
// Perfil de la plantilla por el punto elegido: a lo ancho (transversal) y a lo largo (longitudinal). Gris = la
// plantilla (de la base a la cara de arriba), naranja = lo que suman los elementos. El escaneo NO se dibuja (Ernesto,
// 2026-12-16: el corte es solo para ver el diseño de la plantilla). La altura se agranda (×k, se indica) para que se lea; las distancias son en mm reales.
const COLOR_TRANS = '#1d1d1f', COLOR_LONG = '#007aff';
function perfilesCorte(v) {
  const G = grillaDe(v.g), al = null, trans = [], long = [];   // sin el pie del escaneo (ver arriba)
  for (let x = G.x0; x <= G.x1; x += 0.5) { const p = G.leer(x, corte.y); if (p) trans.push({ s: x, ...p, pie: al?.altura(x, corte.y) ?? null }); }
  for (let y = G.y0; y <= G.y1; y += 0.5) { const p = G.leer(corte.x, y); if (p) long.push({ s: y, ...p, pie: al?.altura(corte.x, y) ?? null }); }
  return { trans, long };
}
function dibujarCorte() {
  const v = corte && enVista.find(e => e.pie === corte.pie);
  if (!v) { $('panelCorte').hidden = true; return; }
  const cv = $('graficoCorte'), dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const { trans, long } = perfilesCorte(v), pt = grillaDe(v.g).leer(corte.x, corte.y);
  const medialDerecha = v.pie === 'izq';   // pie izquierdo: lado interno hacia +X
  const lado = v.pie === 'izq' ? 'izquierdo' : 'derecho';
  const graf = (datos, x0, ancho, titulo, color, marca, extremos) => {
    if (datos.length < 2) return;
    // si el título choca con los botones "A lo ancho / A lo largo" (pantalla angosta), va en la línea de abajo
    c.font = '600 12px system-ui, sans-serif';
    const yTit = 34 + c.measureText(titulo).width + 110 > ancho - 240 ? 44 : 16;
    const m = { l: 34, r: 12, t: yTit + 10, b: 22 }, gw = ancho - m.l - m.r, gh = H - m.t - m.b;
    const s0 = datos[0].s, s1 = datos[datos.length - 1].s, zMax = Math.max(...datos.map(d => Math.max(d.z, d.pie ?? 0))) + 1;
    // 2026-11-24 (Ernesto: "no puedo ver por completo esa vista"): en proporción real, con el ancho entero, una copa
    // alta con cuña no entraba de alto y se cortaba arriba. Si no entra, el gráfico se achica de ancho (sigue en
    // proporción real) y queda centrado.
    // 2026-12-16 (Ernesto: "lo veo muy abultado"): por defecto en proporción real; "Agrandar alto" vuelve al alto ×k
    const pxmm = Math.min(gw / (s1 - s0), gh / zMax), k = corteAgrandar ? Math.max(1, Math.min(8, Math.floor(gh / (zMax * pxmm)))) : 1;
    const dx = (gw - (s1 - s0) * pxmm) / 2;
    const X = s => x0 + m.l + dx + (s - s0) * pxmm, Y = z => m.t + gh - z * pxmm * k;
    c.font = '600 12px system-ui, sans-serif'; c.fillStyle = '#1c2430'; c.fillText(titulo, x0 + m.l, yTit);
    const finTitulo = x0 + m.l + c.measureText(titulo).width;
    c.font = '11px system-ui, sans-serif'; c.fillStyle = '#5d6878'; c.fillText(k > 1 ? `· alto ×${k}` : '· proporción real', finTitulo + 8, yTit);
    // rejilla de alturas cada 5 mm
    c.strokeStyle = '#e3e7ec'; c.lineWidth = 1;
    for (let z = 0; z <= zMax; z += 5) { c.beginPath(); c.moveTo(X(s0), Y(z)); c.lineTo(X(s1), Y(z)); c.stroke(); c.fillText(`${z}`, X(s0) - 26, Y(z) + 4); }
    // plantilla
    c.beginPath(); datos.forEach((d, i) => (i ? c.lineTo(X(d.s), Y(d.z)) : c.moveTo(X(d.s), Y(d.z))));
    for (let i = datos.length - 1; i >= 0; i--) c.lineTo(X(datos[i].s), Y(datos[i].zb));
    c.closePath(); c.fillStyle = '#ddd8cf'; c.fill();
    // elementos
    c.beginPath(); datos.forEach((d, i) => (i ? c.lineTo(X(d.s), Y(d.z)) : c.moveTo(X(d.s), Y(d.z))));
    for (let i = datos.length - 1; i >= 0; i--) c.lineTo(X(datos[i].s), Y(datos[i].z - datos[i].he));
    c.closePath(); c.fillStyle = 'rgba(224,138,46,.75)'; c.fill();
    c.beginPath(); datos.forEach((d, i) => (i ? c.lineTo(X(d.s), Y(d.z)) : c.moveTo(X(d.s), Y(d.z)))); c.strokeStyle = '#1c2430'; c.lineWidth = 1.5; c.stroke();
    // pie del escaneo
    if (datos.some(d => d.pie != null)) {
      c.setLineDash([5, 4]); c.strokeStyle = '#3d6fd0'; c.lineWidth = 1.5; c.beginPath(); let abierto = false;
      for (const d of datos) { if (d.pie == null) { abierto = false; continue; } if (abierto) c.lineTo(X(d.s), Y(d.pie)); else { c.moveTo(X(d.s), Y(d.pie)); abierto = true; } }
      c.stroke(); c.setLineDash([]);
    }
    // punto elegido
    if (pt) {
      c.strokeStyle = color; c.lineWidth = 1; c.beginPath(); c.moveTo(X(marca), Y(0)); c.lineTo(X(marca), Y(pt.z) - 6); c.stroke();
      c.fillStyle = color; c.beginPath(); c.arc(X(marca), Y(pt.z), 3.5, 0, 7); c.fill();
      c.font = '600 12px system-ui, sans-serif'; const t = `${f1(pt.z)} mm`; c.fillText(t, Math.min(X(marca) + 6, x0 + ancho - m.r - c.measureText(t).width), Y(pt.z) - 8);
    }
    c.font = '11px system-ui, sans-serif'; c.fillStyle = '#5d6878';
    c.fillText(extremos[0], X(s0), H - 6); const t1 = extremos[1]; c.fillText(t1, X(s1) - c.measureText(t1).width, H - 6);
  };
  // un solo perfil a la vez, con todo el ancho del panel (Ernesto, 2026-11-22)
  if (vistaCorte === 'largo') graf(long, 0, W, `A lo largo (pie ${lado}), por el punto elegido`, COLOR_LONG, corte.y, ['talón', 'dedos']);
  else graf(trans, 0, W, `A lo ancho (pie ${lado}), a ${Math.round(corte.y)} mm del talón`, COLOR_TRANS, corte.x,
            medialDerecha ? ['externo', 'interno'] : ['interno', 'externo']);
}
let vistaCorte = 'ancho';
try { if (localStorage.getItem('vistaCorte') === 'largo') vistaCorte = 'largo'; } catch {}
const marcarVistaCorte = () => $('vistaCorte').querySelectorAll('button').forEach(b => b.classList.toggle('activo', b.dataset.vista === vistaCorte));
marcarVistaCorte();
$('vistaCorte').addEventListener('click', e => {
  const b = e.target.closest('button[data-vista]'); if (!b) return;
  vistaCorte = b.dataset.vista; try { localStorage.setItem('vistaCorte', vistaCorte); } catch {}
  marcarVistaCorte(); dibujarCorte(); visor?.pedir();
});
let corteAgrandar = false;
try { corteAgrandar = localStorage.getItem('corteAgrandar') === 'si'; } catch {}
const marcarAltoCorte = () => { const b = $('altoCorte'); b.classList.toggle('activo', corteAgrandar); b.setAttribute('aria-pressed', String(corteAgrandar)); };
marcarAltoCorte();
$('altoCorte').addEventListener('click', () => {
  corteAgrandar = !corteAgrandar; try { localStorage.setItem('corteAgrandar', corteAgrandar ? 'si' : 'no'); } catch {}
  marcarAltoCorte(); dibujarCorte();
});
$('cerrarCorte').addEventListener('click', () => { corte = null; $('panelCorte').hidden = true; visor?.pedir(); });

const capa = $('capa');
function dibujarCapa() {
  const dpr = window.devicePixelRatio || 1, w = capa.clientWidth, h = capa.clientHeight;
  if (capa.width !== Math.round(w * dpr) || capa.height !== Math.round(h * dpr)) { capa.width = Math.round(w * dpr); capa.height = Math.round(h * dpr); }
  const c = capa.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
  // líneas del corte sobre la plantilla
  const vc = corte && enVista.find(e => e.pie === corte.pie);
  if (vc) {
    const G = grillaDe(vc.g);
    for (const [color, puntos] of [vistaCorte === 'largo' ? [COLOR_LONG, s => [corte.x, s]] : [COLOR_TRANS, s => [s, corte.y]]]) {
      const [a, b] = color === COLOR_TRANS ? [G.x0, G.x1] : [G.y0, G.y1];
      c.strokeStyle = color; c.lineWidth = 2; c.beginPath(); let abierto = false;
      for (let s = a; s <= b; s += 1.5) {
        const [px, py] = puntos(s), p = G.leer(px, py);
        if (!p) { abierto = false; continue; }
        const q = visor.proyectar([px + vc.ox, py, p.z + 0.2]); if (!q?.visible) continue;
        if (abierto) c.lineTo(q.x, q.y); else { c.moveTo(q.x, q.y); abierto = true; }
      }
      c.stroke();
    }
  }
  // rectángulo de "Borrar" del escaneo mientras se arrastra
  if (rectBorrar) {
    const { x0, y0, x1, y1 } = rectBorrar;
    c.save(); c.fillStyle = 'rgba(179,38,30,.12)'; c.strokeStyle = '#b3261e'; c.lineWidth = 1.5; c.setLineDash([5, 4]);
    c.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    c.strokeRect(Math.min(x0, x1) + 0.5, Math.min(y0, y1) + 0.5, Math.abs(x1 - x0), Math.abs(y1 - y0)); c.restore();
  }
  // con la regla prendida: cruz de guía de lado a lado de la vista por el ratón (como LutraCAD)
  if (reglando && cursorRegla) {
    c.strokeStyle = 'rgba(40,60,90,.45)'; c.lineWidth = 1; c.beginPath();
    c.moveTo(0, cursorRegla.sy + 0.5); c.lineTo(w, cursorRegla.sy + 0.5); c.moveTo(cursorRegla.sx + 0.5, 0); c.lineTo(cursorRegla.sx + 0.5, h); c.stroke();
  }
  // reglas como cota de LutraCAD: los dos puntos medidos, líneas de referencia finas hasta la línea de la cota (que
  // se corre a un lado arrastrándola, para no tapar la plantilla) y el valor escrito a lo largo de la línea
  const VERDE = '#12963a';
  for (const rg of reglas) {
    // la regla a medio poner sigue al ratón hasta el segundo clic
    const fin = rg.b ?? (reglando && rg === reglas[reglas.length - 1] ? cursorRegla?.w : null);
    const A = visor.proyectar(rg.a), B = fin && visor.proyectar(fin); rg._seg = null; if (!A) continue;
    c.fillStyle = VERDE; c.beginPath(); c.arc(A.x, A.y, 3, 0, 7); c.fill();
    if (!B) continue;
    c.beginPath(); c.arc(B.x, B.y, 3, 0, 7); c.fill();
    const off = rg.b && rg.desp ? rg.desp : [0, 0, 0], mas = (p, o) => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
    const A2 = visor.proyectar(mas(rg.a, off)), B2 = visor.proyectar(mas(fin, off)); if (!A2 || !B2) continue;
    rg._seg = [A2, B2];
    const ang0 = Math.atan2(B2.y - A2.y, B2.x - A2.x), nx = -Math.sin(ang0), ny = Math.cos(ang0);
    // líneas de referencia: del punto medido a la cota y un poco más allá
    if (Math.hypot(A2.x - A.x, A2.y - A.y) > 2) {
      c.strokeStyle = 'rgba(60,72,90,.75)'; c.lineWidth = 1; c.beginPath();
      for (const [P, P2] of [[A, A2], [B, B2]]) {
        const l = Math.hypot(P2.x - P.x, P2.y - P.y), ux = (P2.x - P.x) / l, uy = (P2.y - P.y) / l;
        c.moveTo(P.x, P.y); c.lineTo(P2.x + ux * 8, P2.y + uy * 8);
      }
      c.stroke();
    }
    // línea de la cota con marcas en las puntas y cada 10 mm
    const elegida = rg === reglaElegida, color = elegida ? '#e0661b' : VERDE;
    c.strokeStyle = color; c.lineWidth = elegida ? 3 : 1.6; c.beginPath(); c.moveTo(A2.x, A2.y); c.lineTo(B2.x, B2.y);
    for (const P of [A2, B2]) { c.moveTo(P.x - nx * 7, P.y - ny * 7); c.lineTo(P.x + nx * 7, P.y + ny * 7); }
    c.stroke();
    const dx = fin[0] - rg.a[0], dy = fin[1] - rg.a[1], dz = fin[2] - rg.a[2], L = Math.hypot(dx, dy, dz);
    c.lineWidth = 1;
    for (let s = 10; s < L; s += 10) {
      const p = visor.proyectar(mas([rg.a[0] + dx * s / L, rg.a[1] + dy * s / L, rg.a[2] + dz * s / L], off)); if (!p) continue;
      const k = s % 50 === 0 ? 5 : 2.5; c.beginPath(); c.moveTo(p.x - nx * k, p.y - ny * k); c.lineTo(p.x + nx * k, p.y + ny * k); c.stroke();
    }
    // valor a lo largo de la línea, siempre al derecho (de izquierda a derecha o de abajo hacia arriba)
    const plano = Math.hypot(dx, dy), t1 = `${f1(L)} mm`, t2 = Math.abs(dz) >= 0.5 ? `en planta ${f1(plano)} · alto ${f1(Math.abs(dz))}` : '';
    let ang = ang0; if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    c.save(); c.translate((A2.x + B2.x) / 2, (A2.y + B2.y) / 2); c.rotate(ang); c.textAlign = 'center'; c.lineJoin = 'round';
    c.font = '600 14px system-ui, sans-serif'; c.lineWidth = 4; c.strokeStyle = 'rgba(255,255,255,.92)';
    c.strokeText(t1, 0, -7); c.fillStyle = '#0d6b2a'; c.fillText(t1, 0, -7);
    if (t2) { c.font = '12px system-ui, sans-serif'; c.strokeText(t2, 0, 17); c.fillStyle = '#4d5866'; c.fillText(t2, 0, 17); }
    c.restore();
  }
  for (const md of medidasTomadas) {
    const v = enVista.find(e => e.pie === md.pie); if (!v) continue;
    const pt = leerPunto(v.g, md.x, md.y); if (!pt) continue;
    const arriba = visor.proyectar([md.x + v.ox, md.y, pt.z]), abajo = visor.proyectar([md.x + v.ox, md.y, pt.zb]);
    if (!arriba?.visible) continue;
    // línea vertical desde la base hasta el punto, punto marcado y etiqueta
    c.strokeStyle = '#1c2430'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(abajo.x, abajo.y); c.lineTo(arriba.x, arriba.y - 28); c.stroke();
    c.fillStyle = '#d9481c'; c.beginPath(); c.arc(arriba.x, arriba.y, 4, 0, 7); c.fill();
    const t1 = `${f1(pt.z)} mm`, t2 = `espesor ${f1(pt.z - pt.zb)}` + (pt.he > 0.05 ? ` · elemento +${f1(pt.he)}` : '');
    c.font = '600 14px system-ui, sans-serif'; const a1 = c.measureText(t1).width;
    c.font = '12px system-ui, sans-serif'; const a2 = c.measureText(t2).width, ancho = Math.max(a1, a2) + 16;
    const bx = arriba.x - ancho / 2, by = arriba.y - 70;
    c.fillStyle = 'rgba(255,255,255,.94)'; c.strokeStyle = '#c7cfda'; c.lineWidth = 1;
    c.beginPath(); c.roundRect(bx, by, ancho, 40, 6); c.fill(); c.stroke();
    c.fillStyle = '#1c2430'; c.font = '600 14px system-ui, sans-serif'; c.fillText(t1, bx + 8, by + 17);
    c.fillStyle = '#5d6878'; c.font = '12px system-ui, sans-serif'; c.fillText(t2, bx + 8, by + 33);
  }
}
if (visor) {
  visor.alDibujar(dibujarCapa);
  visor.alDibujar(dibujarMuestra);
  // para la pantalla de diseño nueva (diseno.js, 2026-12-16): dibuja el largo y el ancho sobre el 3D
  window.plantillasDiseno = { visor, enVista: () => enVista,
    redibujar: () => pedir(),
    elemento: ref => { const e = elegidos[ref]; return e && { nombre: catalogo.find(c => c.id === e.id)?.nombre ?? e.id, izq: e.izq, der: e.der }; } };
  // la línea de corte en edición, encima de todo (en la capa de medidas)
  visor.alDibujar(() => {
    if (!lc) return;
    const dpr = window.devicePixelRatio || 1, c = capa.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); dibujarCorte2D(c);
  });
  visor.alClic((px, py, ev) => {
    if (lc) return;   // editando la línea de corte: los clics son de la edición
    if (giroVivo) return;   // clic en un aro de girar
    if (cajaEl && !midiendo && !cortando && !reglando) return;   // con la caja del elemento abierta, igual
    if (objElegido?.tipo === 'muestra' && !midiendo && !cortando && !reglando) return;   // moviendo la muestra, igual
    if (clicDeRegla) { clicDeRegla = false; return; }   // fue elegir o agarrar una cota, no un clic de herramienta
    if (reglaElegida) { reglaElegida = null; visor.pedir(); }   // clic en otro lado: la cota deja de estar elegida
    if (zonando) { clicZona(px, py); return; }
    if (cortando) {
      const p = puntoDelClic(px, py); if (!p) return;
      corte = { pie: p.pie, x: p.x, y: p.y }; $('panelCorte').hidden = false; dibujarCorte(); visor.pedir();
      return;
    }
    if (reglando) {
      const w = puntoRegla(px, py, !!ev?.shiftKey); if (!w) return;
      const ult = reglas[reglas.length - 1];
      if (ult && !ult.b) { ult.b = w; cursorRegla = null; } else { reglas.push({ a: w, b: null }); if (reglas.length > 6) reglas.shift(); }
      $('borrarMedidas').hidden = false; visor.pedir();
      return;
    }
    if (!midiendo) { if (!fijoModulo()) elegirPlantilla(px, py); return; }
    const p = puntoDelClic(px, py); if (!p) return;
    medidasTomadas.push({ pie: p.pie, x: p.x, y: p.y }); if (medidasTomadas.length > 8) medidasTomadas.shift();
    $('borrarMedidas').hidden = false; visor.pedir();
  });
  // zonas dibujadas: el contorno a medio dibujar y el de la elegida (2026-11-22)
  visor.alDibujar(dibujarZonas2D); visor.alDibujar(dibujarMarcoDibujo);
  $('lienzo').addEventListener('pointermove', e => {
    if (!dibujoZona || e.buttons) return;
    const r = $('lienzo').getBoundingClientRect(); cursorZona = { px: e.clientX - r.left, py: e.clientY - r.top }; visor.pedir();
  });
  // la caja del elemento, encima del 3D
  visor.alDibujar(() => {
    if (!cajaEl) return;
    const dpr = window.devicePixelRatio || 1, c = capa.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); dibujarCajaEl(c);
  });
  // aros para girar el escaneo
  aros = crearAros(visor);
  visor.alDibujar(() => {
    const v = vistaAros(); if (!v) return;
    const dpr = window.devicePixelRatio || 1, c = capa.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    herrEsc().dibujar(c, giroVivo?.pose ?? poseAros(v), aroSobre, giroVivo);
  });
  $('lienzo').addEventListener('pointermove', e => {
    if (e.buttons) return;
    const v = vistaAros(), r = $('lienzo').getBoundingClientRect(), k = v ? herrEsc().tocar(poseAros(v), e.clientX - r.left, e.clientY - r.top)?.k ?? null : null;
    if (k !== aroSobre) { aroSobre = k; $('lienzo').style.cursor = k ? 'grab' : ''; visor.pedir(); }
  });
  visor.alAgarrar((px, py, ev) => {
    if (lc) return agarrarCorte(px, py, ev);
    // con la caja abierta, arrastrar mueve los puntos (o gira la vista); el elemento no se corre
    if (cajaEl) return agarrarCajaEl(px, py, ev);
    // escaneo o muestra elegidos: arrastrar sobre ellos los corre o gira
    // (en Girar, fuera de los aros la vista se mueve: no se corre sin querer un elemento)
    if (objElegido && !fijoModulo()) { const r = agarrarObjeto(px, py); if (r || objElegido.tipo === 'muestra' || modoObj === 'girar') return r; }
    // zona dibujada: un punto de la elegida o la zona entera (2026-11-22)
    if (!zonando && !midiendo && !reglando && !cortando) { const r = agarrarDibujo(px, py, ev) ?? agarrarZona(px, py); if (r) return r; }
    const r = agarrarRegla(px, py); if (r) return r;
    if (reglaElegida) { reglaElegida = null; visor.pedir(); }
    return agarrarElemento(px, py, ev);
  });
  // regla prendida: la cruz de guía sigue al ratón; a medio poner, la línea también (con Mayús, recta; también al
  // apretar o soltar Mayús con el ratón quieto)
  const reglaPendiente = () => reglando && reglas.length && !reglas[reglas.length - 1].b;
  const seguirRegla = (px, py, recta) => {
    const [sx, sy] = rectaRegla(px, py, recta);
    cursorRegla = { px, py, sx, sy, w: reglaPendiente() ? puntoRegla(px, py, recta) : null }; visor.pedir();
  };
  $('lienzo').addEventListener('pointermove', e => {
    if (!reglando || e.buttons) return;
    const r = $('lienzo').getBoundingClientRect(); seguirRegla(e.clientX - r.left, e.clientY - r.top, e.shiftKey);
  });
  $('lienzo').addEventListener('pointerleave', () => { if (cursorRegla) { cursorRegla = null; visor.pedir(); } });
  for (const tipo of ['keydown', 'keyup']) window.addEventListener(tipo, e => {
    if (e.key === 'Shift' && reglaPendiente() && cursorRegla) seguirRegla(cursorRegla.px, cursorRegla.py, tipo === 'keydown');
  });
}

// Correr la cota a un lado (como LutraCAD): con la regla prendida, agarrar su línea y arrastrar. La línea se corre en
// el plano de la vista, siempre de costado a lo medido (el largo no cambia).
// Clic en una cota = queda elegida (en naranja) y Supr la borra (Ernesto, 2026-11-13). Funciona con cualquier
// herramienta: solo hay que tocar la línea.
let clicDeRegla = false, reglaElegida = null;
function agarrarRegla(px, py) {
  const cerca = (P, Q) => {
    const vx = Q.x - P.x, vy = Q.y - P.y, l2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((px - P.x) * vx + (py - P.y) * vy) / l2));
    return Math.hypot(px - P.x - t * vx, py - P.y - t * vy);
  };
  const rg = reglas.find(r => r.b && r._seg && cerca(...r._seg) < 8); if (!rg) return null;
  clicDeRegla = true;   // soltar sin mover no pone un punto nuevo
  reglaElegida = rg; if (activo >= 0) { activo = -1; refrescarPosiciones(); }
  visor.pedir();
  const M = rg.a.map((v, i) => (v + rg.b[i]) / 2), u0 = rg.b.map((v, i) => v - rg.a[i]), lu = Math.hypot(...u0), u = u0.map(v => v / lu);
  const desp0 = rg.desp ?? [0, 0, 0];
  const enPlano = (x, y) => {   // punto del rayo en el plano de la vista que pasa por el medio de la regla
    const { o, d } = visor.rayo(x, y), dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    const t = ((M[0] - o[0]) * d[0] + (M[1] - o[1]) * d[1] + (M[2] - o[2]) * d[2]) / dd;
    return o.map((v, i) => v + t * d[i]);
  };
  const P0 = enPlano(px, py);
  return {
    mover(x, y) {
      const P = enPlano(x, y), v = desp0.map((s, i) => s + P[i] - P0[i]), k = v[0] * u[0] + v[1] * u[1] + v[2] * u[2];
      rg.desp = v.map((s, i) => s - k * u[i]); visor.pedir();
    },
    // si se arrastró no llega el clic: se baja la marca aquí
    soltar(movio) { if (movio) clicDeRegla = false; },
  };
}

// ---- Editar línea de corte (como LutraCAD, 2026-11-13) ----
// La línea de corte es el contorno de la plantilla. Se edita en la vista Arriba con dos modos:
//  · Mover región: clic en la línea y se mueve el ratón (o se arrastra); ese tramo sigue al ratón y se apaga suave
//    hacia los costados (el tamaño de la región se elige en mm). Otro clic deja el tramo en su lugar.
//  · Edición libre: se aprieta sobre la línea y se dibuja el tramo nuevo; al soltar sobre la línea, ese tramo
//    reemplaza al que había.
// Confirmar la guarda como contorno de la plantilla (igual que la forma de la muestra: va en la receta, se deshace
// con Ctrl+Z y "Volver a la forma de la horma" la quita). Cada pie se edita por separado (Ernesto, 2026-11-13);
// "Reflejar" copia la línea del último pie editado al otro, en espejo, como en LutraCAD.
let lc = null;   // { p: { izq, der } (cada uno [[x, y]] como pie izquierdo), hist, modo, mov, trazo, cursor, ultimo }
const copiaPerfil = P => ({ izq: { interno: Float64Array.from(P.izq.interno), externo: Float64Array.from(P.izq.externo) },
                             der: { interno: Float64Array.from(P.der.interno), externo: Float64Array.from(P.der.externo) } });
const copiaCorte = () => ({ izq: lc.p.izq.map(q => [...q]), der: lc.p.der.map(q => [...q]), perfil: copiaPerfil(lc.perfil) });
// Altura del borde (vista de costado, como LutraCAD): en las vistas Izquierda/Derecha la línea de corte se ve como
// el borde de arriba del lado que mira a la cámara; al subirla o bajarla, ese lado de la plantilla sube o baja (el
// arco por el costado). Se guarda por pie y por lado (interno/externo) como mm a lo largo, en N_PERFIL puntos.
const N_PERFIL = 201;
const perfilVacio = () => ({ interno: new Float64Array(N_PERFIL), externo: new Float64Array(N_PERFIL) });
const enPerfil = (arr, u) => { const t = Math.min(Math.max(u, 0), 1) * (N_PERFIL - 1), i = Math.min(Math.floor(t), N_PERFIL - 2), f = t - i; return arr[i] + f * (arr[i + 1] - arr[i]); };
// vista de costado: la cámara casi horizontal y mirando de lado. Devuelve +1 si la cámara está del lado +x, -1 si del -x
function vistaCostado() {
  const c = visor?.camara(); if (!c || Math.abs(c.elev) > 35) return 0;
  const s = Math.sin((c.giro * Math.PI) / 180); return Math.abs(s) > 0.8 ? Math.sign(s) : 0;
}
// el lado de un pie que mira a la cámara (en el izquierdo el interno es +x; el derecho es el espejo)
const ladoQueMira = (v, s) => ((s > 0) === (v.pie === 'izq') ? 'interno' : 'externo');
// puntos del borde de arriba de ese lado, del talón a la punta: { x, y, z (mundo, sin ox), u (fracción del largo) }
function bordeDeLado(v, lado) {
  const g = v.g, { ns, nr } = g, P = [];
  let y1 = 0; for (let i = 0; i < ns; i++) y1 = Math.max(y1, g.y[i * nr]);
  // en la 3/4 `u` va sobre el largo de la talla, como lo lee el motor (2026-12-21: iba sobre el largo cortado y lo
  // editado cerca del frente se guardaba más adelante del corte: no subía nada)
  const base = g.p?.tresCuartos && g.p.largo > 0 ? g.p.largo : y1;
  // centro de cada fila (a lo ancho) para saber de qué lado está cada punto del contorno
  const nb = 60, lo = new Float64Array(nb).fill(Infinity), hi = new Float64Array(nb).fill(-Infinity), fila = y => Math.min(nb - 1, Math.max(0, Math.floor((y / y1) * nb)));
  // (el anillo k = 0 es el contorno)
  for (let i = 0; i < ns; i++) { const q = i * nr, b = fila(g.y[q]); lo[b] = Math.min(lo[b], g.x[q]); hi[b] = Math.max(hi[b], g.x[q]); }
  const mas = (lado === 'interno') === (v.pie === 'izq');   // ese lado está en +x
  for (let i = 0; i < ns; i++) {
    const q = i * nr, b = fila(g.y[q]), c = (lo[b] + hi[b]) / 2, u = g.y[q] / base, t = g.y[q] / y1;
    if (t < 0.04 || t > 0.96) continue;
    if (mas ? g.x[q] > c : g.x[q] < c) P.push({ x: g.x[q], y: g.y[q], z: g.z[q], u });
  }
  return P.sort((a, b) => a.y - b.y);
}
const AYUDA_CORTE = {
  region: 'Haga clic en la línea y mueva el ratón: ese tramo sigue al ratón. Otro clic lo deja en su lugar (también se puede arrastrar). Repita hasta que quede a su gusto y confirme. En las vistas Izquierda o Derecha se ve el borde de costado: súbalo o bájelo igual (rojo = como está, verde = como queda).',
  libre: 'Apriete sobre la línea y dibuje el tramo nuevo sin soltar; suelte sobre la línea. Ese tramo reemplaza al que había. Repita y confirme.',
  caja: 'Mueva los puntos del cuadro para ajustar la forma: la plantilla se estira suave con ellos. Clic en un punto lo elige (Shift + clic suma o quita); Lazo elige varios rodeándolos. Con Girar o Escala, arrastre los puntos elegidos. Confirme al terminar.',
};
const largoAcum = P => { const a = [0]; for (let i = 0; i < P.length; i++) { const [x, y] = P[i], [u, v] = P[(i + 1) % P.length]; a.push(a[i] + Math.hypot(u - x, v - y)); } return a; };
function pintarCorte() {
  const si = !!lc;
  $('accionCorte').hidden = !si; $('lineaCorte').classList.toggle('activo', si);
  document.querySelector('.visor').classList.toggle('editando-corte', si);
  pintarPanelElemento();
  if (!si) return;
  document.querySelectorAll('[data-modo-corte]').forEach(b => b.classList.toggle('activo', b.dataset.modoCorte === lc.modo));
  $('ayudaCorte').textContent = AYUDA_CORTE[lc.modo];
  $('filaRadioCorte').hidden = lc.modo !== 'region';
  $('herramientasCaja').hidden = lc.modo !== 'caja';
  document.querySelectorAll('[data-caja]').forEach(b => b.classList.toggle('activo', b.dataset.caja === (lc.cajaHerr ?? 'mover')));
  $('cortePaso').disabled = !lc.hist.length;
  $('corteReflejar').textContent = lc.ultimo === 'der' ? 'Reflejar derecho → izquierdo' : 'Reflejar izquierdo → derecho';
}
function empezarCorte() {
  if (lc || !actual || !visor) return;
  // las herramientas que usan el clic se apagan
  if (midiendo) usarHerramienta('medir'); if (cortando) usarHerramienta('corte'); if (reglando) usarHerramienta('regla');
  // el contorno de cada pie tal como está, pasado a pie izquierdo (el derecho se des-espeja)
  const borde = (g, s) => { const P = []; for (let i = 0; i < g.ns; i++) P.push([s * g.x[i * g.nr], g.y[i * g.nr]]); return contornoParaReceta(P, 480); };
  const pf = { izq: perfilVacio(), der: perfilVacio() };
  for (const pie of ['izq', 'der']) for (const lado of ['interno', 'externo']) {
    const a = alturaBordeActual?.[pie]?.[lado]; if (a?.length) for (let j = 0; j < N_PERFIL; j++) pf[pie][lado][j] = enPerfil(a, j / (N_PERFIL - 1));
  }
  lc = { p: { izq: borde(actual.izq, 1), der: borde(actual.der, -1) }, hist: [], modo: 'region', mov: null, trazo: null, cursor: null, ultimo: 'izq',
         perfil: pf, perfil0: copiaPerfil(pf), bordes: null };
  lc.p0 = { izq: lc.p.izq.map(q => [...q]), der: lc.p.der.map(q => [...q]) };
  visor.vista('arriba'); pintarCorte(); visor.pedir();
  mensaje('Editar el contorno: en la vista Arriba se cambia la forma; en las vistas Izquierda o Derecha se sube o baja el borde (el arco por el costado). Confirmar lo guarda; Cancelar lo deja como estaba.');
}
// borde de cada pie a la vista y del lado que mira a la cámara, tal como está la plantilla ahora (se guarda una vez
// por vista: la plantilla no se rehace mientras se edita)
function bordesCostado() {
  const s = vistaCostado(); if (!s) return null;
  const clave = s + '|' + enVista.map(v => v.pie).join();
  if (lc.bordes?.clave !== clave || lc.bordes.lista.some((b, i) => b.v !== enVista[i])) lc.bordes = { clave, lista: enVista.map(v => { const lado = ladoQueMira(v, s); return { v, lado, pts: bordeDeLado(v, lado) }; }) };
  return lc.bordes.lista;
}
// z del borde con lo editado en esta sesión (lo de antes ya está en la plantilla)
const zEditada = (b, p) => p.z + enPerfil(lc.perfil[b.v.pie][b.lado], p.u) - enPerfil(lc.perfil0[b.v.pie][b.lado], p.u);
function tocarPerfil(px, py, max = 12) {
  let mejor = null;
  for (const b of bordesCostado() ?? []) b.pts.forEach((p, i) => {
    const s = visor.proyectar([p.x + b.v.ox, p.y, zEditada(b, p)]); if (!s) return;
    const d = Math.hypot(s.x - px, s.y - py); if (d < max && (!mejor || d < mejor.d)) mejor = { d, i, b };
  });
  return mejor;
}
// Mover región en la vista de costado: el punto tomado sube o baja con el ratón y la región (radio en mm, a lo largo)
// lo acompaña con una campana suave (sin quiebre en las puntas). La región se ensancha si se tira mucho.
function agarrarPerfil(px, py) {
  const nada = { mover() {}, soltar() {} };
  if (lc.mov?.siguiendo) { lc.mov = null; visor.pedir(); return nada; }
  const t = tocarPerfil(px, py); if (!t) return null;
  const { b, i } = t, p = b.pts[i];
  lc.hist.push(copiaCorte()); lc.ultimo = b.v.pie; pintarCorte();
  const s0 = visor.proyectar([p.x + b.v.ox, p.y, zEditada(b, p)]), s1 = visor.proyectar([p.x + b.v.ox, p.y, zEditada(b, p) + 10]);
  const pxPorMm = Math.max(Math.hypot(s1.x - s0.x, s1.y - s0.y) / 10, 1e-3);
  let largo = 0; for (const q of b.pts) largo = Math.max(largo, q.y / Math.max(q.u, 1e-6));
  lc.mov = { perfil: true, b, i0: i, u0: p.u, py0: py, pxPorMm, base: Float64Array.from(lc.perfil[b.v.pie][b.lado]), largo, siguiendo: false };
  return {
    mover(x, y) { moverPerfil(x, y); },
    soltar(movio) { if (!lc?.mov) return; if (movio) lc.mov = null; else lc.mov.siguiendo = true; visor.pedir(); },
  };
}
function moverPerfil(px, py) {
  const m = lc?.mov; if (!m?.perfil) return;
  const dz = (m.py0 - py) / m.pxPorMm;
  const R = Math.max(num('radioCorte') || 60, 5, 4 * Math.abs(dz)) / m.largo, arr = lc.perfil[m.b.v.pie][m.b.lado];
  for (let j = 0; j < N_PERFIL; j++) {
    const t = Math.abs(j / (N_PERFIL - 1) - m.u0) / R;
    arr[j] = m.base[j] + (t < 1 ? dz * 0.5 * (1 + Math.cos(Math.PI * t)) : 0);
  }
  m.R = R * m.largo; m.dz = dz;
  visor.pedir();
}
function dibujarPerfil2D(c) {
  const lista = bordesCostado(); if (!lista) return false;
  for (const b of lista) {
    const S0 = b.pts.map(p => visor.proyectar([p.x + b.v.ox, p.y, p.z])), S = b.pts.map(p => visor.proyectar([p.x + b.v.ox, p.y, zEditada(b, p)]));
    if (S.some(s => !s) || S0.some(s => !s)) continue;
    const linea = (P, color, ancho) => { c.strokeStyle = color; c.lineWidth = ancho; c.beginPath(); P.forEach((s, i) => (i ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y))); c.stroke(); };
    // rojo: como está la plantilla; verde: como va a quedar
    linea(S0, 'rgba(220,40,30,0.9)', 1.5); linea(S, '#12b33c', 2.5);
    const m = lc.mov?.perfil && lc.mov.b.v.pie === b.v.pie ? lc.mov : null, hov = lc.cursor?.perfil;
    const centro = m ? m.i0 : lc.cursor?.perfil?.b.v.pie === b.v.pie ? hov.i : null;
    if (centro != null) {
      const R = m?.R ?? Math.max(num('radioCorte') || 60, 5), yc = b.pts[centro].y;
      c.strokeStyle = '#e0661b'; c.lineWidth = 4; c.beginPath(); let abierto = false;
      S.forEach((s, j) => { if (Math.abs(b.pts[j].y - yc) < R) { if (abierto) c.lineTo(s.x, s.y); else { c.moveTo(s.x, s.y); abierto = true; } } else abierto = false; });
      c.stroke();
      c.fillStyle = '#e0661b'; c.beginPath(); c.arc(S[centro].x, S[centro].y, 5, 0, 7); c.fill();
      if (m?.dz != null) { c.font = '600 12px system-ui, sans-serif'; c.fillText(`${m.dz >= 0 ? '+' : ''}${f1(m.dz)} mm`, S[centro].x + 9, S[centro].y - 9); }
    }
  }
  return true;
}
function terminarCorte(guardar) {
  if (!lc) return;
  const { izq, der } = lc.p, p0 = lc.p0, pf = lc.perfil;
  const cambioCont = ['izq', 'der'].some(k => lc.p[k].length !== p0[k].length || lc.p[k].some((q, i) => Math.hypot(q[0] - p0[k][i][0], q[1] - p0[k][i][1]) > 0.01));
  const cambioPerfil = ['izq', 'der'].some(k => ['interno', 'externo'].some(l => pf[k][l].some((v, j) => Math.abs(v - lc.perfil0[k][l][j]) > 0.005)));
  lc = null; pintarCorte(); visor?.pedir();
  if (!guardar || (!cambioCont && !cambioPerfil)) { if (guardar) mensaje('El contorno no cambió.'); return; }
  if (cambioPerfil) {
    // se guarda redondeado a 0,01 mm; un lado sin cambios no se guarda
    const lado = a => (a.some(v => Math.abs(v) > 0.005) ? Array.from(a, v => Math.round(v * 100) / 100) : undefined);
    const pie = k => { const r = { interno: lado(pf[k].interno), externo: lado(pf[k].externo) }; return r.interno || r.externo ? r : undefined; };
    const ab = { izq: pie('izq'), der: pie('der') };
    alturaBordeActual = ab.izq || ab.der ? ab : null;
    if (!cambioCont) {
      pintarContorno(); pedir();
      mensaje('Altura del borde guardada. Se deshace con Ctrl+Z o con "Volver a la forma de la horma".');
      return;
    }
  }
  // talón en y = 0, como los contornos de muestra
  const normal = P => { const y0 = Math.min(...P.map(p => p[1])); return contornoParaReceta(P.map(([x, y]) => [x, y - y0])); };
  const puntos = normal(izq), puntosDer = normal(der);
  // si los dos pies quedaron iguales, una sola línea
  const iguales = puntos.every((p, i) => Math.hypot(p[0] - puntosDer[i][0], p[1] - puntosDer[i][1]) < 0.3);
  const antes = contornoActual?.archivo && !/línea de corte editada|contorno editado/.test(contornoActual.archivo) ? contornoActual.archivo + ', ' : '';
  contornoActual = { archivo: antes + 'contorno editado', borde: 'editada', puntos, ...(iguales ? {} : { puntosDer }) };
  const h = hormaDe(hormaId(), contornoActual), largo = Math.round(h.largo * 10) / 10, ancho = Math.round(h.ancho * 10) / 10;
  if (Math.abs(largo - num('largo')) > 0.3) { $('largo').value = largo; $('talla').value = tallaDeLargo(largo); pintarNotaLargo(); }
  escalaTalon = null; talonPedido = null; $('anchoTalonAuto').checked = true; $('anchoAuto').checked = false; $('ancho').value = ancho;
  pintarContorno(); pedir();
  mensaje(`Contorno guardado: largo ${f1(largo)} mm, ancho ${f1(ancho)} mm. Se deshace con Ctrl+Z o con "Volver a la forma de la horma".`);
}
// pie izquierdo (mm) ↔ visor; el derecho es el espejo
const corteAMundo = (v, [x, y]) => [(v.pie === 'der' ? -x : x) + v.ox, y, 0];
const corteDeMundo = (v, P) => [v.pie === 'der' ? -(P[0] - v.ox) : P[0] - v.ox, P[1]];
function pisoDelRaton(px, py) {
  const { o, d } = visor.rayo(px, py); if (Math.abs(d[2]) < 1e-9) return null;
  const t = -o[2] / d[2]; return [o[0] + t * d[0], o[1] + t * d[1], 0];
}
// punto de la línea más cercano al ratón (en píxeles), en cualquiera de los pies a la vista
function tocarCorte(px, py, max = 12) {
  let mejor = null;
  for (const v of enVista) lc.p[v.pie].forEach((p, i) => {
    const s = visor.proyectar(corteAMundo(v, p)); if (!s) return;
    const dd = Math.hypot(s.x - px, s.y - py); if (dd < max && (!mejor || dd < mejor.d)) mejor = { d: dd, i, v };
  });
  return mejor;
}
function agarrarCorte(px, py, ev) {
  const nada = { mover() {}, soltar() {} };   // con la edición abierta, arrastrar no gira la vista
  if (lc.mov?.siguiendo) {   // segundo clic de "Mover región": deja el tramo donde está
    lc.mov = null; visor.pedir(); return nada;
  }
  // vistas de costado: se edita la altura del borde (no el contorno)
  if (vistaCostado()) return agarrarPerfil(px, py);
  if (lc.modo === 'caja') return agarrarCaja(px, py, ev);
  // fuera de la línea: arrastrar mueve la vista como siempre
  const t = tocarCorte(px, py); if (!t) return null;
  const pie = t.v.pie, base = lc.p[pie].map(p => [...p]), P0 = pisoDelRaton(px, py); if (!P0) return nada;
  lc.ultimo = pie;   // "Reflejar" copia desde este pie
  if (lc.modo === 'region') {
    lc.hist.push(copiaCorte()); pintarCorte();
    // normal de la línea en el punto tocado: el tramo se mueve solo de costado a la línea (sin deslizarse a lo largo)
    const n = base.length, a = base[(t.i - 2 + n) % n], b = base[(t.i + 2) % n], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    lc.mov = { base, i0: t.i, v: t.v, P0, ac: largoAcum(base), siguiendo: false, nx: (b[1] - a[1]) / tl, ny: -(b[0] - a[0]) / tl };
    return {
      mover(x, y) { moverRegion(x, y); },
      // sin arrastrar: sigue al ratón hasta el próximo clic; arrastrando: queda al soltar
      soltar(movio) { if (!lc?.mov) return; if (movio) lc.mov = null; else lc.mov.siguiendo = true; visor.pedir(); },
    };
  }
  lc.trazo = { v: t.v, i0: t.i, pts: [base[t.i]] }; pintarCorte();
  return {
    mover(x, y) {
      const P = pisoDelRaton(x, y); if (!P || !lc?.trazo) return;
      const q = corteDeMundo(lc.trazo.v, P), u = lc.trazo.pts[lc.trazo.pts.length - 1];
      if (Math.hypot(q[0] - u[0], q[1] - u[1]) >= 1.2) { lc.trazo.pts.push(q); visor.pedir(); }
    },
    soltar() { cerrarTrazo(); },
  };
}
function moverRegion(px, py) {
  const m = lc?.mov, P = m && pisoDelRaton(px, py); if (!P) return;
  let dx = P[0] - m.P0[0]; const dy = P[1] - m.P0[1]; if (m.v.pie === 'der') dx = -dx;
  // Como LutraCAD: el punto tomado va adonde va el ratón (en cualquier dirección) y el tramo de la región se vuelve a
  // dibujar como una curva suave que pasa por él y se une con el resto de la línea sin quiebre (dos curvas de
  // Hermite: de la punta de atrás de la región al punto, y del punto a la punta de adelante, con las tangentes de la
  // línea original). La región se ensancha cuando se tira más, así nunca queda un bulto angosto.
  const B0 = m.base, n = B0.length, ac = m.ac, tot = ac[n], s0 = ac[m.i0];
  const R = Math.min(Math.max(num('radioCorte') || 60, 5, 2.5 * Math.hypot(dx, dy)), tot / 2 - 1);
  const en = s => {   // punto de la línea original a la distancia s (a lo largo, con vuelta)
    s = ((s % tot) + tot) % tot; let i = 0; while (i < n - 1 && ac[i + 1] < s) i++;
    const a = B0[i], b = B0[(i + 1) % n], f = ac[i + 1] > ac[i] ? (s - ac[i]) / (ac[i + 1] - ac[i]) : 0;
    return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])];
  };
  const tan = s => { const a = en(s - 1.5), b = en(s + 1.5), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const A = en(s0 - R), B = en(s0 + R), P0 = en(s0), M = [P0[0] + dx, P0[1] + dy];
  const tA = tan(s0 - R), tB = tan(s0 + R), tM = tan(s0);
  const herm = (p0, t0, p1, t1, u) => {
    const k = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    return [h00 * p0[0] + h10 * k * t0[0] + h01 * p1[0] + h11 * k * t1[0], h00 * p0[1] + h10 * k * t0[1] + h01 * p1[1] + h11 * k * t1[1]];
  };
  lc.p[m.v.pie] = B0.map((q, j) => {
    let o = ac[j] - s0; if (o > tot / 2) o -= tot; if (o < -tot / 2) o += tot;
    if (Math.abs(o) >= R) return q;
    return o < 0 ? herm(A, tA, M, tM, (o + R) / R) : herm(M, tM, B, tB, o / R);
  });
  m.R = R;
  visor.pedir();
}
// Edición libre: el trazo reemplaza el tramo de línea entre donde empezó y donde terminó (el del lado del trazo)
function cerrarTrazo() {
  const tr = lc?.trazo; if (!tr) return; lc.trazo = null;
  const P = lc.p[tr.v.pie], n = P.length, fin = tr.pts[tr.pts.length - 1];
  let i1 = 0, d1 = Infinity;
  P.forEach((p, i) => { const d = Math.hypot(p[0] - fin[0], p[1] - fin[1]); if (d < d1) { d1 = d; i1 = i; } });
  if (tr.pts.length < 3 || d1 > 12 || i1 === tr.i0) { mensaje('El trazo tiene que empezar y terminar sobre el contorno.', false); visor.pedir(); return; }
  const tramo = (a, b) => { const r = []; for (let i = a; i !== b; i = (i + 1) % n) r.push(P[i]); r.push(P[b]); return r; };
  const A = tramo(tr.i0, i1), B = tramo(i1, tr.i0), M = tr.pts[Math.floor(tr.pts.length / 2)];
  const cerca = arco => Math.min(...arco.map(p => Math.hypot(p[0] - M[0], p[1] - M[1])));
  // se reemplaza el tramo más cercano a la mitad del trazo
  const nuevo = cerca(A) <= cerca(B) ? [...tr.pts, ...B.slice(1, -1)] : [...A, ...[...tr.pts].reverse().slice(1, -1)];
  // un poco de suavizado (a ~1 mm) para que el trazo a mano no quede temblando y se una sin quiebre
  let Q = contornoParaReceta(nuevo, Math.max(200, Math.round(largoAcum(nuevo).at(-1))));
  for (let pasada = 0; pasada < 3; pasada++) Q = Q.map((p, i) => { const a = Q[(i - 1 + Q.length) % Q.length], b = Q[(i + 1) % Q.length]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
  lc.hist.push(copiaCorte()); lc.p[tr.v.pie] = contornoParaReceta(Q, 480); pintarCorte(); visor.pedir();
}
// ---- Caja (como LutraCAD): cuadro con una grilla de puntos alrededor de cada pie (3 columnas × 14 filas). Al mover
// puntos, la línea de corte se deforma suave con la grilla (lo que hay entre puntos se interpola: a lo largo con
// Catmull-Rom, a lo ancho con una parábola por las 3 columnas). Herramientas: Mover, Girar, Escala 1D, Escala 2D (sobre
// los puntos elegidos, alrededor de su centro) y Lazo (elegir varios rodeándolos). Cada pie por separado.
const CAJA_FILAS = 14, CAJA_COLS = 3;
function armarCajas() {
  lc.caja = {};
  for (const pie of ['izq', 'der']) {
    const P = lc.p[pie]; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const orig = [];
    for (let j = 0; j < CAJA_FILAS; j++) for (let k = 0; k < CAJA_COLS; k++) orig.push([x0 + (k / (CAJA_COLS - 1)) * (x1 - x0), y0 + (j / (CAJA_FILAS - 1)) * (y1 - y0)]);
    lc.caja[pie] = { x0, x1, y0, y1, orig, ctrl: orig.map(q => [...q]), base: P.map(q => [...q]) };
  }
  lc.cajaSel = new Set();   // "pie:índice"
}
// desplazamiento de la grilla en (s, t) ∈ [0, 1]²
function desplazCaja(cj, s, t) {
  const d = (j, k) => { const i = j * CAJA_COLS + k; return [cj.ctrl[i][0] - cj.orig[i][0], cj.ctrl[i][1] - cj.orig[i][1]]; };
  // a lo ancho: parábola por las 3 columnas (s = 0, 0,5, 1)
  const fila = j => {
    const a = d(j, 0), b = d(j, 1), c = d(j, 2), l0 = 2 * (s - 0.5) * (s - 1), l1 = -4 * s * (s - 1), l2 = 2 * s * (s - 0.5);
    return [l0 * a[0] + l1 * b[0] + l2 * c[0], l0 * a[1] + l1 * b[1] + l2 * c[1]];
  };
  // a lo largo: Catmull-Rom entre filas (en las puntas se repite la fila del borde)
  const f = Math.min(Math.max(t, 0), 1) * (CAJA_FILAS - 1), j = Math.min(Math.floor(f), CAJA_FILAS - 2), u = f - j;
  const F = [fila(Math.max(j - 1, 0)), fila(j), fila(j + 1), fila(Math.min(j + 2, CAJA_FILAS - 1))];
  const u2 = u * u, u3 = u2 * u;
  const w = [-0.5 * u3 + u2 - 0.5 * u, 1.5 * u3 - 2.5 * u2 + 1, -1.5 * u3 + 2 * u2 + 0.5 * u, 0.5 * u3 - 0.5 * u2];
  return [0, 1].map(e => w[0] * F[0][e] + w[1] * F[1][e] + w[2] * F[2][e] + w[3] * F[3][e]);
}
function aplicarCaja(pie) {
  const cj = lc.caja[pie], W = cj.x1 - cj.x0 || 1, H = cj.y1 - cj.y0 || 1;
  lc.p[pie] = cj.base.map(([x, y]) => { const [dx, dy] = desplazCaja(cj, (x - cj.x0) / W, (y - cj.y0) / H); return [x + dx, y + dy]; });
}
function tocarCaja(px, py, max = 10) {
  let mejor = null;
  for (const v of enVista) lc.caja[v.pie].ctrl.forEach((q, i) => {
    const s = visor.proyectar(corteAMundo(v, q)); if (!s) return;
    const d = Math.hypot(s.x - px, s.y - py); if (d < max && (!mejor || d < mejor.d)) mejor = { d, i, v };
  });
  return mejor;
}
function agarrarCaja(px, py, ev) {
  if (!lc.caja) armarCajas();
  const herr = lc.cajaHerr ?? 'mover';
  if (herr === 'lazo') {
    // se dibuja el lazo en la pantalla; al soltar quedan elegidos los puntos de adentro
    lc.lazo = [[px, py]]; if (!ev?.shiftKey) lc.cajaSel.clear();
    return {
      mover(x, y) { const u = lc.lazo.at(-1); if (Math.hypot(x - u[0], y - u[1]) > 3) { lc.lazo.push([x, y]); visor.pedir(); } },
      soltar() {
        const L = lc.lazo; lc.lazo = null;
        const adentro = (x, y) => { let si = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const [xi, yi] = L[i], [xj, yj] = L[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) si = !si; } return si; };
        if (L.length > 2) for (const v of enVista) lc.caja[v.pie].ctrl.forEach((q, i) => { const s = visor.proyectar(corteAMundo(v, q)); if (s && adentro(s.x, s.y)) lc.cajaSel.add(v.pie + ':' + i); });
        visor.pedir();
      },
    };
  }
  const t = tocarCaja(px, py);
  if (!t) return null;   // fuera de los puntos: arrastrar mueve la vista
  const clave = t.v.pie + ':' + t.i;
  if (ev?.shiftKey) { if (lc.cajaSel.has(clave)) lc.cajaSel.delete(clave); else lc.cajaSel.add(clave); visor.pedir(); return { mover() {}, soltar() {} }; }
  // tocar un punto no elegido: queda elegido solo ese (los elegidos del otro pie se sueltan)
  if (!lc.cajaSel.has(clave)) { lc.cajaSel.clear(); lc.cajaSel.add(clave); }
  for (const k of [...lc.cajaSel]) if (!k.startsWith(t.v.pie + ':')) lc.cajaSel.delete(k);
  const pie = t.v.pie, cj = lc.caja[pie], idx = [...lc.cajaSel].map(k => +k.split(':')[1]);
  const P0 = pisoDelRaton(px, py); if (!P0) return { mover() {}, soltar() {} };
  const q0 = corteDeMundo(t.v, P0), antes = cj.ctrl.map(q => [...q]);
  // centro para girar y escalar: el de los puntos elegidos, o el del cuadro si es uno solo
  const C = idx.length > 1 ? [idx.reduce((a, i) => a + antes[i][0], 0) / idx.length, idx.reduce((a, i) => a + antes[i][1], 0) / idx.length]
    : [(cj.x0 + cj.x1) / 2, (cj.y0 + cj.y1) / 2];
  const r0 = [q0[0] - C[0], q0[1] - C[1]], eje = Math.abs(r0[0]) > Math.abs(r0[1]) ? 0 : 1;
  let guardado = false;
  lc.ultimo = pie;
  return {
    mover(x, y) {
      const P = pisoDelRaton(x, y); if (!P) return;
      if (!guardado) { lc.hist.push(copiaCorte()); guardado = true; pintarCorte(); }
      const q = corteDeMundo(t.v, P), r = [q[0] - C[0], q[1] - C[1]];
      for (const i of idx) {
        const a = antes[i]; let n;
        if (herr === 'mover') n = [a[0] + q[0] - q0[0], a[1] + q[1] - q0[1]];
        else if (herr === 'girar') {
          const g = Math.atan2(r[1], r[0]) - Math.atan2(r0[1], r0[0]), cg = Math.cos(g), sg = Math.sin(g), dx = a[0] - C[0], dy = a[1] - C[1];
          n = [C[0] + dx * cg - dy * sg, C[1] + dx * sg + dy * cg];
        } else if (herr === 'escala2') {
          const k = Math.hypot(r[0], r[1]) / Math.max(Math.hypot(r0[0], r0[1]), 1); n = [C[0] + (a[0] - C[0]) * k, C[1] + (a[1] - C[1]) * k];
        } else {
          const k = Math.abs(r0[eje]) > 1 ? r[eje] / r0[eje] : 1; n = [...a]; n[eje] = C[eje] + (a[eje] - C[eje]) * k;
        }
        cj.ctrl[i] = n;
      }
      aplicarCaja(pie); visor.pedir();
    },
    soltar() { visor.pedir(); },
  };
}
function dibujarCaja2D(c) {
  if (lc.modo !== 'caja' || !lc.caja) return;
  for (const v of enVista) {
    const cj = lc.caja[v.pie], S = cj.ctrl.map(q => visor.proyectar(corteAMundo(v, q))); if (S.some(s => !s)) continue;
    c.save(); c.setLineDash([2, 3]); c.strokeStyle = 'rgba(30,40,60,.55)'; c.lineWidth = 1;
    for (let j = 0; j < CAJA_FILAS; j++) { c.beginPath(); for (let k = 0; k < CAJA_COLS; k++) { const s = S[j * CAJA_COLS + k]; k ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y); } c.stroke(); }
    for (let k = 0; k < CAJA_COLS; k++) { c.beginPath(); for (let j = 0; j < CAJA_FILAS; j++) { const s = S[j * CAJA_COLS + k]; j ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y); } c.stroke(); }
    c.restore();
    S.forEach((s, i) => {
      const elegido = lc.cajaSel.has(v.pie + ':' + i);
      c.beginPath(); c.arc(s.x, s.y, elegido ? 5 : 4, 0, 7);
      c.fillStyle = elegido ? '#12b33c' : '#fff'; c.fill(); c.strokeStyle = elegido ? '#0a6b24' : '#1e2a3c'; c.lineWidth = 1.5; c.stroke();
    });
  }
  if (lc.lazo?.length > 1) {
    c.save(); c.setLineDash([4, 3]); c.strokeStyle = '#e0661b'; c.lineWidth = 1.5; c.beginPath();
    lc.lazo.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.stroke(); c.restore();
  }
}
document.querySelectorAll('[data-caja]').forEach(b => b.addEventListener('click', () => { if (lc) { lc.cajaHerr = b.dataset.caja; pintarCorte(); visor?.pedir(); } }));

function dibujarCorte2D(c) {
  if (!lc) return;
  if (dibujarPerfil2D(c)) return;
  dibujarContorno2D(c); dibujarCaja2D(c);
}
function dibujarContorno2D(c) {
  for (const v of enVista) {
    const S = lc.p[v.pie].map(p => visor.proyectar(corteAMundo(v, p))); if (S.some(s => !s)) return;
    c.strokeStyle = '#12b33c'; c.lineWidth = 2.5; c.beginPath();
    S.forEach((s, i) => (i ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y))); c.closePath(); c.stroke();
    // región que se va a mover (con el ratón encima o moviéndose)
    const m = lc.mov, hov = lc.cursor?.hit;
    const centro = m && m.v.pie === v.pie ? m.i0 : lc.modo === 'region' && !m && hov?.v.pie === v.pie ? hov.i : null;
    if (centro != null) {
      const ac = m?.ac ?? largoAcum(lc.p[v.pie]), tot = ac[ac.length - 1], R = m?.R ?? Math.max(num('radioCorte') || 60, 5);
      c.strokeStyle = '#e0661b'; c.lineWidth = 4; c.beginPath(); let abierto = false;
      S.forEach((s, j) => {
        let d = Math.abs(ac[j] - ac[centro]); d = Math.min(d, tot - d);
        if (d < R) { if (abierto) c.lineTo(s.x, s.y); else { c.moveTo(s.x, s.y); abierto = true; } } else abierto = false;
      });
      c.stroke();
      c.fillStyle = '#e0661b'; c.beginPath(); c.arc(S[centro].x, S[centro].y, 5, 0, 7); c.fill();
    } else if (hov?.v.pie === v.pie) { c.fillStyle = '#e0661b'; c.beginPath(); c.arc(S[hov.i].x, S[hov.i].y, 5, 0, 7); c.fill(); }
    // trazo de la edición libre
    if (lc.trazo?.v.pie === v.pie) {
      c.strokeStyle = '#e0661b'; c.lineWidth = 2.5; c.beginPath();
      lc.trazo.pts.forEach((p, i) => { const s = visor.proyectar(corteAMundo(v, p)); if (i) c.lineTo(s.x, s.y); else c.moveTo(s.x, s.y); });
      c.stroke();
    }
  }
}
$('lineaCorte').addEventListener('click', () => (lc ? terminarCorte(false) : empezarCorte()));
document.querySelectorAll('[data-modo-corte]').forEach(b => b.addEventListener('click', () => { if (lc) { lc.modo = b.dataset.modoCorte; lc.mov = null; if (lc.modo === 'caja') { armarCajas(); visor?.vista('arriba'); } pintarCorte(); visor?.pedir(); } }));
$('corteCancelar').addEventListener('click', () => terminarCorte(false));
$('corteConfirmar').addEventListener('click', () => terminarCorte(true));
$('cortePaso').addEventListener('click', () => pasoAtrasCorte());
$('radioCorte').addEventListener('input', () => visor?.pedir());
function pasoAtrasCorte() { if (!lc?.hist.length) return; const h = lc.hist.pop(); lc.p = { izq: h.izq, der: h.der }; lc.perfil = h.perfil; lc.mov = null; if (lc.modo === 'caja') armarCajas(); lc.trazo = null; pintarCorte(); visor?.pedir(); }
// Reflejar (como LutraCAD): la línea del último pie editado pasa al otro, en espejo
$('corteReflejar').addEventListener('click', () => {
  if (!lc) return;
  const de = lc.ultimo, a = de === 'izq' ? 'der' : 'izq';
  // contorno y altura del borde (la altura va por lado interno/externo, así queda en espejo sola)
  lc.hist.push(copiaCorte()); lc.p[a] = lc.p[de].map(q => [...q]);
  // lo editado en esta sesión en el pie de origen pasa al otro (lo que cada pie ya tenía guardado se respeta)
  for (const l of ['interno', 'externo']) lc.perfil[a][l] = Float64Array.from(lc.perfil[de][l], (v, j) => lc.perfil0[a][l][j] + v - lc.perfil0[de][l][j]);
  lc.mov = null; if (lc.modo === 'caja') armarCajas(); pintarCorte(); visor?.pedir();
  mensaje(`Contorno del pie ${de === 'izq' ? 'izquierdo' : 'derecho'} reflejado en el ${a === 'izq' ? 'izquierdo' : 'derecho'}.`);
});
$('lienzo').addEventListener('pointermove', e => {
  if (!lc || e.buttons) return;
  const r = $('lienzo').getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  if (lc.mov?.siguiendo) { if (lc.mov.perfil) moverPerfil(px, py); else moverRegion(px, py); return; }
  lc.cursor = vistaCostado() ? { perfil: tocarPerfil(px, py) } : lc.modo === 'caja' ? {} : { hit: tocarCorte(px, py) }; visor.pedir();
});

// ---- Mover elementos con el ratón (módulos Base y Diseño) ----
// Se agarra el elemento que más sube en el punto tocado y se corre sobre un plano horizontal a la altura de ese
// punto. En el pie derecho "hacia interno" es hacia -X, porque es el espejo del izquierdo.
function agarrarElemento(px, py, ev) {
  if (fijoModulo() || !elegidos.length) return null;
  const toque = puntoDelClic(px, py); if (!toque) return null;
  const v = enVista.find(e => e.pie === toque.pie), g = v.g;
  let q0 = 0, dmin = Infinity;
  for (let q = 0; q < g.x.length; q++) { const dd = (g.x[q] - toque.x) ** 2 + (g.y[q] - toque.y) ** 2; if (dd < dmin) { dmin = dd; q0 = q; } }
  let k = -1, max = 0.3;   // menos de 0,3 mm de elemento en ese punto: no se agarra, la vista gira
  g.aportes.forEach((a, i) => { if (a[q0] > max) { max = a[q0]; k = i; } });
  if (k < 0) return null;
  const ref = g.p.elementos[k].ref, e = elegidos[ref], pie = toque.pie, otro = pie === 'izq' ? 'der' : 'izq';
  const inicio = [...e.mov[pie]], signo = pie === 'izq' ? 1 : -1;
  // qué hace arrastrar: lo elegido en el panel del elemento; Ctrl (o Alt) + arrastrar = girar, como antes
  const modo = ev?.ctrlKey || ev?.altKey ? 'girar' : modoElem, girar = modo === 'girar', giro0 = e.giro[pie], tam0 = [...e.tam[pie]];
  // centro del elemento (promedio pesado de lo que sube): ahí se gira y se agranda
  let cx = 0, cy = 0, sw = 0;
  { const a = g.aportes[k]; for (let q = 0; q < a.length; q++) if (a[q] > 0) { cx += a[q] * g.x[q]; cy += a[q] * g.y[q]; sw += a[q]; } cx /= sw; cy /= sw; }
  const a0 = Math.atan2(toque.x - cx, toque.y - cy);
  // eje largo del elemento en la plantilla (girado): en el derecho el interno es hacia -X
  const gr = (giro0 * Math.PI) / 180, eje = [signo * Math.sin(gr), Math.cos(gr)], perp = [eje[1], -eje[0]];
  const dX0 = toque.x - cx, dY0 = toque.y - cy, l0 = Math.abs(dX0 * eje[0] + dY0 * eje[1]), w0 = Math.abs(dX0 * perp[0] + dY0 * perp[1]), r0 = Math.hypot(dX0, dY0);
  const aLoLargo = l0 >= w0;   // Escala 1D: a lo largo si se agarró más hacia una punta, a lo ancho si hacia un costado
  activo = ref; activoPie = pie; refrescarPosiciones();
  document.querySelector('.visor').classList.add('moviendo');
  return {
    mover(mx, my) {
      const { o, d } = visor.rayo(mx, my); if (Math.abs(d[2]) < 1e-4) return;
      const t = (toque.z - o[2]) / d[2]; if (!(t > 0)) return;
      const X = o[0] + t * d[0] - v.ox, Y = o[1] + t * d[1];
      const tamOk = v => Math.max(40, Math.min(250, Math.round(v)));
      if (modo === 'escala2' && r0 > 1) {
        const f = Math.hypot(X - cx, Y - cy) / r0;
        e.tam[pie] = [tamOk(tam0[0] * f), tamOk(tam0[1] * f)];
        if (e.juntos !== false) e.tam[otro] = [...e.tam[pie]];
      } else if (modo === 'escala1') {
        const dx = X - cx, dy = Y - cy;
        if (aLoLargo && l0 > 1) e.tam[pie] = [tamOk(tam0[0] * Math.abs(dx * eje[0] + dy * eje[1]) / l0), tam0[1]];
        else if (w0 > 1) e.tam[pie] = [tam0[0], tamOk(tam0[1] * Math.abs(dx * perp[0] + dy * perp[1]) / w0)];
        if (e.juntos !== false) e.tam[otro] = [...e.tam[pie]];
      } else if (girar) {
        // ángulo alrededor del centro del elemento, medido en la pantalla del plano; en el pie derecho el
        // sentido se invierte porque es el espejo
        const a = Math.atan2(X - cx, Y - cy), d = ((a - a0) * 180) / Math.PI;
        let gnuevo = giro0 + signo * d;
        gnuevo = ((gnuevo + 540) % 360) - 180;
        e.giro[pie] = Math.max(-90, Math.min(90, Math.round(gnuevo)));
        if (e.juntos !== false) e.giro[otro] = e.giro[pie];
      } else {
        // de medio en medio milímetro, como en la biblioteca
        const r = val => Math.max(-80, Math.min(80, Math.round(val * 2) / 2));
        e.mov[pie] = [r(inicio[0] + (Y - toque.y)), r(inicio[1] + signo * (X - toque.x))];
        if (e.revisar) { delete e.revisar; pintarElementos(); }   // moverlo a mano = ubicación revisada
        if (e.juntos !== false) e.mov[otro] = [...e.mov[pie]];
      }
      refrescarPosiciones(); pedir();
    },
    soltar() { document.querySelector('.visor').classList.remove('moviendo'); },
  };
}

// ---- Panel del elemento elegido (como "Configuración de recursos" de LutraCAD) ----
function pintarPanelElemento() {
  // al cargar la página puede llamarse antes de que existan modulo / lc (están más abajo): entonces no hace nada
  let si;
  try { si = !!elegidos[activo] && !fijoModulo() && !lc; } catch (err) { if (err instanceof ReferenceError) return; throw err; }
  const e = elegidos[activo];
  // la caja se cierra sola si se elige otro elemento, otro pie o se suelta el elemento
  if (cajaEl && (!si || cajaEl.i !== activo || cajaEl.pie !== activoPie)) soltarCajaEl();
  // al elegir un elemento se suelta el escaneo o la muestra elegidos
  if (si && objElegido) { objElegido = null; pintarPanelObjeto(); pedir(); }
  $('panelElemento').hidden = !si; pintarPanelPlantilla(); pintarPanelZona(); if (!si) return;
  $('panelElemento').classList.toggle('con-caja', !!cajaEl);
  $('peCaja').classList.toggle('activo', !!cajaEl); $('peCaja').setAttribute('aria-pressed', !!cajaEl);
  $('peCaja').hidden = !!cajaEl;
  $('peCajaHerr').hidden = !cajaEl;
  if (cajaEl) {
    document.querySelectorAll('[data-caja-el]').forEach(b => b.classList.toggle('activo', b.dataset.cajaEl === cajaEl.herr));
    $('peCajaPaso').disabled = !cajaEl.hist.length;
  }
  pintarCuentaCaja();
  $('peCaja').textContent = e.caja?.[activoPie] ? 'Deformar (cambiado)' : 'Deformar';
  const p = activoPie, def = catalogo.find(x => x.id === e.id);
  $('peNombre').textContent = def?.nombre ?? e.id;
  // en una descarga el número es la profundidad
  $('peAltura').closest('label').firstChild.textContent = def?.descarga ? 'Profundidad ' : 'Altura ';
  $('pePie').textContent = `· pie ${p === 'izq' ? 'izquierdo' : 'derecho'}${e.juntos !== false ? ' (y el otro igual)' : ''}`;
  for (const [id, v] of [['peAltura', e[p]], ['peGiro', e.giro[p]], ['peLargo', e.tam[p][0]], ['peAncho', e.tam[p][1]]])
    if (document.activeElement !== $(id)) $(id).value = fmtMov(v);
  document.querySelectorAll('[data-modo-elem]').forEach(b => b.classList.toggle('activo', b.dataset.modoElem === modoElem));
  $('peColor').value = colorPropio(e) ? e.color.toLowerCase() : aHex(def?.descarga ? COLOR_DESCARGA : COLOR_ELEMENTO);
  $('peColorQuitar').hidden = !colorPropio(e);
  $('peBiblioteca').disabled = !inicio?.agregarABiblioteca;
}
document.querySelectorAll('[data-modo-elem]').forEach(b => b.addEventListener('click', () => { modoElem = b.dataset.modoElem; pintarPanelElemento(); }));
// color del elemento (16/12): solo para verlo en pantalla; no cambia la forma ni lo exportado. El elegido sigue en verde.
$('peColor').addEventListener('input', () => {
  const e = elegidos[activo]; if (!e) return;
  e.color = $('peColor').value; $('peColorQuitar').hidden = false; pedir();
});
$('peColor').addEventListener('change', () => mensaje('Color cambiado. Mientras el elemento está elegido se ve verde; al soltarlo (clic afuera) se ve con su color.'));
$('peColorQuitar').addEventListener('click', () => {
  const e = elegidos[activo]; if (!e) return;
  delete e.color; pintarPanelElemento(); pedir();
});
for (const [id, poner] of [
  ['peAltura', (e, p, v) => { e[p] = Math.max(0, Math.min(15, v)); }],
  ['peGiro', (e, p, v) => { e.giro[p] = Math.max(-90, Math.min(90, v)); }],
  ['peLargo', (e, p, v) => { e.tam[p] = [Math.max(40, Math.min(250, v)), e.tam[p][1]]; }],
  ['peAncho', (e, p, v) => { e.tam[p] = [e.tam[p][0], Math.max(40, Math.min(250, v))]; }],
]) $(id).addEventListener('input', () => {
  const e = elegidos[activo], v = parseFloat($(id).value); if (!e || !Number.isFinite(v)) return;
  poner(e, activoPie, v);
  if (e.juntos !== false) poner(e, activoPie === 'izq' ? 'der' : 'izq', v);
  pintarElementos(); pedir();
});
// Reflejar: lo de este pie (altura, posición, giro y tamaño) pasa al otro, en espejo
$('peReflejar').addEventListener('click', () => {
  const e = elegidos[activo]; if (!e) return;
  const de = activoPie, a = de === 'izq' ? 'der' : 'izq';
  e[a] = e[de]; e.mov[a] = [...e.mov[de]]; e.giro[a] = e.giro[de]; e.tam[a] = [...e.tam[de]];
  // la forma de la caja también (2026-11-19)
  if (e.caja?.[de]) e.caja[a] = JSON.parse(JSON.stringify(e.caja[de])); else if (e.caja) { delete e.caja[a]; if (!e.caja.izq && !e.caja.der) delete e.caja; }
  pintarElementos(); pedir(); mensaje(`Elemento reflejado del pie ${de === 'izq' ? 'izquierdo' : 'derecho'} al ${a === 'izq' ? 'izquierdo' : 'derecho'}.`);
});
$('peBorrar').addEventListener('click', () => { if (activo < 0) return; elegidos.splice(activo, 1); activo = -1; abiertos.clear(); pintarElementos(); pedir(); });
// Añadir a la biblioteca: queda como elemento propio con el tamaño, giro, posición y altura de este pie
$('peBiblioteca').addEventListener('click', async () => {
  const e = elegidos[activo]; if (!e || !inicio?.agregarABiblioteca) return;
  const base = catalogo.find(x => x.id === e.id), p = activoPie;
  const nombre = prompt('Nombre del elemento en la biblioteca:', `${base.nombre} (${e[p]} mm)`); if (!nombre?.trim()) return;
  const def = JSON.parse(JSON.stringify(base)); delete def.propio;
  def.id = 'propio_' + nombre.normalize('NFD').replace(/[^\w]+/g, '_').toLowerCase().slice(0, 30) + '_' + Date.now().toString(36);
  def.nombre = nombre.trim();
  def.inicial = { altura: e[p], mov: [...e.mov[p]], giro: e.giro[p], tam: [...e.tam[p]] };
  // con la forma cambiada con la caja en este diseño, el elemento de la biblioteca queda con esa forma
  if (e.caja?.[p]) def.caja = JSON.parse(JSON.stringify(e.caja[p]));
  try { await inicio.agregarABiblioteca(def); mensaje(`"${def.nombre}" quedó en la biblioteca (con su tamaño, giro y posición).`); }
  catch (err) { mensaje('No se pudo guardar en la biblioteca: ' + err.message, false); }
});

// ---- Caja del elemento en el diseño (Ernesto, 2026-11-19) ----
// Como la caja de la línea de corte, pero sobre el elemento elegido: 5 × 5 puntos que cambian su forma (la misma caja
// que "Editar forma con la caja" de la biblioteca), solo en este diseño. Los puntos viven en las coordenadas (u, v)
// del elemento; para dibujarlos y arrastrarlos se usa la malla, porque el motor dice de qué (u, v) viene cada punto
// (así siguen la posición, el giro, el tamaño y el margen para pulir sin repetir esas cuentas).
const CAJA_EL_N = 5;
const cajaInicial = (c, i) => { const j = Math.floor(i / CAJA_EL_N), k = i % CAJA_EL_N; return [c.u0 + (j / (CAJA_EL_N - 1)) * (c.u1 - c.u0), c.v0 + (k / (CAJA_EL_N - 1)) * (c.v1 - c.v0)]; };
const copiaCajas = e => (e?.caja ? JSON.parse(JSON.stringify(e.caja)) : null);
// (u, v) del elemento ↔ punto de la plantilla, con el punto de malla más cercano y su gradiente (lineal entre puntos)
function mapaCajaEl() {
  if (!cajaEl || !visor) return null;
  const v = enVista.find(x => x.pie === cajaEl.pie); if (!v) return null;
  const g = v.g, k = g.p.elementos?.findIndex(x => x.ref === cajaEl.i), uv = k >= 0 ? g.uvs?.[k] : null;
  if (!uv) return null;
  const n = g.x.length, nr = g.nr, L = g.p.largo, A = 90;   // mm aproximados por unidad de u y de v
  // jacobiano en q: d(u, v) = J · d(x, y), con dos vecinos de la malla (a lo ancho y a lo largo)
  const jac = q => {
    const i = Math.floor(q / nr), kk = q % nr, qa = kk < nr - 1 ? q + 1 : q - 1, qb = i < g.ns - 1 ? q + nr : q - nr;
    const ax = g.x[qa] - g.x[q], ay = g.y[qa] - g.y[q], au = uv[2 * qa] - uv[2 * q], av = uv[2 * qa + 1] - uv[2 * q + 1];
    const bx = g.x[qb] - g.x[q], by = g.y[qb] - g.y[q], bu = uv[2 * qb] - uv[2 * q], bv = uv[2 * qb + 1] - uv[2 * q + 1];
    const det = ax * by - ay * bx; if (Math.abs(det) < 1e-9) return null;
    const i0 = by / det, i1 = -bx / det, i2 = -ay / det, i3 = ax / det;
    return [au * i0 + bu * i2, au * i1 + bu * i3, av * i0 + bv * i2, av * i1 + bv * i3];
  };
  return {
    ox: v.ox, pie: v.pie,
    // (u, v) → [x, y, z] del mundo (para dibujar)
    aMundo(u, w) {
      let q0 = 0, dmin = Infinity;
      for (let q = 0; q < n; q++) { const d = ((uv[2 * q] - u) * L) ** 2 + ((uv[2 * q + 1] - w) * A) ** 2; if (d < dmin) { dmin = d; q0 = q; } }
      let x = g.x[q0], y = g.y[q0]; const J = jac(q0);
      if (J) {
        const du = u - uv[2 * q0], dv = w - uv[2 * q0 + 1], det = J[0] * J[3] - J[1] * J[2];
        if (Math.abs(det) > 1e-12) {
          let dx = (J[3] * du - J[1] * dv) / det, dy = (-J[2] * du + J[0] * dv) / det;
          const l = Math.hypot(dx, dy); if (l > 60) { dx *= 60 / l; dy *= 60 / l; }
          x += dx; y += dy;
        }
      }
      return [x + v.ox, y, g.z[q0] + 0.3];
    },
    // [x, y] de la plantilla (sin el corrimiento de la vista) → (u, v)
    aUV(x, y) {
      let q0 = 0, dmin = Infinity;
      for (let q = 0; q < n; q++) { const d = (g.x[q] - x) ** 2 + (g.y[q] - y) ** 2; if (d < dmin) { dmin = d; q0 = q; } }
      const J = jac(q0), dx = x - g.x[q0], dy = y - g.y[q0];
      return J ? [uv[2 * q0] + J[0] * dx + J[1] * dy, uv[2 * q0 + 1] + J[2] * dx + J[3] * dy] : [uv[2 * q0], uv[2 * q0 + 1]];
    },
  };
}
// caja nueva para un pie: la de la biblioteca (si el elemento ya trae una) o un cuadro parejo alrededor del elemento
function cajaNueva(e) {
  const def = catalogo.find(x => x.id === e.id);
  if (def?.caja?.d?.length === 25) return { ...JSON.parse(JSON.stringify(def.caja)), nf: 5, nc: 5 };
  return { ...recuadroElemento(def), nf: 5, nc: 5, d: Array.from({ length: 25 }, () => [0, 0]) };
}
function abrirCajaEl() {
  const e = elegidos[activo]; if (!e || lc) return;
  const pie = activoPie, otro = pie === 'izq' ? 'der' : 'izq';
  e.caja ??= {};
  if (!e.caja[pie]) e.caja[pie] = e.juntos !== false && e.caja[otro] ? JSON.parse(JSON.stringify(e.caja[otro])) : cajaNueva(e);
  if (e.juntos !== false && !e.caja[otro]) e.caja[otro] = JSON.parse(JSON.stringify(e.caja[pie]));
  cajaEl = { i: activo, pie, herr: cajaEl?.herr ?? 'mover', sel: new Set(), hist: [], lazo: null };
  visor?.vista('arriba'); pintarPanelElemento(); pedir();
}
// sin cambios la caja no se guarda (el elemento vuelve a la forma de la biblioteca)
function soltarCajaEl() {
  if (!cajaEl) return;
  const e = elegidos[cajaEl.i]; cajaEl = null;
  if (e?.caja) {
    for (const p of ['izq', 'der']) if (e.caja[p] && !cajaValida(e.caja[p])) delete e.caja[p];
    if (!e.caja.izq && !e.caja.der) delete e.caja;
  }
  pedir();
}
function cerrarCajaEl() { soltarCajaEl(); pintarPanelElemento(); }
function pasoCajaEl() {
  const e = elegidos[cajaEl?.i]; if (!e || !cajaEl.hist.length) return;
  e.caja = cajaEl.hist.pop() ?? {}; cajaEl.sel.clear(); pintarPanelElemento(); pedir();
}
// después de cambiar la caja de un pie: si el elemento se mueve igual en los dos pies, el otro queda igual
function copiarCajaAlOtro(e, pie) {
  if (e.juntos === false) return;
  e.caja[pie === 'izq' ? 'der' : 'izq'] = JSON.parse(JSON.stringify(e.caja[pie]));
}
function puntosCajaEl(m) {
  const e = elegidos[cajaEl.i], c = e?.caja?.[cajaEl.pie]; if (!c) return null;
  return c.d.map((d, i) => { const [u, w] = cajaInicial(c, i); return m.aMundo(u + d[0], w + d[1]); });
}
function agarrarCajaEl(px, py, ev) {
  const m = mapaCajaEl(), e = elegidos[cajaEl.i], pie = cajaEl.pie, c = e?.caja?.[pie];
  if (!m || !c) return null;
  const W = puntosCajaEl(m), S = W.map(w => visor.proyectar(w)), herr = cajaEl.herr, sel = cajaEl.sel;
  if (herr === 'lazo') {
    cajaEl.lazo = [[px, py]]; if (!ev?.shiftKey) sel.clear();
    return {
      mover(x, y) { const u = cajaEl.lazo.at(-1); if (Math.hypot(x - u[0], y - u[1]) > 3) { cajaEl.lazo.push([x, y]); visor.pedir(); } },
      soltar() {
        const L = cajaEl.lazo; cajaEl.lazo = null;
        const adentro = (x, y) => { let si = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const [xi, yi] = L[i], [xj, yj] = L[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) si = !si; } return si; };
        if (L.length > 2) S.forEach((s, i) => { if (s && adentro(s.x, s.y)) sel.add(i); });
        visor.pedir();
      },
    };
  }
  let hit = -1, dmin = 14;   // 14 px: más fácil de agarrar (con 10 un clic apenas al lado soltaba la selección)
  S.forEach((s, i) => { if (!s) return; const d = Math.hypot(s.x - px, s.y - py); if (d < dmin) { dmin = d; hit = i; } });
  // fuera de los puntos (2026-11-24, Ernesto: "como en LutraCAD"): arrastrar dibuja un rectángulo que elige los puntos
  // de adentro (con Mayús se suman a los que ya estaban); un clic sin arrastrar suelta la selección. La vista se
  // sigue girando con el botón derecho y acercando con la rueda.
  if (hit < 0) {
    const previos = new Set(sel), suma = !!ev?.shiftKey;
    cajaEl.rect = null;
    return {
      mover(x, y) {
        if (!cajaEl.rect && Math.hypot(x - px, y - py) < 4) return;
        cajaEl.rect = [px, py, x, y];
        const [x0, x1] = [Math.min(px, x), Math.max(px, x)], [y0, y1] = [Math.min(py, y), Math.max(py, y)];
        sel.clear(); if (suma) for (const i of previos) sel.add(i);
        S.forEach((s, i) => { if (s && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1) sel.add(i); });
        pintarCuentaCaja(); visor.pedir();
      },
      soltar() { if (!cajaEl.rect && !suma) sel.clear(); cajaEl.rect = null; pintarCuentaCaja(); visor.pedir(); },
    };
  }
  if (ev?.shiftKey) { sel.has(hit) ? sel.delete(hit) : sel.add(hit); pintarCuentaCaja(); visor.pedir(); return { mover() {}, soltar() {} }; }
  if (!sel.has(hit)) { sel.clear(); sel.add(hit); }
  pintarCuentaCaja();
  // el ratón se lleva a un plano horizontal a la altura del punto tocado
  const z0 = W[hit][2];
  const enPlano = (x, y) => { const { o, d } = visor.rayo(x, y); if (Math.abs(d[2]) < 1e-9) return null; const t = (z0 - o[2]) / d[2]; return [o[0] + t * d[0] - m.ox, o[1] + t * d[1]]; };
  const q0 = enPlano(px, py); if (!q0) return { mover() {}, soltar() {} };
  const antes = W.map(w => [w[0] - m.ox, w[1]]), idx = [...sel], grupo = idx.length > 1 ? idx : antes.map((_, i) => i);
  // centro para girar y escalar: el de los puntos elegidos, o el de la caja si es uno solo
  const C = [grupo.reduce((a, i) => a + antes[i][0], 0) / grupo.length, grupo.reduce((a, i) => a + antes[i][1], 0) / grupo.length];
  const r0 = [q0[0] - C[0], q0[1] - C[1]], eje = Math.abs(r0[0]) > Math.abs(r0[1]) ? 0 : 1;
  let guardado = false;
  return {
    mover(x, y) {
      const q = enPlano(x, y); if (!q) return;
      if (!guardado) { cajaEl.hist.push(copiaCajas(e)); if (cajaEl.hist.length > 40) cajaEl.hist.shift(); guardado = true; $('peCajaPaso').disabled = false; }
      const r = [q[0] - C[0], q[1] - C[1]];
      for (const i of idx) {
        const a = antes[i]; let nn;
        if (herr === 'mover') nn = [a[0] + q[0] - q0[0], a[1] + q[1] - q0[1]];
        else if (herr === 'girar') {
          const gg = Math.atan2(r[1], r[0]) - Math.atan2(r0[1], r0[0]), cg = Math.cos(gg), sg = Math.sin(gg), dx = a[0] - C[0], dy = a[1] - C[1];
          nn = [C[0] + dx * cg - dy * sg, C[1] + dx * sg + dy * cg];
        } else if (herr === 'escala2') {
          const k = Math.hypot(r[0], r[1]) / Math.max(Math.hypot(r0[0], r0[1]), 1); nn = [C[0] + (a[0] - C[0]) * k, C[1] + (a[1] - C[1]) * k];
        } else {
          const k = Math.abs(r0[eje]) > 1 ? r[eje] / r0[eje] : 1; nn = [...a]; nn[eje] = C[eje] + (a[eje] - C[eje]) * k;
        }
        const uvN = m.aUV(nn[0], nn[1]); if (!Number.isFinite(uvN[0]) || !Number.isFinite(uvN[1])) continue;
        const [u0, w0] = cajaInicial(c, i);
        c.d[i] = [Math.min(Math.max(uvN[0] - u0, -1), 1), Math.min(Math.max(uvN[1] - w0, -1), 1)];
      }
      copiarCajaAlOtro(e, pie); pedir();
    },
    soltar() { visor.pedir(); },
  };
}
function dibujarCajaEl(c) {
  if (!cajaEl) return;
  const m = mapaCajaEl(); if (!m) return;
  const W = puntosCajaEl(m); if (!W) return;
  const S = W.map(w => visor.proyectar(w)); if (S.some(s => !s)) return;
  c.save(); c.setLineDash([2, 3]); c.strokeStyle = 'rgba(30,40,60,.6)'; c.lineWidth = 1;
  for (let j = 0; j < CAJA_EL_N; j++) { c.beginPath(); for (let k = 0; k < CAJA_EL_N; k++) { const s = S[j * CAJA_EL_N + k]; k ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y); } c.stroke(); }
  for (let k = 0; k < CAJA_EL_N; k++) { c.beginPath(); for (let j = 0; j < CAJA_EL_N; j++) { const s = S[j * CAJA_EL_N + k]; j ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y); } c.stroke(); }
  c.restore();
  S.forEach((s, i) => {
    const el = cajaEl.sel.has(i);
    c.beginPath(); c.arc(s.x, s.y, el ? 5 : 4, 0, 7);
    c.fillStyle = el ? '#12b33c' : '#fff'; c.fill(); c.strokeStyle = el ? '#0a6b24' : '#1e2a3c'; c.lineWidth = 1.5; c.stroke();
  });
  if (cajaEl.lazo?.length > 1) {
    c.save(); c.setLineDash([4, 3]); c.strokeStyle = '#e0661b'; c.lineWidth = 1.5; c.beginPath();
    cajaEl.lazo.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.stroke(); c.restore();
  }
  // rectángulo de selección
  if (cajaEl.rect) {
    const [a, b, x, y] = cajaEl.rect;
    c.save(); c.fillStyle = 'rgba(18,179,60,.08)'; c.fillRect(Math.min(a, x), Math.min(b, y), Math.abs(x - a), Math.abs(y - b));
    c.setLineDash([4, 3]); c.strokeStyle = '#12b33c'; c.lineWidth = 1.2; c.strokeRect(Math.min(a, x), Math.min(b, y), Math.abs(x - a), Math.abs(y - b)); c.restore();
  }
}
// cuántos puntos de la caja están elegidos (en el panel del elemento)
function pintarCuentaCaja() {
  const el = $('peCajaCuenta'); if (!el) return;
  const n = cajaEl?.sel.size ?? 0;
  el.textContent = !cajaEl ? '' : n ? `${n} ${n === 1 ? 'punto elegido' : 'puntos elegidos'}: arrastre uno para moverlos juntos · Esc suelta` : 'Ningún punto elegido: arrastre en el vacío para elegir con un rectángulo · Ctrl+A todos';
}
$('peCaja').addEventListener('click', () => (cajaEl ? cerrarCajaEl() : abrirCajaEl()));
$('peCajaListo').addEventListener('click', cerrarCajaEl);
$('peCajaPaso').addEventListener('click', pasoCajaEl);
$('peCajaReset').addEventListener('click', () => {
  const e = elegidos[cajaEl?.i]; if (!e) return;
  cajaEl.hist.push(copiaCajas(e)); cajaEl.sel.clear();
  const def = catalogo.find(x => x.id === e.id), fresca = () => ({ ...recuadroElemento({ ...def, caja: undefined }), nf: 5, nc: 5, d: Array.from({ length: 25 }, () => [0, 0]) });
  // vuelve a la forma de la biblioteca: la caja de la biblioteca si la trae, si no un cuadro sin cambios
  e.caja[cajaEl.pie] = def?.caja ? cajaNueva(e) : fresca();
  copiarCajaAlOtro(e, cajaEl.pie); pintarPanelElemento(); pedir();
});
document.querySelectorAll('[data-caja-el]').forEach(b => b.addEventListener('click', () => { if (cajaEl) { cajaEl.herr = b.dataset.cajaEl; pintarPanelElemento(); visor?.pedir(); } }));

// ---- Plantilla elegida (Ernesto, 2026-11-16) ----
// Clic en una plantilla (fuera de los elementos) la elige: aparece su panel con "Línea de corte" y "Reflejar", como
// en LutraCAD. Clic en el fondo o Esc la suelta.
let plantillaElegida = null;
const nombrePie = p => (p === 'izq' ? 'izquierda' : 'derecha');
function pintarPanelPlantilla() {
  let si;
  try { si = !!plantillaElegida && !elegidos[activo] && !fijoModulo() && !lc; } catch (err) { if (err instanceof ReferenceError) return; throw err; }
  $('panelPlantilla').hidden = !si; if (!si) return;
  const de = plantillaElegida, a = de === 'izq' ? 'der' : 'izq';
  $('ppNombre').textContent = `Plantilla ${nombrePie(de)}`;
  $('ppReflejar').textContent = `Reflejar en la ${nombrePie(a)}`;
  $('ppReflejar').title = `La plantilla ${nombrePie(a)} queda igual a la ${nombrePie(de)}, en espejo`;
  $('ppNota').textContent = $('ppConElementos').checked
    ? `La ${nombrePie(a)} queda igual a la ${nombrePie(de)}, en espejo: alturas, correcciones, contorno, altura del borde, elementos y zonas. El contacto total sigue el escaneo de cada pie. Se deshace con Ctrl+Z.`
    : `Reflejar copia a la ${nombrePie(a)} solo la plantilla: alturas, correcciones, contorno y altura del borde. Los elementos y zonas no cambian. Se deshace con Ctrl+Z.`;
}
$('ppConElementos').addEventListener('change', pintarPanelPlantilla);

// ---- Zonas dibujadas a mano (Ernesto, 2026-11-22, propuesta C) ----
// Relleno = prótesis de dedos (sube); descarga hueca = la hunde. Se dibujan con los botones Descarga y Prótesis: clic para cada punto
// del contorno sobre la plantilla (fuera de ella también, a la altura del piso), clic en el primero o Enter cierra.
// Clic en una zona la elige y abre su panel (tipo, altura, borde suave, copiar al otro pie, redibujar, eliminar).
const ZONA_NUEVA = { relleno: { altura: 15, borde: 5 }, descarga: { altura: 3, borde: 4 } };
let tipoZonaNueva = 'descarga';
let curvaNueva = false;
let formaNueva = null;   // 'ovalo' con el botón Óvalo (16/12): un clic pone el centro
// Descarga en óvalo (Ernesto, 16/12): z.ovalo = { largo, ancho, giro } en mm y grados; z.puntos es el óvalo ya hecho
// (48 puntos alrededor de su centro), así se dibuja, se elige, se mueve y se copia como cualquier zona. Largo va hacia
// los dedos y ancho de lado a lado; el giro del pie derecho va en espejo (el mismo número queda simétrico).
function puntosOvalo(cx, cy, o, pie) {
  const a = (pie === 'der' ? -1 : 1) * (o.giro || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), R = [], r2 = n => Math.round(n * 100) / 100;
  for (let i = 0; i < 48; i++) { const t = 2 * Math.PI * i / 48, x = o.ancho / 2 * Math.cos(t), y = o.largo / 2 * Math.sin(t); R.push([r2(cx + x * c - y * s), r2(cy + x * s + y * c)]); }
  return R;
}
const centroZona = z => { let x = 0, y = 0; for (const [a, b] of z.puntos) { x += a; y += b; } return [x / z.puntos.length, y / z.puntos.length]; };
const OVALO_NUEVO = { largo: 30, ancho: 20, giro: 0 };   // esquinas curvas (16/12): la zona nueva sale como la última que se cambió
const dentroDe = (P, X, Y) => {
  let d = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[j], [bx, by] = P[i]; if ((ay > Y) !== (by > Y) && X < ax + ((Y - ay) * (bx - ax)) / (by - ay)) d = !d; }
  return d;
};
function zonaEn(pie, x, y) { for (let k = zonas.length - 1; k >= 0; k--) if (zonas[k].pie === pie && dentroDe(contornoZona(zonas[k]), x, y)) return k; return -1; }
// Esquinas curvas (Ernesto, 16/12): con z.curva el contorno es una curva suave cerrada que pasa por los mismos puntos
// (Catmull-Rom centrípeta: no hace rulos ni se pasa de largo entre puntos muy juntos). Con 4 o 5 puntos sale un óvalo.
// Los puntos que se ven y se agarran son los mismos; solo cambia la línea entre ellos.
function contornoZona(z) {
  const P = z.puntos, n = P.length;
  if (!z.curva || z.ovalo || n < 3) return P;
  const pasos = Math.max(4, Math.min(16, Math.floor(160 / n))), R = [];
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    const dt = (a, b) => Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]) ** 0.5, 1e-3);
    const t1 = dt(p0, p1), t2 = t1 + dt(p1, p2), t3 = t2 + dt(p2, p3);
    for (let s = 0; s < pasos; s++) {
      const t = t1 + (t2 - t1) * s / pasos, L = (a, b, ta, tb) => [0, 1].map(k => ((tb - t) * a[k] + (t - ta) * b[k]) / (tb - ta));
      const A1 = L(p0, p1, 0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
      const B1 = L(A1, A2, 0, t2), B2 = L(A2, A3, t1, t3);
      R.push(L(B1, B2, t1, t2));
    }
  }
  return R;
}
// punto de un pie (mm) a la pantalla, apoyado en la cara de arriba
function proyectarPie(pie, [x, y]) {
  const v = enVista.find(e => e.pie === pie); if (!v || !visor) return null;
  const z = grillaDe(v.g).leer(x, y)?.z ?? 0;
  return visor.proyectar([x + v.ox, y, z + 0.2]);
}
// Descarga de apófisis (Ernesto, 19/12): una descarga pegada al borde de afuera. z.apofisis = true; usa z.ovalo con el
// centro en el borde (se ve la mitad de adentro): ovalo.ancho es el doble de lo que entra, y z.borde = mm de subida
// suave hacia la copa. El motor la mide desde el borde, así que aquí solo se acomoda el dibujo al borde.
const APOFISIS_NUEVA = { largo: 40, ancho: 44, giro: 0 }, SUBIDA_APOFISIS = 20, HUECO_APOFISIS = 1.5;   // z.hueco: mm que el óvalo baja de más (21/12)
const filaExterna = (g, pie, y) => { const ext = pie === 'der' ? 1 : -1, f = bordeExterno(g.x, g.y, g.z, g.nr, ext)(y); return { ...f, x: ext * f.x }; };
function pegarApofisis(r) {
  for (const z of zonas) {
    if (!z.apofisis || !r[z.pie]) continue;
    const [cx, cy] = centroZona(z), x = filaExterna(r[z.pie], z.pie, cy).x;
    if (Math.abs(x - cx) > 0.3) z.puntos = puntosOvalo(x, cy, z.ovalo, z.pie);
  }
}
function clicZona(px, py) {
  let p = puntoDelClicExacto(px, py) ?? puntoDelClic(px, py);
  if (formaNueva === 'apofisis' && !dibujoZona) {
    const v = p && enVista.find(e => e.pie === p.pie); if (!v) return;
    // profundidad de entrada: el borde queda 1 mm más alto que la plantilla de al lado
    const f = filaExterna(v.g, p.pie, p.y), o = { ...APOFISIS_NUEVA };
    zonas.push({ pie: p.pie, tipo: 'descarga', apofisis: true, altura: Math.max(1, Math.round((f.alto - f.adentro - 1) * 2) / 2), borde: SUBIDA_APOFISIS, hueco: HUECO_APOFISIS, ovalo: o, puntos: puntosOvalo(f.x, p.y, o, p.pie) });
    usarHerramienta('zona'); elegirZona(zonas.length - 1);
    mensaje('Descarga de apófisis puesta: arrástrela a lo largo del borde para ubicarla y ajuste sus medidas en el panel. Se deshace con Ctrl+Z.');
    return;
  }
  if (formaNueva === 'ovalo' && !dibujoZona) {
    if (!p) return;
    const o = { ...OVALO_NUEVO };
    zonas.push({ pie: p.pie, tipo: 'descarga', ...ZONA_NUEVA.descarga, ovalo: o, puntos: puntosOvalo(p.x, p.y, o, p.pie) });
    usarHerramienta('zona'); elegirZona(zonas.length - 1);
    mensaje('Óvalo puesto: cambie su largo, ancho y giro en el panel; arrástrelo para correrlo. Se deshace con Ctrl+Z.');
    return;
  }
  // ya empezada: un clic fuera de la plantilla también vale (en el piso), para que la zona llegue hasta el borde
  if (!p && dibujoZona) {
    const v = enVista.find(e => e.pie === dibujoZona.pie), { o, d } = visor.rayo(px, py);
    if (v && Math.abs(d[2]) > 1e-6) { const t = -o[2] / d[2]; if (t > 0) p = { pie: v.pie, x: o[0] + t * d[0] - v.ox, y: o[1] + t * d[1] }; }
  }
  if (!p) return;
  if (!dibujoZona) dibujoZona = { pie: p.pie, puntos: [], rehace: -1 };
  if (p.pie !== dibujoZona.pie) { mensaje('La zona se dibuja sobre un solo pie: ciérrela (Enter) o cancélela (Esc) antes de pasar al otro.', false); return; }
  const P = dibujoZona.puntos;
  // clic sobre el primer punto (a 10 px en pantalla) con 3 o más: cierra
  if (P.length >= 3) { const s = proyectarPie(dibujoZona.pie, P[0]); if (s && Math.hypot(s.x - px, s.y - py) < 10) { cerrarZona(); return; } }
  P.push([Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]); visor.pedir();
}
function cerrarZona() {
  const dz = dibujoZona;
  if (!dz || dz.puntos.length < 3) { mensaje('Una zona necesita al menos 3 puntos.', false); return; }
  dibujoZona = null; cursorZona = null;
  let k = dz.rehace;
  if (k >= 0 && zonas[k]) { zonas[k].puntos = dz.puntos; delete zonas[k].ovalo; }
  else { zonas.push({ pie: dz.pie, tipo: tipoZonaNueva, puntos: dz.puntos, ...ZONA_NUEVA[tipoZonaNueva], ...(curvaNueva ? { curva: true } : {}) }); k = zonas.length - 1; }
  if (zonando) usarHerramienta('zona');   // se apaga la herramienta: lo que sigue es ajustar la zona en su panel
  elegirZona(k);
  mensaje(`Zona lista (${zonas[k].tipo === 'relleno' ? 'prótesis' : 'descarga hueca'}): ajuste su altura y su borde en el panel. Se deshace con Ctrl+Z.`);
}
function elegirZona(k) {
  if (k >= 0 && dibElegido) { dibElegido = null; pintarDibujos(); }
  zonaElegida = k;
  if (k >= 0 && activo >= 0) { activo = -1; refrescarPosiciones(); }
  pintarPanelZona(); pedir();
}
// Descarga de apófisis que vino de la indicación (28/12): se confirma su lugar igual que los elementos
function pintarZonasRevisar() {
  let c = $('zonasRevisar'); if (!c) { c = document.createElement('div'); c.id = 'zonasRevisar'; $('listaElementos').after(c);
    c.addEventListener('click', ev => {
      const { verZona, zonaRevisada } = ev.target.closest('button')?.dataset ?? {};
      if (verZona != null) elegirZona(+verZona);
      if (zonaRevisada != null && zonas[+zonaRevisada]) { const z = zonas[+zonaRevisada];
        for (const q of z.fascitis ? zonas.filter(q => q.fascitis && q.pie === z.pie) : [z]) delete q.revisar;   // la de fascitis son varias piezas: se confirman juntas
        pintarZonasRevisar(); pedir(); }
    }); }
  c.innerHTML = zonas.map((z, k) => (z.revisar && !(z.fascitis && zonas.findIndex(q => q.fascitis && q.revisar && q.pie === z.pie) < k) ? `<div class="elemento descarga"><div class="cab"><span>${z.fascitis ? 'Descarga de fascitis plantar' : 'Descarga de apófisis'} · ${nombrePie(z.pie)}</span></div>
    <div class="por-revisar">De la indicación: revise su ubicación (arrástrela en el 3D) <button data-ver-zona="${k}">Mostrar</button> <button data-zona-revisada="${k}">Ubicación revisada</button></div></div>` : '')).join('');
}
function pintarPanelZona() {
  pintarZonasRevisar();
  const z = zonas[zonaElegida];
  let si; try { si = !!z && !fijoModulo() && !lc; } catch (err) { if (err instanceof ReferenceError) return; throw err; }
  $('panelZona').hidden = !si; if (!si) return;
  const relleno = z.tipo === 'relleno';
  const apo = !!z.apofisis;
  $('pzNombre').textContent = `${relleno ? 'Prótesis' : apo ? 'Descarga de apófisis' : z.fascitis ? 'Descarga de fascitis' : 'Descarga hueca'} · ${nombrePie(z.pie)}`;
  $('pzTipos').hidden = $('pzForma').hidden = $('pzFilaGiro').hidden = $('pzRedibujar').hidden = apo;
  $('pzEtqBorde').textContent = apo ? 'Subida a la copa' : 'Borde suave';
  document.querySelectorAll('[data-tipo-zona]').forEach(b => b.classList.toggle('activo', b.dataset.tipoZona === z.tipo));
  $('pzEtqAltura').textContent = relleno ? 'Altura' : apo ? 'Bajar el borde' : 'Profundidad';
  $('pzFondo').hidden = relleno || apo;
  document.querySelectorAll('[data-fondo-zona]').forEach(b => b.classList.toggle('activo', b.dataset.fondoZona === (z.fondo === 'plano' ? 'plano' : 'forma')));
  document.querySelectorAll('[data-esquinas-zona]').forEach(b => b.classList.toggle('activo', b.dataset.esquinasZona === (z.curva ? 'curvas' : 'rectas')));
  document.querySelectorAll('[data-forma-zona]').forEach(b => b.classList.toggle('activo', b.dataset.formaZona === (z.ovalo ? 'ovalo' : 'dibujada')));
  $('pzEsquinas').hidden = !!z.ovalo; $('pzOvalo').hidden = !z.ovalo;
  if (z.ovalo) for (const [id, k] of [['pzOvLargo', 'largo'], ['pzOvAncho', 'ancho'], ['pzOvGiro', 'giro']]) if (document.activeElement !== $(id)) $(id).value = apo && k === 'ancho' ? z.ovalo.ancho / 2 : z.ovalo[k];
  if (document.activeElement !== $('pzAltura')) $('pzAltura').value = z.altura;
  if (document.activeElement !== $('pzBorde')) $('pzBorde').value = z.borde;
  $('pzFilaHueco').hidden = !apo; if (document.activeElement !== $('pzHueco')) $('pzHueco').value = z.hueco ?? 0;
  $('pzAyuda').textContent = apo ? 'Baja el borde de afuera. Hacia el talón sube suave hasta la copa; hacia los dedos el borde no vuelve a subir. El óvalo baja además lo que diga "Hundir el óvalo", sin dejar menos de 1 mm de espesor.'
    : relleno ? 'Sube la plantilla dentro del contorno dibujado (prótesis de dedos).'
    : z.fondo === 'plano' ? 'Fondo plano: horizontal, la profundidad debajo del punto más alto de la zona. Nunca deja la plantilla más fina que el espesor mínimo.'
    : 'Cada punto baja la profundidad desde donde estaba (el fondo copia la forma). Nunca deja la plantilla más fina que el espesor mínimo.';
}
document.querySelectorAll('[data-fondo-zona]').forEach(b => b.addEventListener('click', () => {
  const z = zonas[zonaElegida]; if (!z) return;
  if (b.dataset.fondoZona === 'plano') z.fondo = 'plano'; else delete z.fondo;
  pintarPanelZona(); pedir();
}));
// Forma de la zona (16/12): dibujada a mano u óvalo con medidas. Al pasar a óvalo toma el largo y ancho de lo dibujado;
// al volver a dibujada queda el óvalo como 8 puntos con esquinas curvas, para seguir ajustándolo a mano.
document.querySelectorAll('[data-forma-zona]').forEach(b => b.addEventListener('click', () => {
  const z = zonas[zonaElegida]; if (!z || (b.dataset.formaZona === 'ovalo') === !!z.ovalo) return;
  const [cx, cy] = centroZona(z);
  if (b.dataset.formaZona === 'ovalo') {
    const P = contornoZona(z), xs = P.map(q => q[0]), ys = P.map(q => q[1]), r = n => Math.max(3, Math.round(n));
    z.ovalo = { largo: r(Math.max(...ys) - Math.min(...ys)), ancho: r(Math.max(...xs) - Math.min(...xs)), giro: 0 };
    z.puntos = puntosOvalo((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2, z.ovalo, z.pie);
  } else { z.puntos = z.puntos.filter((q, i) => i % 6 === 0); z.curva = true; delete z.ovalo; }
  pintarPanelZona(); pedir();
}));
for (const [id, k, min, max] of [['pzOvLargo', 'largo', 3, 250], ['pzOvAncho', 'ancho', 3, 150], ['pzOvGiro', 'giro', -180, 180]])
  $(id).addEventListener('input', () => {
    const z = zonas[zonaElegida], v = parseFloat($(id).value); if (!z?.ovalo || !Number.isFinite(v)) return;
    const [cx, cy] = centroZona(z); z.ovalo[k] = Math.min(Math.max(z.apofisis && k === 'ancho' ? 2 * v : v, min), max); z.puntos = puntosOvalo(cx, cy, z.ovalo, z.pie); pedir();
  });
document.querySelectorAll('[data-esquinas-zona]').forEach(b => b.addEventListener('click', () => {
  const z = zonas[zonaElegida]; if (!z) return;
  curvaNueva = b.dataset.esquinasZona === 'curvas';
  if (curvaNueva) z.curva = true; else delete z.curva;
  pintarPanelZona(); pedir();
}));
document.querySelectorAll('[data-tipo-zona]').forEach(b => b.addEventListener('click', () => {
  const z = zonas[zonaElegida]; if (!z || z.tipo === b.dataset.tipoZona) return;
  z.tipo = tipoZonaNueva = b.dataset.tipoZona; Object.assign(z, ZONA_NUEVA[z.tipo]); pintarPanelZona(); pedir();
}));
for (const [id, k, max] of [['pzAltura', 'altura', 40], ['pzBorde', 'borde', 30]])
  $(id).addEventListener('input', () => { const z = zonas[zonaElegida], v = parseFloat($(id).value); if (!z || !Number.isFinite(v)) return; z[k] = Math.min(Math.max(v, 0.5), max); pedir(); });
$('pzHueco').addEventListener('input', () => { const z = zonas[zonaElegida], v = parseFloat($('pzHueco').value); if (!z?.apofisis || !Number.isFinite(v)) return; z.hueco = Math.min(Math.max(v, 0), 10); pedir(); });
$('pzCerrar').addEventListener('click', () => elegirZona(-1));
$('pzBorrar').addEventListener('click', () => { if (zonaElegida < 0) return; zonas.splice(zonaElegida, 1); elegirZona(-1); });
$('pzReflejar').addEventListener('click', () => {
  const z = zonas[zonaElegida]; if (!z) return;
  // el pie derecho es el izquierdo en espejo (x al revés)
  zonas.push({ ...z, pie: z.pie === 'izq' ? 'der' : 'izq', puntos: z.puntos.map(([x, y]) => [-x, y]), ...(z.ovalo ? { ovalo: { ...z.ovalo } } : {}) });
  mensaje(`Zona copiada a la plantilla ${nombrePie(z.pie === 'izq' ? 'der' : 'izq')}.`); elegirZona(zonas.length - 1);
});
$('pzRedibujar').addEventListener('click', () => {
  const z = zonas[zonaElegida]; if (!z) return;
  if (zonando) usarHerramienta('zona');
  tipoZonaNueva = z.tipo; formaNueva = null; usarHerramienta('zona');
  dibujoZona = { pie: z.pie, puntos: [], rehace: zonaElegida }; visor?.pedir();
});
// Arrastrar una zona ya cerrada (Ernesto, 2026-11-22): agarrada por un punto de la elegida, se mueve solo ese punto;
// agarrada por adentro, se mueve entera sin cambiar su forma. Mientras se arrastra solo se redibuja el contorno; la
// plantilla se recalcula al soltar.
function agarrarZona(px, py) {
  if (fijoModulo() || !zonas.length || dibujoZona) return null;
  let k = -1, punto = -1, ancla = null;
  const z0 = zonas[zonaElegida];
  if (z0 && !z0.ovalo) z0.puntos.forEach((q, i) => { const s = proyectarPie(z0.pie, q); if (s && Math.hypot(s.x - px, s.y - py) < 9 && punto < 0) { punto = i; k = zonaElegida; ancla = q; } });
  if (k < 0) {
    const p = puntoDelClic(px, py); if (!p) return null;
    k = zonaEn(p.pie, p.x, p.y); if (k < 0) return null;
    ancla = [p.x, p.y];
  }
  const z = zonas[k], v = enVista.find(e => e.pie === z.pie); if (!v) return null;
  if (k !== zonaElegida) { zonaElegida = k; if (activo >= 0) { activo = -1; refrescarPosiciones(); } pintarPanelZona(); pedir(); }
  // se arrastra sobre un plano horizontal a la altura del punto agarrado
  const alto = grillaDe(v.g).leer(ancla[0], ancla[1])?.z ?? 0, inicio = z.puntos.map(q => [...q]);
  const enPlano = (mx, my) => { const { o, d } = visor.rayo(mx, my); if (Math.abs(d[2]) < 1e-4) return null; const t = (alto - o[2]) / d[2]; return t > 0 ? [o[0] + t * d[0] - v.ox, o[1] + t * d[1]] : null; };
  const w0 = enPlano(px, py); if (!w0) return null;
  document.querySelector('.visor').classList.add('moviendo');
  return {
    mover(mx, my) {
      const w = enPlano(mx, my); if (!w) return;
      const dx = w[0] - w0[0], dy = w[1] - w0[1], r1 = n => Math.round(n * 10) / 10;
      z.puntos = inicio.map((q, i) => (punto < 0 || i === punto ? [r1(q[0] + dx), r1(q[1] + dy)] : q));
      visor.pedir();
    },
    soltar(movio) { document.querySelector('.visor').classList.remove('moviendo'); if (movio) { delete z.revisar; pintarZonasRevisar(); pedir(); } },   // moverla a mano = ubicación revisada
  };
}
// el contorno: a medio dibujar (rojo, con sus puntos y el tramo hasta el ratón) y el de la zona elegida (verde)
function dibujarZonas2D() {
  // el contorno de la zona y sus puntos solo en 1. Base y 2. Diseño (Ernesto, 2026-11-23: en EVA, Imprimir y Exportar no)
  if ((!dibujoZona && zonaElegida < 0) || !enLamina()) return;
  const dpr = window.devicePixelRatio || 1, c = capa.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const traza = (pie, P, cerrada, color, guiones) => {
    const S = P.map(q => proyectarPie(pie, q)); if (S.some(s => !s) || !S.length) return S;
    c.save(); c.setLineDash(guiones); c.strokeStyle = color; c.lineWidth = 2; c.beginPath();
    S.forEach((s, i) => (i ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y))); if (cerrada) c.closePath(); c.stroke(); c.restore();
    return S;
  };
  const z = zonas[zonaElegida];
  if (z && !dibujoZona) {
    // contorno y sus puntos (se agarran para moverlos de a uno; por adentro se mueve la zona entera)
    // la línea sigue la curva si la zona tiene esquinas curvas; los puntos para agarrar son los dibujados
    traza(z.pie, contornoZona(z), true, '#0a6b24', [6, 4]);
    const S = z.ovalo ? [] : z.puntos.map(q => proyectarPie(z.pie, q));
    S.forEach(s => { if (!s) return; c.beginPath(); c.arc(s.x, s.y, 4.5, 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#0a6b24'; c.lineWidth = 1.5; c.stroke(); });
  }
  if (!dibujoZona) return;
  const S = traza(dibujoZona.pie, dibujoZona.puntos, false, '#b3261e', []), u = S.at(-1);
  if (cursorZona && u) { c.save(); c.setLineDash([4, 4]); c.strokeStyle = '#b3261e'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(u.x, u.y); c.lineTo(cursorZona.px, cursorZona.py); c.stroke(); c.restore(); }
  S.forEach((s, i) => { if (!s) return; c.beginPath(); c.arc(s.x, s.y, i === 0 ? 6 : 4, 0, 7); c.fillStyle = i === 0 ? '#fff' : '#b3261e'; c.fill(); c.strokeStyle = '#b3261e'; c.lineWidth = 1.5; c.stroke(); });
}
// ---- Dibujo en la base: un SVG extruido por debajo de la plantilla (Ernesto, 2026-12-21, como en Fusion) ----
// dibujosBase = [{ nombre, W, H, tinta (imagen comprimida, motor/dibujoBase.js), forma, ancho, prof, color, igual,
//                  pies: { izq: { x, y, giro } | null, der } }]; x, y = centro en mm; se lee mirando desde abajo.
const DIBUJO_NUEVO = { ancho: 42, prof: 0.6, color: '#0044ab', forma: 'grabado' };
const NOMBRE_FORMA = { grabado: 'Grabado', relieve: 'En relieve', sello: 'Sello', colores: 'Dos colores' };
const AYUDA_FORMA = {
  grabado: 'Hundido en la base: sigue apoyando plana y no se siente al pisar.',
  relieve: 'Sobresale de la base: la plantilla se apoya sobre el dibujo y al imprimir pide soportes.',
  sello: 'Se hunde el fondo y el dibujo resalta adentro, sin pasar de la base.',
  colores: 'A ras de la base, con otro filamento. Al exportar sale un segundo STL por pie con el dibujo: en Bambu Studio se cargan los dos juntos y se acepta "un solo objeto con varias partes".',
};
const LUGAR_DIBUJO = { talon: [0.165, 0], medio: [0.46, 90], antepie: [0.73, 0] };   // fracción del largo, giro
const svgDelPie = (d, pie) => (d.dibujosBase ?? []).map((b, i) => b.pies[pie] ? { i, campo: campoDe(b.tinta, b.W, b.H), ...b.pies[pie], ancho: b.ancho, forma: b.forma, prof: b.prof, color: b.color } : null).filter(Boolean);
// SVG → tinta: sin fondo cuenta todo lo dibujado; con fondo (las 4 esquinas pintadas), lo que no es del color del fondo
async function tintaDeSVG(texto, lado = 800) {
  const doc = new DOMParser().parseFromString(texto, 'image/svg+xml'), s = doc.documentElement;
  if (s.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) throw new Error('el archivo no es un SVG.');
  const vb = (s.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number), w0 = vb[2] > 0 ? vb[2] : parseFloat(s.getAttribute('width')) || 300, h0 = vb[3] > 0 ? vb[3] : parseFloat(s.getAttribute('height')) || 300;
  if (!(vb[2] > 0)) s.setAttribute('viewBox', `0 0 ${w0} ${h0}`);
  const dibuja = async k => {
    const W = Math.max(1, Math.round(w0 * k)), H = Math.max(1, Math.round(h0 * k)); s.setAttribute('width', W); s.setAttribute('height', H); s.setAttribute('preserveAspectRatio', 'none');
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' })), im = new Image();
    try { im.src = url; await im.decode(); } catch { throw new Error('el navegador no pudo dibujar ese SVG.'); } finally { URL.revokeObjectURL(url); }
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H), esq = [0, W - 1, W * (H - 1), W * H - 1], fondo = esq.every(q => d[4 * q + 3] > 200);
    if (fondo) {
      let mx = 1; const dif = new Float32Array(W * H);
      for (let q = 0; q < m.length; q++) { dif[q] = Math.hypot(d[4 * q] - d[0], d[4 * q + 1] - d[1], d[4 * q + 2] - d[2]); mx = Math.max(mx, dif[q]); }
      if (mx < 20) return null; for (let q = 0; q < m.length; q++) m[q] = Math.round(255 * dif[q] / mx);
    } else for (let q = 0; q < m.length; q++) m[q] = d[4 * q + 3];
    // recorte a lo dibujado: "Ancho" es el ancho del dibujo, no el de la hoja
    let a = W, b = -1, e = H, f = -1; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (m[j * W + i] > 100) { a = Math.min(a, i); b = Math.max(b, i); e = Math.min(e, j); f = Math.max(f, j); }
    if (b < 0) return null;
    a = Math.max(a - 1, 0); e = Math.max(e - 1, 0); b = Math.min(b + 1, W - 1); f = Math.min(f + 1, H - 1);
    const w = b - a + 1, h = f - e + 1, t = new Uint8Array(w * h); for (let j = 0; j < h; j++) t.set(m.subarray((j + e) * W + a, (j + e) * W + a + w), j * w);
    return { W: w, H: h, tinta: t };
  };
  let r = await dibuja(lado / Math.max(w0, h0)); if (!r) throw new Error('el SVG está vacío (no tiene nada dibujado).');
  // un dibujo chico en una hoja grande: se vuelve a leer más de cerca
  const k = Math.min(lado / Math.max(r.W, r.H), 4000 / lado); if (k > 1.3) r = (await dibuja(k * lado / Math.max(w0, h0))) ?? r;
  const txt = comprimirTinta(r.tinta);
  if (txt.length > 300000) { if (lado > 400) return tintaDeSVG(texto, 400); throw new Error('el dibujo tiene demasiado detalle para grabarlo.'); }
  return { W: r.W, H: r.H, tinta: txt };
}
// medio de la plantilla a esa altura (mm desde el talón)
function medioEn(g, y) {
  let a = Infinity, b = -Infinity; for (let i = 0; i < g.ns; i++) { const q = i * g.nr; if (Math.abs(g.y[q] - y) < 3) { a = Math.min(a, g.x[q]); b = Math.max(b, g.x[q]); } }
  return b > a ? Math.round((a + b) * 5) / 10 : 0;
}
function lugarDibujo(donde, pie) {
  const g = actual[pie], [f, giro] = LUGAR_DIBUJO[donde], fin = actual.d.tresCuartos && donde === 'antepie' ? 0.58 : f, y = Math.round(fin * num('largo') * 10) / 10;
  return { x: medioEn(g, y), y, giro: pie === 'der' ? -giro : giro };
}
const enEspejo = p => ({ x: -p.x, y: p.y, giro: p.giro ? -p.giro : 0 });
$('agregarDibujo').addEventListener('click', () => $('archivoDibujo').click());
$('archivoDibujo').addEventListener('change', async () => {
  const a = $('archivoDibujo').files[0]; $('archivoDibujo').value = ''; if (a) await agregarDibujo(a);
});
async function agregarDibujo(a) {
  if (!actual) return;
  if (dibujosBase.length >= 6) { mensaje('Ya hay 6 dibujos en la base: quite uno antes de agregar otro.', false); return; }
  try {
    if (a.size > 5e6) throw new Error('el archivo pesa más de 5 MB.');
    const t = await tintaDeSVG(await a.text()), alto = t.H / t.W;
    const n = { nombre: a.name.replace(/\.svg$/i, '').slice(0, 60) || 'Dibujo', ...t, ...DIBUJO_NUEVO, ancho: Math.round(Math.min(DIBUJO_NUEVO.ancho, 40 / alto)), igual: true, pies: { izq: lugarDibujo('talon', 'izq'), der: lugarDibujo('talon', 'der') } };
    n.ancho = Math.max(n.ancho, 3); dibujosBase.push(n);
    elegirDibujo({ i: dibujosBase.length - 1, pie: pies === 'der' ? 'der' : 'izq' }); visor?.vista('abajo');
    mensaje('Dibujo puesto en el talón de los dos pies. Arrástrelo para moverlo (con Ctrl se gira) y elija cómo queda en su panel.');
  } catch (e) { mensaje('No se agregó el dibujo: ' + e.message, false); }
}
// ---- Texto en el talón (Ernesto, 2026-12-30, como la Motion con "BAROFLEX MOTION"): se escribe y queda como un dibujo más
// (mismas formas, se mueve y se gira igual). Se lee con el talón arriba, como en la pieza real. b.texto = lo escrito.
// La letra se guarda como imagen, así sale igual en las PC que no tengan esa fuente. k = cuánto se achicó para entrar.
function tintaDeTexto(texto) {
  const lineas = texto.split('\n').map(l => l.trim()); while (lineas.length && !lineas.at(-1)) lineas.pop(); while (lineas.length && !lineas[0]) lineas.shift();
  if (!lineas.length) return null;
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), fuente = px => `bold ${px}px Arial, Helvetica, sans-serif`, esp = px => { try { x.letterSpacing = px * 0.05 + 'px'; } catch { /* navegador viejo: letras un poco más juntas */ } };
  let px = 120; x.font = fuente(px); esp(px); const mx = Math.max(...lineas.map(l => x.measureText(l).width)); px = Math.max(12, Math.floor(px * Math.min(1, 1100 / mx, 9 / lineas.length)));
  x.font = fuente(px); esp(px); const W = Math.ceil(Math.max(...lineas.map(l => x.measureText(l).width))) + px, H = Math.ceil(px * 1.35 * lineas.length + px);
  c.width = W; c.height = H; x.font = fuente(px); esp(px); x.textAlign = 'center'; x.textBaseline = 'middle'; lineas.forEach((l, i) => x.fillText(l, W / 2, px * (1.175 + 1.35 * i)));
  const d = x.getImageData(0, 0, W, H).data; let a = W, b = -1, e = H, f = -1;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (d[4 * (j * W + i) + 3] > 100) { a = Math.min(a, i); b = Math.max(b, i); e = Math.min(e, j); f = Math.max(f, j); }
  if (b < 0) return null;
  a = Math.max(a - 1, 0); e = Math.max(e - 1, 0); b = Math.min(b + 1, W - 1); f = Math.min(f + 1, H - 1);
  const w = b - a + 1, h = f - e + 1, t = new Uint8Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) t[j * w + i] = d[4 * ((j + e) * W + a + i) + 3];
  return { W: w, H: h, tinta: comprimirTinta(t), px };
}
const nombreTexto = t => 'Texto ' + t.replace(/\s+/g, ' ').trim().slice(0, 50);
// ancho que apoya plano en el piso a esa altura del talón, en los dos pies (mm)
function anchoPlano(y) {
  return Math.min(...['izq', 'der'].map(p => { const g = actual[p]; let a = Infinity, b = -Infinity; for (let q = 0; q < g.z.length; q++) if (Math.abs(g.y[q] - y) < 3 && g.zb[q] < 0.05) { a = Math.min(a, g.x[q]); b = Math.max(b, g.x[q]); } return b > a ? b - a : 0; }));
}
function agregarTexto() {
  if (!actual?.izq || !actual?.der) return;
  if (dibujosBase.length >= 6) { mensaje('Ya hay 6 dibujos o textos en la base: quite uno antes de agregar otro.', false); return; }
  const texto = materialDiseno === 'motion' ? 'BAROFLEX\nMOTION' : 'BAROFLEX', { px, ...t } = tintaDeTexto(texto), lugar = pie => ({ ...lugarDibujo('talon', pie), giro: 180 }), plano = anchoPlano(lugar('izq').y);
  dibujosBase.push({ nombre: nombreTexto(texto), texto, ...t, ...DIBUJO_NUEVO, forma: 'grabado', ancho: Math.max(15, Math.round(Math.min(32, plano > 15 ? plano * 0.85 : 32))), igual: true, pies: { izq: lugar('izq'), der: lugar('der') } });
  elegirDibujo({ i: dibujosBase.length - 1, pie: pies === 'der' ? 'der' : 'izq' }); visor?.vista('abajo');
  $('pdTexto').focus(); $('pdTexto').select();
  mensaje('Texto puesto en el talón de los dos pies. Escríbalo en su panel; se arrastra para moverlo.');
}
document.querySelectorAll('[data-texto-talon]').forEach(b => b.addEventListener('click', agregarTexto));
// al cambiar lo escrito la letra sigue del mismo tamaño: cambia el ancho
$('pdTexto').addEventListener('input', () => {
  const b = dibujosBase[dibElegido?.i], v = $('pdTexto').value.slice(0, 80); if (!b || b.texto == null) return;
  const n = tintaDeTexto(v), antes = tintaDeTexto(b.texto); if (!n) return;   // vacío: queda el último hasta que se escriba
  const mm = b.ancho / b.W * (antes?.px ?? n.px);
  conDibujo(d => { d.texto = v; d.nombre = nombreTexto(v); d.W = n.W; d.H = n.H; d.tinta = n.tinta; d.ancho = Math.min(Math.max(Math.round(mm * n.W / n.px * 10) / 10, 3), 250); });
});
function elegirDibujo(e) {
  dibElegido = e;
  if (e) { if (zonaElegida >= 0) elegirZona(-1); if (activo >= 0) { activo = -1; refrescarPosiciones(); } if (plantillaElegida) { plantillaElegida = null; pintarPanelPlantilla(); } }
  pintarDibujos(); pedir();
}
function pintarDibujos() {
  $('listaDibujos').innerHTML = dibujosBase.map((b, i) => `<button type="button" data-dibujo="${i}" aria-pressed="${dibElegido?.i === i}" title="Elegir este dibujo y verlo desde abajo"><b>${esc(b.nombre)}</b><span>${NOMBRE_FORMA[b.forma]} en la base · ${String(b.ancho).replace('.', ',')} mm${b.pies.izq && b.pies.der ? '' : b.pies.izq ? ' · solo izquierda' : ' · solo derecha'}</span></button>`).join('');
  const b = dibujosBase[dibElegido?.i]; let si; try { si = !!b && !fijoModulo() && !lc; } catch (err) { if (err instanceof ReferenceError) return; throw err; }
  $('panelDibujo').hidden = !si; if (!si) return;
  const p = b.pies[dibElegido.pie], otro = dibElegido.pie === 'izq' ? 'der' : 'izq', poner = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  $('pdFilaTexto').hidden = b.texto == null; if (b.texto != null) poner('pdTexto', b.texto);
  $('pdNombre').textContent = `${b.nombre} · ${nombrePie(dibElegido.pie)}`;
  document.querySelectorAll('[data-forma-dibujo]').forEach(x => { x.classList.toggle('activo', x.dataset.formaDibujo === b.forma); x.setAttribute('aria-pressed', x.dataset.formaDibujo === b.forma); });
  $('pdAyuda').textContent = AYUDA_FORMA[b.forma]; $('pdEtqProf').textContent = b.forma === 'relieve' ? 'Altura' : 'Profundidad';
  poner('pdAncho', b.ancho); poner('pdProf', b.prof); poner('pdGiro', p.giro); poner('pdColor', b.color); $('pdFilaColor').hidden = b.forma !== 'colores';
  $('pdAlto').textContent = `Alto: ${f1(b.ancho * b.H / b.W)} mm`;
  $('pdIgual').checked = b.igual; $('pdFilaIgual').hidden = !b.pies[otro]; $('pdOtro').textContent = b.pies[otro] ? 'Solo en este pie' : 'Poner en el otro pie';
  const av = avisosDibujo(b, dibElegido.i, dibElegido.pie); $('pdAviso').hidden = !av.length; $('pdAviso').textContent = av.join(' ');
}
// lo que conviene saber de ese dibujo en ese pie
function avisosDibujo(b, i, pie) {
  const g = actual?.[pie], s = g?.svg?.find(z => z.i === i), av = []; if (!s) return av;
  const grilla = grillaDe(g); let fuera = 0, total = 0, menos = b.prof; const [mx, my] = mediosDibujo(s), C = s.campo;
  for (let a = 0; a < 40; a++) for (let c = 0; c < 40; c++) {
    const u = (a / 39 * 2 - 1) * mx, v = (c / 39 * 2 - 1) * my;
    if (b.forma !== 'sello') { const px = Math.round((u / b.ancho + 0.5) * C.W0) + C.B, py = Math.round((v / altoDibujo(s) + 0.5) * C.H0) + C.B; if (!(C.sd[Math.min(Math.max(py, 0), C.H - 1) * C.W + Math.min(Math.max(px, 0), C.W - 1)] > 0)) continue; }
    total++; const q = grilla.leer(...deDibujo(s, u, v)); if (!q) fuera++; else menos = Math.min(menos, Math.max(q.z - q.zb - 1, 0));
  }
  if (fuera > total * 0.01) av.push('Una parte del dibujo se sale de la plantilla: achíquelo o muévalo.');
  if (b.forma !== 'relieve' && menos < b.prof - 0.05) av.push(`Donde la plantilla es fina entra solo ${f1(menos)} mm, para no dejar menos de 1 mm.`);
  if (!producto().acabado) av.push('Sale en el STL, no en el G-code de la fresadora.');
  return av;
}
$('listaDibujos').addEventListener('click', e => { const b = e.target.closest('[data-dibujo]'); if (!b) return; const i = +b.dataset.dibujo, D = dibujosBase[i]; elegirDibujo({ i, pie: D.pies.izq && pies !== 'der' ? 'izq' : D.pies.der ? 'der' : 'izq' }); visor?.vista('abajo'); });
const conDibujo = f => { const b = dibujosBase[dibElegido?.i]; if (!b) return; f(b, b.pies[dibElegido.pie], dibElegido.pie === 'izq' ? 'der' : 'izq'); pintarDibujos(); pedir(); };
const seguirOtro = (b, p, otro) => { if (b.igual && b.pies[otro]) b.pies[otro] = enEspejo(p); };
document.querySelectorAll('[data-forma-dibujo]').forEach(x => x.addEventListener('click', () => conDibujo(b => { b.forma = DIBUJO_NUEVO.forma = x.dataset.formaDibujo; })));
document.querySelectorAll('[data-lugar-dibujo]').forEach(x => x.addEventListener('click', () => conDibujo((b, p, otro) => { b.pies[dibElegido.pie] = { ...lugarDibujo(x.dataset.lugarDibujo, dibElegido.pie), ...(b.texto != null && x.dataset.lugarDibujo !== 'medio' ? { giro: 180 } : {}) }; seguirOtro(b, b.pies[dibElegido.pie], otro); })));
for (const [id, k, min, max] of [['pdAncho', 'ancho', 3, 250], ['pdProf', 'prof', 0.1, 5]])
  $(id).addEventListener('input', () => { const v = parseFloat($(id).value); if (Number.isFinite(v)) conDibujo(b => { b[k] = Math.min(Math.max(v, min), max); }); });
$('pdGiro').addEventListener('input', () => { const v = parseFloat($('pdGiro').value); if (Number.isFinite(v)) conDibujo((b, p, otro) => { p.giro = Math.min(Math.max(v, -180), 180); seguirOtro(b, p, otro); }); });
$('pdColor').addEventListener('input', () => conDibujo(b => { b.color = DIBUJO_NUEVO.color = $('pdColor').value; }));
$('pdIgual').addEventListener('change', () => conDibujo((b, p, otro) => { b.igual = $('pdIgual').checked; seguirOtro(b, p, otro); }));
$('pdOtro').addEventListener('click', () => conDibujo((b, p, otro) => { b.pies[otro] = b.pies[otro] ? null : enEspejo(p); }));
$('pdCerrar').addEventListener('click', () => elegirDibujo(null));
function quitarDibujo() { if (!dibElegido) return; dibujosBase.splice(dibElegido.i, 1); elegirDibujo(null); }
$('pdBorrar').addEventListener('click', quitarDibujo);
// el dibujo que está bajo el ratón: solo se toca mirando desde abajo (desde arriba lo tapa la plantilla)
const miraDesdeAbajo = () => visor.ejes().dir[2] < -0.05;
function dibujoEn(px, py) {
  if (!dibujosBase.length || !miraDesdeAbajo()) return null;
  const P = pisoDelRaton(px, py); if (!P) return null;
  for (const v of enVista) for (const s of [...(v.g.svg ?? [])].reverse()) { const [a, b] = aDibujo(s, P[0] - v.ox, P[1]), [mx, my] = mediosDibujo(s); if (Math.abs(a) <= mx + 1 && Math.abs(b) <= my + 1) return { i: s.i, pie: v.pie }; }
  return null;
}
function agarrarDibujo(px, py, ev) {
  if (fijoModulo()) return null;
  const e = dibujoEn(px, py); if (!e) return null;
  if (e.i !== dibElegido?.i || e.pie !== dibElegido?.pie) elegirDibujo(e);
  const b = dibujosBase[e.i], p = b.pies[e.pie], ini = { ...p }, v = enVista.find(z => z.pie === e.pie), P0 = pisoDelRaton(px, py), otro = e.pie === 'izq' ? 'der' : 'izq', girar = ev?.ctrlKey || ev?.metaKey;
  const ang = P => Math.atan2(P[1] - ini.y, P[0] - v.ox - ini.x), r1 = n => Math.round(n * 10) / 10;
  document.querySelector('.visor').classList.add('moviendo');
  return {
    mover(mx, my) {
      const P = pisoDelRaton(mx, my); if (!P) return;
      if (girar) { const d = ini.giro + (ang(P) - ang(P0)) * 180 / Math.PI; p.giro = Math.round(((d + 180) % 360 + 360) % 360 - 180); }
      else { p.x = r1(ini.x + P[0] - P0[0]); p.y = r1(ini.y + P[1] - P0[1]); }
      seguirOtro(b, p, otro); visor.pedir();
    },
    soltar(movio) { document.querySelector('.visor').classList.remove('moviendo'); if (movio) { pintarDibujos(); pedir(); } },
  };
}
// marco verde del dibujo elegido (sigue al ratón; la plantilla se recalcula al soltar)
function dibujarMarcoDibujo() {
  const b = dibujosBase[dibElegido?.i]; if (!b || fijoModulo() || !miraDesdeAbajo()) return;
  const dpr = window.devicePixelRatio || 1, c = capa.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const v of enVista) {
    const p = b.pies[v.pie]; if (!p) continue;
    const s = { ...p, ancho: b.ancho, forma: b.forma, campo: { W0: b.W, H0: b.H } }, [mx, my] = mediosDibujo(s);
    const S = [[-mx, -my], [mx, -my], [mx, my], [-mx, my]].map(([u, w]) => { const [x, y] = deDibujo(s, u, w); return visor.proyectar([x + v.ox, y, 0]); }); if (S.some(q => !q)) continue;
    c.save(); c.setLineDash([6, 4]); c.strokeStyle = '#0a6b24'; c.lineWidth = v.pie === dibElegido.pie ? 2 : 1; c.beginPath(); S.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.closePath(); c.stroke(); c.restore();
  }
}
// cara de abajo con el dibujo, para el visor (la de siempre no se dibuja: ver malla)
function mallaBase(g, ox) {
  const b = baseConDibujo(g, { paso: 0.25, plano: true }), n = b.x.length, pos = new Float32Array(3 * n), nor = new Float32Array(3 * n), col = new Float32Array(3 * n), col2 = new Float32Array(3 * n), marca = new Float32Array(n), { idx } = b;
  for (let q = 0; q < n; q++) { pos[3 * q] = b.x[q] + ox; pos[3 * q + 1] = b.y[q]; pos[3 * q + 2] = b.zb[q]; }
  for (let t = 0; t < idx.length; t += 3) {
    const a = 3 * idx[t], d = 3 * idx[t + 1], e = 3 * idx[t + 2], ux = pos[d] - pos[a], uy = pos[d + 1] - pos[a + 1], uz = pos[d + 2] - pos[a + 2], vx = pos[e] - pos[a], vy = pos[e + 1] - pos[a + 1], vz = pos[e + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const q of [a, d, e]) { nor[q] += nx; nor[q + 1] += ny; nor[q + 2] += nz; }
  }
  // lo hundido (o lo que sobresale) un poco más oscuro, para que se lea; el de dos colores, con su color
  const tono = g.svg.map(s => s.forma === 'colores' ? colorPropio(s) ?? [0, 0.27, 0.67] : COLOR_PLANTILLA.map(c => c * 0.8));
  for (let q = 0; q < n; q++) { col.set(COLOR_PLANTILLA, 3 * q); col2.set(tono[Math.max(b.quien[q], 0)], 3 * q); marca[q] = Math.min(Math.max(b.marca[q] + 0.5, 0), 1); }
  const m = { pos, nor, idx, col, col2, marca }; return g.huecos?.length ? perforar(m, g, ox, b) : m;
}
// ---- Escaneo y muestra: correr y girar con el ratón (Ernesto, 2026-11-19, como "Girar" de LutraCAD) ----
// Clic en el escaneo lo elige (se pinta verde) y aparece su panel: Mover o Girar, y arrastrar sobre él lo corre o lo
// gira alrededor del medio del pie. La muestra se elige con "Mover o girar la muestra…" (está debajo de la plantilla) y
// se arrastra sobre la plantilla. Nada de esto cambia la plantilla; el contacto total sigue al escaneo.
const nombrePieO = p => (p === 'izq' ? 'izquierdo' : 'derecho');
function pintarPanelObjeto() {
  const o = objElegido;
  $('panelObjeto').hidden = !o; if (!o) return;
  $('poNombre').textContent = o.tipo === 'escaneo' ? `Escaneo del pie ${nombrePieO(o.pie)}` : 'Muestra';
  const esEsc = o.tipo === 'escaneo';
  if (!esEsc && modoObj === 'borrar') modoObj = 'mover';
  $('poNota').textContent = esEsc
    ? (modoObj === 'borrar'
      ? 'Arrastre un rectángulo sobre lo que quiere borrar (manos, restos). Borra todo lo que queda adentro, también lo de atrás: gire la vista para encerrar solo eso. La plantilla no cambia.'
      : modoObj === 'girar' ? 'Agarre un aro y dé vuelta. Fuera de los aros se mueve la vista. La plantilla no cambia.'
      : 'Arrastre una flecha para moverlo en esa dirección, o arrastre el escaneo para correrlo libre. La plantilla no cambia.')
    : 'Mire desde Arriba y arrastre sobre la plantilla para correr o girar el dibujo de la muestra. La plantilla no cambia.';
  $('poModoBorrar').hidden = !esEsc; $('poEscaneo').hidden = !esEsc;
  if (esEsc) pintarGiros(escaneos[o.pie]);
  $('poGiros').hidden = !esEsc || modoObj !== 'girar'; $('poMovido').hidden = !esEsc || modoObj !== 'mover'; $('poPaso').hidden = !esEsc;
  document.querySelector('.visor').classList.toggle('borrando', esEsc && modoObj === 'borrar');
  document.querySelectorAll('[data-modo-obj]').forEach(b => b.classList.toggle('activo', b.dataset.modoObj === modoObj));
}
function elegirObjeto(o) {
  if (o && cajaEl) cerrarCajaEl();
  if (o && (o.tipo !== objElegido?.tipo || o.pie !== objElegido?.pie)) modoObj = 'mover';   // cada vez que se elige, empieza en Mover
  objElegido = o;
  if (o) { activo = -1; plantillaElegida = null; refrescarPosiciones(); pintarPanelPlantilla(); if (o.tipo === 'muestra') visor?.vista('arriba'); }
  pintarPanelObjeto(); pedir();
}
// pie cuyo escaneo (a la vista) está bajo el ratón, o null
function escaneoBajo(px, py) {
  if (!$('verEscaneo').checked || modoMapa === 'ajuste') return null;
  const P = pisoDelRaton(px, py); if (!P) return null;
  for (const v of enVista) if (v.al && v.al.altura(P[0] - v.ox, P[1]) != null) return v.pie;
  return null;
}
// ---- Girar el escaneo con los aros (Ernesto, 2026-12-22: "no me agrada tener que poner un número para girar") ----
// el pie a la vista que se está girando, o null
function vistaAros() {
  if (!aros || objElegido?.tipo !== 'escaneo' || modoObj === 'borrar' || lc || cajaEl || midiendo || cortando || reglando || !$('verEscaneo').checked || modoMapa === 'ajuste' || fijoModulo()) return null;
  return enVista.find(v => v.pie === objElegido.pie && v.al) ?? null;
}
// Mover usa las flechas; Girar, los aros
const herrEsc = () => (modoObj === 'mover' ? aros.flechas : aros);
const poseAros = v => ({ C: [v.al.centro[0] + v.ox, v.al.centro[1], v.g.p.antepie + 10 + v.al.dz], giro: v.al.giro, inclX: escaneos[v.pie].ed?.inclX ?? 0, inclY: escaneos[v.pie].ed?.inclY ?? 0 });
const gradosAjuste = es => ((es.ajuste?.giro ?? 0) * 180) / Math.PI;
const textoGrados = (v, mas, menos, cero) => (Math.abs(v) < 0.25 ? cero : `${f1(Math.abs(Math.round(v * 2) / 2)).replace(',0', '')}° ${v > 0 ? mas : menos}`);
function pintarGiros(es, vivo = null) {
  if (!es) return;
  const giro = vivo?.k === 'giro' ? vivo.valor : gradosAjuste(es), x = vivo?.k === 'inclX' ? vivo.valor : es.ed?.inclX ?? 0, y = vivo?.k === 'inclY' ? vivo.valor : es.ed?.inclY ?? 0;
  $('poGiro').textContent = textoGrados(giro, 'a la izquierda', 'a la derecha', 'derecho');
  $('poPunta').textContent = textoGrados(x, 'abajo', 'arriba', 'pareja');
  // inclY positivo baja el lado +X: en el pie izquierdo es el interno; en el derecho, el externo
  $('poInterno').textContent = textoGrados(es === escaneos.der ? -y : y, 'abajo', 'arriba', 'parejo');
  const lee = k => (vivo?.k === k ? vivo.valor : es.ajuste?.[k] ?? 0), mm = (v, mas, menos) => (Math.abs(v) < 0.05 ? 'en su lugar' : `${f1(Math.abs(v)).replace(',0', '')} mm ${v > 0 ? mas : menos}`);
  $('poLados').textContent = mm(es === escaneos.der ? -lee('dx') : lee('dx'), 'hacia interno', 'hacia externo');
  $('poLargo').textContent = mm(lee('dy'), 'adelante', 'atrás');
  $('poAlto').textContent = mm(lee('dz'), 'arriba', 'abajo');
}
// medio de todas las esquinas de los triángulos (el orden no cambia al inclinar)
const medioMalla = (P, idx) => { let x = 0, y = 0; for (const i of idx) { x += P[3 * i]; y += P[3 * i + 1]; } return [x / idx.length, y / idx.length]; };
function agarrarAro(px, py) {
  const v = vistaAros(); if (!v) return null;
  const pose = poseAros(v), t = aros.tocar(pose, px, py); if (!t) return null;
  const es = escaneos[v.pie], k = t.k, al = v.al, v0 = k === 'giro' ? gradosAjuste(es) : pose[k], leer = aros.empezar(pose, t, px, py);
  giroVivo = { pose, k, a: t.a, cambio: 0, valor: v0, x: px, y: py }; $('lienzo').style.cursor = 'grabbing'; visor.pedir();
  const G = giroVivo; let P = null, cuadro = 0;
  // mientras se arrastra solo se gira el dibujo del pie (rápido); las medidas y la malla se rehacen al soltar
  const mostrar = () => {
    cuadro = 0; if (giroVivo !== G) return;
    const nueva = { ...pose, ...(k === 'giro' ? { giro: pose.giro + ((G.valor - v0) * Math.PI) / 180 } : { [k]: G.valor }) }, R = entrePoses(pose, nueva), [cx, cy] = al.centro, n = al.P.length, zs = new Float32Array(n / 3), N = new Float32Array(n);
    P = new Float32Array(n);
    for (let i = 0; i < n; i += 3) {
      const x = al.P[i] - cx, y = al.P[i + 1] - cy, z = al.P[i + 2] - v.g.p.antepie, a = al.N[i], b = al.N[i + 1], c = al.N[i + 2];
      P[i] = R[0] * x + R[1] * y + R[2] * z + cx; P[i + 1] = R[3] * x + R[4] * y + R[5] * z + cy; P[i + 2] = zs[i / 3] = R[6] * x + R[7] * y + R[8] * z;
      N[i] = R[0] * a + R[1] * b + R[2] * c; N[i + 1] = R[3] * a + R[4] * b + R[5] * c; N[i + 2] = R[6] * a + R[7] * b + R[8] * c;
    }
    zs.sort(); const baja = v.g.p.antepie + al.dz - zs[Math.floor(zs.length * 0.02)]; for (let i = 2; i < n; i += 3) P[i] += baja;
    if (mallasVista[v.iEscaneo] && enVista.includes(v)) { mallasVista[v.iEscaneo] = escaneoSobre({ P, N, idx: al.idx }, v.ox, true); visor.poner(mallasVista); }
    pintarGiros(es, G);
  };
  return {
    mover(x, y) {
      let n = Math.round((v0 + leer(x, y)) * 2) / 2; if (Math.abs(n) <= 1) n = 0;   // cerca de como llegó se pega en "derecho"
      if (k !== 'giro') n = Math.max(-45, Math.min(45, n));
      G.x = x; G.y = y; G.valor = n; G.cambio = n - v0; G.derecho = n === 0;
      if (!cuadro) cuadro = requestAnimationFrame(mostrar);
    },
    soltar() {
      if (cuadro) { cancelAnimationFrame(cuadro); mostrar(); }
      giroVivo = null; $('lienzo').style.cursor = aroSobre ? 'grab' : '';
      if (G.valor === v0 || !escaneos[v.pie]) { visor.pedir(); return; }
      es.ajuste = { dx: 0, dy: 0, giro: 0, ...es.ajuste };
      if (k === 'giro') { es.ajuste.giro = (G.valor * Math.PI) / 180; pedir(); }
      else {
        es.ed ??= { quitar: null, inclX: 0, inclY: 0 }; es.ed[k] = G.valor;
        if (rehacerEscaneo(es)) {
          // al inclinarlo cambian las medidas del pie y con ellas la alineación: se compensa para que quede donde se soltó
          const mio = medioMalla(P, al.idx); es.ajuste.comp = (es.ajuste.comp || 0) + alinearEscaneo(es, v.g, v.g.p.antepie).base - al.base;
          const b = alinearEscaneo(es, v.g, v.g.p.antepie), otro = medioMalla(b.P, b.idx); es.ajuste.cx = (es.ajuste.cx || 0) + mio[0] - otro[0]; es.ajuste.cy = (es.ajuste.cy || 0) + mio[1] - otro[1];
        }
      }
      pintarPanelObjeto();
    },
  };
}
// flechas de Mover: el pie corre solo en la dirección de la flecha, de a 0,5 mm
function agarrarFlecha(px, py) {
  const v = vistaAros(); if (!v) return null;
  const pose = poseAros(v), F = aros.flechas, t = F.tocar(pose, px, py); if (!t) return null;
  const es = escaneos[v.pie], k = t.k, al = v.al, v0 = es.ajuste?.[k] ?? 0, leer = F.empezar(pose, t, px, py), q = { dx: 0, dy: 1, dz: 2 }[k];
  giroVivo = { pose, k, cambio: 0, valor: v0, x: px, y: py }; $('lienzo').style.cursor = 'grabbing'; visor.pedir();
  const G = giroVivo; let cuadro = 0;
  const corrido = () => { const P = new Float32Array(al.P); for (let i = q; i < P.length; i += 3) P[i] += G.valor - v0; return P; };
  const mostrar = () => {
    cuadro = 0; if (giroVivo !== G) return;
    G.pose = { ...pose, C: pose.C.map((c, i) => c + (i === q ? G.valor - v0 : 0)) };
    if (mallasVista[v.iEscaneo] && enVista.includes(v)) { mallasVista[v.iEscaneo] = escaneoSobre({ P: corrido(), N: al.N, idx: al.idx }, v.ox, true); visor.poner(mallasVista); }
    pintarGiros(es, G);
  };
  return {
    mover(x, y) {
      const d = leer(x, y), n = Math.abs(d) < 0.25 ? v0 : Math.max(-80, Math.min(80, Math.round((v0 + d) * 2) / 2));
      G.x = x; G.y = y; G.valor = n; G.cambio = n - v0; G.derecho = n === 0;
      if (!cuadro) cuadro = requestAnimationFrame(mostrar);
    },
    soltar() {
      if (cuadro) { cancelAnimationFrame(cuadro); mostrar(); }
      giroVivo = null; $('lienzo').style.cursor = aroSobre ? 'grab' : '';
      if (G.valor === v0 || !escaneos[v.pie]) { visor.pedir(); return; }
      es.ajuste = { dx: 0, dy: 0, giro: 0, ...es.ajuste, [k]: G.valor };
      // el centro ya queda en su lugar nuevo mientras se rehace el dibujo
      v.al = { ...al, P: corrido(), centro: al.centro.map((c, i) => c + (i === q ? G.valor - v0 : 0)), dz: al.dz + (q === 2 ? G.valor - v0 : 0) };
      pedir(); pintarPanelObjeto();
    },
  };
}
function agarrarObjeto(px, py) {
  const o = objElegido;
  if (o.tipo === 'escaneo' && modoObj === 'mover') { const r = agarrarFlecha(px, py); if (r) return r; }
  if (o.tipo === 'escaneo' && modoObj === 'girar') return agarrarAro(px, py);
  // Borrar: rectángulo en la pantalla, en cualquier parte de la vista
  if (o.tipo === 'escaneo' && modoObj === 'borrar') {
    rectBorrar = { x0: px, y0: py, x1: px, y1: py };
    return {
      mover(x, y) { rectBorrar.x1 = x; rectBorrar.y1 = y; visor.pedir(); },
      soltar() { const R = rectBorrar; rectBorrar = null; visor.pedir(); borrarEnRect(o.pie, R); },
    };
  }
  const P0 = pisoDelRaton(px, py); if (!P0) return null;
  let v, C, poner, leer;
  if (o.tipo === 'escaneo') {
    if (escaneoBajo(px, py) !== o.pie) return null;   // fuera del escaneo elegido: la vista se mueve
    const es = escaneos[o.pie]; v = enVista.find(e => e.pie === o.pie); if (!es || !v?.al) return null;
    es.ajuste ??= { dx: 0, dy: 0, giro: 0 };
    C = [v.al.centro[0] + v.ox, v.al.centro[1]];
    leer = () => ({ ...es.ajuste });
    poner = (a0, dX, dY, dG) => { es.ajuste = { ...a0, dx: a0.dx + dX, dy: a0.dy + dY, giro: a0.giro + dG }; };
  } else {
    if (!muestra) return null;
    const t = puntoDelClic(px, py); if (!t) return null;   // fuera de la plantilla: la vista se mueve
    v = enVista.find(e => e.pie === t.pie);
    const sgn = v.pie === 'izq' ? 1 : -1;   // positivo = hacia interno (en el derecho, hacia −X)
    // la muestra gira alrededor del centro del talón (como en dibujarMuestra)
    C = [centroPlantilla(v.g, 0.15)[0] + v.ox + sgn * (num('muestraX') || 0), 0.15 * muestra.a.largo + (num('muestraY') || 0)];
    leer = () => ({ x: num('muestraX') || 0, y: num('muestraY') || 0, g: num('muestraGiro') || 0 });
    // el giro de la muestra es en grados, positivo = punta hacia interno (en la vista, a la derecha en el izquierdo)
    poner = (a0, dX, dY, dG) => {
      $('muestraX').value = Math.round((a0.x + sgn * dX) * 2) / 2; $('muestraY').value = Math.round((a0.y + dY) * 2) / 2;
      $('muestraGiro').value = Math.round((a0.g - sgn * dG * 180 / Math.PI) * 2) / 2;
    };
  }
  const a0 = leer(), ang0 = Math.atan2(P0[1] - C[1], P0[0] - C[0]);
  document.querySelector('.visor').classList.add('moviendo');
  return {
    mover(x, y) {
      const P = pisoDelRaton(x, y); if (!P) return;
      if (modoObj === 'girar') {
        let d = Math.atan2(P[1] - C[1], P[0] - C[0]) - ang0; d = Math.atan2(Math.sin(d), Math.cos(d));
        // el giro es alrededor del centro; se corrige el corrimiento para que el centro no se mueva
        poner(a0, 0, 0, d);
      } else poner(a0, P[0] - P0[0], P[1] - P0[1], 0);
      if (o.tipo === 'escaneo') pedir(); else visor.pedir();
    },
    soltar() { document.querySelector('.visor').classList.remove('moviendo'); pintarPanelObjeto(); },
  };
}
document.querySelectorAll('[data-modo-obj]').forEach(b => b.addEventListener('click', () => { modoObj = b.dataset.modoObj; aroSobre = null; $('lienzo').style.cursor = ''; pintarPanelObjeto(); visor?.pedir(); }));
$('poPaso').addEventListener('click', () => moverHistorial(-1));
$('poSueltas').addEventListener('click', () => { const o = objElegido; if (o?.tipo === 'escaneo' && escaneos[o.pie]) quitarSueltas(escaneos[o.pie]); });
$('poRecuperar').addEventListener('click', () => {
  const o = objElegido, es = o?.tipo === 'escaneo' ? escaneos[o.pie] : null; if (!es) return;
  es.ed = { quitar: null, inclX: 0, inclY: 0 }; if (es.ajuste) es.ajuste.comp = es.ajuste.cx = es.ajuste.cy = 0; rehacerEscaneo(es); pintarPanelObjeto();
  mensaje('Escaneo recuperado: como llegó, sin borrar nada y sin inclinar.');
});
$('poListo').addEventListener('click', () => elegirObjeto(null));
$('poCerrar').addEventListener('click', () => elegirObjeto(null));
$('poLugar').addEventListener('click', () => {
  const o = objElegido; if (!o) return;
  if (o.tipo === 'escaneo') { const es = escaneos[o.pie]; if (es) { es.ajuste = null; if (es.ed?.inclX || es.ed?.inclY) { es.ed.inclX = es.ed.inclY = 0; rehacerEscaneo(es); } else pedir(); pintarPanelObjeto(); } }
  else { for (const id of ['muestraX', 'muestraY', 'muestraGiro']) $(id).value = 0; visor?.pedir(); }
});
$('moverMuestra').addEventListener('click', () => { if (muestra) elegirObjeto(objElegido?.tipo === 'muestra' ? null : { tipo: 'muestra' }); });

function elegirPlantilla(px, py) {
  if (dibujoEn(px, py)) return;   // el clic es del dibujo de la base (ya quedó elegido al agarrarlo)
  if (dibElegido) elegirDibujo(null);
  const p = puntoDelClic(px, py);
  // sobre una zona dibujada: se elige la zona (2026-11-22)
  const kz = p ? zonaEn(p.pie, p.x, p.y) : -1;
  if (kz >= 0) { plantillaElegida = null; pintarPanelPlantilla(); if (objElegido) elegirObjeto(null); elegirZona(kz); return; }
  if (zonaElegida >= 0) elegirZona(-1);
  // sobre un elemento: el clic es del elemento (ya quedó elegido al agarrarlo)
  if (p) {
    const v = enVista.find(e => e.pie === p.pie), g = v.g; let q0 = 0, dmin = Infinity;
    for (let q = 0; q < g.x.length; q++) { const dd = (g.x[q] - p.x) ** 2 + (g.y[q] - p.y) ** 2; if (dd < dmin) { dmin = dd; q0 = q; } }
    if (g.aportes.some(ap => ap[q0] > 0.3)) { plantillaElegida = null; pintarPanelPlantilla(); return; }
  }
  // sobre el escaneo (a la vista): el clic lo elige para correrlo o girarlo (2026-11-19)
  const pieEsc = escaneoBajo(px, py);
  if (pieEsc) { elegirObjeto({ tipo: 'escaneo', pie: pieEsc }); return; }
  if (objElegido) elegirObjeto(null);
  if (p) { activo = -1; refrescarPosiciones(); }
  plantillaElegida = p ? p.pie : null; pintarPanelPlantilla();
}
function reflejarPlantilla(de, conElementos = false) {
  const a = de === 'izq' ? 'der' : 'izq';
  // valores por pie: quedan iguales (los del pie de origen) y el candado se cierra
  for (const id of POR_PIE) if (separado.has(id)) { if (de === 'der') $(id).value = $(id + 'Der').value; ponerSeparado(id, false); }
  // los elementos no: lo elegido es la plantilla (Ernesto, 2026-11-16); cada elemento se refleja desde su panel
  // línea de corte: la del derecho propia (puntosDer) se quita o pasa a ser la de los dos
  if (contornoActual?.puntosDer) {
    if (de === 'der') {
      const h = hormaDe(hormaId(), contornoActual), hD = hormaDe(hormaId(), { puntos: contornoActual.puntosDer });
      $('largo').value = Math.round(num('largo') * hD.largo / h.largo * 10) / 10; $('talla').value = tallaDeLargo(num('largo')); pintarNotaLargo();
      if (!$('anchoAuto').checked) $('ancho').value = (num('ancho') * hD.ancho / h.ancho).toFixed(2);
      contornoActual = { ...contornoActual, puntos: contornoActual.puntosDer };
    }
    contornoActual = { ...contornoActual }; delete contornoActual.puntosDer; pintarContorno();
  }
  // altura del borde editada (va por lado interno/externo: queda en espejo sola)
  if (alturaBordeActual) alturaBordeActual = { ...alturaBordeActual, [a]: alturaBordeActual[de] ? JSON.parse(JSON.stringify(alturaBordeActual[de])) : null };
  // correcciones por pie (2026-12-01, Ernesto: "no está funcionando reflejar"): corrección del arco medial, mover ápice
  // y alza también pasan al otro pie; antes quedaban las del otro y las plantillas seguían distintas
  const sufDe = de === 'izq' ? 'Izq' : 'Der', sufA = a === 'izq' ? 'Izq' : 'Der';
  for (const base of ['corrArco', 'corrApice', 'alza']) $(base + sufA).value = $(base + sufDe).value;
  // elementos y zonas (2026-12-01, Ernesto: "quiero darle en reflejar pero no se refleja"): con la casilla marcada
  // también pasan, igual que "Reflejar al otro pie" de cada elemento y "Copiar al otro pie" de cada zona
  if (conElementos) {
    for (const e of elegidos) {
      e[a] = e[de]; e.mov[a] = [...e.mov[de]]; e.giro[a] = e.giro[de]; e.tam[a] = [...e.tam[de]];
      if (e.caja?.[de]) e.caja[a] = JSON.parse(JSON.stringify(e.caja[de])); else if (e.caja) { delete e.caja[a]; if (!e.caja.izq && !e.caja.der) delete e.caja; }
    }
    zonas = zonas.filter(z => z.pie !== a).concat(zonas.filter(z => z.pie === de).map(z => ({ ...z, pie: a, puntos: z.puntos.map(([x, y]) => [-x, y]), ...(z.ovalo ? { ovalo: { ...z.ovalo } } : {}) })));
    if (zonaElegida >= zonas.length) zonaElegida = -1;
    for (const b of dibujosBase) if (b.pies[de]) b.pies[a] = enEspejo(b.pies[de]);
  }
  pintarElementos(); pedir();
  mensaje(conElementos
    ? `Plantilla ${nombrePie(de)} reflejada en la ${nombrePie(a)}, con sus elementos y zonas. Se deshace con Ctrl+Z.`
    : `Plantilla ${nombrePie(de)} reflejada en la ${nombrePie(a)} (alturas, correcciones, contorno y altura del borde; los elementos no cambian). Se deshace con Ctrl+Z.`);
}
$('ppReflejar').addEventListener('click', () => { if (plantillaElegida) reflejarPlantilla(plantillaElegida, $('ppConElementos').checked); });
$('ppCorte').addEventListener('click', () => { if (!lc) empezarCorte(); });
$('ppCerrar').addEventListener('click', () => { plantillaElegida = null; pintarPanelPlantilla(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && plantillaElegida && !lc) { plantillaElegida = null; pintarPanelPlantilla(); } });

// ---- Módulos (como LutraCAD, 2026-11-17): 1. Base y 2. Diseño se editan y la plantilla se ve como lámina;
// 3. EVA o Imprimir (según el método de producción) y 4. Exportar dejan el diseño fijo y la muestran sólida ----
let modulo = 'base';
const fijoModulo = () => modulo === 'exportar' || modulo === 'produccion';
const enLamina = () => modulo === 'base' || modulo === 'diseno';
const NOTAS = {
  base: 'Paciente, talla y alturas. Los elementos se pueden arrastrar en el 3D. La plantilla se ve como lámina.',
  diseno: 'Agregue elementos y arrástrelos en el 3D para ubicarlos (Ctrl + arrastrar para girarlos).',
  produccion: 'Diseño fijo: la plantilla se ve sólida, como sale de la máquina. Ajustes de la producción.',
  exportar: 'Diseño fijo: los elementos ya no se mueven. Revise los avisos y exporte (las medidas se cambian en 2. Diseño).',
};
function ponerModulo(m) {
  const antes = modulo; modulo = m;
  document.querySelectorAll('[data-modulo]').forEach(b => { b.classList.toggle('activo', b.dataset.modulo === m); b.setAttribute('aria-selected', b.dataset.modulo === m); });
  document.querySelectorAll('aside [data-en]').forEach(s => { s.hidden = !s.dataset.en.split(' ').includes(m); });
  if (zonando && antes !== m) usarHerramienta('zona');   // la zona se dibuja en 2. Diseño: al salir se apaga
  pintarModuloProduccion();
  $('notaModulo').textContent = NOTAS[m];
  // con el diseño fijo: si se estaba editando la línea de corte, se guarda lo hecho y se cierra
  // (auditoría 2026-11-16: quedaba abierta y se podía seguir editando en Exportar)
  if (fijoModulo()) { if (lc) terminarCorte(true); activo = -1; plantillaElegida = null; refrescarPosiciones();
    // auditoría 2026-11-19: el panel del escaneo o de la muestra elegidos quedaba flotando en Imprimir y Exportar
    if (objElegido) elegirObjeto(null); }
  if (fijoModulo()) dibElegido = null; pintarDibujos();
  pintarPanelElemento(); bloquearMedidas();
  // lámina ↔ sólido: se vuelve a dibujar
  if (antes !== m && (antes === 'base' || antes === 'diseno') !== enLamina()) pedir();
}
document.querySelectorAll('[data-modulo]').forEach(b => b.addEventListener('click', () => ponerModulo(b.dataset.modulo)));
ponerModulo('base');
document.querySelectorAll('[data-herr]').forEach(b => b.addEventListener('click', () => usarHerramienta(b.dataset.herr)));
// Descarga y Prótesis, en 2. Diseño → Elementos (2026-12-11): prenden el dibujo con ese tipo; otro clic lo apaga
function pintarBotonesZona() {
  const cual = formaNueva ?? tipoZonaNueva;
  document.querySelectorAll('[data-zona-nueva]').forEach(b => { const si = zonando && b.dataset.zonaNueva === cual; b.classList.toggle('activo', si); b.setAttribute('aria-pressed', si); });
}
document.querySelectorAll('[data-zona-nueva]').forEach(b => b.addEventListener('click', () => {
  const t = b.dataset.zonaNueva;
  if (zonando && t === (formaNueva ?? tipoZonaNueva)) { usarHerramienta('zona'); return; }
  if (zonando) usarHerramienta('zona');   // se estaba dibujando del otro tipo: se empieza de nuevo
  if (zonaElegida >= 0) elegirZona(-1);
  formaNueva = t === 'ovalo' || t === 'apofisis' ? t : null; tipoZonaNueva = formaNueva ? 'descarga' : t; usarHerramienta('zona');
}));
// desde la biblioteca (ventana "Agregar elemento"): empieza a poner esa zona
function empezarZona(t) {
  if (zonando) usarHerramienta('zona');
  if (zonaElegida >= 0) elegirZona(-1);
  formaNueva = t; tipoZonaNueva = 'descarga'; usarHerramienta('zona');
}
function usarHerramienta(h) {
  // medir y corte usan el clic: prender uno apaga el otro
  if (h === 'medir' || h === 'corte' || h === 'regla' || h === 'zona') {
    const prender = !{ medir: midiendo, corte: cortando, regla: reglando, zona: zonando }[h];
    midiendo = prender && h === 'medir'; cortando = prender && h === 'corte'; reglando = prender && h === 'regla';
    zonando = prender && h === 'zona';
    // una regla a medio poner (un solo punto) se descarta al apagar la herramienta; igual una zona a medio dibujar
    if (!reglando && reglas.length && !reglas[reglas.length - 1].b) { reglas.pop(); visor?.pedir(); }
    if (!zonando && dibujoZona) { dibujoZona = null; cursorZona = null; visor?.pedir(); }
    if (zonando && formaNueva === 'apofisis') mensaje('Descarga de apófisis: clic en la plantilla a la altura de la apófisis; se pega sola al borde de afuera. Esc cancela.');
    else if (zonando && formaNueva === 'ovalo') mensaje('Óvalo: clic en la plantilla donde va el centro de la descarga. Esc cancela.');
    else if (zonando) mensaje((tipoZonaNueva === 'relleno' ? 'Prótesis' : 'Descarga') + ': clic en la plantilla para poner los puntos del contorno; clic en el primero (o Enter) cierra la zona. Retroceso borra el último punto, Esc cancela.');
    for (const [k, si] of [['medir', midiendo], ['corte', cortando], ['regla', reglando]])
      document.querySelector(`[data-herr=${k}]`).classList.toggle('activo', si);
    pintarBotonesZona();
    document.querySelector('.visor').classList.toggle('midiendo', midiendo || reglando || zonando);
    document.querySelector('.visor').classList.toggle('cortando', cortando);
    return;
  }
  // los dos mapas se excluyen: elegir uno apaga el otro
  ponerMapa(modoMapa === (h === 'mapa' ? 'alturas' : 'ajuste') ? null : (h === 'mapa' ? 'alturas' : 'ajuste'));
}
const rgb = c => `rgb(${c.map(v => Math.round(v * 255)).join(',')})`;
function ponerMapa(m) {
  modoMapa = m;
  document.querySelector('[data-herr=mapa]').classList.toggle('activo', m === 'alturas');
  document.querySelector('[data-herr=ajuste]').classList.toggle('activo', m === 'ajuste');
  $('leyenda').hidden = !m;
  // leyenda: de arriba a abajo
  if (m === 'alturas') $('leyenda').innerHTML = `<div class="escala" style="background:linear-gradient(to top, ${PASOS_MAPA.map(rgb).join(',')})"></div>` +
    [ALTO_MAPA, 16, 12, 8, 4, 0].map(v => `<span>${v === ALTO_MAPA ? v + '+ ' : v + ' '}mm</span>`).join('');
  if (m === 'ajuste') $('leyenda').innerHTML = `<div class="escala" style="background:linear-gradient(to top, ${rgb(PASOS_AJUSTE[0])} 0%, ${rgb(PASOS_AJUSTE[1])} 33%, ${rgb(PASOS_AJUSTE[2])} 100%)"></div>` +
    ['+6 hueco', '+4', '+2', '0 toca', '−1,5', '−3 más alta'].map(v => `<span>${v} mm</span>`).join('');
  pedir();
}
$('borrarMedidas').addEventListener('click', () => { medidasTomadas = []; reglas = []; reglaElegida = null; $('borrarMedidas').hidden = true; visor?.pedir(); });

// ---- Vistas ----
document.querySelectorAll('[data-vista]').forEach(b => b.addEventListener('click', () => visor?.vista(b.dataset.vista)));
// cubo de vistas (como Bambu Studio) y perspectiva
if (visor) crearCubo($('cuboVistas'), visor);
$('perspectiva').addEventListener('click', () => {
  const si = !$('perspectiva').classList.contains('activo');
  $('perspectiva').classList.toggle('activo', si); visor?.perspectivaSiNo(si);
});
// mostrar u ocultar cada pie (al menos uno queda a la vista)
document.querySelectorAll('[data-ver-pie]').forEach(b => b.addEventListener('click', () => {
  const otro = document.querySelector(`[data-ver-pie="${b.dataset.verPie === 'izq' ? 'der' : 'izq'}"]`);
  if (b.classList.contains('activo') && !otro.classList.contains('activo')) otro.classList.add('activo');
  b.classList.toggle('activo');
  const iz = document.querySelector('[data-ver-pie="izq"]').classList.contains('activo'), de = document.querySelector('[data-ver-pie="der"]').classList.contains('activo');
  pies = iz && de ? 'ambos' : iz ? 'izq' : 'der'; cambioPies = true; pedir();
}));

// ---- Archivos ----
const mensaje = (texto, ok = true) => { const m = $('mensaje'); m.textContent = texto; m.className = 'mensaje ' + (ok ? 'ok' : 'mal'); if (!ok) anotarError('mensaje', texto); };
let inicio = null;   // pantalla de inicio y carpeta de trabajo (inicio.js); se crea al final
// deja la pantalla sin paciente: sin escaneo, muestra, contorno, elementos ni orden
function limpiarPaciente() {
  escaneos.izq = null; escaneos.der = null; contornoActual = null; alturaBordeActual = null; pintarContorno();
  elegidos = []; activo = -1; abiertos.clear(); ordenActual = null; indicadaPor = ''; pintarOrden(); pintarElementos();
  muestra = null; muestrasCarpeta = []; muestrasNoLeidas = []; muestraPedida = null; ladoPedido = null; $('datosMuestra').hidden = true; pintarListaMuestras();
  pintarEscaneo(); document.querySelector('[data-herr=ajuste]').hidden = true;
  // contacto total apagado en cada paciente nuevo (Ernesto, 2026-12-11: "mejor que no se prenda por defecto"); se
  // prende a mano cuando se quiere copiar el pie. Los diseños guardados lo traen en su receta.
  $('contactoActivo').checked = false;
}
// medida desde muestra o escaneo (o sin talla): el largo en mm enteros, sin redondear hacia arriba (Ernesto, 2026-12-11:
// 294.8 → "294mm"); con guía de tallas, la talla
const tallaCorta = d => d.talla == null || d.medidaDesde === 'muestra' ? Math.floor(d.largo) + 'mm' :d.cuadro === 'hombre' ? `US${d.talla}H` : d.cuadro === 'dama' ? `US${d.talla}D` : 'T' + d.talla;
// Nombre de los archivos: paciente, producto, material y tipo de calzado del diseño (Ernesto, 2026-12-02: "Glam TPU
// Tacos" en el nombre del STL) y talla. material = false: sin el material (el G-code del EVA lo pone él mismo).
function nombreMaterial(id) {
  { const m = MATERIALES_34.find(m => m.id === id); if (m) return m.nombre; }
  for (const s of ['materialResina', 'materialEva']) { const o = [...$(s).options].find(o => o.value === id); if (o) return o.textContent; }
  return '';
}
function nombreBase(d, { material = true } = {}) {
  const limpio = s => s.normalize('NFC').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim();
  const prod = d.producto === 'resina' ? 'resina' : d.producto;
  const mat = material && d.material ? nombreMaterial(d.material) : '', calzado = inicio?.proyecto?.()?.datos?.tipoCalzado ?? '';
  // sin repetir palabras que ya dice el producto (p. ej. "resina")
  const extra = [mat, calzado].filter(Boolean).join(' ').split(/\s+/)
    .filter((w, i, a) => w && w.toLowerCase() !== prod.toLowerCase() && a.findIndex(x => x.toLowerCase() === w.toLowerCase()) === i).join(' ');
  // 3/4 (2026-12-10): "3-4" después del producto (Windows no acepta la barra en un nombre de archivo)
  return limpio(`${d.paciente || 'sin nombre'} ${prod}${d.tresCuartos ? ' 3-4' : ''} ${extra} ${tallaCorta(d)}`).slice(0, 150).trim();
}
// Los archivos que se generan van a la carpeta del proyecto, en la carpeta de trabajo compartida (OneDrive)
// devuelve el nombre con que quedó (se acorta si la ruta pasa el límite de Windows)
async function guardar(nombre, cuerpo) { return inicio.guardarArchivo(nombre, cuerpo); }
// con un casillero fuera de rango la pantalla muestra lo último válido: no se exporta eso (auditoría 2026-11-18)
function hayFueraDeRango() {
  // auditoría 2026-12-21: si lo último no se pudo generar, en pantalla sigue la plantilla anterior: no se exporta esa
  if (noSeGenero) { mensaje('No se exportó: la plantilla no se pudo generar con los valores actuales (' + noSeGenero + '). Deshaga el último cambio.', false); return true; }
  const f = valoresFuera();
  // y la plantilla que de verdad se exporta (QA-02: una receta con ancho 99999 daba 99998 mm de antepié)
  // los dos pies (QA-02c: con línea de corte propia el derecho puede salir distinto)
  for (const [pie, m] of [['izq', actual?.m], ['der', actual?.mDer ?? actual?.m]]) {
    if (!m) continue;
    if (!(m.anchoAntepie >= 40 && m.anchoAntepie <= 140)) f.push(`Ancho antepié de la plantilla ${pie} (${f1(m.anchoAntepie)} mm; de 40 a 140)`);
    if (!(m.anchoTalon >= 30 && m.anchoTalon <= 110)) f.push(`Ancho talón de la plantilla ${pie} (${f1(m.anchoTalon)} mm; de 30 a 110)`);
  }
  // elementos de la indicación del doctor sin revisar (2026-11-24): no se exporta hasta confirmar su ubicación
  const sinRevisar = elegidos.filter(e => e.revisar).map(e => nombreElemento(e.id));
  sinRevisar.push(...zonas.filter(z => z.revisar).map(z => `Descarga de apófisis (${nombrePie(z.pie)})`));
  if (sinRevisar.length) f.push(`la ubicación de ${sinRevisar.join(', ')} (vino de la indicación: arrástrelo o use "Ubicación revisada")`);
  if (f.length) mensaje("No se exportó: revise " + f.join(", ") + ".", false); return f.length > 0; }
// ¿El diseño tiene lo que pide la ficha anagráfica? (Ernesto, 30/12/2026). Se valida con excepciones antes de exportar
// el STL, generar un G-code o mandar a una cola: si algo no coincide (o no se pudo comprobar) se le muestra al diseñador
// la ventana "Revise antes de exportar" y elige si sigue igual (p. ej. el doctor cambió la indicación por teléfono) o vuelve a corregir. Lo que
// aceptó queda anotado en la orden del diseño y no se vuelve a preguntar mientras las diferencias sean las mismas.
function disenoParaValidar(d) {
  const t = d.medidaDesde === 'guia' && d.talla != null ? CUADROS[d.cuadro]?.tallas.find(x => String(x.talla) === String(d.talla)) : null;
  return { elementos: d.elementos, zonas: d.zonas, material: selectorDelMetodo().value, tresCuartos: !!d.tresCuartos,
           tallaEU: t?.eu != null ? String(t.eu) : null, nombreElemento, nombreMaterial,
           existeMaterial: id => esMaterial34(id) || maquinas.materiales.some(m => m.id === id) || maquinas.resinas.some(m => m.id === id) };
}
async function indicacionCumplida() {
  const pide = ordenActual?.pide; if (!pide) return true;
  let error = null;
  try { validarIndicacion(pide, disenoParaValidar(actual.d)); }
  catch (e) { error = e instanceof ErrorIndicacion ? e : new ErrorIndicacion([`No se pudo comprobar el diseño contra la indicación (${e?.message || e})`]); }
  if (!error) { if (ordenActual.aceptado) { delete ordenActual.aceptado; } return true; }
  const firma = error.diferencias.join(' | ');
  if (ordenActual.aceptado?.firma === firma) return true;
  const r = await ventanaIndicacion(error.filas);
  if (r !== 'exportar') {
    mensaje('No se exportó: el diseño no coincide con la indicación del doctor: ' + error.diferencias.join('; ') + '.', false);
    if (r && typeof r === 'object') irADiferencia(r);
    return false;
  }
  ordenActual.aceptado = { firma, cuando: new Date().toISOString() };
  return true;
}
// Ventana "Revise antes de exportar" (maqueta B elegida por Ernesto, 30/12): lo que pide el doctor (verde) al lado de lo
// que tiene el diseño (rojo), "Ir" en cada fila, "Volver a corregir" y "Exportar igual". Devuelve 'exportar', null
// (volver) o el destino de la fila ({ tipo, … }) si tocó "Ir".
function ventanaIndicacion(filas) {
  let dlg = $('ventanaIndicacion');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'ventanaIndicacion'; dlg.className = 'ventana-indicacion'; document.body.append(dlg); }
  const de = ordenActual?.indicacion ? ` · ${esc(ordenActual.indicacion)}` : '';
  dlg.innerHTML = `<div class="vi-cab"><h3>Revise antes de exportar</h3><p>Lo que pide la ficha anagráfica y lo que tiene el diseño${de}</p></div>
    <div class="vi-cuerpo"><table><thead><tr><th>Qué</th><th>Pide el doctor</th><th>Tiene el diseño</th><th></th></tr></thead><tbody>
    ${filas.map((f, i) => `<tr><td>${esc(f.que)}</td><td class="vi-pide">${esc(f.pide)}</td><td class="vi-tiene">${esc(f.tiene)}</td><td>${f.ir ? `<button type="button" data-vi-ir="${i}">Ir</button>` : ''}</td></tr>`).join('')}
    </tbody></table><p class="vi-nota">Puede exportar igual si el doctor aprobó el cambio: queda anotado en el diseño.</p></div>
    <div class="vi-pie"><button type="button" data-vi="volver">Volver a corregir</button><button type="button" data-vi="exportar" class="vi-igual">Exportar igual</button></div>`;
  return new Promise(ok => {
    dlg.onclick = ev => {
      const ir = ev.target.closest('[data-vi-ir]'), b = ev.target.closest('[data-vi]');
      if (ir) { dlg.close(); ok(filas[+ir.dataset.viIr].ir); return; }
      if (b) { dlg.close(); ok(b.dataset.vi === 'exportar' ? 'exportar' : null); return; }
      if (ev.target === dlg) { dlg.close(); ok(null); }
    };
    dlg.oncancel = () => ok(null);
    dlg.showModal();
    dlg.querySelector('[data-vi="volver"]').focus();
  });
}
// "Ir": muestra el submódulo donde se corrige esa fila (app/diseno.js → plantillasMostrar) y elige el elemento o la descarga
function irADiferencia(ir) {
  try {
    let el = null;
    if (ir.tipo === 'elemento') {
      const k = elegidos.findIndex(e => e.id === ir.id);
      if (k >= 0) { activo = k; activoPie = 'izq'; abiertos.add(k); pintarElementos(); refrescarPosiciones(); el = document.querySelector(`[data-tarjeta="${k}"]`); }
      el ??= $('listaElementos');
    } else if (ir.tipo === 'zona') {
      const k = zonas.findIndex(z => z.pie === ir.pie && z[ir.zona]);
      if (k >= 0) elegirZona(k);
      el = $('zonasRevisar') ?? $('listaElementos');
    } else if (ir.tipo === 'material') el = $('materialPlantilla');
    else if (ir.tipo === 'largo') el = $('tresCuartosActivo');
    else if (ir.tipo === 'talla') el = $('talla');
    if (el && !window.plantillasMostrar?.(el)) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } catch (e) { console.warn('No se pudo ir a la diferencia:', e); }
}
const dondeSeGuarda = () => inicio?.carpetaProyecto() ?? '';

// Carpeta elegida por el diseñador para el STL y el G-code (Ernesto, 2026-11-19), además de la copia en la carpeta
// del proyecto. Se pregunta antes de generar: el navegador solo abre el diálogo justo después del clic.
// null = no se pregunta; false = canceló.
try { const v = localStorage.getItem('plantillas.elegirCarpeta'); if (v != null) $('elegirCarpeta').checked = v === '1'; } catch { /* sin almacenamiento */ }
$('elegirCarpeta').addEventListener('change', () => { try { localStorage.setItem('plantillas.elegirCarpeta', $('elegirCarpeta').checked ? '1' : '0'); } catch { /* sin almacenamiento */ } });
async function pedirCarpetaDestino() {
  if (!$('elegirCarpeta').checked) return null;
  if (!window.showDirectoryPicker) throw new Error('este navegador no deja elegir carpetas; use Google Chrome o Microsoft Edge actualizados');
  try { return await window.showDirectoryPicker({ id: 'plantillas-exportar', mode: 'readwrite', startIn: 'downloads' }); }
  catch (e) { if (e.name === 'AbortError') return false; throw e; }
}
async function escribirEnCarpeta(dir, nombre, cuerpo) {
  const f = await dir.getFileHandle(nombre, { create: true }), w = await f.createWritable();
  await w.write(cuerpo); await w.close();
}

$('exportar').addEventListener('click', async () => {
  if (!actual || hayFueraDeRango() || !(await indicacionCumplida())) return;
  try {
    const destino = await pedirCarpetaDestino();
    if (destino === false) { mensaje('No se exportó: no se eligió la carpeta.', false); return; }
    const base = nombreBase(actual.d), archivos = [];
    for (const lado of ['izq', 'der']) {
      const nombre = `${base} ${lado}.stl`, stl = aSTL(solido(actual[lado], { dosColores: true }), nombre);
      archivos.push(await guardar(nombre, stl));
      if (destino) await escribirEnCarpeta(destino, nombre, stl);
    }
    // dibujo de dos colores (2026-12-21): su pieza va aparte, en el mismo lugar que la plantilla
    let conPieza = 0;
    for (const lado of ['izq', 'der']) {
      const t = piezaDibujo(actual[lado]); if (!t) continue;
      const nombre = `${base} dibujo ${lado}.stl`, stl = aSTL(t, nombre); conPieza++;
      archivos.push(await guardar(nombre, stl));
      if (destino) await escribirEnCarpeta(destino, nombre, stl);
    }
    const nota = conPieza ? ` Además, el dibujo de otro color en ${conPieza === 1 ? 'un STL' : '2 STL'} "… dibujo": en Bambu Studio abra juntos la plantilla y su dibujo, y acepte cargarlos como un solo objeto.` : '';
    archivos.push(await guardar(`${base} receta.json`, JSON.stringify({ ...actual.d, fecha: new Date().toISOString() }, null, 2)));
    await inicio.exportado(archivos);
    const acortado = archivos[0] !== `${base} izq.stl` ? ' (en la carpeta del diseño el nombre se acortó: la ruta completa pasaba el límite de Windows)' : '';
    mensaje(destino
      ? `Guardados en la carpeta "${destino.name}": "${base} izq.stl" y "${base} der.stl". Copia y archivo del diseño en ${dondeSeGuarda()}${acortado}.${nota}`
      : `Guardados en ${dondeSeGuarda()}: "${archivos[0]}", "${archivos[1]}" y el archivo del diseño${acortado}.${nota}`);
    marcarExportado();
  } catch (e) { mensaje('No se guardó: ' + e.message, false); }
});

// ---- G-code para la fresadora de EVA (Sensor Medica VX1R con EdingCNC; Ernesto 2026-11-17) ----
// El par en un bloque de 350 × 260 mm, como los trabajos que ya fresa la máquina (motor/fresado.js). Se guarda como
// .iso en la carpeta del proyecto, junto a los STL.
// Mesa de trabajo e impresora (Ernesto, 2026-11-19, como LutraCAD): se eligen aquí (3. EVA / 3. Imprimir) y sus
// parámetros se editan en Inicio → Máquinas (app/maquinas.js, carpeta compartida Biblioteca/maquinas.json).
let maquinas = listaMaquinas(null);
const mesaElegida = () => maquinas.mesas.find(m => m.id === $('mesaElegida').value) ?? maquinas.mesas[0];
const impresoraElegida = () => maquinas.impresoras.find(m => m.id === $('impresoraElegida').value) ?? maquinas.impresoras[0];
const materialElegido = () => maquinas.materiales.find(m => m.id === $('materialEva').value) ?? maquinas.materiales[0];
function pintarMaquinasDiseno() {
  for (const [id, lista] of [['mesaElegida', maquinas.mesas], ['materialEva', maquinas.materiales], ['impresoraElegida', maquinas.impresoras], ['materialResina', maquinas.resinas], ['cintaElegida', maquinas.cintas]]) {
    const sel = $(id), antes = sel.dataset.pedida || sel.value;
    sel.innerHTML = lista.map(m => `<option value="${esc(m.id)}">${esc(m.nombre)}</option>`).join('');
    sel.value = lista.some(m => m.id === antes) ? antes : lista[0].id;
  }
  { const s = $('material34'), antes = s.value;   // los de 3/4 y los EVA de la lista
    s.innerHTML = [...MATERIALES_34, ...maquinas.materiales].map(m => `<option value="${esc(m.id)}">${esc(m.nombre)}</option>`).join('');
    s.value = [...s.options].some(o => o.value === antes) ? antes : MATERIALES_34[0].id; }
  const m = mesaElegida(), p = impresoraElegida(), n = v => String(v).replace('.', ',');
  $('notaMesa').textContent = `Bloque ${m.largo} × ${m.ancho} mm · fresa de punta redonda ${n(m.diametro)} mm a ${m.husillo.toLocaleString('es')} rpm · filas cada ${n(m.pasoY)} mm. Cero en el centro del bloque y Z 0 sobre la mesa. Se cambia en Fresado → Ajustes; el G-code se genera en 4. Exportar.`;
  // los avances son los de la mesa (Ajustes de la fresadora); el material no tiene avances propios (2026-12-28)
  { const t = materialElegido(); $('notaMaterial').textContent = `Shore ${t.shore}${t.notas ? ' · ' + t.notas : ''}. Va en el nombre del archivo. Avances (de la mesa): acabado F${m.fAcabado ?? 6600}, contorneado F${m.fContorno ?? 1800} mm/min; se cambian en los Ajustes de la fresadora.`; }
  $('notaImpresora').textContent = `Área ${p.x} × ${p.y} × ${p.z} mm${p.notas ? ' · ' + p.notas : ''}. Se cambia en Impresión → Bambu Lab H2D → Ajustes.`;
  pintarMaterialPlantilla();
  { const c = cintaElegida(); $('notaCinta').textContent = `BETA · cabezal a ${c.angulo}°, ${c.temp} °C, flujo ${c.flujo} %, capas de ${n((c.paso * Math.sin(c.angulo * Math.PI / 180)).toFixed(2))} mm, ${c.paredes} paredes, relleno ${c.relleno} % (flujo ${c.flujoRelleno ?? 60} %). El G-code se genera en 4. Exportar; el perfil se cambia en Impresión → Cinta PodoTec3D → Ajustes.`; }
}
const cintaElegida = () => maquinas.cintas.find(m => m.id === $('cintaElegida').value) ?? maquinas.cintas[0];
$('cintaElegida').addEventListener('change', () => { delete $('cintaElegida').dataset.pedida; pintarMaquinasDiseno(); pedir(); });
// al llegar o cambiar las máquinas de la carpeta, los ajustes de la cinta de 4. Exportar vuelven a los del perfil
function aplicarMaquinas(datos) { maquinas = listaMaquinas(datos); pintarMaquinasDiseno(); pedir(); }
$('mesaElegida').addEventListener('change', () => {
  delete $('mesaElegida').dataset.pedida;
  $('altoBloque').value = mesaElegida().alto;   // el alto por defecto de esa mesa (se puede cambiar)
  pintarMaquinasDiseno(); pedir();
});
$('impresoraElegida').addEventListener('change', () => { delete $('impresoraElegida').dataset.pedida; pintarMaquinasDiseno(); pedir(); });
for (const id of ['materialEva', 'materialResina'])
  $(id).addEventListener('change', () => { delete $(id).dataset.pedida; if (!esMaterial34(materialDiseno) && !($('tresCuartosActivo').checked && id !== 'materialEva')) { materialDiseno = $(id).value; if ($('tresCuartosActivo').checked) $('material34').value = materialDiseno; } pintarMaquinasDiseno(); pedir(); });
// ---- "Material" en Plantilla (Ernesto, 2026-12-11): la lista del método elegido y el material sincronizado con él ----
// (Inicio mostraba "Class TPU" en un diseño de fresado EVA: el material no seguía al cambiar de método)
const materialesDelMetodo = () => $('tresCuartosActivo').checked ? [...MATERIALES_34, ...maquinas.materiales] : esEVA() ? maquinas.materiales : maquinas.resinas;
const selectorDelMetodo = () => $($('tresCuartosActivo').checked ? 'material34' : esEVA() ? 'materialEva' : 'materialResina');
// se llama también antes de que existan las máquinas (al arrancar): entonces no hace nada
function pintarMaterialPlantilla() {
  try {
    const lista = materialesDelMetodo(), s = $('materialPlantilla');
    const ops = l => l.map(m => `<option value="${esc(m.id)}">${esc(m.nombre)}</option>`).join('');
    s.innerHTML = $('tresCuartosActivo').checked ? `<optgroup label="3/4">${ops(MATERIALES_34)}</optgroup><optgroup label="EVA (fresado)">${ops(maquinas.materiales)}</optgroup>` : ops(lista);
    s.value = lista.some(m => m.id === materialDiseno) ? materialDiseno : selectorDelMetodo().value;
  } catch (e) { if (!(e instanceof ReferenceError)) throw e; }
}
// al cambiar de método o abrir un diseño: un material de otro método pasa al del método (el de su lista)
function ajustarMaterialAlMetodo() {
  try {
    const lista = materialesDelMetodo(), sel = selectorDelMetodo();
    if (lista.some(m => m.id === materialDiseno)) { sel.value = materialDiseno; delete sel.dataset.pedida; }
    else {
      // una 3/4 fresada con un EVA que ya no está en la lista: pasa al EVA elegido, no a Motion
      if ($('tresCuartosActivo').checked && esEVA() && materialDiseno) sel.value = $('materialEva').value;
      if (materialDiseno) materialDiseno = sel.value;
    }
    pintarMaterialPlantilla();
  } catch (e) { if (!(e instanceof ReferenceError)) throw e; }
}
// ---- Tipo de calzado en Plantilla (Ernesto, 2026-12-11): el del diseño abierto (Inicio), con lista y "Otro" ----
function pintarCalzado() {
  const p = inicio?.proyecto?.(), v = p?.datos?.tipoCalzado ?? '', sel = $('calzadoSel'), inp = $('calzadoOtro');
  sel.innerHTML = opcionesCalzado(v);
  inp.value = sel.value === CALZADO_OTRO ? v : ''; verCalzado(sel, inp);
  sel.disabled = inp.disabled = !p;
  sel.title = p ? 'Va en el nombre de los archivos. Es el mismo que se ve en Inicio, en la lista de diseños del paciente.'
    : 'Abra o cree el diseño del paciente en Inicio para elegir el tipo de calzado.';
}
async function guardarCalzado() {
  if (!inicio?.proyecto?.()) return;
  try { await inicio.ponerTipoCalzado(valorCalzado($('calzadoSel'), $('calzadoOtro'))); }
  catch (e) { mensaje('No se guardó el tipo de calzado: ' + e.message, false); }
}
$('calzadoSel').addEventListener('change', () => {
  verCalzado($('calzadoSel'), $('calzadoOtro'));
  if ($('calzadoSel').value === CALZADO_OTRO) { $('calzadoOtro').focus(); if ($('calzadoOtro').value.trim()) guardarCalzado(); } else guardarCalzado();
});
$('calzadoOtro').addEventListener('change', () => { vaciarCalzado($('calzadoSel'), $('calzadoOtro')); guardarCalzado(); });
// vacía y sin cambio (se eligió Otro y no se escribió nada): al salir vuelve la lista
$('calzadoOtro').addEventListener('blur', () => vaciarCalzado($('calzadoSel'), $('calzadoOtro')));
// al volver de Inicio (donde se puede cambiar en la lista de diseños) o al abrir otro diseño
new MutationObserver(() => { if ($('inicio').hidden) pintarCalzado(); }).observe($('inicio'), { attributes: true, attributeFilter: ['hidden'] });
pintarCalzado();
$('materialPlantilla').addEventListener('change', () => {
  const v = $('materialPlantilla').value;
  if ($('tresCuartosActivo').checked) { $('material34').value = v; ponerMetodo('tres_cuartos'); return; }
  const sel = selectorDelMetodo(); sel.value = v; materialDiseno = v; sel.dispatchEvent(new Event('change'));
});
pintarMaquinasDiseno();
$('exportarGcode').addEventListener('click', async () => {
  if (!actual || hayFueraDeRango() || !(await indicacionCumplida())) return;
  try {
    // auditoría 2026-11-18: vacío o con letras ya no se toma 26 por su cuenta; se pide el alto real del bloque
    const alto = parseFloat($('altoBloque').value), base = nombreBase(actual.d, { material: false });
    if (!Number.isFinite(alto) || alto < 10 || alto > 60) { mensaje('No se generó el G-code: escriba el alto real del bloque de EVA (de 10 a 60 mm).', false); $('altoBloque').focus(); return; }
    const mesa = mesaElegida();
    const destino = await pedirCarpetaDestino();
    if (destino === false) { mensaje('No se generó el G-code: no se eligió la carpeta.', false); return; }
    // material EVA (2026-11-21): sus velocidades, y su nombre en el archivo para poner el bloque correcto
    const mat = materialElegido();
    const r = gcodeEVA(actual.izq, actual.der, { ...opcionesGcode(mesa, alto, mat), nombre: `${base} ${mat.nombre}` });
    if (r.avisos.length) { mensaje('No se generó el G-code: ' + r.avisos.join(' '), false); return; }
    const nombre = `${base} ${mat.nombre} fresadora${mesa.extension ?? '.iso'}`;   // extensión de la mesa (2026-11-27)
    await guardar(nombre, r.texto);
    if (destino) await escribirEnCarpeta(destino, nombre, r.texto);
    mensaje(`Guardado en ${destino ? `la carpeta "${destino.name}" (y copia en ${dondeSeGuarda()})` : dondeSeGuarda()}: "${nombre}" (${r.lineas.toLocaleString('es')} líneas, ≈ ${Math.round(r.minutosReales)} min en la máquina, alto máximo ${r.alturaMax.toFixed(1).replace('.', ',')} mm). Antes de fresar: revíselo en la vista de EdingCNC y páselo primero en el aire.`);
  } catch (e) { mensaje('No se generó el G-code: ' + e.message, false); }
});

// ---- G-code para la impresora de cinta PodoTec3D (BETA, Ernesto 2026-11-23) ----
// Laminador propio (motor/cinta.js) con el perfil de ideaMaker que usa la máquina: el par en la cinta, el derecho y
// después el izquierdo, la punta primero. Se guarda en la carpeta del proyecto (y en la elegida, si está marcado).
// Prueba chica (2026-11-23, Ernesto): solo los primeros 40 mm de cinta = la punta del pie derecho, para la primera
// impresión con el laminador propio (unos minutos), antes de una plantilla entera.
async function exportarCinta(prueba) {
  if (!actual || hayFueraDeRango() || !(await indicacionCumplida())) return;
  try {
    const destino = await pedirCarpetaDestino();
    if (destino === false) { mensaje('No se generó el G-code de la cinta: no se eligió la carpeta.', false); return; }
    const base = nombreBase(actual.d), nombre = prueba ? `${base} cinta PRUEBA 40mm BETA.gcode` : `${base} cinta BETA.gcode`;
    mensaje('Laminando para la impresora de cinta (beta)… puede tardar unos segundos.');
    await new Promise(r => setTimeout(r, 30));
    const { gcodeCinta } = await import('../motor/cinta.js');
    const perfil = opcionesConAjustes(cintaElegida(), ajustesDeCinta(cintaElegida()));
    const r = prueba ? gcodeCinta([{ g: actual.der, nombre: base + ' derecho (prueba 40 mm)' }], { ...perfil, hastaMm: 40 })
      : gcodeCinta([{ g: actual.der, nombre: base + ' derecho' }, { g: actual.izq, nombre: base + ' izquierdo' }], perfil);
    if (r.avisos.length) { mensaje('No se generó el G-code de la cinta: ' + r.avisos.join(' '), false); return; }
    await guardar(nombre, r.texto);
    if (destino) await escribirEnCarpeta(destino, nombre, r.texto);
    const h = Math.floor(r.segundos / 3600), min = Math.round((r.segundos % 3600) / 60);
    mensaje(`BETA — guardado "${nombre}" en ${destino ? `la carpeta "${destino.name}" (y copia en ${dondeSeGuarda()})` : dondeSeGuarda()}: ${r.numCapas} capas, ≈ ${h} h ${min} min, ${(r.filamento / 1000).toFixed(1).replace('.', ',')} m de filamento (≈ ${Math.round(r.gramos)} g) con "${cintaElegida().nombre}". Antes de imprimir: revíselo (vista previa de la impresora o de ideaMaker) y la primera vez imprima una pieza chica, mirando la máquina.`);
  } catch (e) { mensaje('No se generó el G-code de la cinta: ' + e.message, false); }
}
// 2026-12-29 (Ernesto): los ajustes de la cinta ya no están en 4. Exportar; se cambian en la cola (Inicio → Impresión).
$('exportarCinta').addEventListener('click', () => exportarCinta(false));
$('exportarCintaPrueba').addEventListener('click', () => exportarCinta(true));

// ---- Enviar a la cola de fresado (módulo Fresado, beta; Ernesto 2026-11-23) ----
// Se guarda la forma de las dos plantillas tal como están (la misma que usaría el G-code del par), el paciente, la talla
// y el material EVA elegido. En Inicio → Fresado se juntan varias en un taco.
const aB64 = a => { const b = new Uint8Array(new Float32Array(a).buffer); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const formaCola = g => ({ ns: g.ns, nr: g.nr, x: aB64(g.x), y: aB64(g.y), z: aB64(g.z), zb: aB64(g.zb), svg: svgACola(g), huecos: huecosACola(g) });
$('enviarCola').addEventListener('click', async () => {
  if (!actual || hayFueraDeRango() || !(await indicacionCumplida())) return;
  try {
    const d = actual.d, mat = materialElegido();
    const r = await inicio.enviarACola({ paciente: d.paciente || 'sin nombre', talla: tallaCorta(d), largo: actual.m.largo,
      material: { id: mat.id, nombre: mat.nombre }, izq: formaCola(actual.izq), der: formaCola(actual.der) });
    mensaje(`${r.reemplazo ? 'Actualizado en' : 'Enviado a'} la cola de fresado (${mat.nombre}): ${r.total} ${r.total === 1 ? 'diseño espera' : 'diseños esperan'}. Se arma el taco en Inicio → Fresado.`);
  } catch (e) { mensaje('No se envió a la cola: ' + e.message, false); }
});
// ---- Enviar a la cola de impresión (módulo Impresión, beta; Ernesto 2026-11-24) ----
// Igual que la de fresado, con el material de resina elegido en 3. Imprimir. En Inicio → Impresión se juntan varias
// en la impresora de cinta.
$('enviarColaImpresion').addEventListener('click', async () => {
  if (!actual || hayFueraDeRango() || !(await indicacionCumplida())) return;
  try {
    // 3/4 de Motion (2026-12-28): va con su material, no con la resina de la lista; así la Fuse la acomoda en horizontal
    const d = actual.d, mat = selectorDelMetodo().value === 'motion' ? MATERIALES_34.find(m => m.id === 'motion') : maquinas.resinas.find(m => m.id === $('materialResina').value) ?? maquinas.resinas[0];
    // calzado (2026-12-16): va en el nombre del G-code junto al paciente y el material
    const r = await inicio.enviarAColaImpresion({ paciente: d.paciente || 'sin nombre', talla: tallaCorta(d), largo: actual.m.largo,
      calzado: inicio?.proyecto?.()?.datos?.tipoCalzado ?? '', material: { id: mat.id, nombre: mat.nombre }, izq: formaCola(actual.izq), der: formaCola(actual.der) });
    mensaje(`${r.reemplazo ? 'Actualizado en' : 'Enviado a'} la cola de impresión (${mat.nombre}): ${r.total} ${r.total === 1 ? 'diseño espera' : 'diseños esperan'}. Se imprime en Inicio → Impresión.`);
  } catch (e) { mensaje('No se envió a la cola de impresión: ' + e.message, false); }
});

// ---- Ficha para el paciente y su médico (Ernesto, 28/12/2026; antes "Hoja del diseño") ----
// La arma app/ficha.js con el diseño abierto. Aquí se juntan los datos: cada elemento o descarga con un color y un número,
// los mm que de verdad tiene en cada pie, y las vistas en 3D. Se guarda con los archivos del diseño y se abre en otra pestaña.
const claseZona = z => (z.apofisis ? 'apofisis' : z.fascitis ? 'fascitis' : null);   // de estas ya se sabe qué son
// filas de la ficha: { nombre, para, izq, der (mm, true = lleva sin medida, null = no lleva), color, n, el: [ref], zona: [i] }
function filasFicha(d, r) {
  // mm reales de cada zona: la misma plantilla con las zonas en 0 (misma malla, se compara punto a punto). Una descarga no
  // llega a lo pedido si la plantilla es fina (queda 1 mm de espesor como mínimo)
  const sin = d.zonas.length ? generarPies({ ...d, zonas: d.zonas.map(z => ({ ...z, altura: 0 })) }) : r, filas = [], visto = v => (v < 0.05 ? null : v);
  const real = (pedido, medido) => visto(medido >= pedido - 0.3 ? pedido : medido);
  // descargas de la biblioteca: contra la misma plantilla sin ellas (una cuña encima no las tapa)
  const llena = d.elementos.some(e => esDescargaId(e.id)) ? generarPies({ ...d, elementos: d.elementos.map(e => (esDescargaId(e.id) ? { ...e, izq: 0, der: 0 } : e)), zonas: d.zonas.map(z => ({ ...z, altura: 0 })) }) : null;
  const corta = (f, pie, pedido, mm) => { if (mm != null && mm !== true && mm < pedido - 0.05) (f.cortas ??= []).push(`${f.nombre} (${pie === 'izq' ? 'izq.' : 'der.'}): ${f1(mm)} mm en vez de ${f1(pedido)}`); };
  d.elementos.forEach((e, ref) => {
    const alto = pie => {
      const g = sin[pie], k = g.p.elementos.findIndex(x => x.ref === ref); if (k < 0) return null;
      const el = g.p.elementos[k], ap = g.aportes[k]; let max = 0, hondo = 0;
      for (let q = 0; q < ap.length; q++) if (ap[q] > max) max = ap[q];
      if (max < ELEM_BORDE) return null;   // quedó fuera de la plantilla (por ejemplo, adelante del corte de la 3/4)
      if (!el.forma?.descarga) return real(el.altura, max);
      for (let q = 0; q < ap.length; q++) if (ap[q] > 0.5 * max) hondo = Math.max(hondo, llena[pie].z[q] - g.z[q]);
      return real(el.altura, hondo);
    };
    const izq = alto('izq'), der = alto('der'); if (izq == null && der == null) return;
    filas.push({ ...textoFicha(e.id, nombreElemento(e.id)), izq, der, propio: /^#[0-9a-f]{6}$/i.test(e.color ?? '') ? e.color : null, el: [ref], zona: [] });
    if (esDescargaId(e.id)) for (const p of ['izq', 'der']) corta(filas.at(-1), p, e[p], filas.at(-1)[p]);
  });
  const grupos = new Map();
  d.zonas.forEach((z, i) => {
    const g = r[z.pie], k = g.p.zonas.findIndex(x => x.i === i), dz = g.distZonas[k], g0 = sin[z.pie]; if (!dz) return;
    let medido = 0; for (let q = 0; q < dz.length; q++) if (dz[q] > 0) medido = Math.max(medido, z.tipo === 'relleno' ? g.z[q] - g0.z[q] : g0.z[q] - g.z[q]);
    const mm = claseZona(z) === 'apofisis' ? (medido > 0.05 ? true : null) : real(z.altura, medido); if (mm == null) return;
    const clave = claseZona(z) ?? (z.sitio ? z.tipo + z.sitio.toLowerCase() : 'sin' + i);
    let f = grupos.get(clave); if (!f) { f = { ...textoZona(z), izq: null, der: null, propio: null, el: [], zona: [] }; grupos.set(clave, f); filas.push(f); }
    f[z.pie] = mm === true ? true : Math.max(f[z.pie] ?? 0, mm); f.zona.push(i); if (z.tipo !== 'relleno') corta(f, z.pie, z.altura, mm);
  });
  const libres = COLORES.filter(c => !filas.some(f => f.propio?.toLowerCase() === c));
  let n = 0; filas.forEach((f, i) => { f.n = i + 1; f.color = f.propio ?? libres[n++ % libres.length]; });
  return filas;
}
// las dos plantillas desde arriba, con cada fila en su color y dónde va su número
function vistaFicha(d, r, filas) {
  const deEl = new Map(filas.flatMap(f => f.el.map(k => [k, f]))), deZona = new Map(filas.flatMap(f => f.zona.map(k => [k, f]))), gris = COLOR_PLANTILLA;
  const color = { el: ref => (deEl.has(ref) ? aRGB(deEl.get(ref).color) : gris), zona: i => (deZona.has(i) ? aRGB(deZona.get(i).color) : gris) };
  const lista = [], puntos = [], sep = Math.max(medidas(r.izq).anchoAntepie, medidas(r.der).anchoAntepie) / 2 + 14, caja = [Infinity, Infinity, 0, -Infinity, -Infinity, 0];
  for (const [pie, ox] of [['izq', -sep], ['der', sep]]) {
    const g = r[pie], n = g.x.length, celdas = new Map();
    lista.push(malla(g, ox, null, color), contornoPlantilla(g, ox));
    for (let q = 0; q < n; q++) {
      caja[0] = Math.min(caja[0], g.x[q] + ox); caja[3] = Math.max(caja[3], g.x[q] + ox); caja[1] = Math.min(caja[1], g.y[q]); caja[4] = Math.max(caja[4], g.y[q]); caja[5] = Math.max(caja[5], g.z[q]);
      // de qué fila es este punto (como se pinta: la descarga dibujada encima; si no, el elemento que más sube)
      let f = null, mejor = ELEM_BORDE;
      g.p.elementos.forEach((e, k) => { const a = (g.dibujos?.[k] ?? g.aportes[k])[q]; if (a <= ELEM_BORDE || !deEl.has(e.ref)) return; const v = a + (e.forma?.descarga ? 100 : 0); if (v > mejor) { mejor = v; f = deEl.get(e.ref); } });
      g.distZonas?.forEach((dz, k) => { if (dz[q] > 0 && deZona.has(g.p.zonas[k].i)) f = deZona.get(g.p.zonas[k].i); });
      if (!f) continue;
      // en cuadros de 3 mm, para que no pesen más los lugares donde la malla está más junta
      if (!celdas.has(f)) celdas.set(f, new Map()); celdas.get(f).set(Math.round(g.x[q] / 3) + ',' + Math.round(g.y[q] / 3), [g.x[q], g.y[q], g.z[q]]);
    }
    for (const [f, m] of celdas) {
      const P = [...m.values()], cx = P.reduce((s, p) => s + p[0], 0) / P.length, cy = P.reduce((s, p) => s + p[1], 0) / P.length;
      const p = P.reduce((a, b) => (Math.hypot(b[0] - cx, b[1] - cy) < Math.hypot(a[0] - cx, a[1] - cy) ? b : a));   // el punto de la pieza más cerca de su centro
      puntos.push({ n: f.n, color: f.color, p: [p[0] + ox, p[1], p[2]] });
    }
  }
  const im = visor.imagen(lista, { giro: 0, elev: 90, caja, lado: 1900 });
  return { vista: { src: im.src, prop: im.prop, marcas: puntos.map(({ p, ...m }) => ({ ...m, ...im.donde(p) })) }, color };
}
function perfilFicha(g, pie, color, copa, alza) {
  const caja = [Infinity, Infinity, 0, -Infinity, -Infinity, 0]; for (let q = 0; q < g.x.length; q++) { caja[0] = Math.min(caja[0], g.x[q]); caja[3] = Math.max(caja[3], g.x[q]); caja[1] = Math.min(caja[1], g.y[q]); caja[4] = Math.max(caja[4], g.y[q]); caja[5] = Math.max(caja[5], g.z[q]); }
  // visto por el lado del arco: el izquierdo desde +X, el derecho desde -X
  const im = visor.imagen([malla(g, 0, null, color)], { giro: pie === 'izq' ? 90 : -90, elev: 0, caja, lado: 1900 }), m = medidas(g), y0 = caja[1], L = m.largo, tl = g.p.tresCuartos ? g.p.largo : L;
  const top = (t, z) => { const s = im.donde([0, y0 + t * tl, z]); return { x: s.x, y: Math.min(Math.max(s.y, 0), 0.95) }; };
  // el arco medido en la plantilla; si es el pedido (con su corrección) se escribe el pedido y no 20,1 por la malla
  const pedido = (g.p.arco ?? 0) + (g.p.arcoMedial ?? 0), arco = m.arco - alza;
  return { src: im.src, enArco: top(m.arcoDesdeTalon, m.arco), enCopa: top(0.08, copa + alza), arco: Math.abs(arco - pedido) <= 0.3 ? pedido : arco, copa };
}
let fuenteFicha = null;   // la letra va dentro del archivo: la ficha se puede mandar suelta
async function leerFuenteFicha() {
  try { fuenteFicha ??= await fetch('fuentes/archivo-latin.woff2').then(r => { if (!r.ok) throw 0; return r.blob(); }).then(b => new Promise((ok, mal) => { const l = new FileReader(); l.onload = () => ok(l.result.replace(/^data:[^;]*/, 'data:font/woff2')); l.onerror = mal; l.readAsDataURL(b); })); } catch { /* sale con la letra de Windows */ }
  return fuenteFicha;
}
function datosFicha() {
  const { d, izq, der } = actual, r = { izq, der }, dd = { ...d, ...d.der }, alza = d.correcciones?.alza ?? [0, 0], filas = filasFicha(d, r), { vista, color } = vistaFicha(d, r, filas);
  const perfiles = { izq: perfilFicha(izq, 'izq', color, d.copa, alza[0]), der: perfilFicha(der, 'der', color, dd.copa, alza[1]) }, mI = medidas(izq), mD = medidas(der), tc = d.tresCuartos;
  const largoDer = der.p.largo ?? d.largo, eva = maquinas.materiales.some(m => m.id === d.material), cuna = d.elementos.some(e => /^cuna_.*(retropie|antisup)/.test(e.id));
  return { paciente: d.paciente, fecha: new Date().toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }), doctor: indicadaPor || ordenActual?.doctor || '',
    plantilla: `${[eva && 'EVA', d.material && nombreMaterial(d.material)].filter(Boolean).join(' ') || 'A medida'}, ${tc ? '3/4' : 'largo completo'}`, calzado: inicio?.proyecto?.()?.datos?.tipoCalzado ?? '',
    filas, vista, perfiles, fuente: fuenteFicha,
    medidas: [['Altura del arco interno', alza.some(v => v > 0) ? 'sin el alza' : '', perfiles.izq.arco, perfiles.der.arco], ['Copa del talón', cuna ? 'altura del borde, sin la cuña' : 'altura del borde', d.copa, dd.copa],
      ['Alza', 'compensación de altura', alza[0] > 0 ? alza[0] : null, alza[1] > 0 ? alza[1] : null], ['Espesor en el antepié', '', d.antepie, dd.antepie], ['Largo', tc ? 'plantilla 3/4' : '', tc ? mI.largo : d.largo, tc ? mD.largo : largoDer]] };
}
// Antes de abrirla se pregunta lo que el programa no sabe: quién la indicó y de qué es cada zona dibujada a mano. Lo
// elegido queda en el diseño (z.sitio, indicadaPor).
function preguntarFicha() {
  const { d, izq, der } = actual, mias = d.zonas.map((z, i) => i).filter(i => !claseZona(d.zonas[i]));
  let dlg = $('ventanaFicha'); if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'ventanaFicha'; dlg.className = 'ventana-par ventana-ficha'; document.body.append(dlg); }
  const filas = mias.map((i, k) => ({ n: k + 1, color: COLORES[k % COLORES.length], el: [], zona: [i] })), dibujo = filas.length ? vistaArriba(vistaFicha(d, { izq, der }, filas).vista, 62) + '</div>' : '';
  const opciones = z => { const l = SITIOS[z.tipo] ?? SITIOS.descarga, s = z.sitio ?? '', otra = s && !l.some(([k]) => k === s); return `<option value="">Elija…</option>${l.map(([k, t]) => `<option value="${k}"${k === s ? ' selected' : ''}>${esc(t)}</option>`).join('')}<option value="otra"${otra ? ' selected' : ''}>Otra (escribirla)</option>`; };
  const propio = z => (z.sitio && !(SITIOS[z.tipo] ?? SITIOS.descarga).some(([k]) => k === z.sitio) ? z.sitio : '');
  dlg.innerHTML = `<form method="dialog"><h3>Ficha para el paciente y su médico</h3>
    <label class="vf-doctor">Indicada por <input id="vfDoctor" maxlength="60" autocomplete="off" placeholder="Nombre del doctor (si lo deja vacío, no sale)" value="${esc(indicadaPor || ordenActual?.doctor || '')}"></label>
    ${filas.length ? `<p>¿De qué es cada zona que dibujó? El médico lo va a leer con ese nombre.</p><div class="vf-zonas">${dibujo}<div>${filas.map(f => { const i = f.zona[0], z = d.zonas[i]; return `<div class="vf-fila"><label for="vfz${i}"><b>${f.n}</b> ${z.tipo === 'relleno' ? 'Prótesis' : 'Descarga'}, pie ${z.pie === 'izq' ? 'izquierdo' : 'derecho'}</label><select id="vfz${i}" data-vfz="${i}" required>${opciones(z)}</select><input data-vfo="${i}" aria-label="Nombre de la zona ${f.n}" maxlength="40" placeholder="Escriba de qué zona es" value="${esc(propio(z))}"${propio(z) ? '' : ' hidden'}></div>`; }).join('')}</div></div>` : ''}
    <div class="vf-pie"><button type="button" data-cancelar>Cancelar</button><button class="primario" value="ok">Ver la ficha</button></div></form>`;
  const otra = s => { const o = dlg.querySelector(`[data-vfo="${s.dataset.vfz}"]`); o.hidden = s.value !== 'otra'; o.required = !o.hidden; }; dlg.querySelectorAll('[data-vfz]').forEach(otra);
  return new Promise(ok => {
    dlg.onchange = ev => {
      const s = ev.target.closest('[data-vfz]'); if (!s) return; otra(s);
      // la misma zona copiada en espejo al otro pie toma el mismo nombre, si todavía no tiene
      const a = d.zonas[+s.dataset.vfz], [ax, ay] = centroZona(a);
      if (s.value && s.value !== 'otra') for (const t of dlg.querySelectorAll('[data-vfz]')) { const b = d.zonas[+t.dataset.vfz]; if (t.value || b.pie === a.pie || b.tipo !== a.tipo) continue; const [bx, by] = centroZona(b); if (Math.hypot(ax + bx, ay - by) < 6) { t.value = s.value; otra(t); } }
    };
    dlg.querySelector('[data-cancelar]').onclick = () => { dlg.close(); ok(null); }; dlg.oncancel = () => ok(null);
    // la pestaña se abre dentro del clic: si no, el navegador la bloquea
    dlg.querySelector('form').onsubmit = ev => { ev.preventDefault(); const ventana = window.open('', '_blank');
      const sitios = new Map([...dlg.querySelectorAll('[data-vfz]')].map(s => [+s.dataset.vfz, s.value === 'otra' ? dlg.querySelector(`[data-vfo="${s.dataset.vfz}"]`).value.trim() : s.value]));
      const doctor = $('vfDoctor').value.trim(); dlg.close(); ok({ ventana, sitios, doctor }); };
    dlg.showModal();
  });
}
$('hojaDiseno').addEventListener('click', async () => {
  if (!actual || hayFueraDeRango()) return;
  let ventana = null;
  try {
    if (!visor) throw new Error('este navegador no muestra el 3D');
    leerFuenteFicha(); const q = await preguntarFicha(); if (!q) return; ventana = q.ventana;
    for (const [i, s] of q.sitios) if (zonas[i]) { if (s) zonas[i].sitio = s; else delete zonas[i].sitio; }
    indicadaPor = q.doctor; actualizar(); await leerFuenteFicha();
    const datos = datosFicha(), html = fichaHTML(datos), cortas = datos.filas.flatMap(f => f.cortas ?? []), ojo = cortas.length ? ` Ojo, la plantilla es fina ahí y no deja hundir más: ${cortas.join('; ')}. La ficha dice lo real.` : '';
    if (ventana) { ventana.document.open(); ventana.document.write(html); ventana.document.close(); }
    let nombre; try { nombre = await guardar(`${nombreBase(actual.d)} ficha.html`, html); }
    catch (e) { mensaje(`${ventana ? 'La ficha se abrió en otra pestaña, pero no' : 'La ficha no'} quedó guardada: ${e.message}.${ojo}`, false); return; }
    mensaje(`Ficha guardada en ${dondeSeGuarda()}: "${nombre}". ${ventana ? 'En la pestaña nueva se imprime o se guarda en PDF.' : 'El navegador no dejó abrir la pestaña: ábrala desde esa carpeta.'}${ojo}`, !ojo);
  } catch (e) { ventana?.close(); mensaje('No se hizo la ficha: ' + e.message, false); }
});

$('guardarReceta').addEventListener('click', async () => {
  if (!actual || hayFueraDeRango()) return;
  try {
    const nombre = await guardar(`${nombreBase(actual.d)} receta.json`, JSON.stringify({ ...actual.d, fecha: new Date().toISOString() }, null, 2));
    mensaje(`Diseño guardado en ${dondeSeGuarda()}: "${nombre}".`);
  } catch (e) { mensaje('No se guardó: ' + e.message, false); }
});

$('abrirReceta').addEventListener('click', () => $('archivoReceta').click());
$('archivoReceta').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  // la indicación del doctor en PDF también se abre desde aquí (2026-11-24)
  if (/\.pdf$/i.test(f.name)) { e.target.value = ''; if (!(await probarIndicacion(f))) mensaje(`${f.name}: no es una indicación del programa (para una muestra escaneada use "Abrir muestra").`, false); return; }
  try {
    const r = JSON.parse(await f.text());
    // auditoría 2026-11-24: con un paciente abierto, la receta de otro paciente se usa como base pero el diseño sigue
    // siendo de este paciente (antes tomaba el nombre de la receta y los STL y G-code salían con el nombre del otro,
    // guardados en la carpeta de este)
    const proy = inicio?.proyecto?.(), delPaciente = proy ? String($('paciente').value.trim() || proy.datos?.paciente || '').trim() : '';
    const otro = delPaciente && typeof r?.paciente === 'string' && r.paciente.trim() && r.paciente.trim() !== delPaciente ? r.paciente.trim() : null;
    const desconocidos = aplicarReceta(delPaciente && r && typeof r === 'object' && !Array.isArray(r) ? { ...r, paciente: delPaciente } : r);
    mensaje(`Diseño abierto: ${f.name}` + (otro ? ` (era de ${otro}; el diseño sigue siendo de ${delPaciente})` : '') + (desconocidos.length ? `. Elementos que no existen y se omitieron: ${desconocidos.join(', ')}` : '') +
      (r.escaneo ? `. Escaneo usado: ${[r.escaneo.izq, r.escaneo.der].filter(Boolean).join(' y ')} (ábralo de la carpeta del paciente).` : ''), !desconocidos.length);
  } catch (err) { mensaje('No se pudo abrir el diseño: ' + err.message, false); }
  e.target.value = '';
});

// ---- Indicación del doctor en PDF (BETA, Ernesto 2026-11-24) ----
// La genera app/orden.html (motor/indicacion.js) con los datos adentro. Al abrirla (botón "Abrir receta…", soltarla
// sobre el 3D o en la carpeta del paciente) se elige el par si hay varios y sus elementos se agregan con la altura y el
// lado indicados, en su lugar de la biblioteca y marcados "por revisar": no se exporta hasta que el diseñador revisa
// la ubicación de cada uno (arrastrándolo o con "Ubicación revisada"). También se pone el material del par.
// Devuelve true si el archivo era una indicación (aplicada o no), false si no lo era.
// al abrir la página de la indicación desde el diseño, llega con el nombre del paciente ya escrito (por el
// almacenamiento del navegador, no por la dirección)
$('irIndicacion')?.addEventListener('click', () => {
  try { localStorage.setItem('plantillas.indicacionPaciente', JSON.stringify({ paciente: $('paciente').value.trim(), cuando: Date.now() })); } catch { /* sin almacenamiento */ }
});
async function probarIndicacion(f) {
  let ind;
  try { ind = leerIndicacion(await f.arrayBuffer()); }
  catch (e) { mensaje(`${f.name}: ${e.message}.`, false); return true; }
  if (!ind) return false;
  const par = await elegirParIndicacion(ind, f.name);
  if (par) aplicarIndicacion(ind, par, f.name);
  return true;
}
function elegirParIndicacion(ind, nombre) {
  if (!ind.pares.length) { mensaje(`${nombre}: la indicación no trae pares.`, false); return Promise.resolve(null); }
  // Class y Glam los hace taller a mano (28/12): no se diseñan
  if (ind.pares.every(esDeTaller)) { mensaje(`${nombre}: ${ind.pares.length === 1 ? `el par ${ind.pares[0].calzado} es de ${ind.pares[0].material}` : 'todos los pares son de Class o Glam'} y lo hace taller a mano; no hay nada que diseñar.`, false); return Promise.resolve(null); }
  if (ind.pares.length === 1) return Promise.resolve(ind.pares[0]);
  // varios pares: se elige cuál es este diseño (el que tenga el material del diseño va primero)
  let dlg = $('ventanaPar');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'ventanaPar'; dlg.className = 'ventana-par'; document.body.append(dlg); }
  const actualMat = materialDiseno || '';
  const orden = [...ind.pares.keys()].sort((a, b) => esDeTaller(ind.pares[a]) - esDeTaller(ind.pares[b]) || (ind.pares[b].materialId === actualMat) - (ind.pares[a].materialId === actualMat));
  dlg.innerHTML = `<h3>¿Qué par es este diseño?</h3><p>La indicación de ${esc(ind.paciente || 'este paciente')} trae ${ind.pares.length} pares. Cada par es un diseño; elija el que está armando ahora.</p>
    ${orden.map(i => { const p = ind.pares[i]; return `<button data-par="${i}"${esDeTaller(p) ? ' disabled style="opacity:.65;cursor:default"' : ''}><b>Par ${i + 1} · ${esc(p.calzado || 'sin calzado')}${esDeTaller(p) ? ' · lo hace taller a mano' : ''}</b><span>${esc(p.material || 'sin material')} · ${[...textoPlantilla(p.plantilla).map(([k, v]) => `${k.toLowerCase()} ${v}`), ...(p.elementos.length ? p.elementos.map(e => `${esc(e.nombre)} ${textoElemento(e)} (${esc(LADOS_IND[e.lado].toLowerCase())})`) : ['sin elementos'])].join(', ')}</span></button>`; }).join('')}
    <div class="ventana-par-pie"><button data-par="-1">Cancelar</button></div>`;
  return new Promise(ok => {
    dlg.onclick = ev => { const b = ev.target.closest('[data-par]'); if (!b) { if (ev.target === dlg) { dlg.close(); ok(null); } return; } dlg.close(); ok(+b.dataset.par < 0 ? null : ind.pares[+b.dataset.par]); };
    dlg.oncancel = () => ok(null);
    dlg.showModal();
  });
}
// Lo que el doctor pidió de la plantilla (28/12): alto de arco, copa y alza. Va después del material, que pone los
// valores del tipo de diseño. Lo que no indicó queda como está.
// Tipo de pie: pone el arco Neutro, Plano o Cavo del programa (el grado no tiene altura propia, solo se muestra); si es
// distinto por pie, el alto de cada uno a mano. Si el doctor pidió un alto de arco en mm, ese manda sobre el tipo.
const familiaPie = t => t.split('_')[0];
function ponerPedido(q) {
  if (!q) return;
  if (q.tipoPie && !q.arco) {
    const [i, d] = q.tipoPie.map(familiaPie);
    if (TIPOS_ARCO[i] && TIPOS_ARCO[d]) {
      $('tipoArco').value = i === d ? i : 'mano'; pintarTipoArco();
      if (i !== d) { ponerSeparado('arco', true); $('arco').value = TIPOS_ARCO[i].altura; $('arcoDer').value = TIPOS_ARCO[d].altura; }
    }
  }
  for (const k of ['arco', 'copa']) if (q[k]) {
    if (k === 'arco') { $('tipoArco').value = 'mano'; pintarTipoArco(); }
    ponerSeparado(k, q[k][0] !== q[k][1]); $(k).value = q[k][0]; $(k + 'Der').value = q[k][1];
  }
  if (q.alza) { $('alzaIzq').value = q.alza[0]; $('alzaDer').value = q.alza[1]; $('alzaTipo').value = 'talon'; }
}
// lo pedido que en el diseño ya no es así → avisos (el diseñador puede tener su motivo: no bloquea la exportación)
function distintoDeLoPedido(d) {
  const q = limpiarPlantilla(ordenActual?.pedido); if (!q) return [];
  const de = { arco: [d.arco, d.der?.arco ?? d.arco], copa: [d.copa, d.der?.copa ?? d.copa], alza: d.correcciones.alza }, r = [], m = v => (v == null ? '–' : String(v).replace('.', ','));
  for (const [k, t] of [['arco', 'alto de arco'], ['copa', 'copa'], ['alza', 'alza']])
    if (q[k] && q[k].some((v, i) => v !== de[k][i])) r.push(`El doctor pidió ${t} izq. ${m(q[k][0])} · der. ${m(q[k][1])} mm y el diseño tiene ${m(de[k][0])} · ${m(de[k][1])}.`);
  if (q.tipoPie && !q.arco && TIPOS_ARCO[d.tipoArco] && q.tipoPie.some(t => familiaPie(t) !== d.tipoArco)) r.push(`El doctor indicó ${textoPlantilla({ tipoPie: q.tipoPie }).map(([k, v]) => `${k.toLowerCase()} ${v}`).join(' · ')} y el diseño tiene el arco ${TIPOS_ARCO[d.tipoArco].nombre}.`);
  { const t = q.talla && d.medidaDesde !== 'muestra' && todasTallas.find(x => String(x.eu) === q.talla);
    if (t && Math.abs(t.largo - d.largo) > 0.3) r.push(`El doctor pidió talla EU ${m(q.talla)} (${t.largo} mm) y el diseño tiene ${m(d.largo)} mm de largo.`); }
  if (q.copaNivel) r.push(`El doctor pidió copa ${q.copaNivel}, sin medida: el diseño tiene izq. ${m(de.copa[0])} · der. ${m(de.copa[1])} mm; compruebe que corresponda.`);
  if (q.largo && (q.largo === 'tres_cuartos') !== !!d.tresCuartos) r.push(`El doctor pidió la plantilla ${q.largo === 'tres_cuartos' ? '3/4' : 'completa'} y el diseño es ${d.tresCuartos ? '3/4' : 'completo'}.`);
  return r;
}
// Descarga de apófisis de la indicación: se pone en el borde de afuera, cerca de la mitad del pie, y queda por revisar.
// Se mide sobre la plantilla ya generada con la copa pedida. Devuelve si se pudo poner.
function ponerApofisisIndicada(it) {
  for (const pie of ['izq', 'der']) {
    const hueco = Math.min(it[pie], 10); if (!(hueco > 0)) continue;
    const ya = zonas.find(z => z.apofisis && z.pie === pie); if (ya) { if (!it.sinMedida) ya.hueco = hueco; ya.revisar = true; continue; }
    const g = actual?.[pie]; if (!g) return false;
    const y = Math.round(0.36 * num('largo')), f = filaExterna(g, pie, y), o = { ...APOFISIS_NUEVA }; if (![f.x, f.alto, f.adentro].every(Number.isFinite)) return false;
    zonas.push({ pie, tipo: 'descarga', apofisis: true, altura: Math.max(1, Math.round((f.alto - f.adentro - 1) * 2) / 2), borde: SUBIDA_APOFISIS, hueco, ovalo: o, puntos: puntosOvalo(f.x, y, o, pie), revisar: true });
  }
  return true;
}
// Descarga de fascitis plantar (Ernesto, 28/12): se pone la combinación "Fascitis" de la biblioteca en el pie indicado (en
// espejo si la combinación es del otro pie), a la medida del largo de la plantilla, y queda por revisar. Si ese pie ya la
// tiene, no se repite. Devuelve 'puesta', 'ya' o null (no hay combinación con ese nombre o no trae descargas).
// Largo de la plantilla con que se dibujó: el de la combinación (se guarda desde el 28/12). La de Ernesto es del 16/12 y no lo
// trae: se toma el largo con que abre el programa. Al volver a guardarla con el mismo nombre queda el verdadero.
const LARGO_FASCITIS = 286;
// z.largoDe: largo para el que está hecha la pieza. Mientras no se revise, sigue a la plantilla si cambia la talla; ya
// revisada (o movida a mano) no se toca. La profundidad y el borde suave no cambian.
function adaptarFascitis() {
  const L = num('largo'); if (!(L >= 150 && L <= 360)) return;
  for (const z of zonas) {
    if (!z.fascitis || !z.revisar || !(z.largoDe > 0) || Math.abs(z.largoDe - L) < 0.05) continue;
    const k = L / z.largoDe; z.puntos = z.puntos.map(([x, y]) => [x * k, y * k]); if (z.ovalo) z.ovalo = { ...z.ovalo, largo: z.ovalo.largo * k, ancho: z.ovalo.ancho * k }; z.largoDe = L;
  }
}
function ponerFascitisIndicada(it) {
  const c = combinaciones.find(x => x.nombre.trim().toLowerCase() === 'fascitis'); let base = [], nuevas = 0;
  try { base = limpiarReceta({ elementos: [], zonas: JSON.parse(JSON.stringify(c?.zonas ?? [])) }).zonas.filter(z => z.tipo === 'descarga'); } catch { /* zonas rotas: como si no hubiera */ }
  for (const pie of ['izq', 'der']) {
    if (!(it[pie] > 0)) continue;
    const ya = zonas.filter(z => z.fascitis && z.pie === pie); if (ya.length) { for (const z of ya) { if (!z.revisar) z.largoDe = num('largo'); z.revisar = true; } continue; }
    if (!base.length) return null;
    const mias = base.filter(z => z.pie === pie), otras = mias.length ? mias : base.map(z => ({ ...z, pie, puntos: z.puntos.map(([x, y]) => [-x, y]) }));
    for (const z of otras) { zonas.push({ ...JSON.parse(JSON.stringify(z)), fascitis: true, revisar: true, largoDe: c.largo > 0 ? +c.largo : LARGO_FASCITIS }); nuevas++; }
  }
  adaptarFascitis();
  return nuevas ? 'puesta' : 'ya';
}
// Talla de la indicación (Ernesto, 29/12): la que puso el doctor es la del diseño. El cuadro sale del sexo; si no está o no
// tiene esa talla, el que esté abierto o el que la tenga. Un diseño con la muestra o el escaneo como medida no se toca.
function ponerTallaIndicada(eu, sexo) {
  const tiene = id => CUADROS[id]?.tallas.find(t => String(t.eu) === eu);
  const id = [{ Masculino: 'hombre', Femenino: 'dama' }[sexo], $('cuadro').value, 'eu', 'hombre', 'dama'].find(tiene);
  if (!id) return 'no está';
  if (!conGuia() && (contornoActual || escaneos.izq || escaneos.der)) return 'muestra';
  if ($('cuadro').value !== id) ponerCuadro(id);
  $('talla').value = tiene(id).talla; $('talla').dispatchEvent(new Event('change'));
  return 'puesta';
}
function aplicarIndicacion(ind, par, nombre) {
  const dato = k => ind.generales.find(([g]) => g === k)?.[1] ?? '', tallaDoc = dato('Calzado n.º'), eu = tallaEU(tallaDoc), talla = eu ? ponerTallaIndicada(eu, dato('Sexo')) : tallaDoc ? 'no está' : null;
  const agregados = [], actualizados = [], faltan = [];
  // la de fascitis se pone con la combinación de la biblioteca, solo en Relax
  const pideFascitis = par.elementos.find(e => e.id === FASCITIS.id && par.materialId === FASCITIS.soloMaterial), fascitis = pideFascitis && ponerFascitisIndicada(pideFascitis);
  if (fascitis) (fascitis === 'ya' ? actualizados : agregados).push(FASCITIS.nombre);
  // descargas de talón y de metatarso: solo se avisa lo que pidió el doctor (en el mensaje y en la orden)
  const detalles = par.elementos.filter(e => SOLO_AVISO.includes(e.id)).map(e => `${e.nombre}: ${[LADOS_IND[e.lado].toLowerCase(), detalleElemento(e), e.hueca && 'póngala usted en el diseño', e.id === CUT_OUT.id && 'póngalo usted en el diseño', e.id === FASCITIS.id && !fascitis && (pideFascitis ? 'no se puso: falta el grupo de elementos "Fascitis" en la biblioteca' : 'no se puso: solo va con Relax')].filter(Boolean).join(', ')}`);
  const apofisis = par.elementos.find(it => it.id === 'descarga_apofisis');
  for (const it of par.elementos) {
    if (SOLO_AVISO.includes(it.id)) continue;   // talón y metatarso no se ponen solas (Ernesto, 28/12): si es hueca la pone el diseñador a mano; la de fascitis ya se puso
    if (it === apofisis) continue;   // es una zona: va al final, con la plantilla ya generada
    const def = catalogo.find(e => e.id === it.id);
    if (!def) { faltan.push(it.nombre || it.id); continue; }
    const { izq, der } = it;
    const ya = elegidos.find(e => e.id === it.id);
    if (ya) { ya.izq = izq; ya.der = der; ya.revisar = true; actualizados.push(def.nombre); continue; }
    const ini = def.inicial;
    elegidos.push(normalizarElemento(ini ? { id: it.id, izq, der, mov: { izq: ini.mov, der: ini.mov }, giro: { izq: ini.giro, der: ini.giro }, tam: { izq: ini.tam, der: ini.tam }, revisar: true }
                                         : { id: it.id, izq, der, revisar: true }));
    agregados.push(def.nombre);
  }
  // material del par: EVA → fresado; de impresión → resina (si el método de producción no coincide, se cambia)
  let cambioProducto = '';
  const largoPedido = par.plantilla?.largo, mat34 = esMaterial34(par.materialId) || esMaterialEVA(par.materialId);
  if (largoPedido === 'tres_cuartos') {
    if (!$('tresCuartosActivo').checked) cambioProducto = ' Se cambió el método de producción a 3/4, como pide la indicación.';
    if (mat34) $('material34').value = par.materialId; else if (par.material) faltan.push(`el material ${par.material} para 3/4`);
    ponerMetodo('tres_cuartos');
  } else if (largoPedido === 'completa' && $('tresCuartosActivo').checked) {
    ponerMetodo(bib.productos.find(p => !p.acabado === esMaterialEVA(par.materialId)).id); cambioProducto = ' El diseño pasó de 3/4 a completo, como pide la indicación.';
  }
  if (par.materialId && largoPedido !== 'tres_cuartos') {
    const eva = maquinas.materiales.some(m => m.id === par.materialId), res = maquinas.resinas.some(m => m.id === par.materialId);
    if (eva || res) {
      const prodOk = bib.productos.find(p => !p.acabado === eva);
      if (prodOk && esEVA() !== eva) { $('producto').value = prodOk.id; $('producto').dispatchEvent(new Event('change')); cambioProducto = ` Se cambió el método de producción a "${prodOk.nombre}" por el material.`; }
      const sel = $(eva ? 'materialEva' : 'materialResina'); delete sel.dataset.pedida; sel.value = par.materialId; materialDiseno = par.materialId; pintarMaquinasDiseno();
    } else if (par.material) cambioProducto += ` Ojo: pide el material ${par.material} y el programa no lo tiene para una plantilla completa; quedó el material que tenía el diseño, elíjalo usted.`;
  }
  ponerPedido(par.plantilla);
  // paciente: sin proyecto y sin nombre se toma el de la indicación; con paciente abierto queda el suyo
  if (!$('paciente').value.trim() && ind.paciente) $('paciente').value = ind.paciente;
  // la indicación queda como orden del doctor del diseño (se ve en Base y viaja en la receta)
  const med = ind.generales.find(([k]) => k === 'Médico')?.[1] ?? '';
  ordenActual = { doctor: med, fecha: ind.creado ? ind.creado.slice(0, 10) : '', indicacion: nombre, ...(par.plantilla || eu ? { pedido: { ...par.plantilla, ...(eu ? { talla: eu } : {}) } } : {}),
    // lo que pide el par (30/12): se compara con el diseño antes de exportar (motor/validarIndicacion.js)
    pide: pedidoDeIndicacion(par, { eu, soloAviso: SOLO_AVISO, fascitis: FASCITIS }),
    notas: [`Par: ${par.calzado || 'sin calzado'}${par.material ? ' · ' + par.material : ''}`, tallaDoc && 'Talla: ' + (eu ? 'EU ' + eu.replace('.', ',') : tallaDoc), ...textoPlantilla(par.plantilla).map(([k, v]) => `${k}: ${v}`), ...detalles, ind.patologia && 'Patología: ' + ind.patologia, ind.motivo && 'Motivo: ' + ind.motivo, ind.nota && 'Nota: ' + ind.nota].filter(Boolean).join(' · ') };
  pintarOrden();
  if (apofisis) { const habia = zonas.some(z => z.apofisis); actualizar(); (ponerApofisisIndicada(apofisis) ? (habia ? actualizados : agregados) : faltan).push('Descarga de apófisis'); }
  activo = -1; pintarElementos(); pintarPanelZona(); pedir();
  const puesto = textoPlantilla(par.plantilla).filter(([k]) => k !== 'Plantilla' && !(k === 'Copa' && par.plantilla.copaNivel)).map(([k, v]) => `${k.toLowerCase()} ${v}`);
  if (talla === 'puesta') puesto.unshift(`talla EU ${eu.replace('.', ',')} (${num('largo')} mm)`);
  const avisoTalla = talla === 'muestra' ? `Pide talla EU ${eu.replace('.', ',')}, pero este diseño usa la medida de la muestra o del escaneo: no se cambió. ` : talla === 'no está' ? `Pide talla "${tallaDoc}", que no está en los cuadros de tallas: elíjala usted. ` : '';
  const otro = inicio?.proyecto?.() && ind.paciente && $('paciente').value.trim() && ind.paciente.trim().toLowerCase() !== $('paciente').value.trim().toLowerCase() ? ` Ojo: la indicación es de ${ind.paciente}.` : '';
  mensaje(`Indicación ${nombre} (par ${par.calzado}): ${agregados.length ? 'se agregaron ' + agregados.join(', ') : 'sin elementos nuevos'}${actualizados.length ? '; se actualizó la altura de ' + actualizados.join(', ') : ''}. ` + (puesto.length ? `Se puso ${puesto.join(', ')}. ` : '') + avisoTalla + (par.plantilla?.tipoPie?.some(t => t !== 'neutro') && !par.plantilla.arco ? 'El arco quedó con el alto del programa para ese tipo de pie. ' : '') + detalles.map(t => t + '. ').join('') + (par.plantilla?.copaNivel ? `Pide copa ${par.plantilla.copaNivel}: ponga usted la medida. ` : '') +
    `${agregados.length || actualizados.length ? 'Revise la ubicación de cada uno (arrástrelo en el 3D o use "Ubicación revisada").' : ''}${faltan.length ? ' No se pudo poner: ' + faltan.join(', ') + '.' : ''}${cambioProducto}${otro}`, !faltan.length && !otro);
}

// Auditoría 2026-11-16: una receta dañada (a mano, de otra versión o cortada) dejaba la pantalla a medio cargar
// (largo y copa en blanco) o el programa trabado (línea de corte rota). Ahora se limpia antes de usarla: lo que no
// tiene el formato esperado se descarta, y si igual falla, la pantalla vuelve al diseño que estaba.
const esObj = v => v && typeof v === 'object' && !Array.isArray(v);
const numFin = v => typeof v === 'number' ? Number.isFinite(v) : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v);
function puntosValidos(P) {
  if (!Array.isArray(P) || P.length < 20 || !P.every(p => Array.isArray(p) && numFin(p[0]) && numFin(p[1]))) return false;
  const xs = P.map(p => +p[0]), ys = P.map(p => +p[1]);
  return Math.max(...xs) - Math.min(...xs) > 20 && Math.max(...ys) - Math.min(...ys) > 80;
}
function limpiarReceta(r) {
  if (!esObj(r)) throw new Error('el archivo no es un diseño del programa');
  const c = { ...r };
  for (const k of ['largo', 'ancho', 'copa', 'antepie', 'arco', 'arcoPos', 'largoArco', 'canto', 'escalaTalon', 'contacto'])
    if (c[k] != null && !numFin(c[k])) delete c[k]; else if (c[k] != null) c[k] = +c[k];
  if (c.largoArco != null) c.largoArco = Math.min(Math.max(c.largoArco, 0.6), 1.6);
  if (c.der != null) {
    if (!esObj(c.der)) delete c.der;
    else c.der = Object.fromEntries(Object.entries(c.der).filter(([k, v]) => POR_PIE.includes(k) && numFin(v)).map(([k, v]) => [k, +v]));
  }
  if (c.separados != null && !(Array.isArray(c.separados) && c.separados.every(s => typeof s === 'string'))) delete c.separados;
  c.elementos = Array.isArray(c.elementos) ? c.elementos.filter(e => esObj(e) && typeof e.id === 'string') : [];
  // zonas dibujadas (2026-11-22): lo que no tenga forma de zona se descarta; los valores quedan en sus límites
  c.zonas = (Array.isArray(c.zonas) ? c.zonas : []).filter(z => esObj(z) && (z.pie === 'izq' || z.pie === 'der') && Array.isArray(z.puntos)
      && z.puntos.length >= 3 && z.puntos.length <= 400 && z.puntos.every(q => Array.isArray(q) && q.length === 2 && q.every(numFin)))
    .map(z => ({ pie: z.pie, tipo: z.tipo === 'relleno' ? 'relleno' : 'descarga', puntos: z.puntos.map(([a, b]) => [+a, +b]),
                 altura: Math.min(Math.max(numFin(z.altura) ? +z.altura : 3, 0.5), 40), borde: Math.min(Math.max(numFin(z.borde) ? +z.borde : 4, 0.5), 30),
                 ...(z.fondo === 'plano' ? { fondo: 'plano' } : {}), ...(z.curva === true ? { curva: true } : {}), ...(z.apofisis === true && esObj(z.ovalo) ? { apofisis: true, hueco: numFin(z.hueco) ? Math.min(Math.max(+z.hueco, 0), 10) : 0 } : {}), ...(z.revisar === true ? { revisar: true } : {}), ...(typeof z.sitio === 'string' && z.sitio.trim() ? { sitio: z.sitio.trim().slice(0, 40) } : {}), ...(z.fascitis === true ? { fascitis: true, ...(numFin(z.largoDe) && z.largoDe > 0 ? { largoDe: +z.largoDe } : {}) } : {}),
                 ...(esObj(z.ovalo) && ['largo', 'ancho'].every(k => numFin(z.ovalo[k]) && z.ovalo[k] > 0) ? { ovalo: { largo: +z.ovalo.largo, ancho: +z.ovalo.ancho, giro: numFin(z.ovalo.giro) ? +z.ovalo.giro : 0 } } : {}) }));
  // dibujos en la base (2026-12-21): lo que no se pueda leer se descarta
  c.dibujosBase = (Array.isArray(c.dibujosBase) ? c.dibujosBase : []).slice(0, 6).filter(b => {
    if (!esObj(b) || !esObj(b.pies) || typeof b.tinta !== 'string' || ![b.W, b.H].every(v => Number.isInteger(v) && v > 0 && v <= 2000)) return false;
    try { campoDe(b.tinta, b.W, b.H); return true; } catch { return false; }
  }).map(b => {
    const pie = p => esObj(p) && numFin(p.x) && numFin(p.y) ? { x: +p.x, y: +p.y, giro: numFin(p.giro) ? +p.giro : 0 } : null, ent = (v, a, z, d) => numFin(v) ? Math.min(Math.max(+v, a), z) : d;
    return { nombre: String(b.nombre ?? 'Dibujo').slice(0, 60), ...(typeof b.texto === 'string' ? { texto: b.texto.slice(0, 80) } : {}), W: b.W, H: b.H, tinta: b.tinta, forma: FORMAS_DIBUJO.includes(b.forma) ? b.forma : 'grabado', ancho: ent(b.ancho, 3, 250, 42), prof: ent(b.prof, 0.1, 5, 0.6),
             color: /^#[0-9a-f]{6}$/i.test(b.color ?? '') ? b.color : '#0044ab', igual: b.igual !== false, pies: { izq: pie(b.pies.izq), der: pie(b.pies.der) } };
  }).filter(b => b.pies.izq || b.pies.der);
  if (c.contorno != null) {
    if (!esObj(c.contorno) || !puntosValidos(c.contorno.puntos)) c.contorno = null;
    else if (c.contorno.puntosDer != null && !puntosValidos(c.contorno.puntosDer)) { c.contorno = { ...c.contorno }; delete c.contorno.puntosDer; }
  }
  if (c.alturaBorde != null) {
    const lado = v => esObj(v) && ['interno', 'externo'].every(l => v[l] == null || (Array.isArray(v[l]) && v[l].every(numFin))) ? v : null;
    c.alturaBorde = esObj(c.alturaBorde) ? { izq: lado(c.alturaBorde.izq), der: lado(c.alturaBorde.der) } : null;
  }
  if (c.talla != null && typeof c.talla !== 'string' && typeof c.talla !== 'number') delete c.talla;
  if (c.cuadro != null && !CUADROS[c.cuadro]) delete c.cuadro;
  if (c.paciente != null && typeof c.paciente !== 'string') c.paciente = String(c.paciente);
  // correcciones (auditoría 2026-11-18): dos números por corrección, dentro de los límites del panel
  if (c.correcciones != null) {
    const par = (v, lo, hi) => Array.isArray(v) ? [0, 1].map(k => numFin(v[k]) ? Math.min(Math.max(+v[k], lo), hi) : 0) : [0, 0];
    c.correcciones = esObj(c.correcciones) ? { arcoMedial: par(c.correcciones.arcoMedial, -10, 15), moverApice: par(c.correcciones.moverApice, -40, 40),
      alza: par(c.correcciones.alza, 0, 15), alzaTipo: c.correcciones.alzaTipo === 'completa' ? 'completa' : 'talon' } : null;
  }
  if (c.orden != null && !esObj(c.orden)) c.orden = null;
  if (c.escaneoAjuste != null) c.escaneoAjuste = esObj(c.escaneoAjuste) ? { izq: correccionValida(c.escaneoAjuste.izq), der: correccionValida(c.escaneoAjuste.der) } : null;
  // margen para pulir (2026-11-19). Recetas de antes: en EVA el largo de la guía traía 5 mm de más; si el largo es
  // justo la talla + 5, pasan a la punta (largo de la talla y margen de 5)
  if (c.margenPulido != null) c.margenPulido = numFin(c.margenPulido) ? Math.min(Math.max(+c.margenPulido, 0), 15) : 0;
  else {
    const viejo = bib.productos.find(p => p.id === c.producto)?.margenPulido ?? 0;
    const t = viejo && c.talla != null ? CUADROS[c.cuadro ?? 'eu']?.tallas.find(x => x.talla === String(c.talla)) : null;
    if (t && c.largo === t.largo + viejo) { c.largo = t.largo; c.margenPulido = viejo; } else c.margenPulido = 0;
  }
  // costados: recetas sin el dato (hechas antes) no llevan margen a los costados
  c.margenLados = numFin(c.margenLados) ? Math.min(Math.max(+c.margenLados, 0), 10) : 0;
  c.margenTalon = numFin(c.margenTalon) ? Math.min(Math.max(+c.margenTalon, 0), 10) : 0;
  // máquina elegida (2026-11-19): un id de Inicio → Máquinas; si ya no existe, se usa la primera
  for (const k of ['mesa', 'materialEva', 'impresora', 'cinta', 'materialResina', 'material']) if (typeof c[k] !== 'string' || c[k].length > 80) delete c[k];
  // ancho de la receta (QA-02): fuera de lo posible se rechaza la receta, no se genera una plantilla gigante
  if (c.ancho != null && !(c.ancho >= 40 && c.ancho <= 160)) throw new Error(`ancho fuera de rango en el diseño (${c.ancho} mm; de 40 a 160)`);
  return c;
}
// Pone en la pantalla un diseño (receta). Lo usan abrir receta, deshacer/rehacer, recuperar y la orden del
// doctor. Devuelve los elementos que no existen en la biblioteca (se omiten).
function aplicarReceta(r) {
  const limpia = limpiarReceta(r), antes = actual ? diseno() : null;
  try { return aplicarRecetaSinRed(limpia); }
  catch (err) {
    if (antes) { try { aplicarRecetaSinRed(limpiarReceta(antes)); } catch { /* queda lo que se pudo */ } }
    throw err;
  }
}
function aplicarRecetaSinRed(r) {
  if (!bib.productos.some(p => p.id === r.producto)) throw new Error('producto desconocido: ' + r.producto);
  const prod = bib.productos.find(p => p.id === r.producto);
  $('paciente').value = r.paciente ?? ''; $('producto').value = r.producto;
  // recetas de antes de la biblioteca de hormas (2026-11-16): la horma del producto
  $('horma').value = hormas[r.horma] ? r.horma : prod.horma;
  // tipo de diseño (2026-11-16); en recetas de antes sale de la horma, de la copa o del producto
  // (en recetas de antes la copa guardada manda: la guía de tallas ahora es estándar, pero una resina vieja con copa
  // 10 sigue siendo delgada)
  const tipoD = [r.tipoDiseno, r.copa != null ? (r.copa >= 12 ? 'estandar' : 'delgado') : null, hormaInfo[hormaId()]?.tipo, prod.tipo]
    .find(t => t && bib.tiposHorma?.[t]?.copa);
  if (tipoD) $('tipoDiseno').value = tipoD;
  const tH = tipoHorma(), vH = hormaInfo[hormaId()]?.valores ?? {};
  // recetas de antes del 2026-11-13: talla en número = tabla Baroflex (EU)
  if (r.cuadro || typeof r.talla === 'number') ponerCuadro(r.cuadro ?? 'eu');
  ponerMedidaDesde(r.medidaDesde ?? (r.escaneo || r.contorno ? 'muestra' : 'guia'), false);
  if (r.largo != null) $('largo').value = r.largo; else if (r.talla != null) ponerTalla(r.talla);
  const tr = r.talla == null ? null : String(r.talla);
  $('talla').value = tallas.some(t => t.talla === tr && t.largo === +$('largo').value) ? tr : tallaDeLargo(+$('largo').value);
  { const con = r.margenPulido > 0 || r.margenLados > 0 || r.margenTalon > 0;
    $('margenActivo').checked = con; $('margenMm').value = con ? r.margenPulido : 5;
    $('margenLados').value = con ? r.margenLados : 3; $('margenTalon').value = con ? r.margenTalon : 0; pintarMargen(); }
  // plantilla 3/4 (2026-12-10); las recetas de antes son completas
  { const t = r.tresCuartos, pc = v => Math.round(v * 1000) / 10;
    $('tresCuartosActivo').checked = !!t;
    $('tcExterno').value = t ? pc(t.externo) : 63; $('tcInterno').value = t ? pc(t.interno) : 70;
    $('tcFrente').checked = !t || t.mezcla > 0; $('tcMezcla').value = t?.mezcla > 0 ? t.mezcla : 30; $('tcGrosor').value = t?.grosor ?? 0.9;
    $('tcForma').value = t?.forma === 'cascaron' ? 'cascaron' : 'llena'; $('tcEspesor').value = t?.espesor ?? 2;
    $('tcTextura').value = t?.nervaduras ? (Object.hasOwn(TEXTURAS, t.textura) ? t.textura : 'nervaduras') : '';
    // los diseños huecos guardados antes del 30/12 siguen como se hicieron; uno que todavía no es hueco lo trae prendido
    $('tcTalonPlano').checked = t?.forma === 'cascaron' ? !!t.talonPlano : true; $('tcCorte').value = t?.corte === 'redondeado' ? 'redondeado' : 'diagonal';
    pintarTresCuartos(); }
  // mesa de trabajo e impresora del diseño (si la lista aún no llegó de la carpeta compartida, se elige al llegar)
  for (const [id, v] of [['mesaElegida', r.mesa], ['materialEva', r.materialEva], ['impresoraElegida', r.impresora], ['cintaElegida', r.cinta], ['materialResina', r.materialResina]]) { if (v) $(id).dataset.pedida = v; else delete $(id).dataset.pedida; }
  materialDiseno = r.material || ''; pintarMetodo();
  try { pintarMaquinasDiseno(); } catch (err) { if (!(err instanceof ReferenceError)) throw err; /* al cargar, antes de la lista */ }
  ajustarMaterialAlMetodo();   // diseños con un material de otro método (p. ej. Class TPU en fresado EVA): el del método
  pintarNotaLargo();
  $('anchoAuto').checked = r.ancho == null; if (r.ancho != null) $('ancho').value = r.ancho;
  $('copa').value = r.copa ?? vH.copa ?? tH?.copa ?? prod.copa; $('antepie').value = r.antepie ?? vH.antepie ?? tH?.antepie ?? prod.antepie; $('canto').value = r.canto ?? prod.canto ?? 1.2;
  // tipo de arco (2026-11-16): recetas de antes sin arco = proporcional a la copa (como se hicieron); con arco = a mano
  $('tipoArco').value = TIPOS_ARCO[r.tipoArco] || ['mano', 'horma'].includes(r.tipoArco) ? r.tipoArco : r.arco == null ? 'horma' : 'mano';
  if (r.arco != null) $('arco').value = r.arco;
  escalaTalon = r.escalaTalon > 0 ? Math.min(Math.max(+r.escalaTalon, 0.6), 1.5) : null; talonPedido = null; $('anchoTalonAuto').checked = !escalaTalon;
  $('arcoPosAuto').checked = r.arcoPos == null; if (r.arcoPos != null) $('arcoPos').value = Math.round(r.arcoPos * 100);
  $('largoArco').value = r.largoArco ? Math.round(r.largoArco * 100) : 100;
  // correcciones como LutraCAD (2026-11-17); las recetas de antes no traen: 0
  { const c = r.correcciones ?? {}; $('corrArcoIzq').value = c.arcoMedial?.[0] ?? 0; $('corrArcoDer').value = c.arcoMedial?.[1] ?? 0;
    $('corrApiceIzq').value = c.moverApice?.[0] ?? 0; $('corrApiceDer').value = c.moverApice?.[1] ?? 0;
    $('alzaIzq').value = c.alza?.[0] ?? 0; $('alzaDer').value = c.alza?.[1] ?? 0; $('alzaTipo').value = c.alza?.some(v => v > 0) && c.alzaTipo === 'completa' ? 'completa' : 'talon'; }   // el alza va solo en el talón (Ernesto, 29/12); la completa ya guardada se respeta
  for (const id of POR_PIE) ponerSeparado(id, false);
  for (const id of POR_PIE) ponerSeparado(id, Array.isArray(r.separados) ? r.separados.includes(id) : id in (r.der ?? {}));
  for (const [k, v] of Object.entries(r.der ?? {})) if (POR_PIE.includes(k)) $(k + 'Der').value = k === 'arcoPos' ? Math.round(v * 100) : v;
  pintarTipoArco();
  const lista = Array.isArray(r.elementos) ? r.elementos : [], desconocidos = lista.filter(e => !formas[e.id]).map(e => e.id);
  elegidos = lista.filter(e => formas[e.id]).map(normalizarElemento);
  // recetas de antes no traen lo corregido del escaneo: el que está abierto queda como está
  if ('escaneoAjuste' in r) { for (const p of ['izq', 'der']) ponerCorreccion(p, r.escaneoAjuste?.[p] ?? null); pintarPanelObjeto(); } else escPedido.izq = escPedido.der = null;
  ordenActual = r.orden ?? null; indicadaPor = typeof r.indicadaPor === 'string' ? r.indicadaPor.slice(0, 60) : ''; pintarOrden();
  contornoActual = r.contorno?.puntos?.length > 20 ? r.contorno : null; pintarContorno();
  { const b = ['fiel', 'prolijo', 'muy'].find(v => v === r.muestraBorde) ?? ['fiel', 'prolijo', 'muy'].find(v => v === r.contorno?.borde) ?? 'prolijo';
    $('muestraBorde').value = b; ladoPedido = r.muestraLado === 'izq' || r.muestraLado === 'der' ? r.muestraLado : null; }
  // muestra que usaba este diseño (2026-12-02): se vuelve a elegir al abrir la carpeta del paciente
  muestraPedida = typeof r.muestra === 'string' ? r.muestra : contornoActual?.borde !== 'editada' ? contornoActual?.archivo ?? null : null;
  alturaBordeActual = r.alturaBorde && (r.alturaBorde.izq || r.alturaBorde.der) ? r.alturaBorde : null;
  zonas = Array.isArray(r.zonas) ? JSON.parse(JSON.stringify(r.zonas)) : [];
  dibujosBase = Array.isArray(r.dibujosBase) ? JSON.parse(JSON.stringify(r.dibujosBase)) : [];
  if (dibElegido && !dibujosBase[dibElegido.i]?.pies[dibElegido.pie]) dibElegido = null;
  if (zonaElegida >= zonas.length) zonaElegida = -1;
  dibujoZona = null; try { pintarPanelZona(); } catch (err) { if (!(err instanceof ReferenceError)) throw err; }
  // arco en base al escaneo (contacto total) siempre apagado al abrir, también en diseños guardados con él prendido
  // (Ernesto, 2026-12-11: "en todos los casos ... que el diseñador lo active manualmente"); se guarda el % que tenía
  $('contactoActivo').checked = false; if (r.contacto > 0) $('contactoPct').value = r.contacto;
  $('contactoForma').value = r.contactoForma === 'fiel' ? 'fiel' : 'natural';
  if (activo >= elegidos.length) activo = -1;
  pintarElementos(); pedir();
  return desconocidos;
}
// Orden del doctor que vino con la receta (de app/orden.html): se muestra en Base y viaja en la receta exportada.
let ordenActual = null;
let indicadaPor = '';   // quién indicó la plantilla, para la ficha del médico (28/12/2026); vacío = el de la orden
function pintarOrden() {
  const o = ordenActual;
  $('orden').hidden = !o;
  if (!o) return;
  $('orden').innerHTML = `<strong>Orden del doctor</strong>${o.doctor ? ' · ' + esc(o.doctor) : ''}${o.fecha ? ' · ' + esc(o.fecha) : ''}` +
    (o.segunEscaneo ? '<br>Talla: según escaneo (abra el escaneo del paciente).' : '') + (o.notas ? `<br>${esc(o.notas)}` : '');
}
// Elemento de una receta con todos sus campos (las recetas viejas no traen posición).
function normalizarElemento(e) {
  const par = (m, def) => (Array.isArray(m) ? [Number.isFinite(+m[0]) ? +m[0] : def, Number.isFinite(+m[1]) ? +m[1] : def] : [def, def]);
  const num1 = (v, def) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : def);
  // dentro de los mismos límites que el panel del elemento (auditoría 2026-11-16)
  const lim = (v, a, b) => Math.min(Math.max(v, a), b), parLim = (p, a, b) => p.map(v => lim(v, a, b));
  return { id: e.id, izq: lim(+e.izq || 0, 0, 15), der: lim(+e.der || 0, 0, 15),
           mov: { izq: parLim(par(e.mov?.izq, 0), -80, 80), der: parLim(par(e.mov?.der, 0), -80, 80) },
           giro: { izq: lim(num1(e.giro?.izq, 0), -90, 90), der: lim(num1(e.giro?.der, 0), -90, 90) },
           tam: { izq: parLim(par(e.tam?.izq, 100), 40, 250), der: parLim(par(e.tam?.der, 100), 40, 250) },
           // mover igual en los dos pies, por elemento (Ernesto, 2026-11-19); por defecto sí
           juntos: e.juntos !== false,
           // agregado desde la indicación del doctor y todavía sin revisar su ubicación (2026-11-24)
           ...(e.revisar === true ? { revisar: true } : {}),
           // color elegido a mano (16/12): sin esto se perdía al volver a abrir el diseño (28/12)
           ...(colorPropio(e) ? { color: e.color } : {}),
           // caja propia de este diseño, por pie (2026-11-19); sin caja el elemento usa la forma de la biblioteca
           ...((c => (c.izq || c.der ? { caja: c } : {}))({ izq: cajaValida(e.caja?.izq), der: cajaValida(e.caja?.der) })) };
}

// ---- Combinaciones guardadas de elementos ----
// Un grupo de elementos con sus alturas, posición, giro y tamaño, con un nombre (por ejemplo "pie plano
// estándar"). Se guardan en biblioteca/combinaciones.json: las ve cualquier PC que use esta carpeta.
// Desde el 16/12 (Ernesto) también guardan las descargas y prótesis dibujadas (zonas); las de antes no traen zonas y al
// aplicarlas las zonas del diseño quedan como están.
let combinaciones = [];
const cuentaCombo = c => { const n = c.elementos.length + (c.zonas?.length ?? 0); return `${n} ${n === 1 ? 'pieza' : 'piezas'}`; };
async function leerCombinaciones(estricto = false) {
  let falla = null;
  try { const r = await fetch('../biblioteca/combinaciones.json', { cache: 'no-store' });
    if (!r.ok && r.status !== 404) throw new Error('respuesta ' + r.status);
    combinaciones = r.ok ? (await r.json()).combinaciones ?? [] : []; }
  catch (e) { combinaciones = []; falla = e; }
  const sel = $('combinacion'), elegida = sel.value;
  sel.length = 1;
  for (const c of combinaciones) sel.add(new Option(`${c.nombre} (${cuentaCombo(c)})`, c.nombre));
  sel.value = combinaciones.some(c => c.nombre === elegida) ? elegida : '';
  // antes de guardar o borrar (estricto): si no se pudo leer la lista no se sigue, para no escribir encima de ella
  if (estricto && falla) throw new Error('no se pudo leer la lista de grupos de elementos (' + falla.message + '); no se cambió nada');
}
async function escribirCombinaciones() {
  const r = await fetch('../biblioteca/combinaciones.json', { method: 'PUT', body: JSON.stringify({ combinaciones }, null, 2) });
  if (r.status !== 204) throw new Error(`no se pudo guardar (respuesta ${r.status}); reinicie el programa con "Abrir programa.cmd"`);
}
$('aplicarCombo').addEventListener('click', () => {
  const c = combinaciones.find(x => x.nombre === $('combinacion').value);
  if (!c) { mensaje('Elija un grupo de elementos de la lista.', false); return; }
  const conZonas = Array.isArray(c.zonas), hay = elegidos.length + (conZonas ? zonas.length : 0);
  if (hay && !confirm(`Se reemplazan ${conZonas ? 'los elementos, descargas y prótesis actuales' : `los ${elegidos.length} elementos actuales`} por "${c.nombre}". ¿Seguir?`)) return;
  elegidos = c.elementos.filter(e => formas[e.id]).map(normalizarElemento); activo = -1; abiertos.clear();
  if (conZonas) { let zs = []; try { zs = limpiarReceta({ elementos: [], zonas: c.zonas }).zonas; } catch { /* zonas rotas: no se ponen */ } zonas = zs; if (zonaElegida >= 0) elegirZona(-1); }
  pintarElementos(); pedir(); mensaje(`Grupo "${c.nombre}" puesto (se puede deshacer con Ctrl+Z).`);
});
$('guardarCombo').addEventListener('click', async () => {
  if (!elegidos.length && !zonas.length) { mensaje('Agregue elementos, descargas o prótesis antes de guardar un grupo de elementos.', false); return; }
  const nombre = (prompt('Nombre del grupo de elementos (por ejemplo: pie plano estándar):') ?? '').trim();
  if (!nombre) return;
  const existe = combinaciones.findIndex(c => c.nombre.toLowerCase() === nombre.toLowerCase());
  if (existe >= 0 && !confirm(`Ya hay un grupo de elementos "${combinaciones[existe].nombre}". ¿Reemplazarlo?`)) return;
  const nueva = { nombre, elementos: JSON.parse(JSON.stringify(elegidos)), zonas: JSON.parse(JSON.stringify(zonas)), largo: num('largo'), fecha: new Date().toISOString() };
  try {
    await leerCombinaciones(true);   // por si otra PC guardó una mientras tanto
    const i = combinaciones.findIndex(c => c.nombre.toLowerCase() === nombre.toLowerCase());
    if (i >= 0) combinaciones[i] = nueva; else combinaciones.push(nueva);
    combinaciones.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    await escribirCombinaciones(); await leerCombinaciones(); $('combinacion').value = nombre;
    mensaje(`Grupo "${nombre}" guardado.`);
  } catch (err) { mensaje('Error: ' + err.message, false); }
});
$('borrarCombo').addEventListener('click', async () => {
  const nombre = $('combinacion').value; if (!nombre) return;
  if (!confirm(`¿Borrar el grupo de elementos "${nombre}"? No se puede deshacer.`)) return;
  try {
    await leerCombinaciones(true); combinaciones = combinaciones.filter(c => c.nombre !== nombre);
    await escribirCombinaciones(); await leerCombinaciones(); mensaje(`Grupo "${nombre}" borrado.`);
  } catch (err) { mensaje('Error: ' + err.message, false); }
});
leerCombinaciones();

// ---- Deshacer / rehacer y autoguardado ----
// Cada diseño estable (sin cambios por 0,4 s) se guarda en una pila. El último también se guarda en el
// navegador, para recuperarlo si se cierra la página o se corta la luz.
const CLAVE_AUTO = 'plantillas.autoguardado.v1';
// Historial (2026-12-22, app/historial.js): cada paso dice qué cambió; se guarda con el diseño en cambios.json.
// recienAbierto: lo primero que se anota al abrir un diseño no lo vuelve a guardar (no se cambió nada).
const historial = { pila: [], pos: -1, recienAbierto: true };
let tHistorial = null, autoguardarListo = false;
function leerAuto() { try { return JSON.parse(localStorage.getItem(CLAVE_AUTO) || 'null'); } catch { return null; } }
function escribirAuto(datos) { try { localStorage.setItem(CLAVE_AUTO, JSON.stringify(datos)); } catch { /* sin almacenamiento: se sigue sin autoguardado */ } }
const nombresHistorial = { elemento: id => nombreElemento(id), opcion: (k, v) => {
  if (v == null || v === '') return '';
  if (k === 'material') return nombreMaterial(v) || '';
  const e = $(k); return e?.options ? [...e.options].find(o => o.value === String(v))?.textContent.trim() ?? '' : '';
} };
function guardarPasos() { const { pila, pos } = historial; inicio?.alCambiarPasos(() => empaquetar(pila, pos)); }
function anotarHistorial() {
  clearTimeout(tHistorial); tHistorial = null;
  const d = diseno(), s = JSON.stringify(d), H = historial, act = H.pila[H.pos], primero = H.recienAbierto; H.recienAbierto = false;
  if (act?.s === s) { pintarHistorial(); return; }
  const q = act ? describir(JSON.parse(act.s), d, nombresHistorial) : 'Diseño abierto';
  if (act && !q) act.s = s;   // se abrió el escaneo o la muestra: no es un paso
  else {
    // lo que se había deshecho no se borra: queda de lado, y desde el panel se puede recuperar
    for (let i = H.pos + 1; i < H.pila.length; i++) H.pila[i].fuera = true;
    H.pila.push({ s, t: Date.now(), q });
    while (H.pila.length > 200) H.pila.shift();
    H.pos = H.pila.length - 1;
  }
  if (!primero) guardarPaso(JSON.parse(s));
  pintarHistorial();
}
// el diseño como queda en este paso: al autoguardado, y a su carpeta si hay un proyecto abierto
function guardarPaso(receta) {
  // el primer diseño es el de arranque: no pisa uno pendiente de recuperar
  if (historial.pila.length < 2) return;
  if (autoguardarListo) escribirAuto({ fecha: new Date().toISOString(), receta, exportado: false });
  inicio?.alCambiar(receta); guardarPasos();
}
function registrarHistorial() { clearTimeout(tHistorial); tHistorial = setTimeout(anotarHistorial, 400); }
// Auditoría 2026-11-16: un cambio de hace menos de 0,4 s todavía no estaba anotado; al ir a Inicio o abrir otro
// proyecto se perdía (o podía terminar en el otro proyecto). Antes de salir se anota y se guarda ya.
function volcarHistorial() {
  if (!tHistorial && !espera) return;
  clearTimeout(tHistorial);
  if (espera) { clearTimeout(espera); espera = null; try { actualizar(); } catch { /* se anota igual el diseño */ } }
  anotarHistorial();
}
// paso de antes (-1) o de después (1) que sigue en el camino, o -1
const pasoVecino = d => { for (let i = historial.pos + d; i >= 0 && i < historial.pila.length; i += d) if (!historial.pila[i].fuera) return i; return -1; };
function pintarHistorial() {
  $('deshacer').disabled = $('poPaso').disabled = pasoVecino(-1) < 0;
  $('rehacer').disabled = pasoVecino(1) < 0;
  panelHistorial?.pintar();
}
function ponerPaso(n) {
  clearTimeout(tHistorial); tHistorial = null;
  const p = historial.pila[n], receta = { ...JSON.parse(p.s), paciente: $('paciente').value.trim() };   // el nombre no retrocede
  p.s = JSON.stringify(receta); historial.pos = n; aplicarReceta(receta); pintarHistorial();
  // auditoría 2026-12-21: lo deshecho o rehecho no se guardaba (ya estaba en la pila) y al reabrir el diseño volvía el cambio
  guardarPaso(JSON.parse(p.s));
}
function moverHistorial(paso) {
  if (giroVivo) return;
  // auditoría 2026-11-24: un cambio de hace menos de 0,4 s (o que todavía se estaba generando) se descartaba y
  // Deshacer volvía dos pasos atrás. Primero se anota lo pendiente; así Deshacer quita justo ese cambio.
  volcarHistorial();
  const n = pasoVecino(paso); if (n >= 0) ponerPaso(n);
}
// clic en un paso del panel: vuelve a ese punto (o rehace hasta él). Si había quedado de lado, entra como paso nuevo.
function irAPaso(p) {
  if (giroVivo || !p) return;
  if (lc) { mensaje('Primero termine de editar el contorno (Confirmar o Esc).', false); return; }
  if (cajaEl) cerrarCajaEl();
  volcarHistorial();
  const H = historial, n = H.pila.indexOf(p); if (n < 0 || n === H.pos) return;
  if (!p.fuera) { ponerPaso(n); return; }
  for (let i = H.pos + 1; i < H.pila.length; i++) H.pila[i].fuera = true;
  H.pila.push({ s: p.s, t: Date.now(), q: p.q.startsWith('Se recuperó: ') ? p.q : 'Se recuperó: ' + p.q });
  while (H.pila.length > 200) H.pila.shift();
  ponerPaso(H.pila.length - 1);
}
const panelHistorial = crearPanelHistorial({ panel: $('panelHistorial'), boton: $('verHistorial'), leer: () => historial, ir: irAPaso });
$('deshacer').addEventListener('click', () => moverHistorial(-1));
$('rehacer').addEventListener('click', () => moverHistorial(1));
// al abrir: si quedó un diseño sin exportar, se ofrece recuperarlo
const pendiente = leerAuto();
if (pendiente?.receta && !pendiente.exportado) {
  const hora = new Date(pendiente.fecha).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
  $('recuperar').hidden = false;
  $('recuperarTexto').textContent = `Hay un diseño sin exportar de ${pendiente.receta.paciente || 'paciente sin nombre'} (${hora}).`;
  $('recuperarSi').addEventListener('click', () => {
    $('recuperar').hidden = true; autoguardarListo = true;
    try { aplicarReceta(pendiente.receta); mensaje('Diseño recuperado.'); } catch (err) { mensaje('No se pudo recuperar: ' + err.message, false); }
  });
  $('recuperarNo').addEventListener('click', () => { $('recuperar').hidden = true; autoguardarListo = true; marcarExportado(); });
  // si se empieza a diseñar sin contestar, el diseño nuevo pasa a ser el que se autoguarda
  const alCambiar = () => { if (!autoguardarListo && historial.pila.length > 1) { autoguardarListo = true; $('recuperar').hidden = true; } };
  setInterval(alCambiar, 1000);
} else autoguardarListo = true;
// ---- Arrastrar y soltar archivos sobre el 3D ----
// .stl = escaneo del pie (uno o los dos); .json = receta. Así se pueden traer directo desde la carpeta del paciente.
const zonaVisor = document.querySelector('.visor');
zonaVisor.addEventListener('dragover', ev => { if ([...ev.dataTransfer.types].includes('Files')) { ev.preventDefault(); zonaVisor.classList.add('soltando'); } });
zonaVisor.addEventListener('dragleave', ev => { if (!zonaVisor.contains(ev.relatedTarget)) zonaVisor.classList.remove('soltando'); });
zonaVisor.addEventListener('drop', async ev => {
  ev.preventDefault(); zonaVisor.classList.remove('soltando');
  // acceso recordable a lo soltado (Chrome/Edge): hay que pedirlo antes de cualquier await
  const accesos = [...ev.dataTransfer.items].map(it => (it.kind === 'file' && it.getAsFileSystemHandle ? it.getAsFileSystemHandle().catch(() => null) : null));
  // una carpeta soltada = la carpeta del paciente
  const dir = [...ev.dataTransfer.items].map(it => it.webkitGetAsEntry?.()).find(e => e?.isDirectory);
  if (dir) {
    const entradas = await new Promise((ok, mal) => { const r = dir.createReader(), todas = [];
      const leer = () => r.readEntries(es => { if (!es.length) ok(todas); else { todas.push(...es); leer(); } }, mal); leer(); });
    const archivosDir = await Promise.all(entradas.filter(e => e.isFile).map(e => new Promise((ok, mal) => e.file(f => {
      Object.defineProperty(f, 'webkitRelativePath', { value: dir.name + '/' + f.name }); ok(f); }, mal))));
    const hDir = (await Promise.all(accesos)).find(h => h?.kind === 'directory') ?? null;
    if (archivosDir.length) await abrirCarpetaRecordando(archivosDir, hDir);
    return;
  }
  const archivos = [...ev.dataTransfer.files];
  const stl = archivos.filter(f => /\.stl$/i.test(f.name)), json = archivos.filter(f => /\.json$/i.test(f.name));
  let png = archivos.filter(f => /\.(png|pdf)$/i.test(f.name));
  // un PDF de indicación del doctor no es una muestra (2026-11-24)
  for (const f of png.filter(f => /\.pdf$/i.test(f.name))) if (await probarIndicacion(f)) png = png.filter(x => x !== f);
  if (png.length) await cargarMuestra(png[0]);
  const otros = archivos.filter(f => !stl.includes(f) && !json.includes(f) && !png.includes(f));
  let recetaConMedidas = false;
  if (json.length) {
    try {
      const r = JSON.parse(await json[0].text()), desconocidos = aplicarReceta(r);
      recetaConMedidas = r.largo != null;
      mensaje(`Diseño abierto: ${json[0].name}` + (desconocidos.length ? `. Elementos que no existen: ${desconocidos.join(', ')}` : ''), !desconocidos.length);
    } catch (err) { mensaje('No se pudo abrir el diseño: ' + err.message, false); }
  }
  // con receta y escaneo juntos, si la receta trae medidas mandan ellas y el escaneo solo se muestra; si es una
  // orden "según escaneo", las medidas salen del escaneo
  if (stl.length) await cargarEscaneos(stl, !recetaConMedidas);
  if (otros.length && !stl.length && !json.length && !png.length) mensaje(`No se abre ${otros.map(f => f.name).join(', ')}: arrastre la carpeta del paciente, el STL del escaneo, la muestra (PDF o PNG) o un diseño guardado (.json).`, false);
});

// ---- Atajos de teclado ----
// Ctrl+Z / Ctrl+Y (o Ctrl+Mayús+Z) deshacer y rehacer; 1 a 5 vistas; M medir; A mapa de alturas; J ajuste al
// pie; Supr quita el elemento elegido; Esc suelta el elemento y deja de medir. Con el cursor en un campo de texto
// solo valen Ctrl+Z / Ctrl+Y.
const VISTAS_TECLA = { 1: '3d', 2: 'arriba', 3: 'lado', 4: 'atras', 5: 'abajo' };
document.addEventListener('keydown', ev => {
  const enCampo = ev.target.closest?.('input, select, textarea');
  const k = ev.key.toLowerCase();
  // editando la línea de corte: Ctrl+Z deshace un paso de la línea, Esc suelta el tramo que se mueve, Enter confirma
  if (lc && !(enCampo && ev.target.type !== 'checkbox' && ev.key !== 'Escape')) {
    if ((ev.ctrlKey || ev.metaKey) && k === 'z') { ev.preventDefault(); pasoAtrasCorte(); return; }
    if (ev.key === 'Escape') {
      if (lc.mov) { lc.p = lc.hist.pop(); lc.mov = null; }
      else if (lc.trazo) lc.trazo = null;
      else terminarCorte(false);
      pintarCorte(); visor?.pedir(); return;
    }
    if (ev.key === 'Enter') { terminarCorte(true); return; }
  }
  // regla prendida (Ernesto, 2026-12-11): Esc la apaga y las medidas puestas quedan; con un solo punto puesto, el primer
  // Esc quita ese punto y el siguiente apaga la regla
  if (reglando && !enCampo && ev.key === 'Escape') {
    ev.preventDefault(); cursorRegla = null; reglaElegida = null;
    if (reglas.length && !reglas[reglas.length - 1].b) reglas.pop(); else usarHerramienta('regla');
    visor?.pedir(); return;
  }
  if (objElegido && !enCampo && ev.key === 'Escape') { ev.preventDefault(); elegirObjeto(null); return; }
  // caja del elemento abierta: Esc la termina, Ctrl+Z deshace un paso de la caja
  if (cajaEl && !enCampo) {
    // Esc primero suelta los puntos elegidos; con ninguno elegido, cierra la caja. Ctrl+A elige todos.
    if (ev.key === 'Escape') { ev.preventDefault(); if (cajaEl.sel.size) { cajaEl.sel.clear(); pintarCuentaCaja(); visor?.pedir(); } else cerrarCajaEl(); return; }
    if ((ev.ctrlKey || ev.metaKey) && k === 'a') { ev.preventDefault(); const n = elegidos[cajaEl.i]?.caja?.[cajaEl.pie]?.d?.length ?? CAJA_EL_N * CAJA_EL_N; for (let i = 0; i < n; i++) cajaEl.sel.add(i); pintarCuentaCaja(); visor?.pedir(); return; }
    if ((ev.ctrlKey || ev.metaKey) && k === 'z' && !ev.shiftKey && cajaEl.hist.length) { ev.preventDefault(); pasoCajaEl(); return; }
  }
  if ((ev.ctrlKey || ev.metaKey) && !ev.altKey) {
    if (k === 'z' && !ev.shiftKey) { ev.preventDefault(); moverHistorial(-1); }
    else if (k === 'y' || (k === 'z' && ev.shiftKey)) { ev.preventDefault(); moverHistorial(1); }
    return;
  }
  if (enCampo || ev.altKey) return;
  // zona a medio dibujar: Enter la cierra, Retroceso borra el último punto, Esc la cancela (2026-11-22)
  if (dibujoZona) {
    if (ev.key === 'Enter') { ev.preventDefault(); cerrarZona(); return; }
    if (ev.key === 'Backspace') { ev.preventDefault(); dibujoZona.puntos.pop(); visor?.pedir(); return; }
    if (ev.key === 'Escape') { ev.preventDefault(); dibujoZona = null; cursorZona = null; visor?.pedir(); return; }
  }
  // zona elegida: Supr la quita, Esc la suelta
  if (zonaElegida >= 0 && (ev.key === 'Delete' || ev.key === 'Supr')) { zonas.splice(zonaElegida, 1); elegirZona(-1); return; }
  if (zonaElegida >= 0 && ev.key === 'Escape') { elegirZona(-1); return; }
  if (dibElegido && !fijoModulo() && (ev.key === 'Delete' || ev.key === 'Supr')) { quitarDibujo(); return; }
  if (dibElegido && ev.key === 'Escape') { elegirDibujo(null); return; }
  if (VISTAS_TECLA[ev.key]) visor?.vista(VISTAS_TECLA[ev.key]);
  else if (k === 'z') { if (modulo === 'diseno') usarHerramienta('zona'); }
  else if (k === 'm') usarHerramienta('medir');
  else if (k === 'c') usarHerramienta('corte');
  else if (k === 'r') usarHerramienta('regla');
  else if (k === 'a') usarHerramienta('mapa');
  else if (k === 'j' && !document.querySelector('[data-herr=ajuste]').hidden) usarHerramienta('ajuste');
  else if ((ev.key === 'Delete' || ev.key === 'Supr') && reglaElegida) {
    reglas = reglas.filter(r => r !== reglaElegida); reglaElegida = null;
    if (!reglas.length && !medidasTomadas.length) $('borrarMedidas').hidden = true;
    visor?.pedir();
  } else if ((ev.key === 'Delete' || ev.key === 'Supr') && activo >= 0 && !fijoModulo()) {
    elegidos.splice(activo, 1); activo = -1; pintarElementos(); pedir();
  } else if (ev.key === 'Escape') {
    activo = -1; refrescarPosiciones();
    if (reglaElegida) { reglaElegida = null; visor?.pedir(); }
    if (midiendo) usarHerramienta('medir');
    if (cortando) usarHerramienta('corte');
    if (zonando) usarHerramienta('zona');
    if (corte) { corte = null; $('panelCorte').hidden = true; visor?.pedir(); }
  } else return;
  ev.preventDefault();
});

function marcarExportado() { const a = leerAuto(); if (a) { a.exportado = true; escribirAuto(a); } }

// ---- Pantalla de inicio: diseñadores, proyectos y carpeta de trabajo (inicio.js) ----
inicio = crearInicio({
  // abrir un proyecto: su diseño en pantalla; uno nuevo empieza sin paciente cargado. Deshacer empieza de cero.
  aplicarReceta: (r, nuevo, cambios = null) => {
    clearTimeout(tHistorial); tHistorial = null;   // lo que esperaba era del proyecto anterior (ya se guardó)
    if (lc) terminarCorte(false);
    if (cajaEl) soltarCajaEl();
    if (objElegido) { objElegido = null; pintarPanelObjeto(); }
    // el escaneo y la muestra del proyecto que se deja quedan en memoria (2026-11-19, Ernesto: al volver a Inicio sin
    // querer y abrir otra vez el proyecto se perdían). Solo mientras la página esté abierta; no se copian a ningún lado.
    if (claveArchivos && (escaneos.izq || escaneos.der || muestra))
      archivosAbiertos.set(claveArchivos, { izq: escaneos.izq, der: escaneos.der, muestra, muestrasCarpeta: [...muestrasCarpeta], muestrasNoLeidas: [...muestrasNoLeidas], verEscaneo: $('verEscaneo').checked });
    // auditoría 2026-11-19: en memoria solo los últimos 6 proyectos (antes crecía sin límite con cada paciente)
    while (archivosAbiertos.size > 6) archivosAbiertos.delete(archivosAbiertos.keys().next().value);
    const p = inicio?.proyecto?.(); claveArchivos = p ? p.disenador + '/' + p.carpeta : null;
    if (nuevo) limpiarPaciente(); else { escaneos.izq = null; escaneos.der = null; muestra = null; muestrasCarpeta = []; muestrasNoLeidas = []; $('datosMuestra').hidden = true; pintarListaMuestras(); pintarEscaneo(); }
    aplicarReceta(r);
    const guardado = !nuevo && claveArchivos ? archivosAbiertos.get(claveArchivos) : null;
    if (guardado) {
      escaneos.izq = guardado.izq; escaneos.der = guardado.der; $('verEscaneo').checked = guardado.verEscaneo;
      pintarEscaneo(); document.querySelector('[data-herr=ajuste]').hidden = !(escaneos.izq || escaneos.der);
      muestrasCarpeta = guardado.muestrasCarpeta; muestrasNoLeidas = guardado.muestrasNoLeidas ?? [];
      if (guardado.muestra) ponerMuestra(guardado.muestra);
      pintarListaMuestras(); pedir();
    }
    // sin nada en memoria (se recargó o cerró la página): se vuelve a leer la carpeta del paciente recordada
    $('reabrirCarpeta').hidden = true;
    if (!guardado && !nuevo && claveArchivos) reabrirCarpetaGuardada(claveArchivos);
    // el historial guardado de este diseño; lo que haya cambiado por fuera (en Inicio, otra PC) entra como un paso
    { const h = desempaquetar(cambios, $('paciente').value.trim()); historial.pila = h?.pila ?? []; historial.pos = h?.pos ?? -1; historial.recienAbierto = true; pintarHistorial(); registrarHistorial(); }
    $('recuperar').hidden = true; autoguardarListo = true;
    return !!guardado;
  },
  // proyecto nuevo: guía de tallas con su tipo (estándar) y arco neutro
  recetaNueva: paciente => ({ version: 1, producto: 'resina', horma: 'guia_tallas', tipoArco: 'neutro', paciente, elementos: [] }),
  mensaje,
  antesDeSalir: () => { if (lc) terminarCorte(true); volcarHistorial(); },
  // "Nuevo desde carpeta": elige la carpeta del paciente (recordándola) y carga el escaneo y las muestras
  abrirCarpeta: abrirCarpetaRecordando, elegirCarpetaPaciente, olvidarProyecto, renombrarProyecto, piesDeReceta,
  // material cambiado en Inicio (lista de diseños del paciente) del diseño que está abierto (2026-11-22)
  ponerMaterial: id => {
    if (esMaterial34(id) || (esMaterialEVA(id) && $('tresCuartosActivo').checked)) { $('material34').value = id; ponerMetodo('tres_cuartos'); return; }   // una 3/4 en EVA sigue siendo 3/4
    if ($('tresCuartosActivo').checked) ponerMetodo($('producto').value);   // otro material: vuelve a ser completo
    const sel = ['materialEva', 'materialResina'].map($).find(s => [...s.options].some(o => o.value === id));
    if (!sel) { materialDiseno = ''; pedir(); return; }
    // un material de EVA pasa el diseño a fresado EVA, uno de impresión a impresión 3D (2026-12-11)
    sel.value = id; materialDiseno = id; delete sel.dataset.pedida;
    const prod = bib.productos.find(p => !!p.acabado === (sel.id === 'materialResina'))?.id;
    if (prod && $('producto').value !== prod) ponerMetodo(prod);
    sel.dispatchEvent(new Event('change'));
  },
  biblioteca: { catalogo: catalogoCompleto, miniatura: miniaturaElemento, recuadro: recuadroElemento, vista3D: vista3DElemento, aplicar: ponerElementosPropios, hormas: listaHormas,
                aplicarHormas: ponerHormasPropias, editorHorma, aplicarMaquinas },
});
// un cambio que todavía no pasó al historial (0,4 s): al cerrar, recargar o cambiar de ventana se guarda ya
const cambioSinGuardar = () => tHistorial && inicio.proyecto() && historial.pila[historial.pos]?.s !== JSON.stringify(diseno());
window.addEventListener('beforeunload', e => { if (cambioSinGuardar()) { inicio.guardarAhora(diseno()); e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && cambioSinGuardar()) inicio.guardarAhora(diseno()); });

// En pantalla grande la página nunca se corre entera (2026-12-07, Ernesto: al poner el margen para pulir se volvió a
// bajar la ventana; era la casilla invisible del interruptor, que quedaba fuera del panel). Si algo la corre, vuelve.
window.addEventListener('scroll', () => { if (innerWidth > 820 && (scrollY || scrollX)) scrollTo(0, 0); });

// ⚑ Reportar problema (2026-12-07, app/reportes.js): en el diseño y en Inicio. Si hay un diseño abierto va vinculado
// a él, con una copia del diseño como estaba y la imagen de la vista 3D.
document.querySelectorAll('[data-reportar]').forEach(b => b.onclick = () => {
  const p = inicio.proyecto();
  let captura = null;
  try { if (p && visor && enVista.length) captura = visor.captura('3d'); } catch { /* sin imagen */ }
  abrirVentanaReporte({ proyecto: p, receta: p ? diseno() : null, captura, enviar: inicio.enviarReporte, mensaje,
    modulo: p ? document.querySelector('.modulos [data-modulo].activo')?.textContent.trim() ?? modulo : '' });
});

actualizar();
// para revisar desde la consola: el diseño actual y las medidas tomadas con su lectura
window.app = {
  diseno, abrirCarpeta, actual: () => actual, elegidos: () => elegidos, modulo: () => modulo, visor, enVista: () => enVista,
  cargarEscaneos, ponerMapa, escaneos, cargarMuestra, puntoDelClic, puntoDelClicExacto, lineaCorte: () => lc,
  medidas: () => medidasTomadas.map(m => { const v = enVista.find(e => e.pie === m.pie); return { ...m, ...(v ? leerPunto(v.g, m.x, m.y) : {}) }; }),
};
