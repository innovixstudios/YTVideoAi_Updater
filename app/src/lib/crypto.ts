import crypto from 'crypto'

// AES-256-GCM encryption for secrets at rest (API keys stored in Supabase). The key lives ONLY
// in an env var on the server — never in the database alongside the ciphertext — so a database
// leak alone doesn't expose usable keys.
const ALGO = 'aes-256-gcm'

function getKey(): Buffer {
  const secret = process.env.CONFIG_ENCRYPTION_KEY
  if (!secret) throw new Error('CONFIG_ENCRYPTION_KEY no está configurada en el servidor')
  // Accept a 32-byte key as base64 or hex; also accept an arbitrary passphrase (hashed to 32 bytes)
  if (secret.length === 44 && /^[A-Za-z0-9+/]+=*$/.test(secret)) {
    const buf = Buffer.from(secret, 'base64')
    if (buf.length === 32) return buf
  }
  if (secret.length === 64 && /^[0-9a-fA-F]+$/.test(secret)) {
    return Buffer.from(secret, 'hex')
  }
  return crypto.createHash('sha256').update(secret).digest()
}

export function encryptSecret(plain: string): string {
  if (!plain) return ''
  const key = getKey()
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv(ALGO, key, iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  // format: iv.tag.ciphertext, all base64
  return `${iv.toString('base64')}.${tag.toString('base64')}.${enc.toString('base64')}`
}

export function decryptSecret(payload: string): string {
  if (!payload) return ''
  try {
    const [ivB64, tagB64, dataB64] = payload.split('.')
    if (!ivB64 || !tagB64 || !dataB64) return ''
    const key = getKey()
    const iv = Buffer.from(ivB64, 'base64')
    const tag = Buffer.from(tagB64, 'base64')
    const data = Buffer.from(dataB64, 'base64')
    const decipher = crypto.createDecipheriv(ALGO, key, iv)
    decipher.setAuthTag(tag)
    const dec = Buffer.concat([decipher.update(data), decipher.final()])
    return dec.toString('utf8')
  } catch {
    return ''
  }
}
