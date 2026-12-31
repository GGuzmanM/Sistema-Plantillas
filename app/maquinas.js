// Máquinas (Ernesto, 2026-11-19, como la "mesa de trabajo" de LutraCAD): varias mesas de trabajo para la fresadora de EVA
// y perfiles de impresora 3D. Se editan en Inicio → Máquinas y se guardan en la carpeta compartida
// (Biblioteca/maquinas.json), así las tres PC ven las mismas. En el diseño solo se elige cuál usar.
//
// Los valores de fábrica de la VX1R salen de los trabajos reales de la máquina (.iso de EdingCNC hechos con LutraCAD:
// S24000, F14400 / F900 / F1800, filas cada 0,5 mm, puntos cada 2 mm, Z 55, contorno a Z 15 y Z 1); la fresa de bola
// de 10 mm la indicó Ernesto.

import { INICIO_FABRICA, FINAL_FABRICA } from '../motor/fresado.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// campos de una mesa de trabajo (fresadora de EVA). g = título de grupo; t = 'si' para casillas
export const CAMPOS_MESA = [
  // 2026-12-03 (Ernesto): etiquetas con los nombres estándar de CAM/CNC; la explicación sencilla queda en la ayuda (?)
  { g: 'Bruto (bloque de EVA)' },
  { k: 'largo', etq: 'Largo (X)', u: 'mm', min: 150, max: 600, paso: 1, def: 350 },
  { k: 'ancho', etq: 'Ancho (Y)', u: 'mm', min: 100, max: 500, paso: 1, def: 260 },
  { k: 'alto', etq: 'Espesor (Z) por defecto', u: 'mm', min: 10, max: 60, paso: 0.5, def: 26, ayuda: 'Alto del bloque de EVA. En cada diseño se puede cambiar por el del bloque que se use.' },
  { g: 'Herramienta' },
  { k: 'diametro', etq: 'Diámetro (fresa de bola)', u: 'mm', min: 2, max: 25, paso: 0.5, def: 10 },
  { k: 'husillo', etq: 'Velocidad del husillo (S)', u: 'rpm', min: 1000, max: 40000, paso: 500, def: 24000, ayuda: 'Giro de la fresa.' },
  { g: 'Avances (F)' },
  { k: 'trasladar', etq: 'Avance de traslado', u: 'mm/min', min: 100, max: 30000, paso: 100, def: 14400, ayuda: 'Movimientos en el aire, a la altura de seguridad.' },
  // 2026-12-04 (Ernesto): los avances de corte vuelven a la mesa; los de Materiales EVA quedan en beta y no se usan.
  // Claves nuevas (fAcabado…) para no tomar los cortar/relieve viejos que pudiera tener una mesa guardada antes del 23/11.
  { k: 'fAcabado', etq: 'Avance de acabado', u: 'mm/min', min: 100, max: 30000, paso: 100, def: 6600, ayuda: 'Feed rate del acabado (la superficie de la plantilla). Aspire usó 14000. Como la VX1R procesa unas 2000 líneas por minuto, subirlo cambia poco el tiempo real.' },
  { k: 'fDesbaste', etq: 'Avance de desbaste', u: 'mm/min', min: 100, max: 30000, paso: 100, def: 1800, ayuda: 'Solo si hay desbaste (Aspire usó 1800).' },
  { k: 'fContorno', etq: 'Avance de contorneado', u: 'mm/min', min: 100, max: 20000, paso: 100, def: 1800, ayuda: 'Al cortar el borde de las plantillas (el "Contorno" de LutraCAD; Aspire usó 1800).' },
  { k: 'fEntrada', etq: 'Avance de entrada', u: 'mm/min', min: 100, max: 20000, paso: 100, def: 1800, ayuda: 'Los primeros mm del acabado de cada plantilla (ver "Longitud de entrada"), mientras la fresa entra en el EVA: el "Lento" de LutraCAD.' },
  // 2026-12-03 (Ernesto, como Aspire): una penetración (plunge) para cada operación
  { k: 'bajar', etq: 'Penetración en el acabado', u: 'mm/min', min: 50, max: 10000, paso: 50, def: 900, ayuda: 'Al bajar en Z para entrar al EVA (plunge) al empezar el acabado.' },
  { k: 'bajarDesbaste', etq: 'Penetración en el desbaste', u: 'mm/min', min: 50, max: 10000, paso: 50, def: 900 },
  { k: 'bajarContorno', etq: 'Penetración en el contorneado', u: 'mm/min', min: 50, max: 10000, paso: 50, def: 900, ayuda: 'Aspire usa 254 (10 pulgadas/min).' },
  { k: 'entradaLenta', etq: 'Longitud de entrada', u: 'mm', min: 0, max: 50, paso: 0.5, def: 3.5, ayuda: 'Primeros mm del acabado de cada plantilla al avance de entrada (más lento), mientras la fresa entra en el bloque. 0 = sin entrada lenta.' },
  // 2026-12-03 (Ernesto: que con la configuración salga un G-code como el de Aspire)
  { g: 'Desbaste' },
  { k: 'desbasteTipo', etq: 'Estrategia de desbaste', t: 'opciones', ops: [['ninguno', 'Ninguno'], ['paralelo', 'Paralelo en una pasada'], ['niveles', 'Por niveles Z']], def: 'ninguno',
    ayuda: 'Ninguno: el acabado en una sola pasada (como LutraCAD). Paralelo en una pasada: filas que siguen la forma dejando el sobreespesor del desbaste (como Aspire). Por niveles Z: capas planas que bajan de a la profundidad por nivel, solo donde queda EVA.' },
  { k: 'desbasteZona', etq: 'Zona', t: 'opciones', ops: [['todo', 'Toda la plantilla'], ['talon', 'Solo la mitad del talón'], ['sobrante', 'Donde sobre más del mínimo']], def: 'todo',
    ayuda: 'Dónde desbasta. Aspire lo hizo solo en la mitad del talón, donde sobra más EVA.' },
  { k: 'desbasteMin', etq: 'Sobrante mínimo', u: 'mm', min: 0.5, max: 40, paso: 0.5, def: 3, ayuda: 'Solo con la zona "Donde sobre más del mínimo": desbasta donde quedan más de estos mm de EVA sobre la plantilla.' },
  { k: 'desbastePaso', etq: 'Paso lateral del desbaste', u: 'mm', min: 0.5, max: 10, paso: 0.5, def: 4 },
  { k: 'desbasteSobre', etq: 'Sobreespesor del desbaste', u: 'mm', min: 0, max: 10, paso: 0.5, def: 2, ayuda: 'Lo que el desbaste deja sobre la plantilla para que lo quite el acabado.' },
  { k: 'desbaste', etq: 'Profundidad por nivel', u: 'mm', min: 0.5, max: 30, paso: 0.5, def: 5, ayuda: 'Stepdown. Solo en "Por niveles Z": cuánto baja cada capa.' },
  { g: 'Acabado' },
  { k: 'acabado', etq: 'Estrategia de acabado', t: 'opciones', ops: [['paralelo', 'Paralelo (raster)'], ['offset', 'Offset (espiral)']], def: 'paralelo',
    ayuda: 'Paralelo: filas rectas (como LutraCAD). Offset: vueltas que siguen el borde de la plantilla, a la misma distancia (como Aspire); deja un acabado más parejo en las paredes.' },
  { k: 'pasoY', etq: 'Paso lateral (stepover)', u: 'mm', min: 0.1, max: 5, paso: 0.1, def: 0.5, ayuda: 'Distancia entre filas o entre vueltas. Más chico = más liso y más lento.' },
  { k: 'sentido', etq: 'Sentido (paralelo)', t: 'opciones', ops: [['zigzag', 'Zigzag'], ['uno', 'Un solo sentido']], def: 'zigzag', ayuda: 'Zigzag: va y vuelve sin levantar. Un solo sentido: siempre corta igual y vuelve por el aire (más parejo, más lento).' },
  { k: 'angulo', etq: 'Ángulo de las filas (paralelo)', u: '°', min: -90, max: 90, paso: 1, def: 0, ayuda: '0 = filas a lo largo de la plantilla; 90 = a lo ancho.' },
  { k: 'ordenOffset', etq: 'Orden (offset)', t: 'opciones', ops: [['afuera', 'Del centro hacia el borde'], ['adentro', 'Del borde hacia el centro']], def: 'afuera', ayuda: 'Aspire empieza en el centro (el punto más hondo del antepié) y termina en el borde.' },
  { k: 'pasoX', etq: 'Distancia máxima entre puntos', u: 'mm', min: 0.2, max: 20, paso: 0.1, def: 2, ayuda: 'Donde la superficie es plana los puntos se separan hasta esta distancia; donde es curva, se juntan para no pasar la tolerancia. Más grande = menos líneas y más rápido en la máquina.' },
  { k: 'sobreespesor', etq: 'Sobreespesor', u: 'mm', min: 0, max: 3, paso: 0.1, def: 0, ayuda: 'Material que queda sobre la plantilla para lijar o pulir (0 = exacto).' },
  { k: 'precision', etq: 'Tolerancia', u: 'mm', min: 0.005, max: 0.5, paso: 0.005, def: 0.03, ayuda: 'Cuánto puede apartarse de la superficie la recta entre dos puntos. Más chico = más exacto y más líneas.' },
  { g: 'Contorneado' },
  { k: 'contorno', etq: 'Hacer el contorneado', t: 'si', def: true },
  { k: 'piel', etq: 'Piel', u: 'mm', min: 0, max: 30, paso: 0.5, def: 1, ayuda: 'Onion skin: EVA que queda sin cortar en el fondo del bloque para que las plantillas no se suelten. La última vuelta del contorno va a esta Z.' },
  { k: 'pasadaContorno', etq: 'Profundidad por vuelta', u: 'mm', min: 0.5, max: 60, paso: 0.5, def: 14, ayuda: 'Stepdown del contorno. Las vueltas van a la piel, a piel + esto, a piel + 2 × esto… mientras queden debajo de la cara del bloque.' },
  { k: 'margenContorno', etq: 'Desfase del contorno', u: 'mm', min: 0, max: 10, paso: 0.5, def: 0, ayuda: 'Offset: cuántos mm más afuera del borde de la plantilla corta la fresa.' },
  { k: 'entradaTipo', etq: 'Entrada (lead-in)', t: 'opciones', ops: [['recta', 'Recta'], ['arco', 'En arco']], def: 'recta', ayuda: 'Recta: baja afuera de la plantilla y entra derecho al contorno. En arco: entra tangente al contorno con un cuarto de círculo (como Aspire).' },
  { k: 'entradaContorno', etq: 'Distancia de entrada (recta)', u: 'mm', min: 1, max: 20, paso: 0.5, def: 3, ayuda: 'Con entrada recta: dónde baja la fresa, estos mm afuera del contorno, en el EVA que sobra.' },
  { k: 'radioEntrada', etq: 'Radio de entrada y salida (arco)', u: 'mm', min: 1, max: 20, paso: 0.5, def: 5 },
  { k: 'salidaArco', etq: 'Salida en arco (lead-out)', t: 'si', def: true },
  { k: 'entraPor', etq: 'Lado de entrada', t: 'opciones', ops: [['punta', 'Dedos (X+)'], ['talon', 'Talón (X−)']], def: 'punta', ayuda: 'Dónde empieza cada vuelta del contorno. Aspire entra por el talón.' },
  { k: 'arcosContorno', etq: 'Arcos G2/G3 en el contorno', t: 'si', def: false, ayuda: 'Las curvas del contorno como arcos en vez de muchas rectas cortas: menos líneas.' },
  { g: 'Alturas y posición' },
  { k: 'separacion', etq: 'Distancia al eje central', u: 'mm', min: 0, max: 60, paso: 0.5, def: 7, ayuda: 'Del borde interno de cada plantilla al centro del bloque.' },
  { k: 'zSeguro', etq: 'Altura de seguridad', u: 'mm', min: 20, max: 150, paso: 1, def: 55, ayuda: 'Z a la que sube la fresa para trasladarse en el aire.' },
  { k: 'aproximacion', etq: 'Altura de aproximación', u: 'mm', min: 0, max: 20, paso: 0.5, def: 0, ayuda: 'Estos mm sobre la cara del bloque: hasta ahí baja en rápido y desde ahí al avance de penetración; los saltos dentro de una operación suben solo hasta aquí. 0 = baja desde la altura de seguridad (como LutraCAD).' },
  { g: 'Origen de la pieza' },
  // como el "Punto cero" de LutraCAD: el lado del bloque donde está el cero; X = a lo largo (talón en X−), Y = a lo ancho
  { k: 'ceroModoX', etq: 'Origen X', t: 'opciones', ops: [['centro', 'Centrado'], ['menos', 'Lado X− (talones)'], ['mas', 'Lado X+ (dedos)']], def: 'centro', ayuda: 'Dónde está X 0 en el bloque: en el centro (como LutraCAD de fábrica) o en uno de sus lados. X va a lo largo de las plantillas.' },
  { k: 'ceroModoY', etq: 'Origen Y', t: 'opciones', ops: [['centro', 'Centrado'], ['menos', 'Lado Y− (pie derecho)'], ['mas', 'Lado Y+ (pie izquierdo)']], def: 'centro' },
  { k: 'ceroModoZ', etq: 'Origen Z', t: 'opciones', ops: [['abajo', 'Abajo (base del bloque)'], ['arriba', 'Arriba (cara del bloque)']], def: 'abajo' },
  { k: 'ceroX', etq: 'Desplazamiento del origen X', u: 'mm', min: -2000, max: 2000, paso: 0.1, def: 0, ayuda: 'Offset: se suma a todas las coordenadas X, después del origen (para un ajuste fino).' },
  { k: 'ceroY', etq: 'Desplazamiento del origen Y', u: 'mm', min: -2000, max: 2000, paso: 0.1, def: 0 },
  { k: 'ceroZ', etq: 'Desplazamiento del origen Z', u: 'mm', min: -500, max: 500, paso: 0.1, def: 0, ayuda: 'Como la "Corrección de desplazamiento en Z" de LutraCAD: se suma a todas las coordenadas Z.' },
  { g: 'Postprocesador (EdingCNC)' },
  { k: 'formato', etq: 'Formato', t: 'opciones', ops: [['eding', 'EdingCNC (como LutraCAD)'], ['compacto', 'Compacto (como Aspire)']], def: 'eding',
    ayuda: 'EdingCNC: cada línea con su G01 y la F en su propia línea. Compacto: G y coordenadas solo cuando cambian, la F en la misma línea (archivo más chico).' },
  { k: 'inicio', etq: 'Encabezado del programa', t: 'texto', filas: 7, max: 1000, def: INICIO_FABRICA, ayuda: 'Va antes del fresado. {nombre} = nombre del trabajo; {S} = velocidad del husillo. De fábrica: G90, G28 (va al origen de máquina), arranca el husillo (M03) y G64.' },
  { k: 'final', etq: 'Pie del programa', t: 'texto', filas: 3, max: 1000, def: FINAL_FABRICA, ayuda: 'Va después de subir a la altura de seguridad. De fábrica: G28 (va al origen de máquina), apaga el husillo (M5) y %.' },
  { k: 'fin', etq: 'Al terminar', t: 'opciones', ops: [['pie', 'Solo el pie del programa'], ['x0y0', 'Volver a X0 Y0']], def: 'pie', ayuda: 'Volver a X0 Y0: antes del pie va en rápido al origen de la pieza (como Aspire).' },
  { k: 'espera', etq: 'Pausa tras arrancar el husillo (G04)', u: 's', min: 0, max: 60, paso: 0.5, def: 0, ayuda: 'Después del encabezado, para que la fresa llegue a su giro antes de moverse. 0 = sin pausa.' },
  { k: 'trasladarG00', etq: 'Traslados en rápido (G00)', t: 'si', def: false, ayuda: 'De fábrica los traslados van con G01 al avance de traslado, como los trabajos de LutraCAD.' },
  { k: 'decimales', etq: 'Decimales de las coordenadas', u: '', min: 1, max: 4, paso: 1, def: 2 },
  { k: 'extension', etq: 'Extensión de archivo', t: 'opciones', ops: [['.iso', '.iso'], ['.nc', '.nc'], ['.tap', '.tap'], ['.cnc', '.cnc'], ['.gcode', '.gcode'], ['.txt', '.txt']], def: '.iso', ayuda: 'Solo cambia el nombre del archivo; el contenido es el mismo.' },
  { k: 'antesContorno', etq: 'Código antes del contorneado', t: 'texto', filas: 3, max: 1000, def: '', ayuda: 'G-code propio antes de cortar los bordes (con la fresa arriba, a la altura de seguridad). Vacío = nada.' },
  { k: 'despuesContorno', etq: 'Código después del contorneado', t: 'texto', filas: 3, max: 1000, def: '', ayuda: 'G-code propio después de cortar los bordes, antes del pie del programa. Vacío = nada.' },
  // 2026-12-03 (pruebas de Ernesto: 56 mil líneas en 30 min y 24 mil en 12 min): la VX1R con EdingCNC procesa unas
  // 2000 líneas por minuto; con tramos cortos eso manda más que la F
  { k: 'lineasMin', etq: 'Velocidad del control', u: 'líneas/min', min: 100, max: 100000, paso: 100, def: 2000, ayuda: 'Cuántas líneas de G-code por minuto alcanza a procesar la máquina (medido en la VX1R: unas 2000). Sirve para calcular el tiempo real.' },
];
// campos de una impresora 3D: el programa avisa si la plantilla no entra en su área
export const CAMPOS_IMPRESORA = [
  { g: 'Área de impresión' },
  { k: 'x', etq: 'Largo (X)', u: 'mm', min: 50, max: 1000, paso: 1, def: 325 },
  { k: 'y', etq: 'Ancho (Y)', u: 'mm', min: 50, max: 1000, paso: 1, def: 320 },
  { k: 'z', etq: 'Alto (Z)', u: 'mm', min: 20, max: 1000, paso: 1, def: 325 },
  { g: 'Notas' },
  { k: 'notas', etq: 'Material, perfil del laminador…', t: 'texto', def: '' },
];
// materiales EVA (Ernesto, 2026-11-21: fresa tres densidades, Relax S20, Protection S40 y Dynamic S50). Cada uno
// lleva sus velocidades; en el diseño se elige el material y esas velocidades reemplazan a las de la mesa. De
// fábrica (punto medio, 2026-11-21): entrada y contorno a 1800 como LutraCAD; relieve 6600 / 6000 / 5400 según la
// dureza (todo a 1800 eran 40 min; LutraCAD 14400). Se afinan en Inicio → Máquinas tras probar cada uno.
export const CAMPOS_MATERIAL = [
  { g: 'Material' },
  { k: 'shore', etq: 'Dureza (Shore A)', u: 'S', min: 5, max: 90, paso: 1, def: 40 },
  // 2026-12-28 (Ernesto): sin avances propios; los pone cada fresadora en sus Ajustes (Avances). Un material guardado
  // con avances viejos los pierde al guardarlo: nunca se usaron en el G-code.
  { g: 'Notas' },
  { k: 'notas', etq: 'Color, proveedor, observaciones…', t: 'texto', def: '' },
];
// materiales de impresión 3D (resinas, Ernesto 2026-11-22): Class TPU, Glam TPU y 3D. Sin velocidades (las pone la
// impresora); la densidad es para el peso aproximado del par
export const CAMPOS_RESINA = [
  { g: 'Material' },
  { k: 'densidad', etq: 'Densidad', u: 'g/cm³', min: 0.1, max: 3, paso: 0.01, def: 1.2, ayuda: 'Del material macizo, para el peso aproximado del par. A confirmar con el material real.' },
  { g: 'Notas' },
  { k: 'notas', etq: 'Color, proveedor, perfil de impresión…', t: 'texto', def: '' },
];
// impresoras de cinta sin fin (BETA, Ernesto 2026-11-23): el perfil con que el programa lamina (motor/cinta.js). De
// fábrica, la PodoTec3D Model 1 con los perfiles de ideaMaker de Ernesto: máquina "PLANTAR3D- 08- OCT25" (1.printer),
// filamento PLANTAR3D TPU F 95A (2.filament; flujo 70 %, confirmado por Ernesto) y lo que hace el perfil de laminado
// (3.bin está cifrado: los valores salen del G-code de referencia "PRUEBA ERNESTO PT2").
export const CAMPOS_CINTA = [
  { g: 'Máquina' },
  { k: 'angulo', etq: 'Ángulo del cabezal', u: '°', min: 15, max: 60, paso: 1, def: 30 },
  { k: 'ancho', etq: 'Ancho de impresión (X)', u: 'mm', min: 50, max: 1000, paso: 1, def: 210 },
  { k: 'alto', etq: 'Alto de impresión', u: 'mm', min: 20, max: 1000, paso: 1, def: 180 },
  { k: 'centroX', etq: 'Centro de las plantillas (X)', u: 'mm', min: 20, max: 500, paso: 0.5, def: 105 },
  { k: 'separacion', etq: 'Separación entre plantillas', u: 'mm', min: 0, max: 100, paso: 1, def: 10, ayuda: 'En la cinta, del talón de una a la punta de la siguiente.' },
  { g: 'Filamento' },
  { k: 'temp', etq: 'Temperatura de la boquilla', u: '°C', min: 150, max: 310, paso: 1, def: 255 },
  { k: 'cama', etq: 'Temperatura de la cinta', u: '°C', min: 0, max: 70, paso: 1, def: 30, ayuda: '0 = no la calienta. En ideaMaker es 30.' },
  { k: 'flujo', etq: 'Flujo (M221)', u: '%', min: 30, max: 150, paso: 1, def: 70 },
  { k: 'filamento', etq: 'Diámetro del filamento', u: 'mm', min: 1, max: 3, paso: 0.05, def: 1.75 },
  { k: 'densidad', etq: 'Densidad', u: 'kg/m³', min: 100, max: 3000, paso: 1, def: 710, ayuda: 'Para el peso en gramos (TPU espumado PLANTAR3D: 710).' },
  { g: 'Capas y líneas' },
  { k: 'paso', etq: 'Avance de cinta por capa', u: 'mm', min: 0.2, max: 2, paso: 0.05, def: 0.9, ayuda: 'Espesor de capa = avance × sen(ángulo): 0,9 mm → 0,45 mm. La primera capa avanza el doble.' },
  { k: 'linea', etq: 'Ancho de línea', u: 'mm', min: 0.3, max: 1.5, paso: 0.01, def: 0.8 },
  { k: 'primera', etq: 'Ancho en la primera capa', u: 'mm', min: 0.3, max: 2, paso: 0.01, def: 0.88 },
  { k: 'paredes', etq: 'Cantidad de paredes', u: '', min: 1, max: 6, paso: 1, def: 2, ayuda: 'Líneas alrededor de cada capa (la exterior y las de adentro). El perfil de ideaMaker usa 2.' },
  // 2026-12-29 (Ernesto: "hagámoslo como ideaMaker"): densidad y flujo del relleno por separado
  { k: 'relleno', etq: 'Densidad del relleno', u: '%', min: 0, max: 100, paso: 1, def: 20, ayuda: 'Qué tan juntas van las líneas del relleno: 0 = sin relleno (solo paredes), 100 = pegadas. Los G-code de ideaMaker llevan 20.' },
  { k: 'flujoRelleno', etq: 'Flujo del relleno', u: '%', min: 10, max: 150, paso: 1, def: 60, ayuda: 'Cuánto plástico lleva cada línea del relleno, aparte del flujo general. En ideaMaker es 60.' },
  { k: 'contornoRelleno', etq: 'Contorno del relleno', t: 'si', def: true, ayuda: 'Una vuelta de relleno pegada a la última pared, antes del patrón, como hace ideaMaker.' },
  // 2026-11-24 (módulo Impresión): giroide y cúbico como en los laminadores; concéntrico = anillos paralelos al borde
  { k: 'tipoRelleno', etq: 'Tipo de relleno', t: 'opciones', ops: [['giroide', 'Giroide'], ['cubico', 'Cúbico'], ['concentrico', 'Concéntrico']], def: 'giroide',
    ayuda: 'Giroide: ondas que se cruzan entre capas (resiste igual en todas las direcciones). Cúbico: tres familias de líneas rectas. Concéntrico: anillos que siguen el borde.' },
  { k: 'costura', etq: 'Costura', t: 'opciones', ops: [['arco', 'Lado del arco'], ['afuera', 'Lado de afuera'], ['cercana', 'La más cercana']], def: 'arco',
    ayuda: 'Dónde empieza y cierra cada vuelta de pared. Lado del arco o de afuera: una sola línea en ese costado. La más cercana: viaja menos, pero deja las marcas repartidas.' },
  { g: 'Velocidades' },
  { k: 'vPrimera', etq: 'Primera capa', u: 'mm/min', min: 60, max: 9000, paso: 10, def: 600 },
  { k: 'vExterior', etq: 'Pared exterior', u: 'mm/min', min: 60, max: 9000, paso: 10, def: 1080, ayuda: 'El TPU espumado se infla menos si va rápido: las líneas salen delgadas y se pegan mal.' },
  { k: 'vInterior', etq: 'Pared interior', u: 'mm/min', min: 60, max: 9000, paso: 10, def: 1170 },
  { k: 'vRelleno', etq: 'Relleno', u: 'mm/min', min: 60, max: 9000, paso: 10, def: 1620 },
  { k: 'tiempoCapa', etq: 'Tiempo mínimo por capa', u: 's', min: 0, max: 60, paso: 1, def: 15, ayuda: 'Las capas más cortas se imprimen más lento, hasta 10 mm/s.' },
  { k: 'vViaje', etq: 'Viaje (sin imprimir)', u: 'mm/min', min: 300, max: 9000, paso: 10, def: 6000 },
  { k: 'vZ', etq: 'Avance de cinta', u: 'mm/min', min: 60, max: 3000, paso: 10, def: 1200 },
  { g: 'Retracción' },
  { k: 'retraccion', etq: 'Retracción', u: 'mm', min: 0, max: 5, paso: 0.05, def: 0.3 },
  { k: 'vRetraer', etq: 'Velocidad al retraer', u: 'mm/min', min: 60, max: 6000, paso: 10, def: 600 },
  { k: 'vVolver', etq: 'Velocidad al volver', u: 'mm/min', min: 60, max: 6000, paso: 10, def: 600 },
  { k: 'limpieza', etq: 'Limpieza al cerrar la pared', u: 'mm', min: 0, max: 5, paso: 0.1, def: 0.4 },
  { g: 'Notas' },
  { k: 'notas', etq: 'Perfil de ideaMaker, observaciones…', t: 'texto', def: '' },
];
// perfil de una impresora de cinta → opciones de gcodeCinta (motor/cinta.js)
export function opcionesCinta(c) {
  return { nombre: c.nombre, angulo: c.angulo, ancho: c.ancho, alto: c.alto, centroX: c.centroX, separacion: c.separacion, temp: c.temp, flujo: c.flujo,
    filamento: c.filamento, densidad: c.densidad, paso: c.paso, linea: c.linea, primera: c.primera, paredes: c.paredes, densidadRelleno: c.relleno / 100, flujoRelleno: (c.flujoRelleno ?? 60) / 100, contornoRelleno: c.contornoRelleno ?? true,
    tipoRelleno: c.tipoRelleno ?? 'giroide', costura: c.costura ?? 'arco',
    retraccion: c.retraccion, limpieza: c.limpieza, cama: c.cama ?? 30, tiempoCapa: c.tiempoCapa ?? 15,
    F: { primera: c.vPrimera, exterior: c.vExterior, interior: c.vInterior, relleno: c.vRelleno, viaje: c.vViaje, z: c.vZ, retraer: c.vRetraer, volver: c.vVolver } };
}
// Ajustes de una impresión (módulo Impresión y 4. Exportar, 2026-11-24): los seis que se cambian al exportar, sacados
// del perfil. La velocidad es la del relleno en mm/s; las paredes guardan la proporción del perfil (1080 / 1170 / 1620).
export const TIPOS_RELLENO = [['giroide', 'Giroide'], ['cubico', 'Cúbico'], ['concentrico', 'Concéntrico']];
export const COSTURAS = [['arco', 'Lado del arco'], ['afuera', 'Lado de afuera'], ['cercana', 'La más cercana']];
export function ajustesDeCinta(c) {
  return { vel: Math.round(c.vRelleno / 60), temp: c.temp, flujo: c.flujo, relleno: c.relleno, flujoR: c.flujoRelleno ?? 60, tipo: c.tipoRelleno ?? 'giroide', paredes: c.paredes, costura: c.costura ?? 'arco' };
}
// límites de los seis (lo que se escribe a mano no rompe el G-code)
export const LIMITES_AJUSTES = { vel: [5, 150], temp: [150, 310], flujo: [30, 150], relleno: [0, 100], flujoR: [10, 150], paredes: [1, 6] };
export function opcionesConAjustes(c, aj) {
  const base = opcionesCinta(c), lim = (k, v) => Math.min(LIMITES_AJUSTES[k][1], Math.max(LIMITES_AJUSTES[k][0], Number.isFinite(+v) ? +v : ajustesDeCinta(c)[k]));
  const f = lim('vel', aj.vel) * 60, r = f / (c.vRelleno || 1800);
  return { ...base, temp: lim('temp', aj.temp), flujo: lim('flujo', aj.flujo), densidadRelleno: lim('relleno', aj.relleno) / 100, flujoRelleno: lim('flujoR', aj.flujoR) / 100, paredes: Math.round(lim('paredes', aj.paredes)),
    tipoRelleno: TIPOS_RELLENO.some(t => t[0] === aj.tipo) ? aj.tipo : base.tipoRelleno,
    costura: COSTURAS.some(t => t[0] === aj.costura) ? aj.costura : base.costura,
    F: { ...base.F, relleno: Math.round(f), exterior: Math.round(c.vExterior * r), interior: Math.round(c.vInterior * r) } };
}
const porDefecto = campos => Object.fromEntries(campos.filter(c => c.k).map(c => [c.k, c.def]));
// las de fábrica: siempre están; si se editan, la versión editada (mismo id) va en maquinas.json
// 2026-12-03 (Ernesto): la segunda copia lo que hizo Aspire en "prueba (3).nc" (12 min y buen acabado en la VX1R):
// pasada previa paralela cada 4 mm en la mitad del talón dejando 2 mm, acabado offset desde el centro cada 1 mm,
// contorno en vueltas con entrada y salida en arco por el talón, bajadas F5000 / F800 / F254, aproximación a 1,5 mm,
// formato compacto, vuelve a X0 Y0 y M30. Bloque de 30 (el arco de esa paciente no entraba en 26). Piel 2 mm (Ernesto,
// 2026-12-04, tras probar la de 5 del técnico), en vueltas de 14: Z 16 y Z 2 con un bloque de 28 o 30.
export const MESAS_FABRICA = [
  { id: 'vx1r_aspire', nombre: 'Sensor Medica VX1R – estilo Aspire', fabrica: true, ...porDefecto(CAMPOS_MESA),
    alto: 30, fAcabado: 14000, bajar: 5000, bajarDesbaste: 800, bajarContorno: 254, entradaLenta: 0,
    desbasteTipo: 'paralelo', desbasteZona: 'talon', desbastePaso: 4, desbasteSobre: 2,
    acabado: 'offset', pasoY: 1, ordenOffset: 'afuera', pasoX: 4,
    piel: 2, pasadaContorno: 14, entradaTipo: 'arco', radioEntrada: 5, salidaArco: true, entraPor: 'talon', arcosContorno: true,
    zSeguro: 50, aproximacion: 1.5,
    formato: 'compacto', inicio: '({nombre})\nG17\nG90\nS{S}M3', final: 'M5\nM30', fin: 'x0y0', trasladarG00: true, decimales: 3, extension: '.nc' },
  // 2026-12-15 (Ernesto: "quiero quedarme con ese nomás"): la primera mesa queda oculta. Sigue en el código para que los
  // diseños y la cola que la tenían elegida no fallen; esos usan la de arriba (estilo Aspire), que es la primera de la lista.
  { id: 'vx1r', nombre: 'Sensor Medica VX1R (EdingCNC)', fabrica: true, oculta: true, ...porDefecto(CAMPOS_MESA) },
];
// mesas guardadas antes del 2026-12-03: el contorno tenía dos Z fijas y el desbaste solo una profundidad
export function migrarMesa(m) {
  if (!m) return m;
  const r = { ...m };
  if (r.desbasteTipo == null) r.desbasteTipo = (+r.desbaste || 0) > 0 ? 'niveles' : 'ninguno';
  if (r.piel == null && r.zContorno2 != null) {
    const z1 = Math.max(+r.zContorno1 || 0, +r.zContorno2 || 0), z2 = Math.min(+r.zContorno1 || 0, +r.zContorno2 || 0);
    r.piel = z2; r.pasadaContorno = Math.max(0.5, z1 - z2);
  }
  return r;
}
// Bambu Lab H2D con los mods oficiales para TPU (Ernesto, 2026-11-21). El TPU va por una sola boquilla: 325 × 320 × 325
// mm (con las dos boquillas el área común es 300 × 320; 350 de ancho solo sumando las dos con el mismo filamento).
export const IMPRESORAS_FABRICA = [{ id: 'impresora', nombre: 'Bambu Lab H2D (TPU)', fabrica: true, ...porDefecto(CAMPOS_IMPRESORA),
  x: 325, y: 320, z: 325, notas: 'TPU con los mods oficiales de Bambu; una sola boquilla (325 × 320 mm)' }];
export const MATERIALES_FABRICA = [
  { id: 'relax', nombre: 'Relax S20', fabrica: true, ...porDefecto(CAMPOS_MATERIAL), shore: 20 },
  { id: 'protection', nombre: 'Protection S40', fabrica: true, ...porDefecto(CAMPOS_MATERIAL), shore: 40 },
  { id: 'dynamic', nombre: 'Dynamic S50', fabrica: true, ...porDefecto(CAMPOS_MATERIAL), shore: 50 },
];
export const CINTAS_FABRICA = [{ id: 'podotec3d', nombre: 'PodoTec3D Model 1 (PLANTAR3D 08-OCT25)', fabrica: true, ...porDefecto(CAMPOS_CINTA),
  notas: 'Boquilla 0,8 mm. Filamento PLANTAR3D TPU F 95A 1,75 mm. Perfiles de ideaMaker: 1.printer, 2.filament, 3.bin.' }];
export const RESINAS_FABRICA = [
  { id: 'class_tpu', nombre: 'Class TPU', fabrica: true, ...porDefecto(CAMPOS_RESINA) },
  { id: 'glam_tpu', nombre: 'Glam TPU', fabrica: true, ...porDefecto(CAMPOS_RESINA) },
  { id: 'resina_3d', nombre: '3D', fabrica: true, ...porDefecto(CAMPOS_RESINA) },
];

// materiales de la plantilla 3/4 (Ernesto, 2026-12-10). Motion es poliamida y se imprime en la Formlabs Fuse 30W
// (impresión 3D, base curva como la resina); el polipropileno se fresa (base plana como el EVA).
// Desde el 21/12 la 3/4 también puede ser de cualquiera de los EVA de la lista (se fresa); esos no se repiten aquí.
export const MATERIALES_34 = [
  { id: 'motion', nombre: 'Motion', producto: 'resina' },
  { id: 'polipropileno', nombre: 'Polipropileno', producto: 'eva_urbana' },
];

// Tipo de calzado del diseño (Ernesto, 2026-12-11): lista fija y "Otro" para escribirlo. Se elige en Plantilla y en
// Inicio (lista de diseños del paciente), es el mismo dato y va en el nombre de los archivos.
export const TIPOS_CALZADO = ['Zapatos', 'Urbanas', 'Deportivas', 'Chimpunes', 'Running', 'Botas', 'Botines', 'Perpedes', 'Crocs',
  'Birkenstock', 'Sandalias', 'Ballerinas', 'Mocasines', 'Tacos'];
export const CALZADO_OTRO = '__otro';
const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// el de la lista que corresponde a un texto (sin importar mayúsculas ni tildes), o null
export function calzadoDeLista(v) {
  const n = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  return TIPOS_CALZADO.find(t => n(t) === n(v)) ?? null;
}
// <option> del desplegable con el valor elegido; un texto que no está en la lista queda en "Otro"
export function opcionesCalzado(v) {
  const enLista = calzadoDeLista(v), otro = !!String(v ?? '').trim() && !enLista;
  return `<option value="">—</option>${TIPOS_CALZADO.map(t => `<option${t === enLista ? ' selected' : ''}>${escH(t)}</option>`).join('')}` +
    `<option value="${CALZADO_OTRO}"${otro ? ' selected' : ''}>Otro…</option>`;
}
// "Otro" (2026-12-11): en lugar del desplegable queda solo la casilla para escribir; si se deja vacía, vuelve la lista
export function verCalzado(sel, inp) {
  const otro = sel.value === CALZADO_OTRO;
  sel.hidden = otro; inp.hidden = !otro;
}
export function vaciarCalzado(sel, inp) {
  inp.value = inp.value.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!inp.value) { sel.value = ''; verCalzado(sel, inp); }
}
// lo que vale el control: lo elegido o, con "Otro", lo escrito
export const valorCalzado = (sel, inp) => (sel.value === CALZADO_OTRO ? inp.value : sel.value).replace(/\s+/g, ' ').trim().slice(0, 60);

// lista completa: las de fábrica (o su versión editada) y las propias
// perfiles de cinta guardados antes del 2026-12-29: su "relleno" 60 era el flujo de ideaMaker puesto como densidad
const migrarCinta = c => c.flujoRelleno == null && c.relleno === 60 ? { ...c, relleno: 20, flujoRelleno: 60 } : c;
export function listaMaquinas(datos) {
  const une = (fab, propias = []) => [...fab.map(f => ({ ...f, ...(propias.find(p => p.id === f.id) ?? {}), fabrica: true })), ...propias.filter(p => !fab.some(f => f.id === p.id))];
  return { mesas: une(MESAS_FABRICA, (datos?.mesas ?? []).map(migrarMesa)).filter(m => !m.oculta), impresoras: une(IMPRESORAS_FABRICA, datos?.impresoras), materiales: une(MATERIALES_FABRICA, datos?.materiales), resinas: une(RESINAS_FABRICA, datos?.resinas), cintas: une(CINTAS_FABRICA, (datos?.cintas ?? []).map(migrarCinta)) };
}
// valores con los límites de cada campo (lo que llegue de un archivo editado a mano no rompe el G-code)
export function limpiarMaquina(m, campos) {
  const r = { id: String(m.id), nombre: String(m.nombre || 'Sin nombre').slice(0, 80) };
  for (const c of campos) if (c.k) {
    if (c.t === 'si') r[c.k] = m[c.k] == null ? c.def : !!m[c.k];
    else if (c.t === 'texto') r[c.k] = String(m[c.k] ?? c.def).slice(0, c.max ?? 400);
    else if (c.t === 'opciones') r[c.k] = c.ops.some(o => o[0] === m[c.k]) ? m[c.k] : c.def;
    else { const v = parseFloat(m[c.k]); r[c.k] = Number.isFinite(v) ? Math.min(Math.max(v, c.min), c.max) : c.def; }
  }
  return r;
}
// opciones de gcodeEVA (motor/fresado.js) a partir de una mesa: la mesa da la máquina, la fresa y todos los avances.
// 2026-12-04 (Ernesto): los avances de Materiales EVA no se usan (el material solo va en el nombre del archivo y en la
// cola de fresado); 2026-12-28 se quitaron de la pantalla: los avances son los de los Ajustes de cada fresadora.
export const MATERIAL_AVANCES_BETA = true;
export function opcionesGcode(mesa0, alto, material = null) {
  const mesa = migrarMesa(mesa0), def = k => CAMPOS_MESA.find(c => c.k === k).def;
  const usarMat = !MATERIAL_AVANCES_BETA && material, F = (k, km) => (usarMat ? material[km] : null) ?? mesa[k] ?? def(k);
  return { radio: mesa.diametro / 2, bloque: { largo: mesa.largo, ancho: mesa.ancho, alto }, husillo: mesa.husillo,
           velocidades: { trasladar: mesa.trasladar, bajar: mesa.bajar, bajarDesbaste: mesa.bajarDesbaste ?? mesa.bajar, bajarContorno: mesa.bajarContorno ?? mesa.bajar,
                          cortar: F('fEntrada', 'cortar'), relieve: F('fAcabado', 'relieve'), contorno: F('fContorno', 'contorno'), desbaste: F('fDesbaste', 'desbaste') },
           entradaLenta: mesa.entradaLenta ?? 3.5, pasoY: mesa.pasoY, pasoX: mesa.pasoX,
           separacion: mesa.separacion, zSeguro: mesa.zSeguro,
           // contorno (2026-12-03): piel y profundidad por vuelta en vez de dos Z fijas
           contorno: mesa.contorno !== false, piel: mesa.piel ?? 1, pasadaContorno: mesa.pasadaContorno ?? 14,
           sobreespesor: mesa.sobreespesor, margenContorno: mesa.margenContorno,
           // 2026-11-27: lo que antes estaba fijo (sin el campo en una mesa guardada antes = valor de fábrica del motor)
           desbaste: mesa.desbaste, precision: mesa.precision, entradaContorno: mesa.entradaContorno,
           // 2026-12-03 (como Aspire): estrategias de desbaste y acabado, entrada en arco, alturas y formato
           desbasteTipo: mesa.desbasteTipo, desbasteZona: mesa.desbasteZona, desbasteMin: mesa.desbasteMin, desbastePaso: mesa.desbastePaso, desbasteSobre: mesa.desbasteSobre,
           acabado: mesa.acabado, sentido: mesa.sentido, angulo: mesa.angulo, ordenOffset: mesa.ordenOffset,
           entradaTipo: mesa.entradaTipo, radioEntrada: mesa.radioEntrada, salidaArco: mesa.salidaArco, entraPor: mesa.entraPor, arcosContorno: mesa.arcosContorno,
           aproximacion: mesa.aproximacion, fin: mesa.fin, formato: mesa.formato, lineasMin: mesa.lineasMin,
           cero: { x: mesa.ceroX ?? 0, y: mesa.ceroY ?? 0, z: mesa.ceroZ ?? 0 }, ceroModo: { x: mesa.ceroModoX, y: mesa.ceroModoY, z: mesa.ceroModoZ },
           antesContorno: mesa.antesContorno, despuesContorno: mesa.despuesContorno,
           inicio: mesa.inicio, final: mesa.final, espera: mesa.espera, trasladarG00: mesa.trasladarG00, decimales: mesa.decimales };
}

// campos agrupados por título: [[título, [campos]], …] (cada grupo es una tarjeta; van en columnas a lo ancho)
const grupos = campos => { const r = []; for (const c of campos) { if (c.g) r.push([c.g, []]); else r.at(-1)?.[1].push(c); } return r; };

// los tres tipos de la pantalla: campos, de fábrica, resumen en la lista y nombre de uno nuevo
const TIPOS = {
  mesas: { titulo: 'Mesas de trabajo (EVA)', campos: CAMPOS_MESA, fabrica: MESAS_FABRICA, nueva: 'Nueva mesa de trabajo', nombre: 'Mesa nueva',
           resumen: x => `${x.largo} × ${x.ancho} mm · fresa ${String(x.diametro).replace('.', ',')} mm · ${x.acabado === 'offset' ? 'offset' : 'paralelo'}` },
  materiales: { titulo: 'Materiales EVA', campos: CAMPOS_MATERIAL, fabrica: MATERIALES_FABRICA, nueva: 'Nuevo material', nombre: 'Material nuevo',
                resumen: x => `Shore ${x.shore}` },
  resinas: { titulo: 'Materiales impresión 3D', campos: CAMPOS_RESINA, fabrica: RESINAS_FABRICA, nueva: 'Nuevo material', nombre: 'Material nuevo',
             resumen: x => `${String(x.densidad).replace('.', ',')} g/cm³` },
  impresoras: { titulo: 'Impresoras 3D', campos: CAMPOS_IMPRESORA, fabrica: IMPRESORAS_FABRICA, nueva: 'Nueva impresora', nombre: 'Impresora nueva',
                resumen: x => `${x.x} × ${x.y} × ${x.z} mm` },
  cintas: { titulo: 'Impresoras de cinta (beta)', campos: CAMPOS_CINTA, fabrica: CINTAS_FABRICA, nueva: 'Nueva impresora de cinta', nombre: 'Impresora de cinta nueva',
            resumen: x => `${x.angulo}° · ${x.temp} °C · ${x.paredes} paredes · relleno ${x.relleno} % (flujo ${x.flujoRelleno ?? 60} %) ${(TIPOS_RELLENO.find(t => t[0] === x.tipoRelleno) ?? TIPOS_RELLENO[0])[1].toLowerCase()}` },
};

// ---- Pantalla Inicio → Máquinas ----
// ctx = { datos() → { mesas, materiales, impresoras } (lo guardado), guardar(datos) }
// opcional (2026-12-16, maqueta de estructura): ctx.tipos = solo esos tipos (p. ej. ['cintas']), ctx.titulo = otro título
export function pintarMaquinas(cuerpo, ctx) {
  const tiposVer = ctx.tipos?.length ? ctx.tipos.filter(t => TIPOS[t]) : Object.keys(TIPOS);
  let tipo = tiposVer[0], elegida = null;
  const campos = () => TIPOS[tipo].campos;
  const pintar = () => {
    const lista = listaMaquinas(ctx.datos())[tipo];
    if (!lista.some(m => m.id === elegida)) elegida = lista[0]?.id ?? null;
    // los campos que no tenía una máquina guardada antes (agregados después) se ven con su valor de fábrica
    const m0 = lista.find(x => x.id === elegida), m = m0 && { ...porDefecto(campos()), ...Object.fromEntries(Object.entries(m0).filter(([, v]) => v != null)) };
    cuerpo.innerHTML = `<div class="inicio-titulo maq-cab"><h2>${esc(ctx.titulo ?? 'Máquinas')}</h2>
        <div class="maq-tipos" role="tablist">
          ${Object.entries(TIPOS).filter(([id]) => tiposVer.includes(id)).map(([id, t]) => `<button data-maq-tipo="${id}" class="${tipo === id ? 'activo' : ''}">${t.titulo}</button>`).join('')}
        </div>
        <p class="maq-intro">Se guardan en la carpeta compartida (las ven las tres PC). En cada diseño se elige cuál usar: la mesa y el material en 3. EVA, la impresora y su material en 3. Imprimir (o el material en Inicio, en los diseños del paciente).</p>
      </div>
      <div class="maq-grilla">
        <div class="maq-lista">
          ${lista.map(x => `<button class="maq-item${x.id === elegida ? ' activo' : ''}" data-maq="${esc(x.id)}"><b>${esc(x.nombre)}</b><span>${TIPOS[tipo].resumen(x)}${x.fabrica ? ' · de fábrica' : ''}</span></button>`).join('')}
          <button class="maq-nueva" id="maqNueva">+ ${TIPOS[tipo].nueva}</button>
        </div>
        ${m ? `<form class="maq-form" id="maqForm" autocomplete="off">
          ${TIPOS[tipo].aviso ? `<p class="maq-beta">${esc(TIPOS[tipo].aviso)}</p>` : ''}
          <label class="maq-nombre">Nombre <input type="text" name="nombre" value="${esc(m.nombre)}" maxlength="80"></label>
          <div class="maq-grupos">${grupos(campos()).map(([titulo, cs]) => `<fieldset class="maq-grupo"><legend>${esc(titulo)}</legend>${cs.map(c => c.t === 'si'
            ? `<label class="maq-si"><input type="checkbox" name="${c.k}"${m[c.k] !== false ? ' checked' : ''}> ${esc(c.etq)}</label>`
            : c.t === 'texto' ? `<label class="maq-campo maq-texto${c.filas ? ' maq-codigo' : ''}"${c.ayuda ? ` title="${esc(c.ayuda)}"` : ''}><span>${esc(c.etq)}${c.ayuda ? ' <i class="maq-ayuda">?</i>' : ''}</span><textarea name="${c.k}" rows="${c.filas ?? 2}" maxlength="${c.max ?? 400}" spellcheck="false">${esc(m[c.k])}</textarea></label>`
            : c.t === 'opciones' ? `<label class="maq-campo"${c.ayuda ? ` title="${esc(c.ayuda)}"` : ''}><span>${esc(c.etq)}${c.ayuda ? ' <i class="maq-ayuda">?</i>' : ''}</span><span class="maq-valor"><select name="${c.k}">${c.ops.map(([v, t]) => `<option value="${v}"${(m[c.k] ?? c.def) === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></span></label>`
            : `<label class="maq-campo"${c.ayuda ? ` title="${esc(c.ayuda)}"` : ''}><span>${esc(c.etq)}${c.ayuda ? ' <i class="maq-ayuda">?</i>' : ''}</span><span class="maq-valor"><input type="number" name="${c.k}" min="${c.min}" max="${c.max}" step="${c.paso}" value="${m[c.k]}"><em>${c.u}</em></span></label>`).join('')}</fieldset>`).join('')}</div>
          <div class="maq-botones">
            <button type="submit" class="primario">Guardar</button>
            <button type="button" id="maqDuplicar">Duplicar</button>
            ${m.fabrica ? '<button type="button" id="maqFabrica" title="Volver a los valores con que viene el programa">Valores de fábrica</button>' : '<button type="button" id="maqBorrar" class="peligro">Eliminar</button>'}
          </div>
          <p class="maq-msg" id="maqMsg"></p>
        </form>` : ''}
      </div>`;
    cuerpo.querySelectorAll('[data-maq-tipo]').forEach(b => b.onclick = () => { tipo = b.dataset.maqTipo; elegida = null; pintar(); });
    cuerpo.querySelectorAll('[data-maq]').forEach(b => b.onclick = () => { elegida = b.dataset.maq; pintar(); });
    const datos = () => { const d = ctx.datos() ?? {}; return { mesas: [...(d.mesas ?? [])], materiales: [...(d.materiales ?? [])], resinas: [...(d.resinas ?? [])], impresoras: [...(d.impresoras ?? [])], cintas: [...(d.cintas ?? [])] }; };
    const poner = async (nueva, aviso) => {
      const d = datos(); d[tipo] = [...d[tipo].filter(x => x.id !== nueva.id), limpiarMaquina(nueva, campos())];
      await ctx.guardar(d); elegida = nueva.id; pintar(); const msg = cuerpo.querySelector('#maqMsg'); if (msg) msg.textContent = aviso;
    };
    cuerpo.querySelector('#maqNueva').onclick = () => poner({ ...porDefecto(campos()), id: tipo.slice(0, 4) + '_' + Date.now().toString(36), nombre: TIPOS[tipo].nombre }, 'Creada con los valores de fábrica: cámbiele el nombre y lo que haga falta, y Guardar.');
    if (!m) return;
    const form = cuerpo.querySelector('#maqForm');
    const leerForm = () => {
      const v = { id: m.id, nombre: form.nombre.value.trim() || m.nombre };
      for (const c of campos()) if (c.k) v[c.k] = c.t === 'si' ? form[c.k].checked : c.t === 'texto' ? form[c.k].value : form[c.k].value;
      return v;
    };
    form.onsubmit = async ev => {
      ev.preventDefault();
      const v = leerForm();
      for (const c of campos()) if (c.k && !c.t) { const x = parseFloat(v[c.k]); if (!Number.isFinite(x) || x < c.min || x > c.max) { cuerpo.querySelector('#maqMsg').textContent = `"${c.etq}" debe estar entre ${c.min} y ${c.max} ${c.u}.`; form[c.k].focus(); return; } }
      if (tipo === 'mesas' && v.contorno && parseFloat(v.piel) >= parseFloat(v.alto)) { cuerpo.querySelector('#maqMsg').textContent = 'La piel del contorno debe ser menor que el espesor del bloque.'; return; }
      await poner(v, 'Guardado.');
    };
    cuerpo.querySelector('#maqDuplicar').onclick = () => poner({ ...leerForm(), id: tipo.slice(0, 4) + '_' + Date.now().toString(36), nombre: (form.nombre.value.trim() || m.nombre) + ' (copia)' }, 'Copia creada.');
    const fab = cuerpo.querySelector('#maqFabrica');
    if (fab) fab.onclick = async () => { const d = datos(); d[tipo] = d[tipo].filter(x => x.id !== m.id); await ctx.guardar(d); pintar(); };
    const borrar = cuerpo.querySelector('#maqBorrar');
    if (borrar) borrar.onclick = async () => {
      if (!confirm(`¿Eliminar "${m.nombre}"? Los diseños que la usaban pasan a la de fábrica.`)) return;
      const d = datos(); d[tipo] = d[tipo].filter(x => x.id !== m.id); await ctx.guardar(d); elegida = null; pintar();
    };
  };
  pintar();
}
