// Auto-update via GitHub Releases. Requires (once you have a repo):
//   1. package.json "build.publish" pointing at your GitHub repo (see below).
//   2. Running `electron-builder --publish always` with a GH_TOKEN env var to push releases.
// Until that's set up this module simply never finds an update — safe to ship as-is.
const { autoUpdater } = require('electron-updater')
const { dialog } = require('electron')
const { notify } = require('./notifications')
const nextServer = require('./nextServer')

function formatReleaseNotes(releaseNotes) {
  if (!releaseNotes) return 'No se detallaron cambios para esta versión.'
  if (typeof releaseNotes === 'string') return releaseNotes.replace(/<[^>]+>/g, '').trim() || 'No se detallaron cambios para esta versión.'
  // electron-updater can also hand back an array of {version, note} for multi-version jumps
  return releaseNotes
    .map(r => `v${r.version}:\n${(r.note ?? '').replace(/<[^>]+>/g, '').trim()}`)
    .join('\n\n') || 'No se detallaron cambios para esta versión.'
}

function initAutoUpdater(getMainWindow) {
  autoUpdater.autoDownload = true

  autoUpdater.on('update-available', (info) => {
    notify('Actualización disponible', `Descargando Framely Studio ${info.version}…`)
  })

  autoUpdater.on('update-downloaded', (info) => {
    notify('Actualización lista', 'Reinicia para aplicar la nueva versión.')
    const win = getMainWindow()
    dialog.showMessageBox(win ?? undefined, {
      type: 'info',
      title: `Framely Studio ${info.version} lista`,
      message: `Novedades en la versión ${info.version}:`,
      detail: formatReleaseNotes(info.releaseNotes),
      buttons: ['Reiniciar ahora', 'Más tarde'],
      defaultId: 0,
      cancelId: 1,
    }).then(async ({ response }) => {
      if (response !== 0) return
      // Don't rely on quitAndInstall() alone to clean this up — in some electron-updater
      // versions it destroys windows and calls app.exit() directly, skipping the normal
      // before-quit sequence entirely. Stopping the standalone server (node.exe) here first is
      // what actually fixes "No se puede cerrar Framely Studio" during an update: NSIS only
      // knows how to close Framely Studio.exe, not a separate node process holding its files open.
      await nextServer.stop()
      autoUpdater.quitAndInstall()
    })
  })

  autoUpdater.on('error', (err) => {
    console.error('[updater]', err.message)
  })

  // Check on launch, then every 4h while the app stays open.
  autoUpdater.checkForUpdates().catch(() => {})
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 4 * 60 * 60 * 1000)
}

// For a user-triggered "Buscar actualizaciones ahora" — unlike the silent background checks,
// this always gives some feedback, even when there's nothing new.
async function checkForUpdatesNow() {
  try {
    const result = await autoUpdater.checkForUpdates()
    if (!result || result.updateInfo.version === autoUpdater.currentVersion.version) {
      notify('Framely Studio', 'Ya tenés la última versión instalada.')
    }
    return { ok: true }
  } catch (e) {
    notify('Framely Studio', 'No se pudo buscar actualizaciones — revisá tu conexión.')
    return { ok: false, error: String(e?.message ?? e) }
  }
}

module.exports = { initAutoUpdater, checkForUpdatesNow }
