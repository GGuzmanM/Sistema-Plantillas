// "Conectar Bambu.cmd": pide los tres datos de la H2D, prueba que conteste y los guarda en claves.env (fuera de OneDrive
// y de GitHub). Solo escucha: no le manda ninguna orden a la impresora. (2026-12-19)
import { createInterface } from 'node:readline/promises';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { ARCHIVO_ENV } from './base.js';
import { escuchar } from './bambu.js';

if (!existsSync(ARCHIVO_ENV)) { console.log('Primero hay que preparar el servidor ("Preparar servidor.cmd").'); process.exit(1); }
const rl = createInterface({ input: process.stdin, output: process.stdout });
console.log('\nEstos datos salen en la pantalla de la Bambu: Ajustes > Solo LAN (IP y código de acceso) y Ajustes > Dispositivo (número de serie).');
console.log('NO hace falta activar "Solo LAN": únicamente mire los datos.\n');
const pedir = async (txt, bien, mal) => { for (;;) { const v = (await rl.question(txt)).trim(); if (bien(v)) return v; console.log('  ' + mal); } };
const ip = await pedir('IP de la Bambu: ', v => isIP(v) === 4, 'Tiene que ser como 192.168.0.50');
const serie = (await pedir('Número de serie: ', v => /^[A-Za-z0-9]{10,20}$/.test(v), 'Son 15 letras y números, sin espacios.')).toUpperCase();
const codigo = await pedir('Código de acceso: ', v => /^[A-Za-z0-9]{6,16}$/.test(v), 'Son 8 letras y números, sin espacios.');
console.log('\nProbando…');
const r = await new Promise(ok => {
  const t = setTimeout(() => { cerrar(); ok('Conectó, pero la impresora no contó su estado. Revise el número de serie.'); }, 20e3);
  const cerrar = escuchar({ ip, serie, codigo }, { alMensaje: j => { if (!j?.print) return; clearTimeout(t); cerrar(); ok(null); }, alCortar: m => { clearTimeout(t); ok(m); } });
});
if (r) { console.log('No se pudo: ' + r); const s = await rl.question('¿Guardar los datos igual? (s/n): '); if (!/^s/i.test(s.trim())) { console.log('No se guardó nada.'); process.exit(1); } }
else console.log('La Bambu contestó bien.');
const viejas = readFileSync(ARCHIVO_ENV, 'utf8').split(/\r?\n/).filter(l => !/^\s*BAMBU_(IP|SERIE|CODIGO)\s*=/.test(l)).join('\n').trimEnd();
writeFileSync(ARCHIVO_ENV, `${viejas}\nBAMBU_IP=${ip}\nBAMBU_SERIE=${serie}\nBAMBU_CODIGO=${codigo}\n`);
console.log('Datos guardados. Cierre y vuelva a abrir "Iniciar servidor" para que empiece a anotar.');
rl.close(); process.exit(0);
