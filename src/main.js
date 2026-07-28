const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const path = require('path')
const fs = require('fs')
const { getMachineId } = require('./lib/machineId')
const { getOrCreateConfigEncryptionKey } = require('./lib/configKey')
const nextServer = require('./lib/nextServer')
const { initAutoUpdater, checkForUpdatesNow } = require('./lib/updater')
const { notify } = require('./lib/notifications')
const { writeExportPack } = require('./lib/exportPack')

// Without these, Windows shows native notifications under the generic "electron.app.Electron"
// header instead of the app's real name — this is what actually brands them, not CSS (OS
// notifications are drawn by the shell, not the renderer).
app.setName('Framely Studio')
if (process.platform === 'win32') app.setAppUserModelId('com.framely.studio')

let mainWindow = null

// Hides the native title bar's text/icon (which was showing a stale "Storyboard AI" on top
// of the app's own branded header, duplicating it) but keeps minimize/maximize/close as a
// transparent overlay drawn over the page's own top-right corner — the standard look used by
// VSCode/Discord/etc, instead of a fully custom frameless window (which would need its own
// drag region + custom buttons built into every page).
const TITLE_BAR_OVERLAY = { color: '#06060a', symbolColor: '#f0f4ff', height: 40 }

// Where a user's projects/config actually live, as a single source of truth — persisted as a
// tiny pointer file in userData (NOT the data itself), so the real data folder can live
// anywhere the user picks (see data:chooseDir below) and survive reinstalls/uninstalls/updates
// regardless of where the app itself is installed or reinstalled to.
function dataPointerPath() {
  return path.join(app.getPath('userData'), 'data-location.json')
}

function resolveDataDir() {
  try {
    const pointerPath = dataPointerPath()
    if (fs.existsSync(pointerPath)) {
      const { dataDir } = JSON.parse(fs.readFileSync(pointerPath, 'utf8'))
      if (dataDir && typeof dataDir === 'string') return dataDir
    }
  } catch (e) {
    console.error('[resolveDataDir]', e)
  }
  // Documents, not the hidden AppData folder — visible and familiar, so a user who wants their
  // own extra backup can find and copy it without hunting through AppData, and won't mistake
  // it for something that lives inside (and gets wiped with) the app's install folder.
  return path.join(app.getPath('documents'), 'Framely Studio')
}

function saveDataDirPointer(dataDir) {
  const pointerPath = dataPointerPath()
  fs.mkdirSync(path.dirname(pointerPath), { recursive: true })
  fs.writeFileSync(pointerPath, JSON.stringify({ dataDir }, null, 2))
}

function moveDirContents(fromDir, toDir) {
  fs.mkdirSync(path.dirname(toDir), { recursive: true })
  try {
    fs.renameSync(fromDir, toDir)
  } catch {
    // Cross-device rename (different drive) fails — fall back to a recursive copy so this
    // never throws and blocks app startup/folder-change over what's a data-rescue step.
    fs.cpSync(fromDir, toDir, { recursive: true })
    fs.rmSync(fromDir, { recursive: true, force: true })
  }
}

// User projects used to be written under resources/app-standalone/data — INSIDE the install
// directory (app/src/lib/storage.ts's DATA_DIR was `process.cwd()`, and the standalone
// server's cwd is that folder, see nextServer.js's startProd). NSIS wipes and replaces the
// entire install directory on every update — AND on uninstall — which silently destroyed real
// user projects (and, for at least one user, a backup they'd saved alongside it). A later fix
// moved this to userData/data, which is safer but still hidden inside AppData. This migrates
// whatever's still sitting in either old location into the new, user-visible/user-chosen one,
// before the next update/uninstall can touch it.
function migrateLegacyDataDir(newDataDir) {
  if (!app.isPackaged) return
  const legacyCandidates = [
    path.join(process.resourcesPath, 'app-standalone', 'data'),
    path.join(app.getPath('userData'), 'data'),
  ]
  for (const legacyDataDir of legacyCandidates) {
    if (legacyDataDir === newDataDir) continue
    if (!fs.existsSync(legacyDataDir) || fs.existsSync(newDataDir)) continue
    try {
      moveDirContents(legacyDataDir, newDataDir)
      return
    } catch (e) {
      console.error('[migrateLegacyDataDir]', e)
    }
  }
}

// electron-builder's "build.icon" (build/icon.png, at the repo root) only bakes the icon into
// the packaged .exe/installer resource — that folder is NOT part of package.json's "files"
// glob, so it doesn't exist inside a packaged app at runtime. This is a duplicate copy living
// under src/ (which IS packaged) so the BrowserWindow's own icon option — needed for `electron .`
// dev runs and for platforms where the window icon isn't just inherited from the .exe — has
// something to actually load in both dev and production.
const APP_ICON_PATH = path.join(__dirname, 'icon.png')

async function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1400, height: 900,
    icon: APP_ICON_PATH,
    titleBarStyle: 'hidden',
    titleBarOverlay: TITLE_BAR_OVERLAY,
    // Electron's default window background is white — without this, the window flashes white
    // the instant it's created and stays that way until loading.html (or the real app) paints,
    // which is what showed as a blank white window while the local server was booting.
    backgroundColor: '#06060a',
    webPreferences: {
      preload: path.join(__dirname, 'preload-main.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  mainWindow.setMenuBarVisibility(false)
  mainWindow.maximize()

  // Shown immediately, before the local Next server is even asked to start — startProd/startDev
  // can take several seconds (cold boot, Windows Defender scanning a fresh install, etc), so
  // without this the window just sat there blank/white the whole time.
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'loading.html'))

  notify('Framely Studio', 'Iniciando…')
  try {
    // The standalone Next server (packaged build) doesn't auto-load .env.local like `next
    // dev` does, so it needs this handed to it explicitly — generated once per install,
    // never shared, see configKey.js.
    if (app.isPackaged) {
      process.env.CONFIG_ENCRYPTION_KEY = getOrCreateConfigEncryptionKey()
      const dataDir = resolveDataDir()
      migrateLegacyDataDir(dataDir)
      fs.mkdirSync(dataDir, { recursive: true })
      saveDataDirPointer(dataDir)
      process.env.FRAMELY_DATA_DIR = dataDir
    }
    const url = await (app.isPackaged ? nextServer.startProd() : nextServer.startDev())
    mainWindow.loadURL(url)
  } catch (e) {
    dialog.showErrorBox(
      'No se pudo iniciar Framely Studio',
      `El servidor local no arrancó. Cerrá la app y volvé a abrirla — si Windows Defender acaba de escanear la instalación puede tardar un momento en liberar el archivo.\n\nDetalle: ${e?.message ?? e}`
    )
    app.quit()
  }
}

ipcMain.handle('device:getMachineId', () => getMachineId())

ipcMain.handle('app:getVersion', () => app.getVersion())
ipcMain.handle('app:checkForUpdates', () => checkForUpdatesNow())

ipcMain.handle('fs:pickFolder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'createDirectory'] })
  return res.canceled ? null : res.filePaths[0]
})

ipcMain.handle('fs:writeExportPack', (_e, { baseDir, folderName, files }) => {
  try {
    return { ok: true, ...writeExportPack(baseDir, folderName, files) }
  } catch (e) {
    return { ok: false, error: String(e) }
  }
})

ipcMain.handle('data:getDir', () => resolveDataDir())

ipcMain.handle('data:openDir', () => {
  const dir = resolveDataDir()
  fs.mkdirSync(dir, { recursive: true })
  shell.openPath(dir)
})

// Used by Modo Masivo's per-idea "abrir carpeta" / "reproducir" buttons — opens Explorer with
// the exported video pre-selected, or launches it in the user's default video player.
ipcMain.handle('shell:showItemInFolder', (_e, filePath) => shell.showItemInFolder(filePath))
ipcMain.handle('shell:openPath', (_e, filePath) => shell.openPath(filePath))

// Adding a Windows speech language pack requires the user's own confirmation inside Windows
// Settings (and sometimes an admin prompt) — there's no supported way to script that silently
// from a desktop app without real risk. This just jumps straight to the right settings page
// instead of making the user hunt for it through menus.
ipcMain.handle('system:openLanguageSettings', () => {
  if (process.platform === 'win32') shell.openExternal('ms-settings:regionlanguage')
})

// Moves the WHOLE data folder (all projects, config, everything storage.ts writes) to a
// user-picked location, then updates the pointer file so future launches use it. Requires an
// app restart to take effect — the standalone Next server already has the OLD FRAMELY_DATA_DIR
// baked into its running process env, and there's no clean way to make it re-read that
// mid-session.
ipcMain.handle('data:chooseDir', async () => {
  const res = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'createDirectory'] })
  if (res.canceled || !res.filePaths[0]) return { ok: false }

  const chosen = path.join(res.filePaths[0], 'Framely Studio Data')
  const current = resolveDataDir()
  if (path.resolve(chosen) === path.resolve(current)) {
    return { ok: false, error: 'Esa ya es la carpeta actual' }
  }
  if (fs.existsSync(chosen)) {
    return { ok: false, error: 'Esa carpeta ya tiene una "Framely Studio Data" — elegí otra ubicación' }
  }

  try {
    if (fs.existsSync(current)) moveDirContents(current, chosen)
    else fs.mkdirSync(chosen, { recursive: true })
    saveDataDirPointer(chosen)
    return { ok: true, dataDir: chosen }
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e) }
  }
})

app.whenReady().then(async () => {
  initAutoUpdater(() => mainWindow)
  await createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

// nextServer.stop() is async (it waits for the child process to actually exit, not just for
// taskkill to be asked to do it) — 'before-quit' has to preventDefault + await it + call
// app.quit() again itself, otherwise Electron's own process can exit while the standalone
// server (node.exe) is still alive holding files open, which is what made both `electron-updater`
// (quitAndInstall) and a manually-run Setup.exe fail with "No se puede cerrar Framely Studio":
// neither one knows to wait for a process that isn't Framely Studio.exe. quittingCleanly guards
// against re-entering this same handler when it calls app.quit() a second time to actually exit.
let quittingCleanly = false
app.on('before-quit', (event) => {
  if (quittingCleanly) return
  event.preventDefault()
  quittingCleanly = true
  nextServer.stop().finally(() => app.quit())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
