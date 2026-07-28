<?php
// Thin wrapper over Supabase's Admin REST API (GoTrue) + PostgREST. Every call here uses the
// service_role key, which bypasses RLS and can read/write ANY user — this file must never be
// reachable directly by URL (see .htaccess) and must never run in response to anything other
// than an authenticated admin action from index.php.

function supa_config() {
    static $config = null;
    if ($config === null) {
        $path = __DIR__ . '/config.php';
        if (!file_exists($path)) {
            http_response_code(500);
            die('Falta config.php — copiá config.example.php a config.php y completá los valores.');
        }
        $config = require $path;
    }
    return $config;
}

function supa_request($method, $path, $body = null) {
    $config = supa_config();
    $url = rtrim($config['supabase_url'], '/') . $path;

    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        'apikey: ' . $config['service_role_key'],
        'Authorization: Bearer ' . $config['service_role_key'],
        'Content-Type: application/json',
    ]);
    if ($body !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
    }

    $response = curl_exec($ch);
    $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlError = curl_error($ch);
    curl_close($ch);

    if ($curlError) {
        return ['ok' => false, 'error' => $curlError, 'status' => 0];
    }
    $decoded = json_decode($response, true);
    if ($status >= 200 && $status < 300) {
        return ['ok' => true, 'data' => $decoded, 'status' => $status];
    }
    return ['ok' => false, 'error' => $decoded['msg'] ?? $decoded['message'] ?? $response, 'status' => $status];
}

// Lists every user in the project (Supabase Auth), up to 1000 — fine for a single small
// desktop-app customer base; paginate if this project ever needs more.
function supa_list_users() {
    $res = supa_request('GET', '/auth/v1/admin/users?page=1&per_page=1000');
    if (!$res['ok']) return $res;
    return ['ok' => true, 'data' => $res['data']['users'] ?? []];
}

function supa_get_user($userId) {
    return supa_request('GET', '/auth/v1/admin/users/' . urlencode($userId));
}

// Fetch-then-merge instead of trusting the PUT endpoint's own merge semantics — app_metadata
// is a flat object from GoTrue's point of view, so sending only the changed keys risks wiping
// sibling keys (e.g. `features`) depending on how the merge is implemented server-side.
function supa_update_user($userId, $appMetaChanges = [], $userMetaChanges = []) {
    $current = supa_get_user($userId);
    if (!$current['ok']) return $current;

    $user = $current['data'];
    $appMeta = array_merge($user['app_metadata'] ?? [], $appMetaChanges);
    if (isset($appMetaChanges['features'])) {
        $appMeta['features'] = array_merge($user['app_metadata']['features'] ?? [], $appMetaChanges['features']);
    }
    $userMeta = array_merge($user['user_metadata'] ?? [], $userMetaChanges);

    return supa_request('PUT', '/auth/v1/admin/users/' . urlencode($userId), [
        'app_metadata' => $appMeta,
        'user_metadata' => $userMeta,
    ]);
}

// Most recent last_seen_at + earliest activated_at per user, from the same user_devices table
// the desktop app's heartbeat writes to (see app/src/components/DeviceGate.tsx) —
// service_role bypasses RLS so this sees every user's devices, not just the caller's own
// (which is all the RLS policy on this table otherwise allows).
//
// last_seen_at is a point-in-time "still active as of X" signal, not cumulative usage time —
// the heartbeat only records the most recent ping, it doesn't sum up session durations. If you
// want actual hours-used totals later, that needs a separate events table logging session
// start/end, not just a rolling last-seen timestamp.
function supa_device_info_by_user() {
    $res = supa_request('GET', '/rest/v1/user_devices?select=user_id,last_seen_at,activated_at&order=last_seen_at.desc');
    if (!$res['ok']) return [];
    $map = [];
    foreach ($res['data'] as $row) {
        if (!isset($map[$row['user_id']])) {
            $map[$row['user_id']] = ['last_seen_at' => null, 'activated_at' => null];
        }
        // First row per user (order desc) has the latest last_seen_at.
        if ($map[$row['user_id']]['last_seen_at'] === null) {
            $map[$row['user_id']]['last_seen_at'] = $row['last_seen_at'];
        }
        // activated_at: keep the earliest across all of the user's devices.
        if ($map[$row['user_id']]['activated_at'] === null || $row['activated_at'] < $map[$row['user_id']]['activated_at']) {
            $map[$row['user_id']]['activated_at'] = $row['activated_at'];
        }
    }
    return $map;
}

// Permanently deletes the user from Supabase Auth (cascades to user_devices via
// on delete cascade). Irreversible — the caller (index.php) must require an explicit confirm
// before hitting this.
function supa_delete_user($userId) {
    return supa_request('DELETE', '/auth/v1/admin/users/' . urlencode($userId));
}
