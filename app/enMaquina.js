// La impresora de cinta (Layerloop) dentro del programa (Ernesto, 2026-12-15; maqueta en pruebas/maqueta_impresora.html).
// El servidor común (servidor/impresora.js) habla con Repetier-Server y manda cada cambio; aquí se muestra:
//   - un aviso en la barra de Inicio y del diseño,
//   - avisos (terminó, se canceló, pausa, sin conexión) con sonido y notificación de Windows, en cualquier pantalla,
//   - Impresión → "En la máquina", con las funciones de Repetier: Impresión (avance, pausa, stop, cola, autoinicio),
//     Control (temperaturas, ventilador, velocidad, flujo, mover, home, luz), Consola, Archivos (subir, a la cola,
//     imprimir, borrar), Grabaciones, Historial (el de Repetier + quién lo mandó desde el programa) y Mantenimiento (demo).
// Cada botón pide su permiso de Impresión (agregar, modificar, eliminar); el servidor lo vuelve a revisar y anota quién
// lo hizo. Lo que puede arruinar una impresión pide confirmación.
import { servidorUsuarios, tokenSesion, puede, cambiosDeSesion } from './sesion.js';
import { excel } from './excel.js';
// gramos por metro del hilo en el rollo: colorFabb varioShore TPU 1,75 mm, la etiqueta del rollo dice 700 g y 260 m
// (Ernesto 2026-12-16) → 2,69 g/m. (El 710 kg/m³ del perfil de ideaMaker es la densidad ya espumada: con ese salía
// 1,71 g/m y quedaba corto.)
const G_POR_M = 700 / 260;

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const n1 = v => v == null ? '–' : String(Math.round(v * 10) / 10).replace('.', ',');
export const dur = s => { if (s == null) return '–'; const m = Math.round(s / 60), h = Math.floor(m / 60); return h ? `${h} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`; };
export const hora = ms => { if (!ms) return '–'; const d = new Date(ms), hoy = new Date(); const hh = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
  return d.toDateString() === hoy.toDateString() ? `hoy ${hh}` : d.toDateString() === new Date(hoy.getTime() + 864e5).toDateString() ? `mañana ${hh}` : d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }) + ' ' + hh; };
export const fecha = ms => ms ? new Date(ms > 1e12 ? ms : ms * 1000).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : '–';
const mb = b => b == null ? '–' : `${n1(b / 1048576)} MB`;

let estado = null, conectando = null, cortar = null, reintento = null;
const oyentes = new Set();
const avisar = () => { revisarEventos(estado); oyentes.forEach(f => { try { f(estado); } catch (e) { console.error(e); } }); };

// ---- avisos: los eventos que manda el servidor; los que ya estaban al conectar no se repiten ----
const CLAVE_AVISOS = 'plantillas.avisosImpresora';
export const prefAvisos = () => { try { return { sonido: true, windows: false, ...JSON.parse(localStorage.getItem(CLAVE_AVISOS) || '{}') }; } catch { return { sonido: true, windows: false }; } };
export const guardarPrefAvisos = p => localStorage.setItem(CLAVE_AVISOS, JSON.stringify(p));
const TEXTO_EVENTO = {
  termino: ['bien', 'Terminó la impresión', true], cancelada: ['mal', 'Se canceló la impresión', true], pausa: ['ojo', 'La impresora está en pausa', true],
  sinConexion: ['mal', 'Se perdió la conexión con la impresora', true], conectada: ['bien', 'La impresora volvió a conectarse', false],
  empezo: ['info', 'Empezó a imprimir', false], apagada: ['bien', 'Al terminar se apagaron calentadores y motores', false], noApagada: ['ojo', 'No se apagó la impresora al terminar', true],
};
let vistoHasta = null;
function revisarEventos(e) {
  const ev = e?.eventos; if (!Array.isArray(ev)) return;
  const max = ev.reduce((m, x) => Math.max(m, x.id), 0);
  if (vistoHasta === null) { vistoHasta = max; return; }
  for (const x of ev) if (x.id > vistoHasta && TEXTO_EVENTO[x.tipo]) mostrarAviso(x);
  vistoHasta = Math.max(vistoHasta, max);
}
// también lo usa la Fuse (app/fuseAvisos.js), con sus propios textos
export function mostrarAviso(x, textos = TEXTO_EVENTO, marca = 'impresora') {
  const [tono, titulo, fuerte] = textos[x.tipo], pref = prefAvisos();
  const cuerpo = [x.trabajo, x.motivo].filter(Boolean).join(' · ');
  let caja = document.getElementById('maqAvisos');
  if (!caja) { caja = Object.assign(document.createElement('div'), { id: 'maqAvisos', role: 'status' }); caja.setAttribute('aria-live', 'polite'); document.body.append(caja); }
  const t = document.createElement('div'); t.className = 'maq-toast ' + tono;
  t.innerHTML = `<b>${esc(titulo)}</b>${cuerpo ? `<span>${esc(cuerpo)}</span>` : ''}<small>${new Date(x.hora).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })}</small><button type="button" aria-label="Cerrar aviso">×</button>`;
  t.querySelector('button').onclick = () => t.remove();
  caja.append(t); setTimeout(() => t.remove(), fuerte ? 60e3 : 12e3);
  if (fuerte && pref.sonido) sonar(tono === 'bien' ? [660, 880] : [520, 390]);
  if (pref.windows && 'Notification' in window && Notification.permission === 'granted') { try { new Notification(titulo, { body: cuerpo, tag: marca + '-' + x.id }); } catch { /* sin notificación */ } }
}
function sonar(notas) {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    notas.forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + i * 0.22;
      o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + 0.21); });
    setTimeout(() => ac.close(), 1500);
  } catch { /* sin sonido */ }
}

// las casillas de sonido y notificación (en la cinta y en la Fuse son las mismas, por PC)
export const HTML_PREF = `<div class="maq-pref" aria-label="Avisos en esta PC"><span>Avisos en esta PC:</span><label><input type="checkbox" id="avSonido"> sonido</label><label><input type="checkbox" id="avWindows"> notificación de Windows</label></div>`;
export function conectarPref(caja) {
  const pref = prefAvisos(), cs = caja.querySelector('#avSonido'), cw = caja.querySelector('#avWindows');
  cs.checked = pref.sonido; cw.checked = pref.windows && 'Notification' in window && Notification.permission === 'granted';
  cs.onchange = () => { guardarPrefAvisos({ ...prefAvisos(), sonido: cs.checked }); if (cs.checked) sonar([660, 880]); };
  cw.onchange = async () => {
    if (cw.checked && 'Notification' in window && Notification.permission !== 'granted') {
      const r = await Notification.requestPermission().catch(() => 'denied');
      if (r !== 'granted') { cw.checked = false; alert('Windows no dio permiso para las notificaciones. Se puede activar en el candado de la barra de direcciones de Chrome → Notificaciones.'); }
    }
    guardarPrefAvisos({ ...prefAvisos(), windows: cw.checked });
  };
}

async function conectar() {
  if (conectando || !tokenSesion() || !puede('impresion', 'ver')) return;
  clearTimeout(reintento);
  // conectando = el control de la conexión en curso. Auditoría 2026-12-21: al cambiar la sesión se corta una y se abre otra
  // enseguida; la vieja todavía figuraba como abierta y la nueva no arrancaba (el aviso quedaba sin datos).
  const ctl = new AbortController(); conectando = ctl; cortar = () => ctl.abort();
  try {
    const r = await fetch(servidorUsuarios() + '/api/impresora/vivo', { headers: { Authorization: 'Bearer ' + tokenSesion() }, signal: ctl.signal });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `el servidor respondió ${r.status}`);
    const lector = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '';
    for (;;) {
      const { value, done } = await lector.read(); if (done) break;
      buf += value; let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const bloque = buf.slice(0, i); buf = buf.slice(i + 2);
        const d = bloque.split('\n').filter(l => l.startsWith('data: ')).map(l => l.slice(6)).join('\n');
        if (d) { try { estado = JSON.parse(d); avisar(); } catch { /* bloque a medias */ } }
      }
    }
    throw new Error('se cortó la conexión con el servidor');
  } catch (e) {
    if (ctl.signal.aborted) return;
    estado = { conectado: false, motivo: e.message.startsWith('Failed') ? 'No se pudo conectar con el servidor del programa.' : e.message, sinServidor: true }; avisar();
    reintento = setTimeout(conectar, 5000);
  } finally { if (conectando === ctl) conectando = null; }
}
function desconectar() { cortar?.(); cortar = null; conectando = null; clearTimeout(reintento); estado = null; avisar(); }
cambiosDeSesion(s => { desconectar(); if (s && puede('impresion', 'ver')) conectar(); });

// una orden a la impresora (el servidor revisa permiso y valores, y la anota)
export async function ordenar(orden, datos = {}) {
  const r = await fetch(servidorUsuarios() + '/api/impresora/orden', { method: 'POST', headers: { Authorization: 'Bearer ' + tokenSesion(), 'Content-Type': 'application/json' }, body: JSON.stringify({ orden, datos }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `El servidor respondió ${r.status}.`);
  return d;
}
export async function pedirJson(ruta, cuerpo) {
  const r = await fetch(servidorUsuarios() + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + tokenSesion(), ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `El servidor respondió ${r.status}.`);
  return d;
}
// subir un G-code (texto o archivo) a Repetier: a Archivos, a la cola, o a imprimir ya. alAvanzar(0–100)
export function subirGcode(nombre, cuerpo, { aCola = false, iniciar = false, meta = null } = {}, alAvanzar = () => {}) {
  return new Promise((ok, mal) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${servidorUsuarios()}/api/impresora/subir?nombre=${encodeURIComponent(nombre)}${aCola ? '&cola=1' : ''}${iniciar ? '&iniciar=1' : ''}${meta ? '&meta=' + encodeURIComponent(JSON.stringify(meta)) : ''}`);
    x.setRequestHeader('Authorization', 'Bearer ' + tokenSesion()); x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = e => { if (e.lengthComputable) alAvanzar(Math.round(e.loaded / e.total * 100)); };
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* nada */ } x.status === 200 ? ok(d) : mal(new Error(d.error || `El servidor respondió ${x.status}.`)); };
    x.onerror = () => mal(new Error('No se pudo conectar con el servidor del programa.'));
    x.send(cuerpo instanceof Blob ? cuerpo : new Blob([cuerpo]));
  });
}
export const impresoraConectada = () => !!estado?.conectado;
export const estadoImpresora = () => estado;

// ---- aviso chico (barra de Inicio y cabecera del diseño): un clic lleva a "En la máquina" ----
export function montarAviso(lugar, abrir) {
  if (!lugar) return;
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'maq-aviso', hidden: true });
  b.onclick = abrir; lugar.append(b);
  const pintar = e => {
    b.hidden = !e || !puede('impresion', 'ver');
    if (b.hidden) return;
    const [cl, txt] = !e.conectado ? ['mal', 'Impresora sin conexión'] : e.pausa ? ['pausa', `En pausa · ${Math.floor(e.avance ?? 0)} %`]
      : e.imprimiendo ? ['si', `Imprimiendo · ${Math.floor(e.avance ?? 0)} % · termina ${hora(e.fin)}`] : ['libre', 'Impresora libre'];
    b.className = 'maq-aviso ' + cl; b.innerHTML = `<i></i>${esc(txt)}`; b.title = e.motivo || (e.trabajo ? `Imprimiendo: ${e.trabajo}` : 'Impresora de cinta');
  };
  oyentes.add(pintar); pintar(estado); conectar();
}

// ---- panel "En la máquina" ----
const PESTANAS = [['impresion', 'Impresión'], ['control', 'Control'], ['consola', 'Consola'], ['archivos', 'Archivos'], ['historial', 'Historial'], ['mantenimiento', 'Mantenimiento'], ['grabaciones', 'Grabaciones']];
let pestana = 'impresion', soltarPanel = null;
// el cuadro de Layerloop (mismas 10 columnas, en el mismo orden) y al final lo que solo sabe el programa. El tiempo real es el de Layerloop
export function cuadroHistorial(lista) {
  const col = [['Empezó (hora de Lima)', 20, 'fecha'], ['Impresora', 12], ['Archivo', 48], ['Usuario', 11], ['Tiempo real', 12, 'duracion'], ['Tiempo calculado', 16, 'duracion'], ['Estado', 12],
    ['Filamento (mm)', 15, 'numero'], ['Costo', 9, 'decimal'], ['Notas', 44], ['Plantillas', 11, 'numero'], ['Filamento (g)', 13, 'numero'], ['Mandado por', 16], ['Pacientes', 36]].map(([t, ancho, tipo]) => ({ t, ancho, tipo }));
  return excel('Historial', col, lista.map(h => [Math.floor(h.inicio / 1000) * 1000, h.impresora, h.archivo, h.usuarioRepetier, h.real ?? (h.fin ? Math.max(0, Math.floor((h.fin - h.inicio) / 1000)) : null), Math.floor(h.calculado ?? 0),
    h.estado === 'terminada' ? 'Terminada' : h.estado === 'cancelada' ? 'Cancelada' : 'Otra', h.filamento == null ? null : Math.floor(h.filamento), h.costo, h.notas, h.plantillas,
    h.filamento == null ? null : Math.round(h.filamento / 1000 * G_POR_M), h.envio?.usuario ?? 'Repetier', h.envio?.pacientes ?? '']));
}
function bajar(blob, nombre) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
export function soltarEnMaquina() { soltarPanel?.(); soltarPanel = null; }

export function pintarEnMaquina(caja) {
  soltarEnMaquina();
  const P = a => puede('impresion', a);
  caja.innerHTML = `<div class="maq-vivo">
      <div class="maq-arriba"><div class="maq-pest" role="tablist" aria-label="Impresora">${PESTANAS.map(([k, n]) => `<button role="tab" data-pest="${k}" aria-selected="${pestana === k}" class="${pestana === k ? 'si' : ''}">${n}</button>`).join('')}</div>
        ${HTML_PREF}</div>
      <div id="maqCuerpo"></div></div>`;
  const cuerpo = caja.querySelector('#maqCuerpo');
  let foto = null, tFoto = null, urlFoto = null, firmas = {};
  // Los clics de las listas van en un solo lugar: el de la pestaña a la vista. Auditoría 2026-12-21: cada vez que se volvía a
  // una pestaña (o volvía la conexión) se sumaba otro, y "Imprimir" o "A la cola" se mandaba dos o más veces.
  const alClic = f => { cuerpo.onclick = f; };
  const hacer = async (b, orden, datos, pregunta) => {
    if (pregunta && !confirm(pregunta)) return;
    if (b) b.disabled = true;
    try { await ordenar(orden, datos); return true; } catch (e) { alert(e.message); return false; } finally { if (b) b.disabled = false; }
  };
  // Control: flechas y pasos como en la página de Repetier (Ernesto 2026-12-19: "es más intuitivo")
  const PASO = { mover: 10, ext: 10 };
  const ICONO = Object.fromEntries([['arriba', 0], ['der', 90], ['abajo', 180], ['izq', 270]].map(([k, g]) =>
    [k, `<svg viewBox="0 0 24 24" aria-hidden="true"><path transform="rotate(${g} 12 12)" d="M12 20V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`]));
  const flecha = (eje, s, icono, txt, vel = '') => `<button class="maq-flecha f-${icono}" data-flecha="${eje}:${s}:${vel}" title="${txt}" aria-label="${txt}">${ICONO[icono]}</button>`;
  const pasos = (k, l, txt) => `<p class="nota maq-pasotxt">${txt}</p><div class="maq-pasos" role="group" aria-label="${txt}">${l.map(mm =>
    `<button data-paso="${k}:${mm}" class="${PASO[k] === mm ? 'si' : ''}" aria-pressed="${PASO[k] === mm}">${String(mm).replace('.', ',')}</button>`).join('')}</div>`;
  // cada pestaña: arma(e) una vez (botones y casillas) y vivo(e) cada segundo (solo números y listas que cambiaron)
  const PANEL = {
    impresion: {
      arma: () => `
        <div class="maq-tarjeta maq-principal"><div id="mvCab" class="maq-cab"></div><div id="mvNum"></div>
          <div class="maq-acciones">${P('modificar') ? `
            <button class="pil gris mini" id="mvPausa">Pausa</button><button class="pil gris mini" id="mvSeguir">Continuar</button>
            <button class="pil gris mini peligro" id="mvStop">Detener</button>
            <label class="maq-int"><input type="checkbox" id="mvAuto"> Autoinicio del siguiente trabajo</label>
            <label class="maq-int" title="Cuando termine esta impresión, el programa pone boquilla y cama en 0 °C, apaga el ventilador y suelta los motores. No corta la luz: la Layerloop no tiene relé."><input type="checkbox" id="mvApagar"> Al terminar, apagar calentadores y motores</label>
            <button class="pil mini maq-emergencia" id="mvEmergencia" title="Corta todo al instante (motores y calentadores). La impresión se pierde.">Parada de emergencia</button>` : '<p class="nota">Su rol solo puede mirar la impresora.</p>'}</div></div>
        <div class="maq-fila"><div class="maq-tarjeta"><h3>Temperatura <span class="nota">últimos 5 minutos</span></h3><div id="mvTemp"></div></div>
          <div class="maq-tarjeta maq-cam" id="mvCamCaja" hidden><h3>Cámara</h3><img id="maqFoto" alt="Vista de la cámara de la impresora"></div></div>
        <div class="maq-tarjeta"><h3>Cola de impresión <span class="nota">ninguno arranca solo si el autoinicio está apagado</span></h3><div id="mvCola"></div></div>`,
      conecta: () => {
        const $ = id => cuerpo.querySelector('#' + id);
        $('mvPausa')?.addEventListener('click', e => hacer(e.target, 'pausar', {}, '¿Pausar la impresión?'));
        $('mvSeguir')?.addEventListener('click', e => hacer(e.target, 'continuar', {}));
        $('mvStop')?.addEventListener('click', e => hacer(e.target, 'detener', {}, `¿DETENER la impresión "${estado?.trabajo ?? ''}"? No se puede retomar.`));
        $('mvEmergencia')?.addEventListener('click', e => hacer(e.target, 'emergencia', {}, 'PARADA DE EMERGENCIA: corta motores y calentadores al instante y la impresión se pierde. Después hay que volver a conectar la impresora en Repetier. ¿Seguir?'));
        $('mvApagar')?.addEventListener('change', e => hacer(null, 'alTerminar', { si: e.target.checked }).then(bien => { if (!bien) e.target.checked = !e.target.checked; }));
        $('mvAuto')?.addEventListener('change', e => { const v = e.target.checked; if (v && !confirm('Con el autoinicio, el siguiente trabajo de la cola arranca solo al terminar éste. ¿La cinta va a estar despejada?')) { e.target.checked = false; return; } hacer(null, 'autoinicio', { si: v }); });
        alClic(ev => {
          const b = ev.target.closest('[data-cola]'); if (!b) return;
          const [acc, id] = b.dataset.cola.split(':'), j = estado?.cola?.find(x => x.id === +id);
          if (acc === 'iniciar') hacer(b, 'iniciarCola', { id }, `¿Imprimir ahora "${j?.nombre ?? id}"? Revise que la cinta esté despejada.`);
          if (acc === 'quitar') hacer(b, 'quitarCola', { id }, `¿Quitar "${j?.nombre ?? id}" de la cola? (el archivo sigue en Archivos)`);
          if (acc === 'mas' || acc === 'menos') hacer(b, 'repetir', { id, veces: Math.max(1, (j?.copias ?? 1) + (acc === 'mas' ? 1 : -1)) });
        });
      },
      vivo: e => {
        const $ = id => cuerpo.querySelector('#' + id), pct = e.avance ?? 0;
        $('mvCab').innerHTML = `<span class="maq-estado ${e.pausa ? 'pausa' : e.imprimiendo ? 'si' : 'libre'}"><i></i>${e.pausa ? 'En pausa' : e.imprimiendo ? 'Imprimiendo' : 'Libre'}</span>
          <b class="maq-trabajo">${esc(e.trabajo ?? 'Sin trabajo en curso')}</b><span class="nota">${esc(e.nombre ?? '')} · en vivo</span>`;
        $('mvNum').innerHTML = e.imprimiendo ? `<div class="maq-numeros">
            <div><strong>${n1(pct)} %</strong><span>avance</span></div><div><strong>${hora(e.fin)}</strong><span>termina</span></div>
            <div><strong>${dur(e.restante)}</strong><span>faltan</span></div><div><strong>${e.capa ?? '–'}${e.capas ? ` / ${e.capas}` : ''}</strong><span>capa</span></div>
            <div><strong>${n1(e.z)} mm</strong><span>Z (cinta)</span></div></div>
          <div class="maq-barra" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.min(100, pct)}%"></i></div>
          <p class="nota">Lleva ${dur(e.transcurrido)} imprimiendo.</p>`
          : '<p class="nota">La impresora no está imprimiendo. Inicie un trabajo de la cola o mande uno desde Archivos.</p>';
        if ($('mvPausa')) { $('mvPausa').hidden = !e.imprimiendo || e.pausa; $('mvSeguir').hidden = !e.pausa; $('mvStop').hidden = !e.imprimiendo; }
        if ($('mvAuto') && e.autoinicio != null && document.activeElement !== $('mvAuto')) $('mvAuto').checked = !!e.autoinicio;
        if ($('mvAuto')) $('mvAuto').closest('label').hidden = e.autoinicio == null;
        if ($('mvApagar')) { $('mvApagar').closest('label').hidden = !e.imprimiendo; if (document.activeElement !== $('mvApagar')) $('mvApagar').checked = !!e.alTerminar; }
        $('mvTemp').innerHTML = temp('Boquilla', e.boquilla, e.historia, 1) + temp('Cama', e.cama, e.historia, 2);
        $('mvCamCaja').hidden = !e.camara; foto = $('maqFoto'); if (foto && urlFoto && foto.src !== urlFoto) foto.src = urlFoto;
        cambio('cola', [e.cola, e.imprimiendo], () => { $('mvCola').innerHTML = tabla(e.cola, 'No hay trabajos esperando.', j => P('modificar') || P('eliminar') ? `
            ${P('modificar') ? `<span class="maq-copias"><button class="pil gris mini" data-cola="menos:${j.id}" aria-label="Una copia menos">−</button><b>${j.copias ?? 1}</b><button class="pil gris mini" data-cola="mas:${j.id}" aria-label="Una copia más">+</button></span>
            <button class="pil negra mini" data-cola="iniciar:${j.id}" ${e.imprimiendo ? 'disabled title="Ya está imprimiendo"' : ''}>Imprimir</button>` : ''}
            ${P('eliminar') ? `<button class="pil gris mini peligro" data-cola="quitar:${j.id}">Quitar</button>` : ''}` : ''); });
      },
    },
    control: {
      arma: () => !P('modificar') ? '<div class="maq-tarjeta"><p class="nota">Su rol no puede controlar la impresora.</p></div>' : `
        <div class="maq-fila">
          <div class="maq-tarjeta"><h3>Temperaturas</h3>
            ${['boquilla', 'cama'].map(k => `<div class="maq-ctrl"><span>${k === 'boquilla' ? 'Boquilla' : 'Cama'}</span><b id="ct_${k}">–</b>
              <input type="number" id="ci_${k}" min="0" max="${k === 'boquilla' ? 290 : 110}" step="1" aria-label="Grados de ${k}"> °C
              <button class="pil negra mini" data-temp="${k}">Poner</button><button class="pil gris mini" data-apagar="${k}">Apagar</button></div>`).join('')}
            <p class="nota">Boquilla hasta 290 °C, cama hasta 110 °C.</p></div>
          <div class="maq-tarjeta"><h3>Durante la impresión</h3>
            ${[['ventilador', 'Ventilador', 0, 100], ['velocidad', 'Velocidad', 10, 300], ['flujo', 'Flujo', 50, 150]].map(([k, n, a, b]) => `<div class="maq-ctrl"><span>${n}</span><b id="ct_${k}">–</b>
              <input type="number" id="ci_${k}" min="${a}" max="${b}" step="1" aria-label="${n} en %"> %<button class="pil negra mini" data-pct="${k}">Poner</button></div>`).join('')}
            <div class="maq-ctrl solo"><span>Apagar</span><button class="pil gris mini" id="ctEnfriar" title="Boquilla y cama a 0 °C, ventilador apagado y motores sueltos (M104 S0, M140 S0, M107, M84). Solo sin imprimir.">Enfriar y soltar motores</button></div></div>
        </div>
        <div class="maq-fila">
          <div class="maq-tarjeta"><h3>Mover <span class="nota" data-quieta></span></h3>
            <div class="maq-pos"><span>X <b id="ctX">–</b></span><span>Y <b id="ctY">–</b></span><span>Z <b id="ctZ">–</b></span></div>
            <div class="maq-flechas">
              <div class="maq-cruz">${flecha('y', 1, 'arriba', 'Y +')}${flecha('x', -1, 'izq', 'X −')}<span>X/Y</span>${flecha('x', 1, 'der', 'X +')}${flecha('y', -1, 'abajo', 'Y −')}</div>
              <div class="maq-ejez">${flecha('z', 1, 'arriba', 'Z (cinta) +')}<span>Z (cinta)</span>${flecha('z', -1, 'abajo', 'Z (cinta) −')}</div>
            </div>
            ${pasos('mover', [0.01, 0.1, 1, 10, 50, 100], 'Milímetros por cada clic')}
            <div class="fila-b" style="justify-content:flex-start;margin-top:14px"><button class="pil negra mini" id="ctHome">Home (ir al origen)</button></div></div>
          <div class="maq-tarjeta"><h3>Extrusor <span class="nota" data-quieta></span></h3>
            ${[['1', 30, 0.1], ['2', 2, 1]].map(([k, v, min]) => `<div class="maq-ext">${flecha('e', 1, 'abajo', 'Sacar filamento', k)}
              <label><input type="number" id="ctVel${k}" value="${PASO['vel' + k] ?? v}" min="${min}" max="200" step="any" aria-label="Velocidad ${k} del extrusor en mm/s"> mm/s</label>${flecha('e', -1, 'arriba', 'Retraer filamento', k)}</div>`).join('')}
            <p class="nota maq-leyenda">${ICONO.abajo} saca filamento · ${ICONO.arriba} lo retrae</p>
            ${pasos('ext', [0.1, 1, 10, 50, 100], 'Milímetros de filamento por cada clic')}
            <p class="nota" id="ctFria" hidden>La boquilla está fría: caliéntela antes de sacar filamento.</p></div>
        </div>`,
      conecta: () => {
        const $ = id => cuerpo.querySelector('#' + id);
        cuerpo.querySelectorAll('[data-temp]').forEach(b => b.onclick = () => { const k = b.dataset.temp, v = $('ci_' + k).value; if (v === '') return $('ci_' + k).focus(); hacer(b, k, { grados: +v }); });
        cuerpo.querySelectorAll('[data-apagar]').forEach(b => b.onclick = () => hacer(b, b.dataset.apagar, { grados: 0 }, estado?.imprimiendo ? `Está imprimiendo: apagar la ${b.dataset.apagar} arruina la plantilla. ¿Apagarla igual?` : null));
        cuerpo.querySelectorAll('[data-pct]').forEach(b => b.onclick = () => { const k = b.dataset.pct, v = $('ci_' + k).value; if (v === '') return $('ci_' + k).focus(); hacer(b, k, { pct: +v }); });
        $('ctEnfriar')?.addEventListener('click', e => hacer(e.target, 'enfriar', {}, '¿Poner boquilla y cama a 0 °C y soltar los motores?'));
        cuerpo.querySelectorAll('[data-flecha]').forEach(b => b.onclick = () => {
          const [eje, s, vel] = b.dataset.flecha.split(':');
          if (eje !== 'e') return hacer(b, 'flecha', { eje, mm: s * PASO.mover });
          const v = $('ctVel' + vel); if (v.value === '' || !v.checkValidity()) return v.reportValidity();
          hacer(b, 'mover', { eje, mm: s * PASO.ext, vel: +v.value });
        });
        cuerpo.querySelectorAll('[data-paso]').forEach(b => b.onclick = () => {
          const [k, mm] = b.dataset.paso.split(':'); PASO[k] = +mm;
          b.parentElement.querySelectorAll('button').forEach(x => { x.classList.toggle('si', x === b); x.setAttribute('aria-pressed', x === b); });
        });
        for (const k of ['1', '2']) $('ctVel' + k)?.addEventListener('input', e => { PASO['vel' + k] = e.target.value; });
        $('ctHome')?.addEventListener('click', e => hacer(e.target, 'home', {}, 'Home (G28): la máquina va a moverse al origen en todos los ejes. Revise que no haya nada en el camino. ¿Seguir?'));
      },
      vivo: e => {
        const $ = id => cuerpo.querySelector('#' + id); if (!$('ct_boquilla')) return;
        $('ct_boquilla').textContent = `${n1(e.boquilla?.actual)} → ${n1(e.boquilla?.objetivo)} °C`; $('ct_cama').textContent = `${n1(e.cama?.actual)} → ${n1(e.cama?.objetivo)} °C`;
        $('ct_ventilador').textContent = e.ventilador == null ? '–' : `${e.ventilador} %`; $('ct_velocidad').textContent = e.velocidad == null ? '–' : `${e.velocidad} %`; $('ct_flujo').textContent = e.flujo == null ? '–' : `${e.flujo} %`;
        $('ctX').textContent = n1(e.x); $('ctY').textContent = n1(e.y); $('ctZ').textContent = n1(e.z);
        const quieta = !!e.imprimiendo;
        cuerpo.querySelectorAll('[data-flecha], #ctHome, #ctEnfriar').forEach(b => { b.disabled = quieta; });
        cuerpo.querySelectorAll('[data-quieta]').forEach(q => { q.textContent = quieta ? 'bloqueado mientras imprime' : ''; });
        $('ctFria').hidden = !(e.boquilla?.actual < 170);
      },
    },
    consola: {
      arma: () => `<div class="maq-tarjeta"><h3>Consola <span class="nota">lo que se manda y lo que contesta la máquina</span></h3>
        <div class="maq-consola" id="csLog" aria-live="polite"></div>
        ${P('modificar') ? `<form class="maq-mandar" id="csForm"><input id="csCmd" maxlength="200" placeholder="Comando G-code, por ejemplo M105" aria-label="Comando G-code" autocomplete="off"><button class="pil negra mini">Mandar</button></form>
          <p class="nota">Un comando por vez. Mientras imprime no se aceptan movimientos ni G28/G92/M84.</p>` : '<p class="nota">Su rol solo puede leer la consola.</p>'}</div>`,
      conecta: () => {
        const f = cuerpo.querySelector('#csForm'); if (!f) return;
        f.onsubmit = async ev => { ev.preventDefault(); const i = cuerpo.querySelector('#csCmd'), c = i.value.trim(); if (!c) return; i.value = ''; const bien = await hacer(f.querySelector('button'), 'gcode', { cmd: c }); if (!bien && !i.value) i.value = c; i.focus(); };
      },
      vivo: e => cambio('consola', e.consola, () => {
        const l = cuerpo.querySelector('#csLog'), abajo = l.scrollTop + l.clientHeight >= l.scrollHeight - 20;
        l.innerHTML = (e.consola ?? []).map(x => `<div class="cs-${x.tipo}"><span>${new Date(x.h).toLocaleTimeString('es-PE', { hour12: false })}</span>${x.tipo === 'enviado' ? '› ' : ''}${esc(x.t)}</div>`).join('') || '<p class="nota">Sin mensajes todavía.</p>';
        if (abajo) l.scrollTop = l.scrollHeight;
      }),
    },
    archivos: {
      arma: () => `<div class="maq-tarjeta">${P('agregar') ? `<h3>Subir G-code</h3>
          <div class="maq-subir"><input type="file" id="arArchivo" accept=".gcode,.gco,.g" aria-label="Archivo G-code">
            <select id="arDonde" aria-label="Qué hacer con el archivo"><option value="archivos">Guardar en Archivos</option><option value="cola">Guardar y poner en la cola</option>${P('modificar') ? '<option value="imprimir">Guardar e imprimir ya</option>' : ''}</select>
            <button class="pil negra mini" id="arSubir">Subir</button><span class="nota" id="arAvance"></span></div>` : ''}
        <h3 style="margin-top:18px">Archivos en la impresora <span class="nota">más nuevos primero</span></h3><div id="arLista"></div></div>`,
      conecta: () => {
        const $ = id => cuerpo.querySelector('#' + id);
        $('arSubir')?.addEventListener('click', async ev => {
          const f = $('arArchivo').files[0]; if (!f) return $('arArchivo').click();
          const d = $('arDonde').value;
          if (d === 'imprimir' && !confirm(`¿Imprimir "${f.name}" apenas se suba? Revise que la cinta esté despejada.`)) return;
          ev.target.disabled = true;
          try { await subirGcode(f.name, f, { aCola: d !== 'archivos', iniciar: d === 'imprimir' }, p => { $('arAvance').textContent = `Subiendo ${p} %…`; }); $('arAvance').textContent = `Listo: ${f.name}`; $('arArchivo').value = ''; }
          catch (e) { $('arAvance').textContent = ''; alert('No se pudo subir: ' + e.message); }
          finally { ev.target.disabled = false; }
        });
        alClic(ev => {
          const b = ev.target.closest('[data-ar]'); if (!b) return;
          const [acc, id] = b.dataset.ar.split(':'), a = estado?.archivos?.find(x => x.id === +id);
          if (acc === 'cola') hacer(b, 'aCola', { id }, null);
          if (acc === 'imprimir') hacer(b, 'aCola', { id, iniciar: true }, `¿Imprimir ahora "${a?.nombre ?? id}"? Revise que la cinta esté despejada.${a && !a.cabe ? '\n\nOJO: Repetier dice que no entra en la impresora.' : ''}`);
          if (acc === 'borrar') hacer(b, 'borrarArchivo', { id }, `¿Borrar "${a?.nombre ?? id}" de la impresora? No se puede deshacer.`);
        });
      },
      vivo: e => cambio('archivos', [e.archivos, e.imprimiendo], () => {
        cuerpo.querySelector('#arLista').innerHTML = tabla(e.archivos, 'No hay archivos.', a => `
          ${P('agregar') ? `<button class="pil gris mini" data-ar="cola:${a.id}">A la cola</button>` : ''}
          ${P('modificar') && P('agregar') ? `<button class="pil negra mini" data-ar="imprimir:${a.id}" ${e.imprimiendo ? 'disabled title="Ya está imprimiendo: use A la cola"' : ''}>Imprimir</button>` : ''}
          ${P('eliminar') ? `<button class="pil gris mini peligro" data-ar="borrar:${a.id}">Borrar</button>` : ''}`, true);
      }),
    },
    historial: {
      arma: () => `<div class="maq-tarjeta"><h3>Este año <span class="nota" id="hiAnio"></span></h3><div id="hiResumen"><p class="nota">Leyendo el historial de Repetier…</p></div></div>
        <div class="maq-tarjeta"><div class="hi-cab"><h3>Impresiones <span class="nota">las más nuevas primero · "Mandado por" sale cuando se mandó desde el programa</span></h3>
          <div class="hi-exportar"><select id="hiRango" aria-label="Qué exportar"><option value="mes">Este mes</option><option value="anio" selected>Este año</option><option value="todo">Todo</option></select><button class="pil negra mini" id="hiExcel" title="El mismo cuadro que exporta Layerloop, en Excel, más plantillas, gramos y quién lo mandó">Exportar a Excel</button></div></div><div id="hiLista"></div>
          <div class="fila-b" style="justify-content:flex-start;margin-top:12px"><button class="pil gris mini" id="hiMas" hidden>Ver 50 más</button></div></div>`,
      conecta: () => {
        let desde = 0, todas = [];
        const traer = async () => {
          const b = cuerpo.querySelector('#hiMas'); if (b) b.disabled = true;
          try {
            const d = await pedirJson(`/api/impresora/historial?desde=${desde}`);
            todas = todas.concat(d.lista); desde += d.lista.length;
            if (d.resumen) pintarResumen(d.resumen, d.anio, d.plantillasAnio);
            const l = cuerpo.querySelector('#hiLista'); if (!l) return;
            l.innerHTML = todas.length ? `<div class="tabla-ancha"><table class="maq-tabla"><thead><tr><th>Empezó</th><th>Archivo</th><th>Duró</th><th>Estado</th><th>Plantillas</th><th>Filamento</th><th>Mandado por</th></tr></thead><tbody>${todas.map(h =>
              `<tr><td>${fecha(h.inicio)}</td><td>${esc(h.archivo)}${h.envio?.pacientes ? `<div class="nota">${esc(h.envio.pacientes)}</div>` : ''}</td><td>${dur((h.fin - h.inicio) / 1000)}</td>
               <td><span class="maq-etq ${h.estado}">${h.estado === 'terminada' ? 'Terminada' : h.estado === 'cancelada' ? 'Cancelada' : '–'}</span></td><td>${h.plantillas ? h.plantillas + (h.plantillas % 2 === 0 ? ` <span class="nota">(${h.plantillas / 2} ${h.plantillas === 2 ? 'par' : 'pares'})</span>` : '') : '<span class="nota">–</span>'}</td><td>${h.filamento != null ? n1(h.filamento / 1000) + ' m · ' + Math.round(h.filamento / 1000 * G_POR_M) + ' g' : '–'}</td>
               <td>${h.envio ? esc(h.envio.usuario) + ' <span class="nota">desde el programa</span>' : '<span class="nota">Repetier</span>'}</td></tr>`).join('')}</tbody></table></div><p class="nota">Plantillas: las que dijo el programa al mandarlo, o contadas en el G-code mientras Repetier lo tenga guardado (un modelo de ideaMaker = una plantilla). "–" = no se pudo contar.</p>` : '<p class="nota">Repetier no tiene impresiones guardadas.</p>';
            if (b) { b.hidden = d.lista.length < 50; b.disabled = false; }
          } catch (e) {
            const l = cuerpo.querySelector('#hiLista'); if (b) b.disabled = false;
            if (todas.length) alert('No se pudo leer más del historial: ' + e.message);   // lo que ya se leyó queda a la vista
            else if (l) l.innerHTML = `<p class="nota">No se pudo leer el historial: ${esc(e.message)}</p>`;
          }
        };
        const pintarResumen = (meses, anio, pl) => {
          const r = cuerpo.querySelector('#hiResumen'); if (!r) return;
          cuerpo.querySelector('#hiAnio').textContent = anio;
          const suma = k => meses.reduce((t, m) => t + (m[k] ?? 0), 0), mesHoy = new Date().getMonth() + 1, este = meses.find(m => m.mes === mesHoy) ?? {};
          const tasa = suma('impresiones') ? Math.round(suma('terminadas') / suma('impresiones') * 100) : null;
          const nombres = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'], tope = Math.max(1, ...meses.map(m => m.segundos ?? 0));
          r.innerHTML = `<div class="maq-numeros seis">
              <div><strong>${suma('impresiones')}</strong><span>impresiones (${este.impresiones ?? 0} este mes)</span></div>
              <div><strong>${suma('terminadas')}</strong><span>terminadas</span></div><div><strong>${suma('canceladas')}</strong><span>canceladas</span></div>${pl ? `<div><strong>${pl.n}</strong><span>plantillas (contadas en ${pl.c} de ${suma('terminadas')} terminadas)</span></div>` : ''}
              <div><strong>${Math.round(suma('segundos') / 3600)} h</strong><span>imprimiendo</span></div><div><strong>${n1(suma('filamento') / 1e6)} km</strong><span>filamento (≈ ${n1(suma('filamento') / 1000 * G_POR_M / 1000)} kg)</span></div></div>
            ${tasa != null ? `<p class="nota">${tasa} % de las impresiones de este año terminaron; el resto se canceló (pruebas, ajustes o fallas).</p>` : ''}
            <div class="maq-meses" aria-label="Horas de impresión por mes">${nombres.map((n, i) => { const m = meses.find(x => x.mes === i + 1); const h = (m?.segundos ?? 0) / 3600;
              return `<div title="${n}: ${Math.round(h)} h, ${m?.impresiones ?? 0} impresiones"><i style="height:${Math.round((m?.segundos ?? 0) / tope * 100)}%"></i><span>${n}</span></div>`; }).join('')}</div>`;
        };
        cuerpo.querySelector('#hiMas').onclick = traer; traer();
        const be = cuerpo.querySelector('#hiExcel'), hoy = new Date();
        be.onclick = async () => {
          const rango = cuerpo.querySelector('#hiRango').value, mes = String(hoy.getMonth() + 1).padStart(2, '0');
          const desdeMs = rango === 'todo' ? 0 : +new Date(hoy.getFullYear(), rango === 'mes' ? hoy.getMonth() : 0, 1);
          be.disabled = true; be.textContent = 'Armando…';
          try {
            const { lista } = await pedirJson(`/api/impresora/historial-exportar?desdeMs=${desdeMs}`);
            if (!lista.length) { alert('No hay impresiones en ese período.'); return; }
            bajar(cuadroHistorial(lista), `Historial impresora de cinta ${rango === 'todo' ? 'completo' : rango === 'mes' ? `${hoy.getFullYear()}-${mes}` : hoy.getFullYear()}.xlsx`);
          } catch (e) { alert('No se pudo exportar: ' + e.message + '. Si recién se actualizó el programa, cierre y vuelva a abrir "Iniciar servidor".'); }
          finally { be.disabled = false; be.textContent = 'Exportar a Excel'; }
        };
      },
      vivo: () => {},
    },
    mantenimiento: {
      arma: () => `<div class="maq-tarjeta"><h3>Mantenimiento <span class="nota">cuenta las horas de impresión que guarda Repetier</span></h3>
        <div id="mtCuerpo"><p class="nota">Leyendo…</p></div></div>`,
      conecta: () => {
        const leer = async () => {
          const c = cuerpo.querySelector('#mtCuerpo'); if (!c) return;
          try {
            const d = await pedirJson('/api/impresora/mantenimiento');
            c.innerHTML = `<p>La impresora lleva <b>${d.horas != null ? Math.round(d.horas).toLocaleString('es-PE') : '–'} horas</b> imprimiendo (según Repetier).</p>
              <div class="tabla-ancha"><table class="maq-tabla"><thead><tr><th>Tarea</th><th>Cada</th><th>Desde la última vez</th><th>Última vez</th><th></th></tr></thead><tbody>${d.tareas.map(t => {
                const pasadas = d.horas != null && t.ultima_horas != null ? Math.max(0, d.horas - t.ultima_horas) : 0, pct = Math.min(100, pasadas / t.cada_horas * 100);
                const cl = pct >= 100 ? 'mal' : pct >= 80 ? 'ojo' : 'bien';
                return `<tr><td><b>${esc(t.tarea)}</b><div class="nota">${esc(t.detalle)}</div></td><td>${t.cada_horas} h</td>
                  <td><div class="maq-mt"><div class="maq-barra chica ${cl}"><i style="width:${pct}%"></i></div><span>${Math.round(pasadas)} h · <b class="maq-etq ${cl}">${pct >= 100 ? 'Toca ya' : pct >= 80 ? 'Pronto' : 'Al día'}</b></span></div></td>
                  <td>${t.ultima_fecha ? fecha(+new Date(t.ultima_fecha)) + (t.usuario ? ` · ${esc(t.usuario)}` : '') : '<span class="nota">se empezó a contar al abrir esta pestaña</span>'}</td>
                  <td>${P('modificar') ? `<button class="pil negra mini" data-mt="${t.id}">Hecho</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>
              <p class="nota">Cuenta las impresiones que ya terminaron (o se cancelaron); la que está en curso se suma al acabar. Las tareas y cada cuántas horas se pueden ajustar a lo que pida el fabricante de la Layerloop.</p>`;
          } catch (e) { c.innerHTML = `<p class="nota">No se pudo leer: ${esc(e.message)}</p>`; }
        };
        alClic(async ev => {
          const b = ev.target.closest('[data-mt]'); if (!b) return;
          if (!confirm(`¿Marcar "${b.closest('tr').querySelector('b').textContent}" como hecho ahora?`)) return;
          b.disabled = true;
          try { await pedirJson('/api/impresora/mantenimiento', { id: +b.dataset.mt }); await leer(); } catch (e) { alert(e.message); b.disabled = false; }
        });
        leer();
      },
      vivo: () => {},
    },
    grabaciones: {
      arma: () => `<div class="maq-tarjeta"><h3>Grabaciones <span class="nota">videos de las impresiones (timelapse)</span></h3><div id="grLista"></div><video id="grVideo" controls hidden></video></div>`,
      conecta: () => alClic(ev => {
        const b = ev.target.closest('[data-video]'); if (!b) return;
        const v = cuerpo.querySelector('#grVideo'); v.hidden = false;
        v.src = `${servidorUsuarios()}/api/impresora/video?e=${encodeURIComponent(b.dataset.video)}&t=${encodeURIComponent(tokenSesion())}`; v.play().catch(() => {});
      }),
      vivo: e => cambio('videos', e.videos, () => {
        cuerpo.querySelector('#grLista').innerHTML = e.videos?.length ? `<table class="maq-tabla"><thead><tr><th>Impresión</th><th>Fecha</th><th>Tamaño</th><th></th></tr></thead><tbody>${e.videos.map(v =>
          `<tr><td>${esc(v.nombre)}</td><td>${fecha(v.fecha)}</td><td>${mb(v.tam)}</td><td><button class="pil gris mini" data-video="${esc(v.entrada)}">Ver</button></td></tr>`).join('')}</tbody></table>` : '<p class="nota">No hay grabaciones (o la impresora no tiene cámara).</p>';
      }),
    },
  };
  // vuelve a pintar una lista solo si cambió (así los botones no se rehacen cada segundo)
  const cambio = (k, v, f) => { const t = JSON.stringify(v ?? null); if (firmas[k] === t) return; firmas[k] = t; f(); };
  const armar = () => {
    firmas = {};
    caja.querySelectorAll('[data-pest]').forEach(b => { const si = b.dataset.pest === pestana; b.classList.toggle('si', si); b.setAttribute('aria-selected', si); });
    cuerpo.innerHTML = '<p class="nota">Conectando con la impresora…</p>'; armado = false; pintar(estado);
  };
  let armado = false;
  const pintar = e => {
    if (!cuerpo.isConnected) return;
    if (!e) return;
    if (!e.conectado && !['historial', 'mantenimiento'].includes(pestana)) { armado = false; firmas = {}; cuerpo.innerHTML = `<div class="maq-sin"><b>Impresora sin conexión</b><p>${esc(e.motivo || 'No responde.')}</p></div>`; return; }
    const p = PANEL[pestana];
    if (!armado) { cuerpo.onclick = null; cuerpo.innerHTML = p.arma(e); p.conecta(); armado = true; }
    p.vivo(e);
  };
  caja.querySelectorAll('[data-pest]').forEach(b => b.onclick = () => { pestana = b.dataset.pest; armar(); });
  conectarPref(caja);
  async function pedirFoto() {
    if (!cuerpo.isConnected) return;
    if (estado?.camara && pestana === 'impresion' && document.visibilityState === 'visible') {
      try {
        const r = await fetch(servidorUsuarios() + '/api/impresora/foto', { headers: { Authorization: 'Bearer ' + tokenSesion() } });
        if (r.ok) { const u = URL.createObjectURL(await r.blob()); if (urlFoto) URL.revokeObjectURL(urlFoto); urlFoto = u; if (foto?.isConnected) foto.src = u; }
      } catch { /* sin foto esta vez */ }
    }
    tFoto = setTimeout(pedirFoto, 2000);
  }
  oyentes.add(pintar); armar(); conectar(); pedirFoto();
  soltarPanel = () => { oyentes.delete(pintar); clearTimeout(tFoto); if (urlFoto) URL.revokeObjectURL(urlFoto); };
}
function temp(nombre, t, historia, col) {
  const pts = (historia ?? []).filter(h => h[col] != null);
  let linea = '';
  if (pts.length > 1) {
    const t0 = pts[0][0], t1 = pts.at(-1)[0] || t0 + 1, vs = pts.map(h => h[col]), lo = Math.min(...vs) - 1, hi = Math.max(...vs) + 1;
    linea = `<svg viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.map(h => `${((h[0] - t0) / Math.max(1, t1 - t0) * 200).toFixed(1)},${(38 - (h[col] - lo) / (hi - lo) * 36).toFixed(1)}`).join(' ')}"/></svg>`;
  }
  return `<div class="maq-temp"><span>${nombre}</span><strong>${n1(t?.actual)} °C</strong><span class="nota">${t?.objetivo ? `objetivo ${n1(t.objetivo)} °C` : 'apagada'}</span>${linea}</div>`;
}
function tabla(items, vacio, acciones = () => '', conFecha = false) {
  if (!items?.length) return `<p class="nota">${vacio}</p>`;
  return `<div class="tabla-ancha"><table class="maq-tabla"><thead><tr><th>Archivo</th>${conFecha ? '<th>Subido</th>' : ''}<th>Tiempo</th><th>Capas</th><th>Filamento</th><th></th></tr></thead><tbody>${items.map(j =>
    `<tr><td>${esc(j.nombre)}</td>${conFecha ? `<td>${fecha(j.creado)}</td>` : ''}<td>${dur(j.tiempo)}</td><td>${j.capas ?? '–'}</td><td>${j.filamento != null ? n1(j.filamento / 1000) + ' m' : '–'}</td><td class="maq-acc">${acciones(j)}</td></tr>`).join('')}</tbody></table></div>`;
}
