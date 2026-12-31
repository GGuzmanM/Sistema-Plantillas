// Historial de cada diseño (Ernesto, 2026-12-22): qué se cambió en cada paso y volver al punto que se quiera.
// Paso = { s: receta en texto, t: fecha (ms), q: qué cambió, fuera: true si quedó de lado (se volvió atrás y se siguió
// por otro camino: no se pierde, pero Deshacer y Rehacer lo saltean) }.
const f = v => String(Math.round(v * 100) / 100).replace('.', ',');
const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const PIE = { izq: 'izq.', der: 'der.' };
// no hacen un paso: se ponen solos al abrir la carpeta del paciente, o no cambian la plantilla
const CALLADOS = new Set(['version', 'paciente', 'escaneo', 'muestra', 'muestraLado', 'contacto', 'contactoForma', 'separados', 'indicadaPor']);
// un cambio de estos arrastra otras medidas: se nombra solo la causa
const CAUSAS = { producto: 'Método de fabricación', tresCuartos: 'Plantilla 3/4', horma: 'Horma', tipoDiseno: 'Tipo de diseño', medidaDesde: 'Medida desde', cuadro: 'Guía de tallas', talla: 'Talla', tipoArco: 'Tipo de arco' };
const SIMPLES = { largo: ['Largo', 'mm'], ancho: ['Ancho del antepié', 'mm'], escalaTalon: ['Ancho del talón'], copa: ['Copa', 'mm'], antepie: ['Espesor del antepié', 'mm'], arco: ['Alto de arco', 'mm'],
  arcoPos: ['Lugar de la parte más alta del arco', '%'], largoArco: ['Largo del arco', '%'], canto: ['Grosor del borde', 'mm'], alturaBorde: ['Altura del borde'], muestraBorde: ['Borde de la muestra'], orden: ['Indicación del doctor'],
  mesa: ['Fresadora'], impresora: ['Impresora'], cinta: ['Impresora de cinta'] };

function valores(nombre, a, b, u = '') {
  if (typeof a !== 'number' || typeof b !== 'number') return nombre;
  const k = u === '%' ? 100 : 1; return `${nombre}: ${f(a * k)} → ${f(b * k)}${u ? ' ' + u : ''}`;
}
function listas(a, b, nombre, detalle) {
  a = Array.isArray(a) ? a : []; b = Array.isArray(b) ? b : [];
  if (igual(a, b)) return [];
  if (a.length !== b.length) {
    const cuenta = l => { const m = new Map(); for (const x of l) m.set(nombre(x), (m.get(nombre(x)) ?? 0) + 1); return m; }, A = cuenta(a), B = cuenta(b), r = [];
    for (const [n, k] of B) if (k > (A.get(n) ?? 0)) r.push(`Se agregó ${n}`);
    for (const [n, k] of A) if (k > (B.get(n) ?? 0)) r.push(`Se quitó ${n}`);
    if (r.length) return r;
  }
  const r = []; for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] && b[i] && !igual(a[i], b[i])) r.push(nombre(a[i]) === nombre(b[i]) ? `${nombre(b[i])}: ${detalle(a[i], b[i])}` : `${nombre(a[i])} por ${nombre(b[i])}`);
  return r;
}
function elemento(a, b) {
  for (const p of ['izq', 'der']) if (a[p] !== b[p]) return `altura ${f(a[p])} → ${f(b[p])} mm${a.izq !== b.izq && a.der !== b.der ? '' : ` (${PIE[p]})`}`;
  for (const [k, t] of [['mov', 'posición'], ['giro', 'giro'], ['tam', 'tamaño'], ['caja', 'forma'], ['color', 'color']]) if (!igual(a[k], b[k])) return t;
  return 'ajuste';
}
function zona(a, b) {
  if (a.altura !== b.altura) return `altura ${f(a.altura)} → ${f(b.altura)} mm`;
  if (a.borde !== b.borde) return `borde suave ${f(a.borde)} → ${f(b.borde)} mm`;
  if (a.pie !== b.pie) return 'pie'; if (!igual(a.ovalo, b.ovalo)) return 'medidas'; if (!igual(a.puntos, b.puntos)) return 'forma o posición';
  if (a.sitio !== b.sitio) return 'nombre para la ficha';
  return 'ajuste';
}
function dibujo(a, b) { for (const [k, t] of [['texto', 'lo escrito'], ['pies', 'posición'], ['ancho', 'tamaño'], ['prof', 'profundidad'], ['forma', 'tipo'], ['color', 'color']]) if (!igual(a[k], b[k])) return t; return 'ajuste'; }
function escaneo(a, b, p) {
  const n = `Escaneo ${PIE[p]}`; if (igual(a, b)) return []; if (!b) return [`${n}: de vuelta en su lugar`];
  const A = a ?? {}, d = k => (b[k] ?? 0) - (A[k] ?? 0), r = [], g = (b.giro ?? 0) - (A.giro ?? 0), G = v => f(Math.abs(Math.round(v * 2) / 2));
  if (!igual(A.quitar, b.quitar)) r.push(b.quitar ? 'partes borradas' : 'partes recuperadas');
  if (Math.abs(g) > 1e-6) r.push(`girado ${G(g * 180 / Math.PI)}° a la ${g > 0 ? 'izquierda' : 'derecha'}`);
  if (d('inclX')) r.push(`punta ${G(d('inclX'))}° ${d('inclX') > 0 ? 'abajo' : 'arriba'}`);
  if (d('inclY')) r.push(`lado interno ${G(d('inclY'))}° ${d('inclY') * (p === 'der' ? -1 : 1) > 0 ? 'abajo' : 'arriba'}`);
  const mm = v => f(Math.round(Math.abs(v) * 10) / 10) + ' mm';
  if (d('dx')) r.push(`${mm(d('dx'))} hacia ${d('dx') * (p === 'der' ? -1 : 1) > 0 ? 'interno' : 'externo'}`);
  if (d('dy')) r.push(`${mm(d('dy'))} ${d('dy') > 0 ? 'adelante' : 'atrás'}`);
  if (d('dz')) r.push(`${mm(d('dz'))} ${d('dz') > 0 ? 'arriba' : 'abajo'}`);
  return [`${n}: ${r.join(', ') || 'ajuste'}`];
}

// Qué cambió de la receta a → b, en pocas palabras; '' = nada que merezca un paso
export function describir(a, b, { elemento: nombreEl = id => id, opcion = () => '' } = {}) {
  // un dato que la receta de antes no traía (programa anterior) no es un cambio
  const cambia = k => k in a && !CALLADOS.has(k) && !igual(a[k], b[k]), r = [];
  for (const [k, n] of Object.entries(CAUSAS)) if (cambia(k)) {
    if (k === 'tresCuartos') { r.push(!a[k] ? 'Plantilla 3/4' : !b[k] ? 'Plantilla completa' : 'Medidas de la 3/4'); break; }
    const v = opcion(k, b[k]); r.push(v ? `${n}: ${v}` : n); break;
  }
  const causa = r.length > 0;
  r.push(...listas(a.elementos, b.elementos, e => nombreEl(e.id), elemento));
  r.push(...listas(a.zonas, b.zonas, z => `${z.apofisis ? 'Descarga de apófisis' : z.tipo === 'relleno' ? 'Prótesis' : 'Descarga'} (${PIE[z.pie]})`, zona));
  r.push(...listas(a.dibujosBase, b.dibujosBase, d => `Dibujo "${d.nombre}"`, dibujo));
  if (cambia('correcciones')) {
    const A = a.correcciones ?? {}, B = b.correcciones ?? {};
    for (const [k, n] of [['arcoMedial', 'Subir o bajar el arco'], ['moverApice', 'Mover sali'], ['alza', 'Alza']]) {
      const x = A[k] ?? [0, 0], y = B[k] ?? [0, 0], i = x[0] !== y[0] ? 0 : 1; if (igual(x, y)) continue;
      r.push(valores(n + (x[0] !== y[0] && x[1] !== y[1] ? '' : i ? ' der.' : ' izq.'), x[i], y[i], 'mm'));
    }
    if (A.alzaTipo !== B.alzaTipo && [A, B].every(c => c.alza?.some(v => v > 0))) r.push('Tipo de alza');
  }
  if (cambia('contorno')) r.push(b.contorno?.borde === 'editada' ? 'Contorno editado' : b.contorno ? 'Forma de la muestra' : 'Forma de la horma');
  if ('escaneoAjuste' in a) for (const p of ['izq', 'der']) r.push(...escaneo(a.escaneoAjuste?.[p], b.escaneoAjuste?.[p], p));
  if (['margenPulido', 'margenLados', 'margenTalon'].some(cambia) && !causa) r.push('Margen para pulir');
  if (['material', 'materialEva', 'materialResina'].some(cambia) && !causa) { const v = opcion('material', b.material); r.push(v ? `Material: ${v}` : 'Material'); }
  if (!causa) {
    for (const [k, [n, u]] of Object.entries(SIMPLES)) if (cambia(k)) r.push(valores(n, a[k], b[k], u));
    for (const k of new Set([...Object.keys(a.der ?? {}), ...Object.keys(b.der ?? {})])) if (!igual(a.der?.[k], b.der?.[k])) r.push(valores((SIMPLES[k]?.[0] ?? k) + ' der.', a.der?.[k] ?? a[k], b.der?.[k] ?? b[k], SIMPLES[k]?.[1]));
  }
  if (!r.length) return Object.keys(b).some(cambia) ? 'Ajuste' : '';
  return r.slice(0, 2).join(' · ') + (r.length > 2 ? ` y ${r.length - 2} más` : '');
}

// ---- Archivo cambios.json del diseño: cada valor distinto se guarda una sola vez (casi todo se repite entre pasos) ----
export function empaquetar(pila, pos) {
  const valoresJ = [], num = new Map();
  const pasos = pila.map(p => ({ t: p.t, q: p.q, ...(p.fuera ? { fuera: true } : {}), r: Object.entries(JSON.parse(p.s)).map(([k, v]) => {
    const j = JSON.stringify([k, v]); if (!num.has(j)) { num.set(j, valoresJ.length); valoresJ.push([k, v]); } return num.get(j); }) }));
  return JSON.stringify({ version: 1, pos, valores: valoresJ, pasos });
}
// null si no hay historial o no se puede leer; el nombre del paciente es el de ahora (pudo cambiarse en Inicio)
export function desempaquetar(d, paciente) {
  try {
    if (d?.version !== 1 || !Array.isArray(d.pasos) || !d.pasos.length) return null;
    const pila = d.pasos.map(p => {
      const r = Object.fromEntries(p.r.map(i => { if (!Array.isArray(d.valores[i])) throw new Error('dañado'); return d.valores[i]; })); if ('paciente' in r) r.paciente = paciente ?? r.paciente;
      return { s: JSON.stringify(r), t: +p.t || 0, q: String(p.q ?? 'Cambio').slice(0, 300), ...(p.fuera === true ? { fuera: true } : {}) };
    });
    const pos = Number.isInteger(d.pos) && pila[d.pos] && !pila[d.pos].fuera ? d.pos : pila.findLastIndex(p => !p.fuera);
    return pos < 0 ? null : { pila, pos };
  } catch { return null; }
}

// ---- Panel ----
const dia = t => { const d = new Date(t), h = new Date(), a = new Date(); a.setDate(h.getDate() - 1); return d.toDateString() === h.toDateString() ? 'Hoy' : d.toDateString() === a.toDateString() ? 'Ayer' : d.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }); };
export function crearPanelHistorial({ panel, boton, leer, ir }) {
  const lista = panel.querySelector('ol'); let vistos = [];
  function pintar() {
    if (panel.hidden) return;
    const { pila, pos } = leer(), arriba = lista.scrollTop; let ult = null; lista.textContent = ''; vistos = pila;
    for (let i = pila.length - 1; i >= 0; i--) {
      const p = pila[i], d = p.t ? dia(p.t) : '';
      if (d !== ult) { const h = document.createElement('li'); h.className = 'dia'; h.textContent = ult = d; lista.append(h); }
      const li = document.createElement('li'), b = document.createElement('button'), q = document.createElement('span'), t = document.createElement('time');
      b.type = 'button'; b.dataset.paso = i; b.className = i === pos ? 'actual' : p.fuera ? 'fuera' : i > pos ? 'despues' : '';
      if (i === pos) b.setAttribute('aria-current', 'step');
      b.title = i === pos ? 'Así está el diseño ahora' : p.fuera ? 'Quedó de lado al volver atrás y seguir con otra cosa. Clic para recuperarlo' : i > pos ? 'Deshecho. Clic para rehacer hasta aquí' : 'Clic para volver a este punto';
      q.textContent = p.q; t.textContent = p.t ? new Date(p.t).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
      b.append(q, t); li.append(b); lista.append(li);
    }
    lista.scrollTop = arriba;
  }
  const abrir = si => { panel.hidden = !si; boton.setAttribute('aria-expanded', String(si)); boton.classList.toggle('activo', si); if (si) { pintar(); lista.querySelector('.actual')?.scrollIntoView({ block: 'nearest' }); } };
  boton.addEventListener('click', () => abrir(panel.hidden));
  panel.querySelector('[data-cerrar]').addEventListener('click', () => { abrir(false); boton.focus(); });
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); abrir(false); boton.focus(); } });
  lista.addEventListener('click', e => { const b = e.target.closest('[data-paso]'); if (b) ir(vistos[+b.dataset.paso]); });
  return { pintar, abrir };
}
