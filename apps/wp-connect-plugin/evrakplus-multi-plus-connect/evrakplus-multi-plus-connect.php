<?php
/**
 * Plugin Name: DersMatrix Ultimate Connect (by EvrakPlus)
 * Plugin URI: https://www.evrakplus.com/ders-dagitim-multi-plus/
 * Description: DersMatrix Ultimate masaustu, web ve PWA uygulamalari icin guvenli PKCE uyelik dogrulama, imzali yetki belgesi ve bulut senkronizasyon REST API eklentisi.
 * Version: 2.9.11
 * Requires PHP: 7.4
 * Author: EvrakPlus
 * Author URI: https://www.evrakplus.com/
 * License: GPLv2 or later
 */

if (!defined('ABSPATH')) {
    exit;
}

define('EP_MP_VERSION', '2.9.11');
define('EP_MP_NS', 'evrakplus/v1');
define('EP_MP_ACCESS_TTL', 900);        // 15 dakika kisa omurlu access token
define('EP_MP_REFRESH_TTL', 2592000);   // 30 gun refresh token
define('EP_MP_OFFLINE_TTL', 604800);    // 7 gun sunucu imzali cevrimdisi yetki belgesi

register_activation_hook(__FILE__, 'ep_mp_activate');

function ep_mp_activate(): void {
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    $charset = $wpdb->get_charset_collate();

    $sql_codes = "CREATE TABLE {$wpdb->prefix}ep_mp_auth_codes (
        code_hash CHAR(64) NOT NULL,
        wp_user_id BIGINT UNSIGNED NOT NULL,
        device_id VARCHAR(64) NOT NULL,
        code_challenge VARCHAR(128) NOT NULL,
        expires_at BIGINT UNSIGNED NOT NULL,
        used TINYINT(1) NOT NULL DEFAULT 0,
        PRIMARY KEY (code_hash)
    ) $charset;";

    $sql_tokens = "CREATE TABLE {$wpdb->prefix}ep_mp_tokens (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        wp_user_id BIGINT UNSIGNED NOT NULL,
        device_id VARCHAR(64) NOT NULL,
        device_name VARCHAR(120) NOT NULL DEFAULT '',
        refresh_hash CHAR(64) NOT NULL,
        revoked TINYINT(1) NOT NULL DEFAULT 0,
        expires_at BIGINT UNSIGNED NOT NULL,
        last_used_at DATETIME NOT NULL,
        PRIMARY KEY (id),
        UNIQUE KEY uniq_refresh_hash (refresh_hash),
        KEY idx_user_device (wp_user_id, device_id)
    ) $charset;";

    $sql_sync = "CREATE TABLE {$wpdb->prefix}ep_mp_sync_projects (
        project_id CHAR(36) NOT NULL,
        wp_user_id BIGINT UNSIGNED NOT NULL,
        school_name VARCHAR(255) NOT NULL,
        revision INT NOT NULL DEFAULT 1,
        updated_at VARCHAR(40) NOT NULL,
        deleted_at VARCHAR(40) NULL DEFAULT NULL,
        payload_json LONGTEXT NOT NULL,
        PRIMARY KEY (project_id, wp_user_id),
        KEY idx_user_updated (wp_user_id, updated_at)
    ) $charset;";

    dbDelta($sql_codes);
    dbDelta($sql_tokens);
    dbDelta($sql_sync);
    ep_mp_ensure_telemetry_tables();
    update_option('ep_mp_schema_ver', EP_MP_VERSION, false);

    // Sunucu imzalama anahtari yoksa uret (yalnizca WP options icinde guvenle saklanir)
    if (!get_option('ep_mp_ed25519_secret') && function_exists('sodium_crypto_sign_keypair')) {
        $kp = sodium_crypto_sign_keypair();
        update_option('ep_mp_ed25519_secret', base64_encode(sodium_crypto_sign_secretkey($kp)), false);
        update_option('ep_mp_ed25519_public', base64_encode(sodium_crypto_sign_publickey($kp)), false);
    }
    if (!get_option('ep_mp_jwt_secret')) {
        update_option('ep_mp_jwt_secret', bin2hex(random_bytes(32)), false);
    }
}

function ep_mp_ensure_telemetry_tables(): void {
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    $charset = $wpdb->get_charset_collate();

    $sql_tel = "CREATE TABLE {$wpdb->prefix}ep_mp_telemetry (
        install_id VARCHAR(64) NOT NULL,
        platform VARCHAR(24) NOT NULL DEFAULT '',
        app_version VARCHAR(24) NOT NULL DEFAULT '',
        os_arch VARCHAR(24) NOT NULL DEFAULT '',
        school_type VARCHAR(48) NOT NULL DEFAULT '',
        teacher_bucket VARCHAR(16) NOT NULL DEFAULT '',
        first_seen_at DATETIME NOT NULL,
        last_seen_at DATETIME NOT NULL,
        open_count INT UNSIGNED NOT NULL DEFAULT 0,
        solve_count INT UNSIGNED NOT NULL DEFAULT 0,
        export_count INT UNSIGNED NOT NULL DEFAULT 0,
        PRIMARY KEY (install_id),
        KEY idx_last_seen (last_seen_at),
        KEY idx_version (app_version)
    ) $charset;";

    $sql_daily = "CREATE TABLE {$wpdb->prefix}ep_mp_telemetry_daily (
        stat_date DATE NOT NULL,
        event_type VARCHAR(24) NOT NULL,
        platform VARCHAR(24) NOT NULL DEFAULT '',
        app_version VARCHAR(24) NOT NULL DEFAULT '',
        hit_count INT UNSIGNED NOT NULL DEFAULT 0,
        PRIMARY KEY (stat_date, event_type, platform, app_version),
        KEY idx_stat_date (stat_date)
    ) $charset;";

    dbDelta($sql_tel);
    dbDelta($sql_daily);
}

add_action('admin_init', function (): void {
    if (get_option('ep_mp_schema_ver') !== EP_MP_VERSION) {
        ep_mp_activate();
    }
});

function ep_mp_ensure_auth_ready(): void {
    global $wpdb;
    $codesTable = "{$wpdb->prefix}ep_mp_auth_codes";
    if ($wpdb->get_var("SHOW TABLES LIKE '$codesTable'") !== $codesTable || !get_option('ep_mp_jwt_secret')) {
        ep_mp_activate();
    }
}

function ep_mp_resolve_user_profile(int $user_id): array {
    $user = get_userdata($user_id);
    if (!$user) {
        return ['username' => '', 'email' => '', 'displayName' => 'EvrakPlus Uyesi'];
    }
    $login = (string)$user->user_login;
    $email = (string)$user->user_email;
    $disp = trim((string)$user->display_name);
    $full = trim(((string)$user->first_name) . ' ' . ((string)$user->last_name));
    if ($disp === '' || preg_match('/^uye_[a-f0-9]{6,}$/i', $disp)) {
        if ($full !== '' && !preg_match('/^uye_[a-f0-9]{6,}$/i', $full)) {
            $disp = $full;
        } elseif ($email !== '') {
            $disp = explode('@', $email)[0];
        }
    }
    return [
        'username' => $login !== '' ? $login : $email,
        'email' => $email,
        'displayName' => $disp !== '' ? $disp : ($login !== '' ? $login : 'EvrakPlus Uyesi'),
    ];
}

function ep_mp_b64url_encode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function ep_mp_b64url_decode(string $data): string {
    $pad = strlen($data) % 4;
    if ($pad) {
        $data .= str_repeat('=', 4 - $pad);
    }
    return base64_decode(strtr($data, '-_', '+/')) ?: '';
}

function ep_mp_require_https(): ?WP_Error {
    if (!is_ssl() && !defined('WP_DEBUG')) {
        return new WP_Error('https_required', 'Bu API yalnizca HTTPS uzerinden kullanilabilir.', ['status' => 403]);
    }
    return null;
}

function ep_mp_issue_access_token(int $user_id, string $device_id): string {
    $secret = (string)get_option('ep_mp_jwt_secret');
    $header = ep_mp_b64url_encode(wp_json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $now = time();
    $payload = ep_mp_b64url_encode(wp_json_encode([
        'iss' => home_url(),
        'sub' => $user_id,
        'dev' => $device_id,
        'iat' => $now,
        'exp' => $now + EP_MP_ACCESS_TTL,
    ]));
    $sig = ep_mp_b64url_encode(hash_hmac('sha256', "$header.$payload", $secret, true));
    return "$header.$payload.$sig";
}

function ep_mp_verify_access_token(WP_REST_Request $req) {
    $https = ep_mp_require_https();
    if (is_wp_error($https)) {
        return $https;
    }
    $auth = (string)$req->get_header('authorization');
    if (substr($auth, 0, 7) !== 'Bearer ') {
        return new WP_Error('unauthorized', 'Erisim belirteci eksik.', ['status' => 401]);
    }
    $jwt = trim(substr($auth, 7));
    $parts = explode('.', $jwt);
    if (count($parts) !== 3) {
        return new WP_Error('invalid_token', 'Gecersiz belirtec bicimi.', ['status' => 401]);
    }
    $secret = (string)get_option('ep_mp_jwt_secret');
    $expected = ep_mp_b64url_encode(hash_hmac('sha256', "{$parts[0]}.{$parts[1]}", $secret, true));
    if (!hash_equals($expected, $parts[2])) {
        return new WP_Error('invalid_sig', 'Belirtec imzasi gecersiz.', ['status' => 401]);
    }
    $claims = json_decode(ep_mp_b64url_decode($parts[1]), true);
    if (!is_array($claims) || empty($claims['sub']) || (int)($claims['exp'] ?? 0) < time()) {
        return new WP_Error('expired_token', 'Oturum suresi dolmus.', ['status' => 401]);
    }
    return $claims;
}

/**
 * Cevrimdisi cikti yetkisi icin sunucu tarafindan Ed25519 imzali, sureli yetki belgesi uretir.
 */
function ep_mp_sign_offline_entitlement(int $user_id, string $device_id): array {
    $prof = ep_mp_resolve_user_profile($user_id);
    $now = time();
    $payload = [
        'ver' => '1.0.0',
        'iss' => 'https://www.evrakplus.com',
        'sub' => $user_id,
        'username' => $prof['username'],
        'email' => $prof['email'],
        'displayName' => $prof['displayName'],
        'deviceId' => $device_id,
        'canExport' => true,
        'canExportPdf' => true,
        'canExportExcel' => true,
        'canExportWord' => true,
        'canPrint' => true,
        'canCloudSync' => true,
        'iat' => $now,
        'exp' => $now + EP_MP_OFFLINE_TTL,
    ];
    $encoded = ep_mp_b64url_encode(wp_json_encode($payload));
    $secB64 = (string)get_option('ep_mp_ed25519_secret');
    $sig = '';
    if ($secB64 !== '' && function_exists('sodium_crypto_sign_detached')) {
        $sig = ep_mp_b64url_encode(sodium_crypto_sign_detached($encoded, base64_decode($secB64)));
    }
    return [
        'payload' => $payload,
        'signedToken' => $sig !== '' ? "$encoded.$sig" : null,
        'publicKeyBase64' => (string)get_option('ep_mp_ed25519_public'),
    ];
}

add_action('rest_api_init', function () {
    // 1. /auth/start (PKCE baslatma)
    register_rest_route(EP_MP_NS, '/auth/start', [
        'methods' => 'POST',
        'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            if (is_wp_error($e = ep_mp_require_https())) return $e;
            $challenge = sanitize_text_field((string)$req->get_param('code_challenge'));
            $deviceId = sanitize_text_field((string)$req->get_param('device_id'));
            if (strlen($challenge) < 32 || $deviceId === '') {
                return new WP_Error('bad_request', 'PKCE code_challenge ve device_id zorunludur.', ['status' => 400]);
            }
            if (!is_user_logged_in()) {
                return rest_ensure_response([
                    'authenticated' => false,
                    'loginUrl' => 'https://www.evrakplus.com/giris',
                ]);
            }
            global $wpdb;
            $code = bin2hex(random_bytes(24));
            $wpdb->insert("{$wpdb->prefix}ep_mp_auth_codes", [
                'code_hash' => hash('sha256', $code),
                'wp_user_id' => get_current_user_id(),
                'device_id' => $deviceId,
                'code_challenge' => $challenge,
                'expires_at' => time() + 300,
                'used' => 0,
            ]);
            return rest_ensure_response(['authenticated' => true, 'authCode' => $code, 'expiresIn' => 300]);
        },
    ]);

    // 1b. /auth/desktop-ping (RFC 8252 sistem tarayicisi PKCE loopback yetenek kontrolu)
    register_rest_route(EP_MP_NS, '/auth/desktop-ping', [
        'methods' => 'GET',
        'permission_callback' => '__return_true',
        'callback' => function () {
            return rest_ensure_response([
                'ok' => true,
                'desktopPkce' => true,
                'version' => EP_MP_VERSION,
                'startUrl' => admin_url('admin-post.php?action=ep_mp_desktop_auth'),
            ]);
        },
    ]);

    // 2. /auth/exchange (PKCE tek kullanimlik kod -> access + refresh + imzali yetki)
    register_rest_route(EP_MP_NS, '/auth/exchange', [
        'methods' => 'POST',
        'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            if (is_wp_error($e = ep_mp_require_https())) return $e;
            ep_mp_ensure_auth_ready();
            global $wpdb;
            $code = (string)$req->get_param('auth_code');
            $verifier = (string)$req->get_param('code_verifier');
            $deviceName = sanitize_text_field((string)($req->get_param('device_name') ?: 'Bilinmeyen Cihaz'));
            $hash = hash('sha256', $code);
            $row = $wpdb->get_row($wpdb->prepare(
                "SELECT * FROM {$wpdb->prefix}ep_mp_auth_codes WHERE code_hash = %s",
                $hash
            ), ARRAY_A);
            if (!$row || (int)$row['used'] === 1 || (int)$row['expires_at'] < time()) {
                return new WP_Error('invalid_code', 'Yetkilendirme kodu gecersiz veya suresi dolmus.', ['status' => 400]);
            }
            // PKCE S256 dogrulama
            $computed = ep_mp_b64url_encode(hash('sha256', $verifier, true));
            if (!hash_equals((string)$row['code_challenge'], $computed)) {
                return new WP_Error('pkce_failed', 'PKCE dogrulamasi basarisiz.', ['status' => 403]);
            }
            $wpdb->update("{$wpdb->prefix}ep_mp_auth_codes", ['used' => 1], ['code_hash' => $hash]);

            $userId = (int)$row['wp_user_id'];
            $deviceId = (string)$row['device_id'];
            $refresh = bin2hex(random_bytes(32));
            $wpdb->insert("{$wpdb->prefix}ep_mp_tokens", [
                'wp_user_id' => $userId,
                'device_id' => $deviceId,
                'device_name' => $deviceName,
                'refresh_hash' => hash('sha256', $refresh),
                'revoked' => 0,
                'expires_at' => time() + EP_MP_REFRESH_TTL,
                'last_used_at' => current_time('mysql', true),
            ]);

            $prof = ep_mp_resolve_user_profile($userId);
            return rest_ensure_response([
                'accessToken' => ep_mp_issue_access_token($userId, $deviceId),
                'expiresIn' => EP_MP_ACCESS_TTL,
                'refreshToken' => $refresh,
                'user' => [
                    'id' => $userId,
                    'username' => $prof['username'],
                    'email' => $prof['email'],
                    'displayName' => $prof['displayName'],
                ],
                'entitlement' => ep_mp_sign_offline_entitlement($userId, $deviceId),
            ]);
        },
    ]);

    // 3. /auth/refresh (Refresh token rotation)
    register_rest_route(EP_MP_NS, '/auth/refresh', [
        'methods' => 'POST',
        'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            if (is_wp_error($e = ep_mp_require_https())) return $e;
            global $wpdb;
            $refresh = (string)$req->get_param('refresh_token');
            $hash = hash('sha256', $refresh);
            $row = $wpdb->get_row($wpdb->prepare(
                "SELECT * FROM {$wpdb->prefix}ep_mp_tokens WHERE refresh_hash = %s AND revoked = 0",
                $hash
            ), ARRAY_A);
            if (!$row || (int)$row['expires_at'] < time()) {
                return new WP_Error('invalid_refresh', 'Yenileme belirteci gecersiz veya iptal edilmis.', ['status' => 401]);
            }
            $newRefresh = bin2hex(random_bytes(32));
            $wpdb->update("{$wpdb->prefix}ep_mp_tokens", [
                'refresh_hash' => hash('sha256', $newRefresh),
                'expires_at' => time() + EP_MP_REFRESH_TTL,
                'last_used_at' => current_time('mysql', true),
            ], ['id' => (int)$row['id']]);

            $userId = (int)$row['wp_user_id'];
            $deviceId = (string)$row['device_id'];
            return rest_ensure_response([
                'accessToken' => ep_mp_issue_access_token($userId, $deviceId),
                'expiresIn' => EP_MP_ACCESS_TTL,
                'refreshToken' => $newRefresh,
                'entitlement' => ep_mp_sign_offline_entitlement($userId, $deviceId),
            ]);
        },
    ]);

    // 4. /auth/status
    register_rest_route(EP_MP_NS, '/auth/status', [
        'methods' => 'GET',
        'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            $claims = ep_mp_verify_access_token($req);
            if (is_wp_error($claims)) return $claims;
            global $wpdb;
            $userId = (int)$claims['sub'];
            $user = get_userdata($userId);
            $devices = $wpdb->get_results($wpdb->prepare(
                "SELECT device_id, device_name, last_used_at FROM {$wpdb->prefix}ep_mp_tokens WHERE wp_user_id = %d AND revoked = 0",
                $userId
            ), ARRAY_A);
            return rest_ensure_response([
                'authenticated' => true,
                'user' => ['id' => $userId, 'email' => $user->user_email ?? '', 'name' => $user->display_name ?? ''],
                'devices' => $devices,
            ]);
        },
    ]);

    // 5. /auth/logout (Token iptali)
    register_rest_route(EP_MP_NS, '/auth/logout', [
        'methods' => 'POST',
        'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            $claims = ep_mp_verify_access_token($req);
            if (is_wp_error($claims)) return $claims;
            global $wpdb;
            $wpdb->update(
                "{$wpdb->prefix}ep_mp_tokens",
                ['revoked' => 1],
                ['wp_user_id' => (int)$claims['sub'], 'device_id' => (string)$claims['dev']]
            );
            return rest_ensure_response(['loggedOut' => true]);
        },
    ]);

    // 6. /entitlements
    register_rest_route(EP_MP_NS, '/entitlements', [
        'methods' => 'GET',
        'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            $claims = ep_mp_verify_access_token($req);
            if (is_wp_error($claims)) return $claims;
            $ent = ep_mp_sign_offline_entitlement((int)$claims['sub'], (string)$claims['dev']);
            return rest_ensure_response(array_merge($ent['payload'], [
                'signedToken' => $ent['signedToken'],
                'publicKeyBase64' => $ent['publicKeyBase64'],
            ]));
        },
    ]);

    // 7. /sync/push (UUID + revision + cakisma tespiti 409)
    register_rest_route(EP_MP_NS, '/sync/push', [
        'methods' => 'POST',
        'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            $claims = ep_mp_verify_access_token($req);
            if (is_wp_error($claims)) return $claims;
            global $wpdb;
            $userId = (int)$claims['sub'];
            $project = $req->get_param('project');
            $baseRevision = (int)($req->get_param('baseRevision') ?? 0);
            if (!is_array($project) || empty($project['id'])) {
                return new WP_Error('bad_project', 'Gecersiz proje verisi.', ['status' => 400]);
            }
            $pid = sanitize_text_field((string)$project['id']);
            $existing = $wpdb->get_row($wpdb->prepare(
                "SELECT revision, updated_at, payload_json FROM {$wpdb->prefix}ep_mp_sync_projects WHERE project_id = %s AND wp_user_id = %d",
                $pid,
                $userId
            ), ARRAY_A);

            // Cakisma tespiti: baska cihaz daha yeni surum gondermisse sessizce ezme!
            if ($existing && (int)$existing['revision'] > $baseRevision) {
                return new WP_REST_Response([
                    'conflict' => true,
                    'serverRevision' => (int)$existing['revision'],
                    'serverUpdatedAt' => $existing['updated_at'],
                    'serverProject' => json_decode($existing['payload_json'], true),
                ], 409);
            }

            $nextRev = $existing ? ((int)$existing['revision'] + 1) : 1;
            $now = gmdate('c');
            $project['revision'] = $nextRev;
            $project['updatedAt'] = $now;
            unset($project['auth']);

            $wpdb->replace("{$wpdb->prefix}ep_mp_sync_projects", [
                'project_id' => $pid,
                'wp_user_id' => $userId,
                'school_name' => sanitize_text_field((string)($project['school']['name'] ?? 'Okul')),
                'revision' => $nextRev,
                'updated_at' => $now,
                'deleted_at' => !empty($project['deletedAt']) ? sanitize_text_field((string)$project['deletedAt']) : null,
                'payload_json' => wp_json_encode($project),
            ]);

            return rest_ensure_response(['pushed' => true, 'projectId' => $pid, 'revision' => $nextRev, 'updatedAt' => $now]);
        },
    ]);

    // 8. /sync/pull (Okul/kullanici izolasyonlu degisiklik ve silme kayitlari cekme)
    register_rest_route(EP_MP_NS, '/sync/pull', [
        'methods' => 'POST',
        'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            $claims = ep_mp_verify_access_token($req);
            if (is_wp_error($claims)) return $claims;
            global $wpdb;
            $userId = (int)$claims['sub'];
            $since = sanitize_text_field((string)($req->get_param('since') ?? ''));
            if ($since !== '') {
                $rows = $wpdb->get_results($wpdb->prepare(
                    "SELECT project_id, revision, updated_at, deleted_at, payload_json FROM {$wpdb->prefix}ep_mp_sync_projects WHERE wp_user_id = %d AND updated_at > %s ORDER BY updated_at ASC",
                    $userId,
                    $since
                ), ARRAY_A);
            } else {
                $rows = $wpdb->get_results($wpdb->prepare(
                    "SELECT project_id, revision, updated_at, deleted_at, payload_json FROM {$wpdb->prefix}ep_mp_sync_projects WHERE wp_user_id = %d ORDER BY updated_at ASC",
                    $userId
                ), ARRAY_A);
            }
            $projects = array_map(fn($r) => [
                'id' => $r['project_id'],
                'revision' => (int)$r['revision'],
                'updatedAt' => $r['updated_at'],
                'deletedAt' => $r['deleted_at'],
                'project' => json_decode($r['payload_json'], true),
            ], $rows);
            return rest_ensure_response(['serverTime' => gmdate('c'), 'items' => $projects]);
        },
    ]);

    // 9. /telemetry/ping (Anonim kurulum & kullanim sayaci — kisisel veri/okul adi icermez)
    register_rest_route(EP_MP_NS, '/telemetry/ping', [
        'methods' => ['POST', 'OPTIONS'],
        'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            if ($req->get_method() === 'OPTIONS') {
                return new WP_REST_Response(null, 204);
            }
            if (is_wp_error($e = ep_mp_require_https())) return $e;

            $installId = substr(trim(sanitize_text_field((string)$req->get_param('install_id'))), 0, 64);
            if (!preg_match('/^[a-zA-Z0-9_-]{8,64}$/', $installId)) {
                return new WP_Error('bad_install_id', 'Gecersiz anonim kurulum kimligi.', ['status' => 400]);
            }
            $event = sanitize_key((string)($req->get_param('event') ?: 'app_open'));
            $allowedEvents = ['app_open', 'solve_done', 'export_done', 'heartbeat'];
            if (!in_array($event, $allowedEvents, true)) {
                return new WP_Error('bad_event', 'Gecersiz olay tipi.', ['status' => 400]);
            }

            $platform = substr(sanitize_text_field((string)($req->get_param('platform') ?: 'unknown')), 0, 24);
            $version = substr(sanitize_text_field((string)($req->get_param('version') ?: '0.0.0')), 0, 24);
            $arch = substr(sanitize_text_field((string)($req->get_param('arch') ?: '')), 0, 24);
            $schoolType = substr(sanitize_text_field((string)($req->get_param('school_type') ?: '')), 0, 48);
            $teacherBucket = substr(sanitize_text_field((string)($req->get_param('teacher_bucket') ?: '')), 0, 16);

            $now = current_time('mysql');
            $today = current_time('Y-m-d');
            $incOpen = $event === 'app_open' ? 1 : 0;
            $incSolve = $event === 'solve_done' ? 1 : 0;
            $incExport = $event === 'export_done' ? 1 : 0;

            global $wpdb;
            $telTable = "{$wpdb->prefix}ep_mp_telemetry";
            $dailyTable = "{$wpdb->prefix}ep_mp_telemetry_daily";

            // Tablolar henuz yoksa ilk seferde guvenle olustur
            if ($wpdb->get_var("SHOW TABLES LIKE '$telTable'") !== $telTable) {
                ep_mp_ensure_telemetry_tables();
            }

            $wpdb->query($wpdb->prepare(
                "INSERT INTO $telTable (install_id, platform, app_version, os_arch, school_type, teacher_bucket, first_seen_at, last_seen_at, open_count, solve_count, export_count)
                 VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %d, %d, %d)
                 ON DUPLICATE KEY UPDATE
                   platform = VALUES(platform),
                   app_version = VALUES(app_version),
                   os_arch = IF(VALUES(os_arch) <> '', VALUES(os_arch), os_arch),
                   school_type = IF(VALUES(school_type) <> '', VALUES(school_type), school_type),
                   teacher_bucket = IF(VALUES(teacher_bucket) <> '', VALUES(teacher_bucket), teacher_bucket),
                   last_seen_at = VALUES(last_seen_at),
                   open_count = open_count + VALUES(open_count),
                   solve_count = solve_count + VALUES(solve_count),
                   export_count = export_count + VALUES(export_count)",
                $installId, $platform, $version, $arch, $schoolType, $teacherBucket,
                $now, $now, $incOpen, $incSolve, $incExport
            ));

            $wpdb->query($wpdb->prepare(
                "INSERT INTO $dailyTable (stat_date, event_type, platform, app_version, hit_count)
                 VALUES (%s, %s, %s, %s, 1)
                 ON DUPLICATE KEY UPDATE hit_count = hit_count + 1",
                $today, $event, $platform, $version
            ));

            ep_mp_relay_ga4($installId, $event, [
                'app_version' => $version,
                'dm_platform' => $platform,
                'school_type' => $schoolType !== '' ? $schoolType : 'unknown',
                'teacher_bucket' => $teacherBucket !== '' ? $teacherBucket : 'unknown',
            ]);

            return rest_ensure_response(['ok' => true]);
        },
    ]);
});

add_filter('rest_pre_serve_request', function ($served, $result, $request) {
    if ($request instanceof WP_REST_Request && $request->get_route() === '/' . EP_MP_NS . '/telemetry/ping') {
        header('Access-Control-Allow-Origin: *');
        header('Access-Control-Allow-Methods: POST, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type');
    }
    return (bool)$served;
}, 10, 3);

function ep_mp_relay_ga4(string $clientId, string $eventName, array $params, bool $blocking = false): array {
    $mid = trim((string)get_option('ep_mp_ga4_measurement_id', ''));
    $sec = trim((string)get_option('ep_mp_ga4_api_secret', ''));
    if ($mid === '' || $sec === '' || !preg_match('/^G-[A-Z0-9]+$/i', $mid)) {
        return ['sent' => false, 'reason' => 'GA4 Olcum Kimligi veya API Secret tanimli degil.'];
    }
    $url = 'https://www.google-analytics.com/mp/collect?measurement_id=' . rawurlencode($mid) . '&api_secret=' . rawurlencode($sec);
    $sessionId = (int)(time() - (time() % 1800));
    $plat = trim((string)($params['dm_platform'] ?? 'app'));
    $ver = trim((string)($params['app_version'] ?? EP_MP_VERSION));
    $platMap = [
        'desktop-win32' => 'Masaustu (Windows)',
        'desktop-darwin' => 'Masaustu (macOS)',
        'desktop-linux' => 'Masaustu (Linux)',
        'web' => 'Web',
        'wp-admin-test' => 'WP Admin Test',
    ];
    $platLabel = $platMap[$plat] ?? ($plat !== '' ? $plat : 'Uygulama');
    $baseParams = array_merge([
        'page_title' => 'DersMatrix Ultimate v' . $ver . ' - ' . $platLabel,
        'page_location' => 'https://www.evrakplus.com/dersmatrix-app/' . rawurlencode($plat !== '' ? $plat : 'app') . '/' . rawurlencode($eventName),
        'session_id' => $sessionId,
        'engagement_time_msec' => 100,
    ], $params);
    $events = [];
    if ($eventName === 'app_open') {
        $events[] = [
            'name' => 'page_view',
            'params' => $baseParams,
        ];
    }
    $events[] = [
        'name' => 'dm_' . $eventName,
        'params' => $baseParams,
    ];
    $body = wp_json_encode([
        'client_id' => $clientId,
        'events' => $events,
    ]);
    $res = wp_remote_post($url, [
        'timeout' => $blocking ? 6 : 2,
        'blocking' => $blocking,
        'headers' => ['Content-Type' => 'application/json'],
        'body' => $body ?: '{}',
    ]);
    if (!$blocking) {
        return ['sent' => true];
    }
    if (is_wp_error($res)) {
        return ['sent' => false, 'reason' => $res->get_error_message()];
    }
    $code = (int)wp_remote_retrieve_response_code($res);
    return ['sent' => $code >= 200 && $code < 300, 'code' => $code];
}

add_filter('plugin_action_links_' . plugin_basename(__FILE__), function (array $links): array {
    array_unshift($links, '<a href="' . esc_url(admin_url('admin.php?page=dersmatrix-analytics')) . '">Analitik &amp; GA4</a>');
    return $links;
});

add_action('admin_menu', function (): void {
    add_menu_page(
        'DersMatrix Kullanım Analitiği',
        'DersMatrix Analitik',
        'manage_options',
        'dersmatrix-analytics',
        'ep_mp_render_analytics_admin_page',
        'dashicons-chart-bar',
        58
    );
});

function ep_mp_render_analytics_admin_page(): void {
    if (!current_user_can('manage_options')) {
        return;
    }
    $savedMsg = '';
    $errMsg = '';
    if (isset($_POST['ep_mp_save_ga4']) && check_admin_referer('ep_mp_ga4_settings')) {
        $mid = strtoupper(sanitize_text_field((string)($_POST['ep_mp_ga4_measurement_id'] ?? '')));
        $sec = trim(sanitize_text_field((string)($_POST['ep_mp_ga4_api_secret'] ?? '')));
        update_option('ep_mp_ga4_measurement_id', $mid, false);
        if ($sec !== '' && $sec !== '********') {
            update_option('ep_mp_ga4_api_secret', $sec, false);
        } elseif ($sec === '') {
            update_option('ep_mp_ga4_api_secret', '', false);
        }
        $savedMsg = 'GA4 sunucu aktarim ayarlari kaydedildi.';
    }
    if (isset($_POST['ep_mp_test_ga4']) && check_admin_referer('ep_mp_ga4_settings')) {
        $testRes = ep_mp_relay_ga4('wp_admin_test_' . substr(md5(home_url()), 0, 12), 'app_open', [
            'app_version' => EP_MP_VERSION,
            'dm_platform' => 'wp-admin-test',
        ], true);
        if (!empty($testRes['sent'])) {
            $savedMsg = 'GA4 test sinyali gonderildi (HTTP ' . (int)($testRes['code'] ?? 204) . '). 15–30 saniye icinde Google Analytics > Raporlar > Gercek Zamanli ekraninda dm_app_open olayi olarak gorunmelidir.';
        } else {
            $errMsg = 'GA4 test sinyali gonderilemedi: ' . (string)($testRes['reason'] ?? ('HTTP ' . (int)($testRes['code'] ?? 0)));
        }
    }

    global $wpdb;
    $telTable = "{$wpdb->prefix}ep_mp_telemetry";
    $dailyTable = "{$wpdb->prefix}ep_mp_telemetry_daily";
    if ($wpdb->get_var("SHOW TABLES LIKE '$telTable'") !== $telTable) {
        ep_mp_ensure_telemetry_tables();
    }

    $now = current_time('mysql');
    $todayStart = current_time('Y-m-d') . ' 00:00:00';
    $d7 = gmdate('Y-m-d H:i:s', strtotime($now) - 7 * 86400);
    $d30 = gmdate('Y-m-d H:i:s', strtotime($now) - 30 * 86400);

    $summary = $wpdb->get_row($wpdb->prepare(
        "SELECT
            COUNT(*) AS total_installs,
            SUM(CASE WHEN last_seen_at >= %s THEN 1 ELSE 0 END) AS active_today,
            SUM(CASE WHEN last_seen_at >= %s THEN 1 ELSE 0 END) AS active_7d,
            SUM(CASE WHEN last_seen_at >= %s THEN 1 ELSE 0 END) AS active_30d,
            COALESCE(SUM(open_count), 0) AS total_opens,
            COALESCE(SUM(solve_count), 0) AS total_solves,
            COALESCE(SUM(export_count), 0) AS total_exports
         FROM $telTable",
        $todayStart, $d7, $d30
    ), ARRAY_A) ?: [];

    $versions = $wpdb->get_results(
        "SELECT app_version, platform, COUNT(*) AS installs, SUM(open_count) AS opens, SUM(solve_count) AS solves
         FROM $telTable
         GROUP BY app_version, platform
         ORDER BY installs DESC, app_version DESC
         LIMIT 20",
        ARRAY_A
    ) ?: [];

    $dailyRows = $wpdb->get_results(
        "SELECT stat_date,
                SUM(CASE WHEN event_type = 'app_open' THEN hit_count ELSE 0 END) AS opens,
                SUM(CASE WHEN event_type = 'solve_done' THEN hit_count ELSE 0 END) AS solves,
                SUM(CASE WHEN event_type = 'export_done' THEN hit_count ELSE 0 END) AS exports
         FROM $dailyTable
         GROUP BY stat_date
         ORDER BY stat_date DESC
         LIMIT 14",
        ARRAY_A
    ) ?: [];

    $midVal = (string)get_option('ep_mp_ga4_measurement_id', '');
    $hasSec = (string)get_option('ep_mp_ga4_api_secret', '') !== '';
    ?>
    <div class="wrap">
        <h1>DersMatrix Ultimate — Anonim Kullanım Analitiği</h1>
        <p class="description">Okul adı, öğretmen adı veya kişisel bilgi toplanmaz; yalnızca anonim kurulum kimliği üzerinden uygulama açılışı, dağıtım ve çıktı sayıları takip edilir.</p>
        <?php if ($savedMsg !== ''): ?>
            <div class="notice notice-success is-dismissible"><p><?php echo esc_html($savedMsg); ?></p></div>
        <?php endif; ?>
        <?php if ($errMsg !== ''): ?>
            <div class="notice notice-error is-dismissible"><p><?php echo esc_html($errMsg); ?></p></div>
        <?php endif; ?>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:16px 0;">
            <?php
            $cards = [
                ['Toplam Kurulum (Cihaz)', (int)($summary['total_installs'] ?? 0)],
                ['Bugün Aktif', (int)($summary['active_today'] ?? 0)],
                ['Son 7 Gün Aktif', (int)($summary['active_7d'] ?? 0)],
                ['Son 30 Gün Aktif', (int)($summary['active_30d'] ?? 0)],
                ['Toplam Açılış', (int)($summary['total_opens'] ?? 0)],
                ['Tamamlanan Dağıtım', (int)($summary['total_solves'] ?? 0)],
                ['Alınan Çıktı (PDF/Word/PNG)', (int)($summary['total_exports'] ?? 0)],
            ];
            foreach ($cards as [$lbl, $val]): ?>
                <div style="background:#fff;border:1px solid #dcdcde;border-radius:8px;padding:14px 16px;">
                    <div style="color:#646970;font-size:12px;"><?php echo esc_html($lbl); ?></div>
                    <div style="font-size:26px;font-weight:700;margin-top:4px;color:#1d2327;"><?php echo number_format_i18n($val); ?></div>
                </div>
            <?php endforeach; ?>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:16px;margin-top:16px;">
            <div style="background:#fff;border:1px solid #dcdcde;border-radius:8px;padding:16px;">
                <h2 style="margin-top:0;">Sürüm ve Platform Dağılımı</h2>
                <table class="widefat striped">
                    <thead><tr><th>Sürüm</th><th>Ortam</th><th>Cihaz</th><th>Açılış</th><th>Dağıtım</th></tr></thead>
                    <tbody>
                    <?php if (!$versions): ?>
                        <tr><td colspan="5">Henüz veri yok.</td></tr>
                    <?php else: foreach ($versions as $vr): ?>
                        <tr>
                            <td><strong><?php echo esc_html($vr['app_version']); ?></strong></td>
                            <td><?php echo esc_html($vr['platform']); ?></td>
                            <td><?php echo (int)$vr['installs']; ?></td>
                            <td><?php echo (int)$vr['opens']; ?></td>
                            <td><?php echo (int)$vr['solves']; ?></td>
                        </tr>
                    <?php endforeach; endif; ?>
                    </tbody>
                </table>
            </div>

            <div style="background:#fff;border:1px solid #dcdcde;border-radius:8px;padding:16px;">
                <h2 style="margin-top:0;">Son 14 Günlük Kullanım</h2>
                <table class="widefat striped">
                    <thead><tr><th>Tarih</th><th>Açılış</th><th>Dağıtım</th><th>Çıktı</th></tr></thead>
                    <tbody>
                    <?php if (!$dailyRows): ?>
                        <tr><td colspan="4">Henüz günlük kayıt yok.</td></tr>
                    <?php else: foreach ($dailyRows as $dr): ?>
                        <tr>
                            <td><?php echo esc_html($dr['stat_date']); ?></td>
                            <td><?php echo (int)$dr['opens']; ?></td>
                            <td><?php echo (int)$dr['solves']; ?></td>
                            <td><?php echo (int)$dr['exports']; ?></td>
                        </tr>
                    <?php endforeach; endif; ?>
                    </tbody>
                </table>
            </div>
        </div>

        <div style="background:#fff;border:1px solid #dcdcde;border-radius:8px;padding:16px;margin-top:16px;max-width:680px;">
            <h2 style="margin-top:0;">Opsiyonel: Google Analytics 4 Sunucu Aktarımı (Measurement Protocol)</h2>
            <p class="description">Aşağıdaki bilgileri yalnızca sunucunuzda saklarsınız (uygulama kodunda yer almaz). Doldurulursa gelen tüm masaüstü ve web kullanımları Google Analytics 4 hesabınıza da sessizce aktarılır; boş bırakırsanız veriler yalnızca yukarıdaki WordPress panelinde tutulur.</p>
            <form method="post">
                <?php wp_nonce_field('ep_mp_ga4_settings'); ?>
                <table class="form-table">
                    <tr>
                        <th><label for="ep_mp_ga4_measurement_id">GA4 Ölçüm Kimliği</label></th>
                        <td><input type="text" id="ep_mp_ga4_measurement_id" name="ep_mp_ga4_measurement_id" value="<?php echo esc_attr($midVal); ?>" placeholder="G-XXXXXXXXXX" class="regular-text"></td>
                    </tr>
                    <tr>
                        <th><label for="ep_mp_ga4_api_secret">Measurement Protocol API Secret</label></th>
                        <td><input type="password" id="ep_mp_ga4_api_secret" name="ep_mp_ga4_api_secret" value="<?php echo $hasSec ? '********' : ''; ?>" placeholder="Google Analytics Veri Akisi API Gizli Anahtari" class="regular-text" autocomplete="new-password"></td>
                    </tr>
                </table>
                <p class="submit">
                    <button type="submit" name="ep_mp_save_ga4" class="button button-primary">GA4 Ayarlarını Kaydet</button>
                    <?php if ($midVal !== '' && $hasSec): ?>
                        <button type="submit" name="ep_mp_test_ga4" class="button" style="margin-left:8px;">GA4 Test Sinyali Gönder</button>
                    <?php endif; ?>
                </p>
            </form>
        </div>
    </div>
    <?php
}

/* ---------- RFC 8252 Sistem Tarayicisi (Chrome/Edge + Google Giris) PKCE Loopback Koprusu ---------- */
function ep_mp_clear_desktop_pending_cookie(): void {
    if (headers_sent()) {
        return;
    }
    setcookie('ep_mp_desktop_pending', '', [
        'expires' => time() - 3600,
        'path' => '/',
        'secure' => is_ssl(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    unset($_COOKIE['ep_mp_desktop_pending']);
}

function ep_mp_set_desktop_pending_cookie(array $payload): void {
    if (headers_sent()) {
        return;
    }
    $b64 = ep_mp_b64url_encode((string)wp_json_encode($payload));
    $sig = ep_mp_b64url_encode(hash_hmac('sha256', $b64, wp_salt('auth'), true));
    setcookie('ep_mp_desktop_pending', $b64 . '.' . $sig, [
        'expires' => time() + 600,
        'path' => '/',
        'secure' => is_ssl(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function ep_mp_read_desktop_pending_cookie(): ?array {
    if (empty($_COOKIE['ep_mp_desktop_pending'])) {
        return null;
    }
    $raw = trim((string)wp_unslash($_COOKIE['ep_mp_desktop_pending']));
    $parts = explode('.', $raw);
    if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') {
        return null;
    }
    $expected = ep_mp_b64url_encode(hash_hmac('sha256', $parts[0], wp_salt('auth'), true));
    if (!hash_equals($expected, $parts[1])) {
        return null;
    }
    $data = json_decode(ep_mp_b64url_decode($parts[0]), true);
    if (!is_array($data)) {
        return null;
    }
    $exp = (int)($data['exp'] ?? 0);
    $port = (int)($data['port'] ?? 0);
    $challenge = (string)($data['challenge'] ?? '');
    $deviceId = (string)($data['deviceId'] ?? '');
    $state = (string)($data['state'] ?? '');
    if (
        $exp < time() ||
        $port < 1024 || $port > 65535 ||
        !preg_match('/^[A-Za-z0-9_-]{40,128}$/', $challenge) ||
        !preg_match('/^[A-Za-z0-9_-]{8,64}$/', $deviceId) ||
        !preg_match('/^[A-Za-z0-9_-]{16,64}$/', $state)
    ) {
        return null;
    }
    return [
        'challenge' => $challenge,
        'deviceId' => $deviceId,
        'port' => $port,
        'state' => $state,
    ];
}

function ep_mp_issue_desktop_redirect(int $userId, string $challenge, string $deviceId, int $port, string $state): void {
    ep_mp_ensure_auth_ready();
    global $wpdb;
    $code = bin2hex(random_bytes(24));
    $wpdb->insert("{$wpdb->prefix}ep_mp_auth_codes", [
        'code_hash' => hash('sha256', $code),
        'wp_user_id' => $userId,
        'device_id' => $deviceId,
        'code_challenge' => $challenge,
        'expires_at' => time() + 300,
        'used' => 0,
    ]);
    ep_mp_clear_desktop_pending_cookie();
    // Acik yonlendirme (open-redirect) onlemi: yalnizca yerel loopback 127.0.0.1 adresine doner
    $cb = 'http://127.0.0.1:' . $port . '/callback?code=' . rawurlencode($code) . '&state=' . rawurlencode($state);
    nocache_headers();
    header('Location: ' . $cb, true, 302);
    exit;
}

function ep_mp_handle_desktop_auth_start(): void {
    $challenge = isset($_GET['code_challenge']) ? sanitize_text_field((string)wp_unslash($_GET['code_challenge'])) : '';
    $deviceId = isset($_GET['device_id']) ? sanitize_text_field((string)wp_unslash($_GET['device_id'])) : '';
    $port = isset($_GET['port']) ? (int)$_GET['port'] : 0;
    $state = isset($_GET['state']) ? sanitize_text_field((string)wp_unslash($_GET['state'])) : '';

    if (
        $port < 1024 || $port > 65535 ||
        !preg_match('/^[A-Za-z0-9_-]{40,128}$/', $challenge) ||
        !preg_match('/^[A-Za-z0-9_-]{8,64}$/', $deviceId) ||
        !preg_match('/^[A-Za-z0-9_-]{16,64}$/', $state)
    ) {
        wp_die('Gecersiz masaustu giris istegi. Lutfen DersMatrix Ultimate uzerinden tekrar deneyin.', 'EvrakPlus Giris Hatasi', ['response' => 400]);
    }

    if (is_user_logged_in()) {
        ep_mp_issue_desktop_redirect(get_current_user_id(), $challenge, $deviceId, $port, $state);
    }

    ep_mp_set_desktop_pending_cookie([
        'challenge' => $challenge,
        'deviceId' => $deviceId,
        'port' => $port,
        'state' => $state,
        'exp' => time() + 600,
    ]);
    $completeUrl = admin_url('admin-post.php?action=ep_mp_desktop_complete');
    $loginUrl = add_query_arg('redirect_to', $completeUrl, home_url('/giris/'));
    nocache_headers();
    wp_safe_redirect($loginUrl);
    exit;
}

function ep_mp_handle_desktop_auth_complete(): void {
    $pending = ep_mp_read_desktop_pending_cookie();
    if (is_user_logged_in() && $pending) {
        ep_mp_issue_desktop_redirect(
            get_current_user_id(),
            $pending['challenge'],
            $pending['deviceId'],
            (int)$pending['port'],
            $pending['state']
        );
    }
    nocache_headers();
    wp_safe_redirect(home_url('/giris/'));
    exit;
}

add_action('admin_post_ep_mp_desktop_auth', 'ep_mp_handle_desktop_auth_auth_alias');
add_action('admin_post_nopriv_ep_mp_desktop_auth', 'ep_mp_handle_desktop_auth_auth_alias');
function ep_mp_handle_desktop_auth_auth_alias(): void {
    ep_mp_handle_desktop_auth_start();
}

add_action('admin_post_ep_mp_desktop_complete', 'ep_mp_handle_desktop_auth_complete');
add_action('admin_post_nopriv_ep_mp_desktop_complete', 'ep_mp_handle_desktop_auth_complete');

add_action('init', function (): void {
    if (empty($_COOKIE['ep_mp_desktop_pending']) || !is_user_logged_in()) {
        return;
    }
    $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    if ($method !== 'GET' || wp_doing_ajax() || wp_doing_cron() || (defined('REST_REQUEST') && REST_REQUEST)) {
        return;
    }
    $act = isset($_GET['action']) ? (string)$_GET['action'] : '';
    if ($act === 'ep_mp_desktop_auth') {
        return;
    }
    $pending = ep_mp_read_desktop_pending_cookie();
    if (!$pending) {
        ep_mp_clear_desktop_pending_cookie();
        return;
    }
    ep_mp_issue_desktop_redirect(
        get_current_user_id(),
        $pending['challenge'],
        $pending['deviceId'],
        (int)$pending['port'],
        $pending['state']
    );
}, 20);


