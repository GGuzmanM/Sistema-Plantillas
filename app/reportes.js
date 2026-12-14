// Reportes de problemas (Ernesto, 2026-12-07): cualquiera manda desde el programa qué pasó, cómo llegó a ese error y
// cómo debería solucionarse. Si hay un diseño abierto, el reporte queda vinculado a él y desde la bandeja se lo abre.
//
// Se guardan en la carpeta compartida, en Reportes/<id>.json (uno por archivo: dos PC no se pisan), con la imagen de la
// vista 3D en Reportes/<id> vista.png. La bandeja está en Inicio → Reportes.
//
// Además de lo que escribe la persona, el reporte lleva lo que anotó el programa solo: los últimos errores (los que
// salen en rojo, los avisos y los errores internos) y las últimas acciones (botones y campos que se tocaron), y una
// copia del diseño tal como estaba al reportar (por si después se sigue cambiando).

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fecha = iso => iso ? new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : '';
const hora = iso => iso ? new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';

export const GRAVEDAD = { menor: 'Menor, puedo seguir', frena: 'Me frena', bloquea: 'No puedo trabajar' };
export const ESTADOS = { nuevo: 'Nuevo', revision: 'En revisión', resuelto: 'Resuelto' };

// ---- Lo que anota el programa solo (en memoria, mientras la página está abierta) ----
const errores = [], acciones = [];
const poner = (lista, max, x) => { lista.push({ hora: new Date().toISOString(), ...x }); if (lista.length > max) lista.shift(); };
export function anotarError(tipo, texto) { poner(errores, 15, { tipo, texto: String(texto ?? '').slice(0, 600) }); }

window.addEventListener('error', e => anotarError('interno', `${e.message}${e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : ''}${e.error?.stack ? '\n' + String(e.error.stack).split('\n').slice(1, 4).join('\n') : ''}`));
window.addEventListener('unhandledrejection', e => anotarError('interno', (e.reason?.message ?? String(e.reason)) + (e.reason?.stack ? '\n' + String(e.reason.stack).split('\n').slice(1, 4).join('\n') : '')));
// los avisos (alert) también: muchos errores del programa salen así ("No se pudo…")
const alertaOriginal = window.alert.bind(window);
window.alert = m => { anotarError('aviso', m); return alertaOriginal(m); };

// últimas acciones: el texto del botón o pestaña que se tocó, y el campo que se cambió con su valor
const nombreDe = el => {
  const t = el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.title || el.textContent || el.name || el.id || '';
  return t.replace(/\s+/g, ' ').trim().slice(0, 60);
};
document.addEventListener('click', e => {
  const b = e.target.closest?.('button, [role=tab], a, summary, [data-par]');
  if (!b || b.closest('#ventanaReporte, [data-reportar]')) return;
  const n = nombreDe(b); if (n) poner(acciones, 40, { que: 'clic', texto: n });
}, true);
document.addEventListener('change', e => {
  const el = e.target; if (!el?.matches?.('input, select, textarea') || el.closest('#ventanaReporte') || el.type === 'file') return;
  const v = el.type === 'checkbox' ? (el.checked ? 'sí' : 'no') : el.tagName === 'SELECT' ? el.selectedOptions[0]?.textContent : el.value;
  poner(acciones, 40, { que: 'cambio', texto: `${nombreDe(el) || 'campo'} = ${String(v ?? '').slice(0, 40)}` });
}, true);
const ultimasAcciones = () => [...acciones];

// ---- Ventana para mandar un reporte ----
// op = { proyecto, receta, modulo, captura (dataURL de la vista 3D o null), enviar(reporte, imagen) → Promise, mensaje }
export function abrirVentanaReporte(op) {
  let dlg = document.getElementById('ventanaReporte');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'ventanaReporte'; dlg.className = 'ventana-reporte'; document.body.append(dlg); }
  const p = op.proyecto, errs = [...errores], acc = ultimasAcciones();
  const autor = p?.disenador || localStorage.getItem('reporte-autor') || '';
  const disenoTxt = p ? `${p.datos?.paciente || p.carpeta.split('/')[0]} (${p.disenador})` : '';
  dlg.innerHTML = `<form method="dialog" class="rep-form">
    <h3>Reportar un problema</h3>
    <p class="rep-intro">Le llega a Ernesto en Inicio → Reportes. Escriba con sus palabras, como se lo contaría.</p>
    <label>¿Quién reporta?<input type="text" name="autor" maxlength="60" value="${esc(autor)}" placeholder="Su nombre" required></label>
    <label>¿Qué pasó? <small>El error o lo que salió mal</small>
      <textarea name="que" rows="3" maxlength="3000" required placeholder="Ej.: al poner la cuña interna de retropié el arco sale con un escalón"></textarea></label>
    <label>¿Cómo llegó a ese error? <small>Los pasos, en orden</small>
      <textarea name="pasos" rows="4" maxlength="3000" placeholder="1. Abrí el paciente…&#10;2. En 2. Diseño agregué…&#10;3. Al cambiar la altura…"></textarea></label>
    <label>¿Cómo debería solucionarse? <small>Lo que esperaba que pasara</small>
      <textarea name="solucion" rows="3" maxlength="3000" placeholder="Ej.: que el arco suba parejo, sin escalón"></textarea></label>
    <label>¿Cuánto le afecta?<select name="gravedad">${Object.entries(GRAVEDAD).map(([k, v]) => `<option value="${k}"${k === 'frena' ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    ${p ? `<label class="rep-check"><input type="checkbox" name="vincular" checked> Vincular al diseño abierto: <b>${esc(disenoTxt)}</b> (desde el reporte se lo puede abrir)</label>` : '<p class="rep-nota">No hay un diseño abierto: el reporte va sin diseño vinculado.</p>'}
    ${op.captura ? `<label class="rep-check"><input type="checkbox" name="imagen" checked> Adjuntar la imagen de la vista 3D</label><img class="rep-mini" src="${op.captura}" alt="Vista 3D que se adjunta">` : ''}
    <details class="rep-auto"><summary>También se adjunta solo: ${errs.length} ${errs.length === 1 ? 'error anotado' : 'errores anotados'} y ${acc.length === 1 ? 'la última acción' : `las últimas ${acc.length} acciones`}</summary>
      ${errs.length ? `<ul>${errs.map(e => `<li><span>${hora(e.hora)}</span> ${esc(e.texto.split('\n')[0])}</li>`).join('')}</ul>` : '<p>El programa no anotó errores en esta sesión.</p>'}
      ${acc.length ? `<ol>${acc.slice(-12).map(a => `<li><span>${hora(a.hora)}</span> ${esc(a.texto)}</li>`).join('')}</ol>` : ''}
    </details>
    <p class="rep-error" hidden></p>
    <div class="rep-pie"><button type="button" value="cancelar" data-cerrar>Cancelar</button><button type="submit" class="primario">Enviar reporte</button></div>
  </form>`;
  const f = dlg.querySelector('form'), err = dlg.querySelector('.rep-error');
  dlg.querySelector('[data-cerrar]').onclick = () => dlg.close();
  f.onsubmit = async ev => {
    ev.preventDefault();
    const val = n => f.elements[n]?.value.trim() ?? '';
    if (!val('autor') || !val('que')) { (val('autor') ? f.elements.que : f.elements.autor).focus(); return; }
    const vincular = p && f.elements.vincular?.checked, ahora = new Date();
    const dd = n => String(n).padStart(2, '0');   // con la hora de Lima (la de la PC), no la UTC
    const id = `R-${ahora.getFullYear()}${dd(ahora.getMonth() + 1)}${dd(ahora.getDate())}-${dd(ahora.getHours())}${dd(ahora.getMinutes())}-${Math.random().toString(36).slice(2, 6)}`;
    const reporte = {
      id, creado: ahora.toISOString(), estado: 'nuevo', autor: val('autor').slice(0, 60),
      que: val('que'), pasos: val('pasos'), solucion: val('solucion'), gravedad: f.elements.gravedad.value,
      diseno: vincular ? { disenador: p.disenador, carpeta: p.carpeta, paciente: p.datos?.paciente || '' } : null,
      modulo: op.modulo || '', receta: vincular ? op.receta : null,
      errores: errs, acciones: acc, navegador: navigator.userAgent, pantalla: `${innerWidth}×${innerHeight}`,
      respuesta: '', imagen: false,
    };
    const imagen = op.captura && f.elements.imagen?.checked ? op.captura : null;
    reporte.imagen = !!imagen;
    const b = f.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Enviando…'; err.hidden = true;
    try {
      await op.enviar(reporte, imagen);
      localStorage.setItem('reporte-autor', reporte.autor);
      dlg.close();
      op.mensaje?.(`Reporte enviado (${id}). Gracias: Ernesto lo ve en Inicio → Reportes.`);
    } catch (e) {
      err.textContent = 'No se pudo enviar: ' + e.message; err.hidden = false; b.disabled = false; b.textContent = 'Enviar reporte';
    }
  };
  dlg.showModal();
  (autor ? f.elements.que : f.elements.autor).focus();
}

// ---- Bandeja de reportes (Inicio → Reportes) ----
// op = { leer() → [reportes], guardar(reporte), imagen(id) → URL o null, abrirDiseno(disenador, carpeta) }
let filtro = 'pendientes';
export async function pintarReportes(cuerpo, op) {
  cuerpo.innerHTML = '<p class="rep-cargando">Leyendo los reportes…</p>';
  let lista;
  try { lista = await op.leer(); } catch (e) { cuerpo.innerHTML = `<p class="rep-error">No se pudieron leer los reportes: ${esc(e.message)}</p>`; return; }
  lista.sort((a, b) => String(b.creado).localeCompare(String(a.creado)));
  const pend = lista.filter(r => r.estado !== 'resuelto');
  const ver = filtro === 'pendientes' ? pend : filtro === 'resueltos' ? lista.filter(r => r.estado === 'resuelto') : lista;
  const parrafo = t => t ? `<p class="rep-texto">${esc(t)}</p>` : '<p class="rep-texto vacio">(no lo escribió)</p>';
  cuerpo.innerHTML = `<div class="inicio-titulo"><h2>Reportes</h2>
      <div class="rep-filtros" role="group" aria-label="Qué reportes ver">
        <button data-filtro="pendientes" class="${filtro === 'pendientes' ? 'activo' : ''}">Pendientes (${pend.length})</button>
        <button data-filtro="resueltos" class="${filtro === 'resueltos' ? 'activo' : ''}">Resueltos (${lista.length - pend.length})</button>
        <button data-filtro="todos" class="${filtro === 'todos' ? 'activo' : ''}">Todos</button>
      </div></div>
    <p class="maq-intro">Los que se mandan con "⚑ Reportar problema" (arriba, en el diseño o aquí en Inicio). Se guardan en la carpeta compartida, en Reportes: los ven las tres PC.</p>
    <div class="rep-lista">${ver.map((r, i) => `<article class="rep-item grav-${esc(r.gravedad)} est-${esc(r.estado)}">
      <div class="rep-cab">
        <span class="rep-estado est-${esc(r.estado)}">${esc(ESTADOS[r.estado] ?? r.estado)}</span>
        <b class="rep-titulo">${esc(String(r.que ?? '').split('\n')[0].slice(0, 140))}</b>
        <span class="rep-meta">${esc(r.autor)} · ${fecha(r.creado)} · <span class="rep-grav">${esc(GRAVEDAD[r.gravedad] ?? r.gravedad)}</span></span>
      </div>
      <div class="rep-diseno">${r.diseno ? `Diseño: <b>${esc(r.diseno.paciente || r.diseno.carpeta.split('/')[0])}</b> · ${esc(r.diseno.disenador)}${r.modulo ? ` · estaba en ${esc(r.modulo)}` : ''}
        <button data-abrir="${i}" class="primario">Abrir el diseño</button>` : 'Sin diseño vinculado'}</div>
      <details${filtro !== 'resueltos' && i < 3 ? ' open' : ''}><summary>Detalle</summary>
        <h4>Qué pasó</h4>${parrafo(r.que)}
        <h4>Cómo llegó al error</h4>${parrafo(r.pasos)}
        <h4>Cómo debería solucionarse</h4>${parrafo(r.solucion)}
        ${r.imagen ? `<h4>Vista 3D al reportar</h4><img class="rep-img" data-img="${esc(r.id)}" alt="Vista 3D al reportar">` : ''}
        <details class="rep-auto"><summary>Lo que anotó el programa: ${r.errores?.length ?? 0} ${(r.errores?.length ?? 0) === 1 ? 'error' : 'errores'}, ${r.acciones?.length ?? 0} ${(r.acciones?.length ?? 0) === 1 ? 'acción' : 'acciones'}</summary>
          ${r.errores?.length ? `<ul>${r.errores.map(e => `<li><span>${hora(e.hora)}</span> <em>${esc(e.tipo)}</em> <pre>${esc(e.texto)}</pre></li>`).join('')}</ul>` : '<p>Sin errores anotados.</p>'}
          ${r.acciones?.length ? `<ol>${r.acciones.map(a => `<li><span>${hora(a.hora)}</span> ${esc(a.texto)}</li>`).join('')}</ol>` : ''}
          <p class="rep-tec">${esc(r.id)} · ${esc(r.pantalla ?? '')} · ${esc(r.navegador ?? '')}</p>
        </details>
        <div class="rep-respuesta">
          <label>Estado <select data-estado="${i}">${Object.entries(ESTADOS).map(([k, v]) => `<option value="${k}"${k === r.estado ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
          <label>Respuesta / qué se hizo<textarea data-respuesta="${i}" rows="2" maxlength="3000" placeholder="Ej.: corregido el 07/12, recargar con Ctrl+F5">${esc(r.respuesta ?? '')}</textarea></label>
          <button data-guardar="${i}">Guardar</button>
          ${r.respondido ? `<small>Actualizado ${fecha(r.respondido)}</small>` : ''}
        </div>
      </details>
    </article>`).join('') || `<p class="bib-vacio rep-vacio">${filtro === 'pendientes' ? 'No hay reportes pendientes.' : 'No hay reportes aquí.'}</p>`}</div>`;
  cuerpo.querySelectorAll('[data-filtro]').forEach(b => b.onclick = () => { filtro = b.dataset.filtro; pintarReportes(cuerpo, op); });
  cuerpo.querySelectorAll('[data-abrir]').forEach(b => b.onclick = async () => {
    const r = ver[+b.dataset.abrir]; b.disabled = true;
    try { await op.abrirDiseno(r.diseno.disenador, r.diseno.carpeta); } finally { b.disabled = false; }
  });
  cuerpo.querySelectorAll('[data-guardar]').forEach(b => b.onclick = async () => {
    const i = +b.dataset.guardar, r = ver[i];
    r.estado = cuerpo.querySelector(`[data-estado="${i}"]`).value;
    r.respuesta = cuerpo.querySelector(`[data-respuesta="${i}"]`).value.trim();
    r.respondido = new Date().toISOString();
    b.disabled = true;
    try { await op.guardar(r); pintarReportes(cuerpo, op); op.alCambiar?.(); }
    catch (e) { alert('No se pudo guardar el reporte: ' + e.message); b.disabled = false; }
  });
  // las imágenes se leen al abrir el detalle
  for (const img of cuerpo.querySelectorAll('[data-img]')) {
    const cargar = async () => { if (img.src) return; const u = await op.imagen(img.dataset.img).catch(() => null); if (u) img.src = u; else img.replaceWith(Object.assign(document.createElement('p'), { className: 'rep-texto vacio', textContent: '(no se encontró la imagen)' })); };
    const det = img.closest('details');
    if (det.open) cargar(); else det.addEventListener('toggle', cargar, { once: true });
  }
}
