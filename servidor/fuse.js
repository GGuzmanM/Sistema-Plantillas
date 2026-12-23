// La Formlabs Fuse 1 / 1+ (SLS) dentro del programa (Ernesto, 2026-12-16; motor de PreForm conectado el 2026-12-21).
// El trabajo pesado lo hace PreFormServer, el PreForm sin ventana ("Formlabs Local API"), instalado en C:\PreFormServer y
// que se abre con "Abrir PreFormServer.cmd". Acá se le pide: compactar, etiquetar, revisar (choques, afuera, paredes
// finas), tiempo real y el archivo .form. Cada pedido arma su propia escena y la borra al terminar.
// Los STL quedan un rato en la carpeta temporal de esta PC (fuera de OneDrive) porque PreFormServer los lee del disco;
// se borran solos a las 12 horas y al arrancar el servidor.
// Envío (2026-12-23): la Fuse 1+ está en otra sede (otro segmento, unido por los routers) y PreForm no la descubre sola: se
// busca por su IP, guardada en fuse.json junto a las claves. El trabajo SIEMPRE queda en la cola de la Fuse (print_now: false):
// lo arranca una persona en su pantalla. La Fuse no se controla desde afuera (pausa,
// cancelar y temperaturas solo en su pantalla) y no usa G-code.
// Dirección: PREFORM_URL en el archivo de claves (si no está, esta misma PC en el puerto 44388).
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync, readFileSync, existsSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const falla = (codigo, m) => Object.assign(new Error(m), { codigo });
const MEDIA = 82.5;           // el programa mide desde la esquina de la cámara; PreForm desde el centro
const ALTO = 295;             // alto útil de la cámara, más o menos (cambia un poco con el material)
const MAX_PIEZAS = 80;
const num = (v, a, b, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(b, Math.max(a, +v)) : d);
const texto = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

// carpetaDatos: donde se guarda la IP de la Fuse (fuera de OneDrive)
export function crearFuse(env, carpetaDatos) {
  const base = String(env.PREFORM_URL || 'http://localhost:44388').replace(/\/+$/, '');
  const CARPETA = join(tmpdir(), 'plantillas-fuse');
  mkdirSync(CARPETA, { recursive: true });
  const limpiar = horas => { for (const n of readdirSync(CARPETA)) { try { const f = join(CARPETA, n); if (Date.now() - statSync(f).mtimeMs > horas * 3600e3) rmSync(f, { recursive: true, force: true }); } catch { /* en uso: la próxima */ } } };
  limpiar(12);   // no 0: una segunda ventana del servidor reintenta cada 10 s y borraba las piezas en uso (2026-12-23)

  // ---- el motor se abre solo (2026-12-23: se colgó a las 9:52 y la Fuse quedó sin conexión hasta la tarde) ----
  // Si está cerrado, se abre. Si no contesta 5 miradas seguidas (una por minuto) y lo abrió este servidor, se cierra y se abre de
  // nuevo; nunca durante un envío.
  const MOTOR = env.PREFORM_EXE || 'C:\\PreFormServer\\PreFormServer.exe', aqui = /^http:\/\/(localhost|127\.0\.0\.1):(\d+)$/.exec(base);
  let motor = null, abierto = 0, mudo = 0;
  const seAbre = () => !!aqui && existsSync(MOTOR);
  function abrirMotor() {
    if (!seAbre() || Date.now() - abierto < 120e3) return;
    abierto = Date.now(); mudo = 0;
    try {
      const p = motor = spawn(MOTOR, ['--port', aqui[2]], { detached: true, stdio: 'ignore', windowsHide: true });
      p.on('error', e => console.error(new Date().toISOString(), 'No se pudo abrir PreFormServer:', e.message)); p.on('exit', () => { if (motor === p) motor = null; }); p.unref();
      console.log(new Date().toISOString(), 'PreFormServer estaba cerrado: se abre solo.');
    } catch (e) { console.error(new Date().toISOString(), 'No se pudo abrir PreFormServer:', e.message); }
  }
  async function cuidarMotor() {   // una vez por minuto, desde el servidor
    if (!aqui) return;
    try { await pedir('/', null, { ms: 8e3 }); mudo = 0; }
    catch (e) { if (e.cerrado) return; if (++mudo >= 5 && motor && !enviando) { console.error(new Date().toISOString(), 'PreFormServer no contesta: se vuelve a abrir.'); motor.kill(); motor = null; abierto = 0; mudo = 0; setTimeout(abrirMotor, 3000); } }
  }

  async function pedir(ruta, cuerpo, { metodo = cuerpo ? 'POST' : 'GET', ms = 120e3 } = {}) {
    let r;
    try { r = await fetch(`${base}/v1${ruta}`, { method: metodo, headers: cuerpo ? { 'Content-Type': 'application/json' } : {}, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(ms) }); }
    catch (e) {
      if (e.name === 'TimeoutError') throw falla(503, 'PreForm tardó demasiado.');
      abrirMotor(); throw Object.assign(falla(503, seAbre() ? 'PreFormServer estaba cerrado y se está abriendo solo: espere un minuto.' : 'PreFormServer no está abierto. Abra "Abrir PreFormServer.cmd" en la PC del servidor.'), { cerrado: true });
    }
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* algunas respuestas vienen vacías */ }
    if (!r.ok) throw falla(422, 'PreForm: ' + (j?.error?.message ?? `respondió ${r.status}`));
    return j;
  }

  // ---- la impresora real: por su IP ----
  const ARCHIVO_IP = carpetaDatos ? join(carpetaDatos, 'fuse.json') : null;
  let ip = ''; try { ip = JSON.parse(readFileSync(ARCHIVO_IP, 'utf8')).ip ?? ''; } catch { /* todavía no se puso */ }
  let ultimaBusqueda = 0;
  const privada = v => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v), o = m?.slice(1).map(Number); return !!o && o.every(x => x < 256) && (o[0] === 10 || (o[0] === 192 && o[1] === 168) || (o[0] === 172 && o[1] >= 16 && o[1] < 32)); };
  const buscar = (donde, s) => pedir('/device/discover/', { printer: donde, timeout_seconds: s }, { ms: (s + 10) * 1000 }).then(r => (r.devices ?? []).filter(esFuse));
  const esFuse = d => d.connection_type !== 'VIRTUAL' && /fuse/i.test(d.product_name ?? '');
  const pos = v => (Number.isFinite(v) && v > 0 ? v : null);
  const resumen = d => ({ id: d.id, nombre: d.product_name, estado: d.status, ip: d.ip_address ?? '', conectada: d.is_connected !== false, firmware: d.firmware_version ?? '', trabajo: /[1-9a-f]/i.test(d.printing_guid ?? ''), guid: /[1-9a-f]/i.test(d.printing_guid ?? '') ? d.printing_guid : '',
    capa: pos(d.printing_layer), faltan: pos(d.estimated_print_time_remaining_ms) && d.estimated_print_time_remaining_ms / 1000, cama: pos(d.bed_temperature_c), polvo: d.powder_level && d.powder_level !== 'UNKNOWN' ? d.powder_level : '',
    credito: pos(d.powder_credit_g), material: d.printer_material_code || d.cylinder_material_code || '', cilindro: d.cylinder_serial ?? '' });
  async function impresoras() {
    const hay = async () => ((await pedir('/device/list/', null, { ms: 5e3 })).devices ?? []).filter(esFuse);
    let l = await hay();
    if (ip && !l.some(d => d.ip_address === ip) && Date.now() - ultimaBusqueda > 30e3) { ultimaBusqueda = Date.now(); l = [...l, ...await buscar(ip, 6).catch(e => { if (e.codigo === 503) throw e; return []; })].filter((d, i, a) => a.findIndex(x => x.id === d.id) === i); }
    return l.map(resumen);
  }
  async function ponerIP(v) {
    v = String(v ?? '').trim(); if (!privada(v)) throw falla(400, 'Esa IP no es válida. Debe ser la de la red interna, por ejemplo 192.168.4.42.');
    const l = await buscar(v, 12).catch(e => { if (e.codigo === 503) throw e; return []; });
    const d = l.find(x => x.ip_address === v); if (!d) throw falla(422, `No contestó ninguna Fuse en ${v}. Revise que esté encendida y que la IP sea la de su pantalla.`);
    ip = v; if (ARCHIVO_IP) writeFileSync(ARCHIVO_IP, JSON.stringify({ ip }));
    return { impresora: resumen(d) };
  }

  let catalogo = null;
  async function estado() {
    try {
      const v = await pedir('/', null, { ms: 2500 });
      if (!catalogo) {
        catalogo = {};
        for (const p of (await pedir('/print-setting/list/', {}, { ms: 15e3 })).printer_types) {
          const maq = p.supported_machine_type_ids.find(x => x === 'PILK-1-0' || x === 'FS30-1-0'); if (!maq) continue;
          catalogo[maq] = p.materials.map(m => ({ nombre: m.label.replace(/ V\d+$/, ''), codigo: m.material_settings[0].scene_settings.material_code,
            ajustes: m.material_settings.map(s => ({ codigo: s.scene_settings.print_setting, nombre: (s.label.match(/\((.+?)(?: settings)?\)/)?.[1] ?? s.label), capa: s.scene_settings.layer_thickness_mm })) }));
        }
      }
      return { preform: true, version: v?.version ?? '', catalogo, ip, impresoras: await impresoras() };
    } catch (e) { return { preform: false, motivo: e.message }; }
  }

  // ---- STL de las piezas: se guardan por su huella, así la misma pieza no se sube dos veces ----
  const archivo = ref => { if (!/^[0-9a-f]{64}$/.test(String(ref))) throw falla(400, 'Pieza desconocida.'); const f = join(CARPETA, ref + '.stl'); if (!existsSync(f)) throw falla(410, 'Esa pieza ya no está en el servidor: se vuelve a subir.'); const t = new Date(); utimesSync(f, t, t); return f; };
  function subir(buf) {
    if (buf.length < 134 || buf.length !== 84 + 50 * buf.readUInt32LE(80)) throw falla(400, 'El STL no es válido.');
    limpiar(12);
    const ref = createHash('sha256').update(buf).digest('hex'), f = join(CARPETA, ref + '.stl');
    if (!existsSync(f)) writeFileSync(f, buf);
    return ref;
  }
  const centros = new Map();   // centro de la caja de cada STL
  function centro(ref) {
    if (!centros.has(ref)) {
      const b = readFileSync(archivo(ref)), a = [Infinity, Infinity, Infinity], z = [-Infinity, -Infinity, -Infinity];
      for (let i = 84; i + 50 <= b.length; i += 50) for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) { const x = b.readFloatLE(i + 12 + 12 * v + 4 * k); if (x < a[k]) a[k] = x; if (x > z[k]) z[k] = x; }
      if (centros.size > 500) centros.clear(); centros.set(ref, a.map((v, k) => (v + z[k]) / 2));
    }
    return centros.get(ref);
  }
  const falta = refs => refs.filter(r => { try { archivo(r); return false; } catch { return true; } });

  // etiqueta { texto, punto, normal, lado, alto, prof, modo } en las medidas de la pieza sola: se lleva a su lugar del lote
  const V3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  async function etiquetar(id, m, p) {
    const e = p.etiqueta, t = texto(e.texto, 40); if (!t) throw falla(400, 'Escriba el texto de la etiqueta.');
    if (![e.punto, e.normal, e.lado].every(V3)) throw falla(400, 'Falta el lugar de la etiqueta.');
    const gira = v => [0, 1, 2].map(i => p.m[3 * i] * v[0] + p.m[3 * i + 1] * v[1] + p.m[3 * i + 2] * v[2]), q = gira(e.punto);
    try {
      const r = await pedir('/scene/model/label/', { scene_id: id, model_ids: [m], label: t, position: { x: q[0] + p.p[0] - MEDIA, y: q[1] + p.p[1] - MEDIA, z: q[2] + p.p[2] }, orientation: { z_direction: gira(e.normal), x_direction: gira(e.lado) },
        application_mode: e.modo === 'grabado' ? 'ENGRAVE' : 'EMBOSS', font_size_mm: num(e.alto, 2, 20, 6), depth_mm: num(e.prof, 0.2, 2, 0.5) });
      return (r?.warnings ?? []).map(w => `${texto(p.nombre, 80)}: ${w}`);
    } catch (x) { throw x.codigo === 503 ? x : falla(422, `No se pudo poner la etiqueta en ${texto(p.nombre, 80)}: pruebe con letra más chica o un texto más corto.`); }
  }

  // ---- escena: máquina + material + piezas en su lugar ----
  const borrar = id => pedir('/scene/delete/', { scene_id: id }, { metodo: 'DELETE', ms: 30e3 }).catch(() => {});
  async function armar(d, compacta) {
    const cod = v => { if (!/^[A-Z0-9_-]{2,40}$/.test(String(v))) throw falla(400, 'Material o ajuste desconocido.'); return v; };
    if (!Array.isArray(d.piezas) || !d.piezas.length) throw falla(400, 'No hay piezas en el lote.');
    if (d.piezas.length > MAX_PIEZAS) throw falla(400, `Son demasiadas piezas para un lote (máximo ${MAX_PIEZAS}).`);
    for (const p of d.piezas) { archivo(p.ref); if (p.m && !(p.m.length === 9 && p.p?.length === 3 && [...p.m, ...p.p].every(Number.isFinite))) throw falla(400, 'Posición de pieza mal armada.'); }
    if (!['PILK-1-0', 'FS30-1-0'].includes(d.maquina)) throw falla(400, 'Impresora desconocida.');
    const id = (await pedir('/scene/create/', { machine_type: d.maquina, material_code: cod(d.material), print_setting: cod(d.ajuste), layer_thickness_mm: 0.11 })).scene_id;
    try {
      const avisos = [], de = new Map(), a = new Map();   // id del programa ↔ id de PreForm
      for (const p of d.piezas) {
        const m = (await pedir('/scene/model/import/', { scene_id: id, file: archivo(p.ref), name: texto(p.nombre, 80) || 'pieza', units: 'MILLIMETERS', repair_behavior: 'REPAIR' })).new_models[0].model_id;
        de.set(m, p.id); a.set(p.id, m);
        if (p.m && !(compacta && !p.fija)) {   // al compactar, el lugar anterior de las que se mueven no importa
          const lugar = f => f.catch(e => { throw /out of the build volume/i.test(e.message) ? falla(422, `"${texto(p.nombre, 80)}" se sale de la cámara para este material: muévala hacia adentro o use Compactar.`) : e; });
          // PreForm gira sobre el centro de la pieza y no la deja salir ni un momento: se gira en el medio de la cámara y recién se lleva a su lugar
          const c = centro(p.ref);
          await lugar(pedir('/scene/model/translate/', { scene_id: id, model_ids: [m], position: { x: -c[0], y: -c[1], z: ALTO / 2 - c[2] } }));
          await lugar(pedir('/scene/model/orient/', { scene_id: id, model_ids: [m], orientation: { linear: [p.m.slice(0, 3), p.m.slice(3, 6), p.m.slice(6, 9)] } }));
          await lugar(pedir('/scene/model/translate/', { scene_id: id, model_ids: [m], position: { x: p.p[0] - MEDIA, y: p.p[1] - MEDIA, z: p.p[2] } }));
          if (p.etiqueta && !compacta) avisos.push(...await etiquetar(id, m, p));
        }
      }
      return { id, de, a, avisos };
    } catch (e) { await borrar(id); throw e; }
  }
  const conEscena = async (d, f, compacta) => { const e = await armar(d, compacta); try { return await f(e); } finally { await borrar(e.id); } };
  async function uso(id) {
    const e = await pedir('/scene/get/', { scene_id: id }), u = e.material_usage ?? {};
    return { capas: e.layer_count, masa: u.mass_packing_density, volumen: u.volume_packing_density, polvo: u.total_powder_kg, sinterizado: u.total_sintered_powder_kg };
  }
  // giros de PreForm: primero Z, después X, al final Y (comprobado contra su caja, 2026-12-21)
  const matriz = o => {
    const g = Math.PI / 180, cx = Math.cos(o.x * g), sx = Math.sin(o.x * g), cy = Math.cos(o.y * g), sy = Math.sin(o.y * g), cz = Math.cos(o.z * g), sz = Math.sin(o.z * g);
    return [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx];
  };

  // acomoda las piezas (las "fijas" no se mueven y sirven de obstáculo)
  const compactar = d => conEscena(d, async ({ id, de, a }) => {
    const mover = d.piezas.filter(p => !p.fija).map(p => a.get(p.id)); if (!mover.length) throw falla(400, 'Todas las piezas están fijas.');
    const r = await pedir('/scene/model/auto-pack/', { scene_id: id, model_ids: mover, model_spacing_mm: num(d.sep, 1, 15, 4), distance_from_wall_mm: num(d.pared, 0, 20, 5), on_pack_failure: 'PARK_OUTSIDE_BUILD_VOLUME' }, { ms: 300e3 });
    const fuera = new Set(r.unpacked_model_ids);
    const l = (await pedir('/scene/model/list/', { scene_id: id })).models;
    return { piezas: l.filter(m => de.has(m.id)).map(m => ({ id: de.get(m.id), entra: !fuera.has(m.id), m: matriz(m.orientation), p: [m.position.x + MEDIA, m.position.y + MEDIA, m.position.z] })) };
  }, true);

  async function rapido({ id, de }) {
    const [ch, li, us] = await Promise.all([pedir('/scene/model/validate/interferences/', { scene_id: id }), pedir('/scene/model/validate/in-bounds/', { scene_id: id }), uso(id)]);
    return { choques: ch.model_ids.map(p => p.map(m => de.get(m))), afuera: Object.entries(li.per_model_results).filter(([, v]) => !v.in_bounds).map(([m]) => de.get(m)), uso: us };
  }

  // ---- revisión: lo rápido sale al momento; el tiempo real y las paredes finas tardan minutos y se consultan aparte ----
  const revisiones = new Map();
  async function soltar(k) {
    const r = revisiones.get(k); if (!r) return; revisiones.delete(k);
    for (const o of Object.values(r.ops)) if (!r.hecho[o]) await pedir('/operation/cancel/', { operation_id: o }, { ms: 5e3 }).catch(() => {});
    await borrar(r.esc.id);
  }
  async function revisar(d, quien) {
    for (const [k, r] of revisiones) if (r.quien === quien || Date.now() - r.cuando > 3600e3) await soltar(k);
    const esc = await armar(d), k = randomUUID();
    try {
      const r = await rapido(esc), ops = {};
      ops.tiempo = (await pedir('/scene/calculate-print-time/?async=true', { scene_id: esc.id })).operation_id;
      ops.finas = (await pedir('/scene/model/validate/thin-features/?async=true', { scene_id: esc.id, threshold_mm: num(d.fina, 0.3, 3, 0.6) })).operation_id;
      revisiones.set(k, { esc, ops, quien, cuando: Date.now(), hecho: {}, sale: {} });
      return { ...r, avisos: esc.avisos, revision: k };
    } catch (e) { await borrar(esc.id); throw e; }
  }
  async function avance(k) {
    const r = revisiones.get(k); if (!r) throw falla(404, 'Esa revisión ya no está.');
    const av = {};
    for (const [n, o] of Object.entries(r.ops)) {
      if (r.hecho[o]) { av[n] = 1; continue; }
      const x = await pedir(`/operation/get/?operation_id=${encodeURIComponent(o)}`); av[n] = x.progress ?? 0;
      if (x.status === 'IN_PROGRESS') continue;
      r.hecho[o] = true; av[n] = 1;
      if (x.status !== 'SUCCEEDED') { r.sale[n] = { error: x.result?.error?.message ?? 'PreForm no pudo calcularlo.' }; continue; }
      const s = x.result;
      r.sale[n] = n === 'tiempo' ? { total: s.total_print_time_s, antes: s.preprint_time_s, imprimir: s.printing_time_s, enfriar: s.cool_to_removal_time_s ?? null, ambiente: s.additional_cool_to_room_temp_time_s ?? null }
        : { piezas: Object.entries(s.per_model_results).filter(([, v]) => v.has_thin_walls).map(([m, v]) => ({ id: r.esc.de.get(m), zonas: v.thin_region_count, mm3: v.thin_volume_mm3 })), sinAnalizar: Object.values(s.per_model_results).filter(v => v.status !== 'ANALYZED').length };
    }
    const listo = Object.values(r.ops).every(o => r.hecho[o]), sale = { avance: av, ...r.sale, listo };
    if (listo) await soltar(k);
    return sale;
  }

  const form = d => conEscena(d, async ({ id }) => {
    const f = join(CARPETA, randomUUID() + '.form');
    try { await pedir('/scene/save/', { file: f, scene_ids: [id], project_name: texto(d.nombre, 100) }, { ms: 300e3 }); return readFileSync(f); } finally { rmSync(f, { force: true }); }
  });

  // ---- envío: arma el lote, lo revisa y lo sube a la cola de la Fuse. Tarda minutos: se consulta con "envio" ----
  const envios = new Map(); let enviando = false;
  async function enviar(d, alLlegar) {   // alLlegar(trabajo): cuando la Fuse ya lo tiene
    if (enviando) throw falla(409, 'Ya se está enviando otro lote a la Fuse: espere a que termine.');
    enviando = true;
    let esc = null;
    try {
      const m = (await impresoras()).find(x => x.conectada && (!ip || x.ip === ip)); if (!m) throw falla(422, 'La Fuse no contesta: revise que esté encendida y en la red.');
      if (/fuse 1\+/i.test(m.nombre) !== (d.maquina === 'FS30-1-0')) throw falla(422, `El lote está preparado para otro modelo: la impresora es una ${m.nombre}.`);
      if (m.material && m.material !== d.material) throw falla(422, 'La Fuse tiene cargado otro material que el del lote.');
      esc = await armar(d);
      const r = await rapido(esc);
      const nom = k => `"${texto(d.piezas.find(p => p.id === k)?.nombre, 80)}"`;
      if (r.afuera.length) throw falla(422, `No se envió: ${r.afuera.map(nom).join(', ')} se sale de la cámara.`);
      if (r.choques.length) throw falla(422, `No se envió: para este material PreForm ve muy juntas ${r.choques.slice(0, 4).map(c => c.map(nom).join(' y ')).join('; ')}. Sepárelas o use Compactar.`);
      const op = (await pedir('/scene/print/?async=true', { scene_id: esc.id, printer: m.ip || m.id, job_name: texto(d.nombre, 100) || 'Lote', find_printer_timeout_seconds: 30, print_now: false })).operation_id;
      const k = randomUUID(), e = { avance: 0, listo: false, impresora: m.nombre }; envios.set(k, e);
      if (envios.size > 50) envios.delete(envios.keys().next().value);
      seguir(op, e, esc.id, alLlegar);
      return { envio: k };
    } catch (x) { if (esc) await borrar(esc.id); enviando = false; throw x; }
  }
  async function seguir(op, e, escena, alLlegar) {
    let fallas = 0;
    try {
      for (;;) {
        await new Promise(r => setTimeout(r, 2000));
        let x; try { x = await pedir(`/operation/get/?operation_id=${encodeURIComponent(op)}`, null, { ms: 15e3 }); fallas = 0; } catch (err) { if (++fallas < 5) continue; throw err; }
        e.avance = x.progress ?? e.avance;
        if (x.status === 'IN_PROGRESS') continue;
        if (x.status !== 'SUCCEEDED') throw new Error(x.result?.error?.message ?? 'PreForm no pudo enviarlo.');
        e.trabajo = x.result?.job_id ?? ''; e.avance = 1; await alLlegar?.(e.trabajo)?.catch(err => console.error(new Date().toISOString(), 'fuse (lote enviado)', err.message)); break;
      }
    } catch (err) { e.error = `${err.message} Antes de enviarlo otra vez, mire en la pantalla de la Fuse si el trabajo llegó.`; }
    e.listo = true; enviando = false; await borrar(escena);
  }
  function envio(k) { const e = envios.get(k); if (!e) throw falla(404, 'Ese envío ya no está: mire en la pantalla de la Fuse si llegó.'); return e; }

  // prueba si la etiqueta se puede poner en ese lugar de la pieza (la etiqueta va en el .form; PreForm no la exporta a STL)
  const probarEtiqueta = d => conEscena({ ...d, piezas: [{ id: 'x', ref: d.ref, m: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [MEDIA, MEDIA, 0], etiqueta: d.etiqueta }] }, async ({ avisos }) => ({ avisos }));

  return { estado, subir, falta, compactar, revisar, avance, form, probarEtiqueta, ponerIP, enviar, envio, impresoras, cuidarMotor };
}
