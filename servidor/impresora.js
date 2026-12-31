// La impresora de cinta (Layerloop) dentro del programa (Ernesto, 2026-12-15). Repetier-Server Pro 1.4.18 en la red.
// El servidor le pregunta a Repetier cada segundo mientras alguien mira y reparte lo que cambia (Server-Sent Events).
// Desde el 15/12 también manda órdenes ("quiero que estén todas las funciones"): imprimir, pausa, stop, cola, archivos,
// temperaturas, movimientos, ventilador, consola. Cada orden:
//   - está en una lista fija (ORDENES) con sus valores revisados y limitados; no se puede mandar otra cosa a Repetier,
//   - pide un permiso de Impresión (agregar, modificar o eliminar) que revisa servidor.js,
//   - queda en el registro con el usuario.
// Los nombres de las acciones son los que usa la propia página de Repetier 1.4.18 (leídos de su app-min.js).
// Desde el 15/12 (tarde) el servidor vigila SIEMPRE (cada 5 s si nadie mira, cada 1 s si alguien mira) para:
//   - avisos (terminó, se canceló, se pausó, sin conexión) que reciben todos los programas abiertos,
//   - "al terminar, apagar": calentadores, ventilador y motores en 0 (M104 S0, M140 S0, M107, M84). OJO: en la
//     Layerloop los botones "Power Off/On" de Repetier están vacíos y no hay relé, así que no se corta la luz.
// Historial: el de Repetier (historyList: status 1 = terminada, 2 = cancelada) más quién lo mandó desde el programa.
// Ojo: los botones de Repetier (Home, Light…) están vacíos en la Layerloop: Home manda G28 directo.
// La clave de la API queda en el archivo de claves del servidor; los navegadores no la ven.
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const LECTURAS = new Set(['listPrinter', 'stateList', 'listJobs', 'listModels', 'getTimelapseVideos', 'getPrinterConfig', 'historyList', 'historySummary']);
// comandos que mueven la máquina, cambian su cero o sueltan los motores, en cualquier parte de la línea (auditoría 2026-12-21:
// solo miraba el comienzo, y "G1X10", "G2", "G29" o "M105 G1 X10" pasaban en plena impresión)
const MUEVE = /(?<![A-Z0-9.])(G0*(0|1|2|3|5|28|29|30|32|92)|M0*(18|84))(?!\d)/i;
const APAGAR = ['M104 S0', 'M140 S0', 'M107', 'M84'];

const entre = (v, a, b, nombre) => { const n = +v; if (!Number.isFinite(n) || n < a || n > b) throw Object.assign(new Error(`${nombre} debe estar entre ${a} y ${b}.`), { codigo: 400 }); return n; };
const id = v => { const n = +v; if (!Number.isInteger(n) || n <= 0) throw Object.assign(new Error('Falta el número del trabajo o archivo.'), { codigo: 400 }); return n; };
// orden → { permiso, armar(datos) → [acción de Repetier, datos], texto para el registro }
export const ORDENES = {
  pausar:        { permiso: 'modificar', armar: () => ['send', { cmd: '@pause User requested pause.' }], texto: () => 'pausa' },
  continuar:     { permiso: 'modificar', armar: () => ['continueJob', {}], texto: () => 'continuar' },
  detener:       { permiso: 'modificar', armar: (d, e) => ['stopJob', { id: id(e.jobid) }], texto: () => 'STOP del trabajo' },
  emergencia:    { permiso: 'modificar', armar: () => ['emergencyStop', {}], texto: () => 'PARADA DE EMERGENCIA' },
  autoinicio:    { permiso: 'modificar', armar: d => ['setAutostart', { state: !!d.si }], texto: d => `autoinicio ${d.si ? 'sí' : 'no'}` },
  iniciarCola:   { permiso: 'modificar', armar: d => ['startJob', { id: id(d.id) }], texto: d => `iniciar trabajo ${d.id}` },
  repetir:       { permiso: 'modificar', armar: d => ['setRepeatJob', { id: id(d.id), repeat: entre(d.veces, 1, 50, 'Las copias') }], texto: d => `trabajo ${d.id}: ${d.veces} copias` },
  quitarCola:    { permiso: 'eliminar',  armar: d => ['removeJob', { id: id(d.id) }], texto: d => `quitar de la cola ${d.id}` },
  aCola:         { permiso: 'agregar',   armar: d => ['copyModel', { id: id(d.id), autostart: !!d.iniciar }], texto: d => `archivo ${d.id} a la cola${d.iniciar ? ' e imprimir' : ''}` },
  borrarArchivo: { permiso: 'eliminar',  armar: d => ['removeModel', { id: id(d.id) }], texto: d => `borrar archivo ${d.id}` },
  boquilla:      { permiso: 'modificar', armar: d => ['setExtruderTemperature', { temperature: entre(d.grados, 0, 290, 'La boquilla'), extruder: 0 }], texto: d => `boquilla ${d.grados} °C` },
  cama:          { permiso: 'modificar', armar: d => ['setBedTemperature', { temperature: entre(d.grados, 0, 110, 'La cama'), bedId: 0 }], texto: d => `cama ${d.grados} °C` },
  ventilador:    { permiso: 'modificar', armar: d => ['setFanSpeed', { speed: Math.round(entre(d.pct, 0, 100, 'El ventilador') * 2.55), fanId: 0 }], texto: d => `ventilador ${d.pct} %` },
  velocidad:     { permiso: 'modificar', armar: d => ['setSpeedMultiply', { speed: entre(d.pct, 10, 300, 'La velocidad') }], texto: d => `velocidad ${d.pct} %` },
  flujo:         { permiso: 'modificar', armar: d => ['setFlowMultiply', { speed: entre(d.pct, 50, 150, 'El flujo') }], texto: d => `flujo ${d.pct} %` },
  // movimientos: solo con la máquina sin imprimir (lo revisa ordenar)
  mover:         { permiso: 'modificar', quieta: true, armar: d => { const eje = String(d.eje); if (!['x', 'y', 'z', 'e'].includes(eje)) throw Object.assign(new Error('Eje no válido.'), { codigo: 400 });
                     return ['move', { [eje]: entre(d.mm, -100, 100, 'El paso'), relative: true, ...(d.vel ? { speed: entre(d.vel, 1, 200, 'La velocidad') } : {}) }]; }, texto: d => `mover ${d.eje} ${d.mm} mm` },
  // flechas de Control (2026-12-19): como las de la página de Repetier, que da vuelta el eje si su configuración lo dice
  // (movement.invertX/Y/Z). e.invertir lo llena ordenar; sin esa configuración no se mueve.
  flecha:        { permiso: 'modificar', quieta: true, invierte: true, armar: (d, e) => { const eje = String(d.eje); if (!['x', 'y', 'z'].includes(eje)) throw Object.assign(new Error('Eje no válido.'), { codigo: 400 });
                     const mm = entre(d.mm, -100, 100, 'El paso'); return ['move', { [eje]: e.invertir[eje] ? -mm : mm, relative: true }]; }, texto: d => `flecha ${d.eje} ${d.mm} mm` },
  home:          { permiso: 'modificar', quieta: true, armar: () => ['send', { cmd: 'G28' }], texto: () => 'home (G28)' },
  // al terminar la impresión en curso: apagar calentadores, ventilador y motores (lo hace este servidor, una vez)
  alTerminar:    { permiso: 'modificar', local: true, texto: d => `al terminar: ${d.si ? 'apagar' : 'no apagar'}` },
  enfriar:       { permiso: 'modificar', quieta: true, varias: APAGAR, texto: () => 'enfriar y soltar motores' },
  // consola: una línea de G-code (sin saltos de línea)
  gcode:         { permiso: 'modificar', armar: (d, e) => { const c = String(d.cmd ?? '').trim();
                     if (!c || c.length > 200 || /[\r\n]/.test(c)) throw Object.assign(new Error('Escriba un solo comando (máximo 200 letras).'), { codigo: 400 });
                     if (e.imprimiendo && MUEVE.test(c)) throw Object.assign(new Error('Mientras imprime no se mandan movimientos ni G28/G29/G92/M84 por la consola.'), { codigo: 409 });
                     return ['send', { cmd: c }]; }, texto: d => `consola: ${String(d.cmd).slice(0, 80)}` },
};

export function crearImpresora(env) {
  const BASE = String(env.REPETIER_URL || 'http://192.168.0.96').replace(/\/+$/, '');
  const SLUG = env.REPETIER_SLUG || 'Layerloop';
  const CLAVE = env.REPETIER_CLAVE || '';
  const oyentes = new Set();
  let estado = { conectado: false, motivo: CLAVE ? 'Conectando…' : 'Falta la clave de la API de Repetier en el archivo de claves del servidor (REPETIER_CLAVE).' };
  let texto = JSON.stringify(estado), historia = [], ultimaCola = 0, cola = [], archivos = [], videos = [], camara = null, reloj = null, fallos = 0, jobid = 0;
  let consola = [];
  const estadoExtra = () => ({ eventos, alTerminar });   // últimas líneas (lo que se mandó y lo que contestó la máquina)
  const cabeza = { 'x-api-key': CLAVE };
  const api = (accion, datos = {}) => `${BASE}/printer/api/${encodeURIComponent(SLUG)}?a=${accion}&data=${encodeURIComponent(JSON.stringify(datos))}`;

  async function pedir(accion, datos = {}, ms = 4000) {
    const r = await fetch(api(accion, datos), { headers: cabeza, signal: AbortSignal.timeout(ms) });
    const t = await r.text();
    if (!r.ok) throw new Error(`Repetier respondió ${r.status}`);
    let j; try { j = JSON.parse(t); } catch { throw new Error(/permission|session|authoriz/i.test(t) ? 'Repetier no aceptó la clave de la API' : 'respuesta rara de Repetier'); }
    if (j && j.ok === false) throw new Error(j.error || 'Repetier no hizo la orden');
    if (j?.error && /authoriz/i.test(j.error)) throw new Error('Repetier no aceptó la clave de la API');
    return j;
  }
  const leer = (accion, datos) => { if (!LECTURAS.has(accion)) throw new Error('acción no permitida: ' + accion); return pedir(accion, datos); };
  const num = v => (Number.isFinite(+v) ? +v : null);
  const item = j => ({ id: num(j.id), nombre: String(j.name ?? ''), capas: num(j.layers), tiempo: num(j.printTime), filamento: num(j.filamentTotal),
                       creado: num(j.created), estado: String(j.state ?? ''), copias: num(j.repeat), tam: num(j.length), cabe: j.fits !== false });

  async function listas() {
    ultimaCola = Date.now();
    const [lj, lm, lv] = await Promise.all([leer('listJobs').catch(() => null), leer('listModels', { group: '*' }).catch(() => null), leer('getTimelapseVideos').catch(() => null)]);
    cola = (lj?.data ?? []).map(item);
    archivos = (lm?.data ?? []).map(item).sort((a, b) => (b.creado ?? 0) - (a.creado ?? 0));
    videos = (Array.isArray(lv) ? lv : lv?.data ?? lv?.videos ?? []).map(v => ({ nombre: String(v.name ?? v.job ?? v.dir ?? ''), entrada: String(v.enc ?? ''), fecha: num(v.date ?? v.time ?? v.created), tam: num(v.size) }))
      .filter(v => v.entrada).slice(-30).reverse();
    if (camara === null) { const c = await leer('getPrinterConfig', { printer: SLUG }).catch(() => null); camara = !!c?.webcams?.some(w => (w.method & 3) !== 0); }
  }
  async function vuelta() {
    if (!CLAVE) return publicar({ conectado: false, motivo: estado.motivo });
    try {
      const [lp, st] = await Promise.all([leer('listPrinter'), leer('stateList')]);
      const p = (Array.isArray(lp) ? lp : []).find(x => x.slug === SLUG) ?? (Array.isArray(lp) ? lp[0] : null);
      const s = st?.[SLUG] ?? Object.values(st ?? {})[0] ?? {};
      if (Date.now() - ultimaCola > 10e3) await listas();
      const ex = s.extruder?.[0] ?? {}, cama = s.heatedBeds?.[0] ?? {}, ven = s.fans?.[0];
      const ahora = Date.now();
      historia.push([ahora, num(ex.tempRead), num(cama.tempRead)]);
      historia = historia.filter(h => ahora - h[0] <= 5 * 60e3);
      const imprimiendo = !!(p?.job && p.job !== 'none' && p.active !== false);
      jobid = num(p?.jobid) ?? 0;
      const total = num(p?.printTime), hecho = num(p?.printedTimeComp);
      const restante = imprimiendo && total != null && hecho != null ? Math.max(0, total - hecho) : null;
      const actual = cola.find(j => j.estado === 'running') ?? null;
      fallos = 0;
      publicar({
        conectado: !!(p?.online ?? true), nombre: p?.name ?? SLUG, imprimiendo, pausa: !!p?.paused,
        trabajo: imprimiendo ? String(p.job) : null, avance: imprimiendo ? num(p.done) : null,
        capa: num(s.layer), capas: num(p?.ofLayer) ?? actual?.capas ?? null, z: num(s.z), x: num(s.x), y: num(s.y),
        transcurrido: imprimiendo ? hecho : null, restante, fin: restante != null ? ahora + restante * 1000 : null,
        boquilla: { actual: num(ex.tempRead), objetivo: num(ex.tempSet) }, cama: { actual: num(cama.tempRead), objetivo: num(cama.tempSet) },
        velocidad: num(s.speedMultiply), flujo: num(s.flowMultiply),
        ventilador: ven ? Math.round((num(ven.voltage) ?? 0) / 2.55) : num(s.fanPercent), ventiladorOn: ven ? ven.on !== false : null,
        autoinicio: s.autostartNextPrint ?? null,
        historia, cola: cola.filter(j => j.estado !== 'running'), archivos: archivos.slice(0, 60), videos, consola, camara: !!camara, hora: ahora, ...estadoExtra(),
      });
      await revisarCambios(estado);
      if (estado.eventos !== eventos || estado.alTerminar !== alTerminar) publicar({ ...estado, ...estadoExtra() });
    } catch (e) {
      fallos++;
      if (fallos >= 3) { publicar({ conectado: false, motivo: `No se pudo leer la impresora (${e.name === 'TimeoutError' || /fetch failed|ECONNREFUSED/.test(e.message) ? 'no responde; ¿está prendida y en la red?' : e.message}).`, hora: Date.now(), ...estadoExtra() }); await revisarCambios(estado); if (estado.eventos !== eventos) publicar({ ...estado, ...estadoExtra() }); }
    }
  }
  function publicar(e) {
    estado = e; const t = JSON.stringify(e); if (t === texto) return; texto = t;
    for (const o of oyentes) o(t);
  }
  // vigilar siempre: cada 1 s si alguien mira, cada 5 s si no (para avisos y "al terminar, apagar")
  let ultimaVuelta = 0, enVuelta = false;
  function encender() { if (!reloj && CLAVE) reloj = setInterval(() => { if (enVuelta || (!oyentes.size && Date.now() - ultimaVuelta < 5000)) return; enVuelta = true; ultimaVuelta = Date.now(); vuelta().finally(() => { enVuelta = false; }); }, 1000); }
  function apagarSiNadie() { if (!oyentes.size) historia = []; }
  encender();
  // eventos (avisos): se comparan el estado de antes y el de ahora
  let eventos = [], antes = null, enCurso = null, alTerminar = false, seqEvento = Date.now();
  const evento = (tipo, trabajo, extra = {}) => { eventos.push({ id: ++seqEvento, tipo, trabajo: trabajo ?? null, hora: Date.now(), ...extra }); eventos = eventos.slice(-15); alEvento?.(eventos.at(-1)); };
  let alEvento = null;
  async function revisarCambios(e) {
    let a = antes; antes = e;
    // enCurso = lo que se imprimía la última vez que contestó. Auditoría 2026-12-21: si se cortaba la red durante la impresión y
    // volvía cuando ya había terminado, no se avisaba, no se apagaba la impresora y "al terminar, apagar" quedaba para la siguiente.
    if (e.conectado) { if (a && !a.conectado && enCurso) a = { ...a, imprimiendo: true, trabajo: enCurso }; enCurso = e.imprimiendo ? e.trabajo : null; }
    if (!a) return;
    if (a.conectado && !e.conectado) return evento('sinConexion', a.trabajo, { motivo: e.motivo });
    if (!a.conectado && e.conectado && a.motivo && !a.motivo.startsWith('Conectando')) evento('conectada', null);
    if (!a.pausa && e.pausa) evento('pausa', e.trabajo);
    if (a.imprimiendo && e.imprimiendo && a.trabajo !== e.trabajo) evento('empezo', e.trabajo);
    if (!a.imprimiendo && e.imprimiendo) evento('empezo', e.trabajo);
    if (a.imprimiendo && !e.imprimiendo && e.conectado) {
      const h = await leer('historyList', { start: 0, limit: 1, slug: SLUG, uuid: '', allPrinter: false, page: 0 }).catch(() => null);
      const u = h?.list?.[0], st = u && String(u.filename ?? '') ? u.status : null;
      evento(st === 2 ? 'cancelada' : 'termino', a.trabajo, { duracion: u ? Math.round(u.endTime - u.startTime) : null });
      if (alTerminar) {
        alTerminar = false;
        await new Promise(r => setTimeout(r, 4000));   // si el autoinicio arrancó el siguiente, no se apaga nada
        const lp = await leer('listPrinter').catch(() => null), p = (lp ?? []).find(x => x.slug === SLUG);
        if (p && p.job && p.job !== 'none') evento('noApagada', p.job, { motivo: 'arrancó el siguiente trabajo de la cola' });
        else { try { for (const c of APAGAR) await pedir('send', { cmd: c }); evento('apagada', a.trabajo); } catch (er) { evento('noApagada', a.trabajo, { motivo: er.message }); } }
      }
    }
  }
  const anotarConsola = (tipo, t) => { consola.push({ h: Date.now(), tipo, t: String(t).slice(0, 300) }); consola = consola.slice(-120); };

  // Respuestas de la máquina para la consola: conexión websocket con Repetier (solo mientras alguien mira).
  // Si no se puede, la consola igual manda comandos y muestra si Repetier los aceptó.
  let ws = null, cacheHoras = null;
  function abrirSocket() {
    if (ws || !CLAVE || typeof WebSocket !== 'function') return;
    try {
      const mio = ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/socket/?apikey=${encodeURIComponent(CLAVE)}`);
      let n = 1, ping = null;
      ws.onopen = () => { mio.send(JSON.stringify({ action: 'activePrinter', data: { printer: SLUG }, printer: SLUG, callback_id: n++ }));
                          ping = setInterval(() => { try { mio.send(JSON.stringify({ action: 'ping', data: {}, printer: SLUG, callback_id: n++ })); } catch { /* se cerró */ } }, 4000); };
      ws.onmessage = m => {
        let j; try { j = JSON.parse(m.data); } catch { return; }
        for (const ev of j.eventList ? j.data ?? [] : []) if (ev.event === 'log' && ev.printer === SLUG) anotarConsola(ev.data?.type === 8 ? 'error' : 'maquina', ev.data?.text ?? '');
      };
      ws.onclose = ws.onerror = () => { clearInterval(ping); if (ws === mio) { ws = null; if (oyentes.size) setTimeout(() => { if (oyentes.size) abrirSocket(); }, 15e3); } };
    } catch { ws = null; }
  }

  return {
    vivo(req, res, cabeceras, sigue = async () => true) {
      res.writeHead(200, { ...cabeceras, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      const enviar = t => res.write(`data: ${t}\n\n`);
      enviar(texto); oyentes.add(enviar); abrirSocket();
      if (Date.now() - ultimaVuelta > 1500 && !enVuelta) { ultimaVuelta = Date.now(); enVuelta = true; vuelta().finally(() => { enVuelta = false; }); }
      // si la cuenta se dio de baja o perdió el permiso se corta; si no se pudo revisar (la base no contesta), sigue
      const latido = setInterval(() => { res.write(': latido\n\n'); sigue().catch(e => !e.codigo).then(si => { if (!si) { clearInterval(latido); oyentes.delete(enviar); res.end(); } }); }, 20e3);
      req.on('close', () => { clearInterval(latido); oyentes.delete(enviar); apagarSiNadie(); if (!oyentes.size) { const w = ws; ws = null; w?.close(); } });
    },
    async foto(res, cabeceras) {
      if (!CLAVE) { res.writeHead(404, cabeceras); return res.end(); }
      try {
        const r = await fetch(`${BASE}/printer/camjpg/${encodeURIComponent(SLUG)}?cam=1`, { headers: cabeza, signal: AbortSignal.timeout(5000) });
        const tipo = r.headers.get('content-type') ?? '';
        if (!r.ok || !/^image\//.test(tipo)) { res.writeHead(404, cabeceras); return res.end(); }
        res.writeHead(200, { ...cabeceras, 'Content-Type': tipo, 'Cache-Control': 'no-store' });
        res.end(Buffer.from(await r.arrayBuffer()));
      } catch { res.writeHead(504, cabeceras); res.end(); }
    },
    // una grabación (timelapse): se pasa tal cual, por partes, para que el video se pueda adelantar
    async video(req, res, cabeceras, entrada) {
      if (!CLAVE || !/^[\w%.+-]{1,300}$/.test(entrada)) { res.writeHead(404, cabeceras); return res.end(); }
      try {
        const r = await fetch(`${BASE}/timelapse/video/${encodeURIComponent(SLUG)}?entry=${encodeURIComponent(entrada)}`, { headers: { ...cabeza, ...(req.headers.range ? { Range: req.headers.range } : {}) } });
        const h = { ...cabeceras, 'Content-Type': r.headers.get('content-type') ?? 'video/mp4' };
        for (const k of ['content-length', 'content-range', 'accept-ranges']) if (r.headers.get(k)) h[k] = r.headers.get(k);
        res.writeHead(r.status, h);
        await pipeline(Readable.fromWeb(r.body), res);   // al ritmo del navegador; si se cierra, deja de bajar
      } catch { if (!res.headersSent) res.writeHead(504, cabeceras); if (!res.destroyed) res.end(); }
    },
    // una orden de la lista; devuelve el texto para el registro
    async ordenar(nombre, datos = {}) {
      const o = ORDENES[nombre];
      if (!o) throw Object.assign(new Error('Orden desconocida.'), { codigo: 400 });
      if (!CLAVE) throw Object.assign(new Error('Falta la clave de la API de Repetier.'), { codigo: 409 });
      if (!estado.conectado) throw Object.assign(new Error('La impresora no está conectada.'), { codigo: 409 });
      if (o.quieta && estado.imprimiendo) throw Object.assign(new Error('Mientras imprime no se mueve la máquina. Espere a que termine o deténgala.'), { codigo: 409 });
      if (nombre === 'alTerminar') {
        if (datos.si && !estado.imprimiendo) throw Object.assign(new Error('No hay ninguna impresión en curso.'), { codigo: 409 });
        alTerminar = !!datos.si; publicar({ ...estado, ...estadoExtra() }); return { texto: o.texto(datos) };
      }
      if (o.varias) { for (const c of o.varias) await pedir('send', { cmd: c }, 8000); setTimeout(vuelta, 300); return { texto: o.texto(datos) }; }
      let invertir = null;
      if (o.invierte) {
        const m = (await leer('getPrinterConfig', { printer: SLUG }).catch(() => null))?.movement;
        if (!m) throw Object.assign(new Error('No se pudo leer en Repetier hacia dónde mueve cada eje. No se movió nada.'), { codigo: 502 });
        invertir = { x: !!m.invertX, y: !!m.invertY, z: !!m.invertZ };
      }
      const [accion, d] = o.armar(datos, { jobid, imprimiendo: estado.imprimiendo, invertir });
      const r = await pedir(accion, d, 8000);
      if (nombre === 'gcode') anotarConsola('enviado', d.cmd);
      ultimaCola = 0;   // la cola y los archivos se vuelven a leer en la próxima vuelta
      setTimeout(vuelta, 300);
      return { texto: o.texto(datos), respuesta: r };
    },
    permisoDe: nombre => ORDENES[nombre]?.permiso ?? null,
    alEvento: f => { alEvento = f; },
    // tiempo real de cada impresión, como lo da Layerloop al exportar (descuenta esperas que historyList no trae):
    // segundo en que empezó → segundos (2026-12-29)
    async tiemposReales() {
      const r = await fetch(`${BASE}/printer/export/${encodeURIComponent(SLUG)}?a=history_entries&all=0`, { headers: cabeza, signal: AbortSignal.timeout(20e3) });
      if (!r.ok) throw new Error(`Repetier respondió ${r.status}`);
      const m = new Map();
      for (const l of (await r.text()).split(/\r?\n/)) {
        const c = l.split('\t'), f = c[0].match(/^(\d+)-(\d+)-(\d+) (\d+):(\d+):(\d+)$/), t = c[4]?.match(/^(\d+):(\d+):(\d+)$/);
        if (f && t) m.set(Date.UTC(+f[1], f[2] - 1, +f[3], +f[4], +f[5], +f[6]) / 1000, +t[1] * 3600 + +t[2] * 60 + +t[3]);
      }
      return m;
    },
    // historial de Repetier (más nuevo primero) y resumen por mes del año
    async historial(desde = 0, cuantos = 50) {
      const h = await leer('historyList', { start: Math.max(0, desde | 0), limit: Math.min(200, Math.max(1, cuantos | 0)), slug: SLUG, uuid: '', allPrinter: false, page: 0 });
      return (h?.list ?? []).map(e => ({ id: num(e.id), archivo: String(e.filename ?? ''), inicio: num(e.startTime) * 1000, fin: num(e.endTime) * 1000,
        estado: e.status === 1 ? 'terminada' : e.status === 2 ? 'cancelada' : 'otra', filamento: num(e.filament), calculado: num(e.computedTime), usuarioRepetier: String(e.username ?? ''),
        impresora: String(e.printerName ?? ''), costo: num(e.costs), notas: String(e.notes ?? '') }));
    },
    async resumen(anio) { const r = await leer('historySummary', { year: anio, slug: SLUG, allPrinter: false }); return (r?.list ?? []).map(m => ({ mes: m.month, impresiones: m.num, terminadas: m.finished, canceladas: m.aborted, filamento: num(m.filament), segundos: num(m.real) })); },
    // horas de impresión acumuladas (todos los años que tenga Repetier), guardadas 10 min. Si no contesta da error (auditoría
    // 2026-12-21: devolvía 0 horas y con eso se marcaba el mantenimiento)
    async horasTotales() {
      if (cacheHoras && Date.now() - cacheHoras.t < 10 * 60e3) return cacheHoras.h;
      let s = 0; const hoy = new Date().getFullYear();
      for (let a = hoy; a >= hoy - 6; a--) { const r = await this.resumen(a); s += r.reduce((t, m) => t + (m.segundos ?? 0), 0); }
      cacheHoras = { t: Date.now(), h: s / 3600 }; return cacheHoras.h;
    },
    // subir un G-code: a "archivos" (guardado) o directo a la cola (aCola), opcionalmente imprimirlo ya
    // cuántas plantillas trae un G-code guardado en Repetier (2026-12-16, Ernesto: "en un archivo podemos mandar 5 pares").
    // ideaMaker marca cada modelo con ";PRINTING_ID:"; el programa nombra cada pieza en ";PRINTING: a + b". Se lee el
    // archivo una vez (lo guarda servidor.js en su tabla); null si Repetier ya no lo tiene.
    async plantillasDe(archivo) {
      if (!CLAVE) return null;
      const base = n => String(n).toLowerCase().replace(/\.(g|gco|gcode)$/, '').trim();
      const lm = await leer('listModels', { group: '*' });
      const m = (lm?.data ?? []).filter(x => base(x.name) === base(archivo)).sort((a, b) => (num(b.created) ?? 0) - (num(a.created) ?? 0))[0];
      if (!m) return null;
      const r = await fetch(`${BASE}/printer/model/${encodeURIComponent(SLUG)}?a=download&id=${num(m.id)}`, { headers: cabeza, signal: AbortSignal.timeout(120e3) });
      if (!r.ok || !r.body) return null;
      const ids = new Set(), nombres = new Set(), dec = new TextDecoder(); let resto = '';
      for await (const trozo of r.body) {
        const L = (resto + dec.decode(trozo, { stream: true })).split('\n'); resto = L.pop();
        for (const l of L) {
          if (l.startsWith(';PRINTING_ID:')) ids.add(l.slice(13).trim());
          else if (l.startsWith(';PRINTING:')) for (const n of l.slice(10).split(' + ')) if (n.trim()) nombres.add(n.trim());
        }
      }
      return ids.size || nombres.size || null;
    },
    async subir(nombre, cuerpo, { aCola = false, iniciar = false } = {}) {
      if (!CLAVE) throw Object.assign(new Error('Falta la clave de la API de Repetier.'), { codigo: 409 });
      const n = String(nombre || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 150);
      if (!/\.(g|gco|gcode)$/i.test(n)) throw Object.assign(new Error('Solo archivos .gcode, .gco o .g.'), { codigo: 400 });
      const f = new FormData();
      f.append('a', 'upload'); f.append('name', n.replace(/\.(g|gco|gcode)$/i, '')); f.append('filename', new Blob([cuerpo]), n);
      if (aCola) f.append('autostart', iniciar ? '1' : '0'); else f.append('group', '#');
      const r = await fetch(`${BASE}/printer/${aCola ? 'job' : 'model'}/${encodeURIComponent(SLUG)}`, { method: 'POST', headers: cabeza, body: f, signal: AbortSignal.timeout(10 * 60e3) });
      const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { /* algunas versiones no contestan JSON */ }
      if (!r.ok || j.error) throw new Error(j.error || `Repetier respondió ${r.status}`);
      ultimaCola = 0; setTimeout(vuelta, 300);
      return n;
    },
  };
}
