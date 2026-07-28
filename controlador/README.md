# Veo Studio - Controlador

Programa standalone que recibe prompts de video vía HTTP local y los pega/encola/genera
automáticamente en la ventana de escritorio "Veo Studio".

## Uso (desarrollo)

```bash
pip install -r requirements.txt
python main.py
```

Abre la ventana de estado y arranca el servidor en `127.0.0.1:4878`.

## Empaquetado a .exe

```powershell
./build.ps1
```

Genera `dist\VeoStudioControlador.exe`. Copiar ese .exe (y opcionalmente `config.json` al lado,
si se quiere poder ajustar coordenadas fallback sin recompilar) a la PC del usuario. No requiere
Python instalado.

## API

- `GET /health` → `200 { "status": "ok" }` apenas el programa arranca.
- `POST /generar` con `Content-Type: text/plain`, body = texto completo de prompts (ya numerado,
  tal cual lo exporta Framely Studio). Pega, encola y clickea generar en Veo Studio. Responde:
  - `200 { "ok": true }` si los clicks se ejecutaron.
  - `4xx/5xx { "error": "..." }` si falló (ventana no encontrada, control no encontrado, etc).

El servidor NO espera a que los videos rendericen — responde apenas hace los clicks.

## Ajuste fino (`config.json`)

Si Veo Studio no expone controles identificables por UI Automation (ej. webview), el programa
usa como fallback coordenadas relativas al tamaño de la ventana, definidas en
`fallback_coords` (fracciones 0.0–1.0 de ancho/alto). Ajustar esos valores si el fallback no
cae exactamente sobre el textbox / botón de cola / botón de play.

También se pueden ajustar `textbox_names`, `queue_button_names` y `play_button_names`: listas de
textos (case-insensitive, substring match) que el programa busca en nombres o automation IDs de
controles antes de recurrir al fallback por coordenadas.

### Modo calibración (recalibrar sin tocar código)

Si Veo Studio cambia de interfaz y el automatizador empieza a fallar los clicks, no hace falta
editar el JSON a mano ni recompilar. Con Veo Studio abierto:

```bash
python calibrar.py
```

Te va a pedir, uno por uno: apuntar el mouse sobre el textbox, sobre el botón de cola y sobre el
botón de play (sin clickear, solo posicionar y apretar ENTER en la consola — tenés 3 segundos
para mover el mouse al lugar correcto después de apretar ENTER). Calcula la posición relativa al
tamaño actual de la ventana y la guarda directo en `config.json`. Funciona tanto en desarrollo
como con el `.exe` empaquetado (siempre que `config.json` esté al lado del ejecutable).

## Validado contra Veo Studio real (v1.4.6)

- Título real es "VEO Studio" (mayúsculas) — el matching de ventana es case-insensitive, ojo si
  se edita `window_title_pattern`.
- El textbox de prompts se detecta por UI Automation (control `QTextEdit`) — no necesita fallback.
- Los botones "Queue" / "Start" / "Clear" son widgets custom sin nombre accesible por UIA: siempre
  usan las coordenadas fallback ya calibradas en `config.json`.
- Al clickear "Queue" se abre un modal "Task Queue" que bloquea el resto de la ventana. El programa
  lo cierra solo (busca su botón "OK", que sí es accesible por UIA) antes de clickear "Start".
- Si Veo Studio muestra el badge rojo "No Active Cool" (sin sesión de browser activa), el botón
  "Start" queda inactivo y no dispara generación — eso es una precondición propia de Veo Studio,
  no algo que este programa controle. Asegurate de tener un browser/sesión activa en Veo Studio
  antes de mandar el POST /generar si querés que la generación arranque de verdad.
- Puede tardar varios segundos en encontrar la ventana en máquinas con muchas ventanas/apps
  abiertas — `window_find_seconds` está en 15s por eso.

## Probar manualmente

Con Veo Studio abierto:

```bash
curl http://127.0.0.1:4878/health
curl -X POST http://127.0.0.1:4878/generar -H "Content-Type: text/plain" --data-binary "1. Un gato caminando por la playa al atardecer."
```
