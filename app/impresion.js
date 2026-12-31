// Módulo Impresión (beta), Ernesto 2026-11-24: varias plantillas de resina (3D, Glam, Class) en la impresora de cinta
// y un solo G-code (para dejar imprimiendo de noche). Es la propuesta B de la maqueta (pruebas/maqueta_impresion.html).
//
// · Cola de impresión: cada diseño que se manda desde 4. Exportar ("Enviar a cola de impresión"), con su material.
//   Se filtra por material; se marcan con el check los que van, y de cada uno si va el par, solo el izquierdo o solo el
//   derecho. Ernesto marca a mano cuáles ya se imprimieron.
// · Ajustes de esta impresión: salen del perfil de la impresora de cinta (Inicio → Máquinas); lo que se cambie aquí
//   vale solo para este G-code (velocidad, temperatura, flujo, relleno, tipo de relleno y paredes). Boquilla de 0,8.
// · Vista como un laminador: cada línea es un hilo de 0,8 mm (app/vistaCinta.js); se ve capa por capa, de lado y de
//   frente al cabezal. El laminado corre en segundo plano (app/laminarCinta.worker.js) con su barra de avance.
// · 28/12 (Ernesto eligió "Máquina en marcha"): la cinta corre y las plantillas salen hacia adelante; "Seguir la boquilla"
//   recorre la línea que se está poniendo. La barra va dividida por plantilla y dice cuánto falta.
// · El G-code (motor/cinta.js) se nombra con todos los pacientes; "(solo derecho)" si va un pie.
// · 15/12: después de generarlo se puede mandar directo a la Layerloop (a su cola, o imprimir ya), sin bajarlo.

import { svgDeCola } from '../motor/dibujoBase.js';
import { huecosDeCola } from '../motor/texturas.js';
import { crearVistaCinta, COLORES_TIPO, COLORES_PIEZA } from './vistaCinta.js';
import { ajustesDeCinta, opcionesConAjustes, TIPOS_RELLENO, COSTURAS, LIMITES_AJUSTES } from './maquinas.js';
import { subirGcode, estadoImpresora } from './enMaquina.js';
import { puede } from './sesion.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n1 = v => String(Math.round(v * 10) / 10).replace('.', ',');

// forma guardada en la cola (Float32 en base64) → plantilla como la de generar (ns, nr, x, y, z, zb)
const deB64 = s => { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return new Float32Array(b.buffer); };
const formas = new Map();
const forma = (it, lado) => {
  const k = it.id + ':' + lado + ':' + it.enviado;
  if (!formas.has(k)) { const f = it[lado]; formas.set(k, { ns: f.ns, nr: f.nr, x: deB64(f.x), y: deB64(f.y), z: deB64(f.z), zb: deB64(f.zb), svg: svgDeCola(f.svg), huecos: huecosDeCola(f.huecos) }); }
  return formas.get(k);
};
// color de la etiqueta del material (por el nombre: Class, Glam, 3D; otro = gris)
const claseMat = nombre => /class/i.test(nombre) ? 'imp-mat-class' : /glam/i.test(nombre) ? 'imp-mat-glam' : /3d/i.test(nombre) ? 'imp-mat-3d' : 'imp-mat-otro';
const nombreCorto = nombre => String(nombre ?? '').replace(/\s*TPU$/i, '');

// estado (se mantiene al ir y volver de la pantalla)
const E = { filtro: 'todas', sel: new Set(), cinta: null, aj: null, modo: 'tipo', verHechas: false, ultimo: null };
let soltarActual = null;
export function soltarImpresion() { soltarActual?.(); soltarActual = null; }

export async function pintarImpresion(cuerpo, ctx) {
  soltarImpresion();
  const maq = ctx.maquinas();
  let cola = [];
  try { cola = await ctx.leerCola(); } catch (e) { cuerpo.innerHTML = `<div class="inicio-aviso"><p>No se pudo leer la cola de impresión: ${esc(e.message)}</p></div>`; return; }
  const porId = new Map(cola.map(x => [x.id, x]));
  for (const id of [...E.sel]) if (!porId.has(id) || porId.get(id).estado === 'impresa') E.sel.delete(id);
  const mats = [...maq.resinas.map(m => ({ id: m.id, nombre: m.nombre })), ...cola.map(x => x.material).filter(m => m && !maq.resinas.some(a => a.id === m.id))]
    .filter((m, i, a) => a.findIndex(b => b.id === m.id) === i);
  if (E.filtro !== 'todas' && !mats.some(m => m.id === E.filtro)) E.filtro = 'todas';
  const cinta = () => maq.cintas.find(c => c.id === E.cinta) ?? maq.cintas[0];
  // los ajustes vuelven a los del perfil si cambió la impresora o se editó su perfil en Máquinas
  const perfil = () => JSON.stringify(ajustesDeCinta(cinta()));
  if (!E.aj || !maq.cintas.some(c => c.id === E.cinta) || E.perfil !== perfil()) { E.cinta = cinta().id; E.aj = ajustesDeCinta(cinta()); E.perfil = perfil(); }

  const campo = (k, etq, u, paso) => `<label class="imp-campo"><span>${etq}</span><input type="number" data-k="${k}" min="${LIMITES_AJUSTES[k][0]}" max="${LIMITES_AJUSTES[k][1]}" step="${paso}" value="${E.aj[k]}"><em>${u}</em></label>`;
  cuerpo.innerHTML = `<div class="inicio-titulo" title="Los diseños llegan desde 4. Exportar → Enviar a cola de impresión. En el 3D: clic izquierdo mueve, derecho gira, rueda acerca."><h2>Impresión <span class="etq-beta">beta</span></h2>
      <span class="nota-fresado">Varias plantillas de resina en la impresora de cinta y un solo G-code. Los diseños llegan desde 4. Exportar → "Enviar a cola de impresión". Clic izquierdo mueve, derecho gira, rueda acerca.</span></div>
    <div class="imp-escena" id="impEscena">
      <canvas id="impC3d"></canvas><div id="impRotulos"></div>
      <div class="imp-flot imp-barraSup">
        <b>Ver:</b>
        ${[['tipo', 'Por tipo de línea'], ['plantilla', 'Por plantilla'], ['material', 'Color del filamento']].map(([v, t]) => `<button class="imp-chip ${E.modo === v ? 'si' : ''}" data-modo="${v}">${t}</button>`).join('')}
        <span class="imp-nota">· Material:</span><span id="impFiltro" class="imp-chips"></span>
      </div>
      <div class="imp-columna">
        <div class="imp-flot imp-ajustes">
          <h3>Ajustes de esta impresión</h3>
          <!-- 16/12 (Ernesto: "algunos elementos se chocan"): la impresora va en una fila entera, con la boquilla al lado del nombre;
               cada ajuste es nombre · casilla · unidad, con aire entre filas -->
          <label class="imp-maquina"><span>Impresora <em>boquilla ${n1(cinta().linea)} mm</em></span><select id="impCinta">${maq.cintas.map(c => `<option value="${esc(c.id)}" ${c.id === E.cinta ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>
          ${campo('vel', 'Velocidad del relleno', 'mm/s', 1)}
          ${campo('temp', 'Temperatura', '°C', 1)}
          ${campo('flujo', 'Flujo general', '%', 1)}
          ${campo('relleno', 'Densidad del relleno', '%', 5)}
          ${campo('flujoR', 'Flujo del relleno', '%', 5)}
          <label class="imp-campo imp-campoSel"><span>Tipo de relleno</span><select data-k="tipo">${TIPOS_RELLENO.map(([v, t]) => `<option value="${v}" ${E.aj.tipo === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          ${campo('paredes', 'Paredes', 'líneas', 1)}
          <label class="imp-campo imp-campoSel" title="Dónde empieza y cierra cada vuelta de pared. En la vista se marca en azul."><span>Costura</span><select data-k="costura">${COSTURAS.map(([v, t]) => `<option value="${v}" ${E.aj.costura === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <div class="imp-nota" title="Salen del perfil (pestaña Ajustes de esta impresora); lo que cambie aquí vale solo para este G-code.">Vale solo para este G-code · <a href="#" id="impPerfil">Volver al perfil</a></div>
          <hr>
          <div class="imp-resumen" id="impResumen"></div>
          <div class="imp-mal" id="impAvisos"></div>
          <div class="imp-acciones">
            <button class="primario" id="impGcode">Generar G-code</button>
            <button id="impPrueba" title="Solo los primeros 40 mm de cinta: la punta de la primera plantilla (unos minutos). Para la primera vez, mirando la máquina.">Prueba chica</button>
            <button id="impMarcar" title="Marca como impresos los diseños elegidos (salen de la cola)">Marcar impresas</button>
            <div class="imp-nota imp-archivo" id="impArchivo"></div>
            <div id="impDespues"></div>
          </div>
        </div>
        <div class="imp-flot imp-capaBox"><span class="imp-tit" id="impTit2d">Capa actual, de frente al cabezal</span><canvas id="impCapa2d"></canvas></div>
      </div>
      <div class="imp-flot imp-leyenda" id="impLeyenda"></div>
      <div class="imp-flot imp-barraCapa">
        <button id="impPlay" title="Ver cómo se imprime" aria-label="Reproducir">▶</button>
        <div class="imp-linea" id="impLinea"><input type="range" id="impCapa" min="0" max="0" step="0.01" value="0" aria-label="Capa"></div><span id="impCapaTxt" class="imp-capaTxt"></span>
        <button id="impBoquilla" aria-pressed="false" title="Acerca la vista y recorre despacio la línea que se está poniendo">Seguir la boquilla</button><button id="impEnfocar">Mirar la capa</button><button id="impTodo">Ver todo</button>
      </div>
      <div class="imp-flot imp-cola" id="impCola"></div>
      <div class="imp-flot imp-laminando" id="impLaminando" hidden></div>
    </div>`;
  const $ = id => cuerpo.querySelector('#' + id);

  const escena = $('impEscena');   // el alto (hasta abajo de la ventana, sin bajar con la rueda) lo da impresion.css

  const cv = $('impC3d');
  let vista = null;
  try { vista = crearVistaCinta(cv, { ancho: cinta().ancho, angulo: cinta().angulo }); }
  catch (e) { escena.insertAdjacentHTML('beforeend', `<div class="imp-flot imp-laminando">No se pudo abrir la vista 3D: ${esc(e.message)}</div>`); return; }

  const rango = $('impCapa');
  // ---------- laminar en segundo plano ----------
  // si se pide otra cosa a mitad (otra selección u otro ajuste), se corta ese trabajo y se empieza de nuevo
  let trabajador = null, ocupado = false, pedidoId = 0, espera = null, R = null, firmaR = '', capa = 0, paso = 0, corre = false, lento = false, cuadro = 0;   // paso = capa con decimales (la cantidad de capas = terminado)
  const nuevoTrabajador = () => { trabajador = new Worker(new URL('./laminarCinta.worker.js', import.meta.url), { type: 'module' }); trabajador.onmessage = alResponder;
    // si el laminador se cae entero, se avisa (antes quedaba "Laminando…" para siempre)
    trabajador.onerror = e => { ocupado = false; firmaR = ''; if (!vista) return; $('impLaminando').hidden = true; $('impAvisos').textContent = 'Error al laminar: ' + (e.message || 'no se pudo abrir el laminador') + '. Recargue la página.'; nuevoTrabajador(); }; };
  nuevoTrabajador();
  soltarActual = () => {
    clearTimeout(espera); cancelAnimationFrame(cuadro); corre = false; trabajador?.terminate(); trabajador = null;
    vista?.soltar(); vista = null;
  };

  const visibles = () => cola.filter(x => (E.filtro === 'todas' || (x.material?.id ?? '') === E.filtro) && (E.verHechas || x.estado !== 'impresa'));
  const elegidos = () => cola.filter(x => E.sel.has(x.id) && x.estado !== 'impresa' && (E.filtro === 'todas' || (x.material?.id ?? '') === E.filtro));
  // en la cinta: la punta primero; el par sale derecho y después izquierdo
  function piezas() {
    const out = [];
    for (const it of elegidos()) for (const lado of it.pies === 'izq' ? ['izq'] : it.pies === 'der' ? ['der'] : ['der', 'izq'])
      out.push({ it, lado, nombre: `${[it.paciente, nombreCorto(it.material?.nombre), it.calzado].filter(Boolean).join(' ')} · ${lado}` });
    return out;
  }
  const opciones = () => opcionesConAjustes(cinta(), E.aj);
  const firma = () => JSON.stringify([piezas().map(p => p.it.id + p.lado + p.it.enviado), E.cinta, E.aj]);

  function laminar() {
    clearTimeout(espera);
    E.ultimo = null; $('impDespues').innerHTML = '';
    espera = setTimeout(() => {
      const ps = piezas(), el = $('impLaminando');
      el.hidden = !ps.length;
      const pacs = new Set(ps.map(p => p.it.id)).size;
      el.innerHTML = `Laminando ${ps.length} plantilla${ps.length === 1 ? '' : 's'} (${pacs} paciente${pacs === 1 ? '' : 's'})… <span id="impPct">0 %</span>
        <div class="imp-barra"><i id="impBarra"></i></div><div class="imp-nota">Unos 8 s por plantilla. Mientras, se ve lo anterior en gris.</div>`;
      cv.classList.toggle('imp-viejo', !!R && ps.length > 0);
      if (!ps.length) { parar(); R = null; firmaR = ''; vista.poner([], []); pintarLinea(); textos(); dibujar2D(); return; }
      if (ocupado) { trabajador.terminate(); nuevoTrabajador(); }
      ocupado = true;
      trabajador.postMessage({ id: ++pedidoId, firma: firma(), piezas: ps.map(p => ({ g: forma(p.it, p.lado), nombre: p.nombre, lado: p.lado })), op: opciones() });
    }, 350);
  }
  function alResponder({ data }) {
    if (data.id !== pedidoId || !vista) return;   // llegó tarde: ya se pidió otra
    if (data.avance != null) { const p = Math.round(data.avance * 100) + ' %'; $('impPct').textContent = p; $('impBarra').style.width = p; return; }
    ocupado = false; cv.classList.remove('imp-viejo'); $('impLaminando').hidden = true;
    if (data.error) { $('impAvisos').textContent = 'Error al laminar: ' + data.error.split('\n')[0]; return; }
    // si cambió qué plantillas van (no solo un ajuste), se encuadra todo de nuevo para que se vean las nuevas
    const nuevas = !R || R.piezas.map(p => p.nombre).join() !== data.piezas.map(p => p.nombre).join();
    R = data; firmaR = data.firma;
    // en la máquina, X y el avance de la cinta van al revés que en un plano visto desde arriba: para verlas como salen
    // (el derecho como derecho), la vista da vuelta X. El G-code no se toca.
    const AN = cinta().ancho; R.capas = R.capas.map(c => ({ ...c, recorridos: c.recorridos.map(r => ({ ...r, pts: r.pts.map(([x, s]) => [AN - x, s]) })) }));
    vista.poner(R.capas, R.piezas);
    pintarLinea();
    if (nuevas) { parar(); seguir(false); }
    irA(nuevas ? R.capas.length : Math.min(paso, R.capas.length)); textos();
  }

  // ---------- textos ----------
  const nombreArchivo = () => {
    const ps = piezas(), its = [...new Set(ps.map(p => p.it))];
    // cada diseño: paciente, material y calzado (Ernesto 2026-12-16: sin talla ni medidas)
    const uno = it => [it.paciente, nombreCorto(it.material?.nombre), it.calzado].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim()
      + (it.pies === 'der' ? ' (solo derecho)' : it.pies === 'izq' ? ' (solo izquierdo)' : '');
    return its.map(uno).join(' + ').slice(0, 180).trim() + ' cinta BETA.gcode';
  };
  const dura = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`; };
  function textoCapa() {
    const c = R?.capas[capa], n = R?.capas.length;
    $('impCapaTxt').innerHTML = c ? `<b>Capa ${capa + 1}</b> de ${n} · cinta ${c.z.toFixed(0)} mm${paso < n ? ` · faltan ≈ ${dura(R.segundos * (1 - paso / n))}` : ''}` : '—';
  }
  function textos() {
    textoCapa();
    $('impLeyenda').innerHTML = E.modo === 'plantilla' && R
      ? R.piezas.map((p, i) => `<div><i style="background:${COLORES_PIEZA[i % 6]}"></i>${esc(p.nombre)}</div>`).join('')
      : E.modo === 'material' ? '<div><i style="background:#dbd9d1"></i>Color del filamento (TPU espumado)</div>'
      : `<div><i style="background:${COLORES_TIPO.exterior}"></i>Pared exterior</div><div><i style="background:${COLORES_TIPO.interior}"></i>Paredes interiores</div><div><i style="background:${COLORES_TIPO.relleno}"></i>Relleno ${{ giroide: 'giroide', cubico: 'cúbico', concentrico: 'concéntrico' }[E.aj.tipo]}</div><div><i style="background:${COLORES_TIPO.costura}"></i>Costura</div>`;
    const min = R ? Math.round(R.segundos / 60) : 0;
    $('impResumen').innerHTML = R ? `
      <div><span>Plantillas</span><b>${R.piezas.length}</b></div>
      <div><span>Tiempo</span><b>≈ ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min</b></div>
      <div><span>Filamento</span><b>${n1(R.filamento / 1000)} m · ${Math.round(R.gramos)} g</b></div>
      <div><span>Cinta</span><b>${Math.round(R.largoCinta / 10)} cm · ${R.capas.length} capas</b></div>
      <div class="imp-nota">Calculado por el laminador (beta) en ${n1(R.ms / 1000)} s.</div>` : `<div class="imp-nota">${cola.some(x => x.estado !== 'impresa') ? 'Marque en la cola las plantillas que van.' : 'La cola está vacía: los diseños de resina se mandan desde 4. Exportar → "Enviar a cola de impresión".'}</div>`;
    $('impAvisos').textContent = R?.avisos?.join(' ') ?? '';
    $('impArchivo').textContent = piezas().length ? 'Archivo: ' + nombreArchivo() : '';
    $('impArchivo').title = $('impArchivo').textContent;
  }
  function pintarFiltro() {
    $('impFiltro').innerHTML = [{ id: 'todas', nombre: 'Todas' }, ...mats].map(m => `<button class="imp-chip ${E.filtro === m.id ? 'si' : ''}" data-filtro="${esc(m.id)}">${esc(nombreCorto(m.nombre))}</button>`).join('');
  }
  function pintarCola() {
    const pend = cola.filter(x => x.estado !== 'impresa'), vis = visibles();
    $('impCola').innerHTML = `<div class="imp-colaTit"><b>Cola de impresión</b><span class="imp-nota">${pend.length} por imprimir</span>
        <label class="imp-nota"><input type="checkbox" id="impVerHechas" ${E.verHechas ? 'checked' : ''}> Ver las ya impresas</label></div>` +
      (vis.length ? vis.map(it => {
        const hecha = it.estado === 'impresa', si = E.sel.has(it.id) && !hecha;
        return `<div class="imp-carta ${si ? 'si' : ''} ${hecha ? 'hecha' : ''}" data-carta="${esc(it.id)}" title="${esc(it.disenador ? it.disenador + ' › ' + it.carpeta : '')}">
          <div class="imp-cartaCab"><input type="checkbox" ${si ? 'checked' : ''} ${hecha ? 'disabled' : ''} tabindex="-1"> <b>${esc(it.paciente)}</b>
            <button class="imp-x" data-quitar="${esc(it.id)}" title="${hecha ? 'Volver a la cola' : 'Quitar de la cola'}">${hecha ? '↺' : '✕'}</button></div>
          <div class="imp-cartaPie"><span class="imp-mat ${claseMat(it.material?.nombre)}">${esc(nombreCorto(it.material?.nombre ?? '—'))}</span>
            <span class="imp-nota">${esc(it.talla ?? '')}${hecha ? ' · ✔ impresa' : ''}</span>
            <select data-pies="${esc(it.id)}" title="Qué pies se imprimen" ${hecha ? 'disabled' : ''}>${[['ambos', 'Par'], ['izq', 'Solo izq.'], ['der', 'Solo der.']].map(([v, t]) => `<option value="${v}" ${(it.pies ?? 'ambos') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        </div>`;
      }).join('') : `<div class="imp-vacia imp-nota">${cola.length ? (E.filtro === 'todas' ? 'No hay diseños por imprimir.' : 'No hay diseños de este material por imprimir.') : 'Todavía no hay diseños en la cola. Se mandan desde un diseño de resina: 4. Exportar → "Enviar a cola de impresión".'}</div>`);
  }

  // ---------- capa actual en 2D: los hilos con su ancho real ----------
  const c2 = $('impCapa2d'), g2 = c2.getContext('2d');
  function dibujar2D() {
    if (!c2.isConnected) return;
    const dpr = devicePixelRatio || 1, W = c2.clientWidth, H = c2.clientHeight;
    if (c2.width !== Math.round(W * dpr) || c2.height !== Math.round(H * dpr)) { c2.width = Math.round(W * dpr); c2.height = Math.round(H * dpr); }
    g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, W, H);
    const c = R?.capas[capa]; if (!c || !c.recorridos.length) return;
    let x0 = 1e9, x1 = -1e9, s1 = 3;
    for (const r of c.recorridos) for (const [x, s] of r.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); s1 = Math.max(s1, s); }
    const k = Math.min((W - 30) / (x1 - x0 + 2), (H - 44) / (s1 + 1)), ox = (W - (x1 + x0) * k) / 2, base = H - 14;
    g2.fillStyle = '#4a5059'; g2.fillRect(0, base + 2, W, 5);
    const P = ([x, s]) => [ox + x * k, base - s * k];
    const col = { 'WALL-OUTER': COLORES_TIPO.exterior, 'WALL-INNER': COLORES_TIPO.interior, FILL: COLORES_TIPO.relleno };
    g2.lineCap = 'round'; g2.lineJoin = 'round';
    // dos pasadas: el hilo y su brillo encima (se ve redondo, como plástico)
    const ancho = cinta().linea;
    for (const [brillo, f, alfa] of [[0, 1, 1], [1, 0.45, 0.45]]) for (const r of c.recorridos) {
      g2.strokeStyle = brillo ? '#fff' : col[r.tipo] ?? COLORES_TIPO.relleno; g2.globalAlpha = alfa; g2.lineWidth = Math.max(1, ancho * k * f);
      g2.beginPath(); r.pts.forEach((p, i) => { const [a, b] = P(p); i ? g2.lineTo(a, b) : g2.moveTo(a, b); }); g2.stroke();
    }
    g2.globalAlpha = 1;
    for (const r of c.recorridos) if (r.costura) { const [a, b] = P(r.pts[0]); g2.fillStyle = COLORES_TIPO.costura; g2.strokeStyle = '#fff'; g2.lineWidth = 1.5; g2.beginPath(); g2.arc(a, b, 4.5, 0, 7); g2.fill(); g2.stroke(); }
    $('impTit2d').textContent = `Capa ${capa + 1}, de frente al cabezal · líneas de ${n1(ancho)} mm`;
  }

  // ---------- nombres sobre cada plantilla ----------
  // al costado de cada una, con cuánto va; si dos se pisan (muchas en la cinta), queda la que está más cerca del cabezal
  const ro = $('impRotulos');
  function pintarLinea() {
    const l = $('impLinea'), n = R?.capas.length ?? 0, total = R?.largoCinta || 1; l.querySelectorAll('div').forEach(x => x.remove()); ro.innerHTML = ''; rango.max = n;
    (R?.piezas ?? [null]).forEach((p, i, a) => {
      const d = document.createElement('div'), b = document.createElement('i'), de = i ? (p.b0 / total) * 100 : 0, hasta = p && i < a.length - 1 ? (a[i + 1].b0 / total) * 100 : 100;
      Object.assign(b.dataset, { de, hasta }); d.style.left = `calc(${de}% + ${i ? 1.5 : 0}px)`; d.style.right = `calc(${100 - hasta}% + ${i < a.length - 1 ? 1.5 : 0}px)`; d.append(b); l.prepend(d);
      if (p) ro.insertAdjacentHTML('beforeend', `<div class="imp-rot"><svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5"/><circle cx="7" cy="7" r="5" transform="rotate(-90 7 7)"/></svg><span>${esc(p.nombre)}</span><em></em></div>`);
    });
  }
  const pintarAvance = () => { const n = R?.capas.length || 1; for (const b of cuerpo.querySelectorAll('#impLinea i')) b.style.width = Math.max(0, Math.min(1, ((R ? paso / n : 0) * 100 - b.dataset.de) / (b.dataset.hasta - b.dataset.de))) * 100 + '%'; };
  vista.alDibujar(() => {
    if (!R || !vista) return;
    const z = paso >= R.capas.length ? Infinity : R.capas[capa].z, puestos = [], W = ro.clientWidth, H = ro.clientHeight;
    for (let i = R.piezas.length - 1; i >= 0; i--) {
      const p = R.piezas[i], el = ro.children[i]; if (!el) continue;
      const a = Math.max(0, Math.min(1, (z - p.b0) / p.largo)), q = a > 0.25 && !lento ? vista.proyectar([cinta().ancho - 20, p.b0 + (p.largo * a) / 2, 4]) : null, w = el.offsetWidth / 2 + 4;
      const ve = q?.visible && q.x > w && q.x < W - w && q.y > 90 && q.y < H - 80 && !puestos.some(o => Math.abs(o.x - q.x) < o.w + w && Math.abs(o.y - q.y) < 30);
      el.classList.toggle('ve', !!ve); if (!ve) continue;
      puestos.push({ x: q.x, y: q.y, w }); el.classList.toggle('lista', a >= 1);
      el.style.transform = `translate(${Math.round(q.x)}px, ${Math.round(q.y)}px) translate(-50%, -100%)`;
      el.querySelector('circle + circle').setAttribute('stroke-dasharray', `${(a * 31.4).toFixed(1)} 40`); el.querySelector('em').textContent = a >= 1 ? '' : Math.round(a * 100) + ' %';
    }
  });

  // ---------- controles ----------
  cuerpo.querySelectorAll('[data-k]').forEach(el => el.addEventListener('input', () => {
    const k = el.dataset.k;
    if (k === 'tipo' || k === 'costura') E.aj[k] = el.value;
    else { const v = parseFloat(el.value); if (!Number.isFinite(v)) return; E.aj[k] = v; }
    textos(); laminar();
  }));
  $('impCinta').onchange = () => { E.cinta = $('impCinta').value; E.aj = null; pintarImpresion(cuerpo, ctx); };
  $('impPerfil').onclick = ev => { ev.preventDefault(); E.aj = null; pintarImpresion(cuerpo, ctx); };
  cuerpo.querySelectorAll('[data-modo]').forEach(b => b.onclick = () => {
    E.modo = b.dataset.modo; cuerpo.querySelectorAll('[data-modo]').forEach(x => x.classList.toggle('si', x === b));
    vista.modo(E.modo); textos(); vista.pedir();
  });
  $('impFiltro').onclick = ev => { const b = ev.target.closest('[data-filtro]'); if (!b) return; E.filtro = b.dataset.filtro; pintarFiltro(); pintarCola(); textos(); laminar(); };
  $('impCola').addEventListener('change', async ev => {
    const t = ev.target;
    if (t.id === 'impVerHechas') { E.verHechas = t.checked; pintarCola(); return; }
    if (t.dataset.pies) {
      const it = porId.get(t.dataset.pies); if (!it) return;
      it.pies = t.value;
      try { await ctx.guardarEnCola(it); } catch (e) { alert('No se pudo guardar: ' + e.message); }
      textos(); if (E.sel.has(it.id)) laminar();
    }
  });
  $('impCola').addEventListener('click', async ev => {
    const q = ev.target.closest('[data-quitar]');
    if (q) {
      ev.stopPropagation();
      const it = porId.get(q.dataset.quitar); if (!it) return;
      try {
        if (it.estado === 'impresa') { it.estado = 'pendiente'; delete it.impresa; await ctx.guardarEnCola(it); }
        else {
          if (!confirm(`¿Quitar a ${it.paciente} de la cola de impresión? (El diseño no se borra; se puede volver a enviar desde 4. Exportar.)`)) return;
          await ctx.quitarDeCola(it.id); cola = cola.filter(x => x !== it); porId.delete(it.id);
          if (E.sel.delete(it.id)) laminar();
        }
      } catch (e) { alert('No se pudo cambiar la cola: ' + e.message); }
      pintarCola(); textos(); return;
    }
    if (ev.target.closest('select')) return;
    const carta = ev.target.closest('[data-carta]'); if (!carta) return;
    const it = porId.get(carta.dataset.carta); if (!it || it.estado === 'impresa') return;
    E.sel.has(it.id) ? E.sel.delete(it.id) : E.sel.add(it.id);
    pintarCola(); textos(); laminar();
  });
  // paso = capa con decimales; lo que cuesta (textos y capa de frente) solo cuando cambia de capa
  function irA(t) {
    if (!vista || !R) return;
    const n = R.capas.length, c = Math.max(0, Math.min(n - 1, Math.floor(t))), otra = c !== capa || t >= n || !corre; paso = Math.max(0, Math.min(n, t)); capa = c;
    rango.value = paso; vista.capa(paso); pintarAvance(); if (otra) { textoCapa(); dibujar2D(); }
  }
  function boton() { const b = $('impPlay'); b.textContent = corre ? '❚❚' : '▶'; b.setAttribute('aria-label', corre ? 'Pausar' : 'Reproducir'); }
  function parar() { corre = false; cancelAnimationFrame(cuadro); vista?.animar(false); boton(); }
  function arrancar() {
    if (!R) return; if (paso >= R.capas.length) { irA(0); vista.camara(lento ? 'capa' : 'auto'); }
    corre = true; vista.animar(true); boton(); let antes = performance.now();
    const seguido = ahora => {
      if (!corre || !vista || !R) return; const dt = Math.max(0, Math.min(0.1, (ahora - antes) / 1000)); antes = ahora;
      // un par tarda unos 30 s; una cola larga, un minuto; siguiendo la boquilla, unos 2 s por capa
      irA(paso + dt * (lento ? 0.45 : Math.max(18, R.capas.length / 60)));
      if (paso >= R.capas.length) parar(); else cuadro = requestAnimationFrame(seguido);
    };
    cuadro = requestAnimationFrame(seguido);
  }
  function seguir(v) { lento = v; $('impBoquilla').setAttribute('aria-pressed', v); $('impBoquilla').classList.toggle('si', v); vista?.seguirBoquilla(v); vista?.camara(v ? 'capa' : 'auto'); }
  rango.addEventListener('input', () => { parar(); irA(lento ? +rango.value : Math.round(+rango.value)); });
  $('impPlay').onclick = () => corre ? parar() : arrancar();
  $('impBoquilla').onclick = () => {
    if (!R) return; if (lento) { seguir(false); return; }
    // al principio o ya terminado no hay mucho que ver: se va a la mitad de la primera plantilla
    if (paso >= R.capas.length || capa < 20) { const p = R.piezas[0], k = R.capas.findIndex(c => c.z > p.b0 + p.largo / 2); irA(Math.max(0, k)); }
    seguir(true); if (!corre) arrancar();
  };
  $('impTodo').onclick = () => { if (lento) seguir(false); vista.camara('todo'); };
  $('impEnfocar').onclick = () => { if (R) vista.camara('capa'); };
  new ResizeObserver(() => dibujar2D()).observe(c2);

  // ---------- G-code ----------
  const aviso = t => { $('impDespues').innerHTML = `<div class="imp-mal">${esc(t)}</div>`; };
  async function guardar(nombre, texto) {
    // carpeta elegida (como en 4. Exportar): se pregunta antes, el navegador solo abre el diálogo justo después del clic
    let destino = null;
    try { if (localStorage.getItem('plantillas.elegirCarpeta') === '1' && window.showDirectoryPicker) destino = await window.showDirectoryPicker({ id: 'plantillas-exportar', mode: 'readwrite', startIn: 'downloads' }); }
    catch (e) { if (e.name === 'AbortError') throw new Error('no se eligió la carpeta'); }
    await ctx.guardarGcode(nombre, texto);
    if (destino) { const f = await destino.getFileHandle(nombre, { create: true }), w = await f.createWritable(); await w.write(texto); await w.close(); }
    return destino ? `la carpeta "${destino.name}" (y copia en ${ctx.carpeta()})` : ctx.carpeta();
  }
  // mandar el G-code recién generado a la impresora (Layerloop, por el servidor del programa)
  function ofrecerMandar(nombre, texto, meta, esPrueba) {
    if (!puede('impresion', 'agregar')) return;
    const caja = document.createElement('div'); caja.className = 'imp-mandar';
    caja.innerHTML = `<b>Mandar a la impresora</b><div class="imp-mandarB"><button data-m="cola">A la cola de la impresora</button>${puede('impresion', 'modificar') ? '<button class="primario" data-m="ya">Imprimir ya</button>' : ''}</div><div class="imp-nota" data-m="txt"></div>`;
    $('impDespues').append(caja);
    const txt = caja.querySelector('[data-m=txt]');
    caja.querySelectorAll('button').forEach(b => b.onclick = async () => {
      const ya = b.dataset.m === 'ya', e = estadoImpresora();
      if (!e?.conectado) { txt.textContent = 'La impresora no está conectada' + (e?.motivo ? ': ' + e.motivo : '.'); return; }
      if (ya && e.imprimiendo) { txt.textContent = `La impresora está ocupada con "${e.trabajo}". Mándelo a la cola: se imprime después.`; return; }
      if (ya && !confirm(`¿Imprimir ahora "${nombre}"?\n\nEs un G-code BETA del programa${esPrueba ? '' : '. Si es de las primeras veces, mejor la "Prueba chica" primero'}. Revise que la cinta esté despejada y quédese mirando el comienzo.`)) return;
      caja.querySelectorAll('button').forEach(x => { x.disabled = true; });
      try {
        await subirGcode(nombre, texto, { aCola: true, iniciar: ya, meta }, p => { txt.textContent = `Subiendo ${p} %…`; });
        txt.innerHTML = ya ? 'Listo: <b>empezó a imprimir</b>. Se puede seguir en "En la máquina".' : 'Listo: quedó en la cola de la impresora. Se arranca desde "En la máquina" (o solo, si el autoinicio está prendido).';
      } catch (er) { txt.textContent = 'No se pudo mandar: ' + er.message; caja.querySelectorAll('button').forEach(x => { x.disabled = false; }); }
    });
  }
  $('impGcode').onclick = async () => {
    if (!piezas().length) { aviso('Marque primero en la cola las plantillas que van.'); return; }
    if (!R || ocupado || firmaR !== firma()) { aviso('Espere a que termine de laminar (la barra del centro) y vuelva a hacer clic.'); return; }
    if (R.avisos.length) { aviso('No se generó el G-code: ' + R.avisos.join(' ')); return; }
    const nombre = nombreArchivo(), ids = [...new Set(piezas().map(p => p.it.id))];
    try {
      const donde = await guardar(nombre, R.texto);
      const min = Math.round(R.segundos / 60);
      E.ultimo = ids;
      $('impDespues').innerHTML = `<div class="imp-listo">Guardado "${esc(nombre)}" en ${esc(donde)}: ${R.capas.length} capas, ≈ ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min, ${Math.round(R.gramos)} g.
        BETA: revíselo en la vista previa de la impresora (o de ideaMaker) antes de imprimir. Cuando salga bien, use "Marcar impresas".</div>`;
      ofrecerMandar(nombre, R.texto, { pacientes: [...new Set(piezas().map(p => p.it.paciente))].join(', '), disenos: ids.join(','), plantillas: piezas().length, segundos: R.segundos, gramos: R.gramos }, false);
    } catch (e) { aviso('No se generó el G-code: ' + e.message); }
  };
  // prueba chica: solo los primeros 40 mm de cinta (la punta de la primera plantilla), para la primera vez
  $('impPrueba').onclick = async () => {
    const p = piezas()[0];
    if (!p) { aviso('Marque primero en la cola las plantillas que van.'); return; }
    const nombre = `${String(p.it.paciente).replace(/[\\/:*?"<>|]/g, '').trim()} ${p.lado === 'der' ? 'derecho' : 'izquierdo'} cinta PRUEBA 40mm BETA.gcode`;
    $('impPrueba').disabled = true;
    try {
      const { gcodeCinta } = await import('../motor/cinta.js');
      const r = gcodeCinta([{ g: forma(p.it, p.lado), nombre: p.nombre + ' (prueba 40 mm)', lado: p.lado }], { ...opciones(), hastaMm: 40 });
      if (r.avisos.length) { aviso('No se generó la prueba: ' + r.avisos.join(' ')); return; }
      const donde = await guardar(nombre, r.texto), min = Math.round(r.segundos / 60);
      $('impDespues').innerHTML = `<div class="imp-listo">Guardada la prueba "${esc(nombre)}" en ${esc(donde)}: ${r.numCapas} capas, ≈ ${min} min. Imprímala mirando la máquina.</div>`;
      ofrecerMandar(nombre, r.texto, { pacientes: p.it.paciente, disenos: String(p.it.id), plantillas: 1, segundos: r.segundos }, true);
    } catch (e) { aviso('No se generó la prueba: ' + e.message); }
    finally { $('impPrueba').disabled = false; }
  };
  // Ernesto las marca a mano cuando ya salieron bien de la impresora: las del último G-code, o las marcadas
  $('impMarcar').onclick = async () => {
    const ids = E.ultimo?.length ? E.ultimo : elegidos().map(x => x.id);
    if (!ids.length) { aviso('Marque en la cola los diseños que ya se imprimieron.'); return; }
    const nombres = ids.map(id => porId.get(id)?.paciente).filter(Boolean);
    if (!confirm(`¿Marcar como impresos ${ids.length === 1 ? 'este diseño' : `estos ${ids.length} diseños`}: ${nombres.join(', ')}? Salen de la cola (se pueden ver con "Ver las ya impresas").`)) return;
    try {
      for (const id of ids) { const it = porId.get(id); if (!it) continue; it.estado = 'impresa'; it.impresa = new Date().toISOString(); await ctx.guardarEnCola(it); E.sel.delete(id); }
    } catch (e) { alert('No se pudo marcar: ' + e.message); }
    E.ultimo = null; pintarCola(); textos(); laminar();
  };

  vista.modo(E.modo);
  pintarFiltro(); pintarCola(); textos(); laminar();
}
