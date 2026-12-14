// Maqueta final (Ernesto, 2026-12-14): se arma con lo elegido de las maquetas 1, 2 y 3. No toca el programa: usa su motor y su visor con la horma de la
// biblioteca y nombres inventados. No guarda, no exporta.
import { prepararHorma, hormaConContorno, prepararElemento, generar } from '../motor/plantilla.js';
import { crearVisor } from '../app/visor.js';
const $ = s => document.querySelector(s), n1 = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');
const leer = async r => (await fetch('../biblioteca/' + r)).json();

const bib = await leer('biblioteca.json'), tallas = (await leer(bib.cuadroTallas)).hombre;
const mh = bib.hormas.find(h => h.id === 'guia_tallas'), base = mh.base ? bib.hormas.find(h => h.id === mh.base) : mh;
let horma = prepararHorma(await leer(base.archivo), base.ref, { ...base.op, relieve: mh.relieve, copaLado: mh.copaLado });
if (mh.contorno) horma = { ...hormaConContorno(horma, (await leer(mh.contorno)).puntos), deMuestra: false };
const ORDEN = ['cuna_ext_antepie', 'cuna_int_antepie', 'cuna_ext_retropie', 'cuna_int_retropie', 'cuna_antisupinacion', 'arco_lateral', 'oliva', 'barra_metatarsal'];
const cat = Object.fromEntries((await leer('elementos.json')).elementos.map(e => [e.id, e])), formas = Object.fromEntries(ORDEN.map(id => [id, prepararElemento(cat[id])]));
const sil = id => `<i class="sil" style="--im:url(../biblioteca/imagenes/${id}.png)"></i>`;

const S = { vista: 'inicio', paso: 2, fondo: 'azul', camara: '3d', unir: true, pie: { izq: true, der: true },
  metodo: 'Fresado EVA', material: 'Relax S20', calzado: 'Deportivas', tipo: 'Estándar', talla: '9',
  copa: [14, 14], arco: [20, 20], antepie: [2, 2], el: { oliva: 4, cuna_int_retropie: 4 } };
const MAT = { 'Fresado EVA': ['Relax S20', 'Protection S40', 'Dynamic S50'], 'Impresión 3D': ['Class TPU', 'Glam TPU', 'Resina 3D'], '3/4': ['Motion', 'Polipropileno'] };
const CALZ = ['Zapatos', 'Urbanas', 'Deportivas', 'Chimpunes', 'Running', 'Botas', 'Botines', 'Crocs', 'Sandalias', 'Mocasines', 'Tacos'];
const PAR = { arco: ['Alto de arco', 14, 32, .5], copa: ['Copa', 6, 20, .5], antepie: ['Antepié', 1, 5, .1] };
// [paciente, [[diseño, exportado]], fecha]
const PAC = [
  ['Lucía Ejemplo', [['Zapatos · Class TPU', 1], ['Deportivas · Relax S20', 0]], 'hoy'],
  ['Marco Prueba', [['Chimpunes · Protection S40', 1]], 'hoy'],
  ['Elena Muestra', [['Botines · Glam TPU', 0]], 'ayer'],
  ['Tomás Ensayo', [['Running · Dynamic S50', 1], ['Urbanas · Relax S20', 1], ['Crocs · Relax S20', 0]], '11 dic'],
  ['Irene Modelo', [['Tacos · Motion', 1]], '10 dic']];
const largo = () => tallas.find(t => String(t.us) === S.talla)?.largo ?? 270;

// ---------- 3D ----------
const lienzo = document.createElement('canvas'); lienzo.className = 'vivo'; lienzo.setAttribute('aria-label', 'Plantillas en 3D; arrastre para mover y girar'); document.body.append(lienzo);
let visor = null; try { visor = crearVisor(lienzo); } catch { /* sin WebGL: queda el campo sin la pieza */ }
let R = null;
const OX = { izq: -60, der: 60 };
function malla(g, ox) {
  const { ns, nr, x, y, z, zb: zbg } = g, n = ns * nr, N = 2 * n + 2 * ns;
  const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), col = new Float32Array(N * 3), col2 = new Float32Array(N * 3), marca = new Float32Array(N);
  // como en el programa: lámina al diseñar, cuerpo entero desde 3. Imprimir
  const entera = S.vista === 'diseno' && S.paso > 2, zb = q => entera ? Math.min(zbg[q], z[q] - 1) : z[q] - 1.4, b = 2 * n, idx = [];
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
  g.p.elementos?.forEach((_, k) => { const ap = g.aportes[k]; for (let q = 0; q < n; q++) marca[q] = Math.max(marca[q], Math.min(Math.max(ap[q], 0) / .5, 1)); });
  return { pos, nor, idx: new Uint32Array(idx), col, col2, marca };
}
function generarYa(encuadra) {
  if (!visor) return;
  const L = largo(), elementos = Object.entries(S.el).map(([id, a], ref) => ({ forma: formas[id], altura: a, ref, giro: 0, escala: [1, 1] }));
  const uno = (lado, i) => generar(horma, { lado, largo: L, copa: S.copa[i], arco: Math.max(S.arco[i], S.copa[i] + 2), antepie: S.antepie[i], arcoPos: .35, elementos });
  R = { izq: uno('izq', 0), der: uno('der', 1) };
  visor.poner(['izq', 'der'].filter(p => S.vista === 'inicio' || S.pie[p]).map(p => malla(R[p], OX[p])));
  if (encuadra) ubicar();
}
// El lienzo cubre toda la caja (portada o mesa) y se centra en el hueco libre (#lugar): la pieza sale a la derecha del
// texto, pero al moverla puede pasar por cualquier parte sin cortarse. Luego se ajusta el tamaño para que entre entera.
function ubicar() {
  const caja = lienzo.parentElement, hueco = $('#lugar'); if (!caja || !hueco) return;
  const c = caja.getBoundingClientRect(), h = hueco.getBoundingClientRect();
  const eje = (m, largo) => m >= largo / 2 ? [0, 2 * m] : [2 * m - largo, 2 * (largo - m)];
  const [x, w] = eje(h.left + h.width / 2 - c.left, c.width), [y, a] = eje(h.top + h.height / 2 - c.top, c.height);
  Object.assign(lienzo.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: a + 'px' });
  const L = largo(), ini = S.vista === 'inicio'; let k = 160;
  const cam = ini ? '3d' : S.camara, pone = () => visor.encuadrar([-k, L / 2 - k, 8 - k, k, L / 2 + k, 8 + k]);
  const libre = ini ? [h.width * .94, h.height * .86] : [h.width * .92, h.height - 190];
  for (let v = 0; v < 3; v++) {
    pone(); visor.captura(cam);   // dibuja en el acto con esa vista, para poder medir
    let m = 0;
    for (const p of ['izq', 'der'].filter(p => ini || S.pie[p] || !(S.pie.izq || S.pie.der))) { const g = R[p], n = g.ns * g.nr; for (let q = 0; q < n; q += 7) { const t = visor.proyectar([g.x[q] + OX[p], g.y[q], g.z[q]]); if (t) m = Math.max(m, Math.abs(t.x - w / 2) / (libre[0] / 2), Math.abs(t.y - a / 2) / (libre[1] / 2)); } }
    if (m) k *= m;
  }
  pone(); visor.vista(cam);
}
let pend; const refrescar = () => { clearTimeout(pend); pend = setTimeout(generarYa, 30); };

// Elementos más usados: se cuentan en todos los diseños y los dos primeros salen destacados en la Biblioteca. Aquí los
// diseños guardados son inventados; el que se está haciendo se cuenta de verdad, así que el orden cambia solo.
const GUARDADOS = { oliva: 31, cuna_int_retropie: 26, barra_metatarsal: 26, cuna_ext_retropie: 17, cuna_ext_antepie: 12, cuna_int_antepie: 9, arco_lateral: 6, cuna_antisupinacion: 4 };
const uso = id => (GUARDADOS[id] ?? 0) + (S.el[id] ? 1 : 0);
const masUsados = () => [...ORDEN].sort((a, b) => uso(b) - uso(a) || cat[a].nombre.localeCompare(cat[b].nombre, 'es'));

// ---------- Pantallas ----------
const NAV = [['inicio', 'Inicio'], ['pacientes', 'Pacientes'], ['biblioteca', 'Biblioteca'], ['x', 'Máquinas'], ['x', 'Fresado'], ['x', 'Impresión'], ['x', 'Reportes']];
const fila = ([n, d, f]) => `<button class="pac" data-ir="diseno"><strong>${n}</strong><span class="chips">${d.map(([t, ok]) => `<span class="chip ${ok ? '' : 'falta'}" title="${ok ? 'Exportado' : 'Sin exportar'}">${t}</span>`).join('')}</span><span class="nota">${f}</span><span class="va" aria-hidden="true">→</span></button>`;
const leyenda = '<p class="nota" style="margin-top:14px">Punto lleno: exportado. Punto vacío: falta exportar.</p>';
const P = {
  inicio: () => `<section class="portada campo-azul"><div class="txt"><h1 class="tit">Tres diseños<br><b>por exportar</b><i></i></h1>
      <p>El último fue el de Lucía Ejemplo, para deportivas. Quedó en el paso 2, con la oliva y la cuña interna puestas.</p>
      <div class="fila"><button class="pil negra" data-ir="diseno">Seguir con Lucía</button><button class="pil borde" data-ir="pacientes">Nuevo paciente</button></div></div><div class="lugar" id="lugar"></div></section>
    <section class="bloque"><div class="bloque-cab"><h2 class="tit">Quién <b>diseña</b><i></i></h2></div><div class="disenadores">
      ${[['Ernesto', 48, 'campo-azul'], ['Diseñador 2', 36, ''], ['Diseñador 3', 21, '']].map(([n, k, c]) => `<button class="dis ${c}" data-ir="pacientes"><span class="num">${k}</span><strong>${n}</strong><span>pacientes</span></button>`).join('')}
      <button class="dis" data-nada="Nuevo diseñador"><span class="num">+</span><strong>Nuevo diseñador</strong><span>crea su carpeta</span></button></div></section>
    <section style="padding-top:44px"><div class="zona-gris"><div class="bloque-cab"><h2 class="tit">Lo más <b>reciente</b><i></i></h2><div class="der"><button class="pil blanca" data-ir="pacientes">Ver todos</button></div></div><div class="filas">${PAC.slice(0, 3).map(fila).join('')}</div>${leyenda}</div></section>`,
  pacientes: () => `<section class="zona-gris"><div class="bloque-cab"><h1 class="tit">Pacientes de <b>Ernesto</b><i></i></h1><div class="der"><input class="buscar" type="search" id="buscar" placeholder="Buscar paciente" aria-label="Buscar paciente"><button class="pil blanca" data-nada="Nuevo desde carpeta">Desde carpeta</button><button class="pil negra" data-ir="diseno">Nuevo paciente</button></div></div><div class="filas" id="filas">${PAC.map(fila).join('')}</div>${leyenda}</section>`,
  biblioteca: () => `<section class="bloque" style="padding-top:26px"><div class="bloque-cab"><h1 class="tit">Elementos de la <b>biblioteca</b><i></i></h1><div class="der"><button class="pil gris" data-nada="Hormas">Hormas</button><button class="pil gris" data-nada="Descargas">Descargas</button><button class="pil negra" data-nada="Nuevo elemento">Nuevo elemento</button></div></div>
    <div class="bento">${masUsados().map((id, i) => `<button class="ficha ${i < 2 ? 'usada' : ''}" data-nada="Editar ${cat[id].nombre}">${sil(id)}<strong>${cat[id].nombre}</strong><span class="pie-f"><span>en ${uso(id)} diseños</span><span class="num">${String(cat[id].altura).replace('.', ',')} mm</span></span></button>`).join('')}</div><p class="nota" style="margin-top:16px">En azul, los dos elementos que más se usan. El orden se actualiza solo.</p></section>`,
  diseno: () => `<section class="mesa ${S.fondo === 'azul' ? 'campo-azul' : 'clara'}" id="mesa"><div class="panel vidrio"><div class="hoja"><div class="pasos" role="tablist" aria-label="Pasos">${['Base', 'Diseño', 'Imprimir', 'Exportar'].map((t, i) => `<button role="tab" aria-selected="${S.paso === i + 1}" data-paso="${i + 1}"><span class="num">${i + 1}</span>${t}</button>`).join('')}</div><div class="cont" id="cont"></div></div></div>
    <div class="escena"><div id="lugar" style="position:absolute;inset:0"></div>
      <div class="arriba"><div class="tira">${[['3d', '3D'], ['arriba', 'Arriba'], ['lado', 'Lado'], ['atras', 'Talón']].map(([v, t]) => `<button data-cam="${v}" class="${S.camara === v ? 'si' : ''}">${t}</button>`).join('')}</div>
        <div class="tira"><button data-pie="izq" class="${S.pie.izq ? 'si' : ''}" aria-pressed="${S.pie.izq}">Izquierdo</button><button data-pie="der" class="${S.pie.der ? 'si' : ''}" aria-pressed="${S.pie.der}">Derecho</button><button data-fondo="1">${S.fondo === 'azul' ? 'Fondo claro' : 'Fondo azul'}</button></div></div>
      <div class="pie vidrio"><div class="hoja" id="lectura"></div></div><div class="quien"><h2 class="tit">Lucía <b>Ejemplo</b></h2><span id="resumen"></span></div></div></section>`,
};
const seg = (k, l) => `<div class="seg">${l.map(v => `<button data-pon="${k}=${v}" class="${S[k] === v ? 'si' : ''}" aria-pressed="${S[k] === v}">${v}</button>`).join('')}</div>`;
const sel = (k, t, l) => `<label class="dato"><span>${t}</span><select data-sel="${k}">${l.map(v => { const [a, b] = Array.isArray(v) ? v : [v, v]; return `<option value="${a}" ${S[k] === a ? 'selected' : ''}>${b}</option>`; }).join('')}</select></label>`;
const ctl = (k, i, v, t) => `<div class="ctl"><button data-mas="${k}:${i}:-1" aria-label="Bajar ${t}">−</button><output class="num">${n1(v)}</output><button data-mas="${k}:${i}:1" aria-label="Subir ${t}">+</button></div>`;
const PASO = {
  1: () => `<h2 class="tit ch">Con qué <b>se hace</b><i></i></h2>${seg('metodo', Object.keys(MAT))}${sel('material', 'Material', MAT[S.metodo])}${sel('calzado', 'Tipo de calzado', CALZ)}${sel('talla', 'Talla (hombre)', tallas.map(t => [String(t.us), `US ${t.us} · EU ${t.eu} · ${t.largo} mm`]))}
    <div class="dato"><span>Tipo de diseño</span>${seg('tipo', ['Delgado', 'Estándar'])}</div><div class="ult"><button class="pil gris" data-nada="Abrir escaneo">Abrir escaneo del pie</button><button class="pil gris" data-nada="Abrir muestra">Abrir muestra</button></div>`,
  2: () => `<h2 class="tit ch">Medidas <b>y elementos</b><i></i></h2><label class="unir"><input type="checkbox" id="unir" ${S.unir ? 'checked' : ''}>Igual en los dos pies</label>
    ${Object.entries(PAR).map(([k, [t]]) => `<div class="medida"><div class="arr"><b>${t}</b><span>izq · der, mm</span></div><div class="dos">${[0, 1].map(i => ctl(k, i, S[k][i], `${t} ${i ? 'derecho' : 'izquierdo'}`)).join('')}</div></div>`).join('')}
    <h3>Elementos</h3><div class="elems">${ORDEN.map(id => `<button data-elem="${id}" class="${S.el[id] ? 'si' : ''}" aria-pressed="${!!S.el[id]}" title="${cat[id].nombre}" aria-label="${cat[id].nombre}">${sil(id)}</button>`).join('')}</div>
    ${Object.entries(S.el).map(([id, v]) => `<div class="puesto"><span>${cat[id].nombre}</span>${ctl('el', id, v, cat[id].nombre)}</div>`).join('')}`,
  3: () => `<h2 class="tit ch">En qué <b>máquina</b><i></i></h2><p class="nota">${S.metodo === 'Fresado EVA' ? 'El par va a la fresadora, con las dos plantillas en el mismo bloque.' : 'El par va a la impresora de cinta, una plantilla detrás de la otra.'}</p>
    <div>${[['Método', S.metodo], ['Material', S.material], ['Máquina', S.metodo === 'Fresado EVA' ? 'Fresadora' : 'Impresora de cinta']].map(([a, b]) => `<div class="arch"><span>${a}</span><b>${b}</b></div>`).join('')}</div><div class="ult"><button class="pil gris" data-nada="Enviar a la cola">Enviar a la cola</button></div>`,
  4: () => `<h2 class="tit ch">Listo <b>para exportar</b><i></i></h2><div class="ok">Sin avisos en ninguno de los dos pies.</div><div>${[['Plantilla izquierda', 'STL'], ['Plantilla derecha', 'STL'], ['Código de la máquina', 'G-code'], ['Hoja del diseño', 'PDF']].map(([a, b]) => `<div class="arch"><b>${a}</b><span>${b}</span></div>`).join('')}</div><div class="ult"><button class="pil negra" data-nada="Exportar el par">Exportar el par</button></div>`,
};
function pintarPaso() {
  const c = $('#cont'); if (!c) return;
  const y = c.scrollTop, f = document.activeElement, foco = ['mas', 'elem', 'pon', 'sel'].map(k => f?.dataset?.[k] ? `[data-${k}="${f.dataset[k]}"]` : null).find(Boolean) ?? (f?.id === 'unir' ? '#unir' : null);
  c.innerHTML = PASO[S.paso](); c.scrollTop = y; if (foco) c.querySelector(foco)?.focus({ preventScroll: true });
  document.querySelectorAll('[data-paso]').forEach(b => b.setAttribute('aria-selected', +b.dataset.paso === S.paso));
  const par = v => v[0] === v[1] ? n1(v[0]) : `${n1(v[0])} / ${n1(v[1])}`;
  $('#lectura').innerHTML = [[String(largo()).replace('.', ','), 'largo, mm'], [par(S.arco), 'arco'], [par(S.copa), 'copa']].map(([v, t]) => `<div><b class="num">${v}</b><span>${t}</span></div>`).join('');
  $('#resumen').textContent = `${S.calzado} · ${S.material} · US ${S.talla}`;
}
function pintar() {
  const nav = NAV.map(([v, t]) => `<button ${v === 'x' ? `data-nada="${t}"` : `data-ir="${v}"`} ${S.vista === v ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  $('#nav').innerHTML = nav; $('#movil').innerHTML = nav;
  lienzo.remove(); $('#cuerpo').className = S.vista === 'diseno' ? 'lleno' : ''; $('#cuerpo').innerHTML = P[S.vista](); scrollTo(0, 0);
  $('.barra > .pil').style.visibility = S.vista === 'diseno' ? 'hidden' : '';
  const l = $('#lugar'); if (l) { (l.closest('.portada, .mesa')).prepend(lienzo); requestAnimationFrame(() => generarYa(true)); }
  pintarPaso();
}
let tA; const aviso = t => { const a = $('#aviso'); a.textContent = t; a.hidden = false; clearTimeout(tA); tA = setTimeout(() => { a.hidden = true; }, 2600); };
document.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.ir) { S.vista = d.ir; pintar(); }
  else if (d.nada) aviso(`${d.nada}: todavía no está en la maqueta`);
  else if (d.paso) { S.paso = +d.paso; $('#cont').scrollTop = 0; pintarPaso(); refrescar(); }
  else if (d.cam) { S.camara = d.cam; document.querySelectorAll('[data-cam]').forEach(x => x.classList.toggle('si', x === b)); if (visor && R) ubicar(); }
  else if (d.pie) { S.pie[d.pie] = !S.pie[d.pie]; b.classList.toggle('si', S.pie[d.pie]); b.setAttribute('aria-pressed', S.pie[d.pie]); refrescar(); }
  else if (d.fondo) { S.fondo = S.fondo === 'azul' ? 'claro' : 'azul'; $('#mesa').className = 'mesa ' + (S.fondo === 'azul' ? 'campo-azul' : 'clara'); b.textContent = S.fondo === 'azul' ? 'Fondo claro' : 'Fondo azul'; }
  else if (d.pon) { const [k, v] = d.pon.split('='); S[k] = v; if (k === 'metodo') S.material = MAT[v][0]; if (k === 'tipo') { const [c, a] = v === 'Delgado' ? [10, 1.5] : [14, 2]; S.copa = [c, c]; S.antepie = [a, a]; } pintarPaso(); refrescar(); }
  else if (d.elem) { if (S.el[d.elem]) delete S.el[d.elem]; else S.el[d.elem] = cat[d.elem].altura; pintarPaso(); refrescar(); }
  else if (d.mas) {
    const [k, i, s] = d.mas.split(':');
    if (k === 'el') S.el[i] = Math.min(10, Math.max(.5, S.el[i] + s * .5));
    else { const [, a, z, p] = PAR[k], v = Math.round(Math.min(z, Math.max(a, S[k][i] + s * p)) * 10) / 10; S[k][i] = v; if (S.unir) S[k] = [v, v]; }
    pintarPaso(); refrescar();
  }
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.dataset.sel) { S[t.dataset.sel] = t.value; pintarPaso(); refrescar(); }
  if (t.id === 'unir') { S.unir = t.checked; if (S.unir) for (const k in PAR) S[k] = [S[k][0], S[k][0]]; pintarPaso(); refrescar(); }
});
document.addEventListener('input', ev => { if (ev.target.id === 'buscar') { const q = ev.target.value.trim().toLowerCase(); document.querySelectorAll('#filas .pac').forEach(f => { f.hidden = !f.querySelector('strong').textContent.toLowerCase().includes(q); }); } });
let tR; addEventListener('resize', () => { clearTimeout(tR); tR = setTimeout(() => lienzo.isConnected && generarYa(true), 150); });
// en Inicio la rueda baja la página; para acercar la plantilla, Ctrl + rueda
document.addEventListener('wheel', ev => { if (ev.target === lienzo && S.vista === 'inicio' && !ev.ctrlKey) ev.stopImmediatePropagation(); }, { capture: true, passive: true });
window.maqueta = { S, pintar };
pintar();
