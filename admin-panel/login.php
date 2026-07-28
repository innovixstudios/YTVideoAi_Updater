<?php
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/supabase.php';

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $password = $_POST['password'] ?? '';
    $hash = supa_config()['panel_password_hash'];
    if ($hash === '') {
        $error = 'panel_password_hash no está configurado en config.php.';
    } elseif (password_verify($password, $hash)) {
        session_regenerate_id(true);
        $_SESSION['logged_in'] = true;
        header('Location: index.php');
        exit;
    } else {
        $error = 'Contraseña incorrecta.';
    }
}
?>
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Framely Studio — Admin</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  body { background:#06060a; color:#f0f4ff; font-family:system-ui,sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; }
  form { background:rgba(240,244,255,0.03); border:1px solid rgba(240,244,255,0.08); border-radius:16px; padding:32px; width:300px; }
  h1 { font-size:20px; margin:0 0 20px; }
  input { width:100%; box-sizing:border-box; padding:10px 12px; border-radius:8px; border:1px solid rgba(240,244,255,0.12); background:transparent; color:#f0f4ff; margin-bottom:12px; }
  button { width:100%; padding:10px; border-radius:8px; border:0; background:#2b7aff; color:#fff; font-weight:600; cursor:pointer; }
  .error { color:#ef4444; font-size:13px; margin-bottom:12px; }
</style>
</head>
<body>
<form method="post">
  <h1>Framely Studio — Admin</h1>
  <?php if ($error): ?><p class="error"><?= htmlspecialchars($error) ?></p><?php endif; ?>
  <input type="password" name="password" placeholder="Contraseña" autofocus required>
  <button type="submit">Entrar</button>
</form>
</body>
</html>
