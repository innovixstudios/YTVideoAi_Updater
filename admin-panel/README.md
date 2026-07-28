# Panel admin (PHP, hosting compartido)

Panel standalone para aprobar cuentas y bloquear features — no depende de Next.js/Electron,
solo llama a la API REST de Supabase (Auth Admin + PostgREST) con la `service_role` key.
Sube esta carpeta por FTP a tu hosting y andá.

No incluye storage/uso en disco — esos datos viven localmente en la PC de cada usuario
(Electron app), no son accesibles desde un servidor remoto.

## Setup

1. Copiá `config.example.php` → `config.php`.
2. Completá `supabase_url` (ya viene con el de este proyecto) y `service_role_key`
   (Supabase dashboard → Project Settings → API → `service_role`, la que dice "secret").
3. Generá el hash de la contraseña del panel:
   ```
   php -r "echo password_hash('tu-contraseña-fuerte', PASSWORD_DEFAULT);"
   ```
   Si no tenés PHP local, cualquier hosting con cPanel trae un "Terminal" o podés correrlo
   una vez subido (borrá el resultado del navegador después, no lo dejes en un archivo público).
   Pegá el resultado en `panel_password_hash`.
4. Subí toda la carpeta por FTP/SFTP a tu hosting (ej. `public_html/admin/`).
5. Entrá a `https://tudominio.com/admin/login.php`.

## Seguridad

- `config.php` nunca se sube a git (está en `.gitignore` de la raíz) ni es accesible por URL
  (bloqueado en `.htaccess`) — pero además asegurate que el hosting sirva `.htaccess`
  (Apache con `mod_authz_core` o `mod_access_compat`; si usás nginx avisame, la regla es otra).
- Activá HTTPS en el hosting (Let's Encrypt gratis en la mayoría de los cPanel) — la
  contraseña del panel viaja en el POST de login.
- La `service_role_key` puede leer y escribir CUALQUIER usuario del proyecto. Solo vos debés
  tener la contraseña del panel.
