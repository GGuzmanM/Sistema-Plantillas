// Impresión → Bambu Lab H2D → En la máquina (Ernesto, 2026-12-19): qué está imprimiendo y el registro de impresiones, como
// el Historial de la cinta. Solo mira: servidor/bambu.js escucha a la impresora y anota; desde acá no se le manda nada.
// Plantillas y gramos no los cuenta la Bambu: se escriben en la lista (se guardan al salir de la casilla).
import { puede } from './sesion.js';
import { pedirJson, esc, n1, dur, hora, fecha } from './enMaquina.js';

const ESTADOS = { terminada: ['terminada', 'Terminada'], cancelada: ['cancelada', 'Cancelada'], fallida: ['cancelada', 'Falló'], 'en curso': ['', 'Imprimiendo'], 'sin dato': ['', 'Sin dato'] };
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
let reloj = null;
export function soltarBambu() { clearInterval(reloj); reloj = null; }

export function pintarBambu(caja) {
  soltarBambu();
  const edita = puede('impresion', 'modificar');
  caja.innerHTML = `<div class="maq-vivo"><div class="maq-tarjeta maq-principal" id="bbVivo"><p class="nota">Conectando con la Bambu…</p></div>
    <div class="maq-tarjeta"><h3>Este año <span class="nota" id="bbAnio"></span></h3><div id="bbResumen"></div></div>
    <div class="maq-tarjeta"><h3>Impresiones <span class="nota">las más nuevas primero</span></h3><div id="bbLista"><p class="nota">Leyendo…</p></div>
      <div class="fila-b" style="justify-content:flex-start;margin-top:12px"><button class="pil gris mini" id="bbMas" hidden>Ver 50 más</button></div></div></div>`;
  const $ = id => caja.querySelector('#' + id);
  let todas = [], firma = null;

  const pintarVivo = e => {
    const g = t => `${n1(t.actual)}${t.objetivo ? ' → ' + n1(t.objetivo) : ''} °C`;
    $('bbVivo').innerHTML = !e.conectado
      ? (e.configurada ? `<h3>Bambu sin conexión</h3><p>${esc(e.motivo)}</p><p class="nota">Se sigue intentando. Lo que imprima mientras tanto no queda anotado.</p>`
        : '<h3>Falta conectar la Bambu</h3><p>En la PC del servidor abra <b>servidor → Conectar Bambu.cmd</b>: pide la IP, el número de serie y el código de acceso que salen en la pantalla de la impresora. Después reinicie el servidor.</p><p class="nota">Solo escucha a la impresora: sigue con la nube y la app de Bambu como siempre.</p>')
      : `<div class="maq-cab"><span class="maq-estado ${e.pausa ? 'pausa' : e.imprimiendo ? 'si' : ''}"><i></i>${e.pausa ? 'En pausa' : e.preparando ? 'Preparando' : e.imprimiendo ? 'Imprimiendo' : 'Libre'}</span>${e.trabajo ? ` <b class="maq-trabajo">${esc(e.trabajo)}</b>` : ''}</div>
        ${e.imprimiendo ? `<div class="maq-numeros"><div><strong>${Math.floor(e.avance ?? 0)} %</strong><span>avance</span></div><div><strong>${e.capa ?? '–'}</strong><span>de ${e.capas || '–'} capas</span></div>
          <div><strong>${e.fin ? hora(e.fin) : '–'}</strong><span>termina</span></div></div><div class="maq-barra"><i style="width:${Math.min(100, e.avance ?? 0)}%"></i></div>` : ''}
        <p class="nota">${[...e.boquillas.map((b, i) => `Boquilla${e.boquillas.length > 1 ? ' ' + (i + 1) : ''} ${g(b)}`), ...(e.cama ? [`Cama ${g(e.cama)}`] : [])].join(' · ')}</p>`;
  };
  const pintarResumen = (meses, anio) => {
    $('bbAnio').textContent = anio;
    const suma = k => meses.reduce((t, m) => t + (m[k] ?? 0), 0), este = meses.find(m => m.mes === new Date().getMonth() + 1), tope = Math.max(1, ...meses.map(m => m.segundos));
    $('bbResumen').innerHTML = !meses.length ? '<p class="nota">Todavía no hay impresiones terminadas. La Bambu no pasa las de antes: se cuenta desde que se conecta al programa.</p>'
      : `<div class="maq-numeros seis"><div><strong>${suma('impresiones')}</strong><span>impresiones (${este?.impresiones ?? 0} este mes)</span></div><div><strong>${suma('terminadas')}</strong><span>terminadas</span></div>
        <div><strong>${suma('canceladas')}</strong><span>canceladas o falladas</span></div><div><strong>${suma('plantillas')}</strong><span>plantillas (anotadas en ${suma('contadas')} de ${suma('terminadas')} terminadas)</span></div>
        <div><strong>${Math.round(suma('segundos') / 3600)} h</strong><span>imprimiendo</span></div><div><strong>${n1(suma('gramos') / 1000)} kg</strong><span>filamento anotado</span></div></div>
      <div class="maq-meses" aria-label="Horas de impresión por mes">${MESES.map((n, i) => { const m = meses.find(x => x.mes === i + 1);
        return `<div title="${n}: ${Math.round((m?.segundos ?? 0) / 3600)} h, ${m?.impresiones ?? 0} impresiones"><i style="height:${Math.round((m?.segundos ?? 0) / tope * 100)}%"></i><span>${n}</span></div>`; }).join('')}</div>`;
  };
  const casilla = (h, campo, txt) => edita ? `<input class="bb-dato" type="number" min="0" max="${campo === 'plantillas' ? 200 : 20000}" step="${campo === 'plantillas' ? 1 : 'any'}" value="${h[campo] ?? ''}" placeholder="–" data-dato="${campo}" data-id="${h.id}" aria-label="${txt} de ${esc(h.archivo)}">` : h[campo] ?? '–';
  const pintarLista = () => {
    $('bbLista').innerHTML = !todas.length ? '<p class="nota">Todavía no hay impresiones anotadas.</p>' : `<div class="tabla-ancha"><table class="maq-tabla"><thead><tr><th>Empezó</th><th>Archivo</th><th>Duró</th><th>Estado</th><th>Plantillas</th><th>Gramos</th></tr></thead><tbody>${todas.map(h => {
      const [cl, txt] = ESTADOS[h.estado] ?? ['', h.estado];
      return `<tr><td>${fecha(h.inicio)}</td><td>${esc(h.archivo)}</td><td>${h.fin ? (h.aprox ? '≈ ' : '') + dur((h.fin - h.inicio) / 1000) : '–'}</td><td><span class="maq-etq ${cl}"${h.error ? ` title="Error ${esc(h.error)}"` : ''}>${esc(txt)}</span></td>
        <td>${casilla(h, 'plantillas', 'Plantillas')}</td><td>${casilla(h, 'gramos', 'Gramos')}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="nota">${edita ? 'Escriba las plantillas y los gramos que dice Bambu Studio al laminar. ' : ''}"≈" o "Sin dato": el servidor estuvo apagado o sin conexión en parte de esa impresión.</p>`;
  };
  // desde 0 = todo de nuevo; si no, las 50 que siguen
  const traer = async desde => {
    try {
      const d = await pedirJson(`/api/bambu/historial?desde=${desde}`); if (!caja.isConnected) return;
      if (d.resumen) pintarResumen(d.resumen, d.anio);
      todas = desde ? todas.concat(d.lista) : d.lista; pintarLista(); $('bbMas').hidden = d.lista.length < 50;
    } catch (e) { if (caja.isConnected) $('bbLista').innerHTML = `<p class="nota">No se pudo leer: ${esc(e.message)}</p>`; }
  };
  $('bbMas').onclick = () => traer(todas.length);
  $('bbLista').addEventListener('change', async ev => {
    const i = ev.target.closest('[data-dato]'); if (!i) return;
    if (!i.checkValidity()) return i.reportValidity();
    const h = todas.find(x => x.id === +i.dataset.id), k = i.dataset.dato, v = i.value === '' ? null : +i.value;
    try { await pedirJson('/api/bambu/anotar', { id: h.id, campo: k, valor: v }); h[k] = v; const d = await pedirJson('/api/bambu/historial?solo=resumen'); if (caja.isConnected) pintarResumen(d.resumen, d.anio); }
    catch (e) { alert(e.message); i.value = h[k] ?? ''; }
  });
  const vuelta = async () => {
    if (!caja.isConnected || !$('bbVivo')) return soltarBambu();
    let e; try { e = await pedirJson('/api/bambu/estado'); } catch (x) { e = { conectado: false, configurada: true, motivo: x.message }; }
    if (!caja.isConnected || !$('bbVivo')) return;
    pintarVivo(e);
    // empezó o terminó una: se vuelve a leer la lista (sin borrar lo que alguien esté escribiendo)
    const f = `${e.conectado}${e.trabajo}${e.inicio}`;
    if (f !== firma && !caja.querySelector('.bb-dato:focus')) { firma = f; traer(0); }
  };
  vuelta(); reloj = setInterval(vuelta, 5000);
}
