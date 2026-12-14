import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, Menu, net, screen, session, shell } from 'electron';
import { SqliteProjectStore } from './sqlite-store.js';
import { resolveEmbeddedPaths } from './engine-paths.js';
import { extractZipSafe } from './updater.js';
import { computeAdaptiveWindowBounds } from './window-bounds.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const APP_VERSION = '2.9.10';
export const APP_NAME = 'DersMatrix Ultimate';

async function loadMultiSolver() {
  const packagedUrl = new URL('../packages/multi-solver/src/index.js', import.meta.url);
  if (fs.existsSync(packagedUrl)) return import(packagedUrl.href);
  return import('../../../packages/multi-solver/src/index.js');
}

const { MultiSolverEngine } = await loadMultiSolver();
const ALLOWED_EXTERNAL_HOSTS = new Set(['www.evrakplus.com', 'evrakplus.com']);
const GOOGLE_OAUTH_HOSTS = new Set(['accounts.google.com', 'accounts.youtube.com', 'myaccount.google.com', 'oauth2.googleapis.com']);
const AUTH_PARTITION = 'persist:evrakplus-auth';
const EVRAKPLUS_LOGIN_URL = 'https://www.evrakplus.com/giris/';
const EVRAKPLUS_API_BASE = 'https://www.evrakplus.com/wp-json/evrakplus/v1';
const EVRAKPLUS_DESKTOP_AUTH_URL = 'https://www.evrakplus.com/wp-admin/admin-post.php?action=ep_mp_desktop_auth';
const TELEMETRY_PING_URL = 'https://www.evrakplus.com/wp-json/evrakplus/v1/telemetry/ping';
const RELEASE_API_URL = 'https://api.github.com/repos/appoyanarates-ux/evrakplus-multi-plus/releases/latest';

export const SECURITY_CONFIG = Object.freeze({
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  csp: "default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://www.evrakplus.com; object-src 'none'; base-uri 'self';"
});

let mainWindow = null;
let authWindow = null;
let store = null;
let engine = null;
let isQuitting = false;
let latestUpdateCache = null;
let telemetryInstallIdCache = '';
let telemetryLastEventAt = Object.create(null);

function getOrCreateTelemetryId() {
  if (telemetryInstallIdCache) return telemetryInstallIdCache;
  try {
    const telPath = path.join(app.getPath('userData'), 'telemetry.json');
    if (fs.existsSync(telPath)) {
      const parsed = JSON.parse(fs.readFileSync(telPath, 'utf8'));
      if (parsed && typeof parsed.installId === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(parsed.installId)) {
        telemetryInstallIdCache = parsed.installId;
        return telemetryInstallIdCache;
      }
    }
    const id = crypto.randomUUID();
    fs.writeFileSync(telPath, JSON.stringify({ installId: id, createdAt: new Date().toISOString() }), 'utf8');
    telemetryInstallIdCache = id;
    return id;
  } catch {
    telemetryInstallIdCache = crypto.randomUUID();
    return telemetryInstallIdCache;
  }
}

async function sendTelemetryPing(eventName, meta = {}) {
  const allowed = new Set(['app_open', 'solve_done', 'export_done', 'heartbeat']);
  if (!allowed.has(eventName)) return { ok: false };
  const now = Date.now();
  if (eventName === 'app_open' && telemetryLastEventAt.app_open) return { ok: true, skipped: true };
  if (now - (telemetryLastEventAt[eventName] || 0) < 3000) return { ok: true, throttled: true };
  telemetryLastEventAt[eventName] = now;

  try {
    const payload = {
      install_id: getOrCreateTelemetryId(),
      event: eventName,
      version: APP_VERSION,
      platform: `desktop-${process.platform}`,
      arch: process.arch,
      school_type: typeof meta.schoolType === 'string' ? meta.schoolType.slice(0, 48) : '',
      teacher_bucket: typeof meta.teacherBucket === 'string' ? meta.teacherBucket.slice(0, 16) : ''
    };
    const runner = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : fetch;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 4500) : null;
    try {
      const res = await runner(TELEMETRY_PING_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': `DersMatrix-Ultimate/${APP_VERSION}`
        },
        body: JSON.stringify(payload),
        ...(ctrl ? { signal: ctrl.signal } : {})
      });
      return { ok: Boolean(res && res.ok) };
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return { ok: false };
  }
}

function isSafeExternalUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'https:' && ALLOWED_EXTERNAL_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

export function isGoogleOAuthUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    return GOOGLE_OAUTH_HOSTS.has(u.hostname) || u.hostname.endsWith('.google.com');
  } catch {
    return false;
  }
}

export function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

/* ---------- Gerçek EvrakPlus Oturum Denetimi (WordPress Çerez + Profil Adı + Dahili Pencere) ---------- */
function authProfilePath() {
  return path.join(app.getPath('userData'), 'auth-profile.json');
}
function authSessionPath() {
  return path.join(app.getPath('userData'), 'auth-session.json');
}
function readPkceSession() {
  try {
    const p = authSessionPath();
    if (!fs.existsSync(p)) return null;
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return (j && typeof j === 'object' && j.loggedIn && j.username) ? j : null;
  } catch {
    return null;
  }
}
function writePkceSession(data) {
  try {
    fs.writeFileSync(authSessionPath(), JSON.stringify(data || {}, null, 2), 'utf8');
  } catch {
    // ignore
  }
}
function clearPkceSession() {
  try {
    const p = authSessionPath();
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {
    // ignore
  }
}

let desktopPkceState = { supported: false, checkedAt: 0, startUrl: EVRAKPLUS_DESKTOP_AUTH_URL };
let activeLoopbackServer = null;
let activeBrowserLoginPromise = null;
let activeBrowserLoginUrl = '';

function closeActiveLoopbackServer() {
  if (activeLoopbackServer) {
    try { activeLoopbackServer.close(); } catch {}
    activeLoopbackServer = null;
  }
  activeBrowserLoginUrl = '';
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function probeDesktopPkceSupport(force = false) {
  const now = Date.now();
  if (!force && desktopPkceState.checkedAt > 0 && now - desktopPkceState.checkedAt < 60_000) {
    return desktopPkceState;
  }
  try {
    const runner = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : fetch;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 3500) : null;
    try {
      const r = await runner(`${EVRAKPLUS_API_BASE}/auth/desktop-ping`, {
        headers: { 'Accept': 'application/json', 'User-Agent': `DersMatrix-Ultimate/${APP_VERSION}` },
        ...(ctrl ? { signal: ctrl.signal } : {})
      });
      if (r && r.ok) {
        const j = await r.json().catch(() => null);
        if (j && j.desktopPkce) {
          desktopPkceState = {
            supported: true,
            checkedAt: now,
            startUrl: (typeof j.startUrl === 'string' && isSafeExternalUrl(j.startUrl)) ? j.startUrl : EVRAKPLUS_DESKTOP_AUTH_URL
          };
          return desktopPkceState;
        }
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    // offline veya eski WP eklentisi
  }
  desktopPkceState = { supported: false, checkedAt: now, startUrl: EVRAKPLUS_DESKTOP_AUTH_URL };
  return desktopPkceState;
}
function readAuthProfiles() {
  try {
    const p = authProfilePath();
    if (!fs.existsSync(p)) return {};
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return (j && typeof j === 'object') ? j : {};
  } catch {
    return {};
  }
}
function writeAuthProfiles(map) {
  try {
    fs.writeFileSync(authProfilePath(), JSON.stringify(map || {}, null, 2), 'utf8');
  } catch {
    // ignore
  }
}
function isGeneratedMemberId(s) {
  return /^uye_[a-f0-9]{6,}$/i.test(String(s || '').trim());
}
async function resolveEvrakPlusDisplayName(authSes, username) {
  const profiles = readAuthProfiles();
  const cached = profiles[username];
  if (cached && cached.displayName && (cached.custom || !isGeneratedMemberId(cached.displayName))) {
    return cached.displayName;
  }
  let foundName = '';
  try {
    if (typeof authSes.fetch === 'function') {
      const r1 = await authSes.fetch('https://www.evrakplus.com/wp-json/wp/v2/users/me?context=view', {
        headers: { 'Accept': 'application/json' }
      });
      if (r1 && r1.ok) {
        const j = await r1.json().catch(() => null);
        if (j) {
          const full = [j.first_name, j.last_name].filter(Boolean).join(' ').trim();
          const cand = String(j.name || full || '').trim();
          if (cand && !isGeneratedMemberId(cand)) foundName = cand;
        }
      }
      if (!foundName) {
        for (const pageUrl of ['https://www.evrakplus.com/hesabim/', 'https://www.evrakplus.com/']) {
          const r2 = await authSes.fetch(pageUrl, { headers: { 'Accept': 'text/html' } }).catch(() => null);
          if (!r2 || !r2.ok) continue;
          const html = await r2.text().catch(() => '');
          const m =
            html.match(/class=["'][^"']*display-name[^"']*["'][^>]*>([^<]{2,60})</i) ||
            html.match(/Merhaba\s*,?\s*<strong[^>]*>([^<]{2,60})<\/strong>/i) ||
            html.match(/Hoş\s*geldin(?:iz)?\s*,?\s*<strong[^>]*>([^<]{2,60})<\/strong>/i);
          if (m && m[1]) {
            const cand = m[1].replace(/\s+/g, ' ').trim();
            if (cand && !isGeneratedMemberId(cand)) { foundName = cand; break; }
          }
        }
      }
    }
  } catch {
    // sessizce username'e geri dön
  }
  if (foundName) {
    profiles[username] = { displayName: foundName, custom: false, updatedAt: new Date().toISOString() };
    writeAuthProfiles(profiles);
    return foundName;
  }
  return username;
}

async function inspectEvrakPlusSession() {
  try {
    let pkce = readPkceSession();
    if (pkce && pkce.loggedIn && pkce.username) {
      const ageMs = Date.now() - (Date.parse(pkce.verifiedAt || '') || 0);
      if (pkce.refreshToken && ageMs > 12 * 3600 * 1000) {
        try {
          const runner = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : fetch;
          const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
          try {
            const rr = await runner(`${EVRAKPLUS_API_BASE}/auth/refresh`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              body: JSON.stringify({ refresh_token: pkce.refreshToken }),
              ...(ctrl ? { signal: ctrl.signal } : {})
            });
            if (rr && (rr.status === 401 || rr.status === 403)) {
              clearPkceSession();
              pkce = null;
            } else if (rr && rr.ok) {
              const rj = await rr.json().catch(() => null);
              if (rj && rj.accessToken) {
                const ep = rj?.entitlement?.payload || {};
                pkce = {
                  ...pkce,
                  accessToken: rj.accessToken,
                  refreshToken: rj.refreshToken || pkce.refreshToken,
                  displayName: String(ep.displayName || pkce.displayName || pkce.username).trim(),
                  email: String(ep.email || pkce.email || '').trim(),
                  entitlement: rj.entitlement || pkce.entitlement,
                  verifiedAt: new Date().toISOString()
                };
                writePkceSession(pkce);
              }
            }
          } finally {
            if (timer) clearTimeout(timer);
          }
        } catch {
          // Çevrimdışı durumda mevcut doğrulanmış oturumu koru
        }
      }
      if (pkce) {
        const profiles = readAuthProfiles();
        const cached = profiles[pkce.username];
        const disp = (cached && cached.custom && cached.displayName)
          ? cached.displayName
          : (pkce.displayName && !isGeneratedMemberId(pkce.displayName) ? pkce.displayName : (cached?.displayName || pkce.email || pkce.username));
        return {
          loggedIn: true,
          username: pkce.username,
          email: pkce.email || '',
          displayName: disp || pkce.username,
          entitlementValid: true,
          verifiedAt: pkce.verifiedAt || new Date().toISOString(),
          source: 'evrakplus-pkce'
        };
      }
    }

    const authSes = session.fromPartition(AUTH_PARTITION);
    const allCookies = await authSes.cookies.get({});
    const wpCookie = allCookies.find(c =>
      /evrakplus\.com$/i.test(String(c.domain || '').replace(/^\./, '')) &&
      /^wordpress_logged_in_/i.test(c.name) &&
      c.value && c.value.length > 5
    );
    if (!wpCookie) {
      return { loggedIn: false, username: '', displayName: '', source: 'none' };
    }
    const decoded = decodeURIComponent(wpCookie.value);
    const username = decoded.split('|')[0] || 'EvrakPlus Üyesi';
    const displayName = await resolveEvrakPlusDisplayName(authSes, username);
    return {
      loggedIn: true,
      username,
      displayName: displayName || username,
      entitlementValid: true,
      verifiedAt: new Date().toISOString(),
      source: 'evrakplus-session'
    };
  } catch {
    return { loggedIn: false, username: '', displayName: '', source: 'error' };
  }
}

function notifyAuthChanged(status) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('auth:changed', status);
  }
}

function focusMainWindow() {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  } catch {
    // ignore
  }
}

async function startSystemBrowserLogin() {
  const existing = await inspectEvrakPlusSession();
  if (existing.loggedIn) {
    notifyAuthChanged(existing);
    return existing;
  }

  const cap = await probeDesktopPkceSupport(true);
  if (!cap.supported) {
    // Sunucudaki WP eklentisi henüz güncellenmemişse uygulama içi pencereye düş
    return openEvrakPlusLoginWindow();
  }

  if (activeBrowserLoginPromise && activeBrowserLoginUrl) {
    try { await shell.openExternal(activeBrowserLoginUrl); } catch {}
    return activeBrowserLoginPromise;
  }

  activeBrowserLoginPromise = new Promise(resolve => {
    let settled = false;
    let timeoutHandle = null;
    const finish = async status => {
      if (settled) return;
      settled = true;
      if (timeoutHandle) clearTimeout(timeoutHandle);
      closeActiveLoopbackServer();
      activeBrowserLoginPromise = null;
      notifyAuthChanged(status);
      resolve(status);
    };

    const codeVerifier = b64url(crypto.randomBytes(32));
    const codeChallenge = b64url(crypto.createHash('sha256').update(codeVerifier).digest());
    const expectedState = crypto.randomBytes(16).toString('hex');
    const deviceId = getOrCreateTelemetryId();

    const htmlPage = (ok, title, body) => `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f6fb;color:#1e293b;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px}.box{background:#fff;border:1px solid #e2e8f0;border-radius:16px;max-width:460px;width:100%;padding:28px;box-shadow:0 10px 30px rgba(15,23,42,.08);text-align:center}.badge{display:inline-block;padding:6px 12px;border-radius:999px;font-weight:700;font-size:13px;background:${ok ? '#dcfce7' : '#fee2e2'};color:${ok ? '#166534' : '#991b1b'};margin-bottom:12px}h1{font-size:21px;margin:4px 0 10px}p{font-size:14px;line-height:1.55;color:#475569;margin:0}</style></head><body><div class="box"><div class="badge">${ok ? 'EvrakPlus Oturumu Aktif' : 'Giriş Tamamlanamadı'}</div><h1>${title}</h1><p>${body}</p></div><script>setTimeout(function(){try{window.close();}catch(e){}},2500);</script></body></html>`;

    const srv = http.createServer(async (req, res) => {
      try {
        const u = new URL(req.url || '/', 'http://127.0.0.1');
        if (u.pathname !== '/callback') {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        const code = String(u.searchParams.get('code') || '').trim();
        const state = String(u.searchParams.get('state') || '').trim();
        if (!code || state !== expectedState) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(htmlPage(false, 'Doğrulama Eşleşmedi', 'Giriş isteği zaman aşımına uğradı veya geçersiz. Lütfen DersMatrix Ultimate üzerinden tekrar deneyin.'));
          return;
        }

        const runner = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : fetch;
        const exResp = await runner(`${EVRAKPLUS_API_BASE}/auth/exchange`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            auth_code: code,
            code_verifier: codeVerifier,
            device_name: `${os.hostname() || 'Windows-PC'} (DersMatrix v${APP_VERSION})`
          })
        });
        const exJson = exResp && exResp.ok ? await exResp.json().catch(() => null) : null;
        if (!exJson || !exJson.accessToken) {
          res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(htmlPage(false, 'Oturum Alınamadı', 'Sunucu yetkilendirme kodu doğrulanamadı. Lütfen uygulamadan tekrar giriş başlatın.'));
          await finish(await inspectEvrakPlusSession());
          return;
        }

        const ep = exJson?.entitlement?.payload || {};
        const ru = exJson?.user || {};
        const username = String(ru.username || ep.username || ru.email || ep.email || `uye_${ru.id || ep.sub || 'evp'}`).trim();
        const email = String(ru.email || ep.email || '').trim();
        const disp = String(ru.displayName || ep.displayName || email || username).trim();

        writePkceSession({
          loggedIn: true,
          userId: Number(ru.id || ep.sub || 0),
          username,
          email,
          displayName: disp,
          accessToken: exJson.accessToken,
          refreshToken: exJson.refreshToken || '',
          entitlement: exJson.entitlement || null,
          verifiedAt: new Date().toISOString()
        });

        const profiles = readAuthProfiles();
        if (disp && !isGeneratedMemberId(disp) && (!profiles[username] || !profiles[username].custom)) {
          profiles[username] = { displayName: disp, custom: false, updatedAt: new Date().toISOString() };
          writeAuthProfiles(profiles);
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(htmlPage(true, `Hoş geldiniz, ${disp.replace(/[<>&"]/g, '')}!`, 'EvrakPlus hesabınız DersMatrix Ultimate masaüstü uygulamasına bağlandı. Bu tarayıcı sekmesini kapatıp uygulamaya dönebilirsiniz.'));

        if (authWindow && !authWindow.isDestroyed()) {
          try { authWindow.close(); } catch {}
        }
        focusMainWindow();
        const finalSt = await inspectEvrakPlusSession();
        await finish(finalSt);
      } catch {
        try {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(htmlPage(false, 'Bağlantı Hatası', 'İnternet bağlantınızı kontrol edip DersMatrix Ultimate üzerinden tekrar deneyin.'));
        } catch {}
        await finish(await inspectEvrakPlusSession());
      }
    });

    activeLoopbackServer = srv;
    srv.on('error', async () => {
      await finish(await inspectEvrakPlusSession());
    });

    // Yalnızca 127.0.0.1 loopback dinlenir (Windows Güvenlik Duvarı uyarısı tetiklemez)
    srv.listen(0, '127.0.0.1', async () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      if (!port) {
        await finish(await inspectEvrakPlusSession());
        return;
      }
      const target = new URL(cap.startUrl || EVRAKPLUS_DESKTOP_AUTH_URL);
      target.searchParams.set('code_challenge', codeChallenge);
      target.searchParams.set('device_id', deviceId);
      target.searchParams.set('port', String(port));
      target.searchParams.set('state', expectedState);
      activeBrowserLoginUrl = target.toString();
      timeoutHandle = setTimeout(async () => {
        await finish(await inspectEvrakPlusSession());
      }, 300_000);
      try {
        await shell.openExternal(activeBrowserLoginUrl);
      } catch {
        await finish(await inspectEvrakPlusSession());
      }
    });
  });

  return activeBrowserLoginPromise;
}

function attachGoogleChildWindowHandlers(parentWin) {
  parentWin.webContents.on('did-create-window', childWin => {
    try {
      childWin.removeMenu();
      childWin.webContents.setWindowOpenHandler(({ url }) => {
        if (isSafeExternalUrl(url) || isGoogleOAuthUrl(url)) {
          childWin.loadURL(url);
        }
        return { action: 'deny' };
      });
    } catch {
      // ignore
    }
  });
}

async function openEvrakPlusLoginWindow() {
  // Önce mevcut kayıtlı oturumu kontrol et
  const existing = await inspectEvrakPlusSession();
  if (existing.loggedIn) {
    notifyAuthChanged(existing);
    return existing;
  }

  // Arka planda sunucu PKCE tarayıcı desteğini hazırla (setWindowOpenHandler senkron çalışır)
  void probeDesktopPkceSupport();

  if (authWindow && !authWindow.isDestroyed()) {
    authWindow.focus();
    return existing;
  }

  return new Promise(resolve => {
    let settled = false;
    const finish = status => {
      if (settled) return;
      settled = true;
      notifyAuthChanged(status);
      resolve(status);
    };

    const authSes = session.fromPartition(AUTH_PARTITION);
    const waAuth = screen ? screen.getPrimaryDisplay().workAreaSize : { width: 1366, height: 768 };
    authWindow = new BrowserWindow({
      width: Math.min(560, Math.max(380, waAuth.width - 40)),
      height: Math.min(740, Math.max(460, waAuth.height - 40)),
      parent: mainWindow || undefined,
      modal: false,
      autoHideMenuBar: true,
      icon: resolveAppIcon(),
      title: 'EvrakPlus Üyelik Girişi · DersMatrix Ultimate',
      webPreferences: {
        partition: AUTH_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true
      }
    });
    authWindow.removeMenu();
    attachGoogleChildWindowHandlers(authWindow);

    const checkNow = async () => {
      const st = await inspectEvrakPlusSession();
      if (st.loggedIn) {
        if (authWindow && !authWindow.isDestroyed()) authWindow.close();
        finish(st);
      }
    };

    const onCookieChange = (_ev, cookie, _cause, removed) => {
      if (!removed && /evrakplus\.com$/i.test(String(cookie.domain || '').replace(/^\./, '')) && /^wordpress_logged_in_/i.test(cookie.name)) {
        checkNow();
      }
    };
    authSes.cookies.on('changed', onCookieChange);

    authWindow.webContents.on('did-navigate', () => { checkNow(); });
    authWindow.webContents.on('did-finish-load', () => { checkNow(); });
    authWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (isGoogleOAuthUrl(url)) {
        if (desktopPkceState.supported) {
          // Google gömülü Electron tarayıcılarını engellediği için RFC 8252 sistem tarayıcısında (Chrome/Edge) aç
          void startSystemBrowserLogin();
          try {
            if (authWindow && !authWindow.isDestroyed()) {
              authWindow.webContents.executeJavaScript(`
                (function(){
                  var s = document.querySelector('[data-evp-google-status]');
                  if (s) { s.hidden = false; s.textContent = 'Google ile giriş güvenli tarayıcınızda (Chrome / Edge) açıldı. Giriş tamamlandığında bu pencere otomatik kapanacaktır…'; }
                })();
              `).catch(() => {});
            }
          } catch {}
          return { action: 'deny' };
        }
        // Sunucu eklentisi henüz güncellenmemişse Google popup penceresine aynı AUTH_PARTITION içinde izin ver
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            parent: authWindow,
            modal: false,
            autoHideMenuBar: true,
            icon: resolveAppIcon(),
            title: 'Google ile Giriş · EvrakPlus',
            webPreferences: {
              partition: AUTH_PARTITION,
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
              webSecurity: true
            }
          }
        };
      }
      if (isSafeExternalUrl(url)) authWindow.loadURL(url);
      return { action: 'deny' };
    });

    authWindow.on('closed', async () => {
      authSes.cookies.removeListener('changed', onCookieChange);
      authWindow = null;
      const finalSt = await inspectEvrakPlusSession();
      finish(finalSt);
    });

    authWindow.loadURL(EVRAKPLUS_LOGIN_URL);
  });
}

async function logoutEvrakPlusSession() {
  closeActiveLoopbackServer();
  const pkce = readPkceSession();
  if (pkce && pkce.accessToken) {
    try {
      const runner = (net && typeof net.fetch === 'function') ? net.fetch.bind(net) : fetch;
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
      try {
        await runner(`${EVRAKPLUS_API_BASE}/auth/logout`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${pkce.accessToken}`, 'Accept': 'application/json' },
          ...(ctrl ? { signal: ctrl.signal } : {})
        });
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // ignore
    }
  }
  clearPkceSession();
  try {
    const authSes = session.fromPartition(AUTH_PARTITION);
    await authSes.clearStorageData({ storages: ['cookies', 'localstorage', 'sessionstorage'] });
  } catch {
    // ignore
  }
  const st = { loggedIn: false, username: '', displayName: '', entitlementValid: false, source: 'logout' };
  notifyAuthChanged(st);
  return st;
}

/* ---------- Gerçek Otomatik Güncelleme (Release API + SHA-256 Doğrulama + Kurulum) ---------- */
function notifyUpdater(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:event', payload);
  }
}

function canHotPatch() {
  if (process.platform !== 'win32' || !app || !app.isPackaged || !process.resourcesPath) return false;
  const prevNoAsar = process.noAsar;
  process.noAsar = true;
  try {
    if (!fs.existsSync(path.join(process.resourcesPath, 'app.asar'))) return false;
    // Windows'ta fs.accessSync(W_OK) NTFS izinlerini (Program Files vb.) dogru test etmez; gercek yazma testi yap
    const probe = path.join(process.resourcesPath, `.ep-write-test-${process.pid}.tmp`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  } finally {
    process.noAsar = prevNoAsar;
  }
}

/* Güncelleme ağ istekleri: Chromium ağ yığını (sistem proxy/antivirüs/sertifika uyumlu) + Node fetch yedeği + yeniden deneme */
async function updFetch(url, options = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const engines = [];
    if (net && typeof net.fetch === 'function') engines.push((u, o) => net.fetch(u, { ...o, redirect: 'follow' }));
    engines.push((u, o) => fetch(u, { ...o, redirect: 'follow' }));
    for (const run of engines) {
      try {
        return await run(url, options);
      } catch (err) {
        lastErr = err;
      }
    }
    await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
  }
  const cause = lastErr && lastErr.cause ? (lastErr.cause.code || lastErr.cause.message) : '';
  throw new Error(`İnternet bağlantısı kurulamadı${cause ? ` (${cause})` : ''}. Bağlantınızı/güvenlik duvarını kontrol edip tekrar deneyin.`);
}

async function checkLatestRelease() {
  try {
    const res = await updFetch(RELEASE_API_URL, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'User-Agent': `DersMatrix-Ultimate/${APP_VERSION}`
      }
    });
    if (!res.ok) {
      return { currentVersion: APP_VERSION, updateAvailable: false, error: `Sunucu yanıtı: ${res.status}` };
    }
    const rel = await res.json();
    const latestVersion = String(rel.tag_name || '').replace(/^v/i, '') || APP_VERSION;
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const setupAsset = assets.find(a => /-Setup\.exe$/i.test(a.name || ''));
    const patchAsset = assets.find(a => /-Patch-.*\.zip$/i.test(a.name || '') || /patch.*\.zip$/i.test(a.name || ''));
    const blockmapAsset = assets.find(a => /-Setup\.exe\.blockmap$/i.test(a.name || ''));
    const sumAsset = assets.find(a => /^SHA256SUMS\.txt$/i.test(a.name || ''));
    const updateAvailable = compareSemver(latestVersion, APP_VERSION) > 0 && Boolean(setupAsset || patchAsset);
    const patchReady = Boolean(patchAsset && canHotPatch());

    const info = {
      currentVersion: APP_VERSION,
      latestVersion,
      updateAvailable,
      releaseName: rel.name || `${APP_NAME} v${latestVersion}`,
      publishedAt: rel.published_at || '',
      assetName: setupAsset ? setupAsset.name : '',
      assetSize: setupAsset ? setupAsset.size : 0,
      downloadUrl: setupAsset ? setupAsset.browser_download_url : '',
      patchName: patchAsset ? patchAsset.name : '',
      patchSize: patchAsset ? patchAsset.size : 0,
      patchUrl: patchAsset ? patchAsset.browser_download_url : '',
      supportsPatch: patchReady,
      updateMode: patchReady ? 'patch' : 'full',
      blockmapUrl: blockmapAsset ? blockmapAsset.browser_download_url : '',
      supportsDelta: Boolean(setupAsset && blockmapAsset),
      sha256Url: sumAsset ? sumAsset.browser_download_url : ''
    };
    latestUpdateCache = info;
    return info;
  } catch (err) {
    return {
      currentVersion: APP_VERSION,
      updateAvailable: false,
      error: err && err.message ? err.message : 'Güncelleme sunucusuna ulaşılamadı'
    };
  }
}

async function downloadAndVerifyAsset({ url, destPath, assetName, sha256Url, totalHint = 0, label = 'Güncelleme indiriliyor' }) {
  notifyUpdater({ type: 'progress', percent: 1, message: `${label}…` });
  const resp = await updFetch(url, {
    headers: { 'User-Agent': `DersMatrix-Ultimate/${APP_VERSION}` }
  });
  if (!resp.ok || !resp.body) {
    throw new Error(`Güncelleme indirilemedi (HTTP ${resp.status}).`);
  }

  const totalBytes = Number(resp.headers.get('content-length') || totalHint || 0);
  const hash = crypto.createHash('sha256');
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const out = fs.createWriteStream(destPath);
  let downloaded = 0;
  let lastReport = 0;

  try {
    for await (const chunk of resp.body) {
      const buf = Buffer.from(chunk);
      hash.update(buf);
      out.write(buf);
      downloaded += buf.length;
      const now = Date.now();
      if (now - lastReport > 180) {
        lastReport = now;
        const percent = totalBytes > 0 ? Math.min(99, Math.round((downloaded / totalBytes) * 100)) : 50;
        const dlMb = (downloaded / (1024 * 1024)).toFixed(2);
        const totMb = totalBytes > 0 ? (totalBytes / (1024 * 1024)).toFixed(2) : '';
        const szTxt = totMb ? `${dlMb} / ${totMb} MB` : `${dlMb} MB`;
        notifyUpdater({ type: 'progress', percent, downloaded, totalBytes, message: `${label}… ${szTxt} (%${percent})` });
      }
    }
    await new Promise((resolve, reject) => {
      out.on('finish', resolve);
      out.on('error', reject);
      out.end();
    });
  } catch (err) {
    try { out.destroy(); fs.unlinkSync(destPath); } catch {}
    throw err;
  }

  const actualSha = hash.digest('hex').toLowerCase();
  if (sha256Url && /^https:\/\//i.test(sha256Url)) {
    notifyUpdater({ type: 'verifying', percent: 99, message: 'SHA-256 bütünlük doğrulaması yapılıyor…' });
    const sumResp = await updFetch(sha256Url, { headers: { 'User-Agent': `DersMatrix-Ultimate/${APP_VERSION}` } }).catch(() => null);
    if (sumResp && sumResp.ok) {
      const txt = await sumResp.text();
      const line = txt.split(/\r?\n/).find(l => l.trim().endsWith(assetName));
      if (line) {
        const expectedSha = line.trim().split(/\s+/)[0].toLowerCase();
        if (expectedSha && expectedSha !== actualSha) {
          try { fs.unlinkSync(destPath); } catch {}
          throw new Error('Güncelleme dosyası SHA-256 doğrulamasından geçemedi; işlem iptal edildi.');
        }
      }
    }
  }
  return { actualSha, bytes: downloaded };
}

async function tryHotPatchInstall(info) {
  const workDir = path.join(os.tmpdir(), `dersmatrix-patch-${info.latestVersion}-${Date.now()}`);
  const zipPath = path.join(workDir, 'patch.zip');
  const unpackedDir = path.join(workDir, 'unpacked');
  const sizeMb = info.patchSize ? ` (${(info.patchSize / (1024 * 1024)).toFixed(2)} MB · ${Math.round(info.patchSize / 1024).toLocaleString('tr-TR')} KB)` : '';

  const { actualSha } = await downloadAndVerifyAsset({
    url: info.patchUrl,
    destPath: zipPath,
    assetName: info.patchName,
    sha256Url: info.sha256Url,
    totalHint: info.patchSize,
    label: `Hızlı mini yama indiriliyor${sizeMb}`
  });

  notifyUpdater({ type: 'verifying', percent: 99, message: 'Mini yama paketi açılıyor ve kontrol ediliyor…' });
  extractZipSafe(zipPath, unpackedDir);

  const manifestPath = path.join(unpackedDir, 'manifest.json');
  const newAsarBin = path.join(unpackedDir, 'app.asar.bin');
  const newAsarLegacy = path.join(unpackedDir, 'app.asar');
  const newUiDir = path.join(unpackedDir, 'ui-shared', 'public');
  let newAsar = '';
  const prevNoAsar = process.noAsar;
  process.noAsar = true;
  try {
    if (fs.existsSync(newAsarBin)) newAsar = newAsarBin;
    else if (fs.existsSync(newAsarLegacy)) newAsar = newAsarLegacy;
    if (!fs.existsSync(manifestPath) || !newAsar || !fs.existsSync(path.join(newUiDir, 'index.html'))) {
      try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
      return { fallbackToFull: true, reason: 'INCOMPLETE_PATCH' };
    }
  } finally {
    process.noAsar = prevNoAsar;
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.requiresFullInstaller || (manifest.minElectron && manifest.minElectron !== process.versions.electron)) {
    try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
    return { fallbackToFull: true, reason: 'ELECTRON_VERSION_CHANGED' };
  }

  const resDir = process.resourcesPath;
  const exePath = process.execPath;
  const logPath = path.join(os.tmpdir(), 'dersmatrix-patch-last.log');
  const psPath = path.join(workDir, 'apply.ps1');
  const vbsPath = path.join(workDir, 'run-hidden.vbs');

  const newEnginesDir = path.join(unpackedDir, 'engines');
  const psEsc = s => String(s).replace(/'/g, "''");
  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    `$appPid = ${process.pid}`,
    `$resDir = '${psEsc(resDir)}'`,
    `$newAsar = '${psEsc(newAsar)}'`,
    `$newUi = '${psEsc(newUiDir)}'`,
    `$newEngines = '${psEsc(newEnginesDir)}'`,
    `$exePath = '${psEsc(exePath)}'`,
    `$workDir = '${psEsc(workDir)}'`,
    `$logPath = '${psEsc(logPath)}'`,
    "try { Wait-Process -Id $appPid -Timeout 4 -ErrorAction SilentlyContinue } catch {}",
    "$exeName = [System.IO.Path]::GetFileNameWithoutExtension($exePath)",
    "try { & taskkill /F /IM ($exeName + '.exe') /T 2>$null | Out-Null } catch {}",
    "try { Get-Process -Name $exeName -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue } catch {}",
    "Start-Sleep -Milliseconds 900",
    "$targetAsar = Join-Path $resDir 'app.asar'",
    "$bakAsar = Join-Path $resDir 'app.asar.bak'",
    "$targetUi = Join-Path $resDir 'ui-shared\\public'",
    "$bakUi = Join-Path $resDir 'ui-shared\\public.bak'",
    "try {",
    "  if (Test-Path $bakAsar) { Remove-Item $bakAsar -Force -ErrorAction SilentlyContinue }",
    "  if (Test-Path $bakUi) { Remove-Item $bakUi -Recurse -Force -ErrorAction SilentlyContinue }",
    "  $copied = $false",
    "  $lastErr = ''",
    "  for ($i = 0; $i -lt 30; $i++) {",
    "    try {",
    "      if (Test-Path $targetAsar) { Move-Item -LiteralPath $targetAsar -Destination $bakAsar -Force }",
    "      Copy-Item -LiteralPath $newAsar -Destination $targetAsar -Force",
    "      $copied = $true; break",
    "    } catch {",
    "      $lastErr = $_.Exception.Message",
    "      try { & taskkill /F /IM ($exeName + '.exe') /T 2>$null | Out-Null } catch {}",
    "      Start-Sleep -Milliseconds 350",
    "    }",
    "  }",
    "  if (-not $copied) { throw ('app.asar yazilamadi: ' + $lastErr) }",
    "  if (Test-Path $targetUi) { Move-Item $targetUi $bakUi -Force }",
    "  New-Item -ItemType Directory -Path (Split-Path $targetUi -Parent) -Force | Out-Null",
    "  Copy-Item $newUi $targetUi -Recurse -Force",
    "  if (Test-Path $newEngines) {",
    "    $targetEngines = Join-Path $resDir 'engines'",
    "    New-Item -ItemType Directory -Path $targetEngines -Force | Out-Null",
    "    Copy-Item -Path (Join-Path $newEngines '*') -Destination $targetEngines -Recurse -Force",
    "  }",
    "  if (Test-Path $bakAsar) { Remove-Item $bakAsar -Force -ErrorAction SilentlyContinue }",
    "  if (Test-Path $bakUi) { Remove-Item $bakUi -Recurse -Force -ErrorAction SilentlyContinue }",
    "  Set-Content -Path $logPath -Value ('OK ' + (Get-Date -Format o)) -Encoding utf8",
    "} catch {",
    "  Set-Content -Path $logPath -Value ('ERR ' + $_.Exception.Message) -Encoding utf8",
    "  try { if (Test-Path $bakAsar) { Copy-Item $bakAsar $targetAsar -Force } } catch {}",
    "  try { if (Test-Path $bakUi) { if (Test-Path $targetUi) { Remove-Item $targetUi -Recurse -Force }; Move-Item $bakUi $targetUi -Force } } catch {}",
    "} finally {",
    "  Start-Process -FilePath $exePath",
    "  Start-Sleep -Milliseconds 600",
    "  try { Remove-Item $workDir -Recurse -Force -ErrorAction SilentlyContinue } catch {}",
    "}"
  ].join('\r\n');

  const vbsScript = `Set sh = CreateObject("WScript.Shell")\r\nsh.Run "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & "${psPath.replace(/"/g, '""')}" & """", 0, False\r\n`;
  // Türkçe kullanıcı adı / klasör yollarını korumak için PS1 UTF-8 BOM, VBS UTF-16LE BOM olarak yazılır
  fs.writeFileSync(psPath, '\uFEFF' + psScript, 'utf8');
  fs.writeFileSync(vbsPath, '\uFEFF' + vbsScript, 'utf16le');

  notifyUpdater({ type: 'ready', percent: 100, message: 'Mini yama doğrulandı! Uygulama 2 saniye içinde güncellenip yeniden açılacak…' });
  const child = spawn('wscript.exe', [vbsPath], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  setTimeout(() => { cleanShutdownAndExit(); }, 250);
  return { launched: true, mode: 'patch', sha256: actualSha };
}

async function downloadAndInstallRelease(reqInfo) {
  const info = (reqInfo && (reqInfo.patchUrl || reqInfo.downloadUrl)) ? reqInfo : (latestUpdateCache || await checkLatestRelease());
  if (!info || (!info.patchUrl && !info.downloadUrl)) {
    throw new Error('İndirilecek geçerli güncelleme paketi bulunamadı.');
  }

  // 1. Öncelik: Kurulu uygulamada ~1-2 MB Akıllı Mini Yama (2 saniyede günceller ve yeniden başlatır)
  if (info.patchUrl && /^https:\/\//i.test(info.patchUrl) && canHotPatch()) {
    const patchRes = await tryHotPatchInstall(info);
    if (patchRes && patchRes.launched) return patchRes;
    notifyUpdater({ type: 'progress', percent: 2, message: 'Tam kurulum paketi gerekiyor; indiriliyor…' });
  }

  // 2. Yedek / İlk Kurulum veya Motor Değişikliği: Tam Setup.exe
  if (!info.downloadUrl || !/^https:\/\//i.test(info.downloadUrl)) {
    throw new Error('İndirilecek kurulum paketi bulunamadı.');
  }
  const targetName = (info.assetName || `DersMatrix-Ultimate-${info.latestVersion}-Setup.exe`).replace(/[^a-zA-Z0-9._-]/g, '');
  const destPath = path.join(os.tmpdir(), targetName);

  const { actualSha } = await downloadAndVerifyAsset({
    url: info.downloadUrl,
    destPath,
    assetName: info.assetName || targetName,
    sha256Url: info.sha256Url,
    totalHint: info.assetSize,
    label: 'Kurulum paketi indiriliyor'
  });

  notifyUpdater({ type: 'ready', percent: 100, message: 'Doğrulandı! Kurulum sihirbazı başlatılıyor…' });
  if (process.platform === 'win32') {
    const openErr = await shell.openPath(destPath);
    if (openErr) {
      const child = spawn(destPath, [], { detached: true, stdio: 'ignore', windowsHide: false });
      child.unref();
    }
  } else {
    const child = spawn(destPath, [], { detached: true, stdio: 'ignore' });
    child.unref();
  }
  setTimeout(() => { cleanShutdownAndExit(); }, 600);
  return { launched: true, mode: 'full', installerPath: destPath, sha256: actualSha };
}

/* ---------- Gerçek PDF Üretimi (Chromium printToPDF) ve Doğrudan Yazdırma ---------- */
async function renderHiddenHtmlWindow(html, landscape) {
  const tmpHtml = path.join(os.tmpdir(), `dersmatrix-print-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.html`);
  fs.writeFileSync(tmpHtml, html, 'utf8');
  const win = new BrowserWindow({
    show: false,
    width: landscape ? 1200 : 860,
    height: 920,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      javascript: false
    }
  });
  await win.loadFile(tmpHtml);
  return { win, tmpHtml };
}

async function exportHtmlToPdf(opts) {
  if (!opts || typeof opts.html !== 'string' || !opts.html.trim()) {
    throw new Error('PDF içeriği boş.');
  }
  const safeName = String(opts.defaultFilename || 'DersMatrix-Program.pdf')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .trim()
    .replace(/(?:\.html?|\.pdf)+$/i, '') + '.pdf';

  const saveRes = await dialog.showSaveDialog(mainWindow || undefined, {
    title: 'PDF Belgesi Olarak Kaydet',
    defaultPath: path.join(app.getPath('documents'), safeName),
    filters: [{ name: 'PDF Belgesi (*.pdf)', extensions: ['pdf'] }]
  });
  if (saveRes.canceled || !saveRes.filePath) {
    return { ok: false, canceled: true };
  }

  let win = null;
  let tmpHtml = '';
  try {
    const rendered = await renderHiddenHtmlWindow(opts.html, Boolean(opts.landscape));
    win = rendered.win;
    tmpHtml = rendered.tmpHtml;
    const pdfBuf = await win.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      landscape: Boolean(opts.landscape),
      pageSize: opts.paperSize === 'A3' ? 'A3' : 'A4',
      margins: { top: 0.25, bottom: 0.25, left: 0.25, right: 0.25 }
    });
    fs.writeFileSync(saveRes.filePath, pdfBuf);
    try { await shell.openPath(saveRes.filePath); } catch {}
    return { ok: true, canceled: false, filePath: saveRes.filePath, bytes: pdfBuf.length };
  } finally {
    try { if (win && !win.isDestroyed()) win.destroy(); } catch {}
    try { if (tmpHtml && fs.existsSync(tmpHtml)) fs.unlinkSync(tmpHtml); } catch {}
  }
}

const VIRTUAL_PRINTER_RE = /microsoft print to pdf|microsoft xps|onenote|^fax$/i;

function pickPreferredPrinter(printers = []) {
  const list = Array.isArray(printers) ? printers : [];
  const physical = list.filter(p => p && p.name && !VIRTUAL_PRINTER_RE.test(p.name));
  if (physical.length) {
    const defPhys = physical.find(p => p.isDefault) || physical[0];
    return { hasPhysicalPrinter: true, deviceName: defPhys.name };
  }
  const defAny = list.find(p => p && p.isDefault) || list[0];
  return { hasPhysicalPrinter: false, deviceName: defAny ? defAny.name : undefined };
}

/**
 * Temiz PDF tabanlı yazdırma fonksiyonu:
 * - Gizli pencerede belgeyi tam A4/A3 + Dikey/Yatay olarak hazırlar (ekstra boş pencere açmaz).
 * - Bilgisayarda fiziksel yazıcı bağlıysa o yazıcı seçili olarak Windows Yazdır penceresini tetikler.
 * - Fiziksel yazıcı yoksa Windows'un standart yazdırma akışını (PDF / sanal yazıcılar) açar.
 * - Yazıcı servisi beklenmedik hata verirse belgeyi geçici PDF olarak oluşturup sistem PDF görüntüleyicide açar.
 */
async function printPdfDocument(opts) {
  if (!opts || typeof opts.html !== 'string' || !opts.html.trim()) {
    throw new Error('Yazdırılacak içerik boş.');
  }
  const paperSize = opts.paperSize === 'A3' ? 'A3' : 'A4';
  const landscape = Boolean(opts.landscape);
  const pageOverride = `<style>@page{size:${paperSize} ${landscape ? 'landscape' : 'portrait'};margin:${landscape ? '6mm' : '8mm'}}</style>`;
  const finalHtml = opts.html.includes('</head>') ? opts.html.replace('</head>', pageOverride + '</head>') : pageOverride + opts.html;

  const tmpHtml = path.join(os.tmpdir(), `dersmatrix-print-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.html`);
  fs.writeFileSync(tmpHtml, finalHtml, 'utf8');

  let win = null;
  try {
    win = new BrowserWindow({
      show: false,
      width: landscape ? 1120 : 860,
      height: 760,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        javascript: true
      }
    });
    await win.loadFile(tmpHtml);
    await new Promise(r => setTimeout(r, 180));

    let printers = [];
    try {
      printers = await win.webContents.getPrintersAsync();
    } catch {
      printers = [];
    }
    const picked = pickPreferredPrinter(printers);

    const printRes = await new Promise(resolve => {
      let done = false;
      const doneOnce = payload => { if (!done) { done = true; resolve(payload); } };
      win.once('closed', () => doneOnce({ ok: false, canceled: true }));
      try {
        win.webContents.print({
          silent: false,
          printBackground: true,
          deviceName: picked.deviceName,
          pageSize: paperSize,
          landscape
        }, (success, failureReason) => {
          doneOnce({ ok: Boolean(success), error: failureReason || '' });
        });
      } catch (err) {
        doneOnce({ ok: false, error: err && err.message ? err.message : String(err) });
      }
    });

    if (printRes.ok) {
      return { ok: true, hasPhysicalPrinter: picked.hasPhysicalPrinter, printer: picked.deviceName || '' };
    }

    const isCanceled = Boolean(printRes.canceled || !printRes.error || /cancel/i.test(printRes.error));
    if (isCanceled) {
      return { ok: false, canceled: true };
    }

    // Yazıcı sürücüsü / spooler hatasında güvenli PDF yedek açılışı
    const pdfBuf = await win.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      landscape,
      pageSize: paperSize,
      margins: { top: 0.25, bottom: 0.25, left: 0.25, right: 0.25 }
    });
    const tmpPdf = path.join(os.tmpdir(), `DersMatrix-Yazdir-${Date.now()}.pdf`);
    fs.writeFileSync(tmpPdf, pdfBuf);
    await shell.openPath(tmpPdf);
    return { ok: true, fallbackPdf: true, filePath: tmpPdf };
  } finally {
    try { if (win && !win.isDestroyed()) win.destroy(); } catch {}
    try { if (tmpHtml && fs.existsSync(tmpHtml)) fs.unlinkSync(tmpHtml); } catch {}
  }
}

async function savePngBatch(opts = {}) {
  const files = Array.isArray(opts.files) ? opts.files : [];
  if (!files.length || files.length > 500) {
    throw new Error('Geçersiz görsel listesi.');
  }
  const safeFolder = String(opts.folderName || 'WhatsApp-Gorselleri')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim() || 'WhatsApp-Gorselleri';

  const pick = await dialog.showOpenDialog(mainWindow, {
    title: 'WhatsApp görselleri için hedef klasör seçin',
    defaultPath: app.getPath('documents'),
    buttonLabel: 'Bu Klasöre Kaydet',
    properties: ['openDirectory', 'createDirectory']
  });
  if (pick.canceled || !pick.filePaths || !pick.filePaths[0]) {
    return { ok: false, canceled: true };
  }

  const outDir = path.join(pick.filePaths[0], safeFolder);
  fs.mkdirSync(outDir, { recursive: true });
  let count = 0;
  for (let i = 0; i < files.length; i++) {
    const item = files[i];
    if (!item || typeof item.dataUrl !== 'string') continue;
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=\r\n]+)$/.exec(item.dataUrl);
    if (!m) continue;
    const rawName = String(item.name || `program-${i + 1}.png`)
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
    const fname = rawName.toLowerCase().endsWith('.png') ? rawName : `${rawName}.png`;
    const buf = Buffer.from(m[1], 'base64');
    fs.writeFileSync(path.join(outDir, fname), buf);
    count++;
  }
  if (count > 0) {
    await shell.openPath(outDir).catch(() => {});
  }
  return { ok: count > 0, dir: outDir, count };
}

function resolveAppIcon() {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'icon.ico'), path.join(process.resourcesPath, 'icon.png')]
    : [path.resolve(__dirname, '..', 'build', 'icon.ico'), path.resolve(__dirname, '..', 'build', 'icon.png')];
  return candidates.find(p => fs.existsSync(p));
}

/* ---------- Pencere ve IPC ---------- */
function windowStatePath() {
  try { return path.join(app.getPath('userData'), 'window-state.json'); } catch { return ''; }
}

function loadSavedWindowState() {
  try {
    const p = windowStatePath();
    if (!p || !fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function saveWindowState(win, normalBounds) {
  try {
    const p = windowStatePath();
    if (!p || !win || win.isDestroyed()) return;
    const isMax = win.isMaximized();
    const b = (!isMax ? win.getBounds() : normalBounds) || win.getBounds();
    fs.writeFileSync(p, JSON.stringify({
      width: b.width,
      height: b.height,
      x: b.x,
      y: b.y,
      maximized: isMax,
      zoomLevel: win.webContents ? win.webContents.getZoomLevel() : 0
    }), 'utf8');
  } catch {
    // ignore
  }
}

function createWindow() {
  const uiIndex = app.isPackaged
    ? path.join(process.resourcesPath, 'ui-shared', 'public', 'index.html')
    : path.resolve(__dirname, '..', '..', '..', 'packages', 'ui-shared', 'public', 'index.html');
  const iconPath = resolveAppIcon();

  const savedWin = loadSavedWindowState();
  const refPoint = (savedWin && Number.isFinite(savedWin.x) && Number.isFinite(savedWin.y))
    ? { x: savedWin.x + 40, y: savedWin.y + 40 }
    : screen.getCursorScreenPoint();
  const targetDisplay = screen.getDisplayNearestPoint(refPoint) || screen.getPrimaryDisplay();
  const bounds = computeAdaptiveWindowBounds(targetDisplay.workArea, savedWin);

  const winOpts = {
    width: bounds.width,
    height: bounds.height,
    minWidth: bounds.minWidth,
    minHeight: bounds.minHeight,
    autoHideMenuBar: true,
    icon: iconPath,
    title: `${APP_NAME} · v${APP_VERSION}`,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: SECURITY_CONFIG.contextIsolation,
      nodeIntegration: SECURITY_CONFIG.nodeIntegration,
      sandbox: SECURITY_CONFIG.sandbox,
      webSecurity: SECURITY_CONFIG.webSecurity
    }
  };
  if (Number.isFinite(bounds.x) && Number.isFinite(bounds.y)) {
    winOpts.x = bounds.x;
    winOpts.y = bounds.y;
  }

  mainWindow = new BrowserWindow(winOpts);
  mainWindow.removeMenu();
  if (bounds.maximized) mainWindow.maximize();

  let normalBounds = mainWindow.getBounds();
  let saveTimer = null;
  const scheduleSave = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!mainWindow.isMaximized() && !mainWindow.isMinimized()) normalBounds = mainWindow.getBounds();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowState(mainWindow, normalBounds), 250);
  };
  mainWindow.on('resize', scheduleSave);
  mainWindow.on('move', scheduleSave);
  mainWindow.on('maximize', scheduleSave);
  mainWindow.on('unmaximize', scheduleSave);
  mainWindow.on('close', () => {
    clearTimeout(saveTimer);
    saveWindowState(mainWindow, normalBounds);
  });

  // Ekran yakınlaştırma kısayolları: Ctrl + / Ctrl - / Ctrl 0
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (!input || input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return;
    if (input.key === '=' || input.key === '+') {
      event.preventDefault();
      const next = Math.min(2.5, (mainWindow.webContents.getZoomLevel() || 0) + 0.5);
      mainWindow.webContents.setZoomLevel(next);
      scheduleSave();
    } else if (input.key === '-' || input.key === '_') {
      event.preventDefault();
      const next = Math.max(-2.5, (mainWindow.webContents.getZoomLevel() || 0) - 0.5);
      mainWindow.webContents.setZoomLevel(next);
      scheduleSave();
    } else if (input.key === '0') {
      event.preventDefault();
      mainWindow.webContents.setZoomLevel(0);
      scheduleSave();
    }
  });
  if (savedWin && Number.isFinite(savedWin.zoomLevel)) {
    mainWindow.webContents.setZoomLevel(Math.max(-2.5, Math.min(2.5, savedWin.zoomLevel)));
  }

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [SECURITY_CONFIG.csp]
      }
    });
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-finish-load', () => {
    setTimeout(async () => {
      const authSt = await inspectEvrakPlusSession();
      if (authSt.loggedIn) notifyAuthChanged(authSt);
      const upd = await checkLatestRelease();
      if (upd.updateAvailable) notifyUpdater({ type: 'available', info: upd });
    }, 3500);
  });

  mainWindow.loadFile(uiIndex);
}

function registerIpcHandlers() {
  ipcMain.handle('project:list', () => store.listProjects());

  ipcMain.handle('project:load', (_ev, id) => {
    if (typeof id !== 'string' || id.length > 100) throw new Error('Geçersiz proje kimliği');
    return store.loadProject(id);
  });

  ipcMain.handle('project:save', (_ev, project) => {
    if (!project || typeof project !== 'object') throw new Error('Geçersiz proje nesnesi');
    return store.saveProject(project);
  });

  ipcMain.handle('project:delete', (_ev, id) => {
    if (typeof id !== 'string' || id.length > 100) throw new Error('Geçersiz proje kimliği');
    return store.deleteProject(id);
  });

  ipcMain.handle('solver:healthCheckAll', () => engine.healthCheckAll());

  ipcMain.handle('solver:solve', async (_ev, payload) => {
    if (!payload || !payload.project) throw new Error('Geçersiz çözüm isteği');
    const sendProgress = data => {
      try {
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
          mainWindow.webContents.send('solver:progress', data);
        }
      } catch {
        // pencere kapanırken IPC gönderimini sessizce yoksay
      }
    };
    const solveOpts = {
      findPartialOnInfeasible: true,
      ...(payload.options || {})
    };
    const res = await engine.solve(payload.project, solveOpts, {
      onEngineProgress: (engineId, progress) => {
        sendProgress({ engineId, progress });
      },
      onBestUpdated: best => {
        if (best && best.placements) {
          sendProgress({
            engineId: best.engine || 'ortools',
            progress: {
              assignedBlocks: Object.keys(best.placements).length,
              bestPlacements: best.placements,
              qualityScore: best.evaluation?.qualityScore ?? 0,
              message: `Ara çözüm bulundu (${Object.keys(best.placements).length} blok)`
            }
          });
        }
      }
    });
    if (res.bestResult?.evaluation?.validation?.isValid && payload.project.id) {
      store.saveSolutionHistory(payload.project.id, {
        engine: res.bestResult.engine,
        status: res.bestResult.status,
        qualityScore: res.bestResult.evaluation.qualityScore,
        elapsedMs: res.elapsedMs,
        placements: res.bestResult.placements
      });
    }
    return res;
  });

  ipcMain.handle('solver:cancel', () => engine.cancelAll());

  ipcMain.handle('solver:listSolutions', (_ev, projectId) => {
    if (typeof projectId !== 'string') return [];
    return store.listSolutionHistory(projectId);
  });

  ipcMain.handle('auth:openLogin', () => openEvrakPlusLoginWindow());
  ipcMain.handle('auth:openBrowserLogin', () => startSystemBrowserLogin());
  ipcMain.handle('auth:status', () => inspectEvrakPlusSession());
  ipcMain.handle('auth:setDisplayName', async (_event, rawName) => {
    const clean = String(rawName || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const st = await inspectEvrakPlusSession();
    if (!st.loggedIn || !st.username) return st;
    const profiles = readAuthProfiles();
    if (clean) {
      profiles[st.username] = { displayName: clean, custom: true, updatedAt: new Date().toISOString() };
    } else {
      delete profiles[st.username];
    }
    writeAuthProfiles(profiles);
    const next = await inspectEvrakPlusSession();
    notifyAuthChanged(next);
    return next;
  });
  ipcMain.handle('auth:logout', () => logoutEvrakPlusSession());

  ipcMain.handle('system:info', () => {
    const paths = resolveEmbeddedPaths({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath });
    return {
      appVersion: APP_VERSION,
      electron: process.versions.electron,
      node: process.versions.node,
      storageBackend: store?.backend || 'unknown',
      platform: process.platform,
      arch: process.arch,
      cpus: os.cpus().length,
      totalMemGB: Math.round(os.totalmem() / (1024 ** 3) * 10) / 10,
      freeMemGB: Math.round(os.freemem() / (1024 ** 3) * 10) / 10,
      embedded: paths.existence
    };
  });

  ipcMain.handle('updater:check', () => checkLatestRelease());
  ipcMain.handle('updater:downloadAndInstall', (_ev, info) => downloadAndInstallRelease(info));
  ipcMain.handle('export:pdf', (_ev, opts) => exportHtmlToPdf(opts));
  ipcMain.handle('export:print', (_ev, opts) => printPdfDocument(opts));
  ipcMain.handle('export:savePngBatch', (_ev, opts) => savePngBatch(opts));
  ipcMain.handle('savedPlans:list', (_ev, projectId) => {
    if (typeof projectId !== 'string' || projectId.length > 120) return [];
    return store.listSavedPlans(projectId);
  });
  ipcMain.handle('savedPlans:save', (_ev, payload) => {
    if (!payload || !payload.entry) throw new Error('Geçersiz kayıtlı dağıtım isteği');
    return store.saveSavedPlan(payload.projectId || 'default', payload.entry);
  });
  ipcMain.handle('savedPlans:delete', (_ev, planId) => {
    if (typeof planId !== 'string' || planId.length > 120) return false;
    return store.deleteSavedPlan(planId);
  });
  ipcMain.handle('telemetry:event', (_ev, payload) => {
    if (!payload || typeof payload.event !== 'string') return { ok: false };
    return sendTelemetryPing(payload.event, payload.meta || {});
  });
}

async function cleanShutdownAndExit() {
  if (isQuitting) return;
  isQuitting = true;
  closeActiveLoopbackServer();
  try {
    if (authWindow && !authWindow.isDestroyed()) authWindow.destroy();
  } catch {
    // ignore
  }
  try {
    if (engine) {
      await Promise.race([
        engine.cancelAll(),
        new Promise(resolve => setTimeout(resolve, 1500))
      ]);
    }
  } catch {
    // ignore
  }
  try {
    if (store) store.close();
  } catch {
    // ignore
  }
  app.exit(0);
}

if (app && typeof app.whenReady === 'function') {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
    });

    app.whenReady().then(() => {
      Menu.setApplicationMenu(null);
      const dataDir = path.join(app.getPath('userData'), 'data');
      store = new SqliteProjectStore(path.join(dataDir, 'evrakplus.sqlite'));
      const embedded = resolveEmbeddedPaths({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath });
      engine = new MultiSolverEngine({
        ortools: { pythonBin: embedded.pythonBin },
        scip: { pythonBin: embedded.pythonBin },
        highs: { pythonBin: embedded.pythonBin },
        timefold: { javaBin: embedded.javaBin, jarPath: embedded.timefoldJar },
        choco: { javaBin: embedded.javaBin, jarPath: embedded.chocoJar },
        minizinc: { minizincBin: embedded.minizincBin, backendSolver: 'gecode' }
      });
      registerIpcHandlers();
      createWindow();
      void probeDesktopPkceSupport();
      setTimeout(() => { sendTelemetryPing('app_open'); }, 3000);
    });

    app.on('before-quit', ev => {
      if (!isQuitting) {
        ev.preventDefault();
        cleanShutdownAndExit();
      }
    });

    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') {
        cleanShutdownAndExit();
      }
    });
  }
}
