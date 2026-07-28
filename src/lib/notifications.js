const { Notification, BrowserWindow } = require('electron')

// Broadcasts every notification to the renderer too (not just the native OS toast) — so the
// in-app bell (see app/src/components/NotificationBell.tsx) can show a badge + play a sound
// even if the user has OS notifications disabled/missed, or the window is focused (where
// native notifications are easy to not notice).
function notify(title, body, onClick) {
  const payload = { title, body, at: Date.now() }
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('framely:notification', payload)
  }

  if (!Notification.isSupported()) return
  const n = new Notification({ title, body })
  if (onClick) n.on('click', onClick)
  n.show()
}

module.exports = { notify }
