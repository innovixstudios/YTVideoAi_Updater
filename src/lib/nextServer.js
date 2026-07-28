// Runs the full Next.js app (framely-studio/app) as a local child process — dev mode spawns
// `npm run dev`; a packaged build spawns the standalone production server instead (see
// startProd, wired once electron-builder bundles app/.next/standalone).
const { spawn } = require('child_process')
const path = require('path')
const http = require('http')

const PORT = 4317
const APP_DIR = path.join(__dirname, '..', '..', 'app')

function waitForReady(port, timeoutMs = 60_000) {
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const req = http.get(`http://localhost:${port}`, () => resolve())
      req.on('error', () => {
        if (Date.now() - started > timeoutMs) return reject(new Error('Timeout esperando el servidor local'))
        setTimeout(tryOnce, 500)
      })
    }
    tryOnce()
  })
}

let serverProcess = null

async function startDev() {
  serverProcess = spawn('npm', ['run', 'dev', '--', '-p', String(PORT)], {
    cwd: APP_DIR,
    shell: true,
    stdio: 'inherit',
    // Own process group — lets stop() kill the whole npm→next→node tree at once instead of
    // just the shell wrapper (which otherwise leaves next dev running and holding the port).
    detached: process.platform !== 'win32',
  })
  await waitForReady(PORT)
  return `http://localhost:${PORT}`
}

function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)) }

// For a packaged build: requires `next.config.ts` set to `output: 'standalone'` and
// electron-builder configured to copy `app/.next/standalone` + `app/.next/static` +
// `app/public` into extraResources at build time.
async function startProd() {
  const standaloneServer = path.join(process.resourcesPath, 'app-standalone', 'server.js')

  // Right after a fresh install, Windows Defender can briefly lock the just-written .exe
  // while it scans it, so re-spawning our own executable (the trick below) can fail with a
  // transient ENOENT on the very first launch. Retry a few times before giving up for real.
  let lastError
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      serverProcess = spawn(process.execPath, [standaloneServer], {
        cwd: path.dirname(standaloneServer),
        env: {
          ...process.env,
          PORT: String(PORT),
          NODE_ENV: 'production',
          // Without this, re-launching our own packaged .exe opens a second copy of the
          // Electron app instead of running server.js as a plain Node script.
          ELECTRON_RUN_AS_NODE: '1',
        },
        stdio: 'inherit',
      })
      await new Promise((resolve, reject) => {
        serverProcess.once('spawn', resolve)
        serverProcess.once('error', reject)
      })
      await waitForReady(PORT)
      return `http://localhost:${PORT}`
    } catch (e) {
      lastError = e
      serverProcess = null
      await delay(1000)
    }
  }
  throw lastError
}

// Returns a promise that resolves only once the server (and any children it spawned, like
// ffmpeg mid-export) has actually exited — NOT just once taskkill/kill has been asked to do it.
// This used to fire-and-forget: callers moved on immediately while the kill happened in the
// background, so app.quit()/quitAndInstall() could let Electron's own process exit — and NSIS
// then start overwriting files — while node.exe (the standalone server) was still alive and
// had resources/app-standalone's files open, which is exactly what "No se puede cerrar Framely
// Studio" during an update/reinstall was: the installer failing to close a process it doesn't
// even know about, because it isn't Framely Studio.exe.
function stop() {
  if (!serverProcess) return Promise.resolve()
  const pid = serverProcess.pid
  serverProcess = null
  return new Promise(resolve => {
    if (process.platform === 'win32') {
      // spawn's shell:true wraps npm in cmd.exe — killing just that PID leaves the actual
      // npm→next→node chain running and still holding the port. /T kills the whole tree.
      const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'])
      killer.on('close', () => resolve())
      killer.on('error', () => resolve())
    } else {
      try { process.kill(-pid) } catch { /* already dead */ }
      resolve()
    }
  })
}

module.exports = { startDev, startProd, stop, PORT }
