const fs = require('fs')
const path = require('path')

function sanitizeFolderName(name) {
  return String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'proyecto'
}

// Writes a set of files into <baseDir>/<folderName>/, creating the folder if needed. Rejects
// anything (via the sanitized folder name and a resolved-path check) that would land outside
// baseDir — same zip-slip-style guard used for the profile backup import.
function writeExportPack(baseDir, folderName, files) {
  const safeFolder = sanitizeFolderName(folderName)
  const targetDir = path.resolve(baseDir, safeFolder)
  if (!targetDir.startsWith(path.resolve(baseDir) + path.sep)) {
    throw new Error('Ruta de exportación inválida')
  }
  fs.mkdirSync(targetDir, { recursive: true })

  let written = 0
  for (const file of files) {
    const safeName = String(file.name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    const filePath = path.join(targetDir, safeName)
    fs.writeFileSync(filePath, Buffer.from(file.data))
    written++
  }
  return { folder: targetDir, filesWritten: written }
}

module.exports = { writeExportPack }
