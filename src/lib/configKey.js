// Encrypts each user's own API keys (Gemini/DeepSeek/ElevenLabs) at rest, on their own
// machine only — these never leave the local disk. The standalone Next server (unlike
// `next dev`) doesn't auto-load .env.local, so it needs this key handed to it explicitly.
//
// Generated once per installation (never shipped/shared), and protected at rest using the
// OS's own encryption (Windows DPAPI / macOS Keychain / libsecret) via Electron's
// safeStorage — same approach the old license token used.
const { app, safeStorage } = require('electron')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

function keyFilePath() {
  return path.join(app.getPath('userData'), 'config-key.enc')
}

function getOrCreateConfigEncryptionKey() {
  const file = keyFilePath()

  if (fs.existsSync(file)) {
    const stored = fs.readFileSync(file)
    if (safeStorage.isEncryptionAvailable()) {
      try { return safeStorage.decryptString(stored) } catch { /* fall through and regenerate */ }
    } else {
      return stored.toString('utf8')
    }
  }

  const key = crypto.randomBytes(32).toString('base64')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key) : Buffer.from(key, 'utf8'))
  return key
}

module.exports = { getOrCreateConfigEncryptionKey }
