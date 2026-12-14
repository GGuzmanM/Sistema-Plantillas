---
name: lectura-muestras
description: Use before changing how Programa_Plantillas reads a 2D sample (muestra) — motor/muestra.js, leerMuestra or the sample overlay in app/app.js — or when Ernesto reports that the red line or the plantilla does not follow a sample (PDF/PNG). Covers the rules document, the local reference cases A/B/C, the before/after comparison page and patient privacy.
---

# Cambiar la lectura de muestras (Programa_Plantillas)

Programa: `C:\Users\USUARIO}\OneDrive - MODELO DE NEGOCIO AZUL S.A.C\Documentos\Programa_Plantillas`.
Answer Ernesto in Spanish.

## 1. Before touching code

1. Read `motor/REGLAS-MUESTRAS.md` in full. It explains each step and why it exists, with its case (A, B, C…).
2. Open the comparison page on the running server, before any change. The user's server is
   `plantillas-documentos` (8766), the test one is `plantillas-impresion` (8768); both are in the launch.json of the
   "Claude Code Ernesto" folder:
   `http://localhost:<puerto>/escaneos/referencia/comparar.html`
   All cases must be green. If one is not green before you start, tell Ernesto first.

## 2. Diagnosing the failing sample

- Ernesto sends the path of the patient's PDF (`\\192.168.0.77\it limablue\BARO - PACIENTES\…`). Copy it **only** to
  `escaneos/` (gitignored) as `_temporal_muestra.pdf`. Never read, copy or send patient files anywhere else.
- Run `analizarMuestra` with `{ depurar: [] }` to see which ink type and radius closed it. Draw the red contour over
  the image at full resolution and zoom on the problem area: toe, arch, heel, gaps.
- Measure pixel luminance and saturation where it fails before choosing a fix. Fixes so far came from data such as
  "paper 205", "trace 220 on 255" or "line 2 px wide at 1 mm from the edge".
- Look for the general cause, such as scanner lines, dust, handwriting near the outline, shadows or faint strokes.
  Do not patch one patient's numbers.

## 3. After the change

1. Reload `comparar.html`. **Every case must stay green.** If a value changes by more than 1 mm, or the ink type or
   side changes, look at that case's red line and explain it to Ernesto before going on.
2. Run `http://localhost:<puerto>/pruebas/` and confirm everything passes. It takes about 1–2 minutes; poll with short waits.
3. If the failing sample is a new kind of problem:
   - Ask Ernesto whether it becomes a reference case. He authorized patient samples as references on 2026-12-07,
     but each new file is still worth a yes.
   - Copy it to `escaneos/referencia/caso-<letra>.pdf`.
   - Add it to `escaneos/referencia/casos.json` (expected values plus what to look at) and to `casos.md`.
4. Add the new rule to `motor/REGLAS-MUESTRAS.md`: the step, the threshold, why, the case code, the date, and any
   approach tried and dropped.
5. Delete `escaneos/_temporal_*.pdf`.
6. Tell Ernesto to reload with Ctrl+F5, reopen the patient folder and press "Plantilla con la forma de la muestra"
   again (the plantilla keeps the outline it was made with).

## Privacy (strict)

- **Never** put a patient name in code, comments, `REGLAS-MUESTRAS.md`, tests or commit messages: the repo is on
  GitHub. Use only the case code. The name-to-file map lives only in `escaneos/referencia/casos.md`.
- `escaneos/` and `salida/` are never uploaded. Check with `git check-ignore` if unsure.
- Commit or push only when Ernesto asks.
