// Servidor común del programa de plantillas (Ernesto, 2026-12-15): usuarios, roles y permisos.
// Cada PC sigue abriendo el programa en su propio localhost (el navegador solo deja usar la carpeta de OneDrive así);
// el programa le pregunta a este servidor quién entra y qué puede hacer.
//   - Contraseñas cifradas con bcrypt (12 rondas). Sesión con JWT (HS256, 8 h), que se revisa en CADA pedido contra la
//     base: si al usuario se lo da de baja, se le cambia la clave o el rol, su sesión deja de valer en el acto.
//   - 5 intentos fallidos bloquean la cuenta 15 minutos. Solo atiende a la misma PC y a la red de la oficina.
//   - Todo lo de usuarios, roles y permisos lo hace solo el administrador; queda en el registro.
import http from 'node:http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { crearImpresora } from './impresora.js';
import { crearFuse } from './fuse.js';
import { crearMantFuse } from './fuseMant.js';
import { crearAvisosFuse } from './fuseAvisos.js';
import { crearBambu } from './bambu.js';
import { dirname } from 'node:path';
import { leerEnv, crearPool, ACCIONES, RONDAS_BCRYPT, revisarClave, revisarUsuario, ARCHIVO_ENV } from './base.js';

const env = leerEnv();
if (!env.JWT_SECRETO || !env.PGUSER) { console.error(`Falta preparar el servidor: corra "node instalar.js" (no se encontró ${ARCHIVO_ENV}).`); process.exit(1); }
const impresora = crearImpresora(env);   // impresora de cinta (servidor/impresora.js)
const fuse = crearFuse(env, dirname(ARCHIVO_ENV));   // Formlabs Fuse 1+ (servidor/fuse.js)
const pool = crearPool(env), PUERTO = +(env.PUERTO || 8770), HORAS = 8, EMISOR = 'plantillas-lima-blue';
const mantFuse = crearMantFuse(pool, fuse);   // mantenimiento de la Fuse y la Sift (servidor/fuseMant.js)
const avisosFuse = crearAvisosFuse(pool);    // terminó, se detuvo, ya se puede sacar (servidor/fuseAvisos.js)
const bambu = crearBambu(env, pool);     // Bambu Lab H2D: solo escucha y anota (servidor/bambu.js)
const ORIGENES = new Set([8765, 8766, 8768].flatMap(p => [`http://localhost:${p}`, `http://127.0.0.1:${p}`]));
// tablas de la impresora (las crea el servidor si faltan; también están en esquema.sql)
const TAREAS_DEMO = [['Limpiar la boquilla', 'Quitar restos de filamento por fuera y revisar que no gotee.', 50], ['Revisar y limpiar la cinta', 'Limpiar con alcohol isopropílico; revisar tensión y que no tenga cortes.', 100],
  ['Limpiar ventiladores', 'Polvo y restos de filamento en el ventilador de capa y del hotend.', 150], ['Lubricar ejes y revisar correas', 'Grasa ligera en guías; tensión de correas X/Y.', 200], ['Cambiar la boquilla 0,8', 'Revisar desgaste; cambiar si el diámetro ya no es parejo.', 500]];
async function tablasImpresora() {
  await pool.query(`CREATE TABLE IF NOT EXISTS impresora_envios (id serial PRIMARY KEY, cuando timestamptz NOT NULL DEFAULT now(), usuario_id integer, usuario text NOT NULL DEFAULT '',
    archivo text NOT NULL, pacientes text NOT NULL DEFAULT '', disenos text NOT NULL DEFAULT '', segundos integer, gramos real)`);
  // cuántas plantillas iban en cada envío y en cada impresión del historial (2026-12-16)
  await pool.query('ALTER TABLE impresora_envios ADD COLUMN IF NOT EXISTS plantillas integer');
  await pool.query('CREATE TABLE IF NOT EXISTS impresora_conteos (historia_id integer PRIMARY KEY, archivo text NOT NULL, inicio timestamptz, plantillas integer, de text NOT NULL DEFAULT \'\')');
  await pool.query('ALTER TABLE impresora_conteos ADD COLUMN IF NOT EXISTS estado text NOT NULL DEFAULT \'\'');   // 19/12: el total del año solo suma las terminadas
  await pool.query(`CREATE TABLE IF NOT EXISTS impresora_mantenimiento (id serial PRIMARY KEY, tarea text NOT NULL, detalle text NOT NULL DEFAULT '', cada_horas integer NOT NULL,
    ultima_horas real, ultima_fecha timestamptz, usuario text NOT NULL DEFAULT '', orden integer NOT NULL DEFAULT 0)`);
  if (!(await pool.query('SELECT 1 FROM impresora_mantenimiento LIMIT 1')).rowCount)
    for (const [i, [t, d, h]] of TAREAS_DEMO.entries()) await pool.query('INSERT INTO impresora_mantenimiento (tarea, detalle, cada_horas, orden) VALUES ($1, $2, $3, $4)', [t, d, h, i]);
}
tablasImpresora().catch(e => console.error('No se pudieron preparar las tablas de la impresora:', e.message));
// ---- carpeta de cada diseñador (2026-12-19) ----
// Los diseñadores de Inicio son las cuentas activas con rol Diseñador. Cada una tiene su carpeta en Diseños/: se elige
// una vez, con el nombre de la cuenta, y no cambia aunque después se edite el nombre (los diseños siguen en su lugar).
const nombreCarpeta = s => {
  let n = String(s ?? '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(n)) n += '_';
  return n.slice(0, 80);
};
async function asignarCarpeta(id) {
  const x = (await pool.query(SQL_USUARIO + ' WHERE u.id = $1', [id])).rows[0];
  if (!x || x.rol_clave !== 'disenador' || x.carpeta) return;
  const base = nombreCarpeta(x.nombre) || nombreCarpeta(x.usuario);
  const otra = (await pool.query('SELECT 1 FROM usuarios WHERE lower(carpeta) = lower($1) AND id <> $2', [base, id])).rowCount;
  await pool.query('UPDATE usuarios SET carpeta = $2 WHERE id = $1', [id, otra ? `${base} (${x.usuario})` : base]);
}
async function prepararCarpetas() {
  await pool.query("ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS carpeta text NOT NULL DEFAULT ''");
  for (const r of (await pool.query("SELECT u.id FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE r.clave = 'disenador' AND u.carpeta = '' ORDER BY u.id")).rows) await asignarCarpeta(r.id);
}
// ---- cuántas plantillas lleva cada impresión del historial (2026-12-16) ----
// Del envío del programa si salió de acá; si no (ideaMaker directo a Repetier), se cuentan los modelos del G-code
// mientras Repetier lo tenga guardado. El número queda en impresora_conteos (así no importa si después se borra el
// archivo para hacer lugar en la Layerloop). Sin archivo: queda en blanco y no se vuelve a buscar.
const baseArchivo = n => String(n).toLowerCase().replace(/\.(g|gco|gcode)$/, '').trim();
const envioDe = (envios, h) => envios.find(x => baseArchivo(x.archivo) === baseArchivo(h.archivo) && +x.cuando <= h.inicio + 60e3);
async function contarPlantillas(lista, envios, maxDescargas) {
  const ya = new Set((await pool.query('SELECT historia_id FROM impresora_conteos WHERE historia_id = ANY($1)', [lista.map(h => h.id)])).rows.map(r => r.historia_id));
  let bajadas = 0;
  if (ya.size) await pool.query("UPDATE impresora_conteos c SET estado = x.estado FROM unnest($1::int[], $2::text[]) AS x(id, estado) WHERE c.historia_id = x.id AND c.estado = ''", [lista.map(h => h.id), lista.map(h => h.estado)]);
  for (const h of lista) {
    if (!h.id || ya.has(h.id) || h.estado === 'otra') continue;
    let n = envioDe(envios, h)?.plantillas ?? null, de = n ? 'programa' : '';
    if (!n) {
      if (bajadas >= maxDescargas) continue; bajadas++;
      // auditoría 2026-12-21: si falla la lectura (impresora apagada, red) no se anota nada y se prueba la próxima vez; antes
      // quedaba "sin archivo" para siempre
      try { n = await impresora.plantillasDe(h.archivo); } catch { continue; }
      de = n ? 'gcode' : 'sin archivo';
    }
    await pool.query('INSERT INTO impresora_conteos (historia_id, archivo, inicio, plantillas, de, estado) VALUES ($1, $2, to_timestamp($3), $4, $5, $6) ON CONFLICT (historia_id) DO NOTHING',
      [h.id, h.archivo, h.inicio / 1000, n, de, h.estado]);
  }
}
let repasando = false;
async function repasarAnio(anio) {
  if (repasando) return; repasando = true;
  try {
    const envios = (await pool.query("SELECT cuando, archivo, plantillas FROM impresora_envios WHERE cuando > now() - interval '400 days' ORDER BY cuando DESC")).rows;
    for (let desde = 0; desde < 5000; desde += 200) {
      const l = await impresora.historial(desde, 200); if (!l.length) break;
      await contarPlantillas(l.filter(h => new Date(h.inicio).getFullYear() === anio), envios, 30);
      if (l.some(h => new Date(h.inicio).getFullYear() < anio)) break;
    }
  } finally { repasando = false; }
}
impresora.alEvento(e => { if (e.tipo === 'apagada') anotar(null, 'impresora', `al terminar se apagó la impresora (${e.trabajo ?? ''})`, 'servidor'); });
const HASH_FALSO = bcrypt.hashSync('nadie-tiene-esta-clave', RONDAS_BCRYPT);   // misma demora si el usuario no existe

class Falla extends Error { constructor(codigo, msj) { super(msj); this.codigo = codigo; } }
const ipDe = req => String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
// la misma PC o la red de la oficina (10.x, 172.16–31.x, 192.168.x)
const ipPermitida = ip => ip === '127.0.0.1' || ip === '::1' || /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
const anotar = (u, accion, detalle, ip) => pool.query('INSERT INTO registro (usuario_id, usuario, accion, detalle, ip) VALUES ($1, $2, $3, $4, $5)',
  [u?.id ?? null, u?.usuario ?? '', accion, String(detalle ?? '').slice(0, 500), ip ?? '']).catch(() => {});

// ---- permisos ----
async function modulos() { return (await pool.query('SELECT clave, nombre FROM modulos ORDER BY orden')).rows; }
// { modulo: { ver, agregar, modificar, eliminar } } + usuarios (solo el administrador)
async function permisosDe(u) {
  const mods = await modulos(), p = {};
  for (const m of mods) p[m.clave] = Object.fromEntries(ACCIONES.map(a => [a, !!u.todo]));
  if (!u.todo) {
    for (const r of (await pool.query('SELECT modulo, accion FROM rol_permisos WHERE rol_id = $1', [u.rol_id])).rows) if (p[r.modulo]) p[r.modulo][r.accion] = true;
    for (const r of (await pool.query('SELECT modulo, accion, permitido FROM usuario_permisos WHERE usuario_id = $1', [u.id])).rows) if (p[r.modulo]) p[r.modulo][r.accion] = r.permitido;
  }
  p.usuarios = Object.fromEntries(ACCIONES.map(a => [a, !!u.todo]));
  return p;
}
const SQL_USUARIO = `SELECT u.*, r.clave AS rol_clave, r.nombre AS rol_nombre, r.todo FROM usuarios u JOIN roles r ON r.id = u.rol_id`;
async function usuarioDelToken(req) {
  const t = String(req.headers.authorization || '').match(/^Bearer (.+)$/)?.[1];
  if (!t) throw new Falla(401, 'Inicie sesión.');
  let d; try { d = jwt.verify(t, env.JWT_SECRETO, { algorithms: ['HS256'], issuer: EMISOR }); } catch { throw new Falla(401, 'La sesión venció. Vuelva a entrar.'); }
  const u = (await pool.query(SQL_USUARIO + ' WHERE u.id = $1', [d.sub])).rows[0];
  if (!u || !u.activo || u.version_token !== d.ver) throw new Falla(401, 'La sesión ya no vale (se cambió la cuenta). Vuelva a entrar.');
  return u;
}
const publico = u => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol_clave, rolNombre: u.rol_nombre, administrador: !!u.todo,
  activo: u.activo, debeCambiar: u.debe_cambiar, ultimoIngreso: u.ultimo_ingreso, creado: u.creado });
const soloAdmin = u => { if (!u.todo) throw new Falla(403, 'Solo el administrador puede hacer esto.'); };
async function quedaOtroAdmin(sinId) {
  return (await pool.query('SELECT 1 FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE r.todo AND u.activo AND u.id <> $1', [sinId])).rowCount > 0;
}
const limpiarPermisos = lista => (Array.isArray(lista) ? lista : []).filter(x => x && typeof x.modulo === 'string' && ACCIONES.includes(x.accion));

// ---- intentos de entrada por IP (además del bloqueo por cuenta) ----
const intentosIp = new Map();
function frenarIp(ip) {
  const ahora = Date.now(), l = (intentosIp.get(ip) ?? []).filter(t => ahora - t < 10 * 60e3);
  l.push(ahora); intentosIp.set(ip, l);
  if (l.length > 30) throw new Falla(429, 'Demasiados intentos desde esta PC. Espere unos minutos.');
}

// ---- rutas ----
const R = {
  'POST /api/ingresar': async ({ cuerpo, ip }) => {
    frenarIp(ip);
    const nombre = String(cuerpo.usuario ?? '').trim(), clave = String(cuerpo.clave ?? '');
    const u = (await pool.query(SQL_USUARIO + ' WHERE lower(u.usuario) = lower($1)', [nombre])).rows[0];
    const bien = await bcrypt.compare(clave, u?.clave_hash ?? HASH_FALSO);
    const malo = 'Usuario o contraseña incorrectos.';
    if (!u) { await anotar(null, 'ingreso fallido', `usuario "${nombre.slice(0, 40)}" no existe`, ip); throw new Falla(401, malo); }
    if (u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date()) throw new Falla(423, `Cuenta bloqueada por intentos fallidos hasta las ${new Date(u.bloqueado_hasta).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}.`);
    if (!bien) {
      const n = u.intentos + 1, bloquear = n >= 5;
      await pool.query('UPDATE usuarios SET intentos = $2, bloqueado_hasta = $3 WHERE id = $1', [u.id, bloquear ? 0 : n, bloquear ? new Date(Date.now() + 15 * 60e3) : null]);
      await anotar(u, bloquear ? 'cuenta bloqueada' : 'ingreso fallido', `intento ${n}`, ip);
      throw new Falla(401, bloquear ? 'Cuenta bloqueada 15 minutos por 5 intentos fallidos.' : malo);
    }
    if (!u.activo) { await anotar(u, 'ingreso rechazado', 'cuenta dada de baja', ip); throw new Falla(403, 'Esta cuenta está dada de baja. Hable con el administrador.'); }
    await pool.query('UPDATE usuarios SET intentos = 0, bloqueado_hasta = NULL, ultimo_ingreso = now() WHERE id = $1', [u.id]);
    await anotar(u, 'ingreso', '', ip);
    const token = jwt.sign({ sub: u.id, ver: u.version_token, rol: u.rol_clave }, env.JWT_SECRETO, { algorithm: 'HS256', expiresIn: `${HORAS}h`, issuer: EMISOR });
    return { token, vence: Date.now() + HORAS * 3600e3, usuario: publico(u), permisos: await permisosDe(u) };
  },
  // diseñadores de Inicio: cuentas activas con rol Diseñador y su carpeta (2026-12-19)
  'GET /api/disenadores': async ({ u }) => {
    if (!(await permisosDe(u)).pacientes?.ver) throw new Falla(403, 'Su rol no puede ver los pacientes.');
    return (await pool.query(SQL_USUARIO + " WHERE r.clave = 'disenador' AND u.activo AND u.carpeta <> '' ORDER BY u.id")).rows
      .map(x => ({ id: x.id, usuario: x.usuario, nombre: x.nombre || x.usuario, carpeta: x.carpeta }));
  },
  'GET /api/yo': async ({ u }) => ({ usuario: publico(u), permisos: await permisosDe(u) }),
  'POST /api/salir': async ({ u, ip }) => { await anotar(u, 'salida', '', ip); return { ok: true }; },
  'POST /api/cambiar-clave': async ({ u, cuerpo, ip }) => {
    if (!(await bcrypt.compare(String(cuerpo.actual ?? ''), u.clave_hash))) throw new Falla(400, 'La contraseña actual no es correcta.');
    const mal = revisarClave(cuerpo.nueva); if (mal) throw new Falla(400, mal);
    if (cuerpo.nueva === cuerpo.actual) throw new Falla(400, 'La nueva contraseña debe ser distinta de la actual.');
    await pool.query('UPDATE usuarios SET clave_hash = $2, debe_cambiar = false, version_token = version_token + 1, modificado = now() WHERE id = $1', [u.id, await bcrypt.hash(cuerpo.nueva, RONDAS_BCRYPT)]);
    await anotar(u, 'cambió su contraseña', '', ip);
    return { ok: true };   // la sesión anterior deja de valer: el programa vuelve a pedir entrar
  },

  // ---- administración (solo el administrador) ----
  'GET /api/admin': async ({ u }) => {
    soloAdmin(u);
    const usuarios = (await pool.query(SQL_USUARIO + ' ORDER BY lower(u.usuario)')).rows;
    const excep = (await pool.query('SELECT usuario_id, modulo, accion, permitido FROM usuario_permisos')).rows;
    const roles = (await pool.query('SELECT id, clave, nombre, descripcion, sistema, todo, (SELECT count(*)::int FROM usuarios x WHERE x.rol_id = roles.id) AS usuarios FROM roles ORDER BY todo DESC, id')).rows;
    const rp = (await pool.query('SELECT rol_id, modulo, accion FROM rol_permisos')).rows;
    return {
      modulos: await modulos(), acciones: ACCIONES,
      roles: roles.map(r => ({ ...r, permisos: rp.filter(p => p.rol_id === r.id).map(({ modulo, accion }) => ({ modulo, accion })) })),
      usuarios: usuarios.map(x => ({ ...publico(x), rolId: x.rol_id, bloqueado: !!(x.bloqueado_hasta && new Date(x.bloqueado_hasta) > new Date()),
        excepciones: excep.filter(e => e.usuario_id === x.id).map(({ modulo, accion, permitido }) => ({ modulo, accion, permitido })) })),
    };
  },
  'GET /api/admin/registro': async ({ u }) => {
    soloAdmin(u);
    return (await pool.query('SELECT fecha, usuario, accion, detalle, ip FROM registro ORDER BY fecha DESC LIMIT 200')).rows;
  },
  'POST /api/admin/usuarios': async ({ u, cuerpo, ip }) => {
    soloAdmin(u);
    const usuario = String(cuerpo.usuario ?? '').trim(), mal = revisarUsuario(usuario) || revisarClave(cuerpo.clave); if (mal) throw new Falla(400, mal);
    const rol = (await pool.query('SELECT id, nombre FROM roles WHERE id = $1', [cuerpo.rolId])).rows[0]; if (!rol) throw new Falla(400, 'Elija un rol.');
    try {
      const { rows: [n] } = await pool.query('INSERT INTO usuarios (usuario, nombre, clave_hash, rol_id, debe_cambiar) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [usuario, String(cuerpo.nombre ?? '').trim().slice(0, 80), await bcrypt.hash(cuerpo.clave, RONDAS_BCRYPT), rol.id, cuerpo.debeCambiar !== false]);
      await asignarCarpeta(n.id);
      await anotar(u, 'creó usuario', `${usuario} (${rol.nombre})`, ip);
      return { id: n.id };
    } catch (e) { if (e.code === '23505') throw new Falla(409, `Ya existe el usuario "${usuario}".`); throw e; }
  },
  'PATCH /api/admin/usuarios/:id': async ({ u, cuerpo, ip, id }) => {
    soloAdmin(u);
    const x = (await pool.query(SQL_USUARIO + ' WHERE u.id = $1', [id])).rows[0]; if (!x) throw new Falla(404, 'Ese usuario ya no existe.');
    const sets = [], vals = [id], cambios = []; let cortar = false;
    const poner = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
    if (cuerpo.usuario != null && cuerpo.usuario.trim() !== x.usuario) { const m = revisarUsuario(cuerpo.usuario.trim()); if (m) throw new Falla(400, m); poner('usuario', cuerpo.usuario.trim()); cambios.push(`usuario → ${cuerpo.usuario.trim()}`); }
    if (cuerpo.nombre != null) poner('nombre', String(cuerpo.nombre).trim().slice(0, 80));
    if (cuerpo.clave) { const m = revisarClave(cuerpo.clave); if (m) throw new Falla(400, m); poner('clave_hash', await bcrypt.hash(cuerpo.clave, RONDAS_BCRYPT)); poner('debe_cambiar', cuerpo.debeCambiar !== false); poner('intentos', 0); sets.push('bloqueado_hasta = NULL'); cambios.push('contraseña nueva'); cortar = true; }
    if (cuerpo.rolId != null && +cuerpo.rolId !== x.rol_id) {
      const rol = (await pool.query('SELECT id, nombre, todo FROM roles WHERE id = $1', [cuerpo.rolId])).rows[0]; if (!rol) throw new Falla(400, 'Ese rol no existe.');
      if (x.todo && !rol.todo && !(await quedaOtroAdmin(x.id))) throw new Falla(400, 'Es el único administrador: primero haga administrador a otra cuenta.');
      poner('rol_id', rol.id); cambios.push(`rol → ${rol.nombre}`); cortar = true;
    }
    if (cuerpo.activo != null && !!cuerpo.activo !== x.activo) {
      if (!cuerpo.activo && x.id === u.id) throw new Falla(400, 'No puede darse de baja a sí mismo.');
      if (!cuerpo.activo && x.todo && !(await quedaOtroAdmin(x.id))) throw new Falla(400, 'Es el único administrador activo.');
      poner('activo', !!cuerpo.activo); cambios.push(cuerpo.activo ? 'reactivado' : 'dado de baja'); cortar = true;
    }
    if (cuerpo.desbloquear) { poner('intentos', 0); sets.push('bloqueado_hasta = NULL'); cambios.push('desbloqueado'); }
    const cli = await pool.connect();
    try {
      await cli.query('BEGIN');
      if (sets.length) {
        if (cortar) sets.push('version_token = version_token + 1');
        sets.push('modificado = now()');
        try { await cli.query(`UPDATE usuarios SET ${sets.join(', ')} WHERE id = $1`, vals); }
        catch (e) { if (e.code === '23505') throw new Falla(409, `Ya existe el usuario "${cuerpo.usuario}".`); throw e; }
      }
      if (Array.isArray(cuerpo.excepciones)) {
        await cli.query('DELETE FROM usuario_permisos WHERE usuario_id = $1', [id]);
        for (const e of limpiarPermisos(cuerpo.excepciones)) if (typeof e.permitido === 'boolean')
          await cli.query('INSERT INTO usuario_permisos (usuario_id, modulo, accion, permitido) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [id, e.modulo, e.accion, e.permitido]);
        cambios.push('permisos propios');
      }
      await cli.query('COMMIT');
    } catch (e) { await cli.query('ROLLBACK'); throw e; } finally { cli.release(); }
    await asignarCarpeta(id);   // si pasó a ser diseñador
    if (cambios.length) await anotar(u, 'editó usuario', `${x.usuario}: ${cambios.join(', ')}`, ip);
    return { ok: true };
  },
  'DELETE /api/admin/usuarios/:id': async ({ u, ip, id }) => {
    soloAdmin(u);
    const x = (await pool.query(SQL_USUARIO + ' WHERE u.id = $1', [id])).rows[0]; if (!x) throw new Falla(404, 'Ese usuario ya no existe.');
    if (x.id === u.id) throw new Falla(400, 'No puede eliminar su propia cuenta.');
    if (x.todo && !(await quedaOtroAdmin(x.id))) throw new Falla(400, 'Es el único administrador.');
    await pool.query('DELETE FROM usuarios WHERE id = $1', [id]);
    await anotar(u, 'eliminó usuario', x.usuario, ip);
    return { ok: true };
  },
  'POST /api/admin/roles': async ({ u, cuerpo, ip }) => {
    soloAdmin(u);
    const nombre = String(cuerpo.nombre ?? '').trim().slice(0, 40); if (nombre.length < 3) throw new Falla(400, 'Escriba el nombre del rol.');
    const clave = nombre.normalize('NFD').replace(/[^\w]+/g, '_').toLowerCase().replace(/^_|_$/g, '') + '_' + Date.now().toString(36);
    try {
      const { rows: [r] } = await pool.query('INSERT INTO roles (clave, nombre, descripcion) VALUES ($1, $2, $3) RETURNING id', [clave, nombre, String(cuerpo.descripcion ?? '').slice(0, 200)]);
      await anotar(u, 'creó rol', nombre, ip); return { id: r.id };
    } catch (e) { if (e.code === '23505') throw new Falla(409, `Ya existe el rol "${nombre}".`); throw e; }
  },
  'PUT /api/admin/roles/:id': async ({ u, cuerpo, ip, id }) => {
    soloAdmin(u);
    const r = (await pool.query('SELECT * FROM roles WHERE id = $1', [id])).rows[0]; if (!r) throw new Falla(404, 'Ese rol ya no existe.');
    if (r.todo) throw new Falla(400, 'El Administrador tiene siempre todos los permisos.');
    const cli = await pool.connect();
    try {
      await cli.query('BEGIN');
      if (cuerpo.nombre != null || cuerpo.descripcion != null)
        await cli.query('UPDATE roles SET nombre = coalesce($2, nombre), descripcion = coalesce($3, descripcion) WHERE id = $1', [id, cuerpo.nombre?.trim().slice(0, 40) || null, cuerpo.descripcion?.slice(0, 200) ?? null]);
      if (Array.isArray(cuerpo.permisos)) {
        await cli.query('DELETE FROM rol_permisos WHERE rol_id = $1', [id]);
        for (const p of limpiarPermisos(cuerpo.permisos)) await cli.query('INSERT INTO rol_permisos (rol_id, modulo, accion) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [id, p.modulo, p.accion]);
      }
      await cli.query('COMMIT');
    } catch (e) { await cli.query('ROLLBACK'); if (e.code === '23505') throw new Falla(409, 'Ya hay un rol con ese nombre.'); throw e; } finally { cli.release(); }
    await anotar(u, 'editó rol', r.nombre + (Array.isArray(cuerpo.permisos) ? ': permisos' : ''), ip);
    return { ok: true };
  },
  'DELETE /api/admin/roles/:id': async ({ u, ip, id }) => {
    soloAdmin(u);
    const r = (await pool.query('SELECT r.*, (SELECT count(*)::int FROM usuarios x WHERE x.rol_id = r.id) AS n FROM roles r WHERE id = $1', [id])).rows[0];
    if (!r) throw new Falla(404, 'Ese rol ya no existe.');
    if (r.sistema) throw new Falla(400, 'Los roles que trae el programa no se eliminan (puede cambiar sus permisos).');
    if (r.n) throw new Falla(400, `Hay ${r.n} usuario(s) con este rol: cámbielos de rol primero.`);
    await pool.query('DELETE FROM roles WHERE id = $1', [id]);
    await anotar(u, 'eliminó rol', r.nombre, ip);
    return { ok: true };
  },
};
const RUTAS = Object.entries(R).map(([k, f]) => { const [m, p] = k.split(' '); return { m, re: new RegExp('^' + p.replace(':id', '(\\d+)') + '$'), f, libre: k === 'POST /api/ingresar' }; });

function responder(res, codigo, datos, origen) {
  const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (origen) Object.assign(h, { 'Access-Control-Allow-Origin': origen, Vary: 'Origin' });
  res.writeHead(codigo, h); res.end(JSON.stringify(datos));
}
const servidor = http.createServer(async (req, res) => {
  const ip = ipDe(req), origen = req.headers.origin, ok = origen && ORIGENES.has(origen) ? origen : null;
  if (!ipPermitida(ip)) { res.writeHead(403); return res.end(); }
  if (origen && !ok) return responder(res, 403, { error: 'Origen no permitido.' });
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': ok ?? '', 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600', Vary: 'Origin' });
    return res.end();
  }
  let url; try { url = new URL(req.url, 'http://x'); } catch { return responder(res, 400, { error: 'Dirección no válida.' }, ok); }   // una dirección mal escrita no puede cerrar el servidor
  const ruta = RUTAS.find(r => r.m === req.method && r.re.test(url.pathname));
  if (url.pathname === '/api/estado') return responder(res, 200, { ok: true, servidor: 'plantillas', version: 1 }, ok);
  // Impresora de cinta (2026-12-15): ver necesita sesión y "ver" en Impresión; cada orden pide su permiso
  // (agregar, modificar o eliminar en Impresión) y queda en el registro.
  if (url.pathname.startsWith('/api/impresora/')) {
    const cab = ok ? { 'Access-Control-Allow-Origin': ok, Vary: 'Origin' } : {};
    const parte = url.pathname.slice('/api/impresora/'.length);
    try {
      // el video va en una etiqueta <video>, que no manda cabeceras: su token viaja en la dirección
      if (parte === 'video' && !req.headers.authorization && url.searchParams.get('t')) req.headers.authorization = 'Bearer ' + url.searchParams.get('t');
      const u = await usuarioDelToken(req);
      if (u.debe_cambiar) throw new Falla(403, 'Primero cambie su contraseña.');
      const per = (await permisosDe(u)).impresion ?? {};
      if (!per.ver) throw new Falla(403, 'Su rol no puede ver Impresión.');
      // la conexión en vivo dura horas: cada 20 s se revisa que la cuenta siga activa y con permiso
      if (req.method === 'GET' && parte === 'vivo') return impresora.vivo(req, res, cab, async () => { const x = await usuarioDelToken(req); return !x.debe_cambiar && !!(await permisosDe(x)).impresion?.ver; });
      if (req.method === 'GET' && parte === 'foto') return impresora.foto(res, cab);
      if (req.method === 'GET' && parte === 'video') return impresora.video(req, res, cab, url.searchParams.get('e') ?? '');
      if (req.method === 'POST' && parte === 'orden') {
        let t = ''; for await (const c of req) { t += c; if (t.length > 8e3) throw new Falla(413, 'Pedido demasiado grande.'); }
        let c; try { c = JSON.parse(t || '{}'); } catch { throw new Falla(400, 'Pedido mal armado.'); }
        const necesita = impresora.permisoDe(c.orden);
        if (!necesita) throw new Falla(400, 'Orden desconocida.');
        if (!per[necesita]) throw new Falla(403, `Su rol no tiene permiso para ${necesita} en Impresión.`);
        if (c.orden === 'aCola' && c.datos?.iniciar && !per.modificar) throw new Falla(403, 'Su rol puede mandar a la cola, pero no iniciar la impresión.');
        const r = await impresora.ordenar(c.orden, c.datos ?? {});
        await anotar(u, 'impresora', r.texto, ip);
        return responder(res, 200, { ok: true }, ok);
      }
      // todo el historial desde una fecha, para exportarlo a Excel (2026-12-29). No cuenta plantillas nuevas: usa las ya contadas
      if (req.method === 'GET' && parte === 'historial-exportar') {
        const desdeMs = +(url.searchParams.get('desdeMs') || 0), lista = [], vistos = new Set();
        for (let k = 0; k < 100; k++) {
          const l = await impresora.historial(k * 200, 200);
          for (const h of l) if (h.inicio >= desdeMs && !vistos.has(h.id)) { vistos.add(h.id); lista.push(h); }
          if (l.length < 200 || l[l.length - 1].inicio < desdeMs) break;
        }
        const envios = (await pool.query('SELECT cuando, usuario, archivo, pacientes, plantillas FROM impresora_envios ORDER BY cuando DESC')).rows;
        const cont = new Map((await pool.query('SELECT historia_id, plantillas FROM impresora_conteos WHERE historia_id = ANY($1)', [lista.map(h => h.id)])).rows.map(r => [r.historia_id, r.plantillas]));
        for (const h of lista) { const e = envioDe(envios, h); if (e) h.envio = { usuario: e.usuario, pacientes: e.pacientes }; h.plantillas = cont.get(h.id) ?? e?.plantillas ?? null; }
        const reales = await impresora.tiemposReales().catch(() => new Map());   // sin esto queda de principio a fin
        for (const h of lista) h.real = reales.get(Math.floor(h.inicio / 1000)) ?? null;
        await anotar(u, 'impresora', `exportó el historial (${lista.length} impresiones)`, ip);
        return responder(res, 200, { lista }, ok);
      }
      if (req.method === 'GET' && parte === 'historial') {
        const desde = +(url.searchParams.get('desde') || 0), anio = new Date().getFullYear();
        const [lista, resumen] = await Promise.all([impresora.historial(desde, 50), desde ? null : impresora.resumen(anio)]);
        // quién lo mandó desde el programa: el último envío con ese nombre antes de empezar
        const envios = (await pool.query("SELECT cuando, usuario, archivo, pacientes, disenos, plantillas FROM impresora_envios WHERE cuando > now() - interval '400 days' ORDER BY cuando DESC")).rows;
        for (const h of lista) { const e = envioDe(envios, h); if (e) h.envio = { usuario: e.usuario, cuando: +e.cuando, pacientes: e.pacientes }; }
        // plantillas de cada impresión: del envío del programa, o contadas en el G-code que guarda Repetier
        await contarPlantillas(lista, envios, 5);
        const cont = new Map((await pool.query('SELECT historia_id, plantillas FROM impresora_conteos WHERE historia_id = ANY($1)', [lista.map(h => h.id)])).rows.map(r => [r.historia_id, r.plantillas]));
        for (const h of lista) h.plantillas = cont.get(h.id) ?? null;
        let plantillasAnio = null;
        if (!desde) {
          plantillasAnio = (await pool.query("SELECT coalesce(sum(plantillas), 0)::int AS n, count(*)::int AS c FROM impresora_conteos WHERE plantillas > 0 AND estado = 'terminada' AND extract(year FROM inicio) = $1", [anio])).rows[0];
          repasarAnio(anio).catch(() => {});   // las del año que todavía no se contaron, de a poco y sin esperar
        }
        return responder(res, 200, { lista, resumen, anio, plantillasAnio }, ok);
      }
      if (parte === 'mantenimiento') {
        if (req.method === 'POST') {
          if (!per.modificar) throw new Falla(403, 'Su rol no tiene permiso para modificar en Impresión.');
          let t = ''; for await (const c of req) { t += c; if (t.length > 2e3) throw new Falla(413, 'Pedido demasiado grande.'); }
          let id; try { id = +JSON.parse(t || '{}').id; } catch { throw new Falla(400, 'Pedido mal armado.'); }
          if (!Number.isInteger(id)) throw new Falla(400, 'Falta la tarea.');
          const horas = await impresora.horasTotales();
          const r = await pool.query('UPDATE impresora_mantenimiento SET ultima_horas = $1, ultima_fecha = now(), usuario = $2 WHERE id = $3 RETURNING tarea', [horas, u.usuario, id]);
          if (!r.rowCount) throw new Falla(404, 'No existe esa tarea.');
          await anotar(u, 'impresora', `mantenimiento hecho: ${r.rows[0].tarea}`, ip);
          return responder(res, 200, { ok: true }, ok);
        }
        const horas = await impresora.horasTotales().catch(() => null);
        if (horas != null) await pool.query('UPDATE impresora_mantenimiento SET ultima_horas = $1 WHERE ultima_horas IS NULL', [horas]);
        const tareas = (await pool.query('SELECT id, tarea, detalle, cada_horas, ultima_horas, ultima_fecha, usuario FROM impresora_mantenimiento ORDER BY orden, id')).rows;
        return responder(res, 200, { horas, tareas }, ok);
      }
      if (req.method === 'POST' && parte === 'subir') {
        if (!per.agregar) throw new Falla(403, 'Su rol no tiene permiso para agregar en Impresión.');
        const aCola = url.searchParams.get('cola') === '1', iniciar = url.searchParams.get('iniciar') === '1';
        if (iniciar && !per.modificar) throw new Falla(403, 'Su rol puede subir archivos, pero no iniciar la impresión.');
        const partes = []; let n = 0;
        for await (const c of req) { n += c.length; if (n > 300e6) throw new Falla(413, 'El archivo pasa de 300 MB.'); partes.push(c); }
        const nombre = await impresora.subir(url.searchParams.get('nombre'), Buffer.concat(partes), { aCola, iniciar });
        await anotar(u, 'impresora', `subió ${nombre}${aCola ? (iniciar ? ' y lo imprimió' : ' a la cola') : ''}`, ip);
        let meta = {}; try { meta = JSON.parse(url.searchParams.get('meta') || '{}'); } catch { /* sin datos extra */ }
        await pool.query('INSERT INTO impresora_envios (usuario_id, usuario, archivo, pacientes, disenos, segundos, gramos, plantillas) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
          [u.id, u.usuario, nombre, String(meta.pacientes ?? '').slice(0, 500), String(meta.disenos ?? '').slice(0, 500), Number.isFinite(+meta.segundos) ? Math.round(+meta.segundos) : null, Number.isFinite(+meta.gramos) ? +meta.gramos : null,
           Number.isInteger(+meta.plantillas) && +meta.plantillas > 0 ? +meta.plantillas : null]).catch(() => {});
        return responder(res, 200, { ok: true, nombre }, ok);
      }
      throw new Falla(404, 'No existe.');
    } catch (e) {
      if (!(e instanceof Falla) && !e.codigo) console.error(new Date().toISOString(), 'impresora', e.message);
      if (res.headersSent) return res.end();
      return responder(res, e.codigo ?? 502, { error: e.message || 'No se pudo hablar con la impresora.' }, ok);
    }
  }
  // Formlabs Fuse 1 (2026-12-16; motor de PreForm 2026-12-21): ver pide "ver" en Impresión; armar el lote, "agregar".
  if (url.pathname.startsWith('/api/fuse/')) {
    const parte = url.pathname.slice('/api/fuse/'.length), q = url.searchParams;
    const binario = b => { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(ok ? { 'Access-Control-Allow-Origin': ok, Vary: 'Origin' } : {}) }); res.end(b); };
    try {
      const u = await usuarioDelToken(req);
      if (u.debe_cambiar) throw new Falla(403, 'Primero cambie su contraseña.');
      const per = (await permisosDe(u)).impresion ?? {};
      if (!per.ver) throw new Falla(403, 'Su rol no puede ver Impresión.');
      if (req.method === 'GET') {
        if (parte === 'estado') return responder(res, 200, await fuse.estado(), ok);
        if (parte === 'avance') return responder(res, 200, await fuse.avance(q.get('id')), ok);
        if (parte === 'envio') return responder(res, 200, fuse.envio(q.get('id')), ok);
        if (parte === 'mantenimiento') return responder(res, 200, await mantFuse.leer(), ok);
        if (parte === 'avisos') return responder(res, 200, await avisosFuse.leer(), ok);
        throw new Falla(404, 'No existe.');
      }
      if (req.method !== 'POST') throw new Falla(404, 'No existe.');
      if (parte !== 'mantenimiento' && !per.agregar) throw new Falla(403, 'Su rol no tiene permiso para agregar en Impresión.');
      if ((parte === 'ip' || parte === 'mantenimiento') && !per.modificar) throw new Falla(403, 'Su rol no tiene permiso para modificar en Impresión.');
      const partes = []; let n = 0; const tope = parte === 'pieza' ? 80e6 : 1e6;
      for await (const c of req) { n += c.length; if (n > tope) throw new Falla(413, 'El archivo es demasiado grande.'); partes.push(c); }
      const buf = Buffer.concat(partes);
      if (parte === 'pieza') return responder(res, 200, { ref: fuse.subir(buf) }, ok);
      let c; try { c = JSON.parse(buf.toString('utf8') || '{}'); } catch { throw new Falla(400, 'Pedido mal armado.'); }
      if (parte === 'falta') return responder(res, 200, { refs: fuse.falta(Array.isArray(c.refs) ? c.refs.slice(0, 200) : []) }, ok);
      if (parte === 'compactar') return responder(res, 200, await fuse.compactar(c), ok);
      if (parte === 'revisar') return responder(res, 200, await fuse.revisar(c, u.id), ok);
      if (parte === 'etiqueta') return responder(res, 200, await fuse.probarEtiqueta(c), ok);
      if (parte === 'form') return binario(await fuse.form(c));
      if (parte === 'ip') return responder(res, 200, await fuse.ponerIP(c.ip), ok);
      if (parte === 'mantenimiento') { const que = await mantFuse.cambiar(c, u.usuario); await anotar(u, 'fuse', que, req.socket.remoteAddress); return responder(res, 200, await mantFuse.leer(), ok); }
      if (parte === 'enviar') { const r = await fuse.enviar(c, t => avisosFuse.llego(t, c.nombre, u.usuario)); console.log(new Date().toISOString(), 'fuse: envío de', u.usuario); return responder(res, 200, r, ok); }
      throw new Falla(404, 'No existe.');
    } catch (e) {
      const sabido = e instanceof Falla || (e.codigo >= 400 && e.codigo < 600);
      if (!sabido) console.error(new Date().toISOString(), 'fuse', e.message);
      if (res.headersSent) return res.end();
      return responder(res, sabido ? e.codigo : 500, { error: sabido ? e.message : 'Error del servidor (ver la ventana del servidor).' }, ok);
    }
  }
  // Bambu Lab H2D (2026-12-19): estado, historial y datos escritos a mano (plantillas, gramos). Ninguna orden a la impresora.
  if (url.pathname.startsWith('/api/bambu/')) {
    const parte = url.pathname.slice('/api/bambu/'.length);
    try {
      const u = await usuarioDelToken(req);
      if (u.debe_cambiar) throw new Falla(403, 'Primero cambie su contraseña.');
      const per = (await permisosDe(u)).impresion ?? {};
      if (!per.ver) throw new Falla(403, 'Su rol no puede ver Impresión.');
      if (req.method === 'GET' && parte === 'estado') return responder(res, 200, bambu.estado(), ok);
      if (req.method === 'GET' && parte === 'historial') {
        const desde = +(url.searchParams.get('desde') || 0), solo = url.searchParams.get('solo') === 'resumen', anio = new Date().getFullYear();
        return responder(res, 200, { lista: solo ? [] : await bambu.historial(desde, 50), resumen: desde ? null : await bambu.resumen(anio), anio }, ok);
      }
      if (req.method === 'POST' && parte === 'anotar') {
        if (!per.modificar) throw new Falla(403, 'Su rol no tiene permiso para modificar en Impresión.');
        let t = ''; for await (const c of req) { t += c; if (t.length > 2e3) throw new Falla(413, 'Pedido demasiado grande.'); }
        let c; try { c = JSON.parse(t || '{}'); } catch { throw new Falla(400, 'Pedido mal armado.'); }
        const archivo = await bambu.anotar(c.id, c.campo, c.valor ?? null);
        await anotar(u, 'bambu', `${archivo}: ${c.campo} = ${c.valor ?? 'sin dato'}`, ip);
        return responder(res, 200, { ok: true }, ok);
      }
      throw new Falla(404, 'No existe.');
    } catch (e) {
      const sabido = e instanceof Falla || (e.codigo >= 400 && e.codigo < 500);
      if (!sabido) console.error(new Date().toISOString(), 'bambu', e.message);
      return responder(res, sabido ? e.codigo : 500, { error: sabido ? e.message : 'Error del servidor (ver la ventana del servidor).' }, ok);
    }
  }
  if (!ruta) return responder(res, 404, { error: 'No existe.' }, ok);
  try {
    let texto = '';
    for await (const c of req) { texto += c; if (texto.length > 64e3) throw new Falla(413, 'Pedido demasiado grande.'); }
    let cuerpo = {}; if (texto) { try { cuerpo = JSON.parse(texto); } catch { throw new Falla(400, 'Pedido mal armado.'); } }
    const u = ruta.libre ? null : await usuarioDelToken(req);
    // cuenta nueva o con contraseña puesta por el administrador: hasta cambiarla solo puede hacer eso
    if (u?.debe_cambiar && !['/api/cambiar-clave', '/api/yo', '/api/salir'].includes(url.pathname)) throw new Falla(403, 'Primero cambie su contraseña.');
    const id = +(url.pathname.match(ruta.re)[1] ?? 0);
    responder(res, 200, await ruta.f({ u, cuerpo, ip, id }), ok);
  } catch (e) {
    if (!(e instanceof Falla)) console.error(new Date().toISOString(), req.method, url.pathname, e);
    responder(res, e.codigo ?? 500, { error: e instanceof Falla ? e.message : 'Error del servidor (ver la ventana del servidor).' }, ok);
  }
});
await pool.query('SELECT 1').catch(e => { console.error('No se pudo conectar a PostgreSQL: ' + e.message); process.exit(1); });
await prepararCarpetas().catch(e => console.error('No se pudieron preparar las carpetas de los diseñadores:', e.message));
servidor.listen(PUERTO, '0.0.0.0', () => { mantFuse.empezar(avisosFuse); console.log(`Servidor de usuarios y permisos en el puerto ${PUERTO}. Deje esta ventana abierta.`); });
