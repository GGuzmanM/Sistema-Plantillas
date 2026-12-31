// Arma un archivo de Excel (.xlsx) de una hoja, sin librerías (2026-12-29, para exportar el historial de la impresora).
// columnas = [{ t: 'Título', ancho, tipo: 'texto' | 'numero' | 'decimal' | 'fecha' | 'duracion' }]; filas = [[valor, …]].
// Fechas en milisegundos (salen en la hora de esta PC) y duraciones en segundos: en Excel quedan como fecha y tiempo de
// verdad, así se pueden ordenar, filtrar y sumar.
const TABLA = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc32 = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };

// zip sin comprimir (Excel lo abre igual)
function zip(archivos) {
  const dec = new TextEncoder(), partes = [], indice = []; let pos = 0;
  for (const [nombre, texto] of archivos) {
    const n = dec.encode(nombre), d = dec.encode(texto), cab = new DataView(new ArrayBuffer(30)), ent = new DataView(new ArrayBuffer(46)), crc = crc32(d);
    cab.setUint32(0, 0x04034b50, true); cab.setUint16(4, 20, true); cab.setUint16(12, 0x21, true);
    cab.setUint32(14, crc, true); cab.setUint32(18, d.length, true); cab.setUint32(22, d.length, true); cab.setUint16(26, n.length, true);
    ent.setUint32(0, 0x02014b50, true); ent.setUint16(4, 20, true); ent.setUint16(6, 20, true); ent.setUint16(14, 0x21, true);
    ent.setUint32(16, crc, true); ent.setUint32(20, d.length, true); ent.setUint32(24, d.length, true); ent.setUint16(28, n.length, true); ent.setUint32(42, pos, true);
    partes.push(cab, n, d); indice.push(ent, n); pos += 30 + n.length + d.length;
  }
  const largo = indice.reduce((s, p) => s + p.byteLength, 0), fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true); fin.setUint32(12, largo, true); fin.setUint32(16, pos, true);
  return new Blob([...partes, ...indice, fin], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const xml = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const letra = i => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
const ESTILO = { texto: 0, numero: 2, decimal: 3, fecha: 4, duracion: 5 };

export function excel(hoja, columnas, filas) {
  const serie = ms => (ms - new Date(ms).getTimezoneOffset() * 60e3) / 86400e3 + 25569;
  const celda = (v, i, f) => {
    if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return '';
    const tipo = columnas[i].tipo ?? 'texto', r = `${letra(i)}${f}`;
    if (tipo === 'texto') return `<c r="${r}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    return `<c r="${r}" s="${ESTILO[tipo]}"><v>${tipo === 'fecha' ? serie(v) : tipo === 'duracion' ? v / 86400 : v}</v></c>`;
  };
  const fin = `${letra(columnas.length - 1)}${filas.length + 1}`, cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', paq = 'http://schemas.openxmlformats.org/package/2006';
  return zip([
    ['[Content_Types].xml', `${cab}<Types xmlns="${paq}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${cab}<Relationships xmlns="${paq}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${cab}<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="${xml(hoja).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${xml(hoja).slice(0, 31)}'!$A$1:$${fin.replace(/(\d+)/, '$$$1')}</definedName></definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${cab}<Relationships xmlns="${paq}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${cab}<styleSheet xmlns="${ns}"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm:ss"/><numFmt numFmtId="165" formatCode="[h]:mm:ss"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0044AB"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${cab}<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.ancho ?? 14}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${columnas.map((c, i) => `<c r="${letra(i)}1" s="1" t="inlineStr"><is><t>${xml(c.t)}</t></is></c>`).join('')}</row>${filas.map((f, j) => `<row r="${j + 2}">${f.map((v, i) => celda(v, i, j + 2)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${fin}"/></worksheet>`],
  ]);
}
