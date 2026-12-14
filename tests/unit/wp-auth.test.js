import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  EVRAKPLUS_LOGIN_URL,
  generatePkcePair,
  verifyPkce,
  signOfflineEntitlement,
  verifyOfflineEntitlement,
  getMembershipPromptSpec,
  isGoogleOAuthUrl
} from '../../packages/auth-client/src/index.js';

test('PKCE S256 üretimi, doğru verifier kabulü ve yanlış verifier reddi', () => {
  const { codeVerifier, codeChallenge, method } = generatePkcePair();
  assert.equal(method, 'S256');
  assert.ok(codeVerifier.length >= 43);
  assert.equal(verifyPkce(codeVerifier, codeChallenge), true);
  assert.equal(verifyPkce(codeVerifier + 'x', codeChallenge), false);
});

test('Ed25519 imzalı çevrimdışı yetki belgesi: geçerli doğrulama, tahrifat reddi, süre dolumu ve cihaz uyuşmazlığı', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' });
  const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });

  const now = Math.floor(Date.now() / 1000);
  const token = signOfflineEntitlement({
    sub: 42,
    deviceId: 'win-device-001',
    canExport: true,
    canCloudSync: true,
    iat: now,
    exp: now + 3600
  }, privPem);

  // 1. Geçerli belge
  const ok = verifyOfflineEntitlement(token, pubPem, { expectedDeviceId: 'win-device-001', nowSec: now + 10 });
  assert.equal(ok.valid, true);
  assert.equal(ok.canExport, true);

  // 2. Süre dolumu reddi
  const expired = verifyOfflineEntitlement(token, pubPem, { expectedDeviceId: 'win-device-001', nowSec: now + 7200 });
  assert.equal(expired.valid, false);
  assert.equal(expired.reason, 'EXPIRED');

  // 3. Başka cihazda kullanım reddi
  const wrongDev = verifyOfflineEntitlement(token, pubPem, { expectedDeviceId: 'other-pc', nowSec: now + 10 });
  assert.equal(wrongDev.valid, false);
  assert.equal(wrongDev.reason, 'DEVICE_MISMATCH');

  // 4. Payload tahrifatı (imza bozulması) kesinlikle reddedilmeli
  const [enc, sig] = token.split('.');
  const tampered = `${enc.slice(0, -2)}AA.${sig}`;
  const badSig = verifyOfflineEntitlement(tampered, pubPem, { expectedDeviceId: 'win-device-001', nowSec: now + 10 });
  assert.equal(badSig.valid, false);
  assert.equal(badSig.reason, 'INVALID_SIGNATURE');
});

test('EvrakPlus Multi Plus Connect WP eklentisi 8 zorunlu uç noktayı ve güvenlik kontrollerini içermeli', () => {
  const wpFile = path.resolve('apps/wp-connect-plugin/evrakplus-multi-plus-connect/evrakplus-multi-plus-connect.php');
  assert.equal(fs.existsSync(wpFile), true);
  const src = fs.readFileSync(wpFile, 'utf8');

  for (const ep of ['/auth/start', '/auth/exchange', '/auth/refresh', '/auth/status', '/auth/logout', '/entitlements', '/sync/push', '/sync/pull']) {
    assert.ok(src.includes(ep), `Eksik WP REST uç noktası: ${ep}`);
  }
  assert.ok(src.includes('ep_mp_require_https'));
  assert.ok(src.includes('code_challenge'));
  assert.ok(src.includes('409')); // Çakışma tespiti

  const prompt = getMembershipPromptSpec();
  assert.equal(prompt.title, 'Ücretsiz üyelik gerekli');
  assert.equal(prompt.buttons[0].url, EVRAKPLUS_LOGIN_URL);
  assert.equal(prompt.buttons[1].url, EVRAKPLUS_LOGIN_URL);
});

test('Google OAuth URL doğrulaması ve RFC 8252 masaüstü sistem tarayıcısı PKCE loopback entegrasyonu', () => {
  assert.equal(isGoogleOAuthUrl('https://accounts.google.com/gsi/select?client_id=123'), true);
  assert.equal(isGoogleOAuthUrl('https://accounts.google.com/o/oauth2/v2/auth'), true);
  assert.equal(isGoogleOAuthUrl('https://myaccount.google.com/'), true);
  assert.equal(isGoogleOAuthUrl('http://accounts.google.com/gsi/select'), false, 'HTTP kesinlikle reddedilmeli');
  assert.equal(isGoogleOAuthUrl('https://accounts.google.com.evil.example/gsi'), false, 'Sahte alt alan adı reddedilmeli');

  const wpSrc = fs.readFileSync(
    path.resolve('apps/wp-connect-plugin/evrakplus-multi-plus-connect/evrakplus-multi-plus-connect.php'),
    'utf8'
  );
  assert.ok(wpSrc.includes('/auth/desktop-ping'), 'WP desktop-ping uç noktası mevcut olmalı');
  assert.ok(wpSrc.includes('admin_post_ep_mp_desktop_auth'), 'WP admin_post masaüstü giriş kancası mevcut olmalı');
  assert.ok(wpSrc.includes('http://127.0.0.1:'), 'Yalnızca 127.0.0.1 loopback yönlendirmesine izin verilmeli');
  assert.ok(wpSrc.includes('ep_mp_desktop_pending'), 'İmzalı geçici masaüstü giriş çerezi mevcut olmalı');

  const mainSrc = fs.readFileSync(path.resolve('apps/desktop-electron/src/main.js'), 'utf8');
  assert.ok(mainSrc.includes('startSystemBrowserLogin'), 'Electron sistem tarayıcısı PKCE girişi mevcut olmalı');
  assert.ok(mainSrc.includes('isGoogleOAuthUrl(url)'), 'authWindow setWindowOpenHandler Google girişini yakalamalı');
  assert.ok(mainSrc.includes("srv.listen(0, '127.0.0.1'"), 'Loopback sunucusu yalnızca 127.0.0.1 dinlemeli');

  const preloadSrc = fs.readFileSync(path.resolve('apps/desktop-electron/src/preload.cjs'), 'utf8');
  assert.ok(preloadSrc.includes('startBrowserAuth'), 'preload.cjs startBrowserAuth köprüsünü sunmalı');
});
