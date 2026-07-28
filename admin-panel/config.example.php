<?php
// Copy this file to config.php and fill in real values. config.php is gitignored — never
// commit the service_role key, it can read/write every user in the project.

return [
    // Supabase dashboard → Project Settings → API
    'supabase_url' => 'https://ulkevqgkgkejtzfnxehs.supabase.co',
    'service_role_key' => '',

    // Password to log into THIS panel. Generate the hash once with:
    //   php -r "echo password_hash('tu-contraseña-fuerte', PASSWORD_DEFAULT);"
    // and paste the output below — never store the plain password here.
    'panel_password_hash' => '',
];
