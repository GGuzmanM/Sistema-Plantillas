// Maqueta: 10 propuestas de interfaz para la pantalla de diseño (Ernesto, 2026-12-11). No toca el programa: usa el motor
// y el visor de verdad con la horma de la biblioteca, sin datos de pacientes. Todo lo que tiene data-k cambia el 3D.
import { prepararHorma, hormaConContorno, prepararElemento, generar, medidas } from '../motor/plantilla.js';
import { crearVisor } from '../app/visor.js';

const $ = s => document.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const leer = async r => (await fetch('../biblioteca/' + r)).json();
const n1 = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
const lim = (v, a, b) => Math.min(Math.max(v, a), b);

// ---------- Biblioteca ----------
const bib = await leer('biblioteca.json'), tallasUSA = await leer(bib.cuadroTallas);
const metaH = bib.hormas.find(h => h.id === 'guia_tallas'), base = metaH.base ? bib.hormas.find(h => h.id === metaH.base) : metaH;
let horma = prepararHorma(await leer(base.archivo), base.ref, { ...base.op, relieve: metaH.relieve, copaLado: metaH.copaLado });
if (metaH.contorno) horma = { ...hormaConContorno(horma, (await leer(metaH.contorno)).puntos), deMuestra: false };
const catalogo = (await leer('elementos.json')).elementos, formas = Object.fromEntries(catalogo.map(e => [e.id, prepararElemento(e)]));
const ELEM = Object.fromEntries(catalogo.map(e => [e.id, { nombre: e.nombre, alto: e.altura ?? 3, baja: /^descarga/.test(e.id) }]));
const TALLAS = tallasUSA.hombre.map(t => ({ us: String(t.us), eu: t.eu, largo: t.largo }));

// ---------- Estado compartido por las 10 propuestas ----------
// I / D = pie izquierdo / derecho. Pedir "copa" lee el izquierdo; escribir "copa" cambia los dos.
const PAR = {
  copa: { nombre: 'Copa', min: 4, max: 22, paso: .5 }, arco: { nombre: 'Alto de arco', min: 12, max: 32, paso: .5 },
  antepie: { nombre: 'Antepié', min: 1, max: 6, paso: .1 }, arcoMed: { nombre: 'Corrección del arco', min: -8, max: 8, paso: .5 },
  apice: { nombre: 'Mover ápice', min: -25, max: 25, paso: 1 }, alza: { nombre: 'Alza de talón', min: 0, max: 12, paso: .5 },
  largo: { nombre: 'Largo', min: 220, max: 310, paso: 1, uno: true }, margen: { nombre: 'Margen para pulir', min: 0, max: 10, paso: .5, uno: true },
};
const INICIO = { metodo: 'Fresado EVA', material: 'Relax S20', calzado: 'Deportivas', tipo: 'Estándar', tipoArco: 'Neutro', talla: '9',
  largo: TALLAS.find(t => t.us === '9').largo, margen: 0, copaI: 14, copaD: 14, arcoI: 20, arcoD: 20, antepieI: 2, antepieD: 2,
  arcoMedI: 0, arcoMedD: 0, apiceI: 0, apiceD: 0, alzaI: 0, alzaD: 0, el: { oliva: { I: 4, D: 4 }, cuna_int_retropie: { I: 4, D: 4 } } };
const copia = o => JSON.parse(JSON.stringify(o));
let S = copia(INICIO), previos = [];
const MATERIALES = { 'Fresado EVA': ['Relax S20', 'Protection S40', 'Dynamic S50'], 'Impresión 3D': ['Class TPU', 'Glam TPU', 'Resina 3D'], 'Plantilla 3/4': ['Motion', 'Polipropileno'] };
const CALZADOS = ['Zapatos', 'Urbanas', 'Deportivas', 'Chimpunes', 'Running', 'Botas', 'Botines', 'Sandalias', 'Mocasines'];
const ARCOS = { Plano: 21, Neutro: 20, Cavo: 23 }, TIPOS = { Delgado: [10, 1.5], 'Estándar': [14, 2] };

function get(k, s = S) {
  if (k.startsWith('el:')) { const [, id, p] = k.split(':'), e = s.el[id]; return e ? (p ? e[p] : e.I) : 0; }
  if (k in s) return s[k];
  return s[k + 'I'];
}
function poner(k, v, s = S) {
  if (k.startsWith('el:')) { const [, id, p] = k.split(':'); s.el[id] ??= { I: ELEM[id].alto, D: ELEM[id].alto }; if (p) s.el[id][p] = v; else s.el[id].I = s.el[id].D = v; return; }
  if (PAR[k] && !PAR[k].uno) s[k + 'I'] = s[k + 'D'] = v; else s[k] = v;
  if (k === 'metodo') s.material = MATERIALES[v][0];
  if (k === 'talla') s.largo = TALLAS.find(t => t.us === v)?.largo ?? s.largo;
  if (k === 'tipo') { [s.copaI, s.antepieI] = TIPOS[v]; s.copaD = s.copaI; s.antepieD = s.antepieI; }
  if (k === 'tipoArco') s.arcoI = s.arcoD = ARCOS[v];
  if (/^arco[ID]?$/.test(k)) s.tipoArco = Object.keys(ARCOS).find(a => ARCOS[a] === v) ?? 'A mano';
}
const defDe = k => k.startsWith('el:') ? { nombre: ELEM[k.split(':')[1]].nombre, min: 0, max: 10, paso: .5 } : PAR[k] ?? PAR[k.replace(/[ID]$/, '')];
let tRec = 0;
function cambiar(k, v) {
  if (Date.now() - tRec > 600) { previos.push(copia(S)); if (previos.length > 60) previos.shift(); } tRec = Date.now();
  const d = defDe(k) ?? (k.startsWith('el:') ? {} : null);
  if (d?.min != null) v = lim(Math.round((+v || 0) / d.paso) * d.paso, d.min, d.max), v = Math.round(v * 100) / 100;
  poner(k, v); ultimoK = k; refrescar();
}
let ultimoK = 'arco';
function deshacer() { if (!previos.length) { aviso('No hay nada que deshacer.'); return; } S = previos.pop(); tRec = 0; refrescar(); }

// ---------- Plantilla de verdad ----------
const OX = { izq: -62, der: 62 };
function pies(s, calidad = {}) {
  const pie = (lado, L) => generar(horma, { lado, largo: s.largo, copa: s['copa' + L], arco: Math.max(s['arco' + L], s['copa' + L] + 2), antepie: s['antepie' + L],
    arcoPos: .35, arcoMedial: s['arcoMed' + L], moverApice: s['apice' + L], alza: s['alza' + L], alzaTipo: 'talon', margenPunta: s.margen, margenLados: s.margen * .6,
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
  return { pos, nor, idx: new Uint32Array(idx), col, col2, marca };
}
let SOMBRA = .55, COLOR_EL = [.37, .36, .9];
const cajaDe = (r, f = 1, asp = 1) => {
  const L = r.izq.p.largo, medioH = L / 2 * 1.02, medioW = 118, k = Math.max(medioH, medioW / asp) * f / .9525 / Math.sqrt(3);
  return [-k, L / 2 - k, 8 - k, k, L / 2 + k, 8 + k];
};

// ---------- 3D vivo (un solo lienzo que se muda a cada propuesta) y fotos ----------
const lienzo = document.createElement('canvas'); lienzo.className = 'lienzo'; lienzo.setAttribute('aria-label', 'Plantillas en 3D'); document.body.append(lienzo);
const visor = crearVisor(lienzo);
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
  R = pies(s); M = { I: medidas(R.izq), D: medidas(R.der) };
  visor.poner(['izq', 'der'].map(p => malla(R[p], OX[p], actual?.color ?? [.95, .95, .94])));
  if (reencuadra) { visor.encuadrar(cajaDe(R, actual?.encuadre ?? 1.1, (lienzo.clientWidth || 1) / (lienzo.clientHeight || 1))); visor.vista(actual?.vista ?? '3d'); }
  pintarValores();
}
function pintarValores() {
  const e = $('#escena');
  $$('[data-k]', e).forEach(i => { if (document.activeElement !== i || i.type === 'range' || i.tagName === 'SELECT') i.value = get(i.dataset.k); if (i.type === 'range') i.style.setProperty('--p', (i.value - i.min) / (i.max - i.min)); });
  $$('[data-v]', e).forEach(i => { const v = get(i.dataset.v); i.textContent = typeof v === 'number' ? n1(v) : v; });
  if (M) $$('[data-m]', e).forEach(i => { const [k, p] = i.dataset.m.split('.'); i.textContent = n1(M[p ?? 'I'][k]); });
  $$('[data-pon]', e).forEach(b => { const [k, v] = b.dataset.pon.split('='); const si = String(get(k)) === v; b.classList.toggle('si', si); b.setAttribute('aria-pressed', si); });
  $$('[data-elem]', e).forEach(b => { const si = !!S.el[b.dataset.elem]; b.classList.toggle('si', si); b.setAttribute('aria-pressed', si); });
}
let tAviso; function aviso(t) { const a = $('#aviso'); a.textContent = t; a.hidden = false; clearTimeout(tAviso); tAviso = setTimeout(() => { a.hidden = true; }, 3200); }

// controles comunes
$('#escena').addEventListener('input', ev => { const i = ev.target.closest('[data-k]'); if (i && i.tagName !== 'SELECT' && i.value !== '') cambiar(i.dataset.k, +i.value); });
$('#escena').addEventListener('change', ev => { const i = ev.target.closest('select[data-k]'); if (i) { cambiar(i.dataset.k, i.value); actual?.rehacer?.(); } });
$('#escena').addEventListener('click', ev => {
  const b = ev.target.closest('button, [data-nada]'); if (!b) return; const d = b.dataset;
  if (d.pon) { const [k, v] = d.pon.split('='); cambiar(k, v); actual?.rehacer?.(); }
  else if (d.mas) { const [k, v] = d.mas.split('='); cambiar(k, get(k) + +v); }
  else if (d.elem) { alternar(d.elem); }
  else if (d.vista) visor.vista(d.vista);
  else if (d.hacer === 'deshacer') { deshacer(); actual?.rehacer?.(); }
  else if (d.nada != null) aviso(d.nada || 'Es una maqueta: este botón todavía no hace nada.');
});
$('#escena').addEventListener('focusout', ev => { if (ev.target.matches('input[data-k]')) setTimeout(() => { pintarValores(); actual?.alSalir?.(); }); });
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
  const g = R[lado], y = u * g.p.largo, e = horma.largo ? g.p.largo / horma.largo : 1, [a, b] = horma.borde(lim(y / e, horma.largo * .05, horma.largo * .95));
  let x = (a + v * (b - a)) * e; if (lado === 'der') x = -x;
  let mejor = 1e9, z = 5; for (let q = 0; q < g.x.length; q += 3) { const d = (g.x[q] - x) ** 2 + (g.y[q] - y) ** 2; if (d < mejor) { mejor = d; z = g.z[q]; } }
  return [x + OX[lado], y, z];
}

// =====================================================================================================================
const PROPUESTAS = [
// 1 ---------------------------------------------------------------------------------------------------------------------
{ id: 'pieza', nombre: 'Sobre la pieza', idea: 'No hay paneles. Cada medida está escrita junto a la parte de la plantilla que cambia.',
  gana: 'Se entiende sin leer nombres de parámetros; el 3D usa toda la pantalla.', pierde: 'Con muchos elementos puestos hay que ordenar bien las etiquetas.',
  encuadre: 1, mini: ['#fff', '#1d1d1f', '<path d="M62 22c10-8 24-2 22 12-2 12-4 22-2 32 2 12-16 14-18 2-2-14-10-36-2-46zM98 22c-10-8 24-2 22 12-2 12-4 22-2 32 2 12-16 14-18 2-2-14-10-36-2-46z" opacity=".25"/><path d="M10 24h30M10 46h26M10 68h30M140 24h30M144 46h26M140 68h30" stroke-width="7"/><path d="M42 24l22 4M38 46l26 4M42 68l24 2M138 24l-20 4M142 46l-24 4M138 68l-22 2" stroke-width="1"/>'],
  html: () => `<div class="p1"><div data-3d></div><svg class="hilos"></svg><div class="etqs izq"></div><div class="etqs der"></div>
    <div class="arriba"><b>Paciente de ejemplo</b>${lista('talla', opTallas)}${lista('material', MATERIALES[S.metodo])}${lista('calzado', CALZADOS)}</div>
    <div class="abajo"><button data-hacer="deshacer">Deshacer</button><button class="agregar" aria-expanded="false">Agregar elemento</button><button class="fuerte" data-nada="Aquí se exportaría el G-code o el STL.">Exportar</button></div>
    <div class="cajon" hidden>${catalogo.map(e => `<button data-elem="${e.id}">${corto[e.id] ?? e.nombre}</button>`).join('')}</div></div>`,
  montar(e) {
    let abierta = 'arcoI';
    const fijas = { I: [['antepieI', .5, .8], ['arcoI', .86, .4], ['copaI', .04, .12]], D: [['antepieD', .5, .8], ['arcoD', .86, .4], ['copaD', .04, .12]] };
    const armar = () => {
      for (const p of ['I', 'D']) {
        const lado = p === 'I' ? 'izq' : 'der', L = [...fijas[p], ...Object.keys(S.el).map(id => [`el:${id}:${p}`, ...POSEL[id]])].map(q => [...q, R ? visor.proyectar(puntoDe(lado, q[1], q[2]))?.y ?? 0 : 0]).sort((a, b) => a[3] - b[3]);
        e.querySelector('.etqs.' + lado).innerHTML = L.map(([k, v, u]) => `<div class="etq ${k === abierta ? 'abierta' : ''}" data-de="${k}" data-u="${u}" data-a="${v}"><button class="et" aria-expanded="${k === abierta}"><span>${k.startsWith('el:') ? corto[k.split(':')[1]] : defDe(k).nombre}</span><b><i data-v="${k}"></i> mm</b></button>
          <div class="aj">${barra(k)}${k.startsWith('arco') ? `<label>Mover ápice ${num('apice' + p)}</label><label>Corrección ${num('arcoMed' + p)}</label>` : ''}${k.startsWith('copa') ? `<label>Alza de talón ${num('alza' + p)}</label>` : ''}${k.startsWith('el:') ? `<button data-elem="${k.split(':')[1]}" class="quitar">Quitar</button>` : ''}</div></div>`).join('');
      }
      pintarValores(); hilos();
    };
    const hilos = () => {
      if (!R || !e.isConnected) return; const r0 = e.getBoundingClientRect(), v0 = lienzo.getBoundingClientRect();
      e.querySelector('.hilos').innerHTML = $$('.etq', e).map(q => {
        const lado = q.closest('.izq') ? 'izq' : 'der', b = q.querySelector('.et').getBoundingClientRect(), p = visor.proyectar(puntoDe(lado, +q.dataset.a, +q.dataset.u)); if (!p) return '';
        const x1 = (lado === 'izq' ? b.right : b.left) - r0.left, y1 = b.top + b.height / 2 - r0.top, x2 = p.x + v0.left - r0.left, y2 = p.y + v0.top - r0.top, si = q.classList.contains('abierta');
        return `<path d="M${x1} ${y1}H${x1 + (lado === 'izq' ? 26 : -26)}L${x2} ${y2}" class="${si ? 'si' : ''}"/><circle cx="${x2}" cy="${y2}" r="${si ? 5 : 3}" class="${si ? 'si' : ''}"/>`;
      }).join('');
    };
    e.addEventListener('click', ev => {
      const t = ev.target.closest('.et'); if (t) { const k = t.parentNode.dataset.de; abierta = abierta === k ? null : k; armar(); e.querySelector(`[data-de="${k}"] .et`)?.focus(); }
      const a = ev.target.closest('.agregar'); if (a) { const c = e.querySelector('.cajon'); c.hidden = !c.hidden; a.setAttribute('aria-expanded', !c.hidden); }
    });
    this.rehacer = armar; this.dibujo = hilos; armar();
  } },
// 2 ---------------------------------------------------------------------------------------------------------------------
{ id: 'pasos', nombre: 'Una pregunta a la vez', idea: 'El programa pregunta y tú respondes. En cada paso se ve solo lo que hace falta para esa decisión.',
  gana: 'Nadie se pierde ni se olvida de un dato; ideal para alguien nuevo.', pierde: 'Para quien ya sabe es más lento que tener todo a la vista.',
  encuadre: 1.15, mini: ['#1838d9', '#fff', '<rect x="0" y="0" width="84" height="90" fill="#1838d9"/><rect x="84" y="0" width="96" height="90" fill="#e8ecff"/><path d="M12 22h52M12 34h36" stroke-width="7"/><path d="M12 56h26v18H12zM44 56h26v18H44z" stroke-width="2"/>'],
  html: () => `<div class="p2"><div class="pregunta"></div><div data-3d></div></div>`,
  montar(e) {
    let paso = 0; const self = this;
    const grande = (k, v, sub = '') => `<button class="op" data-pon="${k}=${v}"><b>${v}</b><span>${sub}</span></button>`;
    const PASOS = [
      ['¿Cómo se va a hacer?', 'Decide los materiales que se pueden elegir y el archivo que sale al final.', () => `<div class="ops">${Object.keys(MATERIALES).map(m => grande('metodo', m, MATERIALES[m].join(', '))).join('')}</div><h3>Material</h3><div class="ops chicas">${MATERIALES[S.metodo].map(m => grande('material', m)).join('')}</div>`, '3d'],
      ['¿Qué talla usa?', 'El largo y los anchos salen del cuadro de tallas.', () => `<div class="tallas">${TALLAS.map(t => `<button data-pon="talla=${t.us}"><b>${t.us}</b><span>EU ${t.eu}</span></button>`).join('')}</div><p class="dato">Plantilla de <b><i data-v="largo"></i> mm</b>, antepié de <b><i data-m="anchoAntepie"></i> mm</b></p>`, 'arriba'],
      ['¿Dónde la va a usar?', 'El zapato define cuánto puede abultar la plantilla.', () => `<div class="ops chicas">${CALZADOS.map(c => grande('calzado', c)).join('')}</div><h3>Volumen</h3><div class="ops">${grande('tipo', 'Delgado', 'Copa 10 mm, antepié 1,5 mm')}${grande('tipo', 'Estándar', 'Copa 14 mm, antepié 2 mm')}</div>`, 'atras'],
      ['¿Cómo es el arco?', 'Empieza por el tipo de pie y afina si hace falta.', () => `<div class="ops">${Object.keys(ARCOS).map(a => grande('tipoArco', a, ARCOS[a] + ' mm de alto')).join('')}</div><h3>Afinar</h3>${[['arco', 'Alto'], ['apice', 'Mover ápice hacia los dedos'], ['arcoMed', 'Corrección del arco medial']].map(([k, t]) => `<label class="fino"><span>${t}</span>${barra(k)}<b><i data-v="${k}"></i> mm</b></label>`).join('')}`, 'lado'],
      ['¿Qué hay que corregir?', 'Marca todo lo que pidió el doctor. Después ajustas la altura.', () => `<div class="ops chicas">${catalogo.map(x => `<button class="op" data-elem="${x.id}"><b>${corto[x.id] ?? x.nombre}</b></button>`).join('')}</div>${Object.keys(S.el).map(id => `<label class="fino"><span>${corto[id]}</span>${barra('el:' + id)}<b><i data-v="el:${id}"></i> mm</b></label>`).join('')}`, '3d'],
      ['Todo listo para fabricar', 'Revisa el resumen. Toca una línea para volver a ese paso.', () => `<div class="resumen">${[[0, 'Se hace en', `${S.metodo}, ${S.material}`], [1, 'Talla', `US ${S.talla}, ${S.largo} mm`], [2, 'Para', `${S.calzado}, volumen ${S.tipo.toLowerCase()}`], [3, 'Arco', `${S.tipoArco}, ${n1(S.arcoI)} mm`], [4, 'Elementos', Object.keys(S.el).map(i => corto[i]).join(', ') || 'ninguno']].map(([i, a, b]) => `<button data-ir="${i}"><span>${a}</span><b>${b}</b></button>`).join('')}</div><button class="sale" data-nada="Aquí se exportaría el archivo para la máquina.">Exportar para ${S.metodo}</button>`, '3d'],
    ];
    const armar = (mueve) => {
      const [t, sub, f, v] = PASOS[paso];
      e.querySelector('.pregunta').innerHTML = `<div class="avance" role="group" aria-label="Pasos">${PASOS.map((p, i) => `<button data-ir="${i}" class="${i < paso ? 'hecho' : i === paso ? 'si' : ''}" aria-label="Paso ${i + 1}: ${p[0]}"></button>`).join('')}</div><div class="cuerpo"><h2>${t}</h2><p>${sub}</p>${f()}</div><div class="nav">${paso ? `<button data-ir="${paso - 1}">Atrás</button>` : '<span></span>'}${paso < PASOS.length - 1 ? `<button class="sig" data-ir="${paso + 1}">Seguir</button>` : ''}</div>`;
      if (mueve) visor.vista(v); pintarValores();
    };
    e.addEventListener('click', ev => { const b = ev.target.closest('[data-ir]'); if (b) { paso = +b.dataset.ir; armar(true); } });
    self.rehacer = () => armar(false); armar(false);
  } },
// 3 ---------------------------------------------------------------------------------------------------------------------
{ id: 'opciones', nombre: 'Elegir entre hechas', idea: 'El programa ya armó varias plantillas para esa talla. Eliges la más parecida a lo que pide el doctor y solo corriges la diferencia.',
  gana: 'El trabajo repetido baja a dos clics; todos los diseñadores parten de lo mismo.', pierde: 'Hay que mantener al día la lista de plantillas base del área.',
  encuadre: 1.2, mini: ['#eef4f1', '#0b5d50', '<path d="M8 10h32v30H8zM46 10h32v30H46zM8 48h32v30H8zM46 48h32v30H46z" stroke-width="2"/><rect x="90" y="0" width="90" height="90" fill="#0b5d50" opacity=".14"/><rect x="46" y="10" width="32" height="30" fill="#0b5d50"/><path d="M100 64h66M100 76h44" stroke-width="5"/>'],
  html: () => `<div class="p3"><div class="izqda"><div class="cab"><h2>Plantillas para US <i data-v="talla"></i></h2>${lista('talla', opTallas)}</div><div class="rejilla"></div></div>
    <div class="dcha"><div data-3d></div><div class="afinar"><h3 class="cual"></h3><div class="perillas">${['arco', 'copa', 'antepie', 'apice'].map(k => `<div><span>${PAR[k].nombre}</span><div class="pm"><button data-mas="${k}=-${k === 'antepie' ? .1 : k === 'apice' ? 1 : .5}" aria-label="Menos">−</button><b data-v="${k}"></b><button data-mas="${k}=${k === 'antepie' ? .1 : k === 'apice' ? 1 : .5}" aria-label="Más">+</button></div></div>`).join('')}</div>
      <div class="pie"><button data-nada="Aquí se abriría la pantalla con todos los parámetros.">Ver todos los ajustes</button><button data-nada="Aquí se guardaría como plantilla base para todos.">Guardar como base</button><button class="fuerte" data-nada="Aquí se exportaría.">Usar y exportar</button></div></div></div></div>`,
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
// 4 ---------------------------------------------------------------------------------------------------------------------
{ id: 'plano', nombre: 'Plano técnico', idea: 'La pantalla es el plano de la plantilla: tres vistas con cotas. Para cambiar una medida se escribe sobre su cota.',
  gana: 'Todas las medidas con su dibujo, y lo que se ve sirve tal cual como hoja del diseño.', pierde: 'La plantilla se ve más chica; pide pantalla grande.',
  encuadre: 1.2, color: [.93, .95, .98], mini: ['#e9f0f7', '#1b4f9c', '<path d="M6 6h168v78H6zM92 6v78M6 46h86M92 56h82" stroke-width="1.5"/><path d="M20 38c20-18 40-18 60-6M16 74c14-12 50-14 66-4" stroke-width="2"/><path d="M112 14v34M106 14h12M106 48h12" stroke-width="1.5"/><path d="M100 64h66M100 74h66" stroke-width="3" opacity=".5"/>'],
  html: () => `<div class="p4"><div class="vista" data-cual="lado"><h3>Perfil interno, izquierdo</h3><div class="hoja"></div></div><div class="vista alta" data-cual="arriba"><h3>Planta</h3><div class="hoja"></div></div><div class="vista" data-cual="atras"><h3>Desde el talón</h3><div class="hoja"></div></div><div class="vista viva"><h3>Conjunto</h3><div data-3d></div></div>
    <div class="cajetin"><div class="t"><span>Paciente</span><b>Paciente de ejemplo</b></div><div><span>Método</span>${lista('metodo', Object.keys(MATERIALES))}</div><div><span>Material</span>${lista('material', MATERIALES[S.metodo])}</div><div><span>Talla</span>${lista('talla', opTallas)}</div><div><span>Calzado</span>${lista('calzado', CALZADOS)}</div><div><span>Margen para pulir</span>${num('margen')}</div>
      <table><thead><tr><th>Correcciones y elementos</th><th>Izq.</th><th>Der.</th></tr></thead><tbody></tbody></table><div class="masel">${lista('nuevo', [['', 'Agregar a la tabla…'], ...catalogo.map(x => [x.id, x.nombre])]).replace('data-k="nuevo"', 'class="nuevo"')}</div><button class="fuerte" data-nada="Aquí se imprimiría el plano y saldría el archivo.">Emitir plano y exportar</button></div></div>`,
  montar(e) {
    const cota = (x, y, k, txt) => `<label class="cota" style="left:${x}px;top:${y}px"><span>${txt}</span>${num(k)}</label>`;
    const dib = () => {
      if (!R) return; const L = S.largo;
      for (const v of $$('.vista[data-cual]', e)) {
        const c = v.dataset.cual, h = v.querySelector('.hoja'), w = h.clientWidth, al = h.clientHeight; if (w < 40) continue;
        const asp = w / al, med = c === 'arriba' ? Math.max(L / 2 * 1.2, 150 / asp) : c === 'lado' ? Math.max(L / 2 * 1.16 / asp, 42) : Math.max(150 / asp, 40);
        SOMBRA = .85; const f = foto(R, c, w, al, med, [.93, .95, .98], c === 'lado' ? 'izq' : null); SOMBRA = .55; const X = a => w / 2 + a * f.esc, Y = b => al / 2 - b * f.esc; let s = '', t = '';
        const ln = (x1, y1, x2, y2) => `<path d="M${x1} ${y1}L${x2} ${y2}" marker-start="url(#fl)" marker-end="url(#fl)"/>`, ref = (x1, y1, x2, y2) => `<path class="ref" d="M${x1} ${y1}L${x2} ${y2}"/>`;
        if (c === 'lado') {
          const y0 = Y(-12), ya = Y(S.arcoI - 12), xa = X(L * .37 - L / 2), yc = Y(S.copaI - 12), xc = X(-L / 2), xp = X(L * .8 - L / 2);
          s = ref(10, y0, w - 10, y0) + ln(xa, y0, xa, ya) + ref(xa, ya, xa, 34) + ln(xc - 12, y0, xc - 12, yc) + ref(xc - 18, yc, xc + 14, yc) + ref(xp, Y(S.antepieI - 12), xp, 34) + ln(xc, y0 + 22, xa, y0 + 22);
          t = cota(xa, 24, 'arcoI', 'Alto de arco') + cota(Math.max(xc + 30, 62), 24, 'copaI', 'Copa') + cota(xp, 24, 'antepieI', 'Antepié') + cota((xc + xa) / 2, y0 + 40, 'apiceI', 'Mover ápice');
        } else if (c === 'arriba') {
          const xl = X(-128), yA = Y(L / 2), yB = Y(-L / 2), ya = Y(L * .7 - L / 2), yt = Y(L * .14 - L / 2), a = M.I.anchoAntepie / 2, b = M.I.anchoTalon / 2;
          s = ln(xl, yA, xl, yB) + ref(xl - 8, yA, X(-62), yA) + ref(xl - 8, yB, X(-62), yB) + ln(X(62 - a), yA - 14, X(62 + a), yA - 14) + ln(X(62 - b), yB + 14, X(62 + b), yB + 14);
          t = cota(Math.max(xl, 60), (yA + yB) / 2, 'largo', 'Largo') + `<span class="cota fija" style="left:${X(62)}px;top:${yA - 26}px">Ancho ${n1(M.I.anchoAntepie)}</span><span class="cota fija" style="left:${X(62)}px;top:${yB + 28}px">Talón ${n1(M.I.anchoTalon)}</span>`;
        } else {
          const y0 = Y(-12); s = ref(10, y0, w - 10, y0) + [['I', -1], ['D', 1]].map(([p, d]) => ln(X(d * 112), y0, X(d * 112), Y(S['copa' + p] - 12)) + ref(X(d * 112), Y(S['copa' + p] - 12), X(d * 92), Y(S['copa' + p] - 12))).join('');
          t = cota(X(-112), 24, 'copaI', 'Copa izq.') + cota(X(112), 24, 'copaD', 'Copa der.') + cota(X(-40), al - 20, 'alzaI', 'Alza izq.') + cota(X(40), al - 20, 'alzaD', 'Alza der.');
        }
        // mientras se escribe en una cota de esta vista no se rehacen las cotas, solo el dibujo
        const dentro = h.contains(document.activeElement), dibu = `<img alt="" src="${f.url}"><svg><defs><marker id="fl" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 1L8 4L0 7z"/></marker></defs>${s}</svg>`;
        if (dentro) { h.querySelector('img').src = f.url; h.querySelector('svg').outerHTML = dibu.slice(dibu.indexOf('<svg>')); } else h.innerHTML = dibu + t;
      }
      pintarValores();
    };
    const tabla = () => { e.querySelector('tbody').innerHTML = [['arcoMed', 'Corrección del arco'], ...Object.keys(S.el).map(id => ['el:' + id + ':', ELEM[id].nombre, id])].map(([k, t, id]) => `<tr><td>${t}${id ? ` <button data-elem="${id}" aria-label="Quitar ${t}">×</button>` : ''}</td><td>${num(k + 'I')}</td><td>${num(k + 'D')}</td></tr>`).join(''); const m = e.querySelector('[data-k=material]'); m.innerHTML = MATERIALES[S.metodo].map(x => `<option>${x}</option>`).join(''); pintarValores(); };
    e.querySelector('.nuevo').addEventListener('change', ev => { const id = ev.target.value; ev.target.value = ''; if (id && !S.el[id]) alternar(id); });
    this.al = dib; this.alSalir = dib; this.rehacer = tabla; tabla(); const ro = new ResizeObserver(dib); ro.observe(e); limpiar.push(() => ro.disconnect());
  } },
// 5 ---------------------------------------------------------------------------------------------------------------------
{ id: 'orden', nombre: 'Se lo dices', idea: 'Una sola línea para escribir: "arco 22", "oliva 4 izq", "talla 10". El programa entiende y lo hace.',
  gana: 'Lo más rápido para un experto: no se suelta el teclado. Se puede pegar la indicación del doctor.', pierde: 'Hay que aprender las palabras; por eso sugiere mientras escribes.',
  encuadre: 1.02, color: [.9, .91, .93], mini: ['#13233a', '#ffc15e', '<rect width="180" height="90" fill="#13233a"/><path d="M28 64h124" stroke-width="14" stroke="#fff" opacity=".16"/><path d="M36 64h46" stroke-width="4"/><path d="M36 46h70M36 34h52" stroke-width="3" stroke="#fff" opacity=".5"/>'],
  html: () => `<div class="p5"><div data-3d></div><div class="hecho" aria-live="polite"></div><dl class="ahora"></dl><div class="consola"><ul class="sug" role="listbox"></ul><input class="linea" type="text" autocomplete="off" spellcheck="false" placeholder="Escribe un cambio, por ejemplo: arco 22, oliva 5 izq" aria-label="Escribir un cambio"><p>Enter lo aplica. Varios cambios se separan con coma. "deshacer" vuelve atrás.</p></div></div>`,
  montar(e) {
    const inp = e.querySelector('.linea'), sug = e.querySelector('.sug'), reg = []; let iS = 0;
    const llano = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const DIC = [['arco', 'arco', 'Alto de arco'], ['copa', 'copa', 'Copa'], ['antepie', 'antepie', 'Antepié'], ['apice', 'apice', 'Mover ápice'], ['correccion', 'arcoMed', 'Corrección del arco'], ['alza', 'alza', 'Alza de talón'], ['largo', 'largo', 'Largo'], ['margen', 'margen', 'Margen para pulir'], ['talla', 'talla', 'Talla US'], ...catalogo.map(x => [llano(corto[x.id] ?? x.nombre), 'el:' + x.id, corto[x.id] ?? x.nombre])];
    const entender = t => {
      const q = llano(t.trim()).replace(/(\d),(\d)/g, '$1.$2'); if (!q) return null;
      if (/^deshacer/.test(q)) return { hacer: deshacer, dice: 'Deshecho' };
      const vis = q.match(/^vista (3d|arriba|abajo|lado|atras)/); if (vis) return { hacer: () => visor.vista(vis[1]), dice: 'Vista ' + vis[1] };
      for (const a of Object.keys(ARCOS)) if (q === 'pie ' + llano(a) || q === 'arco ' + llano(a)) return { hacer: () => cambiar('tipoArco', a), dice: `Arco ${a.toLowerCase()}, ${ARCOS[a]} mm` };
      const quita = /^(quitar|sin) /.test(q), r = q.replace(/^(quitar|sin) /, ''), exacto = DIC.filter(x => r.startsWith(x[0])).sort((a, b) => b[0].length - a[0].length)[0], nom = exacto?.[0] ?? r.match(/^[a-z.º ]+?(?= *[-\d]| (izq|der)|$)/)?.[0].trim(); if (!nom) return null;
      const d = exacto ?? DIC.find(x => x[0].startsWith(nom)) ?? DIC.find(x => x[0].includes(nom)); if (!d) return null;
      const v = (exacto ? r.slice(nom.length) : r).match(/-?\d+(\.\d+)?/)?.[0], pie = /\bizq/.test(r) ? 'I' : /\bder/.test(r) ? 'D' : '';
      if (d[1].startsWith('el:')) { const id = d[1].slice(3); if (quita) return S.el[id] ? { hacer: () => alternar(id), dice: 'Sin ' + d[2].toLowerCase() } : null; const val = v ?? ELEM[id].alto; return { hacer: () => { if (pie && !S.el[id]) S.el[id] = { I: 0, D: 0 }; cambiar(d[1] + (pie ? ':' + pie : ''), +val); }, dice: `${d[2]} ${n1(+val)} mm${pie ? (pie === 'I' ? ', izquierdo' : ', derecho') : ''}` }; }
      if (v == null) return null;
      if (d[1] === 'talla') return TALLAS.some(x => x.us === v) ? { hacer: () => cambiar('talla', v), dice: `Talla US ${v}` } : null;
      const def = PAR[d[1]], fuera = +v < def.min || +v > def.max;
      return { hacer: () => cambiar(d[1] + (pie && !def.uno ? pie : ''), +v), dice: `${d[2]} ${n1(lim(+v, def.min, def.max))} mm${pie ? (pie === 'I' ? ', izquierdo' : ', derecho') : ''}${fuera ? ` (el límite es de ${n1(def.min)} a ${n1(def.max)})` : ''}` };
    };
    const sugerir = () => {
      const ult = llano(inp.value.split(/,(?!\d)/).pop().trim()).replace(/ *-?\d.*$/, '');
      const L = (ult ? DIC.filter(d => d[0].includes(ult)) : DIC.slice(0, 6)).slice(0, 6); iS = lim(iS, 0, Math.max(L.length - 1, 0));
      sug.innerHTML = L.map((d, i) => `<li role="option" aria-selected="${i === iS}" data-p="${d[0]}"><b>${d[2]}</b><span>${d[1] === 'talla' ? 'ahora US ' + S.talla : get(d[1]) ? 'ahora ' + n1(get(d[1])) + ' mm' : 'sin poner'}</span></li>`).join('');
    };
    const pintar = () => {
      e.querySelector('.hecho').innerHTML = reg.slice(-6).map(r => `<div class="${r.mal ? 'mal' : ''}">${r.t}</div>`).join('');
      const f = k => S[k + 'I'] === S[k + 'D'] ? n1(S[k + 'I']) : `${n1(S[k + 'I'])} / ${n1(S[k + 'D'])}`;
      e.querySelector('.ahora').innerHTML = [['Talla', `US ${S.talla}`], ['Largo', n1(S.largo)], ['Copa', f('copa')], ['Arco', f('arco')], ['Antepié', f('antepie')], ...(S.apiceI || S.apiceD ? [['Ápice', f('apice')]] : []), ...(S.alzaI || S.alzaD ? [['Alza', f('alza')]] : []), ...(S.margen ? [['Margen', n1(S.margen)]] : []), ...Object.entries(S.el).map(([id, x]) => [corto[id], x.I === x.D ? n1(x.I) : `${n1(x.I)} / ${n1(x.D)}`])].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
    };
    inp.addEventListener('input', () => { iS = 0; sugerir(); });
    inp.addEventListener('keydown', ev => {
      const L = $$('li', sug);
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); iS = (iS + (ev.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length; sugerir(); }
      if (ev.key === 'Tab' && L[iS] && inp.value) { ev.preventDefault(); completar(L[iS].dataset.p); }
      if (ev.key === 'Enter') { for (const t of inp.value.split(/,(?!\d)/).filter(x => x.trim())) { const r = entender(t); if (r) { tRec = 0; r.hacer(); reg.push({ t: r.dice }); } else reg.push({ t: `No entendí "${t.trim().replace(/[<>&]/g, '')}". Prueba con un nombre y un número.`, mal: true }); } inp.value = ''; pintar(); sugerir(); }
    });
    const completar = p => { const a = inp.value.split(/,(?!\d)/); a[a.length - 1] = (a.length > 1 ? ' ' : '') + p + ' '; inp.value = a.join(','); inp.focus(); sugerir(); };
    sug.addEventListener('mousedown', ev => { const l = ev.target.closest('li'); if (l) { ev.preventDefault(); completar(l.dataset.p); } });
    this.rehacer = pintar; this.antes = pintar; pintar(); sugerir(); inp.focus({ preventScroll: true });
  } },
// 6 ---------------------------------------------------------------------------------------------------------------------
{ id: 'frase', nombre: 'Se lee como una receta', idea: 'El diseño es un texto que se lee de corrido. Lo subrayado se toca y se cambia.',
  gana: 'Se revisa leyéndolo, y lo que no se usa no aparece. Cualquiera del taller entiende el pedido.', pierde: 'Comparar números entre sí es más difícil que en una tabla.',
  encuadre: 1.12, mini: ['#e3efe6', '#17402a', '<path d="M10 18h30M46 18h40M10 34h20M36 34h50M10 50h44M60 50h22M10 66h34" stroke-width="5"/><path d="M46 24h40M60 56h22" stroke-width="2"/><path d="M118 16c14-10 30 0 26 18-2 14-4 20-2 32 0 12-18 12-20 0-2-16-12-38-4-50z" opacity=".3"/>'],
  html: () => `<div class="p6"><div class="texto"></div><div data-3d></div></div>`,
  montar(e) {
    const self = this; let dif = false;
    const ni = k => dif ? `${num(k + 'I')} mm en el izquierdo y ${num(k + 'D')} mm en el derecho` : `${num(k)} mm`;
    const armar = () => {
      e.querySelector('.texto').innerHTML = `<p class="grande">Una plantilla de ${lista('metodo', Object.keys(MATERIALES))} en ${lista('material', MATERIALES[S.metodo])}, talla ${lista('talla', opTallas)}, para usar con ${lista('calzado', CALZADOS.map(c => [c, c.toLowerCase()]))}.</p>
        <p>Es de tipo ${lista('tipo', Object.keys(TIPOS).map(c => [c, c.toLowerCase()]))}: la copa sube ${ni('copa')} y el antepié tiene ${ni('antepie')} de espesor.</p>
        <p>El arco es ${lista('tipoArco', [...Object.keys(ARCOS).map(c => [c, c.toLowerCase()]), ...(S.tipoArco === 'A mano' ? [['A mano', 'a medida']] : [])])}, de ${ni('arco')}${S.apiceI || S.apiceD ? `, con la cima movida ${ni('apice')}` : ''}${S.alzaI || S.alzaD ? `. El talón lleva un alza de ${ni('alza')}` : ''}.</p>
        ${Object.keys(S.el).length ? `<p>Lleva ${Object.keys(S.el).map((id, i, a) => `${i ? (i === a.length - 1 ? ' y ' : ', ') : ''}<span class="cosa">${corto[id].replace(/^./, c => c.toLowerCase())} de ${num('el:' + id)} mm<button data-elem="${id}" aria-label="Quitar ${corto[id]}">×</button></span>`).join('')}.</p>` : ''}
        ${S.margen ? `<p>Se deja un margen de ${num('margen')} mm para pulir.</p>` : ''}
        <div class="sumar"><span>También puede llevar</span>${[!S.margen && ['margen', 5, 'margen para pulir'], !(S.apiceI || S.apiceD) && ['apice', 5, 'cima del arco movida'], !(S.alzaI || S.alzaD) && ['alza', 3, 'alza de talón']].filter(Boolean).map(([k, v, t]) => `<button data-mas="${k}=${v}">${t}</button>`).join('')}${catalogo.filter(x => !S.el[x.id]).map(x => `<button data-elem="${x.id}">${(corto[x.id] ?? x.nombre).toLowerCase()}</button>`).join('')}</div>
        <div class="pie"><label><input type="checkbox" class="dif" ${dif ? 'checked' : ''}> Cada pie con sus medidas</label><button data-hacer="deshacer">Deshacer</button><button class="fuerte" data-nada="Aquí se exportaría.">Exportar</button></div>`;
      pintarValores();
    };
    let forma = ''; const huella = () => JSON.stringify([S.metodo, S.tipoArco === 'A mano', !!S.margen, !!(S.apiceI || S.apiceD), !!(S.alzaI || S.alzaD), Object.keys(S.el)]);
    e.addEventListener('change', ev => { if (ev.target.matches('.dif')) { dif = ev.target.checked; armar(); } });
    self.rehacer = armar; self.al = () => { const h = huella(); if (h !== forma && !e.contains(document.activeElement?.closest?.('input[type=number]'))) { forma = h; armar(); } }; forma = huella(); armar();
  } },
// 7 ---------------------------------------------------------------------------------------------------------------------
{ id: 'espejo', nombre: 'Un lado para cada pie', idea: 'La pantalla está partida como el cuerpo: lo del pie izquierdo a la izquierda, lo del derecho a la derecha. Una cadena en el medio los une o los separa.',
  gana: 'Se acaba la duda de qué pie se está cambiando; las diferencias saltan a la vista.', pierde: 'Si los dos pies son iguales, se ve todo repetido.',
  encuadre: 1.12, vista: 'arriba', mini: ['#fff', '#333', '<rect width="54" height="90" fill="#ffe3d6"/><rect x="126" width="54" height="90" fill="#d8e8fb"/><path d="M10 18h34M10 36h34M10 54h34M136 18h34M136 36h34M136 54h34" stroke-width="5"/><path d="M68 20c8-8 18-2 16 12-2 10-4 16-2 28 0 8-12 8-12 0-2-12-8-30-2-40zM112 20c-8-8-18-2-16 12 2 10 4 16 2 28 0 8 12 8 12 0 2-12 8-30 2-40z" opacity=".3"/>'],
  html: () => `<div class="p7"><div class="lado i"><h2>Izquierdo</h2><div class="filas"></div></div><div class="centro"><div class="comun">${lista('material', MATERIALES[S.metodo])}${lista('talla', opTallas)}${lista('calzado', CALZADOS)}</div><div data-3d></div><div class="bajo"><button class="copiar" data-c="ID">Copiar izquierdo al derecho</button><div class="vs"><button data-vista="arriba">Arriba</button><button data-vista="3d">3D</button><button data-vista="atras">Talón</button></div><button class="copiar" data-c="DI">Copiar derecho al izquierdo</button></div><div class="exp"><button class="fuerte" data-nada="Aquí se exportaría el par.">Exportar el par</button></div></div><div class="lado d"><h2>Derecho</h2><div class="filas"></div></div></div>`,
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
// 8 ---------------------------------------------------------------------------------------------------------------------
{ id: 'anillo', nombre: 'Anillo donde tocas', idea: 'Tocas una parte de la plantilla y se abre un anillo ahí mismo, solo con lo que se puede cambiar en esa parte.',
  gana: 'La mano no viaja al panel: muy buena con tablet, lápiz o pantalla táctil.', pierde: 'Lo que no se ve hay que descubrirlo tocando.',
  encuadre: .84, color: [.96, .95, .93], mini: ['#d5dadd', '#23282c', '<rect width="180" height="90" fill="#d5dadd"/><path d="M60 20c14-10 32 0 28 18-2 14-4 20-2 32 0 12-20 12-22 0-2-16-12-38-4-50z" fill="#fff" stroke="none"/><circle cx="92" cy="46" r="26" stroke-width="13" opacity=".85"/><path d="M92 10v24M60 60l18-8M124 60l-18-8" stroke="#d5dadd" stroke-width="3"/>'],
  html: () => `<div class="p8"><div data-3d></div><svg class="anillo" viewBox="-170 -170 340 340"></svg><div class="guia">Toca otra parte de la plantilla. La rueda del ratón sobre el anillo cambia el valor.</div><div class="esq a"><b>Paciente de ejemplo</b>${lista('talla', opTallas)}${lista('material', MATERIALES[S.metodo])}</div><div class="esq b"><button data-hacer="deshacer">Deshacer</button><button class="fuerte" data-nada="Aquí se exportaría.">Exportar</button></div></div>`,
  montar(e) {
    const ZON = { talon: ['Talón', ['copa', 'alza', 'el:cuna_int_retropie', 'el:cuna_ext_retropie', 'el:descarga_talon']], arco: ['Arco', ['arco', 'apice', 'arcoMed', 'el:arco_lateral', 'el:cuna_antisupinacion']], meta: ['Metatarsos', ['el:oliva', 'el:barra_metatarsal', 'el:descarga_1mtt', 'el:descarga_5mtt', 'antepie']], punta: ['Antepié', ['antepie', 'largo', 'margen', 'el:cuna_int_antepie', 'el:cuna_ext_antepie']] };
    let z = 'arco', pie = 'izq', v = [.7, .4], i = 0, abierto = true; const an = e.querySelector('.anillo');
    const pol = (r, a) => [r * Math.cos(a), r * Math.sin(a)].map(x => x.toFixed(1)).join(' ');
    const armar = () => {
      const L = ZON[z][1], n = L.length, paso = 2 * Math.PI / n, gap = .025;
      an.innerHTML = L.map((k, q) => {
        const a0 = -Math.PI / 2 + (q - .5) * paso + gap, a1 = a0 + paso - 2 * gap, am = (a0 + a1) / 2, [tx, ty] = pol(117, am).split(' '), nom = (corto[k.slice(3)] ?? PAR[k]?.nombre).replace('Corrección del arco', 'Corrección'), val = get(k), pl = nom.split(' '), corte = pl.length > 1 && nom.length > 9 ? [pl.slice(0, Math.ceil(pl.length / 2)).join(' '), pl.slice(Math.ceil(pl.length / 2)).join(' ')] : [nom];
        return `<g class="s ${q === i ? 'si' : ''}" data-q="${q}" tabindex="0" role="button" aria-label="${nom}: ${n1(val)} mm"><path d="M${pol(74, a0)}L${pol(162, a0)}A162 162 0 0 1 ${pol(162, a1)}L${pol(74, a1)}A74 74 0 0 0 ${pol(74, a0)}z"/><text x="${tx}" y="${+ty - (corte.length > 1 ? 13 : 6)}">${corte.map((c, j) => `<tspan x="${tx}" dy="${j ? 15 : 0}">${c}</tspan>`).join('')}<tspan class="val" x="${tx}" dy="19">${val ? n1(val) : k.startsWith('el:') ? 'poner' : '0'}</tspan></text></g>`;
      }).join('') + `<circle r="66" class="nucleo"/><text class="zona" y="-34">${ZON[z][0]}</text><text class="num" y="12">${n1(get(L[i]))}</text><g class="pm" data-d="-1" role="button" tabindex="0" aria-label="Menos"><circle cx="-24" cy="38" r="16"/><path d="M-30 38h12"/></g><g class="pm" data-d="1" role="button" tabindex="0" aria-label="Más"><circle cx="24" cy="38" r="16"/><path d="M18 38h12M24 32v12"/></g>`;
      ubicar();
    };
    const ubicar = () => { if (!R) return; const p = visor.proyectar(puntoDe(pie, ...v)), a = e.getBoundingClientRect(), c = lienzo.getBoundingClientRect(); if (!p) return; an.style.display = abierto ? '' : 'none'; an.style.left = lim(p.x + c.left - a.left, 180, a.width - 180) + 'px'; an.style.top = lim(p.y + c.top - a.top, 180, a.height - 180) + 'px'; };
    const mover = d => { const k = ZON[z][1][i], def = defDe(k); cambiar(k, get(k) + d * (k === 'largo' ? 1 : def.paso)); armar(); };
    const tocar = (px, py) => {
      const { o, d } = visor.rayo(px, py), t = (8 - o[2]) / d[2], x = o[0] + t * d[0], y = o[1] + t * d[1], u = y / S.largo, lado = x < 0 ? 'izq' : 'der', lx = Math.abs(x) - 62;
      if (u < -.03 || u > 1.03 || Math.abs(lx) > 52) { abierto = false; ubicar(); return; }
      abierto = true; pie = lado; z = u < .28 ? 'talon' : u < .56 ? 'arco' : u < .77 ? 'meta' : 'punta'; i = 0; v = [lim(.5 - lx / 90, .1, .9), lim(u, .03, .97)]; armar();
    };
    let dx, dy; const ab = ev => { dx = ev.clientX; dy = ev.clientY; }, ar = ev => { if (ev.button === 0 && Math.hypot(ev.clientX - dx, ev.clientY - dy) < 4) { const r = lienzo.getBoundingClientRect(); tocar(ev.clientX - r.left, ev.clientY - r.top); } };
    lienzo.addEventListener('pointerdown', ab); lienzo.addEventListener('pointerup', ar); limpiar.push(() => { lienzo.removeEventListener('pointerdown', ab); lienzo.removeEventListener('pointerup', ar); });
    const act = t => { const s = t.closest('.s'), p = t.closest('.pm'); if (s) { i = +s.dataset.q; const k = ZON[z][1][i]; if (k.startsWith('el:') && !S.el[k.slice(3)]) alternar(k.slice(3)); armar(); } if (p) mover(+p.dataset.d); };
    an.addEventListener('click', ev => act(ev.target)); an.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); act(ev.target); } });
    an.addEventListener('wheel', ev => { ev.preventDefault(); mover(ev.deltaY < 0 ? 1 : -1); }, { passive: false });
    this.dibujo = ubicar; this.rehacer = armar; armar();
  } },
// 9 ---------------------------------------------------------------------------------------------------------------------
{ id: 'tiempo', nombre: 'Línea de construcción', idea: 'Abajo se ve cómo se fue armando la plantilla, paso por paso. Arrastras el marcador para volver atrás, y cada paso se edita o se apaga.',
  gana: 'Se ve qué hizo cada cambio; se prueba "¿y sin la cuña?" con un clic.', pierde: 'Es una forma nueva de pensar; hay que acostumbrarse.',
  encuadre: .98, mini: ['#f1f1ee', '#3a3a36', '<rect width="180" height="90" fill="#f1f1ee"/><rect x="10" y="62" width="24" height="16" fill="#7a7a72" stroke="none"/><rect x="37" y="62" width="24" height="16" fill="#d08700" stroke="none"/><rect x="64" y="62" width="24" height="16" fill="#d08700" stroke="none"/><rect x="91" y="62" width="24" height="16" fill="#5e5ce6" stroke="none"/><rect x="118" y="62" width="24" height="16" fill="#5e5ce6" opacity=".35" stroke="none"/><path d="M116.5 54v30" stroke="#d11" stroke-width="3"/>'],
  html: () => `<div class="p9"><div data-3d></div><div class="edit"></div><div class="linea"><div class="pista"></div><div class="pie"><button class="play">Ver cómo se arma</button><span class="cuenta"></span><button data-hacer="deshacer">Deshacer</button><button class="fuerte" data-nada="Aquí se exportaría.">Exportar</button></div></div></div>`,
  montar(e) {
    const self = this, apag = new Set(); let cab = 99, sel = 'arco', reloj;
    const PS = () => [['talla', 'Talla', 'base', ['largo']], ['copa', 'Copa', 'forma', ['copa']], ['antepie', 'Antepié', 'forma', ['antepie']], ['arco', 'Arco', 'forma', ['arco', 'apice', 'arcoMed']], ...Object.keys(S.el).map(id => ['el:' + id, corto[id], ELEM[id].baja ? 'baja' : 'elem', ['el:' + id]]), ['alza', 'Alza', 'forma', ['alza']], ['margen', 'Margen', 'fin', ['margen']]];
    const vive = i => i < cab && !apag.has(PS()[i][0]);
    self.estado = s0 => { const s = copia(s0), L = PS(); L.forEach(([k], i) => { if (vive(i)) return; if (k === 'copa') s.copaI = s.copaD = 4; if (k === 'antepie') s.antepieI = s.antepieD = 2; if (k === 'arco') { s.arcoI = s.arcoD = 4; s.apiceI = s.apiceD = s.arcoMedI = s.arcoMedD = 0; } if (k.startsWith('el:')) delete s.el[k.slice(3)]; if (k === 'alza') s.alzaI = s.alzaD = 0; if (k === 'margen') s.margen = 0; }); return s; };
    const armar = () => {
      const L = PS(); cab = Math.min(cab, L.length);
      e.querySelector('.pista').innerHTML = L.map(([k, t, c], i) => `<button class="paso ${c} ${k === sel ? 'sel' : ''} ${vive(i) ? '' : 'no'}" data-i="${i}" data-s="${k}" aria-pressed="${k === sel}"><b>${t}</b><span>${k === 'talla' ? 'US ' + S.talla : n1(get(k)) + ' mm'}</span></button>`).join('') + `<button class="mas" title="Agregar un paso">+</button><input class="cab" type="range" min="1" max="${L.length}" value="${cab}" aria-label="Hasta qué paso se muestra" style="--n:${L.length}">`;
      const pista = e.querySelector('.pista'), ult = pista.querySelectorAll('.paso')[cab - 1]; pista.style.setProperty('--x', ult.offsetLeft + ult.offsetWidth + 2 + 'px');
      e.querySelector('.cuenta').textContent = cab < L.length ? `Se muestra hasta "${L[cab - 1][1]}" (${cab} de ${L.length})` : `${L.length} pasos`;
      const p = L.find(x => x[0] === sel) ?? L[3]; sel = p[0];
      e.querySelector('.edit').innerHTML = sel === 'nuevo' ? '' : `<h3>${p[1]}</h3>${sel === 'talla' ? lista('talla', opTallas) : p[3].map(k => `<label><span>${defDe(k).nombre}</span>${barra(k)}${num(k)}</label>`).join('')}${sel === 'arco' ? `<div class="seg">${Object.keys(ARCOS).map(a => `<button data-pon="tipoArco=${a}">${a}</button>`).join('')}</div>` : ''}<div class="acc">${sel !== 'talla' ? `<button class="apagar">${apag.has(sel) ? 'Encender este paso' : 'Apagar este paso'}</button>` : ''}${sel.startsWith('el:') ? `<button data-elem="${sel.slice(3)}">Borrar</button>` : ''}</div>`;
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
    limpiar.push(() => clearInterval(reloj)); self.rehacer = armar; self.antes = () => $$('.paso', e).forEach(b => { const k = b.dataset.s; b.querySelector('span').textContent = k === 'talla' ? 'US ' + S.talla : n1(get(k)) + ' mm'; }); armar();
  } },
// 10 --------------------------------------------------------------------------------------------------------------------
{ id: 'consola', nombre: 'Consola', idea: 'Como una mesa de sonido: todas las medidas a la vista, una palanca por pie. La posición de la palanca dice el valor antes de leerlo.',
  gana: 'Nada escondido y todo en el mismo sitio siempre; la mano aprende dónde está cada cosa.', pierde: 'Es la más cargada: menos espacio para el 3D.',
  encuadre: .95, color: [.93, .92, .9], mini: ['#2b2d31', '#ff8a3d', '<rect width="180" height="90" fill="#2b2d31"/><path d="M14 46v36M28 46v36M50 46v36M64 46v36M86 46v36M100 46v36M122 46v36M136 46v36M158 46v36" stroke="#111" stroke-width="3"/><path d="M9 58h10M23 62h10M45 70h10M59 70h10M81 54h10M95 54h10M117 74h10M131 66h10M153 60h10" stroke-width="5"/><rect x="10" y="8" width="160" height="28" fill="#e9e9e6" stroke="none"/>'],
  html: () => `<div class="p10"><div class="alto"><div class="lcd"><span class="q"></span><b class="nv"></b><small class="lr"></small></div><div data-3d></div><div class="memo"><h3>Memorias</h3>${['A', 'B', 'C', 'D'].map(m => `<button data-mem="${m}">${m}</button>`).join('')}<p>Clic largo guarda. Clic corto trae.</p>${lista('talla', opTallas)}${lista('material', MATERIALES[S.metodo])}<button class="fuerte" data-nada="Aquí se exportaría.">Exportar</button></div></div><div class="mesa"></div></div>`,
  montar(e) {
    const mem = { A: copia(INICIO), B: (() => { const s = copia(INICIO); poner('tipo', 'Delgado', s); s.el = {}; return s; })(), C: (() => { const s = copia(INICIO); poner('tipoArco', 'Cavo', s); s.el = { barra_metatarsal: { I: 3, D: 3 } }; return s; })() };
    const PALANCAS = ['copa', 'arco', 'apice', 'arcoMed', 'antepie', 'alza'];
    const armar = () => {
      e.querySelector('.mesa').innerHTML = PALANCAS.map(k => canal(k, PAR[k].nombre, '')).join('') + Object.keys(S.el).map(id => canal('el:' + id + ':', corto[id], ELEM[id].baja ? 'baja' : 'elem', id)).join('') + `<div class="mas"><span>Agregar canal</span>${catalogo.filter(x => !S.el[x.id]).map(x => `<button data-elem="${x.id}">${corto[x.id] ?? x.nombre}</button>`).join('')}</div>`;
      lcd(); pintarValores();
    };
    const canal = (k, t, c, id) => `<div class="canal ${c}"><h4>${t}</h4><div class="pal">${['I', 'D'].map(p => `<div><input type="number" data-k="${k + p}" step="${defDe(k + p).paso}" aria-label="${t}, ${p === 'I' ? 'izquierdo' : 'derecho'}">${barra(k + p, 'class="v"')}<i>${p}</i></div>`).join('')}</div>${id ? `<button data-elem="${id}" class="off">Quitar</button>` : `<button class="cero" data-cero="${k}">Volver</button>`}</div>`;
    const lcd = () => { const k = ultimoK.replace(/(:)?[ID]$/, (m, a) => a ?? ''), b = k.replace(/:$/, ''), el = b.startsWith('el:'); if (el && !S.el[b.slice(3)] || !defDe(b)) { ultimoK = 'arco'; return lcd(); }
      const u = PAR[b]?.uno, i = u ? get(b) : get(el ? b + ':I' : b + 'I'), d = u ? i : get(el ? b + ':D' : b + 'D'); e.querySelector('.q').textContent = el ? corto[b.slice(3)] : PAR[b].nombre; e.querySelector('.nv').textContent = i === d ? n1(i) : `${n1(i)} | ${n1(d)}`; e.querySelector('.lr').textContent = i === d ? 'mm, los dos pies' : 'mm, izquierdo y derecho'; };
    let t0 = 0; e.addEventListener('pointerdown', ev => { if (ev.target.closest('[data-mem]')) t0 = Date.now(); });
    e.addEventListener('click', ev => {
      const m = ev.target.closest('[data-mem]'); if (m) { const q = m.dataset.mem; if (t0 && Date.now() - t0 > 500 || !mem[q]) { mem[q] = copia(S); aviso(`Guardado en la memoria ${q}.`); } else { previos.push(copia(S)); S = copia(mem[q]); refrescar(); armar(); aviso(`Memoria ${q}.`); } t0 = 0; }
      const c = ev.target.closest('[data-cero]'); if (c) { const k = c.dataset.cero; cambiar(k + 'I', INICIO[k + 'I']); cambiar(k + 'D', INICIO[k + 'D']); }
    });
    this.rehacer = armar; this.antes = lcd; armar();
  } },
];

// ---------- Galería ----------
const barraG = $('#galeria');
$('#chips').innerHTML = PROPUESTAS.map((p, i) => `<button data-n="${i}" title="${p.nombre}" aria-label="Propuesta ${i + 1}: ${p.nombre}">${i + 1}</button>`).join('');
$('#todas').innerHTML = `<div class="intro"><h1>10 maneras de ver la pantalla de diseño</h1><p>Entra a cada una y úsala: los valores cambian la plantilla de verdad. Con las flechas del teclado pasas a la siguiente. También se pueden mezclar ideas de varias.</p></div><ol>${PROPUESTAS.map((p, i) => `<li><button data-n="${i}"><svg viewBox="0 0 180 90" style="background:${p.mini[0]};stroke:${p.mini[1]};fill:${p.mini[1]}" aria-hidden="true"><g fill="none">${p.mini[2].replace(/opacity="\.(25|3)"/g, `opacity=".$1" fill="${p.mini[1]}" stroke="none"`)}</g></svg><h2>${i + 1}. ${p.nombre}</h2></button><p>${p.idea}</p><p><b>A favor:</b> ${p.gana}</p><p><b>En contra:</b> ${p.pierde}</p></li>`).join('')}</ol>`;
function abrir(i) {
  limpiar.forEach(f => f()); limpiar = [];
  if (actual) for (const k of ['rehacer', 'al', 'alSalir', 'antes', 'dibujo', 'estado']) delete actual[k];
  actual = null; document.body.append(lienzo); $('#escena').innerHTML = '';
  const gal = i == null; $('#todas').hidden = !gal; $('#escena').hidden = gal; barraG.classList.toggle('en', !gal); lienzo.style.display = gal ? 'none' : '';
  $$('#chips button').forEach((b, k) => b.setAttribute('aria-current', k === i));
  if (gal) { $('#nom').textContent = ''; history.replaceState(null, '', location.pathname); return; }
  i = (i + PROPUESTAS.length) % PROPUESTAS.length; const p = PROPUESTAS[i];
  $$('#chips button').forEach((b, k) => b.setAttribute('aria-current', k === i));
  history.replaceState(null, '', '#' + (i + 1)); $('#nom').innerHTML = `<b>${p.nombre}</b> <span>${p.idea}</span>`; document.title = `${i + 1}. ${p.nombre} · Propuestas`;
  S = copia(INICIO); previos = []; tRec = 0; ultimoK = 'arco'; n = i; COLOR_EL = [.37, .36, .9];
  actual = p; const e = $('#escena'); e.innerHTML = p.html(); e.querySelector('[data-3d]').append(lienzo);
  const s = p.estado; delete p.estado; generarYa(true); if (s) p.estado = s;
  p.montar(e.firstElementChild); generarYa(); p.al?.();
}
let n = null;
visor.alDibujar(() => actual?.dibujo?.());
document.addEventListener('click', ev => { const b = ev.target.closest('[data-n]'); if (b) abrir(+b.dataset.n); if (ev.target.closest('#verTodas')) abrir(n = null); if (ev.target.closest('#ant')) abrir((n ?? 0) - 1); if (ev.target.closest('#sig')) abrir(n == null ? 0 : n + 1); });
document.addEventListener('keydown', ev => { if (ev.target.closest('input, select, textarea, .anillo')) return; if (ev.key === 'ArrowRight') abrir(n == null ? 0 : n + 1); if (ev.key === 'ArrowLeft' && n != null) abrir(n - 1); if (ev.key === 'Escape' && !$('#escena').hidden) abrir(n = null); });
let tR; addEventListener('resize', () => { clearTimeout(tR); tR = setTimeout(() => { if (actual && R) { visor.encuadrar(cajaDe(R, actual.encuadre ?? 1.1, lienzo.clientWidth / lienzo.clientHeight)); actual.al?.(); } }, 120); });
$('#cargando').remove();
const h = parseInt(location.hash.slice(1)); abrir(h >= 1 && h <= PROPUESTAS.length ? h - 1 : null);
window.maqueta = { abrir, get S() { return S; } };
