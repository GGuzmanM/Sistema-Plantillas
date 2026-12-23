// Bambu Lab H2D: registro de impresiones (Ernesto, 2026-12-19: "algo que me controle las impresiones para obtener data").
// SOLO ESCUCHA. La impresora cuenta su estado por la red local (MQTT con TLS, puerto 8883, usuario "bblp" y su código de
// acceso); con eso se anota cada impresión en la tabla bambu_impresiones. Lo único que se le manda es "pushall" (pedirle
// que repita su estado completo): no hay ninguna orden de imprimir, pausar ni mover, y sigue conectada a la nube de Bambu.
// Se anota mientras este servidor esté prendido; si una impresión empezó o terminó sin él, queda marcada "aprox".
// Los gramos y las plantillas no vienen en ese estado: se escriben a mano en el Historial.
// Claves (en claves.env, con "Conectar Bambu.cmd"): BAMBU_IP, BAMBU_SERIE, BAMBU_CODIGO.
import tls from 'node:tls';
import net from 'node:net';

// ---- MQTT 3.1.1, lo mínimo para escuchar un tema (QoS 0) ----
const cadena = s => { const b = Buffer.from(s, 'utf8'), l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); };
function paquete(tipo, cuerpo = Buffer.alloc(0)) {
  const largo = []; let n = cuerpo.length;
  do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; largo.push(b); } while (n);
  return Buffer.concat([Buffer.from([tipo, ...largo]), cuerpo]);
}
const MAX_PAQUETE = 4e6;
// escuchar({ ip, serie, codigo, puerto, seguro }, { alMensaje, alConectar, alCortar }) → cerrar()
export function escuchar({ ip, serie, codigo, puerto = 8883, seguro = true }, { alMensaje, alConectar = () => {}, alCortar }) {
  let buf = Buffer.alloc(0), ping = null, fin = false;
  const cortar = motivo => { if (fin) return; fin = true; clearInterval(ping); s.destroy(); alCortar(motivo); };
  // el certificado de la Bambu es propio de la impresora (no lo firma una autoridad conocida): no se puede validar
  const s = seguro ? tls.connect({ host: ip, port: puerto, rejectUnauthorized: false, servername: net.isIP(ip) ? undefined : ip }, entrar) : net.connect({ host: ip, port: puerto }, entrar);
  s.setTimeout(90e3, () => cortar('La Bambu dejó de contestar.'));
  function entrar() {
    s.write(paquete(0x10, Buffer.concat([cadena('MQTT'), Buffer.from([4, 0xC2, 0, 60]), cadena('plantillas-' + Math.random().toString(36).slice(2, 10)), cadena('bblp'), cadena(codigo)])));
    ping = setInterval(() => s.write(paquete(0xC0)), 25e3);
  }
  s.on('error', e => cortar(/ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ENOTFOUND/.test(e.code) ? 'No responde en la red. ¿Está prendida y es esa su IP?' : e.code === 'ECONNREFUSED' ? 'Hay un equipo en esa IP, pero no acepta la conexión de una Bambu.' : `Error de red: ${e.message}`));
  s.on('close', () => cortar('La Bambu cerró la conexión.'));
  s.on('data', d => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length < 2) return;
      let n = 0, m = 1, i = 1, b;
      do { if (i >= buf.length) return; if (i > 4) return cortar('Respuesta rara de la Bambu.'); b = buf[i++]; n += (b & 127) * m; m *= 128; } while (b & 128);
      if (n > MAX_PAQUETE) return cortar('Respuesta demasiado grande de la Bambu.');
      if (buf.length < i + n) return;
      const tipo = buf[0] >> 4, qos = (buf[0] >> 1) & 3, c = buf.subarray(i, i + n); buf = buf.subarray(i + n);
      if (tipo === 2) {
        if (c[1]) return cortar([4, 5].includes(c[1]) ? 'La Bambu no aceptó el código de acceso.' : `La Bambu rechazó la conexión (${c[1]}).`);
        s.write(paquete(0x82, Buffer.concat([Buffer.from([0, 1]), cadena(`device/${serie}/report`), Buffer.from([0])])));
      } else if (tipo === 9) {
        if (c[2] === 0x80) return cortar('La Bambu no aceptó el número de serie.');
        s.write(paquete(0x30, Buffer.concat([cadena(`device/${serie}/request`), Buffer.from(JSON.stringify({ pushing: { sequence_id: '0', command: 'pushall' } }))])));
        alConectar();
      } else if (tipo === 3 && c.length >= 2) {
        const t = 2 + c.readUInt16BE(0) + (qos ? 2 : 0);
        let j; try { j = JSON.parse(c.subarray(t).toString('utf8')); } catch { continue; }
        alMensaje(j);
      }
    }
  });
  return () => { fin = true; clearInterval(ping); s.destroy(); };
}

// los avisos sueltos traen solo lo que cambió, también adentro de "device"
const juntar = (a, b) => { for (const [k, v] of Object.entries(b)) { if (['__proto__', 'constructor', 'prototype'].includes(k)) continue;
  if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) juntar(a[k], v); else a[k] = v; } };
const num = v => (v != null && v !== '' && Number.isFinite(+v) ? +v : null);
const ACTIVOS = new Set(['PREPARE', 'SLICING', 'RUNNING', 'PAUSE']);
const CANCELADA = 0x0300400C;   // print_error cuando la cancela una persona
// la H2D manda las temperaturas juntas en un número: actual + objetivo · 65536
const doble = v => { const n = num(v); return n == null ? null : { actual: n & 0xffff, objetivo: n >>> 16 }; };

export function crearBambu(env, pool, op = {}) {
  const datos = { ip: env.BAMBU_IP || '', serie: (env.BAMBU_SERIE || '').toUpperCase(), codigo: env.BAMBU_CODIGO || '', ...op };
  const lista = !!(datos.ip && datos.serie && datos.codigo);
  let p = {}, conectado = false, completo = false, motivo = lista ? 'Conectando…' : 'Falta conectarla', cerrar = null, abierta = null, primera = true, fila = Promise.resolve();

  async function tablas() {
    await pool.query(`CREATE TABLE IF NOT EXISTS bambu_impresiones (id serial PRIMARY KEY, tarea text NOT NULL, archivo text NOT NULL, inicio timestamptz NOT NULL, fin timestamptz,
      estado text NOT NULL DEFAULT 'en curso', capas integer, plantillas integer, gramos real, error text NOT NULL DEFAULT '', aprox boolean NOT NULL DEFAULT false)`);
    abierta = (await pool.query("SELECT * FROM bambu_impresiones WHERE estado = 'en curso' ORDER BY id DESC LIMIT 1")).rows[0] ?? null;
  }
  const nombre = () => String(p.subtask_name || p.gcode_file || 'sin nombre').split('/').pop().replace(/\.(gcode\.3mf|3mf|gcode)$/i, '').slice(0, 200);
  const clave = () => [p.task_id, p.subtask_id].map(x => String(x ?? '')).find(x => x && x !== '0') ?? nombre();

  async function terminar(estado, aprox = false) {
    await pool.query('UPDATE bambu_impresiones SET estado = $2, fin = now(), capas = coalesce($3, capas), error = $4, aprox = aprox OR $5 WHERE id = $1',
      [abierta.id, estado, num(p.total_layer_num) || null, estado === 'fallida' ? (num(p.print_error) ?? 0).toString(16).toUpperCase().padStart(8, '0') : '', aprox]);
    abierta = null;
  }
  // compara lo que dice la impresora con la impresión anotada. "primera" = recién conectado (lo de antes no se vio)
  async function revisar() {
    const st = String(p.gcode_state ?? '').toUpperCase(); if (!st) return;
    const recien = primera; primera = false;
    if (ACTIVOS.has(st)) {
      if (/auto_cali|calibration/i.test(String(p.gcode_file ?? ''))) return;   // calibraciones de la máquina
      const k = clave();
      if (abierta && abierta.tarea !== k) {
        // el nombre y el número de trabajo pueden llegar un momento después que el "imprimiendo"
        if (Date.now() - +abierta.inicio < 120e3) { abierta.tarea = k; abierta.archivo = nombre(); await pool.query('UPDATE bambu_impresiones SET tarea = $2, archivo = $3 WHERE id = $1', [abierta.id, k, abierta.archivo]); return; }
        await terminar('sin dato', true);
      }
      if (abierta) return;
      const g = num(p.gcode_start_time) * 1000, sabe = g > Date.now() - 5 * 864e5 && g <= Date.now() + 60e3;
      abierta = (await pool.query('INSERT INTO bambu_impresiones (tarea, archivo, inicio, aprox) VALUES ($1, $2, to_timestamp($3), $4) RETURNING *',
        [k, nombre(), (recien && sabe ? g : Date.now()) / 1000, recien && !sabe && st !== 'PREPARE'])).rows[0];
    } else if (abierta) {
      if (recien && abierta.tarea !== clave()) return terminar('sin dato', true);
      if (st === 'FINISH') return terminar('terminada', recien);
      if (st === 'FAILED') { const e = num(p.print_error) ?? 0; return terminar(!e || e === CANCELADA ? 'cancelada' : 'fallida', recien); }
      if (st === 'IDLE') return terminar('sin dato', true);
    }
  }
  function conectar() {
    p = {}; completo = false; primera = true;
    cerrar = escuchar(datos, {
      alMensaje: j => {
        if (!j?.print || typeof j.print !== 'object') return;
        juntar(p, j.print); conectado = true; motivo = '';
        // recién con el estado completo se compara (los avisos sueltos pueden venir sin nombre)
        if (!completo && !(j.print.gcode_state && ('subtask_name' in j.print || 'gcode_file' in j.print))) return;
        completo = true;
        fila = fila.then(revisar).catch(e => console.error('Bambu: no se pudo anotar la impresión:', e.message));
      },
      alCortar: m => { conectado = false; motivo = m; setTimeout(conectar, 15e3); },
    });
  }
  tablas().then(() => { if (lista) conectar(); }).catch(e => { motivo = 'No se pudo preparar el registro: ' + e.message; console.error('Bambu:', e.message); });

  return {
    estado() {
      if (!conectado || !completo) return { conectado: false, configurada: lista, motivo: conectado ? 'Leyendo el estado…' : motivo };
      const st = String(p.gcode_state ?? '').toUpperCase(), imprimiendo = ACTIVOS.has(st), falta = num(p.mc_remaining_time);
      const bq = (p.device?.extruder?.info ?? []).map(x => doble(x.temp)).filter(Boolean), cama = doble(p.device?.bed?.info?.temp);
      return { conectado: true, configurada: true, imprimiendo, pausa: st === 'PAUSE', preparando: st === 'PREPARE' || st === 'SLICING', trabajo: imprimiendo ? nombre() : null, avance: imprimiendo ? num(p.mc_percent) : null,
        capa: num(p.layer_num), capas: num(p.total_layer_num), inicio: abierta ? +abierta.inicio : null, fin: imprimiendo && falta ? Date.now() + falta * 60e3 : null,
        boquillas: bq.length ? bq : num(p.nozzle_temper) != null ? [{ actual: num(p.nozzle_temper), objetivo: num(p.nozzle_target_temper) }] : [],
        cama: cama ?? (num(p.bed_temper) != null ? { actual: num(p.bed_temper), objetivo: num(p.bed_target_temper) } : null) };
    },
    async historial(desde = 0, cuantos = 50) {
      const r = (await pool.query('SELECT * FROM bambu_impresiones ORDER BY inicio DESC, id DESC OFFSET $1 LIMIT $2', [Math.max(0, desde | 0), cuantos])).rows;
      return r.map(x => ({ id: x.id, archivo: x.archivo, inicio: +x.inicio, fin: x.fin ? +x.fin : null, estado: x.estado, plantillas: x.plantillas, gramos: x.gramos, aprox: x.aprox, error: x.error }));
    },
    async resumen(anio) {
      return (await pool.query(`SELECT extract(month FROM inicio)::int AS mes, count(*)::int AS impresiones, count(*) FILTER (WHERE estado = 'terminada')::int AS terminadas,
        count(*) FILTER (WHERE estado IN ('cancelada', 'fallida'))::int AS canceladas, coalesce(sum(extract(epoch FROM fin - inicio)), 0)::int AS segundos, coalesce(sum(gramos), 0)::real AS gramos,
        coalesce(sum(plantillas) FILTER (WHERE estado = 'terminada'), 0)::int AS plantillas, count(plantillas) FILTER (WHERE estado = 'terminada')::int AS contadas
        FROM bambu_impresiones WHERE estado <> 'en curso' AND extract(year FROM inicio) = $1 GROUP BY 1 ORDER BY 1`, [anio])).rows;
    },
    // plantillas o gramos escritos a mano (null = borrar el dato)
    async anotar(id, campo, valor) {
      if (!['plantillas', 'gramos'].includes(campo)) throw Object.assign(new Error('Dato desconocido.'), { codigo: 400 });
      const v = valor === null || valor === '' ? null : +valor;
      if (!Number.isInteger(+id) || (v !== null && !(v >= 0 && v <= (campo === 'plantillas' ? 200 : 20000) && (campo === 'gramos' || Number.isInteger(v))))) throw Object.assign(new Error(campo === 'plantillas' ? 'Escriba un número entero de plantillas (0 a 200).' : 'Escriba los gramos (0 a 20000).'), { codigo: 400 });
      const r = await pool.query(`UPDATE bambu_impresiones SET ${campo} = $2 WHERE id = $1 RETURNING archivo`, [+id, v]);
      if (!r.rowCount) throw Object.assign(new Error('Esa impresión ya no existe.'), { codigo: 404 });
      return r.rows[0].archivo;
    },
    cerrar: () => cerrar?.(),
  };
}
