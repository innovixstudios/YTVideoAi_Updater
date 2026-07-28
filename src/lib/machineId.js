// Stable per-machine fingerprint (OS-native machine GUID, hashed) used to tie a license
// activation to a specific PC.
const { machineIdSync } = require('node-machine-id')
const crypto = require('crypto')

function getMachineId() {
  const raw = machineIdSync({ original: true })
  return crypto.createHash('sha256').update(raw).digest('hex')
}

module.exports = { getMachineId }
