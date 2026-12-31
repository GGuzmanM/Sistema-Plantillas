// Junta app/orden.html con sus módulos y datos en ficha.html + ficha.css, para abrir con doble clic en otra PC.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { posix as P } from 'node:path';
const [RAIZ, SAL] = process.argv.slice(2);
const leer = f => readFileSync(RAIZ + '/' + f, 'utf8').replace(/\r\n/g, '\n');
const html = leer('app/orden.html');
const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'));
const ini = html.indexOf('<script type="module">'), fin = html.indexOf('</script>', ini);
let principal = html.slice(ini + 22, fin);
const mods = new Map(), re = /(from\s*|import\s*\(\s*|import\s+)(['"])(\.{1,2}\/[^'"]+)\2/g;
const nombre = f => 'mod:' + f;
const reescribir = (src, dir) => src.replace(re, (m, a, q, ruta) => { const f = P.normalize(P.join(dir, ruta)); cargar(f); return a + q + nombre(f) + q; });
function cargar(f) { if (mods.has(f)) return; mods.set(f, null); mods.set(f, reescribir(leer(f), P.dirname(f))); }
principal = reescribir(principal, 'app');
const mapa = { imports: Object.fromEntries([...mods].map(([f, s]) => [nombre(f), 'data:text/javascript;base64,' + Buffer.from(s).toString('base64')])) };
const datos = {}; for (const f of ['elementos.json', 'biblioteca.json', 'hormas/guia_tallas.json', 'hormas/crocs_datos.json', 'hormas/chimpunes_datos.json']) datos[f] = JSON.parse(leer('biblioteca/' + f));
const fetchLocal = `// los datos de la biblioteca van dentro de esta página (no hace falta el servidor)
const DATOS = ${JSON.stringify(datos)};
const fetchReal = window.fetch.bind(window);
window.fetch = (u, ...r) => { const m = /biblioteca\\/(.+?)(\\?|$)/.exec(String(u)); return m && DATOS[m[1]] ? Promise.resolve(new Response(JSON.stringify(DATOS[m[1]]), { headers: { 'Content-Type': 'application/json' } })) : fetchReal(u, ...r); };`;
let out = html.slice(0, html.indexOf('<style>')) + '<link rel="stylesheet" href="ficha.css">\n' + html.slice(html.indexOf('</style>') + 8, ini)
  + `<script>\n${fetchLocal}\n</script>\n<script type="importmap">\n${JSON.stringify(mapa)}\n</script>\n<script type="module">` + principal + html.slice(fin);
out = out.replace('<head>', '<head>\n<!-- Copia para llevar a otra PC (generada el ' + new Date().toLocaleDateString('es-PE') + ' desde app/orden.html). Se abre con doble clic; no necesita servidor. -->');
mkdirSync(SAL, { recursive: true });
writeFileSync(SAL + '/ficha.html', out); writeFileSync(SAL + '/ficha.css', css.trim() + '\n');
console.log([...mods.keys()].join(', '), (out.length / 1024).toFixed(0) + ' KB');
