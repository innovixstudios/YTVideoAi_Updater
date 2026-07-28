# Cómo mandarle datos al Controlador de Veo Studio

El controlador escucha en `http://127.0.0.1:4878` (solo local, mismo PC). Tiene que estar
corriendo (`VeoStudioControlador.exe` o `python main.py`) y Veo Studio abierto.

## Endpoints

- `GET /health` → chequeo simple, devuelve `200 {"status":"ok"}` cuando está listo.
- `POST /generar` → Video Generation, pestaña **Text-to-Video**.
- `POST /generar/character` → Video Generation, pestaña **Characters** (modo drama, prompts
  con `@NombrePersonaje` que ya exista en "Character Consistency" de Veo Studio).
- `POST /generar/image` → Image Generation, pestaña **Text to Image** (prompts de imagen).

## Body (los 3 endpoints)

`Content-Type: application/json`

```json
{
  "carpeta": "K:\\YOUTUBE\\drama\\videos",
  "prompts": "1. Primer prompt completo...\n\n2. Segundo prompt completo...\n\n3. Tercero..."
}
```

- **`prompts`** (obligatorio): el texto completo, ya numerado, tal como lo tiene que ver Veo
  Studio. No lo parseamos ni tocamos — se pega tal cual.
- **`carpeta`** (opcional, **aplica a los 3 endpoints**): ruta absoluta de Windows donde Veo
  Studio va a guardar lo generado (video o imagen, según el endpoint). Si se manda, el
  controlador abre "Browse" en la pantalla correspondiente, la escribe en el diálogo de
  carpeta de Windows, y confirma, ANTES de pegar los prompts. Si no se manda (o es
  `null`/vacío), no toca la carpeta configurada — sigue con la que ya tenga Veo Studio.

## Respuesta

- `200 {"ok": true}` → se hicieron los clicks (pegar + encolar + iniciar). No espera a que
  termine de renderizar, responde apenas dispara la generación.
- `4xx/5xx {"error": "mensaje"}` → algo falló (Veo Studio no abierto, no encontró un botón,
  etc). El mensaje describe qué pasó.

## Ejemplos

**Video normal (Text-to-Video), sin cambiar carpeta:**
```bash
curl -X POST http://127.0.0.1:4878/generar \
  -H "Content-Type: application/json" \
  -d '{"prompts": "1. Un gato caminando por la playa al atardecer."}'
```

**Video con personaje (modo drama), cambiando la carpeta de salida:**
```bash
curl -X POST http://127.0.0.1:4878/generar/character \
  -H "Content-Type: application/json" \
  -d '{
    "carpeta": "K:\\YOUTUBE\\drama\\videos",
    "prompts": "1. @jesus camina por el bosque al atardecer, mirando el horizonte."
  }'
```

**Imagen, cambiando también la carpeta de salida:**
```bash
curl -X POST http://127.0.0.1:4878/generar/image \
  -H "Content-Type: application/json" \
  -d '{
    "carpeta": "K:\\YOUTUBE\\drama\\imagenes",
    "prompts": "1. Un perro corriendo en un parque, estilo realista."
  }'
```

## Notas

- Un solo request = un solo lote de prompts. Si hay que generar en dos carpetas distintas,
  son dos requests separados.
- Compatibilidad vieja: si mandás `Content-Type: text/plain` con el texto de los prompts
  directo (sin JSON), también funciona — pero entonces no hay forma de mandar `carpeta`.
