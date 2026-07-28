# Framely Studio

Programa de escritorio (Electron) que envuelve **toda la app Framely** (`app/`, copia completa de storyboard-app) corriendo 100% local. No depende de Hostinger ni de ningún hosting — cuando quieras lanzarla como web, `storyboard-app` (el original, sin tocar) sigue ahí para eso.

## Estructura

```
framely-studio/
├── src/                    ← Electron (proceso principal + licencias)
│   ├── main.js               licencia → levanta app/ local → abre ventana
│   ├── preload-license.js
│   ├── renderer/license.html
│   └── lib/
│       ├── license.js         activación/validación (Supabase RPC)
│       ├── secureStore.js     safeStorage — token de licencia cifrado local
│       ├── machineId.js
│       ├── nextServer.js      levanta app/ como proceso hijo (dev: npm run dev, prod: server.js standalone)
│       ├── updater.js         electron-updater + GitHub Releases
│       └── notifications.js
├── app/                    ← Copia completa de storyboard-app, con 3 diferencias:
│   1. API keys: cifradas LOCAL en config.json (crypto.ts), ya NO en Supabase
│   2. Export de video: ffmpeg NATIVO (rutas /api/generate/video, /api/veos/exportar — las
│      originales, nunca se borraron), no ffmpeg.wasm del navegador
│   3. Transcripción: siempre servidor (Whisper nativo incluido), no navegador
├── scripts/create-license.js / revoke-license.js   (admin, corren local, nunca se empaquetan)
└── supabase/migrations/licenses.sql
```

## Cómo corre

1. `main.js` arranca → si hay licencia guardada y válida, salta directo al paso 3.
2. Si no, muestra `license.html` (ventana chica) pidiendo la clave.
3. Activada/validada → `nextServer.js` levanta `app/` (`npm run dev -p 4317` en desarrollo)
   y espera a que responda.
4. Abre la ventana principal apuntando a `http://localhost:4317` — ahí vive la app real
   (guiones, imágenes, audio, transcripción, export — todo, igual que la web).

**Probado y funcionando**: activación con licencia real, arranque de `app/` local, ventana
cargando la app (`GET / 200`). Corregí en el camino un bug real — matar el proceso Electron no
mataba el árbol `npm→next→node` en Windows (quedaba el server huérfano ocupando el puerto);
ahora `nextServer.stop()` usa `taskkill /T /F` para matar todo el árbol.

## Lo que falta de tu lado

1. **Nada nuevo de licencias** — ya corriste el SQL y ya tienes una licencia de prueba activada.
2. **Probar el flujo completo dentro de `app/`**: generar guión, imágenes, audio, exportar
   video — confirmar que el ffmpeg nativo funciona bien en tu máquina.
3. **API keys**: al ser primera vez que `app/` corre con cifrado 100% local, tendrás que
   volver a pegar tus API keys (Gemini, ElevenLabs, etc.) en Configuración — no se migran
   automáticamente desde Supabase (decisión explícita tuya: quedan solo en el PC).
4. **Empaquetado de producción** (para distribuir el instalador): falta wire completo de
   `electron-builder` copiando `app/.next/standalone` + `app/.next/static` + `app/public`
   como `extraResources` — `next.config.ts` ya tiene `output: 'standalone'` listo para eso.
   Dímelo cuando quieras que lo arme, implica un ciclo de build/prueba que no hice aún.
5. **Repo de GitHub para releases** (auto-updater) — sigue pendiente, mismo paso que antes.

## Comandos

```
npm run dev              # abre Framely Studio completo (licencia → app local)
npm run create-license -- email@x.com 2
npm run revoke-license -- LICENCIA
```
