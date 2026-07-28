const { contextBridge, ipcRenderer } = require('electron')

// Bridges the main window's Next.js pages to native OS capabilities the web page itself can't
// reach (folder picker, writing files straight to disk) — used by the "pack YouTube" export.
contextBridge.exposeInMainWorld('framely', {
  fs: {
    pickFolder: () => ipcRenderer.invoke('fs:pickFolder'),
    writeExportPack: (payload) => ipcRenderer.invoke('fs:writeExportPack', payload),
  },
  device: {
    getMachineId: () => ipcRenderer.invoke('device:getMachineId'),
  },
  app: {
    getVersion: () => ipcRenderer.invoke('app:getVersion'),
    checkForUpdates: () => ipcRenderer.invoke('app:checkForUpdates'),
  },
  data: {
    getDir: () => ipcRenderer.invoke('data:getDir'),
    openDir: () => ipcRenderer.invoke('data:openDir'),
    chooseDir: () => ipcRenderer.invoke('data:chooseDir'),
  },
  system: {
    openLanguageSettings: () => ipcRenderer.invoke('system:openLanguageSettings'),
  },
  shell: {
    showItemInFolder: (filePath) => ipcRenderer.invoke('shell:showItemInFolder', filePath),
    openPath: (filePath) => ipcRenderer.invoke('shell:openPath', filePath),
  },
  notifications: {
    // Returns an unsubscribe function — callers must call it on unmount, or the listener
    // (and its closure over the React setState) leaks for the life of the window.
    onNotification: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('framely:notification', listener)
      return () => ipcRenderer.removeListener('framely:notification', listener)
    },
  },
})
