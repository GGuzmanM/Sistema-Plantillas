// Maquetas de la ficha del doctor (28/12/2026). Mismos datos que app/orden.html; acá no se guarda nada.
import { pdfMaqueta } from './maqueta_pdf.js';
import { crearDibujo, TEXTURAS } from './dibujo_elementos.js';
const CALZADOS = ['Deportivas', 'Urbanas', 'Zapatos', 'Mocasines', 'Tacos', 'Chimpunes', 'Sandalias', 'Crocs', 'Birkenstock', 'Botas', 'Botines'];
const MATERIALES = [['EVA', ['Relax S20', 'Protection S40', 'Dynamic S50']], ['Impresión 3D', ['Class TPU', 'Glam TPU', '3D']], ['Otros', ['Class', 'Glam', 'Motion', 'Impulse', 'UCBL', 'Control II', 'MIX']]];
// forma en el dibujo: [tipo, frente, largo, ancho, centro] en partes del pie (0 = borde de afuera, 1 = borde de adentro)
const EL = [
  { id: 'barra', n: 'Barra metatarsal', z: 'Antepié', mm: 3, f: [['r', .7, .09, .66, .5]] }, { id: 'oliva', n: 'Oliva (pad metatarsal)', z: 'Antepié', mm: 4, f: [['e', .69, .17, .32, .52]] },
  { id: 'cia', n: 'Cuña interna de antepié', z: 'Antepié', mm: 3, f: [['r', .8, .26, .34, .85]] }, { id: 'cea', n: 'Cuña externa de antepié', z: 'Antepié', mm: 3, f: [['r', .78, .26, .34, .15]] },
  // un renglón para los metatarsos y otro para los dedos; cuáles se elige adentro, por número (Ernesto 28/12: "se abultaría toda la información")
  { id: 'dm', n: 'Descarga de metatarsos', z: 'Antepié', d: 1, rell: 1, cu: 1 }, { id: 'dd', n: 'Descarga de dedos', z: 'Antepié', d: 1, rell: 1, cu: 1 },
  { id: 'al', n: 'Arco lateral', z: 'Mediopié', mm: 3, f: [['r', .56, .24, .32, .14]] }, { id: 'apo', n: 'Descarga de apófisis', z: 'Mediopié', d: 1, f: [['e', .43, .14, .5, .02]] },
  { id: 'fas', n: 'Descarga de fascitis plantar', z: 'Mediopié', d: 1, solo: 'Relax S20', f: [['e', .24, .21, .6, .46], ['r', .52, .34, .12, .6]] },
  { id: 'cir', n: 'Cuña interna de retropié', z: 'Retropié', mm: 4, f: [['r', .31, .28, .36, .85]] }, { id: 'cer', n: 'Cuña externa de retropié', z: 'Retropié', mm: 4, f: [['r', .31, .28, .36, .15]] },
  { id: 'cas', n: 'Cuña antisupinación', z: 'Retropié', mm: 4, f: [['r', .74, .68, .24, .11]] }, { id: 'dt', n: 'Descarga de talón (espolón)', z: 'Retropié', d: 1, rell: 1, f: [['e', .2, .12, .42, .5]] },
];
const ZONAS = ['Antepié', 'Mediopié', 'Retropié'], porId = Object.fromEntries(EL.map(e => [e.id, e])), LADOS = [['bi', 'Ambos pies'], ['izq', 'Izquierdo'], ['der', 'Derecho']];
const PROP = [['Paso a paso', 'Una pregunta a la vez.'], ['El pie al centro', 'Se arma sobre el dibujo del pie.'], ['Como una receta', 'Una hoja que se lee como una receta.']];
const hoy = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const par = c => ({ calzado: c, largo: 'Completa', mat: 'Relax S20', copa: '', copaMM: '', arco: '', alzaI: '', alzaD: '', mas: false });
const vacio = () => ({ pac: { registro: hoy() }, masPac: false, pie: { dist: false, izq: null, der: null }, pares: [par('Urbanas')], sel: {} });
function ejemplo() {
  const s = vacio(); s.pac = { nombre: 'Paciente Ejemplo', medico: 'Doctor Ejemplo', calzado: '42', peso: '78', registro: hoy(), patologia: 'Pie plano flexible' }; s.pie.izq = { t: 'plano', g: 2 };
  s.pares = [{ ...par('Urbanas'), mat: 'Protection S40' }, { ...par('Zapatos'), copa: 'Alta' }, { ...par('Crocs'), copa: 'Media', alzaI: '2', mas: true }];
  s.sel = { barra: nuevoEl('barra'), cia: nuevoEl('cia'), apo: { ...nuevoEl('apo'), lado: 'izq' }, dt: { ...nuevoEl('dt'), hueca: 'Hueca', rell: 'Poron' } }; return s;
}
function nuevoEl(id) { const m = porId[id].mm; return { lado: 'bi', modo: 'igual', mm: m, izq: m, der: m, porPar: {}, pares: null, ...(porId[id].cu ? { cu: { izq: [], der: [] }, cuDist: false } : {}) }; }
// Ernesto eligió la 2 (28/12). Lo que se compara ahora es la textura de los elementos: X = 0, 1 o 2 (#t1 a #t3)
let X = Math.min(Math.max(parseInt(location.hash.slice(2)) || 1, 1), 3) - 1, V = 1, S = ejemplo(), paso = Math.min(+location.hash.split('.')[1] || 0, 3),   // #1.2 = propuesta 1, paso 3
  act = null, tab = 0, lista = false, prev = null, sobre = null, todos = false;
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), co = v => String(v).replace('.', ',');
const a = (...x) => `data-a='${JSON.stringify(x).replace(/'/g, '&#39;')}'`;

// ---- piezas comunes ----
const seg = (ops, v, ...f) => `<span class="seg" role="group">${ops.map(o => { const [k, t] = Array.isArray(o) ? o : [o, o]; return `<button ${a(...f, k)} class="${v === k ? 'si' : ''}" aria-pressed="${v === k}">${esc(t)}</button>`; }).join('')}</span>`;
const mm = (ruta, v, et = '') => `<span class="mm"><button ${a('suma', ruta, -.5)} aria-label="Menos">−</button><input data-n='${JSON.stringify(ruta)}' value="${esc(co(v ?? ''))}" inputmode="decimal" aria-label="Milímetros ${esc(et)}"><span>mm</span><button ${a('suma', ruta, .5)} aria-label="Más">+</button></span>`;
const PAC = { nombre: 'Apellido y nombre', codigo: 'Código paciente', dni: 'DNI', nac: 'Fecha de nacimiento', sexo: 'Sexo', calzado: 'Calzado n.º', peso: 'Peso (kg)', altura: 'Altura (cm)', tel: 'Teléfono', registro: 'Fecha de registro', medico: 'Médico', patologia: 'Patología', motivo: 'Motivo de consulta', nota: 'Nota para el diseñador' };
function campo(k, c = '', base = 'campo') {
  const v = esc(S.pac[k] ?? ''), d = `data-t="${k}"`;
  return `<label class="${base} ${c}">${PAC[k]}${k === 'sexo' ? `<select ${d}>${['', 'Femenino', 'Masculino'].map(x => `<option${x === v ? ' selected' : ''}>${x}</option>`).join('')}</select>` : ['patologia', 'motivo', 'nota'].includes(k) ? `<textarea ${d}>${v}</textarea>` : `<input ${d} type="${['nac', 'registro'].includes(k) ? 'date' : 'text'}" value="${v}" autocomplete="off">`}</label>`;
}
const arco = h => `<svg viewBox="0 0 62 24" aria-hidden="true"><path d="M3 21C14 21 17 ${21 - h} 30 ${21 - h}S47 21 59 21" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`;
function tipoPie() {
  const uno = p => { const t = S.pie[p]; return `<div class="tres">${[['plano', 'Plano', 3], ['neutro', 'Neutro', 9], ['cavo', 'Cavo', 17]].map(([k, n, h]) => `<button ${a('pie', p, k)} class="${t?.t === k ? 'si' : ''}" aria-pressed="${t?.t === k}">${arco(h)}${n}</button>`).join('')}</div>${t && t.t !== 'neutro' ? `<div class="op"><span class="et">Grado</span>${seg([[1, '1'], [2, '2'], [3, '3']], t.g, 'grado', p)}</div>` : ''}`; };
  return `<div class="tpie">${S.pie.dist ? `<b>Pie izquierdo</b>${uno('izq')}<b>Pie derecho</b>${uno('der')}` : uno('izq')}<button class="lnk" ${a('pieDist')}>${S.pie.dist ? 'Los dos pies son iguales' : 'Cada pie es distinto'}</button></div>`;
}
const txtPie1 = t => (t ? `${t.t}${t.t === 'neutro' ? '' : ' grado ' + t.g}` : ''), txtPie = () => (S.pie.dist ? [['izq', 'izq.'], ['der', 'der.']].map(([p, n]) => S.pie[p] && `${n} ${txtPie1(S.pie[p])}`).filter(Boolean).join(' · ') : txtPie1(S.pie.izq));
const selMat = (p, i) => `<select class="mat" data-m="${i}" aria-label="Material de ${esc(p.calzado)}">${MATERIALES.map(([g, l]) => `<optgroup label="${g}">${(p.largo === '3/4' && g === 'EVA' ? [...l, 'Polipropileno'] : l).map(m => `<option${m === p.mat ? ' selected' : ''}>${m}</option>`).join('')}</optgroup>`).join('')}</select>`;
const COPA = [['', 'Sin indicar'], 'Baja', 'Media', 'Alta', ['mm', 'En mm']];
const copa = (p, i) => `<div class="op">${seg(COPA, p.copa, 'par', i, 'copa')}${p.copa === 'mm' ? mm(['pares', i, 'copaMM'], p.copaMM, 'copa') : ''}</div>`;
const extras = (p, i) => (p.mas ? `<div class="ln"><span>Alto de arco (vacío: según el tipo de pie)</span><div>${mm(['pares', i, 'arco'], p.arco, 'arco')}</div></div><div class="ln"><span>Alza</span><div class="op"><span class="nw">Izq. ${mm(['pares', i, 'alzaI'], p.alzaI, 'alza izquierda')}</span><span class="nw">Der. ${mm(['pares', i, 'alzaD'], p.alzaD, 'alza derecha')}</span></div></div>` : `<button class="lnk" ${a('par', i, 'mas', true)}>+ Alto de arco o alza</button>`);
const parCampos = (p, i) => `<div class="ln"><span>Material</span>${selMat(p, i)}</div><div class="ln"><span>Plantilla</span><div>${seg(['Completa', '3/4'], p.largo, 'par', i, 'largo')}</div></div><div class="ln"><span>Copa</span>${copa(p, i)}</div>${extras(p, i)}`;
const txtPar = p => [p.mat, p.largo === '3/4' ? '3/4' : 'completa', p.copa && `copa ${p.copa === 'mm' ? co(p.copaMM || '–') + ' mm' : p.copa.toLowerCase()}`, p.arco && `arco ${co(p.arco)} mm`, (+p.alzaI || +p.alzaD) && `alza ${[+p.alzaI && 'izq. ' + co(p.alzaI), +p.alzaD && 'der. ' + co(p.alzaD)].filter(Boolean).join(' · ')} mm`].filter(Boolean).join(', ');
const bloqueado = e => e.solo && !S.pares.some(p => p.mat === e.solo);
const cualesDe = (s, p) => s.cu[s.cuDist && s.lado === 'bi' ? p : 'izq'], txtCu = l => (l.length ? l.map(n => n + '.º').join(', ').replace(/, ([^,]*)$/, ' y $1') : 'todos');
function txtEl(id) {
  const e = porId[id], s = S.sel[id], m = v => `${co(v)} mm`;
  const alt = !e.mm ? '' : s.modo === 'par' ? S.pares.map(p => `${p.calzado} ${co(s.porPar[p.calzado] ?? s.mm)}`).join(' · ') + ' mm' : s.modo === 'pie' && s.lado === 'bi' ? `izq. ${co(s.izq)} · der. ${m(s.der)}` : m(s.mm);
  const cu = e.cu && (s.cuDist && s.lado === 'bi' ? `izq. ${txtCu(s.cu.izq)} · der. ${txtCu(s.cu.der)}` : txtCu(s.cu.izq));
  return [cu, alt, e.cu && s.cuDist && s.lado === 'bi' ? '' : s.lado === 'bi' ? 'ambos pies' : s.lado === 'izq' ? 'izquierdo' : 'derecho', s.hueca?.toLowerCase(), s.rell, s.pares && s.modo !== 'par' && 'solo ' + s.pares.join(', ')].filter(Boolean).join(' · ');
}
function detalle(id) {
  const e = porId[id], s = S.sel[id], n = S.pares.length;
  const modos = [['igual', 'Igual'], ...(s.lado === 'bi' ? [['pie', 'Distinta por pie']] : []), ...(n > 1 ? [['par', 'Distinta por calzado']] : [])];
  return `<div class="det"><div class="op"><span class="et">Pie</span>${seg(LADOS, s.lado, 'el', id, 'lado')}</div>
    ${e.cu ? (s.cuDist && s.lado === 'bi' ? [['izq', 'Izq.'], ['der', 'Der.']] : [['izq', 'Cuáles']]).map(([p, t]) => `<div class="op"><span class="et">${t}</span><span class="seg cu"><button ${a('cu', id, p, 0)} class="${s.cu[p].length ? '' : 'si'}">Todos</button>${[1, 2, 3, 4, 5].map(n => `<button ${a('cu', id, p, n)} class="${s.cu[p].includes(n) ? 'si' : ''}" aria-pressed="${s.cu[p].includes(n)}">${n}.º</button>`).join('')}</span></div>`).join('') + `<span class="nota">También puede tocarlos en el dibujo.${s.lado === 'bi' ? ` <button class="lnk" ${a('cuDist', id)}>${s.cuDist ? 'Iguales en los dos pies' : 'Distintos en cada pie'}</button>` : ''}</span>` : ''}
    ${e.mm ? `<div class="op"><span class="et">${e.d ? 'Hondo' : 'Altura'}</span>${s.modo === 'par' ? `<span class="alt porpar">${S.pares.map(p => `<span>${esc(p.calzado)}</span>${mm(['sel', id, 'porPar', p.calzado], s.porPar[p.calzado] ?? s.mm, p.calzado)}`).join('')}</span>` : s.modo === 'pie' && s.lado === 'bi' ? `<span class="alt"><span>Izq.</span>${mm(['sel', id, 'izq'], s.izq, 'izquierdo')}<span>Der.</span>${mm(['sel', id, 'der'], s.der, 'derecho')}</span>` : mm(['sel', id, 'mm'], s.mm)}</div>${modos.length > 1 ? `<div class="op"><span class="et">Medida</span>${seg(modos, s.modo, 'el', id, 'modo')}</div>` : ''}` : ''}
    ${e.rell ? `<div class="op"><span class="et">Tipo</span>${seg(['Hueca', 'No hueca'], s.hueca, 'elT', id, 'hueca')}${seg(['Poron', 'Carbosan'], s.rell, 'elT', id, 'rell')}</div>` : ''}
    ${e.mm && n > 1 && s.modo !== 'par' ? `<div class="op"><span class="et">Calzado</span><span class="seg"><button ${a('elPar', id, null)} class="${s.pares ? '' : 'si'}">Todos</button>${S.pares.map(p => `<button ${a('elPar', id, p.calzado)} class="${s.pares?.includes(p.calzado) ? 'si' : ''}">${esc(p.calzado)}</button>`).join('')}</span></div>` : ''}
    ${e.solo && S.pares.some(p => p.mat !== e.solo) ? `<span class="nota">Va solo en los de ${e.solo}: ${S.pares.filter(p => p.mat === e.solo).map(p => esc(p.calzado)).join(', ')}.</span>` : ''}</div>`;
}
const elemento = e => { const s = S.sel[e.id], ab = s && act === e.id, no = bloqueado(e); return `<div class="el ${s ? 'si' : ''} ${ab ? 'ab' : ''}"><button ${a('elegir', e.id)} data-h="${e.id}" aria-expanded="${!!ab}"${no ? ' disabled' : ''}><i></i><span>${esc(e.n)}</span><small>${no ? 'solo con ' + e.solo : s && !ab ? esc(txtEl(e.id)) : ''}</small></button>${s ? `<button class="x" ${a('quitarEl', e.id)} data-h="${e.id}" title="Quitar" aria-label="Quitar ${esc(e.n)}"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>` : ''}${ab ? detalle(e.id) : ''}</div>`; };
const elementos = () => `<div class="els">${ZONAS.map(z => `<div class="zona">${z}</div>${EL.filter(e => e.z === z).map(elemento).join('')}`).join('')}</div>`;

// ---- dibujo de las plantillas (dibujo_plantillas.js: la forma real del programa, con volumen) ----
// la horma del calzado que se está mirando; las propias se preparan después de abrir, para no demorar la hoja
const HORMA_DE = { Crocs: 'crocs', Chimpunes: 'chimpunes' }, DIB = { base_easycad: await crearDibujo('base_easycad') };
const cualHorma = () => { const h = HORMA_DE[S.pares[tab]?.calzado]; return DIB[h] ? h : 'base_easycad'; }, dib = () => DIB[cualHorma()];
setTimeout(async () => { for (const h of Object.values(HORMA_DE)) { DIB[h] = await crearDibujo(h); pintar(); await new Promise(r => setTimeout(r, 50)); } }, 300);
const LIENZOS = Object.fromEntries(['izq', 'der'].map(p => { const c = document.createElement('canvas'); c.dataset.pie = p; c.setAttribute('role', 'img'); return [p, c]; }));
// Ernesto 28/12: con muchos elementos se acumulaba; se dibuja solo el que se edita (o el que se señala en la lista). "Ver todos" los junta
const seVe = id => todos || id === (act ?? prev);
const delPie = p => EL.filter(e => S.sel[e.id] && seVe(e.id) && ['bi', p].includes(S.sel[e.id].lado)).map(e => { const s = S.sel[e.id]; return { id: e.id, desc: !!e.d, cuales: e.cu ? cualesDe(s, p) : null, mm: !e.mm ? 0 : s.modo === 'par' ? s.porPar[S.pares[tab]?.calzado] ?? s.mm : s.modo === 'pie' ? s[p] : s.mm }; });
const pies = () => `<div class="pies" style="--pr:${dib().PROPORCION}">${[['izq', 'Izquierdo'], ['der', 'Derecho']].map(([p, n]) => `<figure><figcaption>${n}</figcaption><div data-lz="${p}"></div></figure>`).join('')}</div>`;
function dibujar() {
  for (const p of ['izq', 'der']) {
    const caja = document.querySelector(`[data-lz="${p}"]`), c = LIENZOS[p]; if (!caja) continue; if (c.parentNode !== caja) caja.append(c);
    const l = delPie(p), pv = prev && !S.sel[prev] ? prev : null, clave = JSON.stringify([cualHorma(), X, l, act ?? (sobre || null), pv]);
    if (c.dataset.clave === clave) continue; c.dataset.clave = clave;
    dib().pintarPie(c, p, l, act ?? sobre, pv, TEXTURAS[X][0], !!act); c.setAttribute('aria-label', `Plantilla ${p === 'izq' ? 'izquierda' : 'derecha'}: ${l.map(e => porId[e.id].n).join(', ') || 'sin elementos'}`);
  }
}
const leyenda = () => `<div class="ley"><span><i></i>Sube</span><span><i class="d"></i>Descarga</span>${nEl() > 1 ? `<button class="lnk" ${a('todos')}>${todos ? 'Ver solo el que edito' : 'Ver todos juntos'}</button>` : ''}<b id="queEs"></b></div>`;
const nombrar = () => { const q = $('queEs'), id = sobre ?? act ?? (S.sel[prev] ? prev : null); if (q) q.textContent = id ? porId[id].n : todos || !nEl() ? '' : 'Toque un elemento de la lista para verlo'; };
const falta = () => (!(S.pac.nombre ?? '').trim() ? 'Falta el nombre del paciente' : '');
const nEl = () => Object.keys(S.sel).length, cuenta = (n, u, v) => `${n} ${n === 1 ? u : v}`;

// ---- 1 · paso a paso ----
const PASOS = ['Paciente', 'Pie y calzado', 'Elementos', 'Revisar'];
function p1() {
  const res = [[S.pac.nombre, S.pac.patologia].filter(Boolean).join(' · ') || 'Quién es y qué tiene', [txtPie() && 'Pie ' + txtPie(), S.pares.map(p => p.calzado).join(', ')].filter(Boolean).join(' · '), nEl() ? Object.keys(S.sel).map(i => porId[i].n).join(', ') : 'Lo que lleva la plantilla', 'Ver todo y hacer el PDF'];
  const ok = [!falta(), !!txtPie() && S.pares.length > 0, nEl() > 0, false];
  const cuerpo = [() => `<h2>¿Para quién es la plantilla?</h2><div class="campos">${campo('nombre', 'c6 gr')}${campo('patologia', 'c3')}${campo('nota', 'c3')}${campo('medico')}${campo('calzado')}${campo('peso')}${S.masPac ? ['codigo', 'dni', 'nac', 'sexo', 'altura', 'tel'].map(k => campo(k)).join('') + campo('motivo', 'c3') + campo('registro', 'c3') : ''}</div><button class="lnk" ${a('mas')}>${S.masPac ? 'Ver menos datos' : '+ Más datos: DNI, nacimiento, sexo, altura, teléfono…'}</button>`,
    () => `<h2>¿Cómo es el pie y en qué calzado la usará?</h2><div style="max-width:460px;display:grid;gap:8px"><h3>Tipo de pie</h3>${tipoPie()}</div><div style="display:grid;gap:10px"><h3>Calzado: uno por cada par de plantillas</h3><div class="calz">${CALZADOS.map(c => { const si = S.pares.some(p => p.calzado === c); return `<button ${a('calzado', c)} class="${si ? 'si' : ''}" aria-pressed="${si}">${c}</button>`; }).join('')}</div></div><div class="pares">${S.pares.map((p, i) => `<div class="par"><h3>${esc(p.calzado)}</h3>${parCampos(p, i)}</div>`).join('')}</div>`,
    () => `<h2>¿Qué debe llevar la plantilla?</h2><div class="dos">${elementos()}<div class="dib">${pies()}${leyenda()}</div></div>`,
    () => `<h2>Revise y genere el PDF</h2><div class="dos"><div class="rev">${[['Paciente', 0, Object.keys(PAC).filter(k => S.pac[k]).map(k => `${PAC[k]}: <b>${esc(k === 'registro' || k === 'nac' ? S.pac[k].split('-').reverse().join('/') : S.pac[k])}</b>`)], ['Tipo de pie', 1, [txtPie() ? `<b>${txtPie()}</b>` : 'Sin indicar']], ['Pares', 1, S.pares.map(p => `<b>${esc(p.calzado)}</b><br>${esc(txtPar(p))}`)], ['Elementos', 2, nEl() ? Object.keys(S.sel).map(i => `<b>${porId[i].n}</b><br>${esc(txtEl(i))}`) : ['Ninguno']]].map(([t, k, l]) => `<div><h3>${t}<button class="lnk" ${a('paso', k)}>Cambiar</button></h3><ul>${l.map(x => `<li>${x}</li>`).join('')}</ul></div>`).join('')}</div><div class="dib">${pies()}${leyenda()}</div></div>`][paso]();
  return `<div class="p1"><nav><h2>Indicación de plantillas</h2><div class="pasos">${PASOS.map((t, i) => `<button ${a('paso', i)} class="${i === paso ? 'si' : ''}"${i === paso ? ' aria-current="step"' : ''}><span class="num ${ok[i] ? 'ok' : ''}">${i + 1}</span><span><b>${t}</b><small>${esc(res[i])}</small></span></button>`).join('')}</div></nav>
    <section><div class="cuerpo"><div class="an">${cuerpo}</div></div><div class="pie">${paso ? `<button class="btn" ${a('paso', paso - 1)}>Atrás</button>` : ''}${paso === 3 && falta() ? `<span class="falta">${falta()}</span>` : ''}<button class="btn pri" ${paso < 3 ? a('paso', paso + 1) : a('nada')}${paso === 3 && falta() ? ' disabled' : ''}>${paso < 3 ? 'Siguiente: ' + PASOS[paso + 1].toLowerCase() : 'Generar PDF'}</button></div></section></div>`;
}
// ---- 2 · el pie al centro ----
function p2() {
  tab = Math.min(tab, S.pares.length - 1); const p = S.pares[tab];
  return `<div class="p2"><div class="cab"><h2>Indicación de plantillas</h2>${falta() ? `<span class="falta">${falta()}</span>` : ''}<button class="btn" ${a('pdf', 'ver')}>Ver el PDF</button><button class="btn pri" ${a('pdf', 'bajar')}${falta() ? ' disabled' : ''}>Generar PDF</button></div><div class="hoja">
    <div class="lado"><h2>Paciente</h2><div class="campos">${campo('nombre', 'c6')}${campo('medico', 'c3')}${campo('calzado', 'c3')}${campo('patologia', 'c6')}${S.masPac ? ['codigo', 'dni', 'nac', 'sexo', 'peso', 'altura', 'tel', 'registro'].map(k => campo(k, 'c3')).join('') + campo('motivo', 'c6') + campo('nota', 'c6') : ''}</div><button class="lnk" ${a('mas')}>${S.masPac ? 'Ver menos datos' : '+ Más datos y nota para el diseñador'}</button><div class="opc"><h3>Tipo de pie</h3>${tipoPie()}</div></div>
    <div class="centro"><div style="display:grid;gap:12px;align-content:start"><h2>¿Qué lleva la plantilla?</h2>${elementos()}</div><div class="dib">${pies()}${leyenda()}</div></div>
    <div class="lado"><h2>Pares</h2><div class="tabs">${S.pares.map((q, i) => `<button ${a('tab', i)} class="${i === tab ? 'si' : ''}">${esc(q.calzado)}</button>`).join('')}<button class="mas" ${a('lista')}>+ Otro par</button></div>${lista ? `<div class="calz">${CALZADOS.filter(c => !S.pares.some(q => q.calzado === c)).map(c => `<button ${a('calzado', c)}>${c}</button>`).join('')}</div>` : ''}${parCampos(p, tab)}${S.pares.length > 1 ? `<div class="opc"><button class="lnk" ${a('copiar', tab)}>Usar esto mismo en todos los pares</button><button class="lnk roja" ${a('calzado', p.calzado)}>Quitar ${esc(p.calzado)}</button></div>` : ''}</div></div></div>`;
}
// ---- 3 · como una receta ----
function p3() {
  const fila = (t, f) => `<tr><th scope="row">${t}</th>${S.pares.map((p, i) => `<td>${f(p, i)}</td>`).join('')}</tr>`, alguno = S.pares.some(p => p.mas), sel = (p, i, k, l) => `<select data-p='${JSON.stringify([i, k])}' aria-label="${k} de ${esc(p.calzado)}">${l.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${v}"${p[k] === v ? ' selected' : ''}>${t}</option>`; }).join('')}</select>`;
  const libres = CALZADOS.filter(c => !S.pares.some(p => p.calzado === c));
  return `<div class="p3"><div class="papel"><div class="enc"><h2>Indicación de plantillas</h2>${campo('nombre', 'gr', 'raya')}${campo('calzado', '', 'raya')}${campo('peso', '', 'raya')}${campo('medico', '', 'raya')}${campo('registro', '', 'raya')}<button class="lnk" ${a('mas')}>${S.masPac ? 'Menos datos' : '+ Más datos'}</button>${S.masPac ? `<span></span>${['codigo', 'dni', 'nac', 'sexo', 'altura'].map(k => campo(k, '', 'raya')).join('')}${campo('tel', '', 'raya')}` : ''}</div>
    <div class="cu"><div><h3>Lleva</h3>${Object.keys(S.sel).map(id => `<div class="lin"><button ${a('verEl', id)} aria-expanded="${act === id}"><b>${esc(porId[id].n)}</b><small>${esc(txtEl(id))}</small></button><button class="lnk" ${a('verEl', id)}>${act === id ? 'Listo' : 'Cambiar'}</button>${act === id ? detalle(id) : ''}</div>`).join('') || '<p class="nota">Todavía nada. Agregue lo que necesita el paciente.</p>'}
      <div class="busca"><button class="btn" ${a('lista')}>${lista ? 'Cerrar la lista' : '+ Agregar elemento'}</button>${lista ? `<div class="lista">${ZONAS.map(z => `<div><div class="zona">${z}</div>${EL.filter(e => e.z === z && !S.sel[e.id]).map(e => `<button ${a('elegir', e.id)} data-h="${e.id}"${bloqueado(e) ? ` disabled title="Solo con ${e.solo}"` : ''}>${esc(e.n)}</button>`).join('')}</div>`).join('')}</div>` : ''}</div>
      <h3 style="margin-top:22px">En estos calzados</h3><table><thead><tr><th></th>${S.pares.map(p => `<th scope="col">${esc(p.calzado)}${S.pares.length > 1 ? ` <button class="lnk roja" ${a('calzado', p.calzado)} aria-label="Quitar ${esc(p.calzado)}">quitar</button>` : ''}</th>`).join('')}</tr></thead><tbody>${fila('Material', selMat)}${fila('Plantilla', (p, i) => sel(p, i, 'largo', ['Completa', '3/4']))}${fila('Copa', (p, i) => sel(p, i, 'copa', COPA) + (p.copa === 'mm' ? mm(['pares', i, 'copaMM'], p.copaMM, 'copa') : ''))}${alguno ? fila('Alto de arco', (p, i) => mm(['pares', i, 'arco'], p.arco, 'arco')) + fila('Alza izq.', (p, i) => mm(['pares', i, 'alzaI'], p.alzaI, 'alza izquierda')) + fila('Alza der.', (p, i) => mm(['pares', i, 'alzaD'], p.alzaD, 'alza derecha')) : ''}</tbody></table>
      <div class="op" style="margin-top:10px"><select data-nuevo class="mat" style="width:auto" aria-label="Agregar calzado"><option value="">+ Agregar calzado</option>${libres.map(c => `<option>${c}</option>`).join('')}</select>${alguno ? '' : `<button class="lnk" ${a('masTodos')}>+ Alto de arco o alza</button>`}</div></div>
    <div class="der3"><div class="dt3"><div><h3>Tipo de pie</h3>${tipoPie()}</div>${campo('patologia', '', 'raya')}${campo('nota', '', 'raya')}</div><div class="dib">${pies()}${leyenda()}</div></div></div>
    <div class="fin">${falta() ? `<span class="falta">${falta()}</span>` : `<span class="nota">${cuenta(S.pares.length, 'par', 'pares')} · ${cuenta(nEl(), 'elemento', 'elementos')}</span>`}<button class="btn" ${a('pdf', 'ver')}>Ver el PDF</button><button class="btn pri" ${a('pdf', 'bajar')}${falta() ? ' disabled' : ''}>Generar PDF</button></div></div></div>`;
}

// ---- acciones ----
const sacarCalzado = c => { for (const s of Object.values(S.sel)) if (s.pares) { s.pares = s.pares.filter(x => x !== c); if (!s.pares.length) s.pares = null; } };
const A = {
  todos: () => { todos = !todos; }, textura: i => { X = i; history.replaceState(null, '', '#t' + (i + 1)); }, ver: i => { V = i; history.replaceState(null, '', '#' + (i + 1)); act = null; lista = false; }, ejemplo: () => { S = ejemplo(); act = null; }, vaciar: () => { S = vacio(); act = null; paso = 0; tab = 0; },
  paso: i => { paso = i; act = null; }, mas: () => { S.masPac = !S.masPac; }, tab: i => { tab = i; lista = false; }, lista: () => { lista = !lista; act = null; }, nada: () => {},
  pdf: q => { const u = URL.createObjectURL(pdfMaqueta(S, EL, PAC, txtCu)); if (q === 'ver') window.open(u, '_blank'); else { const l = document.createElement('a'); l.href = u; l.download = `Indicación ${(S.pac.nombre || 'sin nombre').replace(/[\\/:*?"<>|]/g, ' ')} (maqueta).pdf`; l.click(); } setTimeout(() => URL.revokeObjectURL(u), 6e5); },
  pie: (p, t) => { S.pie[p] = S.pie[p]?.t === t ? null : { t, g: S.pie[p]?.g ?? 1 }; }, grado: (p, g) => { S.pie[p].g = g; }, pieDist: () => { S.pie.dist = !S.pie.dist; S.pie.der = S.pie.dist && S.pie.izq ? { ...S.pie.izq } : null; },
  par: (i, k, v) => { S.pares[i][k] = v; if (k === 'copa' && v === 'mm' && !S.pares[i].copaMM) S.pares[i].copaMM = 14; if (k === 'largo' && v !== '3/4' && S.pares[i].mat === 'Polipropileno') S.pares[i].mat = 'Relax S20'; }, masTodos: () => S.pares.forEach(p => { p.mas = true; }),
  copiar: i => { S.pares = S.pares.map(p => ({ ...S.pares[i], calzado: p.calzado })); },
  calzado: c => { const i = S.pares.findIndex(p => p.calzado === c); if (i >= 0) { if (S.pares.length > 1) { S.pares.splice(i, 1); sacarCalzado(c); } } else { S.pares.push(par(c)); tab = S.pares.length - 1; } lista = false; },
  elegir: id => { if (!S.sel[id]) { S.sel[id] = nuevoEl(id); act = id; } else act = act === id ? null : id; if (V === 2) lista = false; }, verEl: id => { act = act === id ? null : id; if (V === 0) paso = 2; }, quitarEl: id => { delete S.sel[id]; if (act === id) act = null; },
  el: (id, k, v) => { const s = S.sel[id]; s[k] = v; if (k === 'lado' && v !== 'bi' && s.modo === 'pie') s.modo = 'igual'; if (k === 'modo') { s.izq = s.der = s.mm; s.porPar = {}; if (v === 'par') s.pares = null; } }, elT: (id, k, v) => { S.sel[id][k] = S.sel[id][k] === v ? null : v; },
  cu: (id, p, n) => { const s = S.sel[id]; s.cu[p] = !n ? [] : s.cu[p].includes(n) ? s.cu[p].filter(x => x !== n) : [...s.cu[p], n].sort(); if (s.cu[p].length === 5) s.cu[p] = []; }, cuDist: id => { const s = S.sel[id]; s.cuDist = !s.cuDist; s.cu.der = [...s.cu.izq]; },
  elPar: (id, c) => { const s = S.sel[id]; if (!c) { s.pares = null; return; } const l = new Set(s.pares ?? []); l.has(c) ? l.delete(c) : l.add(c); s.pares = l.size && l.size < S.pares.length ? [...l] : null; },
  suma: (r, d) => poner(r, Math.round((leer(r) + d) * 2) / 2),
};
const dentro = r => r.slice(0, -1).reduce((o, k) => o[k], S), leer = r => +(dentro(r)[r.at(-1)] ?? (r[2] === 'porPar' ? S.sel[r[1]].mm : 0)) || 0;
const poner = (r, v) => { const op = r[0] === 'pares'; dentro(r)[r.at(-1)] = op && !(v > 0) ? '' : Math.min(Math.max(v, .5), r.at(-1) === 'arco' ? 35 : r.at(-1) === 'copaMM' ? 25 : 15); };
function pintar() {
  const foco = document.activeElement?.dataset?.a, sc = [...document.querySelectorAll('.cuerpo, .hoja > div, .cu > div')].map(e => e.scrollTop);
  for (const id of Object.keys(S.sel)) if (bloqueado(porId[id])) delete S.sel[id];
  $('sel').innerHTML = TEXTURAS.map(([, t], i) => `<button ${a('textura', i)} class="${i === X ? 'si' : ''}">${i + 1}. ${t}</button>`).join('');
  $('app').innerHTML = [p1, p2, p3][V]();
  document.querySelectorAll('.cuerpo, .hoja > div, .cu > div').forEach((e, i) => { e.scrollTop = sc[i] ?? 0; });
  dibujar(); nombrar();
  if (foco) [...document.querySelectorAll('[data-a]')].find(e => e.dataset.a === foco)?.focus({ preventScroll: true });
}
document.addEventListener('click', ev => { const b = ev.target.closest('[data-a]'); if (!b || b.disabled) return; const [f, ...x] = JSON.parse(b.dataset.a); $('desc').textContent = f === 'nada' ? '' : TEXTURAS[f === 'textura' ? x[0] : X][2]; const antes = paso; A[f](...x); prev = null; pintar(); if (f === 'paso' && antes !== paso) document.querySelector('.cuerpo').scrollTop = 0; });
document.addEventListener('input', ev => { const k = ev.target.dataset.t; if (k) { S.pac[k] = ev.target.value; } });
document.addEventListener('change', ev => { const d = ev.target.dataset, v = ev.target.value;
  if (d.n) { const x = parseFloat(v.replace(',', '.')); if (Number.isFinite(x) || !v.trim()) poner(JSON.parse(d.n), x || 0); pintar(); } else if (d.m) { S.pares[+d.m].mat = v; pintar(); } else if (d.p) { const [i, k] = JSON.parse(d.p); A.par(i, k, v); pintar(); } else if ('nuevo' in d && v) { A.calzado(v); pintar(); } else if (d.t === 'nombre') setTimeout(pintar, 120); });
// al pasar por la lista se ve dónde va; al pasar por el dibujo se dice qué es, y con un clic se abre
document.addEventListener('pointerover', ev => { const h = ev.target.closest?.('[data-h]')?.dataset.h ?? null; if (h !== prev) { prev = h; dibujar(); nombrar(); } });
const enDibujo = ev => { const c = ev.target; if (!c.dataset?.pie) return null; const r = c.getBoundingClientRect(); return dib().cual(c.dataset.pie, delPie(c.dataset.pie), (ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height); };
document.addEventListener('pointermove', ev => { const id = enDibujo(ev); if (enNumero(ev)) ev.target.style.cursor = 'pointer'; else if (ev.target.dataset?.pie && !id) ev.target.style.cursor = ''; if (id === sobre) return; sobre = id; for (const c of Object.values(LIENZOS)) c.style.cursor = id ? 'pointer' : ''; nombrar(); dibujar(); });
// con metatarsos o dedos abiertos, en el dibujo se tocan los números
const enNumero = ev => { const p = ev.target.dataset?.pie, s = p && act && porId[act].cu && S.sel[act]; if (!s || !['bi', p].includes(s.lado)) return null; const r = ev.target.getBoundingClientRect(), n = dib().numeroEn(p, act, (ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height); return n && [act, s.cuDist && s.lado === 'bi' ? p : 'izq', n]; };
document.addEventListener('click', ev => { const nu = enNumero(ev); if (nu) { A.cu(...nu); pintar(); return; } const id = enDibujo(ev); if (id) { act = act === id ? null : id; lista = false; pintar(); document.querySelector('.det')?.scrollIntoView({ block: 'nearest' }); } });
$('desc').textContent = TEXTURAS[X][2]; pintar();
