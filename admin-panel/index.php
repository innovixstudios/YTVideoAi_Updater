<?php
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/supabase.php';
require_login();

$FEATURES = [
    'video_export' => 'Exportar video',
    'transcription' => 'Transcripción',
];
$PLANS = ['free', 'mes', 'tri', 'semi', 'anual'];

$notice = '';
$noticeError = false;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $userId = $_POST['user_id'] ?? '';
    $action = $_POST['action'] ?? 'update';
    if ($userId === '') {
        $noticeError = true;
        $notice = 'Falta user_id.';
    } elseif ($action === 'delete') {
        $res = supa_delete_user($userId);
        if ($res['ok']) {
            $notice = 'Usuario eliminado.';
        } else {
            $noticeError = true;
            $notice = 'Error al eliminar: ' . $res['error'];
        }
    } else {
        $appMeta = [
            'approved' => isset($_POST['approved']),
            'role' => $_POST['role'] === 'admin' ? 'admin' : 'user',
        ];
        $features = [];
        foreach (array_keys($FEATURES) as $key) {
            $features[$key] = isset($_POST['features'][$key]);
        }
        $appMeta['features'] = $features;

        $userMeta = [
            'plan' => in_array($_POST['plan'], $PLANS, true) ? $_POST['plan'] : 'free',
        ];

        $res = supa_update_user($userId, $appMeta, $userMeta);
        if ($res['ok']) {
            $notice = 'Usuario actualizado.';
        } else {
            $noticeError = true;
            $notice = 'Error: ' . $res['error'];
        }
    }
}

$usersRes = supa_list_users();
$users = $usersRes['ok'] ? $usersRes['data'] : [];
$listError = $usersRes['ok'] ? null : $usersRes['error'];
$deviceInfo = supa_device_info_by_user();

function fmt_last_seen($iso) {
    if (!$iso) return 'nunca';
    $diff = time() - strtotime($iso);
    if ($diff < 120) return 'ahora';
    if ($diff < 3600) return 'hace ' . floor($diff / 60) . ' min';
    if ($diff < 86400) return 'hace ' . floor($diff / 3600) . ' h';
    return 'hace ' . floor($diff / 86400) . ' d';
}

function fmt_date($iso) {
    if (!$iso) return '—';
    return date('d/m/Y', strtotime($iso));
}
?>
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Framely Studio — Admin</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  body { background:#06060a; color:#f0f4ff; font-family:system-ui,sans-serif; margin:0; padding:32px; }
  .wrap { max-width:1100px; margin:0 auto; }
  h1 { font-size:28px; margin:0 0 4px; }
  .sub { color:rgba(240,244,255,0.4); font-size:13px; margin-bottom:24px; }
  a.logout { color:rgba(240,244,255,0.4); font-size:13px; float:right; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th { text-align:left; font-size:10px; text-transform:uppercase; letter-spacing:0.05em; color:rgba(240,244,255,0.35); padding:8px 10px; border-bottom:1px solid rgba(240,244,255,0.08); }
  td { padding:8px 10px; border-bottom:1px solid rgba(240,244,255,0.06); vertical-align:middle; }
  tr.pending td { background:rgba(245,158,11,0.05); }
  select, input[type=checkbox] { background:rgba(240,244,255,0.04); color:#f0f4ff; border:1px solid rgba(240,244,255,0.12); border-radius:6px; padding:4px; }
  button { background:#2b7aff; color:#fff; border:0; border-radius:6px; padding:6px 12px; font-weight:600; cursor:pointer; font-size:12px; }
  button.danger { background:rgba(239,68,68,0.15); color:#ef4444; }
  .notice { padding:10px 14px; border-radius:8px; margin-bottom:16px; font-size:13px; }
  .notice.ok { background:rgba(34,197,94,0.12); color:#22c55e; }
  .notice.err { background:rgba(239,68,68,0.12); color:#ef4444; }
  .feat-label { display:inline-flex; align-items:center; gap:4px; margin-right:10px; white-space:nowrap; }
  .email { max-width:200px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
</style>
</head>
<body>
<div class="wrap">
  <a class="logout" href="logout.php">Cerrar sesión</a>
  <h1>Usuarios</h1>
  <p class="sub">Framely Studio — panel de acceso (aprobar cuentas, bloquear features)</p>

  <?php if ($notice): ?>
    <div class="notice <?= $noticeError ? 'err' : 'ok' ?>"><?= htmlspecialchars($notice) ?></div>
  <?php endif; ?>

  <?php if ($listError): ?>
    <div class="notice err">No se pudo listar usuarios: <?= htmlspecialchars($listError) ?></div>
  <?php else: ?>
  <table>
    <thead>
      <tr>
        <th>Email</th>
        <th>Acceso</th>
        <th>Rol</th>
        <th>Plan</th>
        <th>Features</th>
        <th>Activo desde</th>
        <th>Últ. actividad</th>
        <th></th>
        <th></th>
      </tr>
    </thead>
    <tbody>
      <?php foreach ($users as $u):
        $approved = ($u['app_metadata']['approved'] ?? false) === true;
        $role = $u['app_metadata']['role'] ?? 'user';
        $plan = $u['user_metadata']['plan'] ?? 'free';
        $features = $u['app_metadata']['features'] ?? [];
        $info = $deviceInfo[$u['id']] ?? ['last_seen_at' => null, 'activated_at' => null];
        $formId = 'f-' . htmlspecialchars($u['id']);
        $deleteFormId = 'd-' . htmlspecialchars($u['id']);
      ?>
      <!-- A <form> can't be a direct child of <tr> (browsers foster-parent it out of the
           table, breaking the row-scoped submit) — instead declare the form as a table
           sibling and bind every field to it via the HTML5 form="" attribute. -->
      <form id="<?= $formId ?>" method="post">
        <input type="hidden" name="user_id" value="<?= htmlspecialchars($u['id']) ?>">
      </form>
      <form id="<?= $deleteFormId ?>" method="post" onsubmit="return confirm('Eliminar <?= htmlspecialchars($u['email'] ?? 'este usuario', ENT_QUOTES) ?> permanentemente? No se puede deshacer.')">
        <input type="hidden" name="user_id" value="<?= htmlspecialchars($u['id']) ?>">
        <input type="hidden" name="action" value="delete">
      </form>
      <tr class="<?= $approved ? '' : 'pending' ?>">
        <td class="email" title="<?= htmlspecialchars($u['email'] ?? '') ?>"><?= htmlspecialchars($u['email'] ?? '(sin email)') ?></td>
        <td><label><input form="<?= $formId ?>" type="checkbox" name="approved" <?= $approved ? 'checked' : '' ?>> <?= $approved ? 'Activo' : 'Pendiente' ?></label></td>
        <td>
          <select form="<?= $formId ?>" name="role">
            <option value="user" <?= $role === 'user' ? 'selected' : '' ?>>user</option>
            <option value="admin" <?= $role === 'admin' ? 'selected' : '' ?>>admin</option>
          </select>
        </td>
        <td>
          <select form="<?= $formId ?>" name="plan">
            <?php foreach ($PLANS as $p): ?>
              <option value="<?= $p ?>" <?= $plan === $p ? 'selected' : '' ?>><?= $p ?></option>
            <?php endforeach; ?>
          </select>
        </td>
        <td>
          <?php foreach ($FEATURES as $key => $label):
            $enabled = ($features[$key] ?? true) !== false; ?>
            <label class="feat-label">
              <input form="<?= $formId ?>" type="checkbox" name="features[<?= $key ?>]" <?= $enabled ? 'checked' : '' ?>>
              <?= htmlspecialchars($label) ?>
            </label>
          <?php endforeach; ?>
        </td>
        <td><?= fmt_date($info['activated_at']) ?></td>
        <td><?= fmt_last_seen($info['last_seen_at']) ?></td>
        <td><button form="<?= $formId ?>" type="submit">Guardar</button></td>
        <td><button form="<?= $deleteFormId ?>" type="submit" class="danger">Eliminar</button></td>
      </tr>
      <?php endforeach; ?>
    </tbody>
  </table>
  <?php endif; ?>
</div>
</body>
</html>
