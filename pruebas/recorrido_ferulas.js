// Recorre la pantalla de Férulas como lo haría una persona, con un miembro o rostro inventado (2026-12-26).
// En la consola de pruebas/prueba_ferulas.html?inventado&zona=pie :  (await import('./recorrido_ferulas.js')).recorrer()
const espera = async (f, ms = 30000) => { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) throw new Error('No terminó: ' + f); await new Promise(r => setTimeout(r, 40)); } };
const $ = s => document.querySelector('#ferulas ' + s), libre = () => $('.f-calc').hidden;
const clic = async s => { const b = $(s); if (!b) throw new Error('No está ' + s); if (b.disabled) throw new Error('Apagado ' + s); b.click(); await new Promise(r => setTimeout(r, 60)); await espera(libre); };
export async function recorrer({ lesion = false } = {}) {
  const fer = window.fer, mal = [], res = {}, S = () => fer.estado(), ok = (c, t) => { if (!c) mal.push(t); }; window.confirm = () => true;
  await espera(libre); const zona = S().E.zona;
  const b64 = a => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
  // abre un diseño con los puntos ya marcados, como el que se guarda en el paso 2
  const { limpiarEscaneo, aSTL } = await import('../motor/ferula.js'), ej = zona === 'rostro' ? (await import('./rostro_ejemplo.js')).rostroEjemplo() : await import('./miembros_ejemplo.js').then(m => /^pie/.test(zona) ? m.piernaEjemplo() : m.brazoEjemplo()), m = limpiarEscaneo(ej.tri);
  const archivo = diseno => new File([JSON.stringify({ programa: 'lima-blue-ferulas', version: 1, nombre: 'prueba', diseno, escaneo: { V: b64(m.V), F: b64(m.F), quitados: 0 } })], 'a.ferula');
  fer.abrirDiseno(archivo({ zona, guias: ej.guias, auto: true, holgura: 1, lesion: null, d: null })); await espera(libre); ok(S().paso === 2, 'paso ' + S().paso + ' ' + ($('.f-av.mal')?.textContent ?? ''));
  if (lesion) { const s = S().S, z = s.marcas ? (s.marcas.at(-1) + s.marcas.at(-2)) / 2 : 5, t = s.marcas ? .5 : .6, d = S().E; fer.abrirDiseno(archivo({ ...d, lesion: { p: s.punto(t, z, s.rPiel(t, z)), radio: 12, extra: 3 } })); await espera(libre); ok($('#fCorte svg'), 'sin corte'); res.corte = $('#fCorte')?.textContent.replace(/\s+/g, ' ').slice(-150); }
  await clic('.pie [data-op=sigue]'); ok(S().paso === 3, 'no llegó a Forma');
  const claves = [...document.querySelectorAll('#ferulas .f-carta')].map(b => b.dataset.forma); res.formas = {}; ok([...document.querySelectorAll('#ferulas .f-carta')].every(b => b.querySelector('path')?.getAttribute('d').length > 300), 'falta un dibujo');
  for (const k of claves) {
    if (S().E.d.forma !== k) await clic(`[data-forma=${k}]`); ok(S().E.d.forma === k, 'no cambió a ' + k); const cara = S().S.cara; await new Promise(r => setTimeout(r, 700));   // la vista gira hacia la cara nueva
   
    ok(cara === undefined || S().asas.filter(a => a.frente).length > 3, k + ': no se ven los puntos');
    await clic('[data-paso="5"]'); const n = S().E.d.ranuras.length; await clic('[data-agujero=circulo]'); await clic('[data-agujero=doble]'); await clic('[data-op=masRanura]'); const mas = S().E.d.ranuras.length > n; ok(mas || /No queda lugar/.test($('.f-ayuda').textContent), k + ': no agregó ni avisó');
    await clic('[data-paso="6"]'); const i = S().inf; res.formas[k] = [i.margen.toFixed(1), i.minima.toFixed(2), i.graves.join('/'), i.avisos.join('/')].join(' | '); ok(!i.graves.length, k + ': graves'); res.formas[k] += mas ? '' : ' (sin lugar)';
    await clic('#fDes'); ok(S().inf, k + ': sin revisión al deshacer'); for (let q = 0; q < (mas ? 2 : 1); q++) await clic('#fDes'); ok(S().E.d.ranuras.length === n, k + ': deshacer no volvió'); await clic('[data-paso="3"]');
  }
  // grosor, cuánto abraza, deshacer y volver al modelo
  const mueve = async (k, v) => { const r = $(`[data-reg=${k}]`); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(q => setTimeout(q, 80)); await espera(libre); };
  const b0 = S().E.d.brazo; await mueve('brazo', b0 + 10); ok(S().E.d.brazo === b0 + 10, 'brazo'); await clic('[data-paso="4"]'); await mueve('esp', 3.4); ok(S().E.d.esp === 3.4, 'esp'); await mueve('holgura', 2); ok(S().S.holgura === 2, 'holgura'); await clic('[data-paso="6"]'); res.final = [S().inf.separacion.toFixed(2), S().inf.graves.join('/')].join(' | '); ok(!S().inf.graves.length, 'graves al final');
  // guardado: se abre otra vez igual; uno dañado no reemplaza lo que hay
  const E = S().E; fer.abrirDiseno(archivo(E)); await espera(libre); ok(JSON.stringify(S().E) === JSON.stringify(E), 'al abrir cambió'); const c = JSON.parse(JSON.stringify(E));
  for (const [q, f] of [['sin borde', d => { d.d.der = null; }], ['zona rara', d => { d.zona = 'x'; }], ['forma rara', d => { d.d.forma = 'toString'; }], ['número roto', d => { d.d.izq[0][0] = null; }], ['punto roto', d => { d.guias[Object.keys(d.guias)[0]] = [1]; }]]) { const d = JSON.parse(JSON.stringify(c)); f(d); fer.abrirDiseno(archivo(d)); await espera(libre); ok(JSON.stringify(S().E) === JSON.stringify(E) && $('.f-av.mal'), 'dañado: ' + q); }
  return { zona, mal, ...res };
}
