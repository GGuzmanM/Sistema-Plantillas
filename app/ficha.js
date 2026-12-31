// Ficha de la plantilla para el paciente y su médico (Ernesto, 28/12/2026; maqueta en pruebas/maqueta_ficha_medico.html).
// Reemplaza a la "Hoja del diseño". La lee un traumatólogo que no conoce el programa: solo lo que lleva la plantilla, para
// qué sirve y cuánto mide en cada pie; nada del taller (horma, canto, material en cm³, avisos).
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mm = v => String(Math.round(v * 10) / 10).replace('.', ',');
// teléfono y dirección para el pie de página: faltan (se le pidieron a Ernesto el 28/12)
const CONTACTO = ['Lima Blue'];

// Para qué sirve cada elemento. BORRADOR: falta que lo apruebe el área clínica.
const PARA = {
  cuna_ext_retropie: 'Eleva el borde externo del talón. Favorece la eversión (valgo) del retropié.',
  cuna_int_retropie: 'Eleva el borde interno del talón. Favorece la inversión (varo) del retropié.',
  cuna_ext_antepie: 'Eleva el borde externo del antepié. Favorece la pronación del antepié.',
  cuna_int_antepie: 'Eleva el borde interno del antepié. Favorece la supinación del antepié.',
  cuna_antisupinacion: 'Eleva el borde externo, del talón al mediopié. Limita la supinación.',
  barra_metatarsal: 'Relieve por detrás de las cabezas metatarsales. Reparte la carga del antepié.',
  barra_borde: 'Relieve de lado a lado, por detrás de las cabezas metatarsales. Reparte la carga del antepié.',
  oliva: 'Relieve por detrás de las cabezas metatarsales. Reparte la carga del antepié.',
  arco_lateral: 'Sostiene el borde externo del mediopié.',
  descarga_1mtt: 'Zona rebajada bajo la cabeza del 1.er metatarsiano. Reduce la presión en ese punto.',
  descarga_5mtt: 'Zona rebajada bajo la cabeza del 5.º metatarsiano. Reduce la presión en ese punto.',
  descarga_talon: 'Zona rebajada bajo el talón. Reduce la presión en ese punto.',
};
const NOMBRE = { oliva: 'Oliva metatarsal', descarga_1mtt: 'Descarga del 1.er metatarsiano', descarga_5mtt: 'Descarga del 5.º metatarsiano', descarga_talon: 'Descarga de talón' };
// Elemento agregado a la biblioteca por el área: se reconoce por el nombre; si no, va sin explicación
const POR_NOMBRE = [[/cu[ñn]a.*ext.*retro/, 'cuna_ext_retropie'], [/cu[ñn]a.*int.*retro/, 'cuna_int_retropie'], [/cu[ñn]a.*ext.*ante/, 'cuna_ext_antepie'], [/cu[ñn]a.*int.*ante/, 'cuna_int_antepie'],
  [/antisupina/, 'cuna_antisupinacion'], [/arco lateral/, 'arco_lateral'], [/barra/, 'barra_metatarsal'], [/oliva|gota/, 'oliva']];
export function textoFicha(id, nombre) {
  const n = String(nombre ?? '').toLowerCase(), k = PARA[id] ? id : POR_NOMBRE.find(([r]) => r.test(n))?.[1];
  return { nombre: NOMBRE[id] ?? nombre, para: PARA[k] ?? '' };
}
// De qué es una zona dibujada a mano: el programa no lo sabe, lo elige el diseñador (z.sitio = la clave o un texto propio)
export const SITIOS = {
  descarga: [['mtt1', '1.er metatarsiano'], ['mtt2', '2.º metatarsiano'], ['mtt3', '3.er metatarsiano'], ['mtt4', '4.º metatarsiano'], ['mtt5', '5.º metatarsiano'], ['mtts', 'Varios metatarsianos'],
    ['hallux', 'Dedo gordo'], ['dedos', 'Dedos menores'], ['talon', 'Talón'], ['escafoides', 'Escafoides (navicular)'], ['fascia', 'Fascia plantar']],
  relleno: [['dedos', 'Prótesis de dedos'], ['hallux', 'Prótesis del dedo gordo'], ['antepie', 'Relleno del antepié'], ['arco', 'Relleno del arco']],
};
const DESCARGA = {
  mtt1: ['Descarga del 1.er metatarsiano', 'bajo la cabeza del 1.er metatarsiano'], mtt2: ['Descarga del 2.º metatarsiano', 'bajo la cabeza del 2.º metatarsiano'], mtt3: ['Descarga del 3.er metatarsiano', 'bajo la cabeza del 3.er metatarsiano'],
  mtt4: ['Descarga del 4.º metatarsiano', 'bajo la cabeza del 4.º metatarsiano'], mtt5: ['Descarga del 5.º metatarsiano', 'bajo la cabeza del 5.º metatarsiano'], mtts: ['Descarga de metatarsianos', 'bajo las cabezas metatarsales'],
  hallux: ['Descarga del dedo gordo', 'bajo el dedo gordo'], dedos: ['Descarga de dedos menores', 'bajo los dedos menores'], talon: ['Descarga de talón', 'bajo el talón'],
  escafoides: ['Descarga del escafoides', 'bajo el escafoides'], fascia: ['Descarga de fascia plantar', 'a lo largo de la fascia plantar'],
};
export function textoZona(z) {
  if (z.apofisis) return { nombre: 'Descarga de apófisis', para: 'Zona rebajada en el borde externo, bajo la apófisis del 5.º metatarsiano. Reduce la presión en ese punto.' };
  if (z.fascitis) return { nombre: 'Descarga de fascitis plantar', para: 'Zona rebajada a lo largo de la fascia plantar y el talón. Reduce la presión en esa zona.' };
  const s = String(z.sitio ?? '').trim();
  if (z.tipo === 'relleno') { const n = SITIOS.relleno.find(([k]) => k === s)?.[1] ?? (s || 'Relleno'); return { nombre: n, para: 'Ocupa el espacio libre dentro del calzado y da apoyo en esa zona.' }; }
  if (DESCARGA[s]) return { nombre: DESCARGA[s][0], para: `Zona rebajada ${DESCARGA[s][1]}. Reduce la presión en ese punto.` };
  return { nombre: s ? `Descarga: ${s}` : 'Descarga', para: 'Zona rebajada. Reduce la presión en ese punto.' };
}
// colores bien distintos entre sí; el número va en el mismo tono, más oscuro para que se lea en blanco
export const COLORES = ['#f08a24', '#12a07a', '#2f7de1', '#c2448f', '#7a5cd6', '#c9a400', '#d1493a', '#2c8c9e', '#6b8e23', '#8a5a44'];
export const aRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
function oscuro(h) {
  let c = aRGB(h); const luz = v => { const [r, g, b] = v.map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (let i = 0; i < 30 && 1.05 / (luz(c) + 0.05) < 4.8; i++) c = c.map(v => v * 0.93);
  return `rgb(${c.map(v => Math.round(v * 255)).join(',')})`;
}
// los números no se pisan: los que quedan a menos de `min` mm se separan
function separar(m, W, H, min = 7.6) {
  const P = m.map(p => ({ ...p, X: p.x * W, Y: p.y * H }));
  for (let it = 0; it < 60; it++) for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    let dx = P[j].X - P[i].X, dy = P[j].Y - P[i].Y, d = Math.hypot(dx, dy); if (d >= min) continue;
    if (d < 0.01) { dx = 0; dy = 1; d = 1; } const k = (min - Math.min(d, min)) / 2 / d; P[i].X -= dx * k; P[i].Y -= dy * k; P[j].X += dx * k; P[j].Y += dy * k;
  }
  return P.map(p => ({ ...p, x: p.X / W, y: p.Y / H }));
}
const pc = v => (100 * v).toFixed(2) + '%', NO = '<span class="no">no lleva</span>';
const celda = v => `<td class="mm">${v == null ? NO : v === true ? '<span class="no">sí lleva</span>' : `${mm(v)}<small> mm</small>`}</td>`;
const punto = (n, color, donde = '') => `<b class="n" style="background:${oscuro(color)};${donde}">${n}</b>`;
// D.vista = { src, prop (ancho/alto), marcas: [{ n, color, x, y }] } con x, y de 0 a 1
export function vistaArriba(v, ancho) {
  const alto = ancho / v.prop;
  return `<div class="arr" style="width:${ancho.toFixed(1)}mm"><img src="${v.src}" alt="Las dos plantillas vistas desde arriba, con sus elementos en color">${separar(v.marcas, ancho, alto).map(m => punto(m.n, m.color, `left:${pc(m.x)};top:${pc(m.y)}`)).join('')}`;
}
const cota = (c, t, lado, alto = 0) => `<i class="cota" style="left:${pc(c.x)};height:${pc(1 - c.y)}"><span style="${lado};bottom:calc(100% + ${alto}mm)">${t}</span></i>`;
function perfil(p, titulo, izq) {
  const f = izq ? 'left:-.35mm' : 'right:0', b = izq ? 'left:-4mm' : 'right:-4mm';
  return `<figure class="per"><figcaption>${titulo}, lado interno</figcaption><div class="pf"><img src="${p.src}" alt="${titulo}, visto por el lado del arco">${cota(p.enArco, `Arco ${mm(p.arco)} mm`, f, .5)}${cota(p.enCopa, `Copa ${mm(p.copa)} mm`, b, 1.8)}</div></figure>`;
}
export function fichaHTML(D) {
  const datos = [['Paciente', D.paciente || 'Sin nombre', 1.6], ['Fecha', D.fecha, .8], D.doctor && ['Indicada por', D.doctor, 1.4], ['Plantilla', D.plantilla, 1.6], D.calzado && ['Calzado', D.calzado, .9]].filter(Boolean);
  const ancho = Math.min(84, 108 * D.vista.prop);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ficha de la plantilla ${esc(D.paciente)}</title>
<style>
${D.fuente ? `@font-face { font-family:Archivo; font-weight:400 900; src:url(${D.fuente}) format('woff2'); }` : ''}
@page { size:A4 landscape; margin:0; }
* { box-sizing:border-box; margin:0; } html { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
body { font:3.35mm/1.35 Archivo,"Segoe UI",sans-serif; color:#202327; background:#d9dce1; }
.barra { position:sticky; top:0; z-index:2; display:flex; gap:16px; align-items:center; padding:12px 20px; background:#fff; font-size:15px; } .barra button { font:600 15px Archivo,"Segoe UI",sans-serif; background:#0044ab; color:#fff; border:0; border-radius:99px; padding:10px 20px; cursor:pointer; margin-left:auto; }
.hoja { width:297mm; height:209.5mm; margin:18px auto; background:#fff; padding:9mm 11mm 7mm; display:grid; grid-template-rows:auto auto minmax(0,1fr) auto; gap:5mm; overflow:hidden; }
header { display:flex; align-items:flex-end; justify-content:space-between; } .marca { font-weight:900; font-size:7mm; letter-spacing:-.04em; color:#0044ab; line-height:1; }
h1 { font-size:6mm; font-weight:800; letter-spacing:-.02em; line-height:1.1; } header p { color:#5b6067; }
.datos { display:grid; background:#eef3fb; border-radius:2.5mm; padding:3mm 4mm; gap:5mm; } .datos div { min-width:0; } .datos dt { color:#5b6067; font-size:2.9mm; } .datos dd { font-weight:700; margin:0; font-size:3.7mm; line-height:1.2; overflow-wrap:anywhere; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; }
.cuerpo { display:grid; grid-template-columns:116mm minmax(0,1fr); gap:9mm; min-height:0; }
.plano { display:grid; grid-template-rows:auto auto 1fr; justify-items:center; min-height:0; }
.pies { display:grid; grid-template-columns:1fr 1fr; text-align:center; font-weight:800; font-size:4mm; margin-bottom:1.5mm; }
.arr { position:relative; } .arr img { width:100%; display:block; }
.n { display:inline-grid; place-items:center; width:6mm; height:6mm; border-radius:50%; color:#fff; font-weight:800; font-size:3.5mm; line-height:1; flex:none; }
.arr .n { position:absolute; transform:translate(-50%,-50%); border:.5mm solid #fff; width:7mm; height:7mm; }
.lat { position:absolute; top:47%; font-size:2.9mm; color:#5b6067; }
.pers { display:grid; grid-template-columns:1fr 1fr; gap:7mm; width:100%; align-self:end; } .per figcaption { font-size:2.9mm; color:#5b6067; margin-bottom:6mm; } .pf { position:relative; border-bottom:.3mm solid #202327; } .pf img { width:100%; display:block; }
.cota { position:absolute; bottom:0; border-left:.35mm solid #0044ab; } .cota span { position:absolute; white-space:nowrap; font:700 2.9mm Archivo,"Segoe UI",sans-serif; color:#0044ab; }
/* la columna de la derecha se mide en em: con muchos elementos el programa la achica hasta que entra */
.info { display:flex; flex-direction:column; justify-content:space-between; gap:.9em; min-height:0; font-size:3.35mm; } h2 { font-size:1.28em; font-weight:800; line-height:1.25; }
table { width:100%; border-collapse:collapse; } th { text-align:right; font-size:.87em; color:#5b6067; font-weight:600; padding:0 0 .3em 1em; } td { border-top:.25mm solid #d6d9de; padding:.6em 0; vertical-align:top; } .lleva td:first-child { width:2.7em; } .lleva .n { width:1.8em; height:1.8em; font-size:1em; } td strong { font-size:1.1em; } td p { color:#43484f; max-width:27em; }
.muchos td { padding:.4em 0; } .muchos td p { max-width:none; }
.mm { text-align:right; font-weight:800; font-size:1.3em; line-height:1.2; white-space:nowrap; padding-left:.7em; width:5.1em; font-variant-numeric:tabular-nums; } .mm small { font-size:.66em; font-weight:600; } .no { font-size:.69em; font-weight:500; color:#5b6067; }
.med td { padding:.38em 0; } .med .mm { font-size:1.08em; width:6.1em; } .med .mm small { font-size:.8em; } .med .no { font-size:.83em; } .med td > span:not(.no) { color:#5b6067; }
.obs { border:.3mm solid #b9bec6; border-radius:2.5mm; padding:2.2mm 3.5mm; flex:1 1 25mm; min-height:17mm; max-height:34mm; } .obs p { color:#5b6067; font-size:.87em; }
footer { display:flex; justify-content:space-between; gap:10mm; border-top:.3mm solid #d6d9de; padding-top:2.5mm; font-size:2.9mm; color:#5b6067; }
@media print { body { background:#fff; } .barra { display:none; } .hoja { margin:0; } }
</style></head><body>
<div class="barra"><span>Revise la ficha antes de entregarla. Para el PDF, elija "Guardar como PDF" en la ventana de impresión.</span><button onclick="print()">Imprimir o guardar PDF</button></div>
<div class="hoja">
<header><div><h1>Ficha de la plantilla ortopédica</h1><p>Para el paciente y su médico tratante</p></div><div class="marca">limablue</div></header>
<dl class="datos" style="grid-template-columns:${datos.map(d => d[2] + 'fr').join(' ')}">${datos.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
<div class="cuerpo">
<section class="plano"><div class="pies" style="width:${(ancho * 1.05).toFixed(1)}mm"><span>Izquierdo</span><span>Derecho</span></div>
${vistaArriba(D.vista, ancho)}<span class="lat" style="right:calc(100% + 1.5mm)">Externo</span><span class="lat" style="left:50%;transform:translateX(-50%);top:58%;writing-mode:vertical-rl">Interno</span><span class="lat" style="left:calc(100% + 1.5mm)">Externo</span></div>
<div class="pers">${perfil(D.perfiles.izq, 'Izquierdo', true)}${perfil(D.perfiles.der, 'Derecho', false)}</div></section>
<section class="info">
<div><h2>Qué lleva la plantilla</h2>${D.filas.length ? `<table class="lleva${D.filas.length > 5 ? ' muchos' : ''}"><tr><th></th><th></th><th>Izquierdo</th><th>Derecho</th></tr>
${D.filas.map(f => `<tr><td>${punto(f.n, f.color)}</td><td><strong>${esc(f.nombre)}</strong>${f.para ? `<p>${esc(f.para)}</p>` : ''}</td>${celda(f.izq)}${celda(f.der)}</tr>`).join('\n')}</table>` : '<p>Plantilla sin cuñas, relieves ni descargas: solo arco y copa.</p>'}</div>
<div><h2>Medidas</h2><table class="med"><tr><th></th><th>Izquierdo</th><th>Derecho</th></tr>
${D.medidas.map(([t, s, i, d]) => `<tr><td>${esc(t)}${s ? ` <span>(${esc(s)})</span>` : ''}</td>${celda(i)}${celda(d)}</tr>`).join('\n')}</table></div>
<div class="obs"><h2>Observaciones del médico</h2><p>Espacio para anotar cambios o indicaciones</p></div>
</section></div>
<footer><span>Esta ficha describe cómo está hecha la plantilla. No es un diagnóstico ni reemplaza la evaluación médica.</span><span>${CONTACTO.map(esc).join(' · ')}</span></footer>
</div>
<script>
// siempre en una hoja: si la columna no entra, se achica la letra; con demasiados elementos se quitan las explicaciones
(function () {
  var i = document.querySelector('.info'), c = document.querySelector('.cuerpo');
  function sobra() { return i.scrollHeight > c.clientHeight + 1; }
  function ajustar() { for (var t = 3.35; sobra() && t > 2.35; t -= .05) i.style.fontSize = t.toFixed(2) + 'mm'; }
  function todo() { i.style.fontSize = ''; ajustar(); if (sobra()) { i.querySelectorAll('.lleva p').forEach(function (p) { p.remove(); }); i.style.fontSize = ''; ajustar(); } }
  todo(); if (document.fonts) document.fonts.ready.then(todo);
})();
</script>
</body></html>`;
}
