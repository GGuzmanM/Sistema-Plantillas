# Reglas: cómo el programa lee la forma de una muestra

Este documento explica, en palabras simples, cómo `motor/muestra.js` encuentra el contorno de una muestra
escaneada (PDF del escáner o PNG con sus dpi). Cada regla dice **por qué existe** y **con qué caso real** se agregó.

**Antes de cambiar la lectura de muestras:**
1. Leer este documento.
2. Probar el cambio con **todos los casos del registro** (al final), no solo con la muestra que falla.
3. Agregar la regla nueva aquí, con su caso y su fecha.

> **Privacidad:** aquí y en el código los casos van con un código (A, B, C…), **nunca con el nombre del paciente**.
> Este archivo se sube a GitHub. La lista de qué archivo es cada caso queda solo en la computadora, en
> `escaneos/referencia/` (esa carpeta no se sube).

---

## 1. Medir la hoja

| Qué | Cómo |
|---|---|
| Escala | PDF del escáner: la resolución de su imagen. PNG: el nombre (`_200dpi`) o el dato guardado en el PNG. Sin escala no se lee: un PNG sin dpi da el aviso "PNG sin los dpi en el nombre". |
| Celdas | La imagen se divide en celdas de **~0,5 mm**. Todo lo que sigue trabaja con celdas, no con píxeles. |
| Color del papel | El gris más común entre los tonos claros. En el escáner de Baro el papel sale **gris (~205)**; en otros, blanco (255). |

## 2. Qué cuenta como tinta

Una celda tiene tinta si **algún** píxel de la celda cumple:

| Tipo | Regla | Para qué |
|---|---|---|
| **color** | saturación > 7 y luminancia < 248 | lapicero azul o rojo, aunque sea tenue |
| **oscura** | luminancia < 150 | lápiz fuerte, lapicero negro, plantilla negra |
| **gris** | luminancia < 205 | lápiz o lapicero gastado |
| **tenue** | luminancia < papel − 20, solo si el papel es blanco (corte > 215) | trazo casi borrado (caso B) |
| **foto** | saturación media de la celda > 28 | foto en color de una plantilla |
| **trama** | solo en imágenes de blanco y negro puro (> 97 % de los píxeles negros o blancos): parte negra de cada zona de ~3 mm entre el 12 y el 85 %, sin franjas de menos de 6 mm; se prueba primero y vale solo si la zona encerrada está llena (> 85 %) | plantilla física escaneada en 1 bit, que sale punteada; separa la plantilla del papel (0 %) y de la sombra negra de la tapa abierta (100 %) (caso H) |

Si más del 5 % de la hoja es "foto", se usa solo el tipo foto.

## 3. Lo que se borra antes de buscar el contorno

| Regla | Qué borra | Por qué |
|---|---|---|
| **Regla de 100 mm** | Una recta oscura de 95–106 mm de largo y menos de 7 mm de ancho, con sus marcas y números | La pone `muestra_a_png.ps1`; si no, se pega al contorno |
| **Rayas del escáner** | Una fila o columna con tinta en más del **60 %** de la hoja y **fina** (1,5 mm más allá ya no hay) | Caso C: una línea a lo ancho de la hoja, a 1 mm del borde, se unía con el talón y hacía "patitas". Una silueta negra grande no se toca porque es gruesa. |
| **Texto en lapicero** (solo tipo tenue) | Bloques de tinta de color fuerte (saturación > 40) que siguen gruesos después de juntarlos 1,5 mm y achicarlos 2 mm; se tapan con 3 mm de margen | Caso C: el nombre escrito casi encima de la punta. Un tramo del contorno **repasado** con lapicero es una línea fina: no se borra. |
| **Motas de polvo** (solo tipo tenue) | Manchitas de hasta 1 mm sin otra tinta a menos de 2 mm | Caso C: el contorno hacía un pico hacia una mota a 4–5 mm del trazo |

Lo tenue se prueba dos veces: primero **sin** texto ni motas y después **completo**. Si el contorno mismo es de
lapicero (caso B), la primera versión queda cortada y gana la completa.

## 4. Cerrar el contorno

1. Se engorda la tinta con un radio que crece de a poco: **0,5 · 1 · 1,5 · 2,5 · 4 · 6 · 8 · 10 · 12 mm**.
2. En cada radio se prueban los tipos en orden: color → oscura → gris → tenue sin texto → tenue completo.
3. Gana el **primer** que encierra una zona:
   - de **8 000 a 60 000 mm²** (tamaño de un pie), y
   - con **más de 2 000 mm² libres** adentro (que no sea solo el trazo engordado).
4. **Media muestra (caso E, 10/12):** después del primero se prueban los 3 radios siguientes con la misma tinta. Lo
   normal es que el interior libre **baje** al agrandar el cierre; si **sube** más de un 10 %, se juntó otra parte
   del mismo pie (un costado muy tenue más allá de una línea dibujada adentro) y gana ese, el de más interior.
5. Se achica lo que se engordó: el borde queda en el trazo.

El radio con que cerró queda como **"cierre"**. Si es de 6 mm o más, o la tinta es gris o tenue, la muestra se marca
como **dudosa** y el programa muestra el aviso amarillo "revise que la línea roja siga la muestra".

## 5. Plantilla negra rellena (caso A)

Si con 0,5–1 mm la zona ya es más del 85 % tinta oscura **real**, la muestra es una **silueta rellena**: una
plantilla de zapato escaneada, toda negra.

- No hay trazo: el borde es el de la mancha (no se mide grosor ni se corre hacia adentro).
- **Sombra del escáner:** al costado queda una sombra gris que baja de a poco hasta el papel (3–4 mm en el arco,
  hasta 15 mm en el talón). Se pelan desde afuera las celdas más claras que el **20 % entre el negro y el papel**,
  hasta 25 mm.
- **Probado y descartado (02/12):** sumar el gris pegado a la silueta (hasta 6 mm) tomó también la sombra y dio
  113 mm de ancho en vez de 102.

## 6. Limpieza del borde

1. Se quitan puntas finas de hasta 2 mm (manchitas o la cola del trazo que sale del contorno).
2. Se tapan muescas de hasta 3 mm de radio (no toca curvas grandes como el arco).
3. Si quedó un pedazo suelto, se queda solo la mancha más grande.
   **Foto (caso F, 10/12):** si la zona recorre un borde de la imagen (más de 50 mm en un lado, o más de 60 mm
   sumando todos), no se lee: es una foto o la muestra quedó cortada. Rozar bordes sí se acepta (caso G: una punta
   tocaba un borde 13 mm; caso I: un talón pegado a la esquina tocaba dos bordes, 26 y 13 mm). Las fotos los
   recorren por cientos de mm.
   **Plantilla pegada al canto de la hoja (caso I, Ernesto: "tiene que seguir la silueta de la horma"):** al tapar
   muescas se llenaba el espacio de 1-2 mm entre la plantilla y el canto, y el borde hacía lomas hasta el canto. En
   foto y trama, a menos de 5 mm del canto solo queda lo que es plantilla (color de la plantilla; en trama, todo lo
   que no es papel blanco). Además en foto y trama también se quitan picos y bultos hacia afuera (§6.6).
   **Canto negro en trama (caso H):** el costado levantado de la plantilla sale negro sólido y la trama lo dejaba
   afuera. El contorno crece hasta 3 mm sobre lo negro que tiene papel blanco de verdad (blanco en 1 mm a la
   redonda) a menos de 3,5 mm; la sombra de la tapa es ancha y no se toma.
   Las fotos JPG ni se intentan: salen en "No se pudieron leer" con el motivo y piden el PDF del escáner.
4. **Huecos del trazo:** donde el borde no tiene tinta a menos de 1,5 mm (el cierre entró redondo), ese tramo se
   cambia por una curva suave que sigue la dirección que traía el trazo. No se aplica en foto ni en relleno.
5. **Talón con varias líneas (10/12; Ernesto: "hay 2 líneas más notorias, pero solo una es la que vale para que siga
   teniendo la forma de una plantilla"):** cuando el doctor repasó el talón quedan dos o tres líneas separadas 1 a
   3 mm, y la de más afuera puede hacer esquina. En el primer 25 % del largo se buscan las otras líneas hacia adentro
   (hasta 5 mm); con la que sigue y con la de más adentro se arma otro talón posible. Se mide el quiebre de cada uno
   (cambio de dirección en 8 mm, sobre el borde suavizado ±2 mm) y gana otra línea solo si quiebra menos del 80 % y
   al menos 8° menos que la de afuera. Si todas quiebran parecido se queda la de afuera. Muestra de ejemplo: la de
   primera de muestras-dificiles (afuera 39°, adentro 27°: toma la de adentro, la redonda). No se aplica en foto ni
   en relleno.
6. **Picos y bultos hacia afuera (caso E, 10/12; Ernesto: "hay que tener más cuidado en estos puntos que deforman la
   forma"):** donde una línea dibujada cruza el borde (el eje que sale por la punta) o una nota toca la línea por
   fuera (la medida escrita al costado), el contorno se salía. En tramos cortos (6, 10 y 14 mm) se arma la curva
   suave que seguiría el borde entre sus extremos; si el borde se sale más de 1,2 mm por fuera, se cambia por la
   curva. Solo si el borde llega derecho a los dos extremos y no se mete adentro (así no ahonda muescas). No se
   aplica en relleno.
7. **Muescas en los extremos (caso D, 10/12):** el talón y la punta de un pie no tienen muescas. En el primer 30 % y
   el último 40 % del largo, cada tramo que se mete más de 3 mm por dentro de la envolvente convexa se cambia por
   una curva suave entre sus dos extremos. El arco va de una zona a la otra y no se toca. No se aplica en relleno.
   **En el talón** (Ernesto, 10/12: la curva suave quedaba abultada, "no es una forma natural"; pidió una forma más
   común): si falta un costado, se arma como el **espejo del otro costado**, respecto de la línea del medio del talón.
   Si el tramo es corto a lo largo (menos de 10 mm, en la punta misma del talón), sigue un círculo ajustado a lo que
   sí está dibujado del talón.

## 7. Orientar y medir

- **Eje largo:** la dirección en que la zona es más larga.
- **Punta:** el extremo más ancho (entre el 10–30 % y el 60–80 % del largo).
- **Lado del pie:** suma de dos pistas. **Arco:** el lado que más se mete en la parte media (35–50 %). **Punta:**
  hacia dónde se corre lo más adelantado, el dedo gordo; pesa el doble. En 13 muestras coincidieron siempre que las
  dos eran claras. Si la suma es muy chica (< 0,08), el lado queda como dudoso.
- **Borde de afuera de la línea (07/12, reemplaza al "centro del trazo" del 17/11):** Ernesto pidió que la muestra
  sea exacta y eligió el borde de afuera de la línea (lo que mide en Acrobat). La zona en celdas de ~0,5 mm queda
  ~0,17 mm por lado más afuera de lo real; se descuenta (`SESGO_CELDA`). El grosor del trazo se mide igual, solo se
  informa. Los bordes "Prolijo" y "Muy prolijo" devuelven el largo y el ancho del trazo (el suavizado encogía 0,2 a
  0,6 mm). Prueba "La muestra es exacta": 3 hormas, lápiz, lapicero y lápiz tenue, a menos de 0,3 mm.
- **Medidas:** largo total; ancho del antepié en el 60–80 % del largo; ancho del talón en el 8–20 %. Desde el 10/12
  los anchos se miden en el **contorno final** y no en la zona: una marca pegada por fuera de la línea inflaba el
  ancho (89,3 mm en el panel con un contorno de 86,9).

## 8. Cómo se muestra en el programa (`app/app.js`, `leerMuestra`)

- El papel se vuelve transparente: el gris más común de lo claro es el papel, y desde 30 por debajo de ese gris ya
  no se ve.
- Además, la imagen se **recorta a la silueta encontrada + 3 mm**, así la hoja de un pie no tapa al otro (caso A).
- Los PDF sin imagen escaneada (por ejemplo, la indicación del doctor) salen en "No se pudieron leer" con su motivo.
- El borde "Prolijo" o "Muy prolijo" (`contornoProlijo`) quita defectos cortos del trazo (doble línea, un pedazo
  que entra o sale) sin cambiar la forma general.

---

## Registro de casos

Cada caso es una muestra real que obligó a una regla. Las copias para probar están en `escaneos/referencia/`
(solo en la computadora; ahí mismo está la lista de qué archivo es cada caso).

| Caso | Fecha | Muestra | Qué fallaba | Regla | Resultado |
|---|---|---|---|---|---|
| **A** | 02/12/2026 | Plantilla de zapato escaneada, toda negra, en papel gris (~205) | No se leía; después la línea roja tomaba la sombra gris del costado (3–4 mm en el arco, ~15 mm en el talón) y la hoja de un pie tapaba al otro | Silueta rellena (§5), pelado de la sombra, recorte de la imagen (§8) | Largo 306,8 · antepié 100,2 · talón 70,7 mm |
| **B** | 07/12/2026 | Lapicero azul casi borrado (~220 sobre papel blanco 255), notas escritas afuera | Tramos del trazo no contaban como tinta; cerraba con 6 mm y la línea entraba con una muesca en el antepié | Tinta tenue (§2) | Cierra con 0,5 mm; antepié 105,2 → 95,3 mm |
| **C** | 07/12/2026 | Lápiz muy tenue, nombre en lapicero pegado a la punta, un tramo repasado con lapicero, polvo, raya del escáner a 1 mm del borde de abajo | "Patitas" en el talón, lazo en la punta y un pico hacia una mota | Rayas del escáner, texto en lapicero, motas (§3) | Largo 298,8 → 289,3 · antepié 98,3 · talón 68,3 mm |

| **D** | 10/12/2026 | Escaneo en blanco y negro puro (1 bit), trazo en puntitos, ~4 cm de línea perdida a un costado del talón, fecha escrita cerca | Cerraba con 12 mm y el borde se metía hasta la fecha: muesca de ~14 mm en el talón | Muescas en los extremos (§6.6) | Talón parejo: el costado que falta es el espejo del otro; largo 292,9 mm |
| **E** | 10/12/2026 | Muestra de bota con el eje y una línea a lo ancho dibujados adentro, costado interno muy tenue (puntitos) | Tomaba media muestra, entre la línea del eje y el costado fuerte (talón 30,6 mm) | Media muestra (§4.4) | Cierra con 4 mm; 283,9 · 91,3 · talón 69,5 mm (sin el pico del eje ni el bulto de la medida escrita, §6.5) |
| **F** | 10/12/2026 | Foto de celular de la hoja sobre la mesa (JPG, sin escala) | El "contorno" salía por el borde de la imagen, con la mesa | Foto (§6.3) y JPG rechazado en la app | Aviso: pida el PDF del escáner |
| **G** | 10/12/2026 | Pie grande con la punta tocando el borde derecho de la hoja | (Control: no debe rechazarse) | Rozar un borde se acepta (§6.3) | 295,0 · 100,4 · talón 61,6 mm (una rayita pegada por fuera ya no suma) |
| **H** | 10/12/2026 | Plantilla física escaneada en blanco y negro puro (fax): sale punteada; tapa del escáner abierta (sombra negra al costado) y el canto de la hoja marcado | Juntaba la plantilla con la sombra ("recorre el borde de la imagen") | Trama (§2) y canto negro (§6.3) | 314,3 · 105,9 · talón 75,1 mm (con el canto negro del talón) |
| **I** | 10/12/2026 | Plantilla física en color sobre fondo gris, talón a 2-3 mm de la esquina de la hoja | Tocaba dos bordes y se rechazaba como foto | Foto: suma de bordes y plantilla pegada al canto (§6.3) | 316,3 · 97,1 · talón 77,8 mm; sin lomas hacia el canto (Ernesto marcó dos) |

Muestras de PDF armados con ReportLab (no salen del escáner): la imagen viene en ASCII85 + Flate y a 100 dpi;
desde el 10/12 se leen (`motor/pdf.js`, `deASCII85`).

Las de los casos D a G y otras 6 que se leen bien están en `escaneos/muestras-dificiles/` (solo en la computadora).

**Prueba sintética en `pruebas/pruebas.js`:** "Muestra como silueta rellena" (silueta negra de 270 mm con texto
blanco; espera tipo relleno, largo ±3 mm, pie izquierdo).

## Cómo probar un cambio

1. Abrir `http://localhost:<puerto>/escaneos/referencia/comparar.html` (página local, no se sube) **antes** del
   cambio: todos los casos deben salir en verde.
2. Después del cambio, recargarla. Compara cada caso con lo esperado en `casos.json` (tipo de tinta, cierre, largo,
   anchos, lado) y muestra la línea roja sobre cada imagen; mirar punta, arco y talón. La skill del proyecto
   `.claude/skills/lectura-muestras` resume estos pasos.
3. Correr `pruebas/` y confirmar que pasan todas.
4. Borrar cualquier copia temporal de muestras de pacientes al terminar.
5. Anotar aquí la regla nueva y el caso nuevo.
