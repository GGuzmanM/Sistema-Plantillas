// Conexión a PostgreSQL y lectura de las claves. Las claves van FUERA de OneDrive y de GitHub: en la carpeta del usuario de
// Windows, %USERPROFILE%\.plantillas-servidor\claves.env (OneDrive sincroniza la carpeta del programa).
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';

export const CARPETA = dirname(fileURLToPath(import.meta.url));
export const CARPETA_CLAVES = join(homedir(), '.plantillas-servidor');
export const ARCHIVO_ENV = process.env.PLANTILLAS_CLAVES || join(CARPETA_CLAVES, 'claves.env');   // PLANTILLAS_CLAVES: solo para pruebas
export const prepararCarpetaClaves = () => mkdirSync(dirname(ARCHIVO_ENV), { recursive: true });

export function leerEnv() {
  if (!existsSync(ARCHIVO_ENV)) return {};
  const r = {};
  for (const l of readFileSync(ARCHIVO_ENV, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/); if (m) r[m[1]] = m[2];
  }
  return r;
}

export function crearPool(env = leerEnv()) {
  const pool = new pg.Pool({ host: env.PGHOST || 'localhost', port: +(env.PGPORT || 5432), database: env.PGDATABASE || 'plantillas',
                       user: env.PGUSER, password: env.PGPASSWORD, max: 10 });
  // auditoría 2026-12-21: si PostgreSQL se reinicia, la conexión en espera avisa por aquí; sin nadie que lo escuche se caía
  // el servidor entero. El pool abre otra conexión sola en el próximo pedido.
  pool.on('error', e => console.error(new Date().toISOString(), 'PostgreSQL cortó una conexión:', e.message));
  return pool;
}

export const ACCIONES = ['ver', 'agregar', 'modificar', 'eliminar'];
export const RONDAS_BCRYPT = 12;
// bcrypt solo usa los primeros 72 bytes: más largo se rechaza para que no engañe
export function revisarClave(c) {
  if (typeof c !== 'string' || c.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (Buffer.byteLength(c, 'utf8') > 72) return 'La contraseña es demasiado larga (máximo 72 bytes).';
  return null;
}
export function revisarUsuario(u) {
  if (typeof u !== 'string' || !/^[A-Za-z0-9._-]{3,40}$/.test(u)) return 'El usuario debe tener de 3 a 40 letras, números, punto, guion o guion bajo, sin espacios.';
  return null;
}
