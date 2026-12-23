// Prepara la base de datos (se corre una vez en la PC del servidor; repetirlo no borra nada):
//   cd servidor  y  node instalar.js
// Pide la contraseña del usuario "postgres" (la que se puso al instalar PostgreSQL) para crear la base "plantillas"
// y un usuario propio del programa con una clave al azar; guarda esa clave y la del JWT en %USERPROFILE%\.plantillas-servidor\claves.env
// (fuera de OneDrive y de GitHub). Después
// crea la cuenta de administrador con la contraseña que se escriba (se guarda cifrada con bcrypt, nunca en texto).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { CARPETA, ARCHIVO_ENV, prepararCarpetaClaves, leerEnv, crearPool, RONDAS_BCRYPT, revisarClave, revisarUsuario } from './base.js';

// pregunta en la consola; oculto = no se ve lo que se escribe
let sobra = '';   // lo que llegó de más (al pegar varias líneas juntas)
function preguntar(texto, oculto = false) {
  return new Promise(ok => {
    process.stdout.write(texto);
    const ent = process.stdin; let r = '', listo = false;
    const al = ch => {
      const t = [...ch];
      for (let i = 0; i < t.length; i++) {
        const c = t[i];
        if (c === '\r' || c === '\n') {
          if (c === '\r' && t[i + 1] === '\n') i++;
          sobra = t.slice(i + 1).join('');
          ent.setRawMode?.(false); ent.pause(); ent.off('data', al); process.stdout.write('\n'); listo = true; return ok(r);
        }
        if (c === '\u0003') { process.stdout.write('\nCancelado.\n'); process.exit(1); }
        if (c === '\u007f' || c === '\b') { if (r) { r = r.slice(0, -1); if (!oculto) process.stdout.write('\b \b'); } continue; }
        r += c; process.stdout.write(oculto ? '•' : c);
      }
    };
    ent.setRawMode?.(true); ent.setEncoding('utf8'); ent.on('data', al);
    if (sobra) { const s = sobra; sobra = ''; al(s); }
    if (!listo) ent.resume();
  });
}
const PUERTO_PG = String(process.env.PGPORT || 5432);

console.log('\n== Servidor de plantillas: preparar la base de datos ==\n');
const env = leerEnv();
let cambio = false;
if (!env.PGUSER) {
  const clavePg = await preguntar('Contraseña del usuario "postgres" de PostgreSQL: ', true);
  const raiz = new pg.Client({ host: 'localhost', port: +PUERTO_PG, database: 'postgres', user: 'postgres', password: clavePg });
  try { await raiz.connect(); } catch (e) { console.error('\nNo se pudo entrar a PostgreSQL: ' + e.message); process.exit(1); }
  const claveApp = randomBytes(24).toString('base64url');
  const hay = (await raiz.query("SELECT 1 FROM pg_roles WHERE rolname = 'plantillas_app'")).rowCount;
  await raiz.query(`${hay ? 'ALTER' : 'CREATE'} ROLE plantillas_app WITH LOGIN PASSWORD '${claveApp}'`);
  if (!(await raiz.query("SELECT 1 FROM pg_database WHERE datname = 'plantillas'")).rowCount) await raiz.query('CREATE DATABASE plantillas OWNER plantillas_app');
  await raiz.end();
  Object.assign(env, { PGHOST: 'localhost', PGPORT: PUERTO_PG, PGDATABASE: 'plantillas', PGUSER: 'plantillas_app', PGPASSWORD: claveApp });
  cambio = true;
  console.log('Base "plantillas" y usuario "plantillas_app" listos.');
}
if (!env.JWT_SECRETO) { env.JWT_SECRETO = randomBytes(48).toString('base64url'); cambio = true; }
env.PUERTO ??= '8770';
if (cambio) {
  prepararCarpetaClaves();
  writeFileSync(ARCHIVO_ENV, '# Claves del servidor de plantillas. NO compartir ni subir a GitHub.\n' + Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  console.log('Claves guardadas en ' + ARCHIVO_ENV + ' (fuera de OneDrive)');
}

const pool = crearPool(env);
await pool.query(readFileSync(join(CARPETA, 'esquema.sql'), 'utf8'));
console.log('Tablas, módulos, roles y permisos listos.');

const admins = (await pool.query("SELECT u.usuario FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE r.todo AND u.activo")).rows;
if (admins.length) console.log(`Ya hay administrador: ${admins.map(a => a.usuario).join(', ')}. No se crea otro.`);
else {
  console.log('\nCuenta de administrador');
  let usuario;
  do { usuario = (await preguntar('Usuario [AdministradorLB]: ')).trim() || 'AdministradorLB'; } while (revisarUsuario(usuario) && console.log(revisarUsuario(usuario)) === undefined);
  const nombre = (await preguntar('Nombre para mostrar [Administrador]: ')).trim() || 'Administrador';
  let clave;
  for (;;) {
    clave = await preguntar('Contraseña: ', true);
    const mal = revisarClave(clave); if (mal) { console.log(mal); continue; }
    if (await preguntar('Repita la contraseña: ', true) !== clave) { console.log('No coinciden.'); continue; }
    break;
  }
  const hash = await bcrypt.hash(clave, RONDAS_BCRYPT);
  await pool.query("INSERT INTO usuarios (usuario, nombre, clave_hash, rol_id) SELECT $1, $2, $3, id FROM roles WHERE clave = 'administrador'", [usuario, nombre, hash]);
  await pool.query("INSERT INTO registro (usuario, accion, detalle) VALUES ($1, 'crear administrador', 'desde instalar.js')", [usuario]);
  console.log(`Administrador "${usuario}" creado.`);
}
await pool.end();
console.log('\nListo. Para arrancar el servidor:  node servidor.js   (o doble clic en "Iniciar servidor.cmd")\n');
