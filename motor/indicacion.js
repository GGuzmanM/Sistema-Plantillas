// Indicación del doctor en PDF (BETA, Ernesto 2026-11-24). El doctor arma la indicación con clics en app/orden.html
// (sin escribir los nombres de los elementos, que en la ficha anagráfica se escriben con errores) y sale un PDF:
//   · lo que se ve: la información general del paciente y, por par (calzado y material), solo los elementos con su
//     altura y si son bilaterales o de un pie;
//   · lo que lee el programa: los mismos datos en JSON, como archivo adjunto del PDF ("indicacion.json"), con una
//     marca para encontrarlos aunque el PDF no se abra con un lector de PDF completo.
// Si el PDF se vuelve a guardar con otro programa (Acrobat "Guardar como", imprimir a PDF) el adjunto puede perderse:
// entonces el programa avisa que no encontró los datos.
//
// No usa librerías: el PDF se escribe a mano (A4 horizontal con el formato de la ficha anagráfica, Helvetica, texto en WinAnsi para las tildes y la ñ).

export const MARCA = 'LIMABLUE-INDICACION:';
export const LADOS = { bi: 'Bilateral', izq: 'Solo izquierdo', der: 'Solo derecho' };
// Versión 2 (Ernesto, 2026-12-28): cada elemento trae su altura por pie (izq, der; 0 = no va en ese pie) y cada par lo
// que el doctor pide de la plantilla en sí: { largo, arco, copa, alza }; el alza es siempre de talón (Ernesto, 29/12). Lo que viene en null no lo indicó y
// lo decide el diseñador. `altura` y `lado` se siguen escribiendo; los PDF de antes (sin izq/der ni plantilla) se leen igual.
// copa en palabras (28/12): sin medida en mm, la pone el diseñador; se usa la palabra o la medida, no las dos
export const NIVELES_COPA = ['baja', 'media', 'alta'];
// tipo de pie (28/12): [izq, der]. El grado no define el alto; el alto de arco va aparte, solo si el doctor pide uno, y manda sobre el tipo.
export const TIPOS_PIE = { plano_1: 'plano grado 1', plano_2: 'plano grado 2', plano_3: 'plano grado 3', neutro: 'neutro', cavo_1: 'cavo grado 1', cavo_2: 'cavo grado 2', cavo_3: 'cavo grado 3' };
export const LIMITES = { elemento: [0.5, 15], arco: [4, 35], copa: [4, 25], alza: [0.5, 15] };
// Class y Glam (sin TPU) los hace taller a mano (Ernesto, 2026-12-28): van en la indicación y en su PDF, pero no pasan
// por diseño. No son los Class TPU y Glam TPU que se imprimen.
export const MATERIALES_TALLER = [{ id: 'taller_class', nombre: 'Class' }, { id: 'taller_glam', nombre: 'Glam' }];
// otros materiales que el doctor puede pedir (Ernesto, 2026-12-28). El diseño no los tiene como material (salvo Motion, que
// es de la 3/4): avisa y deja el que estaba. Si alguno lo hace taller a mano, pasarlo a MATERIALES_TALLER.
export const MATERIALES_PEDIDOS = [{ id: 'motion', nombre: 'Motion' }, { id: 'impulse', nombre: 'Impulse' }, { id: 'ucbl', nombre: 'UCBL' },
  { id: 'control_2', nombre: 'Control II' }, { id: 'mix', nombre: 'MIX' }];
export const esDeTaller = p => MATERIALES_TALLER.some(m => m.id === p?.materialId);
const coma = v => String(v).replace('.', ',');
// [izq, der] en palabras: "22 mm", "izq. 3 · der. 5 mm" o "izq. 5 mm" (0 = no lleva)
export const textoPies = ([i, d]) => (i === d ? `${coma(i)} mm` : !d ? `izq. ${coma(i)} mm` : !i ? `der. ${coma(d)} mm` : `izq. ${coma(i)} · der. ${coma(d)} mm`);
// descargas de apófisis y de talón (Ernesto, 28/12): el doctor solo dice el pie; van con la profundidad de siempre del
// programa, que no se escribe (`sinMedida`). Una ficha de antes, con su medida, la conserva. La de talón lleva además si
// es hueca o no (`hueca`) y si es de Poron o de Carbosan (`relleno`); lo que no se indicó viene en null.
export const APOFISIS = { id: 'descarga_apofisis', nombre: 'Descarga de apófisis', altura: 1.5, descarga: true }, TALON = 'descarga_talon';
// descarga de metatarso: igual que la de talón. Ninguna de las dos se pone sola en el diseño: solo cambia la plantilla si es
// hueca, y esa la pone siempre el diseñador a mano (Ernesto, 28/12). Las del 1.er y 5.º metatarsiano son otras, con su medida.
// Desde el 28/12 un solo renglón para los metatarsos y otro para los dedos: cuáles van en `cuales` { izq, der }, con números del
// 1 al 5 (lista vacía = todos). Un PDF de antes no lo trae (null).
export const METATARSO = { id: 'descarga_metatarso', nombre: 'Descarga de metatarsos', altura: 2, descarga: true };
export const DEDOS = { id: 'descarga_dedos', nombre: 'Descarga de dedos', altura: 2, descarga: true };
// descarga de fascitis plantar (Ernesto, 28/12): solo el pie, y solo en los pares de Relax (EVA)
export const FASCITIS = { id: 'descarga_fascitis', nombre: 'Descarga de fascitis plantar', altura: 2, descarga: true, soloMaterial: 'relax' };
// cut out (Ernesto, 29/12): recorte abierto hacia el borde de adentro bajo el 1.er metatarso, siempre hueco; solo se elige el pie. Lo pone el diseñador
export const CUT_OUT = { id: 'cut_out', nombre: 'Cut out', altura: 2, descarga: true };
// descargas de una zona entera (Ernesto, 29/12): solo se elige el pie; en el diseño se avisan, no se ponen solas
export const DE_ZONA = [['antepie', 'antepié'], ['retropie', 'retropié'], ['completa', 'completa']].map(([id, n]) => ({ id: 'descarga_' + id, nombre: id === 'completa' ? 'Descarga completa' : 'Descarga de ' + n, altura: 2, descarga: true }));
export const CON_CUALES = [METATARSO.id, DEDOS.id], CON_RELLENO = [TALON, ...CON_CUALES], SOLO_LADO = [APOFISIS.id, FASCITIS.id, CUT_OUT.id, ...DE_ZONA.map(e => e.id), ...CON_RELLENO];
export const SOLO_AVISO = [...CON_RELLENO, CUT_OUT.id, ...DE_ZONA.map(e => e.id), FASCITIS.id];   // no son elementos del catálogo del diseño: se avisa lo que pidió el doctor (la de fascitis se pone con una combinación)
export const RELLENOS = { poron: 'Poron', carbosan: 'Carbosan' };
export const textoCuales = l => (l.length ? l.map(k => k + '.º').join(', ').replace(/, ([^,]*)$/, ' y $1') : 'todos');
const cualesElemento = e => { const c = e.cuales; if (!c) return ''; const i = textoCuales(c.izq), d = textoCuales(c.der); return e.lado === 'izq' ? i : e.lado === 'der' ? d : i === d ? i : `izq. ${i} / der. ${d}`; };
export const detalleElemento = e => [e.id === CUT_OUT.id ? 'descarga hueca del 1.er metatarso' : '', cualesElemento(e), e.hueca == null ? '' : e.hueca ? 'hueca' : 'no hueca', RELLENOS[e.relleno]].filter(Boolean).join(', ');
export const textoElemento = e => (e.sinMedida ? detalleElemento(e) : e.lado === 'bi' ? textoPies([e.izq, e.der]) : `${coma(e.altura)} mm`);
// lo pedido de la plantilla → [[nombre, valor], …]
export function textoPlantilla(p) {
  if (!p) return [];
  return [p.largo && ['Plantilla', p.largo === 'tres_cuartos' ? '3/4' : 'completa'],
    ...(!p.tipoPie ? [] : p.tipoPie[0] === p.tipoPie[1] ? [['Tipo de pie', TIPOS_PIE[p.tipoPie[0]]]] : [['Pie izquierdo', TIPOS_PIE[p.tipoPie[0]]], ['Pie derecho', TIPOS_PIE[p.tipoPie[1]]]]),
    p.arco && ['Alto de arco', textoPies(p.arco)], (p.copa || p.copaNivel) && ['Copa', p.copa ? textoPies(p.copa) : p.copaNivel],
    p.alza && ['Alza', textoPies(p.alza)]].filter(Boolean);
}

// ---------- leer ----------
// bytes (ArrayBuffer o Uint8Array) de un PDF → la indicación, o null si no es una indicación del programa
export function leerIndicacion(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  const m = new RegExp(MARCA + '([A-Za-z0-9+/=]+)').exec(s);
  if (!m) return null;
  let d;
  try { const t = atob(m[1]), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); d = JSON.parse(new TextDecoder().decode(u)); }
  catch { throw new Error('la indicación está dañada (no se pudieron leer sus datos)'); }
  return limpiarIndicacion(d);
}
// "40", "EU 40" o "40,5" → la talla EU como texto ("40", "40.5"); otra cosa (US, vacía) → null. Una talla EU tiene el mismo
// largo en los cuadros de hombre, de dama y Baroflex
export const tallaEU = v => { const m = /^(?:EU|T)?\s*(\d{2})(?:[.,]([05]))?$/i.exec(String(v ?? '').trim()); return m && +m[1] >= 27 ? m[1] + (m[2] === '5' ? '.5' : '') : null; };
export function limpiarPlantilla(p) {
  if (!p || typeof p !== 'object') return null;
  const lim = (v, [a, b]) => Math.min(Math.max(Math.round(v * 10) / 10, a), b);
  const par = (v, l) => (Array.isArray(v) && v.length === 2 && v.every(x => typeof x === 'number' && x > 0) ? v.map(x => lim(x, l)) : null);
  // el alza puede ir en un solo pie
  const alza = Array.isArray(p.alza) && p.alza.length === 2 && p.alza.some(x => x > 0) ? p.alza.map(x => (x > 0 ? lim(+x, LIMITES.alza) : 0)) : null;
  return { largo: ['completa', 'tres_cuartos'].includes(p.largo) ? p.largo : null, tipoPie: Array.isArray(p.tipoPie) && p.tipoPie.length === 2 && p.tipoPie.every(t => typeof t === 'string' && Object.hasOwn(TIPOS_PIE, t)) ? [...p.tipoPie] : null,
           arco: par(p.arco, LIMITES.arco), copa: par(p.copa, LIMITES.copa), copaNivel: !par(p.copa, LIMITES.copa) && NIVELES_COPA.includes(p.copaNivel) ? p.copaNivel : null,
           alza, ...(tallaEU(p.talla) ? { talla: tallaEU(p.talla) } : {}) };
}
// altura por pie: la de la versión 2 o, en los PDF de antes, la altura y el lado
function alturas(e) {
  const mm = v => Math.min(Math.max(+v || 0, 0), LIMITES.elemento[1]), a = mm(e?.altura);
  const [izq, der] = e?.izq != null || e?.der != null ? [mm(e.izq), mm(e.der)] : [e?.lado === 'der' ? 0 : a, e?.lado === 'izq' ? 0 : a];
  return { izq, der, altura: Math.max(izq, der), lado: izq && der ? 'bi' : izq ? 'izq' : 'der' };
}
// metatarsos o dedos elegidos: 1 a 5, sin repetir y en orden; los cinco es lo mismo que todos
const numeros = l => { const r = Array.isArray(l) ? [1, 2, 3, 4, 5].filter(k => l.includes(k)) : []; return r.length === 5 ? [] : r; };
// lo que venga de un archivo se revisa: solo lo que tiene forma de indicación pasa, con sus límites
export function limpiarIndicacion(d) {
  if (!d || typeof d !== 'object' || d.tipo !== 'indicacion-limablue') throw new Error('el PDF no es una indicación del programa');
  const txt = (v, n = 200) => (typeof v === 'string' ? v.slice(0, n) : '');
  const generales = Array.isArray(d.generales) ? d.generales.filter(g => Array.isArray(g) && g.length === 2).map(([k, v]) => [txt(k, 60), txt(v)]).filter(([k, v]) => k && v) : [];
  const pares = (Array.isArray(d.pares) ? d.pares : []).slice(0, 12).map(p => ({
    calzado: txt(p?.calzado, 60), material: txt(p?.material, 60), materialId: txt(p?.materialId, 80),
    plantilla: limpiarPlantilla(p?.plantilla),
    elementos: (Array.isArray(p?.elementos) ? p.elementos : []).slice(0, 40).map(e => ({
      id: txt(e?.id, 80), nombre: txt(e?.nombre, 120), ...alturas(e),
      ...(SOLO_LADO.includes(e?.id) && e.sinMedida === true ? { sinMedida: true } : {}),
      ...(CON_CUALES.includes(e?.id) && e.cuales && typeof e.cuales === 'object' ? { cuales: { izq: numeros(e.cuales.izq), der: numeros(e.cuales.der) } } : {}),
      ...(CON_RELLENO.includes(e?.id) ? { hueca: typeof e.hueca === 'boolean' ? e.hueca : null, relleno: typeof e.relleno === 'string' && Object.hasOwn(RELLENOS, e.relleno) ? e.relleno : null } : {}),
    })).filter(e => e.id && e.altura > 0),
  }));
  return { tipo: d.tipo, version: +d.version || 1, creado: txt(d.creado, 40), paciente: txt(d.paciente), generales,
           patologia: txt(d.patologia, 600), motivo: txt(d.motivo, 600), nota: txt(d.nota, 1000), pares };
}

// ---------- escribir ----------
// Windows-1252 para las fuentes base del PDF (tildes, ñ, º, °, ¿¡ y comillas tipográficas)
const CP = { 0x2013: 0x96, 0x2014: 0x97, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2026: 0x85, 0x20ac: 0x80 };
const a1252 = s => [...String(s)].map(c => { const k = c.codePointAt(0); return k < 256 ? c : CP[k] ? String.fromCharCode(CP[k]) : '?'; }).join('');
const lit = s => '(' + a1252(s).replace(/[\\()]/g, m => '\\' + m).replace(/[\r\n]/g, ' ') + ')';
// ancho del texto en puntos (Arial mide como Helvetica)
let ctxMedir = null;
const ancho = (s, pt, negrita) => {
  ctxMedir ??= (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(8, 8) : document.createElement('canvas')).getContext('2d');
  ctxMedir.font = `${negrita ? 'bold ' : ''}${pt}px Arial, Helvetica, sans-serif`;
  return ctxMedir.measureText(String(s)).width;
};
const partir = (s, pt, max, negrita) => {   // texto en renglones de hasta `max` puntos
  const out = []; for (const parrafo of String(s).split('\n')) {
    let r = ''; for (const p of parrafo.split(/\s+/)) { const t = r ? r + ' ' + p : p; if (r && ancho(t, pt, negrita) > max) { out.push(r); r = p; } else r = t; }
    out.push(r);
  }
  return out;
};

// datos de la indicación → bytes del PDF. 2026-12-28 (Ernesto): con el formato de la ficha anagráfica de siempre, en una
// hoja A4 horizontal (Ernesto, mismo día): membrete arriba, "Ficha Anagráfica", apellido y nombre con el código, los datos del paciente en el
// mismo lugar que en la ficha vieja y abajo, en dos columnas, "Prescripción" (las indicaciones escritas como renglones,
// "Barra metatarsal de 3 mm bilateral", "Material … para …") y "Patología". Lo que es igual en todos los pares va una
// sola vez; lo propio de cada par, en su renglón de material. Si no entra, la letra de la prescripción se achica.
const ladoTexto = e => (e.lado === 'izq' ? 'solo izquierdo' : e.lado === 'der' ? 'solo derecho' : 'bilateral');
export function renglonElemento(e) {
  const distinto = e.lado === 'bi' && !e.sinMedida && e.izq !== e.der, det = detalleElemento(e);
  const medida = e.sinMedida ? '' : distinto ? ` de ${coma(e.izq)} mm izq. y ${coma(e.der)} mm der.` : ` de ${coma(e.altura)} mm`;
  return `${e.nombre || e.id}${medida}${distinto ? '' : ' ' + ladoTexto(e)}${det ? ` (${det})` : ''}`;
}
const textoPar = pq => pq.map(([k, v], i) => (k === 'Plantilla' ? `plantilla ${v}` : k === 'Tipo de pie' ? `pie ${v}` : `${k.toLowerCase()} ${v}`));
const mayus = s => s.charAt(0).toUpperCase() + s.slice(1);
// renglones de "INDICACIONES:" para la prescripción
export function renglonesPrescripcion(d) {
  const pares = d.pares ?? [], n = pares.length;
  if (!n) return [];
  const clave = x => JSON.stringify(x), plant = pares.map(p => textoPlantilla(p.plantilla)), elems = pares.map(p => p.elementos.map(e => [e.id + '|' + renglonElemento(e), e]));
  const comunP = plant[0].filter(q => plant.every(l => l.some(r => clave(r) === clave(q))));
  const comunE = elems[0].filter(([k]) => elems.every(l => l.some(([k2]) => k2 === k)));
  const out = [];
  if (comunP.length) out.push(mayus(textoPar(comunP).join(', ')));
  for (const [, e] of comunE) out.push(renglonElemento(e));
  pares.forEach((p, i) => {
    const propios = [...textoPar(plant[i].filter(q => !comunP.some(r => clave(r) === clave(q)))),
      ...elems[i].filter(([k]) => !comunE.some(([k2]) => k2 === k)).map(([, e]) => renglonElemento(e).replace(/^./, c => c.toLowerCase()))];
    out.push(`Material ${p.material || 'sin indicar'} para ${p.calzado || 'calzado sin indicar'}${esDeTaller(p) ? ' (a mano, en taller)' : ''}${propios.length ? ': ' + propios.join('; ') : ''}`);
  });
  return out;
}
export function pdfIndicacion(d) {
  const W = 841.89, H = 595.28, M = 22, NEGRO = '0 0 0', GRIS = '0.35 0.38 0.45';
  let ops = [];
  const texto = (x, yy, s, pt = 8, f = 'F1', color = NEGRO) => ops.push(`BT ${color} rg /${f} ${pt.toFixed(2)} Tf ${x.toFixed(2)} ${yy.toFixed(2)} Td ${lit(s)} Tj ET`);
  const linea = (x0, y0, x1, y1, g = 0.7, color = NEGRO) => ops.push(`${color} RG ${g} w ${x0.toFixed(2)} ${y0.toFixed(2)} m ${x1.toFixed(2)} ${y1.toFixed(2)} l S`);
  const Y = arriba => H - arriba;   // las medidas de la ficha vieja se toman desde el borde de arriba
  const gen = new Map(d.generales ?? []), usado = new Set(['Apellido y nombre']), v = k => { usado.add(k); return gen.get(k) ?? ''; };
  const con = (s, u) => (s && /^[\d.,]+$/.test(s) ? `${s} ${u}` : s);
  const pt = 7.5;
  // membrete
  texto(M, Y(26), 'Limablue Podología', pt, 'F2');
  texto(M, Y(35), 'Avda. Paz Soldán 225 Of. C5', pt, 'F3');
  texto(M, Y(44), 'San Isidro Lima', pt);
  texto(M, Y(53), 'Teléfono 2660665', pt);
  linea(M, Y(62), W - M, Y(62), 0.8);
  const tit = 'Ficha Anagráfica'; texto((W - ancho(tit, 11)) / 2, Y(76), tit, 11, 'F3');
  // apellido y nombre, código
  texto(M, Y(100), 'Apellido y nombre:', pt, 'F2');
  const nom = d.paciente || 'Paciente sin nombre'; let ptN = 12; while (ptN > 7 && ancho(nom, ptN, true) > 430) ptN -= 0.5;
  texto(M + ancho('Apellido y nombre:', pt, true) + 12, Y(99), nom, ptN, 'F2');
  const cod = v('Código paciente'); texto(W - M - 175, Y(100), 'Código paciente:', pt, 'F2'); if (cod) texto(W - M - 85, Y(100), cod, pt);
  // datos del paciente (columna del medio y de la derecha, como en la ficha vieja)
  const fila = (x, xv, arr, s, val) => { texto(x, Y(arr), s, pt, 'F2'); if (val) texto(xv, Y(arr), val, pt); };
  [['Peso:', con(v('Peso (kg)'), 'kg')], ['Calzado n.º:', v('Calzado n.º')], ['Altura:', con(v('Altura (cm)'), 'cm')], ['Fecha nacimiento:', v('Fecha de nacimiento')], ['Sexo:', v('Sexo')]]
    .forEach(([s, val], i) => fila(330, 408, 130 + 12 * i, s, val));
  fila(W - M - 175, W - M - 85, 154, 'Fecha de registro:', v('Fecha de registro'));
  // abajo a la izquierda: teléfono, DNI, médico y lo que haya de más
  const resto = [['Teléfono:', v('Teléfono')], ['DNI:', v('DNI')], ['Médico:', v('Médico')], ...[...gen].filter(([k]) => !usado.has(k)).map(([k, val]) => [k + ':', val])];
  resto.forEach(([s, val], i) => fila(M, M + 66, 196 + 12 * i, s, val));
  const yLinea = 196 + 12 * resto.length + 2;
  linea(M, Y(yLinea), W - M, Y(yLinea), 0.8);
  // prescripción (izquierda) y patología (derecha); la letra se achica si no entra
  const X2 = 470, AN1 = X2 - M - 14, AN2 = W - M - X2, PISO = 52, ini = yLinea + 14;
  const presc = renglonesPrescripcion(d), lados = [['Patología:', d.patologia], ['Motivo de consulta:', d.motivo]];
  const dibujarAbajo = (k, ver) => {
    const p2 = pt * k, paso = 9.2 * k; let y1 = ini, y2 = ini;
    const t1 = (x, arr, s, f = 'F1') => { if (ver) texto(x, Y(arr), s, p2, f); };
    t1(M, y1, 'Prescripción:', 'F2'); y1 += paso; t1(M, y1, 'INDICACIONES:'); y1 += paso;
    for (const r of presc) for (const l of partir(r, p2, AN1)) { t1(M, y1, l); y1 += paso; }
    for (const [s, val] of lados) {
      if (!val && s !== 'Patología:') continue;
      t1(X2, y2, s, 'F2'); y2 += paso;
      for (const l of partir(val || '', p2, AN2)) { if (l) { t1(X2, y2, l); y2 += paso; } }
      y2 += paso * 0.6;
    }
    let y3 = Math.max(y1, y2) + paso * 0.4;
    const nota = d.nota ? partir(d.nota, p2, W - 2 * M - 30) : [''];
    t1(M, y3, 'Nota:', 'F2'); nota.forEach((l, i) => { if (l) t1(M + 26, y3 + i * paso, l); }); y3 += paso * nota.length;
    return y3;
  };
  let k = 1.2; while (dibujarAbajo(k, false) > H - PISO && k > 0.5) k -= 0.05;
  dibujarAbajo(k, true);
  const fecha = d.creado ? new Date(d.creado).toLocaleDateString('es-PE') : '';
  texto(M, 26, `Indicación generada con el programa de plantillas de Lima Blue${fecha ? ' · ' + fecha : ''}. Lleva los datos para armar el diseño: no la vuelva a guardar con otro programa.`, 6.5, 'F1', GRIS);
  const paginas = [ops.join('\n')];

  // objetos del PDF
  const json = new TextEncoder().encode(JSON.stringify(d));
  let b64 = ''; for (let i = 0; i < json.length; i += 0x8000) b64 += String.fromCharCode(...json.subarray(i, i + 0x8000)); b64 = btoa(b64);
  const adjunto = MARCA + b64;
  const objs = [];   // objs[n-1] = cuerpo del objeto n
  const nP = paginas.length, primeraPag = 8;
  objs[0] = `<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles 5 0 R >> >>`;
  objs[1] = `<< /Type /Pages /Kids [${paginas.map((_, k) => `${primeraPag + 2 * k} 0 R`).join(' ')}] /Count ${nP} >>`;
  objs[2] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  objs[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`;
  objs[4] = `<< /Names [(indicacion.json) 6 0 R] >>`;
  objs[5] = `<< /Type /Filespec /F (indicacion.json) /UF (indicacion.json) /Desc (Datos de la indicacion para el programa de plantillas) /EF << /F 7 0 R >> >>`;
  objs[6] = `<< /Type /EmbeddedFile /Subtype /text#2Fplain /Length ${adjunto.length} >>\nstream\n${adjunto}\nendstream`;
  const cursiva = primeraPag + 2 * nP;   // número del objeto de la fuente cursiva (va después de las páginas)
  paginas.forEach((c, k) => {
    const cont = c;
    objs[primeraPag - 1 + 2 * k] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 ${cursiva} 0 R >> >> /Contents ${primeraPag + 2 * k + 1} 0 R >>`;
    objs[primeraPag + 2 * k] = `<< /Length ${cont.length} >>\nstream\n${cont}\nendstream`;
  });
  objs.push(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>`);
  const info = objs.length + 1;
  objs.push(`<< /Title ${lit('Indicación de plantillas · ' + (d.paciente || ''))} /Producer (Programa de plantillas Lima Blue) /Creator (Lima Blue) >>`);
  let s = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'; const offs = [];
  objs.forEach((o, k) => { offs.push(s.length); s += `${k + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  s += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}
