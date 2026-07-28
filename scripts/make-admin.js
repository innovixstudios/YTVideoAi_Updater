// Admin-only, run locally once to bootstrap the first admin (the /admin panel itself requires
// app_metadata.role === 'admin', so someone has to be promoted outside the panel first).
//   node scripts/make-admin.js <user_email>
// Needs SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY as env vars.
const { createClient } = require('@supabase/supabase-js')

const email = process.argv[2]
if (!email) {
  console.error('Uso: node scripts/make-admin.js <user_email>')
  process.exit(1)
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)

async function main() {
  const { data, error: findError } = await supabase.auth.admin.listUsers()
  if (findError) { console.error(findError.message); process.exit(1) }
  const user = data.users.find(u => u.email === email)
  if (!user) { console.error('Usuario no encontrado'); process.exit(1) }

  const { error } = await supabase.auth.admin.updateUserById(user.id, {
    app_metadata: { ...user.app_metadata, role: 'admin', approved: true },
  })
  if (error) { console.error(error.message); process.exit(1) }
  console.log(`${email} ahora es admin y está aprobado.`)
}

main()
