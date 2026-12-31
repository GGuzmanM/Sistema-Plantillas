// Pantalla de diseño nueva (Ernesto, 2026-12-16): la maqueta "Un submódulo a la vez" (pruebas/maqueta_interfaz.html#1)
// pasada al programa. No cambia lo que hace cada control: solo los ordena. Los módulos (1. Base … 4. Exportar) van
// arriba; cada módulo muestra un submódulo a la vez (sus mismas secciones de siempre) en el panel azul, con pestañas
// arriba, "Atrás" / "Seguir" abajo y "Ver todo" para verlos seguidos. Los números llevan una barra al lado.
// La pantalla de antes quedó entera en app_borrador/ (se abre en /app_borrador/).
// app.js lee la biblioteca antes de armar el panel (await al empezar): se espera a que estén los títulos de las secciones
while (!document.querySelector('main > aside section > h2 .plegar') || !document.querySelector('.modulos [data-modulo].activo')) await new Promise(r => setTimeout(r, 50));
const $ = id => document.getElementById(id);
const aside = document.querySelector('main > aside'), header = document.querySelector('header');
document.body.classList.add('nd');

// ---- los módulos pasan a la barra de arriba (el mismo nav: sus botones siguen haciendo lo mismo) ----
const nav = aside.querySelector('.modulos');
header.querySelector('#proyectoActual')?.after(nav);

// ---- todas las secciones abiertas: en la pantalla nueva no se pliegan (el título va grande arriba) ----
aside.querySelectorAll('section.cerrada > h2 .plegar').forEach(b => b.click());

// ---- armado del panel: pestañas arriba, cuerpo, Atrás / Seguir abajo ----
const subs = document.createElement('div'); subs.className = 'nd-subs';
subs.innerHTML = '<div role="tablist" aria-label="Submódulos"></div><label class="nd-todo"><input type="checkbox" id="ndTodo"> Ver todo</label>';
const pie = document.createElement('div'); pie.className = 'nd-pie';
pie.innerHTML = '<button type="button" id="ndAtras">Atrás</button><button type="button" id="ndSeguir" class="nd-sig"></button>';
const titulo = document.createElement('div'); titulo.className = 'nd-titulo';
titulo.innerHTML = '<h2 id="ndTit"></h2><p id="ndSub"></p>';
aside.prepend(subs); subs.after(titulo); aside.parentElement.insertBefore(pie, aside.nextSibling);
// el pie va dentro de una columna junto al panel, para que quede fijo abajo
const col = document.createElement('div'); col.className = 'nd-col';
aside.parentElement.insertBefore(col, aside); col.append(aside, pie);

// chips de lo que va del diseño, arriba del 3D (los mismos resúmenes de cada sección)
const vaa = document.createElement('div'); vaa.className = 'nd-vaa'; vaa.setAttribute('aria-label', 'Lo que va del diseño');
document.querySelector('.visor').append(vaa);

const SUB = {
  Paciente: 'La carpeta del paciente en Baro: carga el escaneo y las muestras.',
  'Escaneo y muestra': 'El escaneo se ve sobre la plantilla; la muestra, debajo en la vista Arriba.',
  Plantilla: 'Método, material, calzado, tipo de diseño y horma.',
  'Medidas y alturas': 'Talla, largo, anchos y alturas de la plantilla.',
  Correcciones: 'Se suman a la horma, en cada pie. Suben o bajan solo el arco, sin cambiar la copa, el talón ni el antepié.',
  Elementos: 'Agregue elementos y arrástrelos en el 3D para ubicarlos (Ctrl + arrastrar para girarlos).',
  'Fresadora (EVA)': 'El bloque, la mesa y el material con que se arma el G-code.',
  'Impresión 3D': 'La impresora y el material; el STL se genera en 4. Exportar.',
  Revisión: 'Lo que conviene mirar antes de fabricar.',
  Archivos: 'Los archivos del par, con el material y el calzado en el nombre.',
};
const ORDEN = ['base', 'diseno', 'produccion', 'exportar'];
const nombreDe = s => (s.querySelector(':scope > h2 .texto')?.textContent ?? s.querySelector('h2')?.firstChild?.textContent ?? s.querySelector('h2')?.textContent ?? '').trim();
const modulo = () => nav.querySelector('[data-modulo].activo')?.dataset.modulo ?? 'base';
// las secciones del módulo que se ven; Revisión solo en 4. Exportar (en los otros va su resumen arriba del 3D)
const delModulo = m => [...aside.querySelectorAll(':scope > section')].filter(s => !s.hidden && s.dataset.en.split(' ').includes(m)
  && !(nombreDe(s) === 'Revisión' && m !== 'exportar') && (s.querySelector(':scope > h2') || [...s.children].some(c => !c.hidden)));
let elegida = {}, todo = false;
// lo que se dibuja sobre el 3D: se prende y apaga con un clic en su resumen de abajo (Ernesto, 16/12)
let capas = { medidas: true, elementos: true };
try { capas = { ...capas, ...JSON.parse(localStorage.getItem('plantillas.ndCapas') ?? '{}') }; } catch { /* */ }
// "Elementos" apagado también oculta los elementos en el 3D (app.js mira esto al pintar la plantilla)
window.plantillasVerElementos = capas.elementos;
try { todo = localStorage.getItem('plantillas.ndTodo') === '1'; } catch { /* sin almacenamiento */ }
$('ndTodo').checked = todo;

function pintar() {
  const m = modulo(), L = delModulo(m);
  let i = Math.min(elegida[m] ?? 0, L.length - 1); if (i < 0) i = 0; elegida[m] = i;
  aside.querySelectorAll(':scope > section').forEach(s => s.classList.toggle('nd-fuera', !L.includes(s) || (!todo && s !== L[i])));
  // una sección que el programa cerró (al abrir otro proyecto, por ejemplo) se vuelve a abrir
  L.forEach(s => { if (s.classList.contains('cerrada')) s.querySelector(':scope > h2 .plegar')?.click(); });
  subs.querySelector('[role=tablist]').innerHTML = L.map((s, j) => `<button type="button" role="tab" data-nd="${j}" aria-selected="${!todo && j === i}">${nombreDe(s)}</button>`).join('');
  aside.classList.toggle('nd-vertodo', todo);
  const n = nombreDe(L[i] ?? document.createElement('i'));
  titulo.hidden = todo; $('ndTit').textContent = n; $('ndSub').textContent = SUB[n] ?? '';
  // Atrás / Seguir: dentro del módulo, y del último submódulo al módulo siguiente
  const k = ORDEN.indexOf(m), sigMod = ORDEN[k + 1], antMod = ORDEN[k - 1];
  const tabNombre = x => nav.querySelector(`[data-modulo="${x}"]`)?.textContent.trim();
  $('ndAtras').hidden = !(todo ? antMod : i > 0 || antMod);
  const ultimo = todo || i >= L.length - 1;
  $('ndSeguir').hidden = ultimo && !sigMod;
  $('ndSeguir').textContent = ultimo ? `Seguir a ${tabNombre(sigMod) ?? ''}` : `Seguir: ${nombreDe(L[i + 1])}`;
  pintarVaa();
}
function pintarVaa() {
  // solo se rehace si cambió algo: si se rehiciera a cada rato, el clic en Medidas o Elementos se perdía (Ernesto, 16/12)
  const html = [...aside.querySelectorAll(':scope > section > h2 .plegar')].map(b => {
    const s = b.closest('section'), t = b.querySelector('.texto')?.textContent.trim(), r = b.querySelector('.resumen')?.textContent.trim();
    // el resumen del diseño se ve igual en todos los módulos (Ernesto, 16/12): Paciente, Escaneo, Plantilla, Medidas,
    // Correcciones, Elementos y Revisión; lo de fabricar (Fresadora, Impresión, Archivos…) solo en su módulo
    const capa = { 'Medidas y alturas': 'medidas', Elementos: 'elementos' }[t];
    const deDiseno = s.dataset.en.split(' ').some(m => m === 'base' || m === 'diseno');
    if (s.hidden && !deDiseno) return '';
    if (t === 'Escaneo y muestra' || t === 'Plantilla') return '';   // Ernesto, 16/12: no hace falta verlos abajo
    if (r && capa) return `<button type="button" data-capa="${capa}" aria-pressed="${!!capas[capa]}" title="${capas[capa] ? 'Ocultar' : 'Mostrar'} ${capa === 'medidas' ? 'las medidas' : 'los elementos'} en el 3D"><b>${esc(t)}</b> ${esc(r)}</button>`;
    return r ? `<span><b>${esc(t)}</b> ${esc(r)}</span>` : '';
  }).join('');
  if (html !== vaa.dataset.html) { vaa.innerHTML = html; vaa.dataset.html = html; }
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

subs.addEventListener('click', ev => {
  const b = ev.target.closest('[data-nd]'); if (!b) return;
  const m = modulo(), j = +b.dataset.nd;
  if (todo) { delModulo(m)[j]?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  elegida[m] = j; pintar(); aside.scrollTop = 0;
});
$('ndTodo').addEventListener('change', ev => { todo = ev.target.checked; try { localStorage.setItem('plantillas.ndTodo', todo ? '1' : '0'); } catch { /* */ } pintar(); });
const irModulo = (m, ultimo) => { const b = nav.querySelector(`[data-modulo="${m}"]`); if (!b) return; b.click(); if (ultimo) elegida[m] = 99; pintar(); aside.scrollTop = 0; };
$('ndSeguir').addEventListener('click', () => {
  const m = modulo(), L = delModulo(m), i = elegida[m] ?? 0;
  if (!todo && i < L.length - 1) { elegida[m] = i + 1; pintar(); aside.scrollTop = 0; } else irModulo(ORDEN[ORDEN.indexOf(m) + 1]);
});
$('ndAtras').addEventListener('click', () => {
  const m = modulo(), i = elegida[m] ?? 0;
  if (!todo && i > 0) { elegida[m] = i - 1; pintar(); aside.scrollTop = 0; } else irModulo(ORDEN[ORDEN.indexOf(m) - 1], true);
});
// al cambiar de módulo con las pestañas de arriba, empieza por su primer submódulo
nav.addEventListener('click', ev => { const b = ev.target.closest('[data-modulo]'); if (b) { elegida[b.dataset.modulo] = 0; requestAnimationFrame(() => { pintar(); aside.scrollTop = 0; }); } });
// el programa muestra u oculta secciones solo (3. EVA o Imprimir, ajustes de la cinta…): se vuelve a armar
let pend = 0;
const otraVez = () => { if (!pend) pend = requestAnimationFrame(() => { pend = 0; pintar(); }); };
new MutationObserver(otraVez).observe(aside, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(otraVez).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] });
new MutationObserver(() => { if (!pend) pend = requestAnimationFrame(() => { pend = 0; pintarVaa(); }); }).observe(aside, { subtree: true, characterData: true, childList: true });

// ---- "Ir" de la ventana "Revise antes de exportar" (30/12): abre el módulo y el submódulo donde está ese control y lo
// resalta un momento. Devuelve false si el control no está en el panel (entonces app.js solo lo acerca a la vista).
window.plantillasMostrar = el => {
  let s = el?.closest('section'); while (s && s.parentElement !== aside) s = s.parentElement.closest('section'); if (!s) return false;
  const mods = s.dataset.en.split(' '), m = mods.includes(modulo()) ? modulo() : mods.find(x => ORDEN.includes(x)); if (!m) return false;
  if (m !== modulo()) nav.querySelector(`[data-modulo="${m}"]`)?.click();
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const j = delModulo(m).indexOf(s); if (j >= 0 && !todo) elegida[m] = j;
    pintar(); el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('nd-resalta'); setTimeout(() => el.classList.remove('nd-resalta'), 1800);
  }));
  return true;
};

// ---- barra al lado de cada número (como la maqueta): mueve el número y avisa al programa igual que si se escribiera ----
function ponerBarras(raiz = aside) {
  raiz.querySelectorAll('.fila .campo > input[type=number]:not([data-nd-barra])').forEach(n => {
    if (n.min === '' || n.max === '') return;
    n.dataset.ndBarra = '1';
    // una barra por fila: en las filas por pie (copa, arco…) va con el izquierdo y se oculta si se separan los pies
    if (n.closest('.fila').querySelector('.nd-barra')) return;
    const r = document.createElement('input'); r.type = 'range'; r.className = 'nd-barra'; r.min = n.min; r.max = n.max; r.step = n.step || 'any';
    r.tabIndex = -1; r.setAttribute('aria-hidden', 'true');
    const fila = n.closest('.fila'); fila.classList.add('nd-con-barra'); n.closest('.campo').before(r);
    const sync = () => { if (document.activeElement !== r) { r.value = n.value; } r.disabled = n.disabled || n.readOnly;
      r.hidden = n.closest('.campo').querySelectorAll('input[type=number]:not([hidden])').length > 1; r.style.setProperty('--p', (r.value - r.min) / ((r.max - r.min) || 1)); };
    r.addEventListener('input', () => { n.value = r.value; r.style.setProperty('--p', (r.value - r.min) / ((r.max - r.min) || 1)); n.dispatchEvent(new Event('input', { bubbles: true })); });
    r.addEventListener('change', () => n.dispatchEvent(new Event('change', { bubbles: true })));
    n.addEventListener('input', sync); n.addEventListener('change', sync);
    barras.push(sync); sync();
  });
}
const barras = [];
ponerBarras();
// el programa cambia los números sin avisar (al cambiar la talla, abrir un proyecto…): se acomodan las barras
setInterval(() => { if (!document.hidden) barras.forEach(f => f()); }, 400);


// ---- Horma: botones con la silueta de cada horma (manejan el mismo selector #horma, que queda oculto) ----
const leerBib = async r => (await fetch('../biblioteca/' + r)).json();
const selHorma = $('horma'), cajaHorma = document.createElement('div');
cajaHorma.className = 'botones-tipo nd-hormas'; cajaHorma.setAttribute('role', 'radiogroup'); cajaHorma.setAttribute('aria-label', 'Horma');
selHorma.closest('.fila').classList.add('nd-fila-horma'); selHorma.after(cajaHorma); selHorma.hidden = true;
const siluetas = {};
async function armarHormas() {
  try {
    const { prepararHorma, hormaConContorno } = await import('../motor/plantilla.js');
    const bib = await leerBib('biblioteca.json');
    for (const o of selHorma.options) {
      const mh = bib.hormas.find(h => h.id === o.value); if (!mh || siluetas[o.value]) continue;
      const b = mh.base ? bib.hormas.find(h => h.id === mh.base) : mh;
      let h = prepararHorma(await leerBib(b.archivo), b.ref, { ...b.op, relieve: mh.relieve, copaLado: mh.copaLado });
      if (mh.contorno) h = hormaConContorno(h, (await leerBib(mh.contorno)).puntos);
      const c = h.cont; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < c.x.length; i++) { x0 = Math.min(x0, c.x[i]); x1 = Math.max(x1, c.x[i]); y0 = Math.min(y0, c.y[i]); y1 = Math.max(y1, c.y[i]); }
      const k = 76 / (x1 - x0), pts = [];
      for (let i = 0; i < c.x.length; i += 4) pts.push(`${(1 + (c.x[i] - x0) * k).toFixed(1)},${(1 + (y1 - c.y[i]) * k).toFixed(1)}`);
      siluetas[o.value] = { svg: `<svg viewBox="0 0 78 ${(2 + (y1 - y0) * k).toFixed(1)}" width="78" aria-hidden="true"><path d="M${pts.join('L')}Z" fill="currentColor" opacity=".9"/></svg>`, tipo: mh.tipo };
    }
  } catch (e) { console.warn('Siluetas de horma:', e); }
  pintarHormas();
}
function pintarHormas() {
  cajaHorma.innerHTML = [...selHorma.options].filter(o => !o.hidden && !o.disabled).map(o => `<button type="button" role="radio" data-horma="${esc(o.value)}" aria-checked="${o.value === selHorma.value}" class="${o.value === selHorma.value ? 'activo' : ''}">
      ${siluetas[o.value]?.svg ?? ''}<span class="bt-nombre">${esc(o.text)}</span>${siluetas[o.value]?.tipo ? `<span class="bt-dato">${siluetas[o.value].tipo === 'delgado' ? 'delgada' : 'estándar'}</span>` : ''}</button>`).join('');
  cajaHorma.dataset.valor = selHorma.value; cajaHorma.dataset.n = selHorma.options.length;
}
cajaHorma.addEventListener('click', ev => {
  const b = ev.target.closest('[data-horma]'); if (!b || selHorma.disabled) return;
  selHorma.value = b.dataset.horma; selHorma.dispatchEvent(new Event('change', { bubbles: true })); pintarHormas();
});
selHorma.addEventListener('change', pintarHormas);
// el programa cambia la horma solo (al abrir un proyecto): se repinta
setInterval(() => { if (cajaHorma.dataset.valor !== selHorma.value || +cajaHorma.dataset.n !== selHorma.options.length) armarHormas(); }, 500);
armarHormas();

// ---- Ventana "Agregar elemento": las tarjetas con la silueta azul de la Biblioteca ----
const CON_IMAGEN = ['cuna_ext_antepie', 'cuna_int_antepie', 'cuna_ext_retropie', 'cuna_int_retropie', 'cuna_antisupinacion', 'arco_lateral', 'oliva', 'barra_metatarsal'];
$('ventanaElementos').classList.add('nd-ve');
new MutationObserver(() => {
  $('veLista').querySelectorAll('.ve-tarjeta:not(.nd-lista)').forEach(t => {
    t.classList.add('nd-lista');
    const id = t.dataset.agregar, cv = t.querySelector('canvas');
    if (CON_IMAGEN.includes(id) && cv) {
      const i = document.createElement('i'); i.className = 'sil'; i.setAttribute('aria-hidden', 'true');
      i.style.setProperty('--im', `url(../biblioteca/imagenes/${id}.png)`); cv.replaceWith(i);
    }
    const m = /·\s*([\d,]+)\s*mm(.*)$/.exec(t.title ?? '');
    if (m) { const p = document.createElement('span'); p.className = 'nd-mm'; p.innerHTML = `<b>${m[1]}</b> mm${m[2] ? ' hondo' : ''}`; t.append(p); }
  });
}).observe($('veLista'), { childList: true });


// ---- Largo y ancho dibujados sobre el 3D, en Medidas y alturas (Ernesto, 2026-12-16; solo esos dos) ----
// El largo va al costado del pie izquierdo; el ancho arriba de la punta para no tapar la plantilla. El ancho se toma
// como el motor (medidas: banda 0,55–0,9 del largo, el punto del borde más afuera de cada lado) y las guías punteadas
// bajan justo a esos puntos. Los números son los mismos de los casilleros (sin el margen para pulir).
const cotasSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
cotasSvg.classList.add('nd-cotas'); cotasSvg.setAttribute('aria-hidden', 'true');
document.querySelector('.visor').append(cotasSvg);
const f1 = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
vaa.addEventListener('pointerdown', ev => { if (ev.button === 0 && ev.target.closest('[data-capa]')) ev.stopPropagation(); });
vaa.addEventListener('click', ev => {
  const b = ev.target.closest('[data-capa]'); if (!b) return;
  ev.stopPropagation();
  capas[b.dataset.capa] = !capas[b.dataset.capa];
  try { localStorage.setItem('plantillas.ndCapas', JSON.stringify(capas)); } catch { /* */ }
  window.plantillasVerElementos = capas.elementos;
  if (b.dataset.capa === 'elementos') window.plantillasDiseno?.redibujar?.();
  pintarVaa(); pedirCotas();
});
// dónde está cada elemento en la plantilla: el punto que más sube (se guarda por plantilla generada)
const puntosElem = new WeakMap();
function centrosElementos(g) {
  if (puntosElem.has(g)) return puntosElem.get(g);
  const L = (g.aportes ?? []).map((ap, k) => { let m = 0, i0 = -1; if (ap) for (let i = 0; i < ap.length; i++) if (Math.abs(ap[i]) > m) { m = Math.abs(ap[i]); i0 = i; }
    return i0 < 0 ? null : { x: g.x[i0], y: g.y[i0], z: g.z[i0], ref: g.p?.elementos?.[k]?.ref ?? k, alto: g.p?.elementos?.[k]?.altura }; }).filter(Boolean);
  puntosElem.set(g, L); return L;
}
function dibujarCotas() {
  const pd = window.plantillasDiseno, lz = $('lienzo');
  if (!pd || !lz || !capas.medidas) { cotasSvg.innerHTML = ''; return; }
  const v = pd.enVista().find(x => x.pie === 'izq') ?? pd.enVista()[0]; if (!v) { cotasSvg.innerHTML = ''; return; }
  const rv = cotasSvg.parentElement.getBoundingClientRect(), rl = lz.getBoundingClientRect();
  Object.assign(cotasSvg.style, { left: rl.left - rv.left + 'px', top: rl.top - rv.top + 'px', width: rl.width + 'px', height: rl.height + 'px' });
  const P = a => { const q = pd.visor.proyectar(a); return q && q.visible ? [+q.x.toFixed(1), +q.y.toFixed(1)] : null; };
  const etq = (x, y, t) => { const w = t.length * 7.2 + 20; return `<g transform="translate(${x} ${y})"><rect x="${-w / 2}" y="-12" width="${w}" height="24" rx="12"/><text y="4.5">${t}</text></g>`; };
  const linea = (a, b, t) => { const A = P(a), B = P(b); return A && B ? `<path d="M${A}L${B}"/><circle cx="${A[0]}" cy="${A[1]}" r="3.5"/><circle cx="${B[0]}" cy="${B[1]}" r="3.5"/>${etq((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, t)}` : ''; };
  let h = '';
  // Ernesto, 16/12: con "Elementos" prendido no hace falta el nombre encima; el botón solo muestra u oculta los elementos.
  // (las etiquetas quedan aquí apagadas por si se vuelven a pedir)
  if (capas.elementos && false) {
    // las etiquetas no se pisan: si chocan con otra, suben; una línea fina las une con su punto
    const puestas = [];
    for (const w of pd.enVista()) for (const c of centrosElementos(w.g)) {
      const e = pd.elemento?.(c.ref), A = P([c.x + w.ox, c.y, c.z + 0.5]); if (!e || !A || !(Math.abs(c.alto) > 0)) continue;
      const t = `${esc(e.nombre)} ${f1(c.alto)} mm`, an = t.length * 7.2 + 20; let y = A[1] - 24;
      for (let k = 0; k < 12 && puestas.some(q => Math.abs(q.x - A[0]) < (q.an + an) / 2 + 4 && Math.abs(q.y - y) < 27); k++) y -= 28;
      puestas.push({ x: A[0], y, an });
      h += `<path class="guia" d="M${A}L${A[0]},${y + 12}"/><circle cx="${A[0]}" cy="${A[1]}" r="4"/>${etq(A[0], y, t)}`;
    }
  }
  if (!capas.medidas) { cotasSvg.innerHTML = h; return; }
  const g = v.g, ox = v.ox, nr = g.nr;
  let xm = 1e9, y0 = 1e9, y1 = -1e9, talon = null, punta = null;
  for (let i = 0; i < g.ns; i++) { const q = i * nr; xm = Math.min(xm, g.x[q]);
    if (g.y[q] < y0) { y0 = g.y[q]; talon = [g.x[q], g.y[q]]; } if (g.y[q] > y1) { y1 = g.y[q]; punta = [g.x[q], g.y[q]]; } }
  const x = xm + ox - 14;
  // guías punteadas del largo (Ernesto, 16/12): de la punta y del talón hasta la línea, como en el ancho
  for (const p of [talon, punta]) { const X = P([p[0] + ox, p[1], 0]), Y = P([x, p[1], 0]); if (X && Y) h += `<path class="guia" d="M${X}L${Y}"/><circle cx="${X[0]}" cy="${X[1]}" r="2.5"/>`; }
  h += linea([x, y0, 0], [x, y1, 0], `Largo ${f1(+$('largo').value)} mm`);
  const base = g.p?.tresCuartos && g.p.largo > 0 ? g.p.largo : y1 - y0; let a = null, b = null;
  for (let i = 0; i < g.ns; i++) { const q = i * nr, t = (g.y[q] - y0) / base; if (t > .55 && t < .9) { if (!a || g.x[q] < a[0]) a = [g.x[q], g.y[q]]; if (!b || g.x[q] > b[0]) b = [g.x[q], g.y[q]]; } }
  if (a && b) {
    const yA = y1 + 14, A2 = [a[0] + ox, yA, 0], B2 = [b[0] + ox, yA, 0];
    for (const [p, q] of [[a, A2], [b, B2]]) { const X = P([p[0] + ox, p[1], 0]), Y = P(q); if (X && Y) h += `<path class="guia" d="M${X}L${Y}"/><circle cx="${X[0]}" cy="${X[1]}" r="2.5"/>`; }
    h += linea(A2, B2, `Ancho ${f1(+$('anchoAntepie').value)} mm`);
  }
  // alturas (Ernesto, 16/12): arco, copa y espesor de la plantilla, cada una con una línea vertical desde el piso hasta
  // donde se mide (en la vista de arriba queda el punto con su etiqueta). Los números son los de los casilleros
  // (pie izquierdo; el arco con su corrección medial)
  {
    const L = y1 - y0; let arco = -1, copa = -1;
    for (let i = 0; i < g.ns; i++) { const q = i * nr, t = (g.y[q] - y0) / L;
      if (t > .2 && t < .7 && (arco < 0 || g.z[q] > g.z[arco])) arco = q;
      if (t < .2 && (copa < 0 || g.z[q] > g.z[copa])) copa = q; }
    // arco más bajo que la copa (21/12): el punto más alto es de la copa; la cota va en la cima del arco, lado interno
    if (g.p?.arcoBajo != null) { const s = g.p.lado === 'der' ? -1 : 1; arco = -1;
      for (let i = 0; i < g.ns; i++) { const q = i * nr, d = Math.abs((g.y[q] - y0) / base - g.p.arcoBajo); if (d < .012 && (arco < 0 || g.x[q] * s > g.x[arco] * s)) arco = q; } }
    // espesor: el punto de arriba más cercano al centro del antepié (75 % del largo)
    const cx = a && b ? (a[0] + b[0]) / 2 : 0, cy = y0 + .75 * L; let esp = -1, dm = 1e9;
    for (let i = 0; i < g.x.length; i++) { const d = (g.x[i] - cx) ** 2 + (g.y[i] - cy) ** 2; if (d < dm) { dm = d; esp = i; } }
    const num = id => +($(id)?.value || 0);
    // cada altura como cota, igual que el largo y el ancho (Ernesto, 16/12): la línea va al costado de la plantilla
    // (dx = hacia qué lado), con guías punteadas desde el piso y desde la superficie hasta ella y la etiqueta al medio.
    // Vista desde arriba la línea queda de canto: se ve el punto con su etiqueta
    const alto = (i, t, dx, xBorde) => { if (i < 0) return '';
      const x0 = g.x[i] + ox, yy = g.y[i], zb = 0, zt = g.z[i],   // desde el piso (la base es plana en z = 0)
            xl = (xBorde ?? g.x[i]) + ox + dx * 14;
      const Xb = P([x0, yy, zb]), Xt = P([x0, yy, zt]), Lb = P([xl, yy, zb]), Lt = P([xl, yy, zt]); if (!Xb || !Xt || !Lb || !Lt) return '';
      const largo = Math.hypot(Lt[0] - Lb[0], Lt[1] - Lb[1]);
      if (largo < 6) { const w = t.length * 7.2 + 20, lx = Xt[0] + dx * (w / 2 + 14);
        return `<circle cx="${Xt[0]}" cy="${Xt[1]}" r="3.5"/><path class="guia" d="M${Xt}L${lx - dx * w / 2},${Xt[1]}"/>${etq(lx, Xt[1], t)}`; }
      return `<path class="guia" d="M${Xb}L${Lb}"/><path class="guia" d="M${Xt}L${Lt}"/><circle cx="${Xt[0]}" cy="${Xt[1]}" r="2.5"/>`
        + `<path d="M${Lb}L${Lt}"/><circle cx="${Lb[0]}" cy="${Lb[1]}" r="3.5"/><circle cx="${Lt[0]}" cy="${Lt[1]}" r="3.5"/>`
        + etq((Lb[0] + Lt[0]) / 2 + dx * (t.length * 3.6 + 16), (Lb[1] + Lt[1]) / 2, t); };
    const lado = arco >= 0 && g.x[arco] < cx ? -1 : 1;
    h += alto(arco, `Arco ${f1(num('arco') + num('corrArcoIzq'))} mm`, lado);
    h += alto(copa, `Copa ${f1(num('copa'))} mm`, g.x[copa] < cx ? -1 : 1);
    // espesor: se mide en el centro del antepié y la cota va afuera, pasando el borde del lado de afuera
    { let k = -1; for (let i = 0; i < g.ns; i++) { const q = i * nr; if (Math.abs((g.y[q] - y0) / L - .75) < .03 && (k < 0 || g.x[q] * -lado > g.x[k] * -lado)) k = q; }
      h += alto(esp, `Espesor ${f1(num('antepie'))} mm`, -lado, k >= 0 ? g.x[k] : undefined); }
  }
  cotasSvg.innerHTML = h;
}
let esperaCotas = 0;
const pedirCotas = () => { if (!esperaCotas) esperaCotas = requestAnimationFrame(() => { esperaCotas = 0; dibujarCotas(); }); };
(async () => {
  while (!window.plantillasDiseno) await new Promise(r => setTimeout(r, 100));
  window.plantillasDiseno.visor.alDibujar(pedirCotas);
  if (!capas.elementos) window.plantillasDiseno.redibujar?.();   // se abrió con los elementos apagados
  pedirCotas();
})();
subs.addEventListener('click', pedirCotas); nav.addEventListener('click', pedirCotas); $('ndTodo').addEventListener('change', pedirCotas);
$('ndSeguir').addEventListener('click', pedirCotas); $('ndAtras').addEventListener('click', pedirCotas);
addEventListener('resize', pedirCotas);
// los resúmenes (medidas, elementos, revisión) van abajo, justo encima de la ayuda (Ernesto, 16/12: ahí sobra espacio)
// con el gráfico de Corte abierto, los resúmenes suben encima del gráfico para no taparlo
const bajarVaa = () => { const vi = vaa.parentElement, pc = $('panelCorte'), ay = document.querySelector('.visor .ayuda');
  const tapa = pc && !pc.hidden ? pc : ay && !ay.hidden ? ay : null;
  vaa.style.setProperty('--nd-bajo', (tapa ? Math.max(14, vi.getBoundingClientRect().bottom - tapa.getBoundingClientRect().top + 8) : 14) + 'px'); };
addEventListener('resize', bajarVaa); new ResizeObserver(bajarVaa).observe(vaa.parentElement); bajarVaa();
if ($('panelCorte')) { new MutationObserver(bajarVaa).observe($('panelCorte'), { attributes: true, attributeFilter: ['hidden'] }); new ResizeObserver(bajarVaa).observe($('panelCorte')); }

// ---- los mensajes del programa, flotando sobre el 3D (16/12) ----
// El renglón #mensaje vive en la sección de Exportar, así que en Base y Diseño no se veía: al apretar Descarga o
// Prótesis no aparecía "clic en la plantilla para poner los puntos…" y parecía que no hacían nada. Se copia aquí
// cada mensaje nuevo; se va solo (los de error duran más) o con un clic.
{
  const orig = $('mensaje'), flot = document.createElement('div');
  flot.className = 'nd-msg'; flot.hidden = true; flot.title = 'Clic para cerrar';
  document.querySelector('.visor').append(flot);
  let reloj = 0;
  const mostrar = () => {
    const t = orig.textContent.trim(); clearTimeout(reloj);
    if (!t) { flot.hidden = true; return; }
    const mal = orig.classList.contains('mal');
    flot.textContent = t; flot.classList.toggle('mal', mal); flot.hidden = false;
    reloj = setTimeout(() => { flot.hidden = true; }, mal ? 20000 : 12000);
  };
  // mensaje() reescribe el texto y la clase aunque sea el mismo aviso: cualquier cambio lo vuelve a mostrar
  new MutationObserver(mostrar).observe(orig, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  flot.addEventListener('click', () => { clearTimeout(reloj); flot.hidden = true; });
}

pintar();
