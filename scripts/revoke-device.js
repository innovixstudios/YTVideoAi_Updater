// Admin-only. Run locally:
//   node scripts/revoke-device.js <user_email>                revoke ALL devices for that user
//   node scripts/revoke-device.js <user_email> <machine_id>    revoke just one device
// Needs SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY as env vars.
const { createClient } = require('@supabase/supabase-js')

const email = process.argv[2]
const machineId = process.argv[3]

if (!email) {
  console.error('Uso: node scripts/revoke-device.js <user_email> [machine_id]')
  process.exit(1)
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)

async function main() {
  const { data: users, error: findError } = await supabase.auth.admin.listUsers()
  if (findError) { console.error(findError.message); process.exit(1) }
  const user = users.users.find(u => u.email === email)
  if (!user) { console.error('Usuario no encontrado'); process.exit(1) }

  const query = supabase.from('user_devices').update({ revoked: true }).eq('user_id', user.id)
  const { error } = machineId ? await query.eq('machine_id', machineId) : await query
  if (error) { console.error(error.message); process.exit(1) }
  console.log(machineId ? `Dispositivo revocado: ${email} — ${machineId}` : `Todos los dispositivos revocados: ${email}`)
}

main()
