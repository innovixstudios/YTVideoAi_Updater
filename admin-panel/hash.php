<?php
// One-time helper — generates the bcrypt hash config.php needs, from the browser, no CLI
// access required. BORRÁ ESTE ARCHIVO del hosting después de usarlo: cualquiera que lo
// encuentre puede generar hashes, aunque no puede leer tu config.php ni loguearse con esto.

$hash = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $password = $_POST['password'] ?? '';
    if ($password !== '') {
        $hash = password_hash($password, PASSWORD_DEFAULT);
    }
}
?>
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Generar hash</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  body { background:#06060a; color:#f0f4ff; font-family:system-ui,sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; }
  .box { background:rgba(240,244,255,0.03); border:1px solid rgba(240,244,255,0.08); border-radius:16px; padding:32px; width:420px; }
  h1 { font-size:18px; margin:0 0 16px; }
  input { width:100%; box-sizing:border-box; padding:10px 12px; border-radius:8px; border:1px solid rgba(240,244,255,0.12); background:transparent; color:#f0f4ff; margin-bottom:12px; }
  button { width:100%; padding:10px; border-radius:8px; border:0; background:#2b7aff; color:#fff; font-weight:600; cursor:pointer; }
  textarea { width:100%; box-sizing:border-box; margin-top:16px; padding:10px; border-radius:8px; background:rgba(240,244,255,0.05); color:#22c55e; border:1px solid rgba(240,244,255,0.1); font-family:monospace; font-size:12px; }
  .warn { color:#f59e0b; font-size:12px; margin-top:16px; line-height:1.5; }
</style>
</head>
<body>
<div class="box">
  <h1>Generar hash para config.php</h1>
  <form method="post">
    <input type="text" name="password" placeholder="Tu contraseña del panel" autofocus required value="<?= htmlspecialchars($_POST['password'] ?? '') ?>">
    <button type="submit">Generar</button>
  </form>
  <?php if ($hash): ?>
    <p style="font-size:13px;margin-top:16px;">Pegá esto en <code>config.php</code>, en <code>panel_password_hash</code>:</p>
    <textarea rows="3" readonly onclick="this.select()"><?= htmlspecialchars($hash) ?></textarea>
  <?php endif; ?>
  <p class="warn">⚠ Borrá este archivo (hash.php) del hosting apenas termines — no lo dejes subido.</p>
</div>
</body>
</html>
