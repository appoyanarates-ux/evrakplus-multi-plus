/* =========================================================================
 * EvrakPlus Ders Dağıtım Multi Plus v1.0.0 — Tam Kapsamlı 18 Menülü Arayüz
 * - Referans Çarşaf arayüzünün %100 etkileşimli özelliklerini korur
 * - Masaüstü Electron (window.evrakplusBridge) ve Web API üzerinden 6 gerçek
 *   optimizasyon motorunu (OR-Tools, Timefold, Choco, MiniZinc, SCIP, HiGHS) yönetir
 * - Bağımsız tarayıcı önizlemesinde sınırlı tarayıcı çözücüsünü şeffaf biçimde sunar
 * ========================================================================= */
(function () {
  'use strict';
  const EP = window.EP;
  const $ = s => document.querySelector(s);
  const esc = EP.esc;
  const uid = EP.uid;
  const GUN = EP.GUN;
  const GK = EP.GK;

  const LS = 'evrakplus.multiplus.ui.v3';
  const LH = 'evrakplus.multiplus.hist.v3';
  const LS_PROFILES = 'evrakplus.multiplus.schoolProfiles.v1';
  const LOCK_SVG = '<svg class="lk-ico" viewBox="0 0 12 12" aria-label="kilitli"><rect x="2" y="5" width="8" height="6" rx="1.5" fill="currentColor"/><path d="M4 5V3.6a2 2 0 0 1 4 0V5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';

  const bridge = window.evrakplusBridge || null;
  const webApi = window.EVRAKPLUS_WEB_API || null;

  let S = null;
  let step = 'auto_schedule';
  let pc = [];
  let undo = [];
  let redo = [];
  let sel = '';
  let unQ = '';
  let running = null; // null | 'native' | 'full' | 'fill' | 'improve' | 'relax'
  let live = {};
  let relax = null;
  let wk = null;
  let pop = null;
  let drag = null;
  let dragTeacherSortId = null;
  let runCtx = null;
  let deferredInstall = null;
  let engineHealth = [];
  let sysInfo = null;
  let authUser = null; // null = ücretsiz yerel kullanım (üyelik çıkışı kilitli)
  let bulkMode = false;
  const bulkSel = new Set();
  let bulkDrag = null;
  let suppressNextCellClickAt = 0;
  let nativeStopMode = null; // null | 'stop' | 'maxFinish'
  let lastCellClick = null;
  let cellClickTimer = null;
  let lastDblToggleAt = 0;
  let isUntouchedDemo = false;
  let bootSolveRunning = false;
  let lastInfeasibleDiag = null;

  /* ---------- Canlı ve Birbirinden Belirgin Ders Renkleri & Hızlı Render Önbelleği ---------- */
  let SK = [];
  let BRANS = [];
  let colorN = -1;
  let dataRev = 1;
  let dirtyDataSave = false;
  let _lastSubjRev = -1;
  let _lastThemeKey = '';
  const _rc = {
    rev: -1,
    occ: null,
    precheck: null,
    loads: null,
    openMap: null,
    teacherMap: null,
    classMap: null,
    freeDayCtx: null,
    classGaps: null,
    alerts: null,
    freeDayRec: null,
    unplacedSug: null,
    unplacedSugKey: '',
    subjGroups: null,
    hasTcRules: null,
    ttkbByCourse: null,
    catalog: null
  };
  function bumpDataRev() {
    dataRev++;
    dirtyDataSave = true;
  }
  function ensureRenderCache() {
    if (_rc.rev !== dataRev) {
      _rc.rev = dataRev;
      _rc.occ = null;
      _rc.precheck = null;
      _rc.loads = null;
      _rc.openMap = null;
      _rc.teacherMap = null;
      _rc.classMap = null;
      _rc.freeDayCtx = null;
      _rc.classGaps = null;
      _rc.alerts = null;
      _rc.freeDayRec = null;
      _rc.unplacedSug = null;
      _rc.unplacedSugKey = '';
      _rc.subjGroups = null;
      _rc.hasTcRules = null;
      _rc.ttkbByCourse = null;
      _rc.catalog = null;
    }
  }
  function getTeacherMap() {
    ensureRenderCache();
    if (!_rc.teacherMap) {
      const m = new Map();
      for (const t of (S.teachers || [])) m.set(t.id, t);
      _rc.teacherMap = m;
    }
    return _rc.teacherMap;
  }
  function getTeacher(id) { return id ? (getTeacherMap().get(id) || null) : null; }
  function getClassMap() {
    ensureRenderCache();
    if (!_rc.classMap) {
      const m = new Map();
      for (const c of (S.classes || [])) m.set(c.id, c);
      _rc.classMap = m;
    }
    return _rc.classMap;
  }
  function getFreeDayCtx() {
    ensureRenderCache();
    if (!_rc.freeDayCtx && typeof EP.buildFreeDayContext === 'function') {
      _rc.freeDayCtx = EP.buildFreeDayContext(S);
      if (!_rc.loads) _rc.loads = _rc.freeDayCtx.loadsMap;
      if (!_rc.openMap) _rc.openMap = _rc.freeDayCtx.openMap;
    }
    return _rc.freeDayCtx;
  }
  function getOcc() { ensureRenderCache(); if (!_rc.occ) _rc.occ = EP.occ(S); return _rc.occ; }
  function getPrecheck() { ensureRenderCache(); if (!_rc.precheck) _rc.precheck = EP.precheck(S); return _rc.precheck; }
  function getLoads() { ensureRenderCache(); if (!_rc.loads) _rc.loads = EP.loads(S); return _rc.loads; }
  function getOpenMap() {
    ensureRenderCache();
    if (!_rc.openMap) {
      const m = new Map();
      for (const t of (S.teachers || [])) m.set(t.id, EP.openOf(S, t));
      _rc.openMap = m;
    }
    return _rc.openMap;
  }
  function getOpenTot(t) {
    const o = getOpenMap().get(t.id);
    return o ? o.tot : EP.openOf(S, t).tot;
  }
  function getClassGaps() { ensureRenderCache(); if (!_rc.classGaps) _rc.classGaps = EP.collectClassGaps(S); return _rc.classGaps; }
  function getAlerts() {
    ensureRenderCache();
    if (!_rc.alerts) _rc.alerts = typeof EP.assignmentAlerts === 'function' ? EP.assignmentAlerts(S) : [];
    return _rc.alerts;
  }
  function getFreeDayRec() {
    ensureRenderCache();
    if (!_rc.freeDayRec) _rc.freeDayRec = typeof EP.recommendFreeDaysForSchedule === 'function' ? EP.recommendFreeDaysForSchedule(S) : null;
    return _rc.freeDayRec;
  }
  function getUnplacedSug() {
    ensureRenderCache();
    const key = lastInfeasibleDiag ? 'diag' : 'plain';
    if (!_rc.unplacedSug || _rc.unplacedSugKey !== key) {
      _rc.unplacedSugKey = key;
      _rc.unplacedSug = typeof EP.analyzeUnplacedSuggestions === 'function' ? EP.analyzeUnplacedSuggestions(S, lastInfeasibleDiag) : null;
    }
    return _rc.unplacedSug;
  }
  function hasActiveTcRules() {
    ensureRenderCache();
    if (_rc.hasTcRules === null) _rc.hasTcRules = (S.rules || []).some(r => r.type === 'tclass' && r.on);
    return _rc.hasTcRules;
  }
  function getTtkbCourseCached(name, subjKey, branch) {
    if (typeof EP.ttkbTeachersForCourse !== 'function') return null;
    ensureRenderCache();
    if (!_rc.ttkbByCourse) _rc.ttkbByCourse = new Map();
    const k = `${name || ''}\u0001${subjKey || ''}\u0001${branch || ''}`;
    let v = _rc.ttkbByCourse.get(k);
    if (!v) {
      v = EP.ttkbTeachersForCourse(S, name, subjKey, branch);
      _rc.ttkbByCourse.set(k, v);
    }
    return v;
  }
  function getSubjTeacherGroups(subjKey) {
    ensureRenderCache();
    if (!_rc.subjGroups) _rc.subjGroups = new Map();
    if (_rc.subjGroups.has(subjKey)) return _rc.subjGroups.get(subjKey);
    const br = SB(subjKey);
    const probe = { id: '__grp__', classId: '', subj: subjKey, hours: 1 };
    const a = [];
    const ttkbList = [];
    const ttkbTags = new Map();
    const b = [];
    const c = [];
    for (const t of (S.teachers || [])) {
      if (br === EP.REHB || t.branch === br) { a.push(t); continue; }
      const m = EP.modeFor(S, t, probe);
      if (m === 'ttkb' || m === 'ttkb_cert') {
        ttkbList.push(t);
        ttkbTags.set(t.id, m === 'ttkb_cert' ? 'TTKB sertifikalı' : 'TTKB');
        continue;
      }
      if ((t.extra || []).includes(subjKey)) { b.push(t); continue; }
      c.push(t);
    }
    const res = { br, a, ttkbList, ttkbTags, b, c };
    _rc.subjGroups.set(subjKey, res);
    return res;
  }

  const colorStyle = document.createElement('style');
  document.head.appendChild(colorStyle);

  function syncSubj(force) {
    if (!force && _lastSubjRev === dataRev && SK.length) return;
    _lastSubjRev = dataRev;
    SK = Object.keys(S.subjects || {});
    BRANS = [...new Set([
      ...EP.BASE_BRANS,
      ...SK.map(k => EP.SB(S, k)).filter(b => b && b !== EP.REHB),
      ...(S.teachers || []).map(t => t.branch).filter(Boolean)
    ])];
    if (SK.length !== colorN) {
      colorN = SK.length;
      const pal = EP.VIVID_PALETTE || [];
      colorStyle.textContent = SK.map((k, i) => {
        if (i < pal.length) {
          const [lbg, lbd, dbg, dbd] = pal[i];
          return `.c${i}{background:light-dark(${lbg},${dbg})!important;border-left-color:light-dark(${lbd},${dbd})!important;color:light-dark(#0f172a,#f8fafc)!important}`;
        }
        const h = Math.round(((i - pal.length) * 137.508 + 24) % 360);
        return `.c${i}{background:light-dark(hsl(${h} 92% 76%),hsl(${h} 58% 30%))!important;border-left-color:light-dark(hsl(${h} 85% 42%),hsl(${h} 82% 66%))!important;color:light-dark(#0f172a,#f8fafc)!important}`;
      }).join('');
    }
  }
  const colorOf = k => 'c' + Math.max(0, SK.indexOf(k));
  const SN = k => EP.SN(S, k);
  const SS = k => EP.SS(S, k);
  const SB = k => EP.SB(S, k);
  const cName = id => EP.cName(S, id);
  const tName = t => EP.tName(t);
  const tShort = t => EP.tShort(t);

  /* ---------- Tema, Sol Menü, Kayıt, Geçmiş & Geri Al ---------- */
  const ICON_MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  const ICON_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  function applyTheme(t) {
    const uiStyle = (S && S.ui && S.ui.uiStyle === 'modern') ? 'modern' : 'classic';
    const isDark = t === 'dark' || (t !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const key = `${t || 'auto'}|${uiStyle}|${isDark ? 1 : 0}`;
    if (key === _lastThemeKey) return;
    _lastThemeKey = key;
    const root = document.documentElement;
    if (t === 'light' || t === 'dark') root.setAttribute('data-theme', t);
    else root.removeAttribute('data-theme');
    root.setAttribute('data-ui-style', uiStyle);
    const tb = $('#bToggleTheme');
    if (tb) {
      tb.innerHTML = isDark ? ICON_SUN : ICON_MOON;
      tb.title = isDark ? 'Açık temaya geç' : 'Koyu temaya geç';
    }
  }

  function applyReportZoom() {
    if (step !== 'reports') return;
    const pw = document.querySelector('#view .paperwrap');
    const pz = pw && pw.querySelector('.paperzoom');
    if (!pw || !pz) return;
    const zVal = (S && S.ui && S.ui.repZoom) || 'fit';
    if (zVal === 'fit') {
      const docEl = pz.querySelector('.doc');
      const docW = docEl ? docEl.offsetWidth || (docEl.classList.contains('landscape') ? 1123 : 794) : 794;
      const avail = Math.max(300, pw.clientWidth - 36);
      const scale = Math.min(1, Math.max(0.42, Math.floor((avail / docW) * 100) / 100));
      pz.style.zoom = String(scale);
    } else {
      pz.style.zoom = String((+zVal || 100) / 100);
    }
  }

  function applySideCollapsed() {
    const collapsed = Boolean(S && S.ui && S.ui.sideCollapsed);
    const appEl = document.querySelector('.app');
    if (appEl) appEl.classList.toggle('side-collapsed', collapsed);
    const btn = $('#bToggleSide');
    if (btn) {
      btn.textContent = collapsed ? '☰ Menü' : '☰';
      btn.title = collapsed ? 'Sol menüyü aç' : 'Sol menüyü gizle (geniş ekran)';
      btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    }
  }

  function loadLocal() {
    try {
      const j = localStorage.getItem(LS);
      if (j) {
        const o = JSON.parse(j);
        if (o && o.school) return EP.migrateState(o);
      }
    } catch (_) {}
    return null;
  }

  function loadSchoolProfiles() {
    try {
      const raw = localStorage.getItem(LS_PROFILES);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function buildProfileEntry(state, includeState = true) {
    const sum = EP.summarizeWorkspace(state);
    if (!includeState) return sum;
    const clean = EP.sanitizeExportProject(state);
    return Object.assign({}, sum, { state: clean });
  }

  function saveSchoolProfiles(map) {
    if (!map || typeof map !== 'object') return;
    try {
      localStorage.setItem(LS_PROFILES, JSON.stringify(map));
    } catch (_) {
      // Depo kotası dolarsa diğer profillerdeki ağır savedPlans/solutions önbelleğini buda
      try {
        const slim = {};
        for (const [k, v] of Object.entries(map)) {
          if (!v || typeof v !== 'object') continue;
          if (v.state && typeof v.state === 'object') {
            const st = Object.assign({}, v.state, {
              savedPlans: (v.state.savedPlans || []).slice(0, 2),
              solutions: []
            });
            slim[k] = Object.assign({}, v, { state: st });
          } else {
            slim[k] = v;
          }
        }
        localStorage.setItem(LS_PROFILES, JSON.stringify(slim));
      } catch (__) {
        // Electron ortamında SQLite yedeği olduğu için en kötü durumda yalnızca özet meta veriyi sakla
        try {
          const metaOnly = {};
          for (const [k, v] of Object.entries(map)) {
            if (!v || typeof v !== 'object') continue;
            metaOnly[k] = {
              type: v.type, typeKey: v.typeKey, typeLabel: v.typeLabel,
              projectId: v.projectId, schoolName: v.schoolName, updatedAt: v.updatedAt,
              classCount: v.classCount, teacherCount: v.teacherCount, cardCount: v.cardCount, placedCount: v.placedCount
            };
          }
          localStorage.setItem(LS_PROFILES, JSON.stringify(metaOnly));
        } catch (___) {}
      }
    }
  }

  function syncActiveProfileSnapshot(state) {
    if (!state || isUntouchedDemo || !EP.hasWorkspaceData(state)) return false;
    const profiles = loadSchoolProfiles();
    const key = EP.schoolTypeKey(state.school && state.school.type);
    profiles[key] = buildProfileEntry(state, true);
    saveSchoolProfiles(profiles);
    return true;
  }

  async function mergeNativeSavedPlans(state) {
    if (!state || !bridge || typeof bridge.listSavedPlans !== 'function') return state;
    try {
      const pid = state.id || 'default';
      const dbPlans = await bridge.listSavedPlans(pid);
      const byId = new Map();
      for (const p of (Array.isArray(dbPlans) ? dbPlans : [])) byId.set(p.id, p);
      for (const lp of (Array.isArray(state.savedPlans) ? state.savedPlans : [])) {
        if (lp && lp.id && !byId.has(lp.id)) {
          byId.set(lp.id, lp);
          if (typeof bridge.saveSavedPlan === 'function') {
            bridge.saveSavedPlan(pid, lp).catch(() => {});
          }
        }
      }
      state.savedPlans = [...byId.values()].sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
    } catch (_) {}
    return state;
  }

  async function loadProfileState(entry) {
    if (!entry) return null;
    let raw = entry.state || null;
    if (!raw && bridge && typeof bridge.loadProject === 'function' && entry.projectId) {
      try { raw = await bridge.loadProject(entry.projectId); } catch (_) {}
    }
    if (!raw) return null;
    const restored = EP.migrateState(raw);
    await mergeNativeSavedPlans(restored);
    return restored;
  }

  function resetTransientUiState() {
    undo = [];
    redo = [];
    sel = '';
    unQ = '';
    live = {};
    relax = null;
    lastInfeasibleDiag = null;
    bulkSel.clear();
    closePop();
  }

  function hasSavedProfileData(entry) {
    if (!entry || typeof entry !== 'object') return false;
    if (!entry.state && !entry.projectId) return false;
    if (entry.state) return EP.hasWorkspaceData(entry.state);
    return Boolean(entry.classCount || entry.teacherCount || entry.cardCount || entry.placedCount || (entry.schoolName && entry.schoolName !== 'Yeni Okul'));
  }

  async function switchSchoolType(newType, opts = {}) {
    const oldType = S && S.school ? S.school.type : '';
    const oldKey = EP.schoolTypeKey(oldType);
    const newKey = EP.schoolTypeKey(newType);
    if (newKey === oldKey && !opts.forceClean) return false;

    const profiles = loadSchoolProfiles();
    const existing = (!opts.forceClean && newKey !== oldKey) ? profiles[newKey] : null;
    const canResume = hasSavedProfileData(existing);

    let mode = opts.mode || (opts.forceClean ? 'clean' : 'auto');
    if (mode === 'auto' && canResume) {
      const sumName = existing.schoolName || 'Yeni Okul';
      const clsN = existing.classCount || 0;
      const tchN = existing.teacherCount || 0;
      const choice = await askChoice(
        `${EP.schoolTypeLabel(newType)} — Kayıtlı Çalışma Bulundu`,
        `Bu okul türü için daha önce çalıştığınız "${sumName}" (${clsN} şube, ${tchN} öğretmen) kaydı bulundu. Kaldığınız yerden devam etmek mi, yoksa temiz bir program açmak mı istersiniz?`,
        [
          { label: 'Vazgeç', v: 'cancel' },
          { label: 'Temiz program aç', v: 'clean' },
          { label: 'Kaldığım yerden devam et', v: 'resume', pri: true }
        ]
      );
      if (!choice || choice === 'cancel') {
        render();
        return false;
      }
      mode = choice;
    }

    let archivedOld = false;
    if (!isUntouchedDemo && EP.hasWorkspaceData(S)) {
      archivedOld = syncActiveProfileSnapshot(S);
      if (bridge && typeof bridge.saveProject === 'function') {
        try { await bridge.saveProject(EP.stateToV3Project(S)); } catch (_) {}
      }
    }

    if (mode === 'resume' && canResume) {
      const restored = await loadProfileState(existing);
      if (restored) {
        S = restored;
        S.school.type = newType ? String(newType).trim() : '';
        isUntouchedDemo = false;
        resetTransientUiState();
        hist('Okul türüne dönüldü: ' + EP.schoolTypeLabel(newType));
        save(true);
        render();
        toast(`${EP.schoolTypeLabel(newType)} (${S.school.name}) çalışmanız yüklendi.` + (archivedOld ? ` Önceki (${EP.schoolTypeLabel(oldType)}) bilgileriniz saklandı.` : ''));
        return true;
      }
    }

    if (mode === 'clean' || opts.forceClean) {
      const updated = loadSchoolProfiles();
      delete updated[newKey];
      saveSchoolProfiles(updated);
    }

    S = EP.createCleanSchoolState(newType, S);
    isUntouchedDemo = false;
    resetTransientUiState();
    hist('Temiz okul türü: ' + EP.schoolTypeLabel(newType));
    save(true);
    render();
    toast(`${EP.schoolTypeLabel(newType)} için temiz program açıldı.` + (archivedOld ? ` Önceki (${EP.schoolTypeLabel(oldType)}) bilgileriniz daha sonra devam edebilmeniz için kaydedildi.` : ''));
    return true;
  }

  let saveT = 0;
  let idleSaveId = 0;
  let pendingUiOnly = true;
  const reqIdle = typeof window.requestIdleCallback === 'function'
    ? (fn => window.requestIdleCallback(fn, { timeout: 120 }))
    : (fn => setTimeout(fn, 16));
  const cancelIdle = typeof window.cancelIdleCallback === 'function'
    ? (id => window.cancelIdleCallback(id))
    : (id => clearTimeout(id));

  function cancelPendingSaveTimers() {
    if (saveT) { clearTimeout(saveT); saveT = 0; }
    if (idleSaveId) { cancelIdle(idleSaveId); idleSaveId = 0; }
  }

  function flushSave(uiOnly) {
    cancelPendingSaveTimers();
    pendingUiOnly = true;
    if (!S) return;
    const needHeavy = dirtyDataSave || !uiOnly;
    if (needHeavy) { try { syncAltCfgOnly(); } catch (_) {} }
    if (needHeavy) {
      S.updatedAt = new Date().toISOString();
      S.revision = Number(S.revision || 1) + 1;
    }
    try {
      const hasNativePlans = Boolean(bridge && typeof bridge.saveSavedPlan === 'function');
      const lsState = (hasNativePlans && Array.isArray(S.savedPlans) && S.savedPlans.length > 5)
        ? Object.assign({}, S, { savedPlans: S.savedPlans.slice(0, 5) })
        : S;
      localStorage.setItem(LS, JSON.stringify(lsState));
    } catch (_) {
      try {
        const slim = Object.assign({}, S, { savedPlans: (S.savedPlans || []).slice(0, 2) });
        localStorage.setItem(LS, JSON.stringify(slim));
      } catch (__) {
        try {
          const noPlans = Object.assign({}, S, { savedPlans: [] });
          localStorage.setItem(LS, JSON.stringify(noPlans));
        } catch (___) {}
      }
    }
    if (needHeavy) {
      dirtyDataSave = false;
      syncActiveProfileSnapshot(S);
      if (bridge && typeof bridge.saveProject === 'function') {
        try { bridge.saveProject(EP.stateToV3Project(S)).catch(() => {}); } catch (_) {}
      }
    }
  }
  function save(immediate) {
    bumpDataRev();
    pendingUiOnly = false;
    cancelPendingSaveTimers();
    if (immediate) { flushSave(false); return; }
    saveT = setTimeout(() => {
      saveT = 0;
      idleSaveId = reqIdle(() => { idleSaveId = 0; flushSave(pendingUiOnly); });
    }, 240);
  }
  function saveUi() {
    cancelPendingSaveTimers();
    saveT = setTimeout(() => {
      saveT = 0;
      idleSaveId = reqIdle(() => { idleSaveId = 0; flushSave(pendingUiOnly); });
    }, 240);
  }
  window.addEventListener('beforeunload', () => {
    if (saveT || idleSaveId || dirtyDataSave) flushSave(false);
  });

  function serializeUndoSnap(st) {
    if (!st) return '{}';
    const { savedPlans, ...slim } = st;
    return JSON.stringify(slim);
  }
  function restoreUndoSnap(raw) {
    const keepSaved = (S && Array.isArray(S.savedPlans)) ? S.savedPlans : [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.savedPlans)) parsed.savedPlans = keepSaved;
    return parsed;
  }

  function hist(label) {
    try {
      const h = JSON.parse(localStorage.getItem(LH) || '[]');
      h.unshift({ at: Date.now(), label, json: serializeUndoSnap(S) });
      localStorage.setItem(LH, JSON.stringify(h.slice(0, 8)));
    } catch (_) {}
  }
  function getHist() {
    try { return JSON.parse(localStorage.getItem(LH) || '[]'); } catch (_) { return []; }
  }
  function snap() {
    if (!bootSolveRunning) isUntouchedDemo = false;
    undo.push(serializeUndoSnap(S));
    if (undo.length > 35) undo.shift();
    redo = [];
  }
  const TRACKED_EDIT_MENUS = {
    teachers: '3. Öğretmenler',
    subjects: '4. Dersler ve Bloklar',
    assignments: '5. Ders Görevlendirmeleri',
    constraints: '6. Kural ve Kısıt Yönetimi'
  };
  function hasPendingScheduleChanges() {
    if (!S || !S.place || !Object.keys(S.place).length) return false;
    if (typeof EP.scheduleInputHash !== 'function') return false;
    const curHash = EP.scheduleInputHash(S);
    const rawDirty = !S.lastSolvedHash
      ? Boolean(S.pendingChangeMenus && S.pendingChangeMenus.length)
      : curHash !== S.lastSolvedHash;
    if (!rawDirty) return false;
    if (S.dismissedChangeHash && S.dismissedChangeHash === curHash) return false;
    return true;
  }
  function commit() {
    bumpDataRev();
    if (!bootSolveRunning) isUntouchedDemo = false;
    if (S && Array.isArray(S.altPlans) && S.altPlans.length) {
      syncActiveAltTabFromState();
    }
    if (S && S.place && Object.keys(S.place).length && TRACKED_EDIT_MENUS[step]) {
      if (!S.lastSolvedHash && typeof EP.scheduleInputHash === 'function') {
        // İlk kez düzenleme yapılıyorsa mevcut hash'i işaretleyip değişiklik uyarısını etkinleştir
        S.lastSolvedHash = 'pre-edit';
      }
      S.dismissedChangeHash = '';
      S.pendingChangeMenus = Array.isArray(S.pendingChangeMenus) ? S.pendingChangeMenus : [];
      const lbl = TRACKED_EDIT_MENUS[step];
      if (!S.pendingChangeMenus.includes(lbl)) S.pendingChangeMenus.push(lbl);
    }
    save();
    render();
  }

  /* ---------- Anonim Kullanım Sayacı (Kişisel/Okul verisi içermez) ---------- */
  function getWebTelemetryId() {
    try {
      const key = 'evrakplus.telemetry.id';
      let id = localStorage.getItem(key);
      if (id && /^[a-zA-Z0-9_-]{8,64}$/.test(id)) return id;
      id = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
        ? crypto.randomUUID()
        : ('w_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10));
      localStorage.setItem(key, id);
      return id;
    } catch (_) {
      return '';
    }
  }
  function teacherScaleBucket() {
    const n = (S && Array.isArray(S.teachers)) ? S.teachers.length : 0;
    if (n <= 0) return '0';
    if (n <= 15) return '1-15';
    if (n <= 35) return '16-35';
    if (n <= 60) return '36-60';
    return '61+';
  }
  function trackUsageEvent(eventName) {
    try {
      if (webApi && webApi.disabled) return;
      const meta = {
        schoolType: (S && S.school && S.school.type) ? String(S.school.type).slice(0, 48) : '',
        teacherBucket: teacherScaleBucket()
      };
      if (bridge && typeof bridge.trackEvent === 'function') {
        bridge.trackEvent(eventName, meta).catch(() => {});
        return;
      }
      if (typeof fetch !== 'function' || typeof window === 'undefined' || !window.location || !/^https?:$/i.test(window.location.protocol)) {
        return;
      }
      const installId = getWebTelemetryId();
      if (!installId) return;
      const baseSite = String(EP.EVRAKPLUS_SITE_URL || 'https://www.evrakplus.com/').replace(/\/+$/, '');
      const endpoint = baseSite + '/wp-json/evrakplus/v1/telemetry/ping';
      const payload = {
        install_id: installId,
        event: eventName,
        version: APP_VER,
        platform: webApi ? 'web-php' : 'web-pwa',
        arch: '',
        school_type: meta.schoolType,
        teacher_bucket: meta.teacherBucket
      };
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true
      }).catch(() => {});
    } catch (_) {}
  }

  /* ---------- Bildirim, Modal & EvrakPlus Üyelik Kapısı ---------- */
  function toast(t, ms) {
    const d = document.createElement('div');
    d.className = 'toast';
    d.textContent = t;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), ms || Math.max(3200, Math.min(9000, t.length * 45)));
  }

  function ask(msg, ok) {
    return new Promise(res => {
      const M = $('#modalRoot');
      M.innerHTML = `<div class="modal"><div class="box"><h2>Emin misiniz?</h2><p>${esc(msg)}</p><div class="row" style="justify-content:flex-end"><button class="btn" id="mNo">Vazgeç</button><button class="btn pri" id="mOk">${esc(ok || 'Evet')}</button></div></div></div>`;
      $('#mNo').addEventListener('click', () => { M.innerHTML = ''; res(false); });
      $('#mOk').addEventListener('click', () => { M.innerHTML = ''; res(true); });
    });
  }

  function askChoice(title, msg, opts) {
    return new Promise(res => {
      const M = $('#modalRoot');
      M.innerHTML = `<div class="modal"><div class="box"><h2>${esc(title)}</h2><p>${esc(msg)}</p><div class="row" style="justify-content:flex-end">${opts.map((o, i) => `<button class="btn ${o.pri ? 'pri' : ''}" data-ch="${i}">${esc(o.label)}</button>`).join('')}</div></div></div>`;
      M.querySelectorAll('[data-ch]').forEach(b => b.addEventListener('click', () => { M.innerHTML = ''; res(opts[+b.dataset.ch].v); }));
    });
  }

  function warnAsk(title, items, ok) {
    return new Promise(res => {
      const M = $('#modalRoot');
      M.innerHTML = `<div class="modal"><div class="box"><h2>${esc(title)}</h2><ul style="margin:8px 0 12px 18px;line-height:1.5">${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="small muted">Yine de devam ederseniz dağıtım bu dersleri yerleştiremeyebilir; “Dağıtılamayan dersler” bölümünde nedenleri görünür.</p><div class="row" style="justify-content:flex-end"><button class="btn" id="mNo">Vazgeç</button><button class="btn pri" id="mOk">${esc(ok || 'Yine de devam et')}</button></div></div></div>`;
      $('#mNo').addEventListener('click', () => { M.innerHTML = ''; res(false); });
      $('#mOk').addEventListener('click', () => { M.innerHTML = ''; res(true); });
    });
  }

  function showText(title, txt) {
    const M = $('#modalRoot');
    M.innerHTML = `<div class="modal"><div class="box"><h2>${esc(title)}</h2><p class="small muted">İçeriği kopyalayabilirsiniz.</p><textarea readonly id="mTxt"></textarea><div class="row" style="justify-content:flex-end"><button class="btn" id="mCp">Kopyala</button><button class="btn pri" id="mX">Kapat</button></div></div></div>`;
    $('#mTxt').value = txt;
    $('#mX').addEventListener('click', () => { M.innerHTML = ''; });
    $('#mCp').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(txt); toast('Kopyalandı.'); }
      catch (_) { $('#mTxt').select(); toast('Seçildi; Ctrl+C ile kopyalayın.'); }
    });
  }

  function showImg(cv, name) {
    const M = $('#modalRoot');
    const url = cv.toDataURL('image/png');
    M.innerHTML = `<div class="modal"><div class="box"><h2>${esc(name)}</h2><img src="${url}" alt="Program görseli" style="width:100%;border-radius:10px;border:1px solid var(--line)"><div class="row" style="justify-content:flex-end"><a class="btn pri" href="${url}" download="${esc(name)}.png">PNG İndir</a><button class="btn" id="mX">Kapat</button></div></div></div>`;
    $('#mX').addEventListener('click', () => { M.innerHTML = ''; });
  }

  const APP_VER = (bridge && bridge.appVersion) || '2.9.13';
  let updateInfo = null;
  let updateProgress = null;
  const isMember = () => Boolean(authUser && (authUser.loggedIn || authUser.entitlementValid));

  function browserPrintHtml(html) {
    const ifr = document.createElement('iframe');
    ifr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(ifr);
    const cleanup = () => { setTimeout(() => { try { ifr.remove(); } catch (_) {} }, 1500); };
    ifr.onload = () => {
      try {
        ifr.contentWindow.focus();
        ifr.contentWindow.print();
      } catch (_) {
        const w = window.open('', '_blank');
        if (w) { w.document.open(); w.document.write(html); w.document.close(); setTimeout(() => w.print(), 250); }
      }
      cleanup();
    };
    ifr.srcdoc = html;
  }

  async function exportReportPdf(html, title, landscape) {
    const safeTitle = String(title || 'DersMatrix-Program').replace(/[\\/:*?"<>|]+/g, '').trim() || 'DersMatrix-Program';
    if (bridge && typeof bridge.exportPdf === 'function') {
      toast('PDF dosyası hazırlanıyor…');
      try {
        const res = await bridge.exportPdf({
          html,
          defaultFilename: safeTitle + '.pdf',
          landscape: Boolean(landscape),
          paperSize: EP.rep(S).paper === 'A3' ? 'A3' : 'A4'
        });
        if (res && res.ok) toast('PDF belgesi kaydedildi ve açıldı.');
        else if (res && !res.canceled) toast('PDF oluşturulamadı.');
      } catch (err) {
        toast('PDF hatası: ' + (err && err.message ? err.message : String(err)));
      }
      return;
    }
    browserPrintHtml(html);
    toast('Yazdırma / PDF kaydetme penceresi açıldı (Hedef: PDF olarak kaydet).');
  }

  async function printPdfReport(html, landscape, title) {
    if (bridge && typeof bridge.printHtml === 'function') {
      toast('Yazıcı penceresi açılıyor…');
      try {
        const res = await bridge.printHtml({
          html,
          title: title || S.school.name || 'DersMatrix Program',
          landscape: Boolean(landscape),
          paperSize: EP.rep(S).paper === 'A3' ? 'A3' : 'A4'
        });
        if (res && res.fallbackPdf) toast('Belge PDF olarak açıldı; Ctrl+P ile yazdırabilirsiniz.');
        else if (res && res.ok) toast('Yazdırma işlemi yazıcıya gönderildi.');
        else if (res && res.error && !res.canceled && !/cancel/i.test(res.error)) toast('Yazdırma uyarısı: ' + res.error);
      } catch (err) {
        toast('Yazdırma hatası: ' + (err && err.message ? err.message : String(err)));
      }
      return;
    }
    browserPrintHtml(html);
  }

  function fmtUpdateSize(upd) {
    if (!upd) return '';
    const isPatch = Boolean(upd.supportsPatch && upd.patchSize);
    const bytes = isPatch ? upd.patchSize : upd.assetSize;
    if (!bytes) return '';
    const mb = (bytes / (1024 * 1024)).toFixed(2);
    if (isPatch) {
      const kb = Math.round(bytes / 1024).toLocaleString('tr-TR');
      return `${mb} MB (${kb} KB)`;
    }
    return `${mb} MB`;
  }

  function renderUpdateBanner() {
    const b = $('#banner');
    if (!b) return;
    if (updateProgress) {
      b.innerHTML = `<div class="upd-banner"><span>${esc(updateProgress.message || 'Güncelleme indiriliyor…')}</span><div class="bar" style="width:220px;margin:0"><i style="width:${updateProgress.percent || 0}%;background:var(--ok)"></i></div></div>`;
      return;
    }
    if (updateInfo && updateInfo.updateAvailable) {
      const sz = fmtUpdateSize(updateInfo);
      const modeLbl = updateInfo.supportsPatch ? `Hızlı Mini Yama${sz ? ' · ' + sz : ''}` : (sz ? `Tam Kurulum · ${sz}` : '');
      b.innerHTML = `<div class="upd-banner"><span>Yeni sürüm hazır: <b>v${esc(updateInfo.latestVersion)}</b>${modeLbl ? ` <span class="pill ok">${esc(modeLbl)}</span>` : ''} (Mevcut: v${esc(APP_VER)})</span><div class="row"><button class="btn sm pri" data-act="installUpdate">${updateInfo.supportsPatch ? 'Hızlı Güncelle' : 'Şimdi Güncelle ve Kur'}</button><button class="btn sm ghost" data-act="dismissUpdate">Sonra</button></div></div>`;
    }
  }

  async function doEvrakPlusLogin() {
    if (bridge && typeof bridge.startAuth === 'function') {
      toast('EvrakPlus giriş penceresi açılıyor… Giriş yaptığınızda otomatik tanınacaktır.');
      const st = await bridge.startAuth();
      if (st && st.loggedIn) {
        authUser = st;
        render();
        toast(`EvrakPlus girişi tamamlandı: ${st.displayName || st.username} — Filigransız çıktı aktif!`);
        return true;
      }
      return false;
    }
    window.open(EP.EVRAKPLUS_LOGIN_URL, '_blank', 'noopener,noreferrer');
    return false;
  }

  async function doEvrakPlusBrowserLogin() {
    if (bridge && typeof bridge.startBrowserAuth === 'function') {
      toast('Tarayıcınızda Google / EvrakPlus giriş sayfası açılıyor… Giriş yaptığınızda uygulama otomatik tanıyacaktır.');
      const st = await bridge.startBrowserAuth();
      if (st && st.loggedIn) {
        authUser = st;
        render();
        toast(`EvrakPlus girişi tamamlandı: ${st.displayName || st.username} — Filigransız çıktı aktif!`);
        return true;
      }
      return false;
    }
    return doEvrakPlusLogin();
  }

  async function doEvrakPlusLogout() {
    if (bridge && typeof bridge.logoutAuth === 'function') {
      await bridge.logoutAuth();
    }
    authUser = null;
    render();
    toast('EvrakPlus oturumu kapatıldı.');
  }

  async function refreshEvrakPlusAuth(silent) {
    if (bridge && typeof bridge.getAuthStatus === 'function') {
      try {
        const st = await bridge.getAuthStatus();
        authUser = st && st.loggedIn ? st : null;
        render();
        if (!silent) toast(authUser ? `Oturum aktif: ${authUser.displayName || authUser.username}` : 'Aktif EvrakPlus oturumu bulunamadı. Uygulama içinden giriş yapın.');
        return Boolean(authUser);
      } catch (_) {}
    } else if (typeof location !== 'undefined' && /evrakplus\.com$/i.test(location.hostname)) {
      try {
        const r = await fetch('/wp-json/evrakplus-multi-plus/v1/auth/me', { credentials: 'include' });
        if (r.ok) {
          const data = await r.json();
          if (data && data.user) {
            authUser = { loggedIn: true, entitlementValid: true, username: data.user.username || data.user.name, displayName: data.user.name || data.user.username };
            render();
            return true;
          }
        }
      } catch (_) {}
    }
    return false;
  }

  function resolveExportMode(actionLabel) {
    if (isMember()) return Promise.resolve('clean');
    return new Promise(res => {
      const M = $('#modalRoot');
      M.innerHTML = `<div class="modal"><div class="box">
        <h2>${esc(actionLabel)}</h2>
        <p>Üye olmadan da çıktı alabilirsiniz; üyesiz çıktılarda belgenin her yerinde büyük ve küçük <b>EVRAK PLUS</b> filigran yazıları yer alır.</p>
        <div class="msg info"><span class="ic">i</span><div>Ücretsiz EvrakPlus hesabınızla giriş yaptığınızda filigranlar otomatik kalkar ve <b>tamamen temiz resmi çıktı</b> alırsınız.</div><span></span></div>
        <div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap">
          <button class="btn ghost" id="mExpCancel">Vazgeç</button>
          <button class="btn" id="mExpGuest">Üye Olmadan Filigranlı İndir</button>
          ${bridge && typeof bridge.startBrowserAuth === 'function' ? '<button class="btn" id="mExpBrowserLogin">Google ile Giriş Yap</button>' : ''}
          <button class="btn pri" id="mExpLogin">EvrakPlus ile Giriş Yap (Filigransız)</button>
        </div>
      </div></div>`;
      $('#mExpCancel').addEventListener('click', () => { M.innerHTML = ''; res(null); });
      $('#mExpGuest').addEventListener('click', () => { M.innerHTML = ''; res('watermarked'); });
      const bBtn = $('#mExpBrowserLogin');
      if (bBtn) {
        bBtn.addEventListener('click', async () => {
          M.innerHTML = '';
          const ok = await doEvrakPlusBrowserLogin();
          res(ok ? 'clean' : null);
        });
      }
      $('#mExpLogin').addEventListener('click', async () => {
        M.innerHTML = '';
        const ok = await doEvrakPlusLogin();
        res(ok ? 'clean' : null);
      });
    });
  }

  function requireCloudMembership(actionLabel) {
    if (isMember()) return true;
    const M = $('#modalRoot');
    M.innerHTML = `<div class="modal"><div class="box">
      <h2>Ücretsiz EvrakPlus üyeliği gerekli</h2>
      <p><b>${esc(actionLabel)}</b> için ücretsiz EvrakPlus hesabınızla giriş yapın.</p>
      <div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap">
        <button class="btn ghost" id="mLater">Daha Sonra</button>
        ${bridge && typeof bridge.startBrowserAuth === 'function' ? '<button class="btn" id="mBrowserLogin">Google ile Giriş Yap</button>' : ''}
        <button class="btn pri" id="mLogin">EvrakPlus ile Giriş Yap</button>
      </div>
    </div></div>`;
    $('#mLater').addEventListener('click', () => { M.innerHTML = ''; });
    const mb = $('#mBrowserLogin');
    if (mb) mb.addEventListener('click', () => { M.innerHTML = ''; doEvrakPlusBrowserLogin(); });
    $('#mLogin').addEventListener('click', () => { M.innerHTML = ''; doEvrakPlusLogin(); });
    return false;
  }

  function downloadBlob(name, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(name + ' indirildi.');
  }
  const fileName = ext => (S.school.name || 'program').replace(/[\\/:*?"<>|]+/g, '').trim() + '.' + ext;
  const projJson = () => JSON.stringify(EP.sanitizeExportProject(S), null, 2);

  /* ---------- Ortak UI Yardımcıları ---------- */
  const H = (t, d, act = '') => `<div class="head"><div><h1>${t}</h1><p>${d}</p></div><div class="row">${act}</div></div>`;
  const fmtN = n => n == null ? '—' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' M' : n >= 1e3 ? Math.round(n / 1e3) + ' B' : String(n);
  const fmtMs = ms => ms == null ? '—' : ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' sn';
  const MODE_TAG = {
    brans: ['Branş', 'okBg', 'ok'],
    ttkb: ['TTKB Aylık Karşılığı ✓', 'infoBg', 'info'],
    ttkb_cert: ['TTKB Sertifikalı', 'infoBg', 'info'],
    rehber: ['Rehber öğretmen', 'soft', 'mute'],
    ek: ['Branş dışı (tanımlı)', 'warnBg', 'warn'],
    dis: ['TTKB / Branş dışı', 'errBg', 'err']
  };

  function modeTag(card) {
    const m = EP.tMode(S, card);
    if (!m) return '<span class="tag" style="background:var(--errBg);color:var(--err)">Öğretmen yok</span>';
    const x = MODE_TAG[m] || MODE_TAG.dis;
    const t = getTeacher(card.teacherId);
    const info = t && typeof EP.ttkbInfoFor === 'function' ? EP.ttkbInfoFor(S, t, card.subj) : null;
    let tip = '';
    if (m === 'ttkb' || m === 'ttkb_cert') tip = info && info.reason ? info.reason : 'TTKB 9 Sayılı Karar kapsamında okutabileceği ders.';
    else if (m === 'dis') {
      const sug = info && info.suggestedAreas && info.suggestedAreas.length ? ' Resmî alanlar: ' + info.suggestedAreas.slice(0, 4).join(', ') + '.' : '';
      tip = 'TTKB 9 Sayılı Karar listesinde öğretmenin ana branşında yer almıyor (kullanıcı tercihiyle atanabilir).' + sug;
    } else if (m === 'ek') {
      tip = 'Öğretmen profilinde branş dışı okutabileceği ders olarak tanımlı.';
    }
    return `<span class="tag" style="background:var(--${x[1]});color:var(--${x[2]})"${tip ? ` title="${esc(tip)}"` : ''}>${x[0]}</span>`;
  }

  function ttkbFeedback(t, card) {
    if (!t || !card) return '';
    let extraWarn = '';
    if (typeof EP.isRehberCard === 'function' && EP.isRehberCard(S, card)) {
      const others = S.cards
        .filter(x => x.id !== card.id && x.classId !== card.classId && x.teacherId === t.id && EP.isRehberCard(S, x))
        .map(x => cName(x.classId));
      const uniq = [...new Set(others)];
      if (uniq.length) {
        extraWarn = ` · DİKKAT (Çift Rehberlik!): ${t.name} zaten ${uniq.join(', ')} şubesinin rehber öğretmeni!`;
      }
    }
    const m = EP.tMode(S, card);
    const info = typeof EP.ttkbInfoFor === 'function' ? EP.ttkbInfoFor(S, t, card.subj) : null;
    if (m === 'ttkb') {
      const aNo = info && info.areaNo ? ` (Sıra ${info.areaNo})` : '';
      return extraWarn + ` · TTKB 9 Sayılı Karar${aNo}: Aylık karşılığı okutabilir ✓`;
    }
    if (m === 'ttkb_cert') {
      return extraWarn + ' · TTKB Özel Kural: Hizmet içi eğitim / sertifika ile okutabilir.';
    }
    if (m === 'dis') {
      const sug = info && info.suggestedAreas && info.suggestedAreas.length
        ? ` Resmî listede bu ders ${info.suggestedAreas.slice(0, 3).join(', ')} alan(lar)ına bağlıdır.`
        : '';
      return extraWarn + ` · Bilgi (TTKB dışı — tercihinizle atandı): Öğretmenin ana branşı/TTKB listesinde yok.${sug}`;
    }
    return extraWarn;
  }

  function assignMsg(r) {
    const parts = [];
    if (r.ttkb) parts.push(`${r.ttkb} tanesi TTKB aylık karşılığı`);
    if (r.ek) parts.push(`${r.ek} tanesi branş dışı`);
    return r.n
      ? `${r.n} derse öğretmen atandı${parts.length ? ` (${parts.join(', ')})` : ''}.${r.miss ? ` ${r.miss} ders boşta: uygun branş/TTKB öğretmeni yok veya yükü dolu.` : ''}`
      : (r.miss ? `${r.miss} ders için uygun öğretmen bulunamadı.` : 'Atanacak boş ders yok.');
  }

  function matrix(kind, o) {
    const D = +S.school.D, P = +S.school.P, tm = EP.times(S);
    const st = (d, p) => (kind === 'cls' || kind === 'room') ? ((o.closed || []).includes(d + '-' + p) ? 1 : 0) : ((o.av || {})[d + '-' + p] || 0);
    const lab = ['Müsait', 'Kapalı', 'Tercihen boş'];
    let freeDayBar = '';
    if (kind === 't') {
      const fCtx = getFreeDayCtx();
      const closedDays = (fCtx && fCtx.closedDaysMap && fCtx.closedDaysMap.get(o.id)) || (typeof EP.teacherClosedDays === 'function' ? EP.teacherClosedDays(S, o) : []);
      const cap = typeof EP.canTeacherHaveFreeDay === 'function' ? EP.canTeacherHaveFreeDay(S, o, 1, fCtx) : { ok: false, load: 0, openDays: D, reason: '' };
      const pick = typeof EP.pickBestFreeDayForTeacher === 'function' ? EP.pickBestFreeDayForTeacher(S, o, {}, fCtx) : { ok: false, dayName: '', reason: '' };
      const opTot = typeof getOpenTot === 'function' ? getOpenTot(o) : (typeof EP.openOf === 'function' ? EP.openOf(S, o).tot : D * P);
      const tLoad = Number(cap.load || 0);
      const curFitOk = tLoad <= opTot;
      const mf = typeof EP.teacherMaxFreeDays === 'function' ? EP.teacherMaxFreeDays(S, o, fCtx) : { closedCount: closedDays.length, maxExtraFree: cap.maxFreePossible || 0, maxTotalFree: Math.min(4, D - 1), fitsCurrent: curFitOk };
      const autoMaxOn = Boolean(S.ui && S.ui.autoFreeDays);
      const openTeachersCnt = (S.teachers || []).filter(t => ((fCtx && fCtx.closedDaysMap && fCtx.closedDaysMap.get(t.id)) || []).length === 0).length;
      const solverTargetCnt = (S.teachers || []).filter(t => Number(t.wantFreeDays || 0) > 0).length;
      const hasAnyClosed = Object.values(o.av || {}).some(v => v === 1);
      const maxFreeChoice = Math.min(4, Math.max(1, D - 1));
      const wantFree = Math.max(0, Math.min(maxFreeChoice, Number(o.wantFreeDays || 0)));
      const closedLbl = closedDays.length
        ? `${closedDays.length} kapalı gün: ${closedDays.map(d => GUN[d]).join(', ')}`
        : `Kapalı günü yok (${D} gün açık)`;
      const makeBtnLabel = pick.ok
        ? (closedDays.length ? `+1 Ek Boş Gün Kapat (${esc(pick.dayName)})` : `Uygun Boş Gün Kapat (${esc(pick.dayName)})`)
        : (closedDays.length ? 'Ek Boş Gün Kapatılamaz' : 'Boş Gün Kapatılamaz');
      let freeNoteHtml = '';
      if (!curFitOk) {
        freeNoteHtml = `<div class="small" style="margin-top:6px;color:var(--err);font-weight:600">Uyarı: Mevcut kapalı saatler nedeniyle ders yükü (${tLoad} sa) kalan açık kapasiteye (${opTot} sa) sığmıyor! Lütfen “Kapalı Saatleri Aç” düğmesini kullanın veya bazı saatleri açın.</div>`;
      } else if (closedDays.length > 0 && !pick.ok && (pick.reason || cap.reason)) {
        freeNoteHtml = `<div class="small muted" style="margin-top:6px"><span style="color:var(--ok);font-weight:600">✓ Mevcut ${closedDays.length} boş günle ders yükü (${tLoad}/${opTot} sa) kalan ${cap.openDays} açık güne sığıyor.</span> ${esc(pick.reason || cap.reason)}</div>`;
      } else if (!pick.ok && (pick.reason || cap.reason)) {
        freeNoteHtml = `<div class="small muted" style="margin-top:6px;color:var(--warn)">Not: ${esc(pick.reason || cap.reason)}</div>`;
      }
      const freeDayOpts = [1, 2, 3, 4].filter(n => n < D).map(n => {
        const withinCap = mf.fitsCurrent && n <= mf.maxTotalFree;
        return `<option value="${n}" ${wantFree === n ? 'selected' : ''}>${n} gün boş bırak (çözücü seçsin)${withinCap ? '' : ' · yük fazla'}</option>`;
      }).join('');
      freeDayBar = `<div class="card" id="freeDayBox" style="background:var(--soft);border:1.5px solid var(--tabBdr);padding:12px 14px;margin-bottom:12px">
        <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div>
            <b style="font-size:13.5px">Boş Gün Oluşturma &amp; Otomatik Hedef (1–4)</b>
            <span class="pill ${!curFitOk ? 'err' : (closedDays.length || wantFree || autoMaxOn) ? 'ok' : 'warn'}" style="margin-left:6px">${esc(closedLbl)}</span>
            ${wantFree ? `<span class="pill" style="background:var(--infoBg);color:var(--info);margin-left:4px">Çözücü hedefi: ${wantFree} boş gün</span>` : ''}
            ${autoMaxOn ? `<span class="pill ok" style="margin-left:4px">Dağıtım Maks. Boş Gün: Açık${mf.maxTotalFree > 0 ? ` (≤${mf.maxTotalFree} gün)` : ''}</span>` : ''}
            <div class="small muted" style="margin-top:3px">1–4 gün arası esnek boş gün hedefi seçebilir veya Dağıtım sayfasındaki <b>Maksimum boş gün</b> moduyla paralel olarak tüm uygun öğretmenlerde en fazla boş günü otomatik aratabilirsiniz.</div>
          </div>
        </div>
        <div class="row" style="margin-top:10px;gap:8px;align-items:flex-end;flex-wrap:wrap">
          <label class="f" style="min-width:230px">Otomatik Boş Gün (Çözücü Seçsin)
            <select data-t="${o.id}" data-f="wantFreeDays" title="Gün sabitlemeden OR-Tools çözücüsünün 1, 2, 3 veya 4 gün otomatik boş bırakmasını sağlar; Dağıtım ve Program > Maksimum boş gün ile paralel çalışır">
              <option value="0" ${wantFree === 0 ? 'selected' : ''}>Kapalı (özel hedef yok)</option>
              ${freeDayOpts}
            </select>
          </label>
          <label class="chip ${autoMaxOn ? 'on' : ''}" style="min-height:38px;border-color:light-dark(#059669,#34d399)" title="Dağıtım ve Program sayfasındaki 'Maksimum boş gün' kutucuğuyla doğrudan bağlıdır; tüm açık öğretmenlere mümkün olan en fazla boş günü oluşturur">
            <input type="checkbox" data-ui="autoFreeDays" ${autoMaxOn ? 'checked' : ''}> Dağıtımda Maksimum Boş Gün
          </label>
          <button class="btn sm pri" data-act="makeTeacherFreeDay" data-id="${o.id}" ${pick.ok ? '' : 'disabled'} title="${esc(pick.ok ? `Önerilen gün: ${pick.dayName} (branş ve okul dengesi gözetilir)` : (pick.reason || cap.reason || 'Uygun boş gün bulunamadı'))}">
            ${makeBtnLabel}
          </button>
          ${hasAnyClosed ? `<button class="btn sm ghost" data-act="clearTeacherClosed" data-id="${o.id}" title="Bu öğretmenin tüm kapalı saatlerini açar">Kapalı Saatleri Aç</button>` : ''}
        </div>
        ${freeNoteHtml}
        <div class="row" style="margin-top:10px;padding-top:9px;border-top:1px dashed var(--line);justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="small muted"><b>Toplu İşlem</b> · Günü kapatılmayan: <b>${openTeachersCnt}</b> öğretmen${solverTargetCnt ? ` · Çözücü boş gün hedefli: <b>${solverTargetCnt}</b>` : ''}${mf.fitsCurrent ? ` · Bu öğretmende maks: <b>${mf.maxTotalFree} boş gün</b>` : ''}</span>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <button class="btn sm free-pill" data-act="autoFreeDaysMaxSolver" ${S.teachers.length ? '' : 'disabled'} title="Her uygun öğretmenin yüküne göre mümkün olan maksimum (1–4) boş gün hedefini atar ve Dağıtım > Maksimum boş gün modunu açar">Maksimum Boş Gün Hedefle (1–4)</button>
            <button class="btn sm" data-act="autoFreeDaysSolver" ${openTeachersCnt ? '' : 'disabled'} title="Günü kapatılmayan tüm uygun öğretmenlere '1 gün boş bırak (çözücü seçsin)' hedefi ekler; programı kilitlemez">Açık Öğretmenlere Otomatik Boş Gün Hedefle</button>
            <button class="btn sm" data-act="autoFreeDaysClose" ${openTeachersCnt ? '' : 'disabled'} title="Günü kapatılmayan her uygun öğretmen için branş ve okul yoğunluğuna göre dengeli 1 tam gün kapatır">Açık Öğretmenlere Dengeli Boş Gün Kapat</button>
            ${solverTargetCnt ? `<button class="btn sm ghost" data-act="clearAllFreeDayTargets">Otomatik Hedefleri Sıfırla</button>` : ''}
          </div>
        </div>
      </div>`;
    }
    return `${freeDayBar}<table class="mx"><thead><tr><th style="width:84px"></th>${GUN.slice(0, D).map((g, d) => `<th data-act="mxDay" data-kind="${kind}" data-id="${o.id}" data-d="${d}" title="Tüm günü değiştir">${g}</th>`).join('')}</tr></thead><tbody>
      ${Array.from({ length: P }, (_, p) => `<tr><th data-act="mxRow" data-kind="${kind}" data-id="${o.id}" data-p="${p}" style="text-align:left">${p + 1}. ders<br><small class="muted">${(tm[p] || '').split('–')[0]}</small></th>${GUN.slice(0, D).map((g, d) => {
        const v = st(d, p);
        return `<td class="k${v}" data-act="mx" data-kind="${kind}" data-id="${o.id}" data-d="${d}" data-p="${p}">${kind === 'cls' || kind === 'room' ? (v ? 'Kapalı' : 'Açık') : lab[v]}</td>`;
      }).join('')}</tr>`).join('')}</tbody></table>
      <p class="small muted" style="margin-top:8px">${kind === 'cls' || kind === 'room' ? 'Hücreye tıklayarak saati açın veya kapatın.' : 'Tıkladıkça Müsait → Kapalı → Tercihen boş sırasıyla değişir. “Tercihen boş” kesin yasak değildir; motor mümkünse boş bırakır.'} Gün veya ders başlığına tıklamak tüm satır/sütunu değiştirir.</p>`;
  }

  function patChips(pats, h, attrs) {
    return `<div class="row" style="gap:4px;flex-wrap:wrap">${EP.partitions(h).map(p => {
      const i = pats.indexOf(p);
      return `<button class="btn sm ${i >= 0 ? 'pri' : ''}" ${attrs} data-p="${p}" aria-pressed="${i >= 0}">${i >= 0 && pats.length > 1 ? (i + 1) + '. ' : ''}${p}</button>`;
    }).join('')}</div>`;
  }

  function blkSelect(c) {
    const h = +c.hours || 1, e = EP.effCfg(S, c), g = EP.blkCfg(S, c.subj, h);
    const cur = c.bmode === 'auto' ? 'auto' : c.bmode === 'fixed' ? 'f:' + ((c.bpats || [])[0] || '') : 'inherit';
    const gtxt = g.mode === 'auto' ? 'oto' : g.pats[0];
    return `<select data-card="${c.id}" data-f="blk" style="width:100%;max-width:142px" aria-label="Blok düzeni">
      <option value="inherit" ${cur === 'inherit' ? 'selected' : ''}>Varsayılan (${esc(gtxt)})</option>
      ${EP.minPats(h) > 1 ? `<option value="auto" ${cur === 'auto' ? 'selected' : ''}>Çoklu (2+ tip)</option>` : ''}
      ${EP.partitions(h).map(p => `<option value="f:${p}" ${cur === 'f:' + p ? 'selected' : ''}>Sabit ${p}</option>`).join('')}
    </select>
    ${e.own && e.mode === 'auto' ? `<div style="margin-top:5px">${patChips(e.pats, h, `data-act="cardPat" data-id="${c.id}"`)}</div>` : ''}
    ${e.mode === 'auto' ? `<div class="small muted" style="margin-top:3px">Kullanılan: <b>${esc(c.pattern)}</b>${e.own ? ' · sınıfa özel' : ' · ' + esc(e.pats.join(' → '))}</div>` : e.own ? '<div class="small muted" style="margin-top:3px">sınıfa özel</div>' : ''}`;
  }

  const isLazyTeacherSelects = () => (S.teachers || []).length > 20;
  const tLazyAttr = card => isLazyTeacherSelects() ? ` data-lazy-topt="${card.id}"` : '';

  function tOptionsFull(card) {
    const L = getLoads();
    const grp = getSubjTeacherGroups(card.subj);
    const checkTc = hasActiveTcRules();
    const lab = (t, tag) => `${esc(t.name)} (${L[t.id] || 0}/${getOpenTot(t)})${tag ? ' · ' + tag : ''}${checkTc && card.teacherId !== t.id && EP.tcViolation(S, t, card) ? ' · sınır aşılır' : ''}`;
    const selAttr = t => card.teacherId === t.id ? 'selected' : '';
    const og = (l, ts, tagMap) => ts.length ? `<optgroup label="${l}">${ts.map(t => `<option value="${t.id}" ${selAttr(t)}>${lab(t, tagMap ? tagMap.get(t.id) : '')}</option>`).join('')}</optgroup>` : '';
    return `<option value="">— Öğretmen seç —</option>`
      + og(grp.br === EP.REHB ? 'Tüm öğretmenler (rehber)' : 'Ana branş öğretmenleri (' + esc(grp.br) + ')', grp.a)
      + og('TTKB 9 Sayılı Karar — Aylık karşılığı okutabilenler', grp.ttkbList, grp.ttkbTags)
      + og('Elle tanımlı branş dışı okutabilenler', grp.b)
      + og('Diğer öğretmenler (TTKB dışı — yine de atanabilir)', grp.c);
  }

  function tOptions(card, forceFull) {
    if (forceFull || !isLazyTeacherSelects()) return tOptionsFull(card);
    const t = card.teacherId ? getTeacher(card.teacherId) : null;
    if (!t) return '<option value="" selected>— Öğretmen seç —</option>';
    const L = getLoads();
    return `<option value="">— Öğretmen seç —</option><option value="${t.id}" selected>${esc(t.name)} (${L[t.id] || 0}/${getOpenTot(t)})</option>`;
  }

  function coOptionsFull(card) {
    return `<option value="">— Yok (Tek öğretmen) —</option>` + (S.teachers || []).filter(t => t.id !== card.teacherId).map(t => `<option value="${t.id}" ${card.coTeacherId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
  }

  function coOptions(card) {
    if (!isLazyTeacherSelects()) return coOptionsFull(card);
    const t = card.coTeacherId ? getTeacher(card.coTeacherId) : null;
    if (!t) return '<option value="" selected>— Yok (Tek öğretmen) —</option>';
    return `<option value="">— Yok (Tek öğretmen) —</option><option value="${t.id}" selected>${esc(t.name)}</option>`;
  }

  function rehberOptionsFull(cls) {
    const rh = EP.rehberOf(S, cls);
    return `<option value="">${rh && !cls.rehber ? 'Oto: ' + esc(tName(getTeacher(rh))) : '— Seçilmedi —'}</option>` + (S.teachers || []).map(t => `<option value="${t.id}" ${cls.rehber === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
  }

  function rehberOptions(cls) {
    if (!isLazyTeacherSelects()) return rehberOptionsFull(cls);
    const rh = EP.rehberOf(S, cls);
    const firstOpt = `<option value="">${rh && !cls.rehber ? 'Oto: ' + esc(tName(getTeacher(rh))) : '— Seçilmedi —'}</option>`;
    const t = cls.rehber ? getTeacher(cls.rehber) : null;
    return firstOpt + (t ? `<option value="${t.id}" selected>${esc(t.name)}</option>` : '');
  }

  function hydrateLazySelect(el) {
    if (!el || el.tagName !== 'SELECT' || !el.dataset) return;
    if (el.dataset.lazyTopt) {
      const cid = el.dataset.lazyTopt;
      delete el.dataset.lazyTopt;
      const card = (S.cards || []).find(x => x.id === cid);
      if (card) { el.innerHTML = tOptionsFull(card); el.value = card.teacherId || ''; }
      return;
    }
    if (el.dataset.lazyCoopt) {
      const cid = el.dataset.lazyCoopt;
      delete el.dataset.lazyCoopt;
      const card = (S.cards || []).find(x => x.id === cid);
      if (card) { el.innerHTML = coOptionsFull(card); el.value = card.coTeacherId || ''; }
      return;
    }
    if (el.dataset.lazyRehopt) {
      const clId = el.dataset.lazyRehopt;
      delete el.dataset.lazyRehopt;
      const cls = (S.classes || []).find(x => x.id === clId);
      if (cls) { el.innerHTML = rehberOptionsFull(cls); el.value = cls.rehber || ''; }
    }
  }

  function openCourseEligibleModal(cardId) {
    const c = S.cards.find(x => x.id === cardId);
    if (!c) return;
    const nm = SN(c.subj), br = SB(c.subj);
    const detail = getTtkbCourseCached(nm, c.subj, br);
    if (!detail) return;
    const L = getLoads();
    const rowHtml = (it, badge, sub) => {
      const t = it.teacher, ld = L[t.id] || 0, op = getOpenTot(t);
      const cls = ld > op ? 'err' : ld === op && ld ? 'warn' : 'ok';
      const isCur = c.teacherId === t.id;
      return `<div class="row" style="justify-content:space-between;background:var(--paper);border:1px solid ${isCur ? 'var(--ok)' : 'var(--line)'};border-radius:10px;padding:8px 11px;gap:8px">
        <div style="min-width:0">
          <div class="row" style="gap:6px"><b>${esc(t.name)}</b> <span class="small muted">· ${esc(t.branch || 'Branş yok')}</span> ${badge}</div>
          ${sub ? `<div class="small muted" style="margin-top:2px">${esc(sub)}</div>` : ''}
        </div>
        <div class="row" style="gap:6px;flex-wrap:nowrap">
          <span class="pill ${cls}">${ld}/${op} sa</span>
          ${isCur ? '<span class="pill ok">Atalı</span>' : `<button class="btn sm pri" data-m-assign="${t.id}">Bu derse ata</button>`}
        </div>
      </div>`;
    };
    const M = $('#modalRoot');
    M.innerHTML = `<div class="modal"><div class="box" style="width:min(680px,100%)">
      <h2>Bu Dersi Kimler Okutabilir? — ${esc(cName(c.classId))} ${esc(nm)}</h2>
      <div class="ttkb-box" style="margin:6px 0">
        <div class="row" style="justify-content:space-between;gap:8px">
          <b class="small" style="color:var(--info)">Resmî TTKB 9 Sayılı Karar Alanları</b>
          <span class="tag" style="background:var(--paper);color:var(--info)">${detail.areas.length} alan</span>
        </div>
        ${detail.areas.length
          ? `<div class="ttkb-chips">${detail.areas.map(a => `<span class="ttkb-chip">Sıra ${a.no} · ${esc(a.area)}</span>`).join('')}</div>`
          : '<p class="small muted" style="margin-top:4px">Çizelgede doğrudan alan eşleşmesi bulunmadı.</p>'}
        ${detail.special ? `<p class="small" style="margin-top:6px;color:var(--info)"><b>Özel Kural:</b> ${esc(detail.special.note)}</p>` : ''}
      </div>
      <div style="max-height:320px;overflow:auto;display:flex;flex-direction:column;gap:7px">
        ${(detail.primary.length || detail.ttkb.length || detail.extra.length || detail.cert.length) ? [
          ...detail.primary.map(it => rowHtml(it, '<span class="tag" style="background:var(--okBg);color:var(--ok)">Ana Branş</span>', it.reason)),
          ...detail.ttkb.map(it => rowHtml(it, '<span class="tag" style="background:var(--infoBg);color:var(--info)">TTKB Aylık Karşılığı ✓</span>', `TTKB Sıra ${it.areaNo} (${it.areaName}) — "${it.matchedCourse}"`)),
          ...detail.extra.map(it => rowHtml(it, '<span class="tag" style="background:var(--warnBg);color:var(--warn)">Branş Dışı (Tanımlı)</span>', it.reason)),
          ...detail.cert.map(it => rowHtml(it, '<span class="tag" style="background:var(--infoBg);color:var(--info)">TTKB Sertifikalı / Tüm Alan</span>', it.reason))
        ].join('') : '<p class="small muted">Okulunuzda bu dersin ana branşına veya TTKB alanlarına uyan öğretmen bulunamadı. Yine de tablodaki listeden dilediğiniz öğretmeni seçerek atayabilirsiniz.</p>'}
      </div>
      <p class="small muted">Son karar sizdedir: listede olmayan bir öğretmeni de tablodaki açılır listeden serbestçe atayabilirsiniz.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn" id="mEligClose">Kapat</button></div>
    </div></div>`;
    $('#mEligClose').addEventListener('click', () => { M.innerHTML = ''; });
    M.querySelectorAll('[data-m-assign]').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = getTeacher(btn.dataset.mAssign);
        if (!t) return;
        snap();
        c.teacherId = t.id;
        if (SB(c.subj) === EP.REHB) { const cl = S.classes.find(x => x.id === c.classId); if (cl) cl.rehber = t.id; }
        const { bad } = EP.placedCore(S);
        bad.filter(b => b.split(':')[0] === c.id).forEach(b => delete S.place[b]);
        const fb = ttkbFeedback(t, c);
        M.innerHTML = '';
        commit();
        toast(`${cName(c.classId)} ${SN(c.subj)} → ${t.name} üzerine atandı.` + fb);
      });
    });
  }

  function cardRow(c, showClass, showAdv) {
    const coLazy = isLazyTeacherSelects() ? ` data-lazy-coopt="${c.id}"` : '';
    const advCell = showAdv ? `<td>
        <select data-card="${c.id}" data-f="coTeacherId"${coLazy} style="width:100%;max-width:155px;margin-bottom:4px" title="Bölünmüş / Atölye dersi için 2. eş öğretmen" aria-label="2. Eş öğretmen">${coOptions(c)}</select>
        <input data-card="${c.id}" data-f="syncGroup" value="${esc(c.syncGroup || '')}" placeholder="Ortak grup (ör. 11-Sec-A)" title="Aynı grup adını taşıyan farklı şubelerin seçmeli dersleri aynı saatte eş zamanlı yerleşir" style="width:100%;max-width:155px;min-height:30px;padding:3px 7px;font-size:12px">
      </td>` : '';
    let eligLink = '';
    const res = getTtkbCourseCached(SN(c.subj), c.subj, SB(c.subj));
    if (res) {
      const okTs = [...res.primary, ...res.ttkb, ...res.extra];
      const namesTip = okTs.length
        ? 'Okulunuzda okutabilecekler: ' + okTs.slice(0, 6).map(x => x.teacher.name).join(', ') + (okTs.length > 6 ? '…' : '')
        : 'Okulunuzda TTKB/branş eşleşen öğretmen yok';
      const areasTip = res.areas.length ? ' · Resmî alanlar: ' + res.areas.slice(0, 4).map(a => a.area).join(', ') : '';
      eligLink = ` <button class="tlink small" style="font-weight:500;color:var(--info);margin-left:4px" data-act="ttkbCardModal" data-id="${c.id}" title="${esc(namesTip + areasTip)}">Kimler okutabilir? (${okTs.length})</button>`;
    }
    return `<tr>${showClass ? `<td style="white-space:nowrap"><b>${esc(cName(c.classId))}</b></td>` : ''}
      <td style="min-width:130px"><span class="tag ${colorOf(c.subj)}">${esc(SS(c.subj))}</span> ${esc(SN(c.subj))}${showClass ? `<br><small class="muted">${c.kind === 'secmeli' ? 'Seçmeli' : c.kind === 'ek' ? 'Ek / branş dışı' : 'Zorunlu'}</small>` : ''}${c.syncGroup ? `<br><span class="tag" style="background:var(--okBg);color:var(--ok)">Ortak: ${esc(c.syncGroup)}</span>` : ''}</td>
      <td class="n" style="width:58px"><input type="number" min="1" max="12" data-card="${c.id}" data-f="hours" value="${c.hours}" style="width:52px;padding:0 6px" aria-label="Haftalık saat"></td>
      <td style="width:148px">${blkSelect(c)}</td>
      <td style="min-width:180px"><select data-card="${c.id}" data-f="teacherId"${tLazyAttr(c)} style="width:100%;max-width:230px" aria-label="Öğretmen">${tOptions(c)}</select><div style="margin-top:3px">${modeTag(c)}${eligLink}</div></td>
      ${advCell}
      <td style="width:108px"><select data-card="${c.id}" data-f="roomId" style="width:100%;max-width:104px" aria-label="Derslik"><option value="">Varsayılan</option>${(S.rooms || []).map(r => `<option value="${r.id}" ${c.roomId === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></td>
      <td style="text-align:right;width:48px"><button class="btn sm danger-ghost" data-act="delCard" data-id="${c.id}">Sil</button></td></tr>`;
  }
  const TH_CARD = (cls, adv) => `<thead><tr>${cls ? '<th>Sınıf</th>' : ''}<th>Ders</th><th class="n">Saat</th><th>Blok</th><th>Öğretmen</th>${adv ? '<th>2. Eş Öğretmen / Ortak Blok</th>' : ''}<th>Derslik</th><th></th></tr></thead>`;

  /* =========================================================================
   * 16 MENÜ GÖRÜNÜMLERİ (Operasyonel Modül: ui-ops.js)
   * ========================================================================= */
  const OPS = EP.createUiOps({
    $, esc, uid, GUN, GK,
    get S() { return S; },
    get bridge() { return bridge; },
    get webApi() { return webApi; },
    get APP_VER() { return APP_VER; },
    get authUser() { return authUser; },
    get sysInfo() { return sysInfo; },
    get updateInfo() { return updateInfo; },
    get updateProgress() { return updateProgress; },
    isMember: () => isMember(),
    H, colorOf, SN, SS, SB,
    fmtUpdateSize: u => fmtUpdateSize(u),
    getHist, snap, commit, save, saveUi, bumpDataRev, getOcc, getLoads, toast, ask, go, render,
    downloadBlob, fileName, projJson, showText, requireCloudMembership,
    syncAltTabsAfterLoad: () => {
      ensureAltTabsInitialized();
      syncActiveAltTabFromState();
    },
    setAltAsMain: pid => {
      ensureAltTabsInitialized();
      syncActiveAltTabFromState();
      const p = S.altPlans.find(x => x.id === pid);
      if (!p) return;
      snap();
      S.activeAltId = p.id;
      loadAltTabIntoState(p.id);
      S.lastSolvedHash = typeof EP.scheduleInputHash === 'function' ? EP.scheduleInputHash(S) : '';
      S.pendingChangeMenus = [];
      bumpDataRev();
      save(); render();
      toast(`★ "${p.name}" artık okulun Ana Programı olarak belirlendi! Tüm tablolar, PDF ve çıktılar bu programı kullanacak.`);
    }
  });
  const {
    loadBalanceCardHtml, savedPlansCard, ruleComplianceCardHtml,
    vAnalytics, vDuty, vProje, vAccount, vSystem, vHelp,
    openComparePlansModal, openBulkImportModal, openQuickJump
  } = OPS;

  /* 1. Ana Panel */
  function vDashboard() {
    const o = getOcc(), tot = o.m.blocks.length, pl = tot - o.un.length, errs = pc.filter(x => x.lvl === 'err').length;
    const totHrs = S.cards.reduce((a, c) => a + (+c.hours || 0), 0);
    const rt = bridge ? 'Windows Masaüstü Uygulaması' : webApi ? 'Web Uygulaması' : 'Çevrimdışı Önizleme';
    const dutyAssigned = S.teachers.filter(t => !EP.isDutyExempt(S, t) && EP.dutyOf(t).d >= 0).length;
    const dutyExemptCount = S.teachers.filter(t => EP.isDutyExempt(S, t)).length;
    const clubAssigned = S.teachers.filter(t => Boolean(t.kulup)).length;
    const steps = [
      ['school', 'Okul & Zil Ayarları', Boolean(S.school && S.school.name)],
      ['teachers', 'Öğretmenler', S.teachers.length > 0],
      ['classes', 'Sınıflar ve Şubeler', S.classes.length > 0],
      ['assignments', 'Ders Görevlendirmeleri', S.cards.length > 0 && !S.cards.some(c => !c.teacherId)],
      ['auto_schedule', 'Dağıtım ve Program', tot > 0 && o.un.length === 0],
      ['reports', 'Resmi Çıktılar', pl > 0]
    ];
    return H('Ana Panel', 'DersMatrix Ultimate — Okulunuzun haftalık ders dağıtım özeti, program ön kontrol durumu ve kurulum adımları.',
      `<button class="btn pri" data-step="auto_schedule">Dağıtıma Git</button><button class="btn" data-step="reports">Resmi Çıktılar</button>`) +
      `<div class="hero-banner"><img src="./assets/dersmatrix-banner.jpg" alt="DersMatrix Ultimate · Profesyonel Haftalık Ders Dağıtım Sistemi by EvrakPlus"></div>
      <div class="kpis">
        <div class="kpi"><small>Şube / Sınıf</small><b>${S.classes.length}</b><span>${(S.rooms || []).length} derslik · ${(S.buildings || []).length} bina</span></div>
        <div class="kpi"><small>Öğretmen</small><b>${S.teachers.length}</b><span>${totHrs} haftalık ders saati</span></div>
        <div class="kpi"><small>Yerleşen Blok</small><b>${pl} / ${tot}</b><span>${o.un.length ? o.un.length + ' yerleşmeyen' : 'Program tam'}</span></div>
        <div class="kpi"><small>Program Ön Kontrolü</small><b style="color:${errs ? 'var(--err)' : 'var(--ok)'}">${errs ? errs + ' Çakışma' : 'Temiz'}</b><span>${pc.filter(x => x.lvl === 'warn').length} uyarı</span></div>
      </div>
      <div class="grid2">
        <div class="card">
          <h2>Kurulum Adımları &amp; Hızlı Erişim</h2>
          <p class="small muted" style="margin:6px 0 12px">Çalışma ortamı: <b>${esc(rt)}</b> · Eksik adımları tamamlayıp dağıtıma geçin.</p>
          <div class="step-pills">
            ${steps.map(([st, lb, done]) => `<button class="step-pill ${done ? 'done' : ''}" data-step="${st}"><span class="chk">${done ? '✓' : '·'}</span>${lb}</button>`).join('')}
          </div>
        </div>
        <div class="card">
          <h2>Okul Nöbeti ve Sosyal Kulüpler</h2>
          <p class="small muted" style="margin:6px 0 10px">MEB zorunlu 8 kulüp ve tematik sosyal kulüpler ile idareci muafiyetli nöbet çizelgesi.</p>
          <div class="tray">
            <span class="pill ok">Nöbet atanmış: ${dutyAssigned}</span>
            <span class="pill">İdareci / Muaf: ${dutyExemptCount}</span>
            <span class="pill">Kulüp atanmış: ${clubAssigned}</span>
          </div>
          <div class="row" style="margin-top:12px"><button class="btn sm" data-act="goDutyTab">Nöbet ve Kulüp Düzenle</button></div>
        </div>
      </div>
      <div class="card" style="margin-top:14px"><h2>Program Ön Kontrol Özeti</h2><div class="diag" style="margin-top:10px">${diagHtml()}</div></div>`;
  }

  /* 2. Okul Ayarları */
  function adminCard() {
    const s = S.school, my = EP.myList(S);
    return `<div class="card" style="margin-top:14px"><h2>Dönem Tarihleri ve Ek Nöbetçi İdareciler</h2>
      <p class="small muted" style="margin-top:4px">Okul Müdürü ve Müdür Yardımcısı bilgilerini yukarıdaki karttan girebilirsiniz; burada dönem tarihlerini ve nöbet çizelgesinde görev alacak diğer müdür yardımcılarını tanımlayın.</p>
      <div class="fields" style="margin-top:12px">
        <label class="f">Dönem<select data-k="school.donem">${EP.DONEM.map(v => `<option value="${v}" ${(s.donem || '') === v ? 'selected' : ''}>${v || '— seçilmedi —'}</option>`).join('')}</select></label>
        <label class="f">Dönem başlangıcı<input type="date" min="2000-01-01" max="2099-12-31" data-k="school.donemBas" value="${esc(s.donemBas || '')}"></label>
        <label class="f">Dönem bitişi<input type="date" min="2000-01-01" max="2099-12-31" data-k="school.donemBit" value="${esc(s.donemBit || '')}"></label>
      </div>
      <h3 style="margin:14px 0 6px">Diğer müdür yardımcıları (Nöbetçi İdareci listesi)</h3>
      ${my.length ? `<div class="diag" style="gap:6px">${my.map(m => `<div class="row" style="gap:8px">
        <input data-my="${m.id}" data-f="name" value="${esc(m.name)}" placeholder="Ad Soyad" style="max-width:240px">
        <input data-my="${m.id}" data-f="gorev" value="${esc(m.gorev || '')}" placeholder="Görev alanı (ör. ders programı, nöbet)" style="max-width:300px">
        <button class="btn sm ghost" data-act="myDel" data-id="${m.id}">Sil</button></div>`).join('')}</div>` : '<p class="small muted">İsteğe bağlı olarak ek müdür yardımcıları ekleyebilirsiniz.</p>'}
      <button class="btn sm" data-act="myAdd" style="margin-top:8px">Müdür yardımcısı ekle</button></div>`;
  }

  function roomsContent() {
    const blds = S.buildings || [], rms = S.rooms || [], opR = S.ui.openRoom || '';
    return `<div class="row" style="justify-content:flex-end;margin-bottom:12px">
        <button class="btn pri" data-act="addRoom">Derslik / Lab ekle</button>
        <button class="btn" data-act="addBld">Bina ekle</button>
      </div>
      <div class="card scroll" style="margin-bottom:14px"><h2>Binalar ve Bina Geçiş Süreleri</h2>
        <p class="small muted" style="margin-top:4px">Çoklu bina geçiş sürelerini (ders boşluğu) buradan belirleyebilirsiniz.</p>
        <table class="tbl" style="margin-top:8px"><thead><tr><th>Bina Adı</th><th>Kod</th>${blds.map(b => `<th class="n">→ ${esc(b.code || b.name)} (ders boşluğu)</th>`).join('')}<th></th></tr></thead><tbody>
        ${blds.map(b => `<tr>
          <td><input data-bld="${b.id}" data-f="name" value="${esc(b.name)}" style="max-width:200px"></td>
          <td><input data-bld="${b.id}" data-f="code" value="${esc(b.code || '')}" style="width:70px"></td>
          ${blds.map(b2 => b2.id === b.id ? '<td class="n muted">0</td>' : `<td class="n"><input type="number" min="0" max="4" data-btr="${b.id}|${b2.id}" value="${(b.transitionPeriods || {})[b2.id] || 0}" style="width:62px"></td>`).join('')}
          <td style="text-align:right"><button class="btn sm ghost" data-act="delBld" data-id="${b.id}" ${blds.length <= 1 ? 'disabled' : ''}>Sil</button></td>
        </tr>`).join('')}</tbody></table></div>
      <div class="card scroll"><h2>Derslikler, Laboratuvarlar ve Atölyeler (${rms.length})</h2>
        <p class="small muted" style="margin-top:4px">Özel laboratuvar, spor salonu, atölye kapasiteleri ve kapalı saatlerini yönetin.</p>
        <table class="tbl" style="margin-top:8px"><thead><tr><th>Derslik Adı</th><th>Tür</th><th>Bina</th><th class="n">Kapasite</th><th></th></tr></thead><tbody>
        ${rms.map(r => `<tr>
          <td><input data-room="${r.id}" data-f="name" value="${esc(r.name)}"></td>
          <td><select data-room="${r.id}" data-f="type">${EP.ROOM_TYPES.map(([k, l]) => `<option value="${k}" ${r.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
          <td><select data-room="${r.id}" data-f="buildingId">${blds.map(b => `<option value="${b.id}" ${r.buildingId === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></td>
          <td class="n"><input type="number" min="1" max="300" data-room="${r.id}" data-f="capacity" value="${r.capacity || 30}" style="width:74px"></td>
          <td style="text-align:right;white-space:nowrap"><button class="btn sm ghost" data-act="roomSlots" data-id="${r.id}">${opR === r.id ? 'Kapat' : 'Saatler'}</button> <button class="btn sm ghost" data-act="delRoom" data-id="${r.id}">Sil</button></td>
        </tr>${opR === r.id ? `<tr><td colspan="5">${matrix('room', r)}</td></tr>` : ''}`).join('')}</tbody></table></div>`;
  }

  function schoolProfilesBoxHtml() {
    const curKey = EP.schoolTypeKey(S.school && S.school.type);
    const profiles = loadSchoolProfiles();
    const otherProfiles = Object.entries(profiles)
      .filter(([k, p]) => k !== curKey && hasSavedProfileData(p))
      .map(([k, p]) => Object.assign({ key: k }, p))
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    const canCleanCur = EP.hasWorkspaceData(S);
    return `
      <div class="row" style="justify-content:space-between;align-items:center;margin-top:10px;gap:8px">
        <span class="small muted">Farklı bir okul türü seçtiğinizde mevcut çalışmanız saklanır ve yeni okul türü için temiz program açılır.</span>
        ${canCleanCur ? '<button class="btn sm ghost" data-act="cleanCurrentSchoolType" title="Seçili okul türündeki tüm sınıf, öğretmen ve ders verilerini sıfırlar">Bu okul türünü temizle</button>' : ''}
      </div>
      ${otherProfiles.length ? `<div style="margin-top:12px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--soft)">
        <div class="row" style="justify-content:space-between;margin-bottom:6px">
          <b style="font-size:13px">Daha Önce Çalışılan Okul Türleri (${otherProfiles.length})</b>
          <span class="small muted">Kaldığınız yerden devam edebilirsiniz</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${otherProfiles.map(p => `<div class="row" style="justify-content:space-between;align-items:center;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--paper);gap:8px">
            <div style="min-width:0;flex:1">
              <div style="font-weight:600;font-size:13px">${esc(p.typeLabel || EP.schoolTypeLabel(p.type))}</div>
              <div class="small muted">${esc(p.schoolName || 'Yeni Okul')} · ${p.classCount || 0} şube · ${p.teacherCount || 0} öğretmen${p.cardCount ? ` · ${p.cardCount} ders` : ''}</div>
            </div>
            <div class="row" style="gap:6px;flex:none">
              <button class="btn sm pri" data-act="resumeSchoolProfile" data-type="${esc(p.type || '')}">Devam Et</button>
              <button class="btn sm ghost" data-act="deleteSchoolProfile" data-type="${esc(p.type || '')}" title="Bu okul türüne ait kayıtlı çalışmayı sil">Sil</button>
            </div>
          </div>`).join('')}
        </div>
      </div>` : ''}`;
  }

  function vOkul() {
    const s = S.school, tm = EP.times(S), T = EP.typeOf(S), stab = S.ui.stab === 'rooms' ? 'rooms' : S.ui.stab === 'classes' ? 'classes' : 'genel';
    const hasCustomTimes = Array.isArray(s.customTimes) && s.customTimes.some(x => x && (x.start || x.end));
    const head = H('Okul Ayarları', 'Okul adı, okul müdürü, müdür yardımcısı, ders/zil saatleri, sınıflar/şubeler ve derslik ayarlarını tek merkezden belirleyin; tüm raporlarda ve çıktılarda otomatik kullanılır.');
    const tabs = `<div class="tabs" style="margin-bottom:14px;display:inline-flex">
      <button data-act="stab" data-v="genel" class="${stab === 'genel' ? 'on' : ''}">Genel Bilgiler, Zil ve Yönetim</button>
      <button data-act="stab" data-v="classes" class="${stab === 'classes' ? 'on' : ''}">Sınıflar ve Şubeler (${S.classes.length} şube)</button>
      <button data-act="stab" data-v="rooms" class="${stab === 'rooms' ? 'on' : ''}">Derslikler ve Binalar (${(S.rooms || []).length} derslik · ${(S.buildings || []).length} bina)</button>
    </div>`;
    if (stab === 'classes') return head + tabs + classesContent();
    if (stab === 'rooms') return head + tabs + roomsContent();
    return head + tabs +
      `<div class="grid2"><div class="card"><h2>Kurum, Yönetim ve Okul Türü</h2><div class="fields" style="margin-top:12px">
        <label class="f">Okul adı<input data-k="school.name" value="${esc(s.name)}" placeholder="ör. Atatürk Anadolu Lisesi"></label>
        <label class="f">Eğitim yılı<input data-k="school.year" value="${esc(s.year)}"></label>
        <label class="f">Okul müdürü adı<input data-k="school.mudur" value="${esc(s.mudur || '')}" placeholder="Ad Soyad"></label>
        <label class="f">Müdür yardımcısı adı<input data-k="school.mudurYardimcisi" value="${esc(s.mudurYardimcisi || '')}" placeholder="Ad Soyad"></label>
        <label class="f" style="grid-column:1/-1">Okul türü<select data-k="school.type">${(EP.TYPE_GROUPS || []).map(grp => `<optgroup label="${esc(grp.label)}">${grp.types.filter(k => EP.TYPES[k]).map(k => { const t = EP.TYPES[k]; return `<option value="${k}" ${s.type === k ? 'selected' : ''}>${esc(t.ad)} (${EP.gradeRange(t.grades)} · ${[...new Set(t.total)].join('/')} sa)</option>`; }).join('')}</optgroup>`).join('')}<optgroup label="Özel / Şablonsuz"><option value="" ${!T ? 'selected' : ''}>Diğer / şablonsuz</option></optgroup></select></label>
      </div>
      <div class="fields3" style="margin-top:10px">
        <label class="f">Eğitim düzeni<select data-k="school.educationMode"><option value="full_day" ${s.educationMode !== 'dual_shift' ? 'selected' : ''}>Tam gün</option><option value="dual_shift" ${s.educationMode === 'dual_shift' ? 'selected' : ''}>İkili öğretim (Sabahçı / Öğlenci)</option></select></label>
        <label class="f">Gün sayısı<select data-k="school.D">${[5, 6].map(v => `<option ${+s.D === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="f">Günlük ders sayısı<input type="number" min="1" max="12" data-k="school.P" value="${s.P}"></label>
      </div>
      ${T ? `<div class="msg ${T.isDraft ? 'warn' : 'info'}" style="margin-top:12px"><span class="ic">${T.isDraft ? '!' : 'i'}</span><div><b>${esc(T.ad)}</b>: haftalık ${[...new Set(T.total)].join('/')} saat. ${T.P !== +s.P ? `Önerilen günlük ders sayısı ${T.P}.` : 'Günlük ders sayısı uygun.'}<div class="sug">${esc(T.kaynak)} · <a href="${T.src}" target="_blank" rel="noopener">TTKB Kaynağı</a></div></div>${T.P !== +s.P ? `<button class="btn sm" data-act="applyP">${T.P} yap</button>` : '<span></span>'}</div>` : ''}
      ${schoolProfilesBoxHtml()}</div>
      <div class="card">
        <div class="row" style="justify-content:space-between">
          <h2>Okul Zil ve Ders Saatleri</h2>
          ${hasCustomTimes ? '<button class="btn sm ghost" data-act="resetCustomTimes">Otomatik saatlere sıfırla</button>' : ''}
        </div>
        <div class="fields" style="margin-top:10px">
          <label class="f">İlk ders<input type="time" data-k="school.start" value="${esc(s.start)}"></label>
          <label class="f">Ders süresi (dk)<input type="number" data-k="school.len" value="${s.len}"></label>
        </div>
        <div class="fields3" style="margin-top:10px">
          <label class="f">Teneffüs (dk)<input type="number" data-k="school.brk" value="${s.brk}"></label>
          <label class="f">Öğle arası (ders sonrası)<input type="number" data-k="school.lunchAfter" value="${s.lunchAfter}"></label>
          <label class="f">Öğle arası (dk)<input type="number" data-k="school.lunchLen" value="${s.lunchLen}"></label>
        </div>
        ${s.educationMode === 'dual_shift' ? `<div class="fields" style="margin-top:10px">
          <label class="f">Sabahçı ilk ders<input type="time" data-k="school.morningStart" value="${esc(s.morningStart || '07:30')}"></label>
          <label class="f">Öğlenci ilk ders<input type="time" data-k="school.afternoonStart" value="${esc(s.afternoonStart || '13:00')}"></label>
        </div>` : ''}
        ${s.educationMode === 'dual_shift' ? `<div class="msg info" style="margin:10px 0 6px"><span class="ic">i</span><div><b>İkili Öğretim Aktif:</b> Sabahçı sınıflar <b>${esc(EP.times(S, 'morning')[0] || '')}</b>, Öğlenci sınıflar <b>${esc(EP.times(S, 'afternoon')[0] || '')}</b> saatinde başlar; sınıf çıktılarında her devrenin kendi zil saati görünür.</div><span></span></div>` : ''}
        <p class="small muted" style="margin:10px 0 6px">Her dersin başlangıç ve bitiş saatini aşağıdan tek tek özelleştirebilirsiniz (program şablonlarında, PDF/Yazdır belgelerinde ve WhatsApp görsellerinde birebir görünür):</p>
        <div style="border:1px solid var(--line);border-radius:10px;padding:6px 8px">
          <table class="tbl"><thead><tr><th style="width:74px">Ders</th><th>Başlangıç</th><th>Bitiş</th></tr></thead><tbody>
          ${tm.map((rng, p) => {
            const parts = rng.split('–');
            return `<tr><td><b>${p + 1}. ders</b></td>
              <td><input type="time" data-ctime="${p}|start" value="${esc(parts[0] || '')}" style="min-height:32px;padding:4px 8px"></td>
              <td><input type="time" data-ctime="${p}|end" value="${esc(parts[1] || '')}" style="min-height:32px;padding:4px 8px"></td></tr>`;
          }).join('')}
          </tbody></table>
        </div>
      </div></div>` + adminCard();
  }

  /* 3. Öğretmenler */
  function catalogEntries() {
    ensureRenderCache();
    if (_rc.catalog) return _rc.catalog;
    const T = EP.typeOf(S), out = [], seen = new Set();
    const rng = a => a.length ? EP.gradeRange(a) : '';
    const push = (grp, name, grades) => {
      if (!grades.length) return;
      const g = grades[0], so = g >= 1 && g <= 4 && EP.SO_SET.has(name), key = EP.findSubj(S, name, so) || EP.trSlug(name) + (so ? '_SO' : '');
      if (seen.has(key)) return; seen.add(key);
      out.push({ grp, key, name, grade: g, label: name + ' (' + rng(grades) + (so ? ', sınıf öğretmeni' : '') + ')', branch: S.subjects[key] ? S.subjects[key][2] : EP.branchOf(name, g, S.school.type) });
    };
    if (T) {
      for (const r of T.z) {
        const gs = T.grades.filter((g, i) => r[1][i] > 0);
        if (EP.SO_SET.has(r[0]) && gs.some(g => g >= 1 && g <= 4) && gs.some(g => g > 4)) { push('Zorunlu dersler', r[0], gs.filter(g => g >= 1 && g <= 4)); push('Zorunlu dersler', r[0], gs.filter(g => g > 4)); }
        else push('Zorunlu dersler', r[0], gs);
      }
      for (const r of T.pool) {
        const gs = T.poolGrades.filter((g, i) => (r[3].split('|')[i] || '') !== '');
        push('Seçmeli · ' + EP.GRP[r[1]], r[0], gs);
      }
    }
    for (const k of SK) if (!seen.has(k)) { seen.add(k); out.push({ grp: 'Okulun diğer dersleri', key: k, name: SN(k), grade: 9, label: SN(k), branch: SB(k) }); }
    _rc.catalog = out;
    return out;
  }

  function ruleDesc(r) {
    const who = r.who === 'all' ? 'Tüm öğretmenler' : (r.ids || []).map(id => { const t = S.teachers.find(x => x.id === id); return t ? t.name : '?'; }).join(', ') || 'öğretmen seçilmedi';
    return { who, txt: `bir sınıfta en fazla ${r.max} saat ${EP.SCOPE[r.scope]} ders` };
  }

  function ttkbProfileBox(t) {
    if (!t || typeof EP.ttkbCoursesForBranch !== 'function') return '';
    const info = EP.ttkbCoursesForBranch(t.branch);
    if (!info || !info.areas || !info.areas.length) {
      return `<div class="ttkb-box">
        <div class="row" style="justify-content:space-between;gap:8px">
          <b class="small" style="color:var(--info)">TTKB 9 Sayılı Karar — Ders Okutma Esasları</b>
          <span class="tag" style="background:var(--paper);color:var(--mute)">Eşleşen resmî alan yok</span>
        </div>
        <p class="small muted" style="margin-top:4px">“${esc(t.branch || 'Branş yok')}” adı TTKB 9 Sayılı Karar tablosundaki resmî alan adlarıyla eşleşmedi. Aşağıdaki branş dışı listeden ders tanımlayabilir veya görevlendirmede dilediğiniz dersi serbestçe atayabilirsiniz.</p>
      </div>`;
    }
    const metaVer = (EP.TTKB_META && (EP.TTKB_META.lastUpdate || EP.TTKB_META.updated)) ? (EP.TTKB_META.lastUpdate || EP.TTKB_META.updated) : '19/12/2025';
    const areaTitles = info.areas.map(a => `Sıra ${a.no}: ${a.area}`).join(' · ');
    const courses = info.courses || [];
    const notes = info.notes || [];
    return `<div class="ttkb-box">
      <div class="row" style="justify-content:space-between;gap:8px">
        <div>
          <b style="font-size:13.5px;color:var(--info)">TTKB 9 Sayılı Karar — Aylık Karşılığı Okutabileceği Dersler</b>
          <div class="small muted" style="margin-top:2px">${esc(areaTitles)} · <span title="MEB TTKB 9 Sayılı Karar (${esc(metaVer)} güncel)">${courses.length} resmî ders</span></div>
        </div>
        <span class="tag" style="background:var(--paper);color:var(--info)">Otomatik tanınır ✓</span>
      </div>
      <div class="ttkb-chips">${courses.map(c => `<span class="ttkb-chip">${esc(c)}</span>`).join('')}</div>
      ${notes.length ? `<p class="small muted" style="margin-top:6px">Not: ${esc(notes.join(' '))}</p>` : ''}
      <p class="small muted" style="margin-top:6px">Hızlı atamalarda bu dersler otomatik olarak <b>TTKB Aylık Karşılığı</b> önerilir. Dilerseniz bu liste dışındaki dersleri de serbestçe atayabilirsiniz (son karar her zaman sizdedir).</p>
    </div>`;
  }

  function extraBlock(t) {
    const ents = catalogEntries(), groups = [...new Set(ents.map(e => e.grp))], have = new Set(t.extra || []);
    const stateOf = e => {
      if (e.branch === t.branch) return 'kendi branşı';
      if (have.has(e.key)) return 'eklendi';
      if (typeof EP.ttkbCheckCourse === 'function') {
        const chk = EP.ttkbCheckCourse(t.branch, e.name, e.branch);
        if (chk && chk.eligible && chk.kind === 'ttkb') return 'TTKB aylık karşılığı ✓';
      }
      return '';
    };
    const opts = groups.map(g => `<optgroup label="${esc(g)}">${ents.filter(e => e.grp === g).map(e => { const st = stateOf(e); return `<option value="${esc(e.key)}|${e.grade}|${esc(e.name)}" ${st && st !== 'TTKB aylık karşılığı ✓' ? 'disabled' : ''}>${esc(e.label)} · ${esc(e.branch)}${st ? ' · ' + st : ''}</option>`; }).join('')}</optgroup>`).join('');
    const myRules = S.rules.filter(r => r.type === 'tclass' && (r.who === 'all' || (r.ids || []).includes(t.id)));
    return ttkbProfileBox(t) + `<div class="card" style="background:var(--soft);border:0;margin-bottom:14px">
      <h3>Elle tanımlı branş dışı dersler (isteğe bağlı)</h3>
      <p class="small muted" style="margin:4px 0 10px">TTKB 9 Sayılı Karar dersleri yukarıda otomatik tanınır. Bunlar dışında özel olarak otomatik atamada kullanılmasını istediğiniz ek ders varsa buradan ekleyebilirsiniz.</p>
      <div class="tray">${(t.extra || []).map(k => `<span class="chip ${colorOf(k)}">${esc(SN(k))} <button class="btn sm ghost" style="min-height:22px;padding:0 6px" data-act="exDel" data-id="${t.id}" data-k="${k}">×</button></span>`).join('') || '<span class="small muted">Henüz yok.</span>'}
      ${(t.extra || []).length ? `<button class="btn sm ghost" data-act="exClear" data-id="${t.id}">Tümünü kaldır</button>` : ''}</div>
      <div class="row" style="margin-top:10px"><select id="exSel" style="max-width:420px">${opts}</select><button class="btn sm" data-act="exAdd" data-id="${t.id}">Tek ekle</button></div>
      <details style="margin-top:10px"><summary>Toplu seç ve ekle</summary>
        <div class="row" style="margin:8px 0"><input id="exQ" placeholder="Ders ara…" style="max-width:260px"><button class="btn sm ghost" data-act="exAll">Görünenleri işaretle</button><button class="btn sm ghost" data-act="exNone">İşaretleri kaldır</button></div>
        <div id="exBox" style="max-height:280px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:8px 12px;background:var(--paper)">${groups.map(g => `<div class="exg"><b class="small" style="display:block;margin:8px 0 4px">${esc(g)}</b>${ents.filter(e => e.grp === g).map(e => { const st = stateOf(e); const dis = st && st !== 'TTKB aylık karşılığı ✓'; return `<label class="exi row small" style="gap:8px;min-height:28px;${dis ? 'opacity:.5' : ''}" data-q="${esc(e.label.toLocaleLowerCase('tr'))}"><input type="checkbox" class="exChk" value="${esc(e.key)}|${e.grade}|${esc(e.name)}" ${dis ? 'disabled' : ''}>${esc(e.label)} <span class="muted">· ${esc(e.branch)}${st ? ' · ' + st : ''}</span></label>`; }).join('')}</div>`).join('')}</div>
        <button class="btn sm pri" data-act="exBulk" data-id="${t.id}" style="margin-top:8px">İşaretlenenleri ekle</button>
      </details>
      <h3 style="margin-top:16px">Sınıf başına ders sınırı</h3>
      ${myRules.length ? `<div class="diag" style="gap:6px;margin-top:6px">${myRules.map(r => { const d = ruleDesc(r); return `<div class="row" style="justify-content:space-between;background:var(--paper);border-radius:9px;padding:6px 10px"><span class="small">${r.who === 'all' ? '<span class="tag" style="background:var(--soft)">Toplu</span> ' : ''}${esc(d.txt)}${r.on ? '' : ' <span class="muted">(kapalı)</span>'}</span>${r.who === 'all' ? '' : `<button class="btn sm ghost" data-act="tcOne" data-id="${r.id}" data-t="${t.id}">Kaldır</button>`}</div>`; }).join('')}</div>` : '<p class="small muted" style="margin-top:4px">Bu öğretmene sınır uygulanmıyor.</p>'}
      <div class="row" style="margin-top:8px"><select id="tcScopeT">${Object.entries(EP.SCOPE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><select id="tcMaxT">${[1, 2, 3, 4, 5, 6].map(n => `<option ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="btn sm" data-act="tcAddT" data-id="${t.id}">Bu öğretmene sınır ekle</button></div>
    </div>`;
  }

  /* ---------- Modern Öğretmen Ders Görevlendirme Bileşeni (3. ve 7. Menü Ortak) ---------- */
  let dragCardId = null;

  function teacherAssignCardHtml(c, draggable) {
    const mode = EP.tMode(S, c);
    const kindLbl = c.kind === 'secmeli' ? 'Seçmeli' : c.kind === 'ek' ? 'Ek' : 'Zorunlu';
    const showModeTag = mode && mode !== 'brans' && mode !== 'rehber';
    return `<div class="acard" data-acard="${c.id}" ${draggable ? `draggable="true" data-drag-card="${c.id}"` : ''}>
      <div class="acard-top">
        <div class="acard-title">
          <span class="acard-cls">${esc(cName(c.classId))}</span>
          <span class="tag ${colorOf(c.subj)}">${esc(SS(c.subj))}</span>
          <span class="acard-name" title="${esc(SN(c.subj))}">${esc(SN(c.subj))}</span>
        </div>
        <button class="btn sm ghost" style="min-height:28px;padding:0 7px;color:var(--err)" data-act="delCardConfirm" data-id="${c.id}" title="Dersi sınıftan tamamen sil">×</button>
      </div>
      <div class="acard-meta">
        <span>${kindLbl}</span>
        <span>·</span>
        <span>${c.hours} saat (${esc(c.pattern)})</span>
        ${showModeTag ? modeTag(c) : ''}
      </div>
      <div class="acard-ctrls">
        <label class="f">Saat<input type="number" min="1" max="12" data-card="${c.id}" data-f="hours" value="${c.hours}" aria-label="Haftalık saat"></label>
        <label class="f">Blok düzeni${blkSelect(c)}</label>
      </div>
      <div class="acard-foot">
        <select data-card="${c.id}" data-f="teacherId"${tLazyAttr(c)} title="Başka öğretmene aktar" aria-label="Öğretmen aktar">${tOptions(c)}</select>
        <button class="btn sm" data-act="swapCardModal" data-id="${c.id}" title="Başka bir öğretmenin dersiyle yer değiştir">Takas ⇄</button>
        <button class="btn sm ghost" data-act="unassignCard" data-id="${c.id}" title="Öğretmen atamasını kaldır (ders sınıfta kalır)">Boşa çıkar</button>
      </div>
    </div>`;
  }

  function teacherAssignSection(t, opts) {
    const o = opts || {};
    const myCards = S.cards.filter(c => c.teacherId === t.id).sort((a, b) => cName(a.classId).localeCompare(cName(b.classId), 'tr') || SN(a.subj).localeCompare(SN(b.subj), 'tr'));
    const totH = myCards.reduce((a, c) => a + (+c.hours || 0), 0);
    const openH = getOpenTot(t);
    const capH = Math.min(+t.wmax || EP.schoolWeeklyMax(S), openH);
    const bransH = myCards.filter(c => ['brans', 'rehber'].includes(EP.tMode(S, c))).reduce((a, c) => a + (+c.hours || 0), 0);
    const ttkbH = myCards.filter(c => ['ttkb', 'ttkb_cert'].includes(EP.tMode(S, c))).reduce((a, c) => a + (+c.hours || 0), 0);
    const disH = totH - bransH - ttkbH;
    const clsCount = new Set(myCards.map(c => c.classId)).size;
    const pct = capH ? Math.min(100, Math.round(100 * totH / capH)) : 0;
    const barColor = totH > openH ? 'var(--err)' : totH >= capH && totH > 0 ? 'var(--warn)' : 'var(--ok)';

    const rankCard = u => {
      const m = EP.modeFor(S, t, u);
      return m === 'brans' || m === 'rehber' ? 0 : m === 'ttkb' ? 1 : m === 'ek' ? 2 : m === 'ttkb_cert' ? 3 : 4;
    };
    const unassigned = S.cards.filter(c => !c.teacherId).sort((a, b) => rankCard(a) - rankCard(b) || cName(a.classId).localeCompare(cName(b.classId), 'tr'));
    const firstClsId = S.classes[0] ? S.classes[0].id : '';
    const subjOpts = [...SK].sort((a, b) => SN(a).localeCompare(SN(b), 'tr')).map(k => {
      const dup = firstClsId && EP.findClassSubjCard(S, firstClsId, k);
      return `<option value="${k}" ${dup ? 'disabled' : ''}>${esc(SN(k))} · ${esc(SB(k))}${dup ? ' (Sınıfta zaten var)' : ''}</option>`;
    }).join('');

    return `<div style="margin-top:${o.standalone ? '0' : '18px'}">
      <div class="load-meter">
        <div class="row" style="justify-content:space-between">
          <div>
            <b style="font-size:15px">Atanan Dersler · ${totH} / ${openH} saat</b>
            <div class="small muted" style="margin-top:2px">${myCards.length} ders kartı · ${clsCount} farklı şube · Branş: ${bransH} sa${ttkbH ? ` · TTKB: ${ttkbH} sa` : ''}${disH ? ` · Branş dışı: ${disH} sa` : ''}${o.draggable ? ' · Kartı soldaki başka öğretmenin üzerine sürükleyerek aktarabilirsiniz.' : ''}</div>
          </div>
          <div class="row">
            ${o.standalone
              ? `<button class="btn sm" data-act="goFix" data-go="teachers" data-id="${t.id}">Müsaitlik &amp; Profili Aç →</button>`
              : `<button class="btn sm pri" data-act="goTAssign" data-id="${t.id}">7. Görevlendirmelerde Yönet →</button>`}
          </div>
        </div>
        <div class="bar"><i style="width:${pct}%;background:${barColor}"></i></div>
      </div>

      ${myCards.length
        ? `<div class="acard-grid">${myCards.map(c => teacherAssignCardHtml(c, !!o.draggable)).join('')}</div>`
        : '<div class="empty" style="margin-top:10px">Bu öğretmene henüz ders atanmadı. Aşağıdan boştaki bir dersi devralabilir veya yeni ders ekleyebilirsiniz.</div>'}

      <div class="grid2" style="margin-top:14px">
        <div class="card" style="background:var(--soft);border:0;padding:14px">
          <h3>Boştaki derslerden devral (${unassigned.length})</h3>
          <p class="small muted" style="margin:3px 0 10px">Ana branş ve TTKB 9 Sayılı Karar aylık karşılığı dersler en üstte listelenir; diğer dersler de serbestçe devralınabilir.</p>
          ${unassigned.length
            ? `<div class="diag" style="gap:6px;max-height:220px;overflow:auto">${unassigned.slice(0, 20).map(u => {
                const um = EP.modeFor(S, t, u);
                const isMain = um === 'brans' || um === 'rehber';
                const isTtkb = um === 'ttkb' || um === 'ttkb_cert';
                const bdr = isMain ? 'var(--ok)' : isTtkb ? 'var(--info)' : 'var(--line)';
                const badge = isMain ? ' <span class="tag" style="background:var(--okBg);color:var(--ok)">Branş</span>'
                  : um === 'ttkb' ? ' <span class="tag" style="background:var(--infoBg);color:var(--info)">TTKB Uygun ✓</span>'
                  : um === 'ttkb_cert' ? ' <span class="tag" style="background:var(--infoBg);color:var(--info)">TTKB Sertifikalı</span>'
                  : '';
                return `<div class="row" style="justify-content:space-between;background:var(--paper);border:1px solid ${bdr};border-radius:9px;padding:6px 10px">
                  <span class="small"><b>${esc(cName(u.classId))}</b> · <span class="tag ${colorOf(u.subj)}">${esc(SS(u.subj))}</span> ${esc(SN(u.subj))} (${u.hours} sa)${badge}</span>
                  <button class="btn sm ${isMain || isTtkb ? 'pri' : ''}" data-act="claimCard" data-id="${u.id}" data-t="${t.id}">+ Üzerine Al</button>
                </div>`;
              }).join('')}</div>`
            : '<p class="small muted">Şu an öğretmensiz boş ders kartı yok.</p>'}
        </div>

        <div class="card" style="background:var(--soft);border:0;padding:14px">
          <h3>Bu öğretmene yeni ders ekle</h3>
          <p class="small muted" style="margin:3px 0 10px">Seçtiğiniz sınıfa yeni ders kartı oluşturur ve doğrudan bu öğretmene atar.</p>
          <div class="fields">
            <label class="f">Sınıf<select id="tqaC_${t.id}" data-tqac="${t.id}">${S.classes.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
            <label class="f">Ders<select id="tqaS_${t.id}">${subjOpts}</select></label>
            <label class="f">Haftalık saat<input type="number" id="tqaH_${t.id}" min="1" max="12" value="2"></label>
            <label class="f">Tür<select id="tqaK_${t.id}"><option value="zorunlu">Zorunlu</option><option value="secmeli">Seçmeli</option><option value="ek">Ek / Branş dışı</option></select></label>
          </div>
          <button class="btn sm pri" data-act="tQuickAdd" data-id="${t.id}" style="margin-top:10px" ${S.classes.length ? '' : 'disabled'}>Oluştur ve Öğretmene Ata</button>
        </div>
      </div>
    </div>`;
  }

  function openSwapCardModal(cardId) {
    const src = S.cards.find(c => c.id === cardId);
    if (!src) return;
    const srcT = getTeacher(src.teacherId);
    const L = getLoads();
    const others = S.cards
      .filter(c => c.id !== src.id && c.teacherId && c.teacherId !== src.teacherId)
      .sort((a, b) => {
        const as = SB(a.subj) === SB(src.subj) ? 0 : 1;
        const bs = SB(b.subj) === SB(src.subj) ? 0 : 1;
        return as - bs || cName(a.classId).localeCompare(cName(b.classId), 'tr');
      });

    const M = $('#modalRoot');
    M.innerHTML = `<div class="modal"><div class="box" style="width:min(640px,100%)">
      <h2>Ders Yer Değiştirme (Takas ⇄)</h2>
      <div class="msg info"><span class="ic">⇄</span><div>
        <b>Seçilen ders:</b> ${esc(cName(src.classId))} · <span class="tag ${colorOf(src.subj)}">${esc(SS(src.subj))}</span> ${esc(SN(src.subj))} (${src.hours} sa) — <b>${esc(tName(srcT))}</b>
      </div><span></span></div>
      <input id="swapQ" placeholder="Sınıf, ders veya öğretmen ara…" style="width:100%">
      <div id="swapList" class="diag" style="max-height:360px;overflow:auto;gap:6px">
        ${others.length ? others.map(o => {
          const ot = getTeacher(o.teacherId);
          const sameBr = SB(o.subj) === SB(src.subj);
          const srcNew = (L[src.teacherId] || 0) - (+src.hours) + (+o.hours);
          const oNew = (L[o.teacherId] || 0) - (+o.hours) + (+src.hours);
          const q = [cName(o.classId), SN(o.subj), SS(o.subj), ot ? ot.name : ''].join(' ').toLocaleLowerCase('tr');
          return `<div class="swap-item swi" data-q="${esc(q)}">
            <div>
              <div><b>${esc(cName(o.classId))}</b> · <span class="tag ${colorOf(o.subj)}">${esc(SS(o.subj))}</span> ${esc(SN(o.subj))} (${o.hours} sa) ${sameBr ? '<span class="tag" style="background:var(--okBg);color:var(--ok)">Aynı branş</span>' : ''}</div>
              <div class="small muted" style="margin-top:3px">${esc(tName(ot))} · Takas sonrası yükler: ${esc(tShort(srcT))} ${L[src.teacherId] || 0}→<b>${srcNew}</b> sa · ${esc(tShort(ot))} ${L[o.teacherId] || 0}→<b>${oNew}</b> sa</div>
            </div>
            <button class="btn sm pri" data-swap-go="${o.id}">Yer Değiştir ⇄</button>
          </div>`;
        }).join('') : '<p class="small muted">Yer değiştirilebilecek başka öğretmen dersi bulunamadı.</p>'}
      </div>
      <div class="row" style="justify-content:flex-end"><button class="btn" id="mSwapClose">Kapat</button></div>
    </div></div>`;

    $('#mSwapClose').addEventListener('click', () => { M.innerHTML = ''; });
    const qInp = $('#swapQ');
    if (qInp) {
      qInp.addEventListener('input', () => {
        const q = qInp.value.toLocaleLowerCase('tr').trim();
        M.querySelectorAll('.swi').forEach(row => { row.style.display = !q || row.dataset.q.includes(q) ? '' : 'none'; });
      });
    }
    M.querySelectorAll('[data-swap-go]').forEach(btn => {
      btn.addEventListener('click', () => {
        const dst = S.cards.find(c => c.id === btn.dataset.swapGo);
        if (!dst) return;
        snap();
        const tmpT = src.teacherId;
        src.teacherId = dst.teacherId;
        dst.teacherId = tmpT;
        const { bad } = EP.placedCore(S);
        bad.filter(b => b.split(':')[0] === src.id || b.split(':')[0] === dst.id).forEach(b => delete S.place[b]);
        M.innerHTML = '';
        commit();
        toast(`${cName(src.classId)} ${SS(src.subj)} ⇄ ${cName(dst.classId)} ${SS(dst.subj)} öğretmenleri yer değiştirildi.`);
      });
    });
  }

  function availSheetHtml() {
    const D = +S.school.D || 5, P = +S.school.P || 7;
    const fCtx = getFreeDayCtx();
    const L = getLoads();
    const freeRec = getFreeDayRec();
    const autoMaxOn = Boolean(S.ui && S.ui.autoFreeDays);
    const brush = S.ui.availBrush || 'cycle';
    const filt = S.ui.availFilter || 'all';
    const tq = (S.ui.tSearchQ || '').toLocaleLowerCase('tr').trim();
    const lab = ['Müsait', 'Kapalı', 'Tercihen boş'];
    const maxFreeChoice = Math.min(4, Math.max(1, D - 1));

    let openTeachersCnt = 0;
    let solverTargetCnt = 0;
    let closedAnyCnt = 0;
    let warnCapCnt = 0;
    const openAtSlot = Array.from({ length: D }, () => new Array(P).fill(0));
    let activeTeachersWithLoad = 0;

    const tCount = (S.teachers || []).length;
    const rowsData = (S.teachers || []).map((x, tIdx) => {
      const opObj = (fCtx && fCtx.openMap && fCtx.openMap.get(x.id)) || EP.openOf(S, x);
      const opTot = opObj.tot;
      const load = L[x.id] || 0;
      if (load > 0) activeTeachersWithLoad++;
      const cDays = (fCtx && fCtx.closedDaysMap && fCtx.closedDaysMap.get(x.id)) || EP.teacherClosedDays(S, x);
      if (cDays.length === 0) openTeachersCnt++;
      const mf = EP.teacherMaxFreeDays(S, x, fCtx);
      const wantFree = Math.max(0, Math.min(maxFreeChoice, Number(x.wantFreeDays || 0)));
      if (wantFree > 0) solverTargetCnt++;
      const av = x.av || {};
      let closedSlots = 0;
      for (let d = 0; d < D; d++) {
        for (let p = 0; p < P; p++) {
          const v = av[d + '-' + p] || 0;
          if (v === 1) closedSlots++;
          else if (load > 0) openAtSlot[d][p]++;
        }
      }
      if (closedSlots > 0) closedAnyCnt++;
      const hasCapWarn = load > opTot || (wantFree > 0 && (!mf.fitsCurrent || wantFree > mf.maxTotalFree));
      if (hasCapWarn) warnCapCnt++;
      const pick = cDays.length < maxFreeChoice ? EP.pickBestFreeDayForTeacher(S, x, {}, fCtx) : { ok: false, dayName: '', reason: '' };
      return { x, tIdx, opTot, load, cDays, mf, wantFree, av, closedSlots, hasCapWarn, pick };
    });

    const filteredRows = rowsData.filter(r => {
      if (filt === 'closed' && r.closedSlots === 0) return false;
      if (filt === 'nofree' && (r.cDays.length > 0 || r.wantFreeDays > 0 || r.wantFree > 0)) return false;
      if (filt === 'warn' && !r.hasCapWarn) return false;
      return true;
    });

    const daySupplyPills = (freeRec && Array.isArray(freeRec.dayStats))
      ? freeRec.dayStats.map(ds => {
          const tone = ds.slack < 0 ? 'err' : ds.slack < 6 ? 'warn' : 'ok';
          return `<span class="pill ${tone}" title="${esc(ds.name)}: Sınıf ders talebi ${ds.classDemand} sa · Açık öğretmen arzı ${ds.teacherSupply} sa · ${ds.closedTeachers} öğretmenin tam günü kapalı">${esc(ds.name.slice(0, 3))}: ${ds.slack >= 0 ? '+' + ds.slack : ds.slack} sa (${ds.closedTeachers} kapalı)</span>`;
        }).join('')
      : '';

    const activeClsCnt = (S.classes || []).filter(c => EP.classHours(S, c.id) > 0).length;

    const headerDays = GUN.slice(0, D).map((g, d) => {
      const ds = freeRec && freeRec.dayStats ? freeRec.dayStats[d] : null;
      const warnStyle = ds && ds.slack < 0 ? 'color:var(--err)' : '';
      return `<th colspan="${P + 1}" class="as-day-hd" style="${warnStyle}">${esc(g)}${ds ? ` <small class="muted" style="${warnStyle}">(${ds.slack >= 0 ? '+' + ds.slack : ds.slack})</small>` : ''}</th>`;
    }).join('');

    const headerPeriods = GUN.slice(0, D).map((g, d) =>
      `<th class="day-sep" title="${esc(g)} tüm günü kapat/aç sütunu">Gün</th>` +
      Array.from({ length: P }, (_, p) => `<th title="${esc(g)} ${p + 1}. ders">${p + 1}</th>`).join('')
    ).join('');

    const bodyHtml = filteredRows.map(r => {
      const { x, tIdx, opTot, load, cDays, mf, wantFree, av, closedSlots, hasCapWarn, pick } = r;
      const ak = EP.staffAdminKind(S, x);
      const roleTag = ak === 'mudur' ? ' · Müdür' : ak === 'mudur_yardimcisi' ? ' · Md.Yrd.' : ak === 'rehber' ? ' · PDR' : '';
      const dutyObj = !EP.isDutyExempt(S, x) ? EP.dutyOf(x) : { d: -1 };
      const dutyTag = dutyObj && dutyObj.d >= 0 ? ` · Nöbet:${(GUN[dutyObj.d] || '').slice(0, 3)}` : '';
      const q = (x.name + ' ' + (x.branch || '') + roleTag).toLocaleLowerCase('tr');
      const loadCls = load > opTot ? 'err' : load === opTot && load ? 'warn' : 'ok';

      const freeOpts = [0, 1, 2, 3, 4].filter(n => n === 0 || n < D).map(n => {
        if (n === 0) return `<option value="0" ${wantFree === 0 ? 'selected' : ''}>Oto: Yok</option>`;
        const okCap = mf.fitsCurrent && n <= mf.maxTotalFree;
        return `<option value="${n}" ${wantFree === n ? 'selected' : ''}>Oto: ${n} gün${okCap ? '' : ' (!)'}</option>`;
      }).join('');

      const statusNote = load > opTot
        ? `<span class="tag" style="background:var(--errBg);color:var(--err)" title="Ders yükü (${load} sa) açık saatten (${opTot} sa) fazla!">Açık yetmiyor!</span>`
        : (cDays.length && wantFree > cDays.length
          ? `<span class="tag" style="background:var(--infoBg);color:var(--info)" title="${cDays.length} manuel kapalı gün + ${wantFree - cDays.length} çözücü esnek boş gün = toplam ${wantFree} boş gün">${cDays.length}M+${wantFree - cDays.length}Ç</span>`
          : (cDays.length
            ? `<span class="tag" style="background:var(--okBg);color:var(--ok)">${cDays.length} kapalı</span>`
            : ''));

      const dayCells = Array.from({ length: D }, (_, d) => {
        let dClosed = 0;
        const pCells = [];
        for (let p = 0; p < P; p++) {
          const v = av[d + '-' + p] || 0;
          if (v === 1) dClosed++;
          pCells.push(`<td class="as-c k${v}" data-act="mx" data-kind="t" data-id="${x.id}" data-d="${d}" data-p="${p}" title="${esc(x.name)} · ${GUN[d]} ${p + 1}. ders (${lab[v]})">${v === 1 ? '✕' : v === 2 ? '~' : '·'}</td>`);
        }
        const allClosed = dClosed === P;
        const partClosed = dClosed > 0 && dClosed < P;
        const togCls = allClosed ? 'closed' : partClosed ? 'part' : 'open';
        const togTxt = allClosed ? 'KAPALI' : partClosed ? `${dClosed}k` : 'Açık';
        return `<td class="as-day-tog ${togCls}" data-act="mxDay" data-kind="t" data-id="${x.id}" data-d="${d}" title="${esc(x.name)} · ${GUN[d]} tüm günü ${allClosed ? 'aç' : 'kapat'}">${togTxt}</td>` + pCells.join('');
      }).join('');

      return `<tr class="as-row" data-q="${esc(q)}" ${tq && !q.includes(tq) ? 'style="display:none"' : ''}>
        <td class="as-sticky">
          <div class="row" style="justify-content:space-between;align-items:center;gap:4px;flex-wrap:nowrap">
            <button type="button" class="as-tbtn" data-act="goTeacherCard" data-id="${x.id}" title="Öğretmen kartını ve profilini aç" style="min-width:0;overflow:hidden;text-overflow:ellipsis"><span class="as-ord">#${tIdx + 1}</span><b>${esc(x.name)}</b></button>
            <span class="ord-mini">
              <button type="button" data-act="moveTUp" data-id="${x.id}" ${tIdx === 0 ? 'disabled' : ''} title="Çıktı sırasında yukarı taşı">▲</button>
              <button type="button" data-act="moveTDown" data-id="${x.id}" ${tIdx === tCount - 1 ? 'disabled' : ''} title="Çıktı sırasında aşağı taşı">▼</button>
            </span>
          </div>
          <span class="as-sub">${esc(x.branch || 'Branş yok')}${esc(roleTag)}${esc(dutyTag)}</span>
        </td>
        <td><span class="pill ${loadCls}" style="font-size:11px;padding:2px 7px">${load}/${opTot}</span></td>
        <td style="white-space:nowrap;text-align:left;padding:3px 6px">
          <div class="row" style="gap:4px;flex-wrap:nowrap;align-items:center">
            <select data-t="${x.id}" data-f="wantFreeDays" style="min-height:26px;padding:1px 4px;font-size:11px;width:92px" title="Manuel kapalı günler dahil toplam boş gün hedefi (çözücü seçsin)">${freeOpts}</select>
            <button class="btn sm pri" style="min-height:25px;padding:0 6px;font-size:11px" data-act="makeTeacherFreeDay" data-id="${x.id}" ${pick.ok ? '' : 'disabled'} title="${esc(pick.ok ? `Dengeli boş gün kapat: ${pick.dayName}` : (cDays.length > 0 && load <= opTot ? `Ek Boş Gün Kapatılamaz — Mevcut ${cDays.length} boş günle ders yükü (${load}/${opTot} sa) kalan ${D - cDays.length} açık güne sığıyor.` : (pick.reason || 'Boş Gün Kapatılamaz')))}">+Gün</button>
            ${closedSlots ? `<button class="btn sm ghost" style="min-height:25px;padding:0 5px;font-size:11px" data-act="clearTeacherClosed" data-id="${x.id}" title="Tüm kapalı saatleri aç">Aç</button>` : ''}
            ${statusNote}
          </div>
        </td>
        ${dayCells}
      </tr>`;
    }).join('');

    const footerSlots = Array.from({ length: D }, (_, d) => {
      const minOpen = Math.min(...openAtSlot[d]);
      const dayBad = activeClsCnt > 0 && minOpen < activeClsCnt;
      return `<td class="day-sep" style="color:${dayBad ? 'var(--err)' : 'var(--mute)'}" title="${GUN[d]} en dar saatteki açık öğretmen">${minOpen}</td>` +
        Array.from({ length: P }, (_, p) => {
          const cnt = openAtSlot[d][p];
          const bad = activeClsCnt > 0 && cnt < activeClsCnt;
          return `<td style="background:${bad ? 'var(--errBg)' : 'inherit'};color:${bad ? 'var(--err)' : 'var(--ink)'}" title="${GUN[d]} ${p + 1}. ders: ${cnt} ders yüklü öğretmen açık / ${activeClsCnt} aktif şube">${cnt}</td>`;
        }).join('');
    }).join('');

    return `<div class="card" id="freeDayBox" style="background:var(--soft);border:1.5px solid var(--tabBdr);padding:12px 14px;margin-bottom:12px">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
        <div>
          <b style="font-size:14px">Çarşaf Müsaitlik &amp; Boş Gün Oluşturma (${S.teachers.length} Öğretmen)</b>
          <div class="small muted" style="margin-top:3px"><b>Manuel Gün Kapatma ↔ Otomatik Boş Gün (1–4) Uyumu:</b> <b>Otomatik Boş Gün / Maksimum Boş Gün</b> esnek hedeftir, tek başına <b>asla çakışma çıkarmaz</b>. Manuel kapatılan günler ise kesin yasaktır; manuel gün kapattığınızda sistem öğretmenin otomatik hedefini kalan kapasiteye kendiliğinden uyarlar. Aynı günü (ör. Cuma) çok sayıda öğretmende manuel kapatmamak için aşağıdaki <b>Günlük Arz Dengesi</b> etiketlerini takip edin.</div>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button class="btn sm free-pill" data-act="autoFreeDaysMaxSolver" ${S.teachers.length ? '' : 'disabled'} title="Her uygun öğretmenin yüküne göre mümkün olan maksimum (1–4) boş gün hedefini atar">Maksimum Boş Gün Hedefle (1–4)</button>
          <button class="btn sm" data-act="autoFreeDaysSolver" ${openTeachersCnt ? '' : 'disabled'} title="Günü kapatılmayan uygun öğretmenlere 1 esnek boş gün hedefi ekler">Açık Öğretmenlere Otomatik Boş Gün (${openTeachersCnt})</button>
          <button class="btn sm" data-act="autoFreeDaysClose" ${openTeachersCnt ? '' : 'disabled'} title="Günü kapatılmayan uygun öğretmenlere branş ve okul dengesine göre 1 sabit gün kapatır">Dengeli Boş Gün Kapat</button>
          <label class="chip ${autoMaxOn ? 'on' : ''}" style="min-height:32px;border-color:light-dark(#059669,#34d399)">
            <input type="checkbox" data-ui="autoFreeDays" ${autoMaxOn ? 'checked' : ''}> Dağıtımda Maksimum Boş Gün
          </label>
          ${solverTargetCnt ? `<button class="btn sm ghost" data-act="clearAllFreeDayTargets">Oto. Hedefleri Sıfırla (${solverTargetCnt})</button>` : ''}
          ${closedAnyCnt ? `<button class="btn sm danger-ghost" data-act="clearAllTeachersClosed" title="Tüm öğretmenlerin kapalı saatlerini açar">Tüm Kapalıları Aç (${closedAnyCnt})</button>` : ''}
        </div>
      </div>
      ${daySupplyPills ? `<div class="row" style="gap:6px;margin-top:9px;flex-wrap:wrap;align-items:center"><span class="small muted" style="font-weight:700">Günlük Açık Arz – Sınıf Talebi:</span>${daySupplyPills}</div>` : ''}
      <div class="row" style="justify-content:space-between;align-items:center;margin-top:10px;padding-top:9px;border-top:1px dashed var(--line);gap:8px;flex-wrap:wrap">
        <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
          <input id="tSearchQ" value="${esc(S.ui.tSearchQ || '')}" placeholder="Çarşafta öğretmen veya branş ara…" style="min-height:31px;width:220px;font-size:12.5px">
          <div class="tabs" style="display:inline-flex;padding:2px">
            <button data-act="availFilter" data-v="all" class="${filt === 'all' ? 'on' : ''}" style="min-height:27px;font-size:11.5px;padding:0 8px">Tümü (${rowsData.length})</button>
            <button data-act="availFilter" data-v="closed" class="${filt === 'closed' ? 'on' : ''}" style="min-height:27px;font-size:11.5px;padding:0 8px">Kapalı Saati Olan (${closedAnyCnt})</button>
            <button data-act="availFilter" data-v="nofree" class="${filt === 'nofree' ? 'on' : ''}" style="min-height:27px;font-size:11.5px;padding:0 8px">Boş Günü Yok (${rowsData.filter(r => !r.cDays.length && !r.wantFree).length})</button>
            ${warnCapCnt ? `<button data-act="availFilter" data-v="warn" class="${filt === 'warn' ? 'on' : ''}" style="min-height:27px;font-size:11.5px;padding:0 8px;color:var(--err)">Kapasite Uyarısı (${warnCapCnt})</button>` : ''}
          </div>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
          <span class="small muted" style="font-weight:600">Tıklama Fırçası:</span>
          <div class="tabs" style="display:inline-flex;padding:2px">
            <button data-act="availBrush" data-v="cycle" class="${brush === 'cycle' ? 'on' : ''}" style="min-height:27px;font-size:11.5px;padding:0 8px" title="Tıkladıkça Müsait → Kapalı → Tercihen boş döner">Döngü</button>
            <button data-act="availBrush" data-v="close" class="${brush === 'close' ? 'on' : ''}" style="min-height:27px;font-size:11.5px;padding:0 8px;color:var(--err)" title="Tıklanan saati doğrudan kapatır (veya kapalıysa açar)">✕ Kapat</button>
            <button data-act="availBrush" data-v="open" class="${brush === 'open' ? 'on' : ''}" style="min-height:27px;font-size:11.5px;padding:0 8px;color:var(--ok)" title="Tıklanan kapalı saati doğrudan açar">✓ Aç</button>
            <button data-act="availBrush" data-v="pref" class="${brush === 'pref' ? 'on' : ''}" style="min-height:27px;font-size:11.5px;padding:0 8px;color:var(--warn)" title="Tıklanan saati tercihen boş işaretler">~ Tercihen</button>
          </div>
          <button class="btn sm ghost" data-act="availSingleMode" title="Tek öğretmen detaylı matris görünümüne geç">Tek Öğretmen Görünümü →</button>
        </div>
      </div>
    </div>
    <div class="avail-sheet-wrap">
      <table class="avail-sheet">
        <thead>
          <tr>
            <th rowspan="2" class="as-sticky">Öğretmen &amp; Branş</th>
            <th rowspan="2" style="min-width:62px">Yük/Açık</th>
            <th rowspan="2" style="min-width:195px">Oto. Boş Gün &amp; İşlem</th>
            ${headerDays}
          </tr>
          <tr>${headerPeriods}</tr>
        </thead>
        <tbody>${bodyHtml || `<tr><td colspan="${3 + D * (P + 1)}" class="small muted" style="padding:18px">Seçili filtreye uygun öğretmen bulunamadı.</td></tr>`}</tbody>
        <tfoot>
          <tr>
            <th class="as-sticky" colspan="3">Saatlik Açık Öğretmen (${activeTeachersWithLoad} dersli öğr. / ${activeClsCnt} aktif şube)</th>
            ${footerSlots}
          </tr>
        </tfoot>
      </table>
    </div>`;
  }

  function moveTeacherToIndex(tid, newIdx) {
    if (!S || !Array.isArray(S.teachers) || S.teachers.length < 2) return false;
    const curIdx = S.teachers.findIndex(x => x.id === tid);
    if (curIdx < 0) return false;
    const clamped = Math.max(0, Math.min(S.teachers.length - 1, Number(newIdx) || 0));
    if (clamped === curIdx) return false;
    snap();
    const [item] = S.teachers.splice(curIdx, 1);
    S.teachers.splice(clamped, 0, item);
    commit();
    return true;
  }

  function moveTeacherByOffset(tid, delta) {
    if (!S || !Array.isArray(S.teachers)) return false;
    const curIdx = S.teachers.findIndex(x => x.id === tid);
    if (curIdx < 0) return false;
    return moveTeacherToIndex(tid, curIdx + delta);
  }

  function sortTeachersBy(mode) {
    if (!S || !Array.isArray(S.teachers) || S.teachers.length < 2) return;
    snap();
    const L = getLoads();
    const cmpName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr', { sensitivity: 'base' });
    const roleRank = x => {
      const ak = EP.staffAdminKind(S, x);
      if (ak === 'mudur') return 0;
      if (ak === 'mudur_yardimcisi') return 1;
      if (ak === 'rehber') return 2;
      return 3;
    };
    const arr = S.teachers.slice();
    if (mode === 'name_asc') arr.sort(cmpName);
    else if (mode === 'name_desc') arr.sort((a, b) => cmpName(b, a));
    else if (mode === 'branch') arr.sort((a, b) => String(a.branch || '~~~').localeCompare(String(b.branch || '~~~'), 'tr', { sensitivity: 'base' }) || cmpName(a, b));
    else if (mode === 'load_desc') arr.sort((a, b) => (L[b.id] || 0) - (L[a.id] || 0) || cmpName(a, b));
    else if (mode === 'role') arr.sort((a, b) => roleRank(a) - roleRank(b) || cmpName(a, b));
    S.teachers = arr;
    commit();
    const labels = {
      name_asc: 'A → Z (ada göre)',
      name_desc: 'Z → A (ada göre)',
      branch: 'Branşa göre',
      load_desc: 'Ders yüküne göre (çoktan aza)',
      role: 'İdareciler üstte olacak şekilde'
    };
    toast(`Öğretmenler ${labels[mode] || ''} sıralandı; Raporlar ve Çarşaf çıktısı bu sırayı kullanacak.`);
  }

  function teacherSortSheetHtml() {
    const fCtx = getFreeDayCtx();
    const L = getLoads();
    const tq = (S.ui.tSearchQ || '').toLocaleLowerCase('tr').trim();
    const cnt = S.teachers.length;
    const rows = S.teachers.map((x, idx) => {
      const o = getOpenTot(x), l = L[x.id] || 0, cls = l > o ? 'err' : l === o && l ? 'warn' : 'ok';
      const ak = EP.staffAdminKind(S, x);
      const roleLabel = ak === 'mudur' ? 'Okul Müdürü' : ak === 'mudur_yardimcisi' ? 'Müdür Yardımcısı' : ak === 'rehber' ? 'Rehber Öğretmen (PDR)' : 'Öğretmen';
      const cDays = (fCtx && fCtx.closedDaysMap && fCtx.closedDaysMap.get(x.id)) || (typeof EP.teacherClosedDays === 'function' ? EP.teacherClosedDays(S, x) : []);
      const freeTxt = cDays.length ? `${cDays.length} kapalı gün` : (Number(x.wantFreeDays || 0) > 0 ? `Hedef: ${x.wantFreeDays} gün` : 'Açık');
      const q = (x.name + ' ' + (x.branch || '') + ' ' + roleLabel).toLocaleLowerCase('tr');
      return `<tr class="tsort-row" draggable="true" data-tsort-id="${x.id}" data-q="${esc(q)}" ${tq && !q.includes(tq) ? 'style="display:none"' : ''}>
        <td style="width:36px;text-align:center"><span class="drag-hdl" title="Sürükleyip bırakarak sırasını değiştir">⠿</span></td>
        <td style="width:76px;text-align:center"><input type="number" min="1" max="${cnt}" data-tsort-pos="${x.id}" value="${idx + 1}" aria-label="${esc(x.name)} sıra numarası" title="Sıra numarasını yazıp Enter veya dışarı tıklayın" style="width:62px;min-height:30px;text-align:center;padding:2px 4px;font-weight:700"></td>
        <td><button type="button" class="tlink" data-act="goTeacherCard" data-id="${x.id}" title="Öğretmen kartını aç"><b>${esc(x.name)}</b></button></td>
        <td>${esc(x.branch || 'Branş yok')}</td>
        <td class="small muted">${esc(roleLabel)}</td>
        <td class="n"><span class="pill ${cls}" style="font-size:11.5px;padding:2px 8px">${l}/${o} sa</span></td>
        <td class="small muted">${esc(freeTxt)}</td>
        <td style="text-align:right;white-space:nowrap">
          <button class="btn sm ghost" data-act="moveTTop" data-id="${x.id}" ${idx === 0 ? 'disabled' : ''} title="En üste taşı (1. sıra)">⤒</button>
          <button class="btn sm ghost" data-act="moveTUp" data-id="${x.id}" ${idx === 0 ? 'disabled' : ''} title="Bir sıra yukarı taşı">▲</button>
          <button class="btn sm ghost" data-act="moveTDown" data-id="${x.id}" ${idx === cnt - 1 ? 'disabled' : ''} title="Bir sıra aşağı taşı">▼</button>
          <button class="btn sm ghost" data-act="moveTBottom" data-id="${x.id}" ${idx === cnt - 1 ? 'disabled' : ''} title="En alta taşı (${cnt}. sıra)">⤓</button>
        </td>
      </tr>`;
    }).join('');

    return `<div class="card" style="background:var(--soft);border:1.5px solid var(--tabBdr);padding:12px 14px;margin-bottom:12px">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
        <div>
          <b style="font-size:14px">Öğretmen Çarşaf &amp; Rapor Çıktı Sıralaması (${cnt} Öğretmen)</b>
          <div class="small muted" style="margin-top:3px">Burada belirlediğiniz sıra; <b>Raporlar ve Çıktılar → Öğretmen Çarşaf, Öğretmen Programı, Okul Nöbeti ve Ek Ders</b> çıktılarında aynen kullanılır. Satırları <b>⠿ sürükleyip bırakabilir</b>, doğrudan <b>Sıra No</b> yazabilir veya oklarla taşıyabilirsiniz.</div>
        </div>
        <button class="btn sm pri" data-act="openTeacherSheetReport" title="Raporlar ve Çıktılar > Öğretmen Çarşaf önizlemesine git">Öğretmen Çarşaf Çıktısını Gör →</button>
      </div>
      <div class="row" style="justify-content:space-between;align-items:center;margin-top:10px;padding-top:9px;border-top:1px dashed var(--line);gap:8px;flex-wrap:wrap">
        <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
          <span class="small muted" style="font-weight:700">Hızlı Sırala:</span>
          <button class="btn sm" data-act="sortTeachers" data-v="name_asc">A → Z (Ada Göre)</button>
          <button class="btn sm" data-act="sortTeachers" data-v="name_desc">Z → A (Ada Göre)</button>
          <button class="btn sm" data-act="sortTeachers" data-v="branch">Branşa Göre</button>
          <button class="btn sm" data-act="sortTeachers" data-v="load_desc">Ders Yüküne Göre</button>
          <button class="btn sm" data-act="sortTeachers" data-v="role">İdareciler Üste</button>
        </div>
        <input id="tSearchQ" value="${esc(S.ui.tSearchQ || '')}" placeholder="Listede öğretmen veya branş ara…" style="min-height:31px;width:230px;font-size:12.5px">
      </div>
    </div>
    <div class="card scroll" style="padding:0">
      <table class="tbl tbl-compact">
        <thead>
          <tr>
            <th style="width:36px"></th>
            <th style="width:76px;text-align:center">Sıra No</th>
            <th>Öğretmen</th>
            <th>Branş</th>
            <th>Görev / Unvan</th>
            <th class="n">Yük / Açık</th>
            <th>Boş Gün Durumu</th>
            <th style="text-align:right">Taşı</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }

  function vOgretmen() {
    const fCtx = getFreeDayCtx();
    const L = getLoads();
    const t = getTeacher(S.ui.tsel) || S.teachers[0];
    const tq = (S.ui.tSearchQ || '').toLocaleLowerCase('tr').trim();
    const autoMax = Boolean(S.ui && S.ui.autoFreeDays);
    let openTeachersCnt = 0;
    for (const x of (S.teachers || [])) {
      const cd = (fCtx && fCtx.closedDaysMap && fCtx.closedDaysMap.get(x.id)) || (typeof EP.teacherClosedDays === 'function' ? EP.teacherClosedDays(S, x) : []);
      if (cd.length === 0) openTeachersCnt++;
    }
    const ttab = S.ui.ttab || 'profile';
    const isSortMode = S.teachers.length > 0 && S.ui.tViewMode === 'sort';
    const isSheetMode = !isSortMode && S.teachers.length > 0 && (S.ui.tViewMode === 'sheet' || (ttab === 'avail' && S.ui.availView !== 'single'));
    const activeMode = isSortMode ? 'sort' : isSheetMode ? 'sheet' : 'card';

    const modeSwitchBar = S.teachers.length ? `<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:12px;gap:8px;flex-wrap:wrap">
      <div class="tabs" style="display:inline-flex;flex-wrap:wrap">
        <button data-act="tViewMode" data-v="sheet" class="${activeMode === 'sheet' ? 'on' : ''}">▦ Çarşaf Müsaitlik &amp; Boş Gün (${S.teachers.length})</button>
        <button data-act="tViewMode" data-v="card" class="${activeMode === 'card' ? 'on' : ''}">Öğretmen Kartı · Profil &amp; Dersler</button>
        <button data-act="tViewMode" data-v="sort" class="${activeMode === 'sort' ? 'on' : ''}">⇅ Sıralama (Çarşaf Çıktı Sırası)</button>
      </div>
      <span class="small muted">${activeMode === 'sort' ? 'Buradaki sıra, Raporlar ve Çıktılar → Öğretmen Çarşaf çıktısının sırasıdır.' : activeMode === 'sheet' ? 'Tüm öğretmenlerin müsaitlik ve boş gün hedeflerini tek çarşafta yönetiyorsunuz. Öğretmen adına tıklayarak profiline geçebilirsiniz.' : 'Tek öğretmen kartı görünümü. Tüm öğretmenleri tek tabloda görmek için “Çarşaf Müsaitlik & Boş Gün” sekmesine tıklayın.'}</span>
    </div>` : '';

    const headHtml = H('Öğretmenler ve müsaitlik', 'Branşı, unvan/nöbet muafiyetini, sosyal kulübü, çarşaf müsaitlik matrisini, açık öğretmenlere boş gün oluşturmayı, çıktı sıralamasını ve atanan dersleri buradan yönetin.',
      `<button class="btn pri" data-act="addT">Öğretmen ekle</button><button class="btn ${activeMode === 'sheet' ? 'pri' : ''}" data-act="openAvailFreeDay" ${S.teachers.length ? '' : 'disabled'} title="Çarşaf Müsaitlik Matrisi ve Boş Gün Oluşturma panelini açar">▦ Çarşaf Müsaitlik &amp; Boş Gün${openTeachersCnt ? ` (${openTeachersCnt} açık)` : ''}</button><button class="btn ${activeMode === 'sort' ? 'pri' : ''}" data-act="tViewMode" data-v="sort" ${S.teachers.length < 2 ? 'disabled' : ''} title="Öğretmen Çarşaf ve rapor çıktısındaki sıralamayı düzenle">⇅ Sırala</button><button class="btn" data-act="importTeachers">Excel / e-Okul'dan Aktar</button><button class="btn" data-act="bulkT">Branşa göre eksikleri ekle</button>`);

    if (!S.teachers.length) {
      return headHtml + '<div class="empty">Henüz öğretmen yok.</div>';
    }
    if (isSortMode) {
      return headHtml + modeSwitchBar + teacherSortSheetHtml();
    }
    if (isSheetMode) {
      return headHtml + modeSwitchBar + availSheetHtml();
    }

    const tCnt = S.teachers.length;
    const list = S.teachers.map((x, idx) => {
      const o = getOpenTot(x), l = L[x.id] || 0, cls = l > o ? 'err' : l === o && l ? 'warn' : 'ok';
      const ak = EP.staffAdminKind(S, x);
      const roleTag = ak === 'mudur' ? ' · Okul Müdürü' : ak === 'mudur_yardimcisi' ? ' · Müdür Yrd.' : ak === 'rehber' ? ' · PDR' : '';
      const cDays = (fCtx && fCtx.closedDaysMap && fCtx.closedDaysMap.get(x.id)) || (typeof EP.teacherClosedDays === 'function' ? EP.teacherClosedDays(S, x) : []);
      const mf = (!cDays.length && !Number(x.wantFreeDays || 0) && autoMax && typeof EP.teacherMaxFreeDays === 'function')
        ? EP.teacherMaxFreeDays(S, x, fCtx).maxTotalFree
        : 0;
      const freeTag = cDays.length
        ? ` · ${cDays.length} boş gün`
        : (Number(x.wantFreeDays || 0) > 0
          ? ` · Hedef: ${x.wantFreeDays} boş gün`
          : (mf > 0 ? ` · Maks. ${mf} boş gün` : ' · Boş günü yok'));
      const q = (x.name + ' ' + (x.branch || '') + roleTag).toLocaleLowerCase('tr');
      return `<div class="tl tmain-item ${t && t.id === x.id ? 'on' : ''}" data-act="tsel" data-id="${x.id}" data-drop-t="${x.id}" data-q="${esc(q)}" ${tq && !q.includes(tq) ? 'style="display:none"' : ''}><div><b><span class="as-ord">#${idx + 1}</span> ${esc(x.name)}</b><small>${esc(x.branch || 'Branş yok')}${roleTag}${freeTag}${(x.extra || []).length ? ' · +' + x.extra.length + ' branş dışı' : ''}</small></div><div class="row" style="gap:5px;flex-wrap:nowrap;align-items:center"><span class="ord-mini"><button type="button" data-act="moveTUp" data-id="${x.id}" ${idx === 0 ? 'disabled' : ''} title="Yukarı taşı">▲</button><button type="button" data-act="moveTDown" data-id="${x.id}" ${idx === tCnt - 1 ? 'disabled' : ''} title="Aşağı taşı">▼</button></span><span class="pill ${cls}">${l}/${o} sa</span></div></div>`;
    }).join('');
    const pl = EP.dutyPlaces(S);
    const tAdmin = t ? EP.staffAdminKind(S, t) : '';
    const tExempt = t ? EP.isDutyExempt(S, t) : false;
    const tCardsCnt = t ? S.cards.filter(c => c.teacherId === t.id).length : 0;
    const closedCnt = t ? Object.values(t.av || {}).filter(v => v === 1).length : 0;
    return headHtml + modeSwitchBar +
      `<div class="board board-split md">
        <div>
          <input id="tSearchQ" value="${esc(S.ui.tSearchQ || '')}" placeholder="Öğretmen veya branş ara (${S.teachers.length})…" style="width:100%;min-height:36px;margin-bottom:8px;font-size:13.5px">
          <div class="tlist">${list}</div>
        </div>
        ${t ? `<div class="card">
        <div class="row" style="justify-content:space-between;margin-bottom:10px">
          <div><h2>${esc(t.name)}</h2><small class="muted">${esc(t.branch || 'Branş yok')} · ${L[t.id] || 0}/${getOpenTot(t)} saat</small></div>
          <div class="row" style="gap:6px">
            ${ttab === 'avail' ? `<button class="btn sm pri" data-act="tViewMode" data-v="sheet">▦ Tüm Öğretmenler Çarşafı</button>` : ''}
            <button class="btn sm danger-ghost" data-act="delT" data-id="${t.id}">Öğretmeni sil</button>
          </div>
        </div>
        <div class="tabs" style="margin-bottom:14px;display:inline-flex">
          <button data-act="ttab" data-v="profile" class="${ttab === 'profile' ? 'on' : ''}">Profil &amp; Nöbet</button>
          <button data-act="ttab" data-v="avail" class="${ttab === 'avail' ? 'on' : ''}">Müsaitlik &amp; Boş Gün${closedCnt ? ` (${closedCnt} kapalı)` : ''}</button>
          <button data-act="ttab" data-v="courses" class="${ttab === 'courses' ? 'on' : ''}">Atanan Dersler (${tCardsCnt})</button>
        </div>
        ${ttab === 'profile' ? `<div class="fields" style="margin:4px 0 12px">
          <label class="f">Ad soyad<input data-t="${t.id}" data-f="name" value="${esc(t.name)}"></label>
          <label class="f">Kısa ad<input data-t="${t.id}" data-f="short" value="${esc(t.short)}" placeholder="${esc(tShort(t))}"></label>
          <label class="f">Branş<select data-t="${t.id}" data-f="branch">${BRANS.map(b => `<option ${t.branch === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
          <label class="f">Görev / Unvan<select data-t="${t.id}" data-f="role">${EP.STAFF_ROLES.map(([k, l]) => `<option value="${k}" ${(t.role || 'ogretmen') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
          <label class="f">Günlük en fazla ders<input type="number" min="1" max="12" data-t="${t.id}" data-f="dmax" value="${t.dmax}"></label>
          <label class="f">En fazla ardışık (0 = sınırsız)<input type="number" min="0" max="12" data-t="${t.id}" data-f="cmax" value="${t.cmax}"></label>
          <label class="f">Haftalık üst sınır (okul: ${EP.schoolWeeklyMax(S)} sa)<input type="number" min="1" max="${Math.max(60, EP.schoolWeeklyMax(S))}" data-t="${t.id}" data-f="wmax" value="${t.wmax || EP.schoolWeeklyMax(S)}"></label>
          <label class="f">Nöbet durumu<span class="row small" style="min-height:40px;padding:0 8px;border:1px solid var(--line);border-radius:9px"><input type="checkbox" data-t="${t.id}" data-f="dutyExempt" ${tExempt ? 'checked' : ''} ${tAdmin ? 'disabled' : ''}> ${tExempt ? esc(EP.dutyExemptReason(S, t)) : 'Öğretmen nöbeti tutar'}</span></label>
          ${tExempt ? '' : `<label class="f">Nöbet günü<select data-t="${t.id}" data-f="dutyD"><option value="">—</option>${GUN.slice(0, +S.school.D).map((g, d) => `<option value="${d}" ${EP.dutyOf(t).d === d ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
          <label class="f">Nöbet yeri<select data-t="${t.id}" data-f="dutyP">${pl.map(p => `<option ${(t.dutyP || pl[0]) === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>`}
          <label class="f" style="grid-column:span 2">Sosyal kulüp (MEB Listesi)<select data-t="${t.id}" data-f="kulup">${EP.clubOptions(S, t.kulup || '')}</select></label>
        </div>${extraBlock(t)}` : ttab === 'avail' ? matrix('t', t) : teacherAssignSection(t, { standalone: false, draggable: true })}
      </div>` : ''}</div>`;
  }

  /* Sınıflar ve Şubeler (2. Okul Ayarları içinde sekme olarak) */
  function classesContent() {
    const op = S.ui.openCls, T = EP.typeOf(S), G = T ? T.grades : [5, 6, 7, 8];
    const showShift = S.school.educationMode === 'dual_shift' || S.classes.some(c => c.shift && c.shift !== 'full');
    const colSpan = showShift ? 9 : 8;
    const rehLazy = isLazyTeacherSelects();
    return `<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:12px;gap:10px">
        <p class="small muted">Şubeleri ekleyin. Toplu eklemede ${T ? esc(T.ad) + ' çizelgesindeki' : 'şablondaki'} zorunlu dersler kendiliğinden eklenir ve öğretmenler otomatik atanır.</p>
        <div class="row" style="gap:8px">
          <button class="btn pri" data-act="bulkCls">Toplu sınıf ekle</button>
          <button class="btn" data-act="importClasses">Excel / e-Okul'dan Aktar</button>
          <button class="btn" data-act="addCls">Tek şube ekle</button>
          <button class="btn" data-act="rehAuto">Rehber öğretmenleri dağıt</button>
        </div>
      </div>` +
      `<div class="card" style="display:${S.ui.bulk ? 'block' : 'none'};margin-bottom:16px"><h2>Toplu sınıf ekle</h2><div class="fields" style="margin-top:12px">
        ${G.map(g => `<label class="f">${EP.gradeLabel(g)} şube sayısı<input type="number" min="0" max="20" value="${S.classes.some(c => c.grade === g) ? 0 : 1}" id="bg${g}"></label>`).join('')}
      </div><div class="row" style="margin-top:12px"><button class="btn pri" data-act="bulkGo">Ekle ve zorunlu dersleri oluştur</button><button class="btn ghost" data-act="bulkCls">Vazgeç</button></div></div>` +
      (S.classes.length ? `<div class="card scroll"><table class="tbl tbl-compact"><thead><tr><th>Şube</th><th class="n">Düzey</th>${showShift ? '<th>Devre</th>' : ''}<th>Ana Derslik</th><th class="n">Ders/Çizelge</th><th class="n">Açık</th><th>Rehber öğretmen</th><th>Durum</th><th style="text-align:right">İşlemler</th></tr></thead><tbody>${S.classes.map(c => {
        const st = EP.clsStat(S, c), o = EP.classOpen(S, c).tot;
        return `<tr>
          <td><input data-cls="${c.id}" data-f="name" value="${esc(c.name)}" style="width:74px"></td>
          <td class="n"><input type="number" min="0" max="12" data-cls="${c.id}" data-f="grade" value="${c.grade}" title="0 = Hazırlık Sınıfı" style="width:54px">${+c.grade === 0 ? '<div class="small muted">Hazırlık</div>' : ''}</td>
          ${showShift ? `<td><select data-cls="${c.id}" data-f="shift" style="width:104px"><option value="full" ${c.shift === 'full' ? 'selected' : ''}>Tam gün</option><option value="morning" ${c.shift === 'morning' ? 'selected' : ''}>Sabahçı</option><option value="afternoon" ${c.shift === 'afternoon' ? 'selected' : ''}>Öğlenci</option></select></td>` : ''}
          <td><select data-cls="${c.id}" data-f="homeRoomId" style="width:100%;max-width:130px"><option value="">—</option>${(S.rooms || []).map(r => `<option value="${r.id}" ${c.homeRoomId === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></td>
          <td class="n" style="white-space:nowrap">${st.tot}${st.tg ? '/' + st.tg : ''}</td>
          <td class="n">${o}</td>
          <td><select data-cls="${c.id}" data-f="rehber"${rehLazy ? ` data-lazy-rehopt="${c.id}"` : ''} style="width:100%;max-width:175px">${rehberOptions(c)}</select></td>
          <td>${st.tot > o ? '<span class="tag" style="background:var(--errBg);color:var(--err)">Sığmıyor</span>' : st.tg && st.tot < st.tg ? `<span class="tag" style="background:var(--warnBg);color:var(--warn)">${st.tg - st.tot} eksik</span>` : '<span class="tag" style="background:var(--okBg);color:var(--ok)">Uygun</span>'}</td>
          <td style="text-align:right;white-space:nowrap"><button class="btn sm" data-act="goCls" data-id="${c.id}">Dersler</button> <button class="btn sm ghost" data-act="clsSlots" data-id="${c.id}">${op === c.id ? 'Kapat' : 'Saat'}</button> <button class="btn sm danger-ghost" data-act="delCls" data-id="${c.id}">Sil</button></td>
        </tr>${op === c.id ? `<tr><td colspan="${colSpan}">${matrix('cls', c)}</td></tr>` : ''}`;
      }).join('')}</tbody></table></div>` : '<div class="empty">Henüz şube yok. “Toplu sınıf ekle” ile başlayın.</div>');
  }

  /* 4. Dersler ve Bloklar (4 Sekmeli Tam Havuz) */
  function customHours(x) { return [...new Set(Object.values(x.hrs || {}).flatMap(EP.hrsList))].sort((a, b) => a - b); }
  function gradesWith(x, h) { return Object.keys(x.hrs || {}).map(Number).filter(g => EP.hrsList(x.hrs[g]).includes(h)).sort((a, b) => a - b); }
  const rngG = a => {
    if (!a || !a.length) return '—';
    const hasHz = a.includes(0);
    const nums = a.filter(g => g !== 0);
    const parts = [];
    if (hasHz) parts.push('Hazırlık');
    if (nums.length) parts.push((nums.length > 1 && nums.every((g, i) => !i || g === nums[i - 1] + 1) ? nums[0] + '–' + nums.at(-1) : nums.join(', ')) + '. sınıf');
    return parts.join(', ');
  };
  function catalogNames() { const T = EP.typeOf(S); return new Set(T ? [...T.z.map(r => r[0]), ...T.pool.map(r => r[0])] : []); }
  function cdDraft(kind) { const d = S.ui.cd; if (d && d.kind === kind) return d; return (S.ui.cd = { kind, name: '', short: '', branch: '', times: 1, hrs: {}, blk: {}, edit: null }); }
  function bGet(sc, id, h) { if (sc === 'g') return (S.blk || {})[id + '|' + h] || null; return ((S.ui.cd || {}).blk || {})[h] || null; }
  function bEff(sc, id, h) { return sc === 'g' ? EP.blkCfgN(S, id, h) : { mode: S.blkMode || 'fixed', pats: EP.autoDefault(h) }; }
  function bSet(sc, id, h, v) {
    if (sc === 'g') { S.blk = S.blk || {}; const k = id + '|' + h; if (v) S.blk[k] = v; else delete S.blk[k]; return EP.syncAll(S, c => EP.blkKey(S, c.subj, +c.hours) === k && !c.bmode); }
    const d = S.ui.cd; d.blk = d.blk || {}; if (v) d.blk[h] = v; else delete d.blk[h]; return 0;
  }
  function blkSummary(name, h) { const c = EP.blkCfgN(S, name, h); return c.mode === 'auto' ? c.pats.join(' → ') : c.pats[0]; }
  function blkCtl(sc, id, h, own, eff) {
    const mode = own ? own.mode : 'inherit', show = own || eff, gm = S.blkMode || 'fixed', A = `data-bsc="${sc}" data-bid="${esc(id)}" data-h="${h}"`;
    return `<div class="row" style="gap:6px;align-items:center;flex-wrap:wrap"><select ${A} style="width:auto"><option value="inherit" ${mode === 'inherit' ? 'selected' : ''}>Genel kural (${gm === 'auto' ? 'otomatik' : 'sabit'})</option><option value="fixed" ${mode === 'fixed' ? 'selected' : ''}>Sabit</option>${EP.minPats(h) > 1 ? `<option value="auto" ${mode === 'auto' ? 'selected' : ''}>Otomatik (en az 2 tip)</option>` : ''}</select>
      <div class="row" style="gap:4px;flex-wrap:wrap">${EP.partitions(h).map(p => { const i = show.pats.indexOf(p), on = show.mode === 'auto' ? i >= 0 : i === 0; return `<button class="btn sm ${on ? 'pri' : ''}" data-act="bchip" ${A} data-p="${p}" aria-pressed="${on}">${on && show.mode === 'auto' && show.pats.length > 1 ? (i + 1) + '. ' : ''}${p}</button>`; }).join('')}</div></div>`;
  }

  function customForm(kind) {
    const T = EP.typeOf(S), d = cdDraft(kind), hs = customHours(d), sec = kind === 'secmeli';
    return `<div class="card" style="margin-top:12px"><h2>${d.edit ? 'Dersi düzenle' : sec ? 'Seçmeli ders ekle' : 'Zorunlu ders ekle'}</h2>
      <p class="small muted" style="margin:4px 0 10px">${sec ? 'Eklenen ders “Okulun eklediği seçmeli dersler” grubunda görünür. İki seçenek için 1/2 yazın.' : 'Eklenen ders “Sınıflara ekle” ve “Eksik zorunlu dersleri ekle” ile sınıflara gelir.'}</p>
      <div class="fields">
        <label class="f">Ders adı<input data-cd="name" value="${esc(d.name)}" ${d.edit ? 'readonly' : ''} placeholder="${sec ? 'ör. Satranç' : 'ör. Değerler Eğitimi'}"></label>
        <label class="f">Kısa ad<input data-cd="short" value="${esc(d.short)}" placeholder="otomatik"></label>
        <label class="f">Branş<input data-cd="branch" list="brlist" value="${esc(d.branch)}" placeholder="ör. Matematik"></label>
        ${sec ? `<label class="f">Kaç kez alınabilir<input type="number" min="1" max="4" data-cd="times" value="${d.times || 1}"></label>` : ''}
      </div>
      <h3 style="margin:12px 0 6px">Haftalık ders saati</h3>
      <div class="row" style="gap:8px;flex-wrap:wrap">${T.grades.map(g => `<label class="f" style="width:88px">${EP.gradeLabel(g)}<input data-cd="h" data-g="${g}" value="${esc(d.hrs[g] || '')}" placeholder="–"></label>`).join('')}</div>
      <h3 style="margin:14px 0 6px">Ders blokları</h3>
      ${hs.length ? `<div class="diag" style="gap:8px">${hs.map(h => `<div class="row" style="gap:10px;align-items:center"><b style="width:70px">${h} saat</b><span class="small muted" style="width:110px">${esc(rngG(gradesWith(d, h)))}</span>${blkCtl('d', '', h, bGet('d', '', h), bEff('d', '', h))}</div>`).join('')}</div>` : '<p class="small muted">Önce en az bir sınıf için saat yazın.</p>'}
      <datalist id="brlist">${BRANS.concat([EP.REHB]).map(b => `<option value="${esc(b)}">`).join('')}</datalist>
      <div class="row" style="margin-top:14px"><button class="btn pri" data-act="cdSave">${d.edit ? 'Değişiklikleri kaydet' : 'Dersi ekle'}</button>${d.edit || d.name || Object.keys(d.hrs).length ? '<button class="btn ghost" data-act="cdCancel">Vazgeç</button>' : ''}</div></div>`;
  }

  function customList(kind) {
    const T = EP.typeOf(S), xs = (S.custom || []).filter(x => x.kind === kind); if (!xs.length) return '';
    return `<div class="card scroll" style="margin-top:12px"><h2>Okulun eklediği ${kind === 'secmeli' ? 'seçmeli' : 'zorunlu'} dersler</h2>
      <table class="tbl" style="margin-top:8px"><thead><tr><th>Ders</th><th>Branş</th>${T.grades.map(g => `<th class="n">${EP.gradeShort(g)}</th>`).join('')}<th>Bloklar</th><th class="n">Kart</th><th></th></tr></thead><tbody>${xs.map(x => {
        const k = EP.findSubj(S, x.name, false), n = k ? S.cards.filter(c => c.subj === k).length : 0;
        return `<tr><td>${k ? `<span class="tag ${colorOf(k)}">${esc(SS(k))}</span> ` : ''}${esc(x.name)}${kind === 'secmeli' ? ` <span class="muted">(${x.times || 1})</span>` : ''}</td>
          <td class="small muted">${esc(k ? SB(k) : x.branch)}</td>${T.grades.map(g => `<td class="n" style="color:${x.hrs[g] ? 'inherit' : 'var(--line)'}">${esc(x.hrs[g] || '–')}</td>`).join('')}
          <td class="small">${customHours(x).map(h => `${h} sa: <b>${esc(blkSummary(x.name, h))}</b>`).join('<br>')}</td><td class="n">${n}</td>
          <td><div class="row" style="gap:4px;flex-wrap:nowrap">${kind === 'zorunlu' ? `<button class="btn sm" data-act="cdApply" data-id="${x.id}">Sınıflara ekle</button>` : ''}<button class="btn sm" data-act="cdEdit" data-id="${x.id}">Düzenle</button><button class="btn sm ghost" data-act="cdDel" data-id="${x.id}">Sil</button></div></td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function blkSections() {
    const T = EP.typeOf(S), sec = [], seen = new Set();
    const add = (arr, name, h, grades) => { const k = name + '|' + h; if (seen.has(k)) return; seen.add(k); arr.push({ name, h, grades, k }); };
    if (T) {
      const z = []; for (const r of T.z) for (const h of [...new Set(r[1].filter(x => x > 0))].sort((a, b) => a - b)) add(z, r[0], h, T.grades.filter((g, i) => r[1][i] === h));
      sec.push({ id: 'z', t: 'Zorunlu dersler', sub: T.ad, rows: z });
      const s = []; for (const r of T.pool) { const per = r[3].split('|'); for (const h of [...new Set(per.flatMap(EP.hrsList))].sort((a, b) => a - b)) add(s, r[0], h, T.poolGrades.filter((g, i) => EP.hrsList(per[i]).includes(h))); }
      sec.push({ id: 's', t: 'Seçmeli dersler', sub: T.ad, rows: s });
    }
    const cu = []; for (const x of S.custom || []) for (const h of customHours(x)) add(cu, x.name, h, gradesWith(x, h));
    if (cu.length) sec.push({ id: 'c', t: 'Okulun eklediği dersler', sub: 'elle eklenen zorunlu ve seçmeli', rows: cu });
    const ot = []; for (const c of S.cards) add(ot, EP.nameOf(S, c.subj), +c.hours, []);
    for (const r of ot) r.grades = [...new Set(S.cards.filter(c => EP.blkKey(S, c.subj, +c.hours) === r.k).map(c => (S.classes.find(x => x.id === c.classId) || {}).grade).filter(g => g != null))].sort((a, b) => a - b);
    if (ot.length) sec.push({ id: 'o', t: 'Diğer dersler', sub: 'ek veya saati değiştirilmiş kartlar', rows: ot });
    return sec;
  }

  function blocksTab() {
    const gm = S.blkMode || 'fixed', autoN = S.cards.filter(c => EP.effCfg(S, c).mode === 'auto').length, used = {}, ov = {};
    for (const c of S.cards) { const k = EP.blkKey(S, c.subj, +c.hours); used[k] = (used[k] || 0) + 1; if (c.bmode) ov[k] = (ov[k] || 0) + 1; }
    const onlyUsed = !!S.ui.bused, secs = blkSections();
    return `<div class="card" style="margin-bottom:12px"><h2>Genel blok kuralı</h2><p class="small muted" style="margin-top:4px">Derse veya sınıfa özel ayar yoksa bu kural geçerlidir. Şu an ${autoN} ders kartı otomatik blokta.</p>
      <div class="row" style="margin-top:10px"><button class="btn ${gm === 'fixed' ? 'pri' : ''}" data-act="blkMode" data-v="fixed">Sabit: her ders tercih edilen bloğuyla</button><button class="btn ${gm === 'auto' ? 'pri' : ''}" data-act="blkMode" data-v="auto">Otomatik: sığmazsa küçük bloklara böl</button></div></div>
      <div class="row" style="margin-bottom:10px;gap:10px"><input id="bQ" placeholder="Ders ara…" style="max-width:260px"><label class="row small" style="gap:6px;cursor:pointer"><input type="checkbox" data-ui="bused" ${onlyUsed ? 'checked' : ''}> Yalnız okulda kullanılan dersler</label></div>
      ${secs.map(sc => {
        const rows = sc.rows.filter(r => !onlyUsed || used[r.k]);
        return `<details class="card scroll" style="margin-bottom:12px" ${sc.id !== 'o' || !secs.some(x => x.id === 'z') ? 'open' : ''}><summary><b>${esc(sc.t)}</b> <span class="small muted">· ${esc(sc.sub)} · ${rows.length} satır</span></summary>
        ${rows.length ? `<table class="tbl" style="margin-top:8px"><thead><tr><th>Ders</th><th class="n">Saat</th><th>Sınıflar</th><th class="n">Kart</th><th>Blok modu ve tipleri</th><th>Sınıfa özel</th></tr></thead><tbody>${rows.map(r => {
          const key = EP.findSubj(S, r.name, false) || EP.findSubj(S, r.name, true);
          return `<tr class="bqi" data-q="${esc(r.name.toLocaleLowerCase('tr'))}"><td>${key ? `<span class="tag ${colorOf(key)}">${esc(SS(key))}</span> ` : ''}${esc(r.name)}</td><td class="n">${r.h}</td><td class="small muted" style="white-space:nowrap">${esc(rngG(r.grades))}</td><td class="n">${used[r.k] || '<span class="muted">–</span>'}</td>
          <td>${blkCtl('g', r.name, r.h, bGet('g', r.name, r.h), EP.blkCfgN(S, r.name, r.h))}</td><td>${ov[r.k] ? `${ov[r.k]} kart <button class="btn sm ghost" data-act="blkReset" data-k="${esc(r.k)}">Ders ayarına döndür</button>` : '<span class="muted small">—</span>'}</td></tr>`;
        }).join('')}</tbody></table>` : '<p class="small muted" style="padding:8px 0">Bu grupta okulda kullanılan ders yok.</p>'}</details>`;
      }).join('')}`;
  }

  function subjList() {
    const used = {}; for (const c of S.cards) used[c.subj] = (used[c.subj] || 0) + 1;
    const keys = [...SK].sort((a, b) => SN(a).localeCompare(SN(b), 'tr'));
    return `<datalist id="brlist">${BRANS.concat([EP.REHB]).map(b => `<option value="${esc(b)}">`).join('')}</datalist>
      <div class="card" style="margin-bottom:12px"><h2>Yeni ders ekle</h2><div class="fields" style="margin-top:10px">
        <label class="f">Ders adı<input id="nsN" placeholder="ör. Matematik Etüdü"></label><label class="f">Kısa ad<input id="nsS" placeholder="otomatik"></label><label class="f">Branş<input id="nsB" list="brlist" placeholder="ör. Matematik"></label></div>
        <button class="btn pri" data-act="subjAdd" style="margin-top:12px">Dersi ekle</button></div>
      <div class="card scroll"><table class="tbl"><thead><tr><th>Ders adı</th><th>Kısa ad</th><th>Branş</th><th>Okutabilecekler</th><th class="n">Kart</th><th></th></tr></thead><tbody>${keys.map(k => {
        const res = getTtkbCourseCached(SN(k), k, SB(k));
        const okCnt = res ? (res.primary.length + res.ttkb.length + res.extra.length) : 0;
        const areaCnt = res ? res.areas.length : 0;
        return `<tr>
        <td><input data-subj="${k}" data-i="0" value="${esc(SN(k))}" style="min-width:210px"></td>
        <td><input data-subj="${k}" data-i="1" value="${esc(SS(k))}" style="width:84px"></td>
        <td><input data-subj="${k}" data-i="2" value="${esc(SB(k))}" list="brlist" style="min-width:175px"></td>
        <td style="white-space:nowrap"><button class="btn sm ghost" data-act="ttkbOpenCourse" data-name="${esc(SN(k))}" data-subj="${esc(k)}" data-br="${esc(SB(k))}" title="Bu dersi okutabilecek öğretmenleri ve TTKB alanlarını gör">${okCnt} öğretmen · ${areaCnt || 1} alan →</button></td>
        <td class="n">${used[k] || 0}</td>
        <td style="text-align:right"><button class="btn sm ghost" data-act="subjDel" data-id="${k}" ${used[k] ? 'disabled title="Kartlarda kullanılıyor"' : ''}>Sil</button></td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function ttkbCourseLookupTab(inAssignments) {
    if (typeof EP.ttkbTeachersForCourse !== 'function') {
      return '<div class="empty">TTKB 9 Sayılı Karar modülü yüklenemedi.</div>';
    }
    const T = EP.typeOf(S);
    const showAllTtkb = Boolean(S.ui.ttkbAllCourses);
    const q = (S.ui.ttkbCourseQ || '').toLocaleLowerCase('tr').trim();
    const L = getLoads();

    // Ders kataloğunu topla: Okuldaki dersler + (seçiliyse) tüm TTKB 9 Sayılı Karar dersleri
    const byNorm = new Map();
    const put = (name, subjKey, branch, source) => {
      const nm = String(name || '').trim();
      if (!nm) return;
      const nk = EP.ttkbNorm(nm);
      if (!nk) return;
      const prev = byNorm.get(nk);
      if (!prev) {
        byNorm.set(nk, { name: nm, subjKey: subjKey || '', branch: branch || '', source });
      } else {
        if (!prev.subjKey && subjKey) prev.subjKey = subjKey;
        if (!prev.branch && branch) prev.branch = branch;
        if (source === 'school') prev.source = 'school';
      }
    };

    for (const k of SK) put(SN(k), k, SB(k), 'school');
    if (T) {
      for (const r of T.z) put(r[0], EP.findSubj(S, r[0], false) || '', EP.branchOf(r[0], T.grades[0], S.school.type), 'catalog');
      for (const r of T.pool) put(r[0], EP.findSubj(S, r[0], false) || '', EP.branchOf(r[0], T.poolGrades[0], S.school.type), 'catalog');
    }
    for (const x of (S.custom || [])) put(x.name, EP.findSubj(S, x.name, false) || '', x.branch || '', 'school');
    if (showAllTtkb && typeof EP.ttkbAllCourses === 'function') {
      for (const nm of EP.ttkbAllCourses()) put(nm, EP.findSubj(S, nm, false) || '', '', 'ttkb');
    }

    const courses = [...byNorm.values()].sort((a, b) => {
      const as = a.source === 'school' ? 0 : a.source === 'catalog' ? 1 : 2;
      const bs = b.source === 'school' ? 0 : b.source === 'catalog' ? 1 : 2;
      return as - bs || a.name.localeCompare(b.name, 'tr');
    });

    const selectedName = S.ui.ttkbCourse || (courses[0] ? courses[0].name : '');
    const cur = courses.find(c => c.name === selectedName) || courses[0] || null;
    const detail = cur ? getTtkbCourseCached(cur.name, cur.subjKey, cur.branch) : null;
    const curCards = cur && cur.subjKey ? S.cards.filter(c => c.subj === cur.subjKey) : [];
    const freeCards = curCards.filter(c => !c.teacherId);

    const renderTeacherRow = (item, badgeHtml, subTxt) => {
      const t = item.teacher;
      const ld = L[t.id] || 0, op = getOpenTot(t);
      const cls = ld > op ? 'err' : ld === op && ld ? 'warn' : 'ok';
      return `<div class="row" style="justify-content:space-between;background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:8px 11px;gap:8px">
        <div style="min-width:0">
          <div class="row" style="gap:6px">
            <b>${esc(t.name)}</b>
            <span class="small muted">· ${esc(t.branch || 'Branş yok')}</span>
            ${badgeHtml}
          </div>
          ${subTxt ? `<div class="small muted" style="margin-top:2px">${esc(subTxt)}</div>` : ''}
        </div>
        <div class="row" style="gap:6px;flex-wrap:nowrap">
          <span class="pill ${cls}">${ld}/${op} sa</span>
          ${freeCards.length ? `<button class="btn sm pri" data-act="ttkbAssignFree" data-id="${freeCards[0].id}" data-t="${t.id}" title="${esc(cName(freeCards[0].classId))} şubesindeki boş derse ata">+ ${esc(cName(freeCards[0].classId))} Ata</button>` : ''}
          <button class="btn sm ghost" data-act="goTAssign" data-id="${t.id}" title="Öğretmenin görevlendirmelerini aç">Görevler →</button>
        </div>
      </div>`;
    };

    const listHtml = courses.map(c => {
      const res = getTtkbCourseCached(c.name, c.subjKey, c.branch);
      const okCnt = res.primary.length + res.ttkb.length + res.extra.length;
      const searchStr = (c.name + ' ' + (c.branch || '') + ' ' + res.areas.map(a => a.area).join(' ')).toLocaleLowerCase('tr');
      const isOn = cur && cur.name === c.name;
      return `<div class="tl ttkb-citem ${isOn ? 'on' : ''}" data-act="ttkbPickCourse" data-name="${esc(c.name)}" data-q="${esc(searchStr)}" ${q && !searchStr.includes(q) ? 'style="display:none"' : ''}>
        <div style="min-width:0">
          <b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.name)}</b>
          <small>${esc(c.branch || (res.areas[0] ? res.areas[0].area : 'TTKB dersi'))}${res.areas.length > 1 ? ` · ${res.areas.length} alan` : ''}</small>
        </div>
        <span class="pill ${okCnt ? 'ok' : ''}">${okCnt} öğr</span>
      </div>`;
    }).join('');

    return `<div class="board board-split md">
      <div>
        <input id="ttkbCourseQ" value="${esc(S.ui.ttkbCourseQ || '')}" placeholder="Ders veya alan ara (${courses.length})…" style="width:100%;min-height:36px;margin-bottom:8px;font-size:13.5px">
        <label class="row small" style="gap:6px;margin-bottom:8px;cursor:pointer"><input type="checkbox" data-ui="ttkbAllCourses" ${showAllTtkb ? 'checked' : ''}> Tüm TTKB 9 Sayılı Karar derslerini dahil et</label>
        <div class="tlist">${listHtml || '<p class="small muted">Listelenecek ders yok.</p>'}</div>
      </div>
      ${cur && detail ? `<div class="card">
        <div class="row" style="justify-content:space-between;align-items:flex-start;margin-bottom:12px;gap:10px">
          <div>
            <h2>${esc(cur.name)}</h2>
            <p class="small muted" style="margin-top:3px">
              Varsayılan branş: <b>${esc(cur.branch || (detail.areas[0] ? detail.areas[0].area : 'Belirtilmemiş'))}</b>
              ${curCards.length ? ` · Okulda <b>${curCards.length} şubede</b> ders kartı var${freeCards.length ? ` (<span style="color:var(--err)">${freeCards.length} boşta</span>)` : ' (tümü atanmış)'}` : ' · Henüz sınıflara eklenmemiş'}
            </p>
          </div>
          ${!inAssignments && curCards.length ? `<button class="btn sm" data-act="goFix" data-go="assignments" data-id="">6. Görevlendirmeleri Aç →</button>` : ''}
        </div>

        <div class="ttkb-box">
          <div class="row" style="justify-content:space-between;gap:8px">
            <b style="font-size:13.5px;color:var(--info)">Resmî TTKB 9 Sayılı Karar — Bu Dersi Okutabilecek Alanlar</b>
            <span class="tag" style="background:var(--paper);color:var(--info)">${detail.areas.length} resmî alan</span>
          </div>
          ${detail.areas.length
            ? `<div class="ttkb-chips">${detail.areas.map(a => `<span class="ttkb-chip">Sıra ${a.no} · ${esc(a.area)}</span>`).join('')}</div>`
            : '<p class="small muted" style="margin-top:6px">Bu ders adı için TTKB 9 Sayılı Karar çizelgesinde doğrudan alan eşleşmesi bulunmadı.</p>'}
          ${detail.special ? `<p class="small" style="margin-top:8px;color:var(--info)"><b>Özel Kural:</b> ${esc(detail.special.note)}</p>` : ''}
        </div>

        <h3 style="margin:14px 0 8px">Okulunuzda Bu Dersi Okutabilecek Öğretmenler</h3>
        ${!S.teachers.length
          ? '<div class="empty">Henüz öğretmen eklenmemiş. 3. Öğretmenler menüsünden öğretmen ekledikçe burada otomatik listelenir.</div>'
          : (detail.primary.length || detail.ttkb.length || detail.extra.length || detail.cert.length)
            ? `<div class="diag" style="gap:8px">
                ${detail.primary.map(it => renderTeacherRow(it, '<span class="tag" style="background:var(--okBg);color:var(--ok)">Ana Branş</span>', it.reason)).join('')}
                ${detail.ttkb.map(it => renderTeacherRow(it, '<span class="tag" style="background:var(--infoBg);color:var(--info)">TTKB Aylık Karşılığı ✓</span>', `TTKB Sıra ${it.areaNo} (${it.areaName}) — "${it.matchedCourse}"`)).join('')}
                ${detail.extra.map(it => renderTeacherRow(it, '<span class="tag" style="background:var(--warnBg);color:var(--warn)">Branş Dışı (Tanımlı)</span>', it.reason)).join('')}
                ${detail.cert.map(it => renderTeacherRow(it, '<span class="tag" style="background:var(--infoBg);color:var(--info)">TTKB Sertifikalı / Tüm Alan</span>', it.reason)).join('')}
              </div>`
            : `<div class="msg warn" style="margin-top:6px"><span class="ic">!</span><div><b>Okulunuzda bu dersin ana branşına veya TTKB 9 Sayılı Karar alanlarına uyan öğretmen bulunamadı.</b><br><span class="small">Yukarıdaki resmî alanlardan bir öğretmen ekleyebilir veya istediğiniz öğretmene serbestçe atama yapabilirsiniz (son karar sizdedir).</span></div><span></span></div>`}

        ${inAssignments && curCards.length ? `<h3 style="margin:16px 0 8px">Bu Dersin Şubelerdeki Atamaları (${curCards.length} şube)</h3>
          <div class="scroll" style="border:1px solid var(--line);border-radius:10px;padding:4px">
            <table class="tbl tbl-compact"><thead><tr><th>Şube</th><th class="n">Saat</th><th>Atanan Öğretmen</th><th>Durum</th></tr></thead><tbody>
              ${curCards.slice().sort((a, b) => cName(a.classId).localeCompare(cName(b.classId), 'tr')).map(cd => `<tr>
                <td style="white-space:nowrap"><b>${esc(cName(cd.classId))}</b></td>
                <td class="n">${cd.hours} sa</td>
                <td><select data-card="${cd.id}" data-f="teacherId"${tLazyAttr(cd)} style="width:100%;max-width:260px" aria-label="Öğretmen">${tOptions(cd)}</select></td>
                <td>${modeTag(cd)}</td>
              </tr>`).join('')}
            </tbody></table>
          </div>` : ''}

        <p class="small muted" style="margin-top:12px">Not: Bu ekran <b>TTKB 9 Sayılı Karar</b> rehberliği sunar; isterseniz bu listede yer almayan bir öğretmeni de açılır listeden dilediğiniz gibi atayabilirsiniz.</p>
      </div>` : '<div class="empty">Görüntülenecek ders bulunamadı.</div>'}
    </div>`;
  }

  function vHavuz() {
    const T = EP.typeOf(S), tab = S.ui.htab || 'z';
    const tabs = `<div class="tabs" style="margin-bottom:14px;display:inline-flex">${[['z', 'Zorunlu dersler'], ['s', 'Seçmeli ders havuzu'], ['b', 'Ders blokları'], ['o', 'Okulun ders listesi'], ['t', 'Dersi Okutabilecekler (TTKB)']].map(x => `<button data-act="htab" data-v="${x[0]}" class="${tab === x[0] ? 'on' : ''}">${x[1]}</button>`).join('')}</div>`;
    const head = H('Dersler ve Bloklar', T ? `${esc(T.ad)} haftalık ders çizelgesi, blok yapısı ve TTKB 9 Sayılı Karar ders-öğretmen eşleştirmesi. Kaynak: <a href="${T.src}" target="_blank" rel="noopener">${esc(T.kaynak)}</a>.` : 'Okul türü seçilmedi; Okul Ayarları adımından seçin veya kendi derslerinizi ekleyin.');
    if (tab === 't') return head + tabs + ttkbCourseLookupTab();
    if (tab === 'o') return head + tabs + subjList();
    if (tab === 'b') return head + tabs + blocksTab();
    if (!T) return head + tabs + '<div class="empty">Bu sekme için Okul Ayarları ekranından okul türü seçin.</div>';
    const ttkbLinkBtn = (name, br) => {
      if (typeof EP.ttkbTeachersForCourse !== 'function') return '';
      const k = EP.findSubj(S, name, false) || '';
      const res = getTtkbCourseCached(name, k, br);
      const okCnt = res.primary.length + res.ttkb.length + res.extra.length;
      return ` <button class="tlink small" style="font-weight:500;color:var(--info);margin-left:4px" data-act="ttkbOpenCourse" data-name="${esc(name)}" data-subj="${esc(k)}" data-br="${esc(br)}" title="Bu dersi okutabilecek öğretmenleri ve resmî TTKB alanlarını incele">(${okCnt} öğr)</button>`;
    };
    if (tab === 'z') {
      const G = T.grades, zt = G.map((g, i) => T.z.reduce((a, r) => a + (r[0] === 'Serbest Etkinlikler' ? 0 : r[1][i]), 0));
      return head + tabs + `<div class="card scroll"><table class="tbl"><thead><tr><th>Zorunlu ders</th><th>Varsayılan branş</th>${G.map(g => `<th class="n">${EP.gradeLabel(g)}</th>`).join('')}</tr></thead><tbody>
        ${T.z.map(r => { const fg = G.find((g, i) => r[1][i] > 0); const br = EP.branchOf(r[0], fg != null ? fg : G[0], S.school.type); return `<tr><td>${esc(r[0])}</td><td class="small muted">${esc(br)}${ttkbLinkBtn(r[0], br)}</td>${r[1].map(h => `<td class="n" style="color:${h ? 'inherit' : 'var(--line)'}">${h || '–'}</td>`).join('')}</tr>`; }).join('')}
        <tr><td><b>Zorunlu ders toplamı</b></td><td></td>${zt.map(v => `<td class="n"><b>${v}</b></td>`).join('')}</tr>
        <tr><td><b>Seçmeli ders saati</b></td><td></td>${T.sec.map(v => `<td class="n"><b>${v || '–'}</b></td>`).join('')}</tr>
        <tr><td><b>Toplam ders saati</b></td><td></td>${T.total.map(v => `<td class="n"><b>${v}</b></td>`).join('')}</tr></tbody></table></div>` + customList('zorunlu') + customForm('zorunlu');
    }
    const PG = T.poolGrades;
    return head + tabs + (T.poolNote ? '<div class="msg warn" style="margin-bottom:12px"><span class="ic">!</span><div>Bu türün seçmeli saat seçenekleri Anadolu Lisesi çizelgesinden uyarlanmıştır; kullanmadan önce kaynağa bakın.</div><span></span></div>' : '') +
      `<p class="small muted" style="margin-bottom:10px">Seçmeli saat sınırı: ${PG.map(g => `${EP.gradeLabel(g)} ${EP.secLimit(T, g)}`).join(', ')}.</p>` +
      T.groups.map(gk => {
        const rows = T.pool.filter(r => r[1] === gk); if (!rows.length) return '';
        return `<div class="card scroll" style="margin-bottom:12px"><h3 style="margin-bottom:6px">${EP.GRP[gk]}</h3><table class="tbl"><thead><tr><th>Ders</th><th>Varsayılan branş</th>${PG.map(g => `<th class="n">${EP.gradeLabel(g)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => { const br = EP.branchOf(r[0], PG[0], S.school.type); return `<tr><td>${esc(r[0])} <span class="muted">(${r[2]})</span></td><td class="small muted">${esc(br)}${ttkbLinkBtn(r[0], br)}</td>${r[3].split('|').map(o => `<td class="n" style="color:${o ? 'inherit' : 'var(--line)'}">${o ? o.split('/').join(' / ') : '–'}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`;
      }).join('') + customList('secmeli') + customForm('secmeli');
  }

  /* 5. Ders Görevlendirmeleri (Sınıf Bazında · Öğretmen Bazında + Havuzlar · Tüm Kartlar) */
  function classPanel(c, T) {
    const st = EP.clsStat(S, c), cards = S.cards.filter(x => x.classId === c.id);
    const z = cards.filter(x => x.kind === 'zorunlu'), s = cards.filter(x => x.kind === 'secmeli'), e = cards.filter(x => x.kind === 'ek');
    const zCatalog = EP.zFor(S, T, c.grade);
    const missingZ = zCatalog.filter(item => {
      const so = c.grade >= 1 && c.grade <= 4 && EP.SO_SET.has(item.name);
      const k = EP.findSubj(S, item.name, so) || EP.trSlug(item.name) + (so ? '_SO' : '');
      return !EP.findClassSubjCard(S, c.id, k);
    });
    const pool = EP.poolFor(S, T, c.grade);
    const showAdv = Boolean(S.ui.showAdvCards) || cards.some(x => x.coTeacherId || x.syncGroup);
    const pill = (l, v, okv) => `<span class="pill ${okv === undefined ? '' : okv ? 'ok' : 'warn'}">${l}: ${v}</span>`;
    const tbl = (rows, empty) => rows.length ? `<div class="scroll"><table class="tbl tbl-compact">${TH_CARD(false, showAdv)}<tbody>${rows.map(x => cardRow(x, false, showAdv)).join('')}</tbody></table></div>` : `<p class="small muted" style="padding:6px 0">${empty}</p>`;
    const subjOpts = [...SK].sort((a, b) => SN(a).localeCompare(SN(b), 'tr')).map(k => {
      const ex = EP.findClassSubjCard(S, c.id, k);
      return `<option value="${k}" ${ex ? 'disabled' : ''}>${esc(SN(k))} · ${esc(SB(k))}${ex ? ' (Bu sınıfta zaten atanmış)' : ''}</option>`;
    }).join('');
    return `<div class="card"><div class="row" style="justify-content:space-between"><div><h2>${esc(c.name)}</h2><p class="small muted" style="margin-top:4px">${EP.gradeLabel(c.grade)} · ${T ? esc(T.ad) : 'okul türü yok'} · Aynı sınıfa aynı ders iki kez atanamaz</p></div>
      <div class="row">${pill('Toplam', st.tot + (st.tg ? '/' + st.tg : ''), st.tg ? st.tot === st.tg : undefined)}${pill('Zorunlu', st.z)}${st.lim ? pill('Seçmeli', st.s + '/' + st.lim, st.s === st.lim) : ''}${st.e ? pill('Ek', st.e) : ''}</div></div>
      <div class="row" style="margin:12px 0;justify-content:space-between">
        <div class="row">
          <button class="btn sm ${missingZ.length ? 'pri' : ''}" data-act="tplMissing" data-id="${c.id}">Eksik zorunlu dersleri ekle${missingZ.length ? ` (${missingZ.length})` : ''}</button>
          ${st.lim > st.s ? `<button class="btn sm pri" data-act="autoSecClass" data-id="${c.id}">Eksik seçmelileri otomatik dağıt (${st.lim - st.s} sa)</button>` : ''}
          ${s.length ? `<button class="btn sm" data-act="copySec" data-id="${c.id}">Seçmelileri ${EP.gradeLabel(c.grade)} diğer şubelerine kopyala</button><button class="btn sm ghost" data-act="clearSec" data-id="${c.id}">Seçmelileri temizle</button>` : ''}
        </div>
        <label class="row small" style="gap:6px;cursor:pointer" title="Bölünmüş atölye dersleri için 2. eş öğretmen ve ortak seçmeli blok grubu sütununu göster"><input type="checkbox" data-ui="showAdvCards" ${showAdv ? 'checked' : ''}> Eş Öğretmen / Ortak Blok</label>
      </div>
      <h3>Sınıftaki zorunlu dersler (${z.length})</h3>${tbl(z, 'Zorunlu ders yok. Aşağıdaki zorunlu dersler havuzundan tek tek veya “Eksik zorunlu dersleri ekle” ile toplu ekleyebilirsiniz.')}
      <h3 style="margin-top:14px">Seçmeli dersler${st.lim ? ` · ${st.s}/${st.lim} saat` : ''}</h3>
      ${st.lim ? `<div class="bar" style="margin:6px 0 8px"><i style="width:${Math.min(100, Math.round(100 * st.s / st.lim))}%;background:${st.s > st.lim ? 'var(--err)' : st.s === st.lim ? 'var(--ok)' : 'var(--warn)'}"></i></div>` : ''}
      ${tbl(s, st.lim ? 'Aşağıdaki havuzdan seçmeli ders ekleyin.' : 'Bu sınıf düzeyinde çizelgede seçmeli ders saati yok.')}
      ${e.length ? `<h3 style="margin-top:14px">Ek ve branş dışı dersler</h3>${tbl(e, '')}` : ''}</div>

      ${zCatalog.length ? `<div class="card"><h2>Zorunlu dersler havuzu · ${EP.gradeLabel(c.grade)}</h2>
        <p class="small muted" style="margin:4px 0 12px">${c.name} şubesine ait tüm zorunlu dersleri burada görebilir, tek tıkla ekleyebilir veya çıkarabilirsiniz. Zaten ekli olan ders ikinci kez eklenemez.</p>
        <div class="grid2">${zCatalog.map(item => {
          const so = c.grade >= 1 && c.grade <= 4 && EP.SO_SET.has(item.name);
          const k = EP.findSubj(S, item.name, so) || EP.trSlug(item.name) + (so ? '_SO' : '');
          const cur = EP.findClassSubjCard(S, c.id, k);
          const tch = cur && cur.teacherId ? S.teachers.find(x => x.id === cur.teacherId) : null;
          const br = S.subjects[k] ? SB(k) : EP.branchOf(item.name, c.grade, S.school.type);
          return `<div class="pool-row ${cur ? 'mine' : ''}">
            <div style="min-width:0">
              <div style="font-weight:600">${esc(item.name)} <span class="muted small">· ${item.hours} sa</span></div>
              <div class="small muted">${esc(br)}${cur ? (tch ? ' · Atalı: ' + esc(tShort(tch)) : ' · Öğretmensiz') : ' · Henüz eklenmedi'}</div>
            </div>
            <div class="row" style="gap:4px;flex-wrap:nowrap">
              ${cur
                ? `<span class="pill ok">✓ Eklendi</span><button class="btn sm ghost" data-act="delCard" data-id="${cur.id}" title="Sınıftan kaldır">×</button>`
                : `<button class="btn sm pri" data-act="zorOneAdd" data-id="${c.id}" data-n="${esc(item.name)}" data-h="${item.hours}">+ Ekle (${item.hours} sa)</button>`}
            </div>
          </div>`;
        }).join('')}</div></div>` : ''}

      ${pool.length ? `<div class="card"><h2>Seçmeli ders havuzu · ${EP.gradeLabel(c.grade)}</h2>
        <p class="small muted" style="margin:4px 0 12px">Saat düğmesine basınca ders eklenir.${T.groupRule ? ' Ortaokulda üç gruptan en az birer ders seçilmesi önerilir.' : ''}</p>
        <div class="grid2">${[...T.groups, 'OZEL'].map(gk => {
          const items = pool.filter(p => p.grp === gk); if (!items.length) return '';
          const pk = p => EP.findSubj(S, p.name, false) || EP.trSlug(p.name);
          const n = items.filter(p => { const fc = EP.findClassSubjCard(S, c.id, pk(p)); return fc && fc.kind === 'secmeli'; }).length;
          return `<div><h3 style="margin-bottom:8px">${EP.GRP[gk]} ${T.groupRule && gk !== 'OZEL' ? `<span class="tag" style="background:var(--${n ? 'okBg' : 'warnBg'});color:var(--${n ? 'ok' : 'warn'})">${n ? n + ' seçili' : 'seçilmedi'}</span>` : ''}</h3>
            <div class="diag" style="gap:6px">${items.map(p => {
              const k = pk(p), cur = EP.findClassSubjCard(S, c.id, k), isOtherKind = cur && cur.kind !== 'secmeli';
              return `<div class="row" style="justify-content:space-between;padding:6px 10px;border:1px solid ${cur ? 'var(--ok)' : 'var(--line)'};border-radius:9px;background:${cur ? 'var(--okBg)' : 'var(--paper)'}"><span style="font-size:13.5px">${esc(p.name)} <span class="muted small">(${p.times})${isOtherKind ? ' · Zorunlu ekli' : ''}</span></span>
                <span class="row" style="gap:4px">${isOtherKind ? '<span class="pill">Zaten ekli</span>' : p.opts.map(o => `<button class="btn sm ${cur && +cur.hours === o ? 'pri' : ''}" data-act="secAdd" data-id="${c.id}" data-n="${esc(p.name)}" data-h="${o}">${o} sa</button>`).join('') + (cur ? `<button class="btn sm ghost" data-act="delCard" data-id="${cur.id}">×</button>` : '')}</span></div>`;
            }).join('')}</div></div>`;
        }).join('')}</div></div>` : ''}

      <div class="card"><h2>Manuel ders ekle (Zorunlu / Seçmeli / Ek)</h2>
        <p class="small muted" style="margin:4px 0 10px">Listeden bir ders seçebilir veya yeni ders adı yazarak <b>zorunlu</b>, <b>seçmeli</b> ya da <b>ek</b> ders olarak bu sınıfa manuel ekleyebilirsiniz. Bu sınıfa zaten atanmış dersler tekrar eklenemez.</p>
        <div class="fields" style="margin-top:10px">
          <label class="f">Ders türü<select id="ekKind"><option value="zorunlu" selected>Zorunlu ders</option><option value="secmeli">Seçmeli ders</option><option value="ek">Ek / Branş dışı ders</option></select></label>
          <label class="f">Ders<select id="ekS"><option value="__new">— Yeni ders adı yaz —</option>${subjOpts}</select></label>
          <label class="f">Yeni ders adı<input id="ekN" placeholder="ör. Matematik Etüdü veya Değerler"></label>
          <label class="f">Branşı<input id="ekB" list="brlist2" placeholder="ör. Matematik"></label>
          <label class="f">Haftalık saat<input type="number" id="ekH" value="2" min="1" max="12"></label>
          <label class="f">Öğretmen<select id="ekT"><option value="">Otomatik (kurala göre)</option>${S.teachers.map(t => `<option value="${t.id}">${esc(t.name)} · ${esc(t.branch || '')}</option>`).join('')}</select></label>
        </div>
        <datalist id="brlist2">${BRANS.map(b => `<option value="${esc(b)}">`).join('')}</datalist>
        <button class="btn pri" data-act="ekAdd" data-id="${c.id}" style="margin-top:12px">Dersi sınıfa ekle</button></div>`;
  }

  function teacherPoolSection(t) {
    const T = EP.typeOf(S);
    const clsFilter = S.ui.tpCls || '';
    const onlyBranch = Boolean(S.ui.tpOnlyBranch);
    const hideOther = Boolean(S.ui.tpHideOther);
    const q = (S.ui.tpQ || '').toLocaleLowerCase('tr').trim();
    const targetClasses = clsFilter ? S.classes.filter(c => c.id === clsFilter) : S.classes;
    const extraSet = new Set(t.extra || []);

    const matchInfo = (subjKey, courseName, branchName) => {
      if (branchName === EP.REHB) return { kind: 'brans', rank: 0, tip: 'Rehberlik' };
      if (t.branch && branchName === t.branch) return { kind: 'brans', rank: 0, tip: 'Ana branş' };
      if (typeof EP.ttkbCheckCourse === 'function') {
        const chk = EP.ttkbCheckCourse(t.branch, courseName, branchName);
        if (chk && chk.eligible) {
          if (chk.kind === 'ttkb' || chk.kind === 'direct') return { kind: 'ttkb', rank: 1, tip: chk.reason || 'TTKB 9 Sayılı Karar aylık karşılığı' };
          if (chk.kind === 'all_cert' || chk.kind === 'all_any') return { kind: 'ttkb_cert', rank: 3, tip: chk.reason || 'TTKB Özel Kural' };
        }
      }
      if (subjKey && extraSet.has(subjKey)) return { kind: 'ek', rank: 2, tip: 'Elle tanımlı branş dışı' };
      return { kind: '', rank: 4, tip: '' };
    };

    const zorItems = [];
    const secItems = [];

    for (const c of targetClasses) {
      const seenZ = new Set();
      const seenS = new Set();

      // 1) Mevcut sınıf kartları (Zorunlu & Seçmeli)
      for (const cd of S.cards.filter(x => x.classId === c.id)) {
        const nm = SN(cd.subj), br = SB(cd.subj);
        const mi = matchInfo(cd.subj, nm, br);
        const item = {
          classId: c.id, className: c.name, grade: c.grade,
          subj: cd.subj, name: nm, short: SS(cd.subj), branch: br,
          hours: +cd.hours || 1, kind: cd.kind || 'zorunlu',
          card: cd, match: Boolean(mi.kind), matchKind: mi.kind, matchRank: mi.rank, matchTip: mi.tip, fromCatalog: false
        };
        if (cd.kind === 'secmeli') {
          seenS.add(cd.subj); seenS.add(nm.toLocaleLowerCase('tr'));
          secItems.push(item);
        } else {
          seenZ.add(cd.subj); seenZ.add(nm.toLocaleLowerCase('tr'));
          zorItems.push(item);
        }
      }

      // 2) Müfredatta olup henüz sınıfa eklenmemiş zorunlu dersler
      for (const z of EP.zFor(S, T, c.grade)) {
        const so = c.grade >= 1 && c.grade <= 4 && EP.SO_SET.has(z.name);
        const k = EP.findSubj(S, z.name, so) || EP.trSlug(z.name) + (so ? '_SO' : '');
        if (seenZ.has(k) || seenZ.has(z.name.toLocaleLowerCase('tr')) || EP.findClassSubjCard(S, c.id, k)) continue;
        const br = S.subjects[k] ? SB(k) : EP.branchOf(z.name, c.grade, S.school.type);
        const mi = matchInfo(k, z.name, br);
        zorItems.push({
          classId: c.id, className: c.name, grade: c.grade,
          subj: k, name: z.name, short: S.subjects[k] ? SS(k) : EP.autoShort(z.name), branch: br,
          hours: z.hours, kind: 'zorunlu',
          card: null, match: Boolean(mi.kind), matchKind: mi.kind, matchRank: mi.rank, matchTip: mi.tip, fromCatalog: true
        });
      }

      // 3) Müfredatta olup henüz sınıfa eklenmemiş seçmeli havuz dersleri
      const secLim = EP.secLimit(T, c.grade);
      if (secLim > 0 || clsFilter) {
        for (const p of EP.poolFor(S, T, c.grade)) {
          const k = EP.findSubj(S, p.name, false) || EP.trSlug(p.name);
          if (seenS.has(k) || seenS.has(p.name.toLocaleLowerCase('tr')) || EP.findClassSubjCard(S, c.id, k)) continue;
          const br = S.subjects[k] ? SB(k) : EP.branchOf(p.name, c.grade, S.school.type);
          const mi = matchInfo(k, p.name, br);
          const match = Boolean(mi.kind);
          // Tüm sınıflar seçiliyse seçmeli katalogdan branş/TTKB uygunlarını göster, tek sınıf seçiliyse hepsini göster
          if (!clsFilter && !match && !q) continue;
          secItems.push({
            classId: c.id, className: c.name, grade: c.grade,
            subj: k, name: p.name, short: S.subjects[k] ? SS(k) : EP.autoShort(p.name), branch: br,
            hours: p.opts[0] || 2, kind: 'secmeli',
            card: null, match, matchKind: mi.kind, matchRank: mi.rank, matchTip: mi.tip, fromCatalog: true
          });
        }
      }
    }

    const filterAndSort = items => items.filter(it => {
      if (onlyBranch && !it.match) return false;
      const owner = it.card && it.card.teacherId ? it.card.teacherId : '';
      if (hideOther && owner && owner !== t.id) return false;
      if (q) {
        const hay = (it.className + ' ' + it.name + ' ' + it.short + ' ' + it.branch).toLocaleLowerCase('tr');
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      const aMine = a.card && a.card.teacherId === t.id ? 0 : 1;
      const bMine = b.card && b.card.teacherId === t.id ? 0 : 1;
      const aFree = !a.card || !a.card.teacherId ? 0 : 1;
      const bFree = !b.card || !b.card.teacherId ? 0 : 1;
      return aMine - bMine || a.matchRank - b.matchRank || aFree - bFree || a.className.localeCompare(b.className, 'tr') || a.name.localeCompare(b.name, 'tr');
    });

    const zList = filterAndSort(zorItems);
    const sList = filterAndSort(secItems);

    const renderPoolRow = it => {
      const ownerId = it.card && it.card.teacherId ? it.card.teacherId : '';
      const isMine = ownerId === t.id;
      const isOther = Boolean(ownerId && ownerId !== t.id);
      const otherT = isOther ? S.teachers.find(x => x.id === ownerId) : null;
      const rowCls = isMine ? 'mine' : isOther ? 'other' : '';
      const searchStr = (it.className + ' ' + it.name + ' ' + it.short + ' ' + it.branch).toLocaleLowerCase('tr');
      const matchBadge = it.matchKind === 'brans' ? ' <span class="tag" style="background:var(--okBg);color:var(--ok)">Branş</span>'
        : it.matchKind === 'ttkb' ? ` <span class="tag" style="background:var(--infoBg);color:var(--info)" title="${esc(it.matchTip)}">TTKB Uygun ✓</span>`
        : it.matchKind === 'ttkb_cert' ? ` <span class="tag" style="background:var(--infoBg);color:var(--info)" title="${esc(it.matchTip)}">TTKB Sertifikalı</span>`
        : it.matchKind === 'ek' ? ' <span class="tag" style="background:var(--warnBg);color:var(--warn)">Tanımlı</span>'
        : '';
      return `<div class="pool-row tpool-row ${rowCls}" data-q="${esc(searchStr)}">
        <label class="pool-lbl">
          <input type="checkbox" data-tpool="1" data-tid="${t.id}" data-cid="${it.classId}" data-subj="${esc(it.subj)}" data-name="${esc(it.name)}" data-h="${it.hours}" data-kind="${it.kind}" data-card-id="${it.card ? it.card.id : ''}" ${isMine ? 'checked' : ''} ${isOther ? 'disabled' : ''}>
          <span class="pool-cls">${esc(it.className)}</span>
          <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
            <b>${esc(it.name)}</b> <span class="small muted">· ${it.hours} sa</span>
            ${matchBadge}
            ${it.fromCatalog ? ' <span class="tag" style="background:var(--soft);color:var(--mute)">Sınıfa yeni eklenir</span>' : ''}
          </span>
        </label>
        <div class="row" style="gap:4px;flex-wrap:nowrap">
          ${isMine ? '<span class="pill ok">Atandı</span>'
            : isOther ? `<span class="small muted">${esc(tShort(otherT))}</span><button class="btn sm" data-act="takeOverCard" data-id="${it.card.id}" data-t="${t.id}" title="Diğer öğretmenden bu öğretmene aktar">Devral ⇄</button>`
            : '<span class="small muted">Boşta</span>'}
        </div>
      </div>`;
    };

    return `<div class="card" style="margin-top:16px;background:var(--soft);border:0;padding:16px">
      <div class="row" style="justify-content:space-between;margin-bottom:10px">
        <div>
          <h2>Ders Havuzlarından Tik Atarak Öğretmene Ata</h2>
          <p class="small muted" style="margin-top:3px">Ana branş (<span style="color:var(--ok);font-weight:600">Branş</span>) ve TTKB 9 Sayılı Karar aylık karşılığı (<span style="color:var(--info);font-weight:600">TTKB Uygun ✓</span>) dersler üstte listelenir. Kutucuğa tik attığınızda ders <b>${esc(t.name)}</b> üzerine atanır; dilerseniz TTKB dışındaki dersleri de serbestçe işaretleyebilirsiniz.</p>
        </div>
      </div>
      <div class="row" style="margin-bottom:12px;gap:10px">
        <select data-ui="tpCls" style="max-width:190px"><option value="">Tüm sınıflar (${S.classes.length})</option>${S.classes.map(c => `<option value="${c.id}" ${clsFilter === c.id ? 'selected' : ''}>${esc(c.name)} (${EP.gradeLabel(c.grade)})</option>`).join('')}</select>
        <input id="tpQ" value="${esc(S.ui.tpQ || '')}" placeholder="Ders, sınıf veya branş ara…" style="max-width:240px">
        <label class="row small" style="gap:6px;cursor:pointer"><input type="checkbox" data-ui="tpOnlyBranch" ${onlyBranch ? 'checked' : ''}> Sadece branş / TTKB'ye uygun</label>
        <label class="row small" style="gap:6px;cursor:pointer"><input type="checkbox" data-ui="tpHideOther" ${hideOther ? 'checked' : ''}> Başka öğretmendekileri gizle</label>
      </div>
      <div class="grid2">
        <div class="card" style="padding:12px 14px">
          <div class="row" style="justify-content:space-between;margin-bottom:8px">
            <h3>Zorunlu Dersler Havuzu</h3>
            <span class="pill">${zList.length} ders</span>
          </div>
          <div class="pool-box">${zList.length ? zList.map(renderPoolRow).join('') : '<p class="small muted">Filtreye uyan zorunlu ders yok.</p>'}</div>
        </div>
        <div class="card" style="padding:12px 14px">
          <div class="row" style="justify-content:space-between;margin-bottom:8px">
            <h3>Seçmeli Dersler Havuzu</h3>
            <span class="pill">${sList.length} ders</span>
          </div>
          <p class="small muted" style="margin-bottom:8px">${clsFilter ? 'Seçilen sınıfın tüm MEB seçmeli havuzu listelenir.' : 'Mevcut seçmeli dersler + öğretmenin ana branşına ve TTKB 9 Sayılı Karar listesine uyan seçmeli havuz dersleri gösterilir; tümünü görmek için yukarıdan bir sınıf seçin.'}</p>
          <div class="pool-box">${sList.length ? sList.map(renderPoolRow).join('') : '<p class="small muted">Filtreye uyan seçmeli ders yok.</p>'}</div>
        </div>
      </div>
    </div>`;
  }

  function vKartBody() {
    const cf = S.ui.cf, tf = S.ui.tf, only = S.ui.only, kf = S.ui.kf || '';
    const rows = S.cards.filter(c => (!cf || c.classId === cf) && (!tf || c.teacherId === tf) && (!only || !c.teacherId) && (!kf || (kf === 'dis' ? ['dis', 'ek'].includes(EP.tMode(S, c)) : kf === 'ttkb' ? ['ttkb', 'ttkb_cert'].includes(EP.tMode(S, c)) : c.kind === kf)));
    const tot = S.cards.reduce((a, c) => a + (+c.hours || 0), 0);
    const nb = S.cards.reduce((a, c) => a + EP.parsePat(c.pattern, c.hours).length, 0);
    const ttkbCnt = S.cards.filter(c => ['ttkb', 'ttkb_cert'].includes(EP.tMode(S, c))).length;
    const dis = S.cards.filter(c => ['dis', 'ek'].includes(EP.tMode(S, c))).length;
    return `<div class="kpis">
      <div class="kpi"><small>Kart</small><b>${S.cards.length}</b></div>
      <div class="kpi"><small>Toplam saat</small><b>${tot}</b></div>
      <div class="kpi"><small>Yerleşecek blok</small><b>${nb}</b></div>
      <div class="kpi"><small>Öğretmensiz</small><b style="color:${S.cards.some(c => !c.teacherId) ? 'var(--err)' : 'inherit'}">${S.cards.filter(c => !c.teacherId).length}</b></div>
      <div class="kpi"><small>TTKB aylık karşılığı</small><b style="color:${ttkbCnt ? 'var(--info)' : 'inherit'}">${ttkbCnt}</b></div>
      <div class="kpi"><small>TTKB / branş dışı</small><b>${dis}</b></div></div>
      <div class="row" style="margin-bottom:12px">
        <select data-ui="cf"><option value="">Tüm sınıflar</option>${S.classes.map(c => `<option value="${c.id}" ${cf === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <select data-ui="tf"><option value="">Tüm öğretmenler</option>${S.teachers.map(t => `<option value="${t.id}" ${tf === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
        <select data-ui="kf"><option value="">Tüm türler</option><option value="zorunlu" ${kf === 'zorunlu' ? 'selected' : ''}>Zorunlu</option><option value="secmeli" ${kf === 'secmeli' ? 'selected' : ''}>Seçmeli</option><option value="ek" ${kf === 'ek' ? 'selected' : ''}>Ek</option><option value="ttkb" ${kf === 'ttkb' ? 'selected' : ''}>TTKB aylık karşılığı atananlar</option><option value="dis" ${kf === 'dis' ? 'selected' : ''}>TTKB / branş dışı atananlar</option></select>
        <label class="row small" style="gap:6px"><input type="checkbox" data-ui="only" ${only ? 'checked' : ''}> Sadece öğretmensizler</label>
        <label class="row small" style="gap:6px;margin-left:auto"><input type="checkbox" data-ui="showAdvCards" ${S.ui.showAdvCards ? 'checked' : ''}> Eş Öğretmen / Ortak Blok</label></div>
      ${rows.length ? `<div class="card scroll" style="padding:6px"><table class="tbl tbl-compact">${TH_CARD(true, Boolean(S.ui.showAdvCards) || rows.some(x => x.coTeacherId || x.syncGroup))}<tbody>${rows.map(c => cardRow(c, true, Boolean(S.ui.showAdvCards) || rows.some(x => x.coTeacherId || x.syncGroup))).join('')}</tbody></table></div>` : '<div class="empty">Gösterilecek ders kartı yok.</div>'}`;
  }

  function vEksikBostaBody() {
    const gaps = getClassGaps();
    const {
      rows, unassignedCount, unassignedHours,
      missingZorCount, missingZorHours,
      missingSecClasses, missingSecHours, gapClassCount
    } = gaps;
    const showAll = Boolean(S.ui.eksikAll);
    const clsFilter = S.ui.eksikCls || '';
    const shownRows = rows.filter(r => (!clsFilter || r.cls.id === clsFilter) && (showAll || clsFilter || r.hasGap));
    const hasAnyGap = unassignedCount > 0 || missingZorCount > 0 || missingSecHours > 0;

    return `<div class="kpis">
      <div class="kpi"><small>Eksiği / Boştası Olan Şube</small><b style="color:${gapClassCount ? 'var(--warn)' : 'var(--ok)'}">${gapClassCount} / ${S.classes.length}</b><span>${gapClassCount ? 'şubede işlem bekliyor' : 'tüm şubeler hazır'}</span></div>
      <div class="kpi"><small>Öğretmensiz (Boşta) Ders</small><b style="color:${unassignedCount ? 'var(--err)' : 'var(--ok)'}">${unassignedCount}</b><span>${unassignedHours} saat boşta</span></div>
      <div class="kpi"><small>Eklenmemiş Zorunlu Ders</small><b style="color:${missingZorCount ? 'var(--warn)' : 'var(--ok)'}">${missingZorCount}</b><span>${missingZorHours} saat eksik</span></div>
      <div class="kpi"><small>Eksik Seçmeli Saati</small><b style="color:${missingSecHours ? 'var(--warn)' : 'var(--ok)'}">${missingSecHours} sa</b><span>${missingSecClasses} şubede eksik</span></div>
    </div>

    <div class="card" style="margin-bottom:14px">
      <div class="row" style="justify-content:space-between;align-items:center;gap:10px">
        <div>
          <h2>Kolay Atama — Eksiklikleri Tek Tıkla Gider</h2>
          <p class="small muted" style="margin-top:2px">Eksik zorunlu ve seçmeli dersleri sınıflara dağıtın, ardından boştaki derslere uygun öğretmenleri otomatik atayın. Hızlı deneme için tümünü tek tıkla tamamlayabilirsiniz.</p>
        </div>
        <div class="row" style="gap:8px">
          ${hasAnyGap ? '<button class="btn pri" data-act="fixAllClassGaps">Tüm Eksiklikleri Gider (Zorunlu + Seçmeli + Öğretmen)</button>' : ''}
          ${missingZorCount ? `<button class="btn" data-act="addAllMissingZor">Eksik Zorunluları Ekle (${missingZorCount})</button>` : ''}
          ${missingSecHours ? `<button class="btn" data-act="autoFillAllSec">Eksik Seçmelileri Otomatik Dağıt (${missingSecHours} sa)</button>` : ''}
          ${unassignedCount ? `<button class="btn" data-act="autoAssign">Boştaki Derslere Öğretmen Ata (${unassignedCount})</button>` : ''}
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:14px">
      <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:12px;gap:10px">
        <div>
          <h2>Sınıf Bazında Eksik ve Boşta Dersler</h2>
          <p class="small muted" style="margin-top:2px">Her şubenin eklenmemiş zorunlu derslerini, eksik seçmeli saatlerini ve öğretmensiz derslerini ayrı ayrı görüp doğrudan buradan tamamlayın.</p>
        </div>
        <div class="row" style="gap:10px">
          <select data-ui="eksikCls" style="max-width:190px"><option value="">Tüm şubeler (${rows.length})</option>${rows.map(r => `<option value="${r.cls.id}" ${clsFilter === r.cls.id ? 'selected' : ''}>${esc(r.cls.name)}${r.hasGap ? ' (eksik/boşta)' : ' ✓'}</option>`).join('')}</select>
          <label class="row small" style="gap:6px;cursor:pointer"><input type="checkbox" data-ui="eksikAll" ${showAll ? 'checked' : ''}> Tamamlanan şubeleri de göster</label>
        </div>
      </div>
      ${!S.classes.length ? '<div class="empty">Henüz şube eklenmemiş. Önce Okul Ayarları → Sınıflar ve Şubeler adımından şube ekleyin.</div>'
        : !shownRows.length ? '<div class="msg ok"><span class="ic">✓</span><div><b>Harika!</b> Tüm şubelerin zorunlu ve seçmeli dersleri ekli ve bütün derslerin öğretmenleri atanmış.</div><span></span></div>'
        : `<div class="diag" style="gap:12px">${shownRows.map(r => {
          const c = r.cls, st = r.stat;
          return `<div class="card" style="background:var(--soft);border:1px solid ${r.hasGap ? 'var(--line)' : 'var(--ok)'};padding:14px">
            <div class="row" style="justify-content:space-between;align-items:center;gap:10px">
              <div class="row" style="gap:8px;align-items:center">
                <b style="font-size:15.5px">${esc(c.name)}</b>
                <span class="small muted">${EP.gradeLabel(c.grade)} · Toplam ${st.tot}${st.tg ? '/' + st.tg : ''} sa</span>
                ${r.unassigned.length ? `<span class="pill err">${r.unassigned.length} öğretmensiz (${r.unassignedHours} sa)</span>` : ''}
                ${r.missingZor.length ? `<span class="pill warn">${r.missingZor.length} zorunlu eksik (${r.missingZorHours} sa)</span>` : ''}
                ${r.missingSecDiff > 0 ? `<span class="pill warn">${r.missingSecDiff} sa seçmeli eksik (${r.missingSecHave}/${r.missingSecNeed})</span>` : ''}
                ${!r.hasGap ? '<span class="pill ok">Eksiksiz ✓</span>' : ''}
              </div>
              <div class="row" style="gap:6px">
                ${r.missingZor.length ? `<button class="btn sm" data-act="tplMissing" data-id="${c.id}">Zorunluları Ekle (${r.missingZor.length})</button>` : ''}
                ${r.missingSecDiff > 0 ? `<button class="btn sm pri" data-act="autoSecClass" data-id="${c.id}">Seçmelileri Otomatik Dağıt (${r.missingSecDiff} sa)</button>` : ''}
                ${r.unassigned.length ? `<button class="btn sm pri" data-act="autoAssignClass" data-id="${c.id}">Öğretmenleri Otomatik Ata (${r.unassigned.length})</button>` : ''}
                <button class="btn sm ghost" data-act="goCls" data-id="${c.id}">Sınıfa Git →</button>
              </div>
            </div>
            ${r.unassigned.length ? `<div class="scroll" style="margin-top:10px;background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:4px">
              <table class="tbl tbl-compact"><thead><tr><th>Öğretmensiz Ders</th><th class="n">Saat</th><th>Kolay Öğretmen Ata (TTKB Önerili)</th><th></th></tr></thead><tbody>
              ${r.unassigned.map(cd => {
                const res = getTtkbCourseCached(SN(cd.subj), cd.subj, SB(cd.subj));
                const okCnt = res ? (res.primary.length + res.ttkb.length + res.extra.length) : 0;
                return `<tr>
                  <td><span class="tag ${colorOf(cd.subj)}">${esc(SS(cd.subj))}</span> <b>${esc(SN(cd.subj))}</b> <span class="small muted">· ${cd.kind === 'secmeli' ? 'Seçmeli' : cd.kind === 'ek' ? 'Ek' : 'Zorunlu'}</span></td>
                  <td class="n">${cd.hours} sa</td>
                  <td><select data-card="${cd.id}" data-f="teacherId"${tLazyAttr(cd)} style="width:100%;max-width:280px" aria-label="Öğretmen">${tOptions(cd)}</select></td>
                  <td style="text-align:right;white-space:nowrap"><button class="btn sm ghost" data-act="ttkbCardModal" data-id="${cd.id}">Kimler okutabilir? (${okCnt})</button></td>
                </tr>`;
              }).join('')}
              </tbody></table>
            </div>` : ''}
            ${r.missingZor.length ? `<div style="margin-top:10px">
              <div class="small muted" style="margin-bottom:6px"><b>Eklenmemiş zorunlu dersler</b> (tek tıkla ekle):</div>
              <div class="tray">${r.missingZor.map(m => `<button class="btn sm" data-act="zorOneAdd" data-id="${c.id}" data-n="${esc(m.name)}" data-h="${m.hours}" title="${esc(m.branch)}">+ ${esc(m.name)} (${m.hours} sa)</button>`).join('')}</div>
            </div>` : ''}
          </div>`;
        }).join('')}</div>`}
    </div>

    ${(() => {
      const alerts = getAlerts();
      const bals = typeof EP.balanceLoadSuggestions === 'function' ? EP.balanceLoadSuggestions(S) : [];
      return `<div class="card" style="margin-top:14px">
        <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px">
          <div>
            <h2>Mükerrer / Hatalı Atama Uyarıları (${alerts.length})</h2>
            <p class="small muted" style="margin-top:2px">Çift sınıf rehberliği, şube rehberi ↔ ders kartı uyuşmazlığı, idareci/PDR sınıf rehberliği ve haftalık üst sınır aşımı kontrolleri.</p>
          </div>
          ${alerts.some(a => a.type === 'dup_rehber') ? '<button class="btn sm" data-act="rehAuto">Rehber Öğretmenleri Yeniden Dağıt</button>' : ''}
        </div>
        ${alerts.length ? `<div class="diag" style="gap:8px">${alerts.map(a => `<div class="msg ${a.lvl}">
          <span class="ic">${a.lvl === 'warn' ? '!' : 'i'}</span>
          <div><b>${a.msg}</b><div class="sug">${esc(a.sug || '')}</div></div>
          <div class="row" style="gap:6px;flex-wrap:nowrap">
            ${a.type === 'rehber_mismatch' ? `<button class="btn sm pri" data-act="fixRehMismatch" data-id="${a.classId}">Eşitle</button>` : ''}
            ${a.go ? `<button class="btn sm" data-act="goFix" data-go="${a.go}" data-id="${a.id || ''}">Düzelt →</button>` : ''}
          </div>
        </div>`).join('')}</div>` : '<div class="msg ok"><span class="ic">✓</span><div><b>Temiz!</b> Çift sınıf rehberliği, rehber uyuşmazlığı veya haftalık üst sınır aşımı tespit edilmedi.</div><span></span></div>'}
      </div>` + loadBalanceCardHtml(bals, 'Çoklu Öğretmen Yük Dengeleme Önerileri');
    })()}`;
  }

  function getFreeDayUiSelection(plan) {
    S.ui.bgSel = (S.ui.bgSel && typeof S.ui.bgSel === 'object') ? S.ui.bgSel : null;
    S.ui.bgCnt = (S.ui.bgCnt && typeof S.ui.bgCnt === 'object') ? S.ui.bgCnt : {};
    S.ui.bgDay = (S.ui.bgDay && typeof S.ui.bgDay === 'object') ? S.ui.bgDay : {};
    if (!S.ui.bgSel) {
      S.ui.bgSel = {};
      for (const r of plan.rows) {
        if (r.eligible && (r.category === 'safe' || r.category === 'solver_flex')) {
          S.ui.bgSel[r.teacherId] = true;
        }
      }
    }
    return { selMap: S.ui.bgSel, cntMap: S.ui.bgCnt, dayMap: S.ui.bgDay };
  }

  function vBosGunHesapBody(plan) {
    if (!S.teachers.length) return '<div class="empty">Önce Öğretmenler adımında öğretmen ekleyin.</div>';
    if (!S.classes.length) return '<div class="empty">Önce Sınıflar ve Şubeler adımında sınıf/şube ekleyin.</div>';

    const ss = plan.schoolSummary;
    const { selMap, cntMap, dayMap } = getFreeDayUiSelection(plan);
    const flt = S.ui.bgFilter || 'all';
    const qq = (S.ui.bgSearchQ || '').toLocaleLowerCase('tr').trim();

    const catCounts = {
      all: plan.rows.length,
      eligible: plan.rows.filter(r => r.eligible).length,
      safe: plan.rows.filter(r => r.category === 'safe').length,
      active: plan.rows.filter(r => r.category === 'active').length,
      full: plan.rows.filter(r => !r.eligible).length
    };

    const selectedRows = plan.rows.filter(r => Boolean(selMap[r.teacherId]));
    const selectedEligibleRows = selectedRows.filter(r => r.eligible);
    const selectedTotalDays = selectedEligibleRows.reduce((acc, r) => {
      const c = Math.max(1, Math.min(r.teacherMaxFree, Number(cntMap[r.teacherId]) || r.defaultCount || 1));
      return acc + c;
    }, 0);

    const kpiHtml = `<div class="kpis" style="margin-bottom:14px">
      <div class="kpi">
        <div class="l">Okul &amp; Sınıf Ders Yükü</div>
        <div class="v">${ss.classCount} Şube · ${ss.totalClassAssignedHours} sa</div>
        <div class="s">Açık sınıf kapasitesi: ${ss.totalClassOpenHours} sa${ss.unassignedCardHours ? ` · <b style="color:var(--err)">${ss.unassignedCardHours} sa öğretmensiz</b>` : ' · Tüm kartlar atanmış'}</div>
      </div>
      <div class="kpi">
        <div class="l">Öğretmen Ders Yükü &amp; Arzı</div>
        <div class="v">${ss.activeTeacherCount}/${ss.teacherCount} Öğr. · ${ss.totalTeacherLoad} sa</div>
        <div class="s">Toplam açık müsaitlik: ${ss.totalTeacherOpenHours} sa · Net marj: <b>${ss.schoolNetSlackHours >= 0 ? '+' : ''}${ss.schoolNetSlackHours} sa</b></div>
      </div>
      <div class="kpi">
        <div class="l">Boş Gün Alabilecek Öğretmen</div>
        <div class="v" style="color:var(--ok)">${ss.eligibleTeacherCount} / ${ss.teacherCount}</div>
        <div class="s">${ss.safeTeacherCount} yeni güvenli · ${ss.alreadyActiveCount} tanımlı · ${ss.fullTeacherCount} tam dolu</div>
      </div>
      <div class="kpi">
        <div class="l">Hesaplanan Boş Gün Kapasitesi</div>
        <div class="v" style="color:var(--pri)">${ss.totalSchoolSafeFreeDays} gün</div>
        <div class="s">Okul dengeli toplam (Bireysel tavan toplamı: ${ss.totalIndividualMaxFreeDays} öğretmen-gün)</div>
      </div>
    </div>`;

    const dayCards = `<div class="card" style="margin-bottom:14px;padding:12px 16px">
      <div class="row" style="justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap">
        <div>
          <b>Günlük Sınıf Ders Talebi ve Öğretmen Arz Dengesi (${ss.daysPerWeek} Gün × ${ss.periodsPerDay} Ders)</b>
          <div class="small muted">Sınıf sayısı (${ss.classCount}), sınıfların ders saatleri ve öğretmenlerin haftalık yüklerine göre gün bazlı boş gün verilebilirlik marjı</div>
        </div>
        <span class="pill ${ss.unassignedCardCount ? 'warn' : 'ok'}">${ss.unassignedCardCount ? `Önce ${ss.unassignedCardCount} boşta dersi atamanız önerilir` : 'Görevlendirmeler boş gün hesabına hazır ✓'}</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px">
        ${plan.dayStats.map(ds => {
          const okCls = ds.slack >= 6 ? 'ok' : ds.slack >= 0 ? 'warn' : 'err';
          return `<div class="card" style="background:var(--soft);border:0;padding:9px 11px">
            <div class="row" style="justify-content:space-between"><b>${esc(ds.name)}</b><span class="pill ${okCls}">${ds.slack >= 0 ? '+' : ''}${ds.slack} sa marj</span></div>
            <div class="small muted" style="margin-top:4px">Sınıf talebi: <b>${ds.classDemand} sa</b> · Öğr. arzı: <b>${ds.teacherSupply} sa</b></div>
            <div class="small muted">Kapalı öğr.: <b>${ds.closedTeachers}</b> · Ek kapatılabilir: <b>~${ds.extraClosableTeachers} öğr.</b></div>
          </div>`;
        }).join('')}
      </div>
    </div>`;

    const filterRows = plan.rows.filter(r => {
      if (flt === 'eligible' && !r.eligible) return false;
      if (flt === 'safe' && r.category !== 'safe') return false;
      if (flt === 'active' && r.category !== 'active') return false;
      if (flt === 'full' && r.eligible) return false;
      return true;
    });

    const tableRows = filterRows.map(r => {
      const checked = Boolean(selMap[r.teacherId]);
      const chosenCnt = r.teacherMaxFree > 0
        ? Math.max(1, Math.min(r.teacherMaxFree, Number(cntMap[r.teacherId]) || r.defaultCount || 1))
        : 0;
      const chosenMode = dayMap[r.teacherId] || 'solver';
      const qStr = `${r.name} ${r.branch} ${r.classNames.join(' ')}`.toLocaleLowerCase('tr');
      const loadCls = r.load > r.openTotal ? 'err' : (r.load === 0 ? 'warn' : 'ok');
      const clsPreview = r.classCount === 0
        ? '<span class="muted">Atama yok</span>'
        : `<b>${r.classCount} şube</b> <span class="small muted">(${esc(r.classNames.slice(0, 5).join(', '))}${r.classNames.length > 5 ? ` +${r.classNames.length - 5}` : ''})</span>`;

      let capBadge = '';
      if (!r.eligible) {
        capBadge = `<span class="pill ${r.load <= 0 ? 'warn' : 'err'}">0 boş gün</span>`;
      } else if (r.schoolSafeFree > 0) {
        capBadge = `<span class="pill ok">Önerilen: ${r.schoolSafeFree} gün</span>` + (r.teacherMaxFree > r.schoolSafeFree ? ` <span class="pill">Tavan: ${r.teacherMaxFree}</span>` : '');
      } else {
        capBadge = `<span class="pill warn">Esnek: 1–${r.teacherMaxFree} gün</span>`;
      }

      const curStatusParts = [];
      if (r.closedDays.length) curStatusParts.push(`<span class="tag" style="background:var(--errBg);color:var(--err)">Kapalı: ${r.closedDays.map(d => esc(GUN[d] || '')).join(', ')}</span>`);
      if (r.wantFreeDays > 0) curStatusParts.push(`<span class="tag" style="background:var(--okBg);color:var(--ok)">Çözücü hedefi: ${r.wantFreeDays} gün</span>`);

      const recNames = r.recommendedDays.map(x => x.name).join(', ');
      const countSelect = r.eligible
        ? `<select data-bgcnt="${r.teacherId}" style="min-height:32px;font-size:12.5px;font-weight:600;width:118px">
            ${Array.from({ length: r.teacherMaxFree }, (_, idx) => idx + 1).map(n => `<option value="${n}" ${n === chosenCnt ? 'selected' : ''}>${n} boş gün${n === r.schoolSafeFree ? ' ★' : ''}</option>`).join('')}
          </select>`
        : '<span class="small muted">—</span>';

      const daySelect = r.eligible
        ? `<select data-bgday="${r.teacherId}" style="min-height:32px;font-size:12.5px;min-width:190px;max-width:235px">
            <option value="solver" ${chosenMode === 'solver' ? 'selected' : ''}>Çözücü Seçsin (Esnek — Önerilen)</option>
            ${r.recommendedDays.length ? `<option value="auto_close" ${chosenMode === 'auto_close' ? 'selected' : ''}>Önerilen Günü Kapat (${esc(recNames)})</option>` : ''}
            ${r.dayOptions.filter(x => x.capOk && !x.alreadyClosed).map(x => `<option value="day:${x.d}" ${chosenMode === 'day:' + x.d ? 'selected' : ''}>${esc(x.name)} Kapat (${x.daySlack >= 0 ? '+' : ''}${x.daySlack} sa marj${x.isDuty ? ' · Nöbet!' : ''})</option>`).join('')}
          </select>`
        : `<span class="small muted">${esc(r.reason)}</span>`;

      return `<tr class="bg-calc-row" data-q="${esc(qStr)}" ${qq && !qStr.includes(qq) ? 'style="display:none"' : ''}>
        <td style="width:36px;text-align:center"><input type="checkbox" data-bgsel="${r.teacherId}" ${checked ? 'checked' : ''} ${!r.eligible && !r.closedDays.length && !r.wantFreeDays ? 'disabled' : ''}></td>
        <td>
          <b>${esc(r.name)}</b>
          <div class="small muted">${esc(r.branch)}${r.dutyDayName ? ` · Nöbet: ${esc(r.dutyDayName)}` : ''}</div>
        </td>
        <td>${clsPreview}<div class="small muted">${r.cardCount} ders kartı</div></td>
        <td><span class="pill ${loadCls}">${r.load} / ${r.openTotal} sa</span><div class="small muted">Günlük üst: ${r.dmax} sa · En az ${r.minWorkDays} gün</div></td>
        <td>
          <div class="row" style="gap:4px;flex-wrap:wrap">${capBadge}</div>
          ${curStatusParts.length ? `<div class="row" style="gap:4px;margin-top:4px;flex-wrap:wrap">${curStatusParts.join('')}</div>` : ''}
          <div class="small muted" style="margin-top:3px">${esc(r.reason)}</div>
        </td>
        <td>${countSelect}</td>
        <td>${daySelect}</td>
        <td style="white-space:nowrap">
          <div class="row" style="gap:5px">
            ${r.eligible ? `<button class="btn sm pri" data-act="bgTransferOne" data-id="${r.teacherId}" title="Bu öğretmenin seçili boş gün sayısını ve yöntemini aktar">Aktar</button>` : ''}
            ${(r.wantFreeDays > 0 || r.closedDays.length > 0) ? `<button class="btn sm ghost" data-act="bgResetOne" data-id="${r.teacherId}" title="Boş gün hedefini sıfırla">Sıfırla</button>` : ''}
            <button class="btn sm ghost" data-act="goFix" data-go="teachers" data-id="${r.teacherId}" title="Öğretmen müsaitlik tablosuna git">Müsaitlik →</button>
          </div>
        </td>
      </tr>`;
    }).join('');

    return kpiHtml + dayCards + `<div class="card" style="padding:14px 16px">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:12px">
        <div>
          <h2 style="font-size:16px">Öğretmen Bazlı Boş Gün Hesaplama, Seçme ve Aktarma</h2>
          <p class="small muted" style="margin-top:3px">Öğretmenin haftalık ders yükü, girdiği sınıflar, okulun günlük sınıf ders talebi ve aktif kurallar (farklı gün, aynı sınıfta günlük üst sınır vb.) birlikte hesaplandı. İstediğiniz öğretmenleri seçip boş gün sayısını (1–4) <b>Çözücü Hedefi (Esnek)</b> veya <b>Kapalı Gün (Müsaitlik)</b> olarak tek tıkla aktarın.</p>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button class="btn sm pri" data-act="bgTransferBulk" data-v="solver" ${selectedEligibleRows.length ? '' : 'disabled'} title="Seçili öğretmenlerin boş gün sayısını çözücüye esnek hedef olarak aktarır (çakışma riski oluşturmaz)">✓ Seçilenleri Çözücüye Aktar (${selectedEligibleRows.length} öğr · ${selectedTotalDays} gün)</button>
          <button class="btn sm" data-act="bgTransferBulk" data-v="respect_row" ${selectedEligibleRows.length ? '' : 'disabled'} title="Her satırdaki Gün / Aktarım Tercihi kutusunda seçtiğiniz yönteme göre (Çözücü veya Gün Kapatma) aktarır">Seçilenleri Satır Tercihiyle Aktar (${selectedEligibleRows.length})</button>
          <button class="btn sm" data-act="bgTransferBulk" data-v="close" ${selectedEligibleRows.length ? '' : 'disabled'} title="Seçili öğretmenlerin önerilen/seçilen boş günlerini 3. Öğretmenler müsaitlik tablosunda doğrudan kapatır">Seçilenlerin Boş Gününü Kapat (${selectedEligibleRows.length})</button>
          <button class="btn sm sug-pill" data-act="bgTransferAndGoSolve" ${selectedEligibleRows.length ? '' : 'disabled'} title="Seçilenleri esnek çözücü hedefi olarak aktarır ve doğrudan 7. Dağıtım ve Program ekranına geçer">Aktar ve Dağıtıma Geç →</button>
          <button class="btn sm ghost" data-act="bgTransferBulk" data-v="reset" ${selectedRows.length ? '' : 'disabled'}>Seçilenlerin Hedefini Sıfırla</button>
        </div>
      </div>

      <div class="row" style="justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <input id="bgSearchQ" value="${esc(S.ui.bgSearchQ || '')}" placeholder="Öğretmen, branş veya şube ara…" style="width:230px;min-height:34px">
          <div class="tabs" style="display:inline-flex">
            <button data-act="bgFilter" data-v="all" class="${flt === 'all' ? 'on' : ''}">Tümü (${catCounts.all})</button>
            <button data-act="bgFilter" data-v="eligible" class="${flt === 'eligible' ? 'on' : ''}">Boş Gün Alabilen (${catCounts.eligible})</button>
            <button data-act="bgFilter" data-v="safe" class="${flt === 'safe' ? 'on' : ''}">Yeni Güvenli (${catCounts.safe})</button>
            <button data-act="bgFilter" data-v="active" class="${flt === 'active' ? 'on' : ''}">Tanımlı (${catCounts.active})</button>
            <button data-act="bgFilter" data-v="full" class="${flt === 'full' ? 'on' : ''}">0 Boş Gün (${catCounts.full})</button>
          </div>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button class="btn sm ghost" data-act="bgSelPreset" data-v="eligible">Tüm Uygunları Seç (${catCounts.eligible})</button>
          <button class="btn sm ghost" data-act="bgSelPreset" data-v="safe">Sadece Güvenlileri Seç (${catCounts.safe})</button>
          <button class="btn sm ghost" data-act="bgSelPreset" data-v="none">Seçimi Temizle</button>
        </div>
      </div>

      <div class="scroll">
        <table class="tbl">
          <thead>
            <tr>
              <th style="width:36px;text-align:center">Seç</th>
              <th>Öğretmen / Branş</th>
              <th>Girdiği Şubeler</th>
              <th>Ders Yükü / Kapasite</th>
              <th>Hesaplanan Boş Gün &amp; Gerekçe</th>
              <th>Boş Gün Sayısı</th>
              <th>Gün / Aktarım Tercihi</th>
              <th>İşlem</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows || '<tr><td colspan="8" class="muted" style="text-align:center;padding:18px">Bu filtrede gösterilecek öğretmen bulunamadı.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;
  }

  function vDersler() {
    const T = EP.typeOf(S), tab = S.ui.dtab || 'sinif';
    const gaps = getClassGaps();
    const alertCnt = getAlerts().filter(a => a.lvl === 'warn').length;
    const eksikTot = gaps.unassignedCount + gaps.missingZorCount + gaps.missingSecClasses + alertCnt;
    const freePlan = EP.calculateFreeDayPlan(S);
    const eligibleFreeCnt = freePlan.schoolSummary.eligibleTeacherCount;
    const head = H('Ders Görevlendirmeleri', 'Sınıf bazında, öğretmen bazında, ders bazında (TTKB), eksik/boşta dersler veya okul/sınıf/öğretmen ders yüküne göre boş gün hesaplama ve aktarma görünümünden tüm görevlendirmeleri yönetin.',
      `<label class="f">Otomatik öğretmen atama<select data-ui="amode"><option value="brans_ek" ${S.ui.amode === 'brans_ek' ? 'selected' : ''}>Ana branş → TTKB → Branş dışı</option><option value="brans_ttkb" ${S.ui.amode === 'brans_ttkb' ? 'selected' : ''}>Ana branş + TTKB aylık karşılığı</option><option value="brans" ${S.ui.amode === 'brans' ? 'selected' : ''}>Yalnızca ana branş</option><option value="off" ${S.ui.amode === 'off' ? 'selected' : ''}>Kapalı (elle seçerim)</option></select></label><button class="btn pri" data-act="autoAssign">Boştaki derslere ata</button>`);
    const tabs = `<div class="tabs" style="margin-bottom:12px;display:inline-flex;flex-wrap:wrap">
      <button data-act="dtab" data-v="sinif" class="${tab === 'sinif' ? 'on' : ''}">Sınıf bazında</button>
      <button data-act="dtab" data-v="ogretmen" class="${tab === 'ogretmen' ? 'on' : ''}">Öğretmen bazında</button>
      <button data-act="dtab" data-v="ders" class="${tab === 'ders' ? 'on' : ''}">Ders bazında (TTKB)</button>
      <button data-act="dtab" data-v="tum" class="${tab === 'tum' ? 'on' : ''}">Tüm ders kartları</button>
      <button data-act="dtab" data-v="eksik" class="${tab === 'eksik' ? 'on' : ''}">Sınıf Bazında Eksik ve Boşta${eksikTot ? ` (${eksikTot})` : ' ✓'}</button>
      <button data-act="dtab" data-v="bosgun" class="${tab === 'bosgun' ? 'on' : ''}">Boş Gün Hesaplama &amp; Aktarma (${eligibleFreeCnt})</button>
    </div>`;

    const secUnassignedCnt = S.cards.filter(c => c.kind === 'secmeli' && !c.teacherId).length;
    const autoBar = `<div class="card" style="margin-bottom:14px;padding:12px 16px">
      <div class="row" style="justify-content:space-between;align-items:center;gap:10px">
        <div>
          <b style="font-size:14px">Otomatik Branş, Seçmeli &amp; Boş Gün Kapasite Araçları</b>
          <div class="small muted" style="margin-top:2px">Öğretmenlerin haftalık yüklerini branşlarına göre eşit dağıtın, seçmeli dersleri tamamlayın veya okul ve sınıf yüklerine göre kaç gün boş gün verilebileceğini hesaplayıp aktarın.</div>
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="btn sm pri" data-act="autoAssignScratch" ${!S.cards.length || !S.teachers.length ? 'disabled' : ''} title="Tüm ders atamalarını sıfırlar ve her branşın derslerini o branştaki öğretmenlere eşit saat olacak şekilde baştan dağıtır">Branşa Göre Sıfırdan Eşit Dağıt</button>
          <button class="btn sm" data-act="autoAssignRemaining" ${!S.cards.length || !S.teachers.length ? 'disabled' : ''} title="Mevcut atamalara dokunmadan öğretmensiz kalan dersleri branşlarına göre kalan / daha az yüklü öğretmenlere eşit atar">Kalan Dersleri Branşa Göre Eşit Ata${gaps.unassignedCount ? ` (${gaps.unassignedCount})` : ''}</button>
          <button class="btn sm sug-pill" data-act="autoFillAssignSec" ${!S.classes.length ? 'disabled' : ''} title="Seçmeli saati eksik şubelere okul türüne göre otomatik seçmeli ders ekler ve tüm boşta seçmeli dersleri branş öğretmenlerine eşit atar">Seçmeli Dersleri Otomatik Dağıt &amp; Ata${gaps.missingSecHours ? ` (${gaps.missingSecHours} sa)` : secUnassignedCnt ? ` (${secUnassignedCnt} boşta)` : ''}</button>
          ${tab !== 'bosgun' ? `<button class="btn sm" data-act="dtab" data-v="bosgun" ${!S.teachers.length ? 'disabled' : ''} title="Okulun, sınıfların ve öğretmenlerin ders yüklerine göre boş gün sayısını hesapla, seç ve aktar">Boş Gün Hesapla &amp; Aktar (${eligibleFreeCnt} öğr. · ${freePlan.schoolSummary.totalSchoolSafeFreeDays} gün)</button>` : ''}
        </div>
      </div>
    </div>`;

    if (tab === 'bosgun') return head + tabs + autoBar + vBosGunHesapBody(freePlan);
    if (tab === 'eksik') return head + tabs + autoBar + vEksikBostaBody();
    if (tab === 'ders') return head + tabs + autoBar + ttkbCourseLookupTab(true);
    if (tab === 'tum') return head + tabs + autoBar + vKartBody();

    if (tab === 'ogretmen') {
      if (!S.teachers.length) return head + tabs + autoBar + '<div class="empty">Önce Öğretmenler adımında öğretmen ekleyin.</div>';
      const L = getLoads(), t = S.teachers.find(x => x.id === S.ui.tsel) || S.teachers[0];
      const freeRowMap = new Map(freePlan.rows.map(r => [r.teacherId, r]));
      const tFreeRow = freeRowMap.get(t.id);
      const tq = (S.ui.tAssignQ || '').toLocaleLowerCase('tr').trim();
      const cardCntByT = {};
      for (const cd of S.cards) if (cd.teacherId) cardCntByT[cd.teacherId] = (cardCntByT[cd.teacherId] || 0) + 1;
      const tList = S.teachers.map(x => {
        const op = getOpenTot(x), ld = L[x.id] || 0, cls = ld > op ? 'err' : ld === op && ld ? 'warn' : 'ok';
        const q = (x.name + ' ' + (x.branch || '')).toLocaleLowerCase('tr');
        const cnt = cardCntByT[x.id] || 0;
        const fr = freeRowMap.get(x.id);
        const freeHint = fr && fr.eligible ? ` · Maks. ${fr.teacherMaxFree} boş gün` : '';
        return `<div class="tl tassign-item ${x.id === t.id ? 'on' : ''}" data-act="tsel" data-id="${x.id}" data-drop-t="${x.id}" data-q="${esc(q)}" ${tq && !q.includes(tq) ? 'style="display:none"' : ''}>
          <div><b>${esc(x.name)}</b><small>${esc(x.branch || 'Branş yok')} · ${cnt} kart${freeHint}</small></div>
          <span class="pill ${cls}">${ld}/${op} sa</span>
        </div>`;
      }).join('');
      const opT = getOpenTot(t);
      const totSlotsT = (+S.school.D || 5) * (+S.school.P || 7);
      const closedT = Object.values(t.av || {}).filter(v => v === 1).length;
      const prefT = Object.values(t.av || {}).filter(v => v === 2).length;
      const brCards = t.branch ? S.cards.filter(c => SB(c.subj) === t.branch) : [];
      const brUnassigned = brCards.filter(c => !c.teacherId).length;
      const brTeachersCnt = t.branch ? S.teachers.filter(x => x.branch === t.branch).length : 0;
      return head + tabs + autoBar + `<div class="board board-split md">
        <div>
          <input id="tAssignQ" value="${esc(S.ui.tAssignQ || '')}" placeholder="Öğretmen veya branş ara…" style="width:100%;margin-bottom:8px">
          <div class="tlist">${tList}</div>
        </div>
        <div class="card">
          <div class="row" style="justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap">
            <div><h2>${esc(t.name)}</h2><p class="small muted" style="margin-top:2px">${esc(t.branch || 'Branş yok')}${brTeachersCnt > 1 ? ` (${brTeachersCnt} öğretmen)` : ''}${(t.extra || []).length ? ' · Branş dışı tanımlı: ' + (t.extra || []).map(k => SS(k)).join(', ') : ''}</p></div>
            <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">
              ${t.branch && brCards.length ? `<button class="btn sm" data-act="autoAssignBranchScratch" data-br="${esc(t.branch)}" title="${esc(t.branch)} branşındaki ${brCards.length} dersi sıfırdan ${brTeachersCnt} öğretmene eşit dağıtır">${esc(t.branch)}: Sıfırdan Eşit Dağıt</button>` : ''}
              ${t.branch && brUnassigned ? `<button class="btn sm pri" data-act="autoAssignBranchRemaining" data-br="${esc(t.branch)}" title="${esc(t.branch)} branşındaki ${brUnassigned} boşta dersi kalan öğretmenlere eşit atar">${esc(t.branch)}: Kalanları Ata (${brUnassigned})</button>` : ''}
              ${tFreeRow ? `<button class="btn sm ghost" data-act="dtab" data-v="bosgun" title="${esc(tFreeRow.reason)}">${tFreeRow.eligible ? `Boş Gün Kapasitesi: ${tFreeRow.schoolSafeFree || tFreeRow.teacherMaxFree} gün (Tavan ${tFreeRow.teacherMaxFree}) →` : 'Boş Gün: 0 gün →'}</button>` : ''}
              <span class="pill ${((L[t.id] || 0) > opT) ? 'err' : 'ok'}">${L[t.id] || 0} / ${opT} saat</span>
            </div>
          </div>
          <details class="card" open style="background:var(--soft);border:0;margin:12px 0;padding:12px 14px">
            <summary><b>Haftalık Müsaitlik Durumu</b> <span class="small muted">· Açık: ${opT}/${totSlotsT} saat${closedT ? ` · Kapalı: ${closedT}` : ''}${prefT ? ` · Tercihen boş: ${prefT}` : ''} · Hücreye, güne veya derse tıklayarak anında değiştirin</span></summary>
            <div style="margin-top:10px">${matrix('t', t)}</div>
          </details>
          ${teacherAssignSection(t, { standalone: true, draggable: true })}
          ${teacherPoolSection(t)}
        </div>
      </div>`;
    }

    if (!S.classes.length) return head + tabs + autoBar + '<div class="empty">Önce Sınıflar ve Şubeler adımında şube ekleyin.</div>';
    const c = S.classes.find(x => x.id === S.ui.csel) || S.classes[0];
    const list = S.classes.map(x => {
      const st = EP.clsStat(S, x), ok = (!st.tg || st.tot === st.tg) && (!st.lim || st.s === st.lim) && !st.noT;
      return `<div class="tl ${x.id === c.id ? 'on' : ''}" data-act="csel" data-id="${x.id}"><div><b>${esc(x.name)}</b><small>${st.tot}${st.tg ? '/' + st.tg : ''} saat${st.lim ? ` · seçmeli ${st.s}/${st.lim}` : ''}${st.noT ? ` · ${st.noT} öğretmensiz` : ''}</small></div><span class="pill ${ok ? 'ok' : 'warn'}">${ok ? 'Tamam' : 'Eksik'}</span></div>`;
    }).join('');
    return head + tabs + autoBar + `<div class="board board-split sm"><div class="tlist">${list}</div><div class="diag" style="gap:14px">${classPanel(c, T)}</div></div>`;
  }

  /* 6. Kural ve Kısıt Yönetimi */
  function tclassSection() {
    const rs = S.rules.filter(r => r.type === 'tclass'), viol = EP.tcAll(S);
    return `<div class="card" style="margin-top:16px"><div class="row" style="justify-content:space-between"><div><h2>Sınıf başına öğretmen ders sınırı</h2><p class="small muted" style="margin-top:4px">Örnek: “Bir öğretmen bir sınıfta en fazla 2 saat branş dışı ders alabilir.”</p></div>
      ${viol.length ? `<button class="btn pri" data-act="tcFix">Sınırı aşan ${viol.length} dersi yeniden ata</button>` : ''}</div>
      ${rs.length ? `<div class="diag" style="margin:12px 0">${rs.map(r => {
        const d = ruleDesc(r);
        return `<div class="msg ${r.on ? '' : 'info'}" style="align-items:center"><button class="sw ${r.on ? 'on' : ''}" data-act="ruleTog" data-id="${r.id}"></button>
          <div><b>${esc(d.who)}</b><div class="row small" style="gap:6px;margin-top:4px">Bir sınıfta en fazla <select data-rule="${r.id}" data-f="max" style="min-height:34px">${[1, 2, 3, 4, 5, 6, 8, 10].map(n => `<option ${+r.max === n ? 'selected' : ''}>${n}</option>`).join('')}</select> saat <select data-rule="${r.id}" data-f="scope" style="min-height:34px">${Object.entries(EP.SCOPE).map(([k, v]) => `<option value="${k}" ${r.scope === k ? 'selected' : ''}>${v}</option>`).join('')}</select> ders</div></div>
          <button class="btn sm ghost" data-act="ruleDel" data-id="${r.id}">Sil</button></div>`;
      }).join('')}</div>` : '<p class="small muted" style="margin:10px 0">Henüz sınır kuralı yok.</p>'}
      <div class="card" style="background:var(--soft);border:0"><h3>Yeni sınır</h3><div class="fields" style="margin-top:10px">
        <label class="f">Kapsam<select id="tcScope">${Object.entries(EP.SCOPE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label class="f">Bir sınıfta en fazla (saat)<select id="tcMax">${[1, 2, 3, 4, 5, 6].map(n => `<option ${n === 2 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="f">Uygulanacak öğretmenler<select id="tcWho"><option value="all">Tüm öğretmenler (toplu)</option><option value="sel">Aşağıda işaretlenenler</option></select></label>
      </div>
      <div class="row" style="margin-top:10px;justify-content:space-between">
        <input id="tcTeacherQ" value="${esc(S.ui.tcTeacherQ || '')}" placeholder="Öğretmen veya branş ara (${S.teachers.length})…" style="max-width:260px;min-height:36px;font-size:13px">
        <span class="small muted">${S.teachers.length} öğretmen</span>
      </div>
      <div class="tray" style="margin-top:8px">${S.teachers.map(t => { const q = (t.name + ' ' + (t.branch || '')).toLocaleLowerCase('tr'); return `<label class="chip tc-chip" data-q="${esc(q)}" style="font-weight:500"><input type="checkbox" class="tcChk" value="${t.id}"> ${esc(t.name)} <span class="small muted">(${esc(t.branch || '')})</span></label>`; }).join('')}</div>
      <button class="btn pri" data-act="tcAdd" style="margin-top:12px">Kuralı ekle</button></div></div>`;
  }

  function vKural() {
    const P = +S.school.P;
    const desc = r => r.type === 'diff' ? 'Aynı dersin blokları farklı günlere dağılsın (ör. Matematik 2+2+1 → üç ayrı gün).'
      : r.type === 'lunch' ? `Blok dersler öğle arasından (${S.school.lunchAfter}. ders sonrası) bölünmesin.`
      : r.type === 'tc_day' ? 'Bir öğretmenin aynı sınıftaki farklı derslerini (branş, seçmeli, branş dışı) mümkün oldukça farklı günlere yayar; gün içi tekrarı en aza indirir.'
      : r.type === 'tc_gap' ? 'Öğretmen aynı sınıfa aynı gün birden fazla ayrı dersle girecekse peş peşe koymaz; araya en az 1 ders saati (başka sınıf veya ara) bırakır.'
      : r.type === 'tc_max_h' ? `Bir öğretmen bir sınıfa bir günde (branş ve branş dışı tüm dersleri toplamı) en fazla ${Math.max(1, +r.max || 2)} saat derse girebilir.`
      : r.type === 'heavy_morning' ? `Temel akademik / sayısal dersleri (Matematik, Türkçe/Edebiyat, Fen, Fizik, Kimya, Biyoloji, Yabancı Dil vb.) günün ilk ${Math.max(1, P - 2)} ders saatine önceliklendirir; son saatlere yığılmayı azaltır.`
      : r.type === 'forbid' ? `${SN(r.a)} şu derslere gelmesin: ${(r.periods || []).map(p => (+p + 1) + '.').join(', ') || '—'}`
      : `${SN(r.a)} ile ${SN(r.b)} aynı sınıfta aynı güne düşmesin.`;
    const title = r => r.type === 'diff' ? 'Farklı gün kuralı'
      : r.type === 'lunch' ? 'Öğle arası blok koruması'
      : r.type === 'tc_day' ? 'Aynı sınıfa günde tek giriş (farklı dersleri yay)'
      : r.type === 'tc_gap' ? 'Aynı sınıfta iki ayrı ders art arda gelmesin (en az 1 saat ara)'
      : r.type === 'tc_max_h' ? `Bir öğretmenin bir sınıfta günlük azami ders saati (en fazla ${Math.max(1, +r.max || 2)} saat)`
      : r.type === 'heavy_morning' ? 'Ana dersleri sabah ve öğle öncesine önceliklendir'
      : r.type === 'forbid' ? 'Saat yasağı'
      : 'Aynı gün olmasın';
    const defLvl = r => r.type === 'heavy_morning' ? 'PREFERENCE' : (r.type === 'lunch' || r.type === 'pair' || r.type === 'tc_day' || r.type === 'tc_gap' || r.type === 'tc_max_h') ? 'HIGH' : 'HARD';
    const isCoreRule = r => r.type === 'diff' || r.type === 'lunch' || r.type === 'tc_day' || r.type === 'tc_gap' || r.type === 'tc_max_h' || r.type === 'heavy_morning';
    return H('Kural ve Kısıt Yönetimi', '4 seviyeli kısıt önceliklerini (Zorunlu · Yüksek · Normal · Tercih) ve özel dağıtım kurallarını tek tıkla yönetin.') +
      `<div class="card"><div class="diag">${S.rules.filter(r => r.type !== 'tclass').map(r => `<div class="msg ${r.on ? '' : 'info'}" style="align-items:center">
        <button class="sw ${r.on ? 'on' : ''}" data-act="ruleTog" data-id="${r.id}"></button>
        <div><b>${title(r)}</b><div class="small">${esc(desc(r))}</div></div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          ${r.type === 'tc_max_h' ? `<label class="row small" style="gap:5px;white-space:nowrap">En fazla <select data-rule="${r.id}" data-f="max" aria-label="Günlük azami ders saati" style="min-height:34px;font-size:12.5px;font-weight:700">${Array.from({ length: Math.max(P || 7, +r.max || 2) }, (_, idx) => idx + 1).map(n => `<option value="${n}" ${(+r.max || 2) === n ? 'selected' : ''}>${n} saat</option>`).join('')}</select></label>` : ''}
          <select data-rule="${r.id}" data-f="level" style="min-height:34px;font-size:12.5px">
            ${[['HARD', 'Zorunlu (Kesin)'], ['HIGH', 'Yüksek Öncelik'], ['NORMAL', 'Normal'], ['PREFERENCE', 'Tercih']].map(([k, l]) => `<option value="${k}" ${(r.level || defLvl(r)) === k ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          ${isCoreRule(r) ? '' : `<button class="btn sm danger-ghost" data-act="ruleDel" data-id="${r.id}">Sil</button>`}
        </div></div>`).join('')}</div></div>
      <div class="grid2" style="margin-top:16px">
        <div class="card"><h2>Saat yasağı ekle</h2><p class="small muted" style="margin:6px 0 10px">Örnek: Beden Eğitimi ilk derse gelmesin.</p>
          <div class="fields"><label class="f">Ders<select id="rfA">${SK.map(k => `<option value="${k}" ${k === 'BES' ? 'selected' : ''}>${esc(SN(k))}</option>`).join('')}</select></label></div>
          <div class="row" style="margin:10px 0">${Array.from({ length: P }, (_, p) => `<label class="chip"><input type="checkbox" class="rfP" value="${p}"> ${p + 1}. ders</label>`).join('')}</div>
          <button class="btn pri" data-act="ruleForbid">Kuralı ekle</button></div>
        <div class="card"><h2>Aynı gün olmasın</h2><p class="small muted" style="margin:6px 0 10px">Örnek: Matematik ile Fen Bilimleri aynı sınıfta aynı güne düşmesin.</p>
          <div class="fields">
            <label class="f">Ders 1<select id="rpA">${SK.map(k => `<option value="${k}" ${k === 'MAT' ? 'selected' : ''}>${esc(SN(k))}</option>`).join('')}</select></label>
            <label class="f">Ders 2<select id="rpB">${SK.map(k => `<option value="${k}" ${k === 'FEN' ? 'selected' : ''}>${esc(SN(k))}</option>`).join('')}</select></label>
          </div>
          <button class="btn pri" data-act="rulePair" style="margin-top:12px">Kuralı ekle</button></div>
      </div>` + tclassSection();
  }

  /* ---------- Ortak Etkileşimli Program Panosu (Dağıtım + Manuel + Çarşaf) ---------- */
  function diagHtml() {
    if (!pc.length) return `<div class="msg ok"><span class="ic">✓</span><div><b>Ön kontrol temiz.</b> Kapasite, blok, kilit ve gün grubu (Hall) kontrollerinde çelişki bulunmadı.</div><span></span></div>`;
    return pc.map(x => `<div class="msg ${x.lvl}"><span class="ic">${x.lvl === 'info' ? 'i' : '!'}</span><div><div>${x.msg}${x.grp ? ' <span class="tag" style="background:var(--paper)">gün grubu kontrolü</span>' : ''}</div>${x.sug ? `<div class="sug">${x.sug}</div>` : ''}</div>${x.go ? `<button class="btn sm" data-act="goFix" data-go="${x.go}" data-id="${x.id || ''}">Düzelt</button>` : '<span></span>'}</div>`).join('');
  }

  function relaxHtml() {
    if (!relax) return '';
    if (relax.run) return `<div class="sug" style="margin-top:6px"><b>Otomatik deneme sürüyor:</b> ${relax.done || 0}/${relax.total} öğretmen test edildi…</div>`;
    const ok = (relax.out || []).filter(x => x.ok && S.teachers[x.ti]);
    if (!ok.length) {
      return `<div class="sug" style="margin-top:6px">Tek bir öğretmeni açmak yetmedi. Aşağıdaki <b>Öğretmen / Sınıf / Gün / Diğer Öneriler</b> sekmelerindeki birden fazla kısıtı birlikte gevşetip yeniden dağıtın.</div>`;
    }
    return `<div class="sug" style="margin-top:8px">
      <div><b>Kesin çözüm bulundu!</b> Aşağıdaki öğretmenlerden birinin kapalı saatleri açılırsa tüm program %100 yerleşiyor:</div>
      <div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap">${ok.map(x => {
        const tt = S.teachers[x.ti];
        return `<button class="btn sm pri" data-act="applyRelaxTeacher" data-id="${tt.id}" title="${esc(tt.name)} kapalı saatlerini aç ve yeniden dağıt">${esc(tt.name)} Saatlerini Aç ve Dağıt</button>
          <button class="btn sm ghost" data-act="goFix" data-go="teachers" data-id="${tt.id}">Müsaitlik →</button>`;
      }).join('')}</div>
    </div>`;
  }

  function rehCard(c) { return S.cards.find(x => x.classId === c.id && SB(x.subj) === EP.REHB); }
  function rehSlotState() { const r = S.rehSlot || {}; return { d: r.d == null ? 0 : +r.d, p: r.p == null ? Math.min(4, +S.school.P - 1) : +r.p, cls: r.cls && r.cls.length ? r.cls : S.classes.map(c => c.id) }; }

  function rehSlotCard(open) {
    if (!S.classes.length) return '';
    const st = rehSlotState(), P = +S.school.P;
    return `<details class="card" style="margin-bottom:12px;padding:12px 16px" ${open ? 'open' : ''}><summary><b>Ortak rehberlik saati</b> <span class="small muted">· seçilen sınıfların rehberlik dersini mevcut rehber öğretmenleriyle aynı gün ve saate kilitler</span></summary>
      <p class="small muted" style="margin:8px 0">Sınıflar ve Şubeler ile Ders Görevlendirmeleri menülerinde belirlediğiniz rehber öğretmenler <b>kesinlikle değiştirilmez</b>; seçilen saatte öğretmen kapalıysa veya çakışma varsa uyarı verilir.</p>
      <div class="row" style="gap:10px;align-items:flex-end;flex-wrap:wrap">
        <label class="f" style="width:145px">Gün<select id="rsD">${GUN.slice(0, +S.school.D).map((g, i) => `<option value="${i}" ${st.d === i ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
        <label class="f" style="width:120px">Ders saati<select id="rsP">${Array.from({ length: P }, (_, i) => `<option value="${i}" ${st.p === i ? 'selected' : ''}>${i + 1}. ders</option>`).join('')}</select></label>
        <div class="row" style="gap:6px;flex-wrap:wrap">${S.classes.map(c => {
          const cd = rehCard(c), tid = (cd && cd.teacherId) || c.rehber || '', t = S.teachers.find(x => x.id === tid);
          return `<label class="chip"><input type="checkbox" class="rsC" value="${c.id}" ${st.cls.includes(c.id) ? 'checked' : ''}> ${esc(c.name)}${t ? ` <span class="muted">· ${esc(tShort(t))}</span>` : ' <span class="muted" style="color:var(--err)">· atanmamış</span>'}</label>`;
        }).join('')}</div>
        <button class="btn pri" data-act="rehSlot">Yerleştir ve kilitle</button>
      </div></details>`;
  }

  function cellHtml(cell, kind, key, ed, closed, pref, tag) {
    const P = +S.school.P, x = key.split('-').map(Number), s = x[0] * P + x[1];
    let cls = 'cell', inner = '', act = `data-act="cell" data-kind="${kind}" data-key="${key}" data-ent="${tag}"`;
    if (cell) {
      const cd = cell.card, t = getTeacher(cd.teacherId);
      const t2 = cd.coTeacherId && cd.coTeacherId !== cd.teacherId ? getTeacher(cd.coTeacherId) : null;
      cls += ' ' + colorOf(cd.subj) + (cell.k ? ' cont' : '');
      if (cell.lock) cls += ' lk';
      inner = `<span class="s">${esc(SS(cd.subj))}${cell.k ? '' : cell.len > 1 ? ' <small>×' + cell.len + '</small>' : ''}</span>${cell.k ? '' : `<span class="x">${kind === 'c' ? esc(tShort(t)) + (t2 ? '+' + esc(tShort(t2)) : '') : esc(cName(cd.classId))}</span>`}${cell.lock && !cell.k ? LOCK_SVG : ''}`;
      act += ` data-id="${cell.id}" data-k="${cell.k}"${!cell.lock && !running && !bulkMode ? ' draggable="true"' : ''}`;
      if (ed && sel === cell.id) cls += ' sel';
      if (ed && cell.k === 0 && ed.sw.has(cell.id)) cls += ' swp';
      if (bulkSel.has(cell.id)) cls += ' bsel';
    } else if (closed) cls += ' closed';
    if (ed && ed.tg.has(s) && !cell) cls += ' tgt';
    if (pref && !closed) cls += ' pref';
    return `<td class="${cls}" ${act} tabindex="0">${inner}</td>`;
  }

  function grid1(o, kind, ent, ed) {
    const D = +S.school.D, P = +S.school.P, tm = EP.times(S, kind === 'c' ? ent.shift : undefined), G = (kind === 'c' ? o.cG : kind === 't' ? o.tG : o.rG)[ent.id] || {};
    const rel = ed && (kind === 'c' ? S.classes[ed.m.blocks[ed.i].c]?.id === ent.id : kind === 't' ? (S.teachers[ed.m.blocks[ed.i].t] || {}).id === ent.id : false);
    const dayHead = (g, d) => {
      const allClosed = Array.from({ length: P }, (_, p) => slotClosed(kind, ent, d + '-' + p)).every(Boolean);
      return `<th data-daytoggle="1" data-kind="${kind}" data-ent="${ent.id}" data-d="${d}" style="cursor:pointer;user-select:none" title="Bu günü kapatmak veya açmak için çift tıklayın">${g}${allClosed ? ' <span class="tag" style="background:var(--errBg);color:var(--err);font-size:10px;padding:1px 5px">Kapalı</span>' : ''}</th>`;
    };
    return `<table class="tt"><thead><tr><th class="pl"></th>${GUN.slice(0, D).map((g, d) => dayHead(g, d)).join('')}</tr></thead><tbody>
      ${Array.from({ length: P }, (_, p) => `<tr><th class="pl"><b>${p + 1}. ders</b><small>${tm[p] || ''}</small></th>${GUN.slice(0, D).map((g, d) => {
        const key = d + '-' + p;
        const closed = (kind === 'c' || kind === 'r') ? (ent.closed || []).includes(key) : (ent.av || {})[key] === 1;
        const pref = kind === 't' && (ent.av || {})[key] === 2;
        return cellHtml(G[key], kind, key, rel ? ed : null, closed, pref, ent.id);
      }).join('')}</tr>`).join('')}</tbody></table>`;
  }

  function sheet(o, kind, ed) {
    const D = +S.school.D, P = +S.school.P, ents = kind === 'c' ? S.classes : S.teachers, L = getLoads();
    const clsHrs = {};
    if (kind === 'c') for (const cd of S.cards) clsHrs[cd.classId] = (clsHrs[cd.classId] || 0) + (+cd.hours || 0);
    const relId = ed ? (kind === 'c' ? S.classes[ed.m.blocks[ed.i].c]?.id : (S.teachers[ed.m.blocks[ed.i].t] || {}).id) : null;
    return `<table class="sh"><thead><tr><th></th>${GUN.slice(0, D).map(g => `<th class="dh" colspan="${P}">${g}</th>`).join('')}</tr><tr><th></th>${GUN.slice(0, D).map(() => Array.from({ length: P }, (_, p) => `<th${p === 0 ? ' class="dh"' : ''}>${p + 1}</th>`).join('')).join('')}</tr></thead><tbody>
      ${ents.map(e => {
        const G = (kind === 'c' ? o.cG : o.tG)[e.id] || {};
        return `<tr><td class="nm">${esc(e.name)}<small>${kind === 'c' ? (clsHrs[e.id] || 0) + ' saat' : (L[e.id] || 0) + ' saat · ' + esc(e.branch || '')}</small></td>${Array.from({ length: D * P }, (_, s) => {
          const d = (s / P) | 0, p = s % P, key = d + '-' + p, cell = G[key];
          const closed = kind === 'c' ? (e.closed || []).includes(key) : (e.av || {})[key] === 1;
          const pref = kind === 't' && (e.av || {})[key] === 2;
          let cls = p === 0 ? 'd0' : '', inner = '', act = `data-act="cell" data-kind="${kind}" data-key="${key}" data-ent="${e.id}"`;
          if (cell) {
            cls += ' ' + colorOf(cell.card.subj) + (cell.lock ? ' lk' : '');
            inner = (kind === 'c' ? esc(SS(cell.card.subj)) : esc(cName(cell.card.classId))) + (cell.lock && !cell.k ? '·' : '');
            act += ` data-id="${cell.id}" data-k="${cell.k}"${!cell.lock && !running && !bulkMode ? ' draggable="true"' : ''}`;
            if (sel === cell.id) cls += ' sel';
            if (ed && e.id === relId && cell.k === 0 && ed.sw.has(cell.id)) cls += ' swp';
            if (bulkSel.has(cell.id)) cls += ' bsel';
          } else if (closed) cls += ' closed';
          if (ed && e.id === relId && !cell && ed.tg.has(s)) cls += ' tgt';
          if (pref && !closed && !cell) cls += ' pref';
          return `<td class="${cls}" ${act}>${inner}</td>`;
        }).join('')}</tr>`;
      }).join('')}</tbody></table>`;
  }

  function selPanel(o, ed) {
    if (!ed) return `<div class="card"><h3>Elle düzenleme &amp; Kilitleme</h3><p class="small muted" style="margin-top:6px"><b>Çift tık:</b> dersi anında kilitle / kilidi aç.<br><b>Sol tık:</b> işlem menüsü · <b>Sağ tık (boş hücre):</b> ders ekle · <b>Ctrl+Tık / Toplu Kilit Seçimi:</b> birden fazla dersi seçip topluca kilitle veya aç · <b>Sürükle-bırak</b> ile taşı.</p></div>`;
    const cd = EP.cardMap(S).get(sel.split(':')[0]), t = S.teachers.find(x => x.id === cd.teacherId), pl = S.place[sel], b = ed.m.blocks[ed.i];
    return `<div class="card"><span class="tag ${colorOf(cd.subj)}">${esc(SS(cd.subj))}</span><h3 style="margin-top:8px">${esc(SN(cd.subj))}</h3>
      <p class="small muted" style="margin:4px 0 10px">${esc(cName(cd.classId))} · ${esc(tName(t))} · ${b.len} saatlik blok<br>${pl ? GUN[pl.d] + ', ' + (pl.p + 1) + '. ders' : 'Yerleşmemiş'} · ${ed.tg.size} boş yer, ${ed.sw.size} yer değiştirme</p>
      <div class="row">${pl ? `<button class="btn sm" data-act="lock">${pl.lock ? 'Kilidi aç' : 'Kilitle'}</button><button class="btn sm" data-act="unplace">Programdan çıkar</button>` : ''}<button class="btn sm ghost" data-act="desel">Seçimi bırak</button></div></div>`;
  }

  function trayHtml(o) {
    if (!o.un.length) return `<div class="card"><h3>Yerleşmeyen dersler</h3><p class="small muted" style="margin-top:6px">Hepsi yerleşik.</p></div>`;
    const cm = EP.cardMap(S), qq = unQ.toLocaleLowerCase('tr').trim();
    return `<div class="card"><h3>Yerleşmeyen dersler · ${o.un.length}</h3>
      <p class="small muted" style="margin:4px 0 10px">Birini seçip yeşil hücreye tıklayın ya da sürükleyip bırakın.</p>
      <input id="unQ" value="${esc(unQ)}" placeholder="Ara: sınıf, ders veya öğretmen" style="margin-bottom:6px;width:100%"><div id="unN" class="small muted" style="margin-bottom:6px"></div>
      <div class="tray">${o.un.map(i => {
        const id = o.m.bid[i], cd = cm.get(id.split(':')[0]), t = S.teachers.find(z => z.id === cd.teacherId);
        const q = [cName(cd.classId), SN(cd.subj), SS(cd.subj), t ? t.name : 'öğretmensiz'].join(' ').toLocaleLowerCase('tr');
        return `<button class="chip unq ${colorOf(cd.subj)} ${sel === id ? 'on' : ''}" data-act="pick" data-id="${id}" data-q="${esc(q)}" title="${esc(SN(cd.subj) + ' · ' + (t ? t.name : 'öğretmensiz'))}" ${qq && !q.includes(qq) ? 'style="display:none"' : ''} draggable="true">${esc(cName(cd.classId))} ${esc(SS(cd.subj))} ×${o.m.blocks[i].len}</button>`;
      }).join('')}</div></div>`;
  }

  function board(o, includeRoom) {
    const v = S.ui.view || 'sinif';
    const isC = v === 'sinif' || v === 'csh', isR = v === 'room';
    const ents = isR ? (S.rooms || []) : isC ? S.classes : S.teachers;
    if (!ents.length) return '<div class="empty">Önce sınıf, öğretmen veya derslik ekleyin.</div>';
    const ent = ents.find(e => e.id === S.ui.ent) || ents[0];
    const ed = sel ? EP.editInfoFor(S, sel) : null;
    const viewList = [['sinif', 'Sınıf'], ['ogr', 'Öğretmen'], ['csh', 'Sınıf çarşafı'], ['tsh', 'Öğretmen çarşafı']];
    if (includeRoom) viewList.push(['room', 'Derslik']);
    const tabs = `<div class="row" style="justify-content:space-between;margin-bottom:12px"><div class="tabs">${viewList.map(t => `<button data-act="view" data-v="${t[0]}" class="${v === t[0] ? 'on' : ''}">${t[1]}</button>`).join('')}</div>
      <div class="row">
        ${v === 'sinif' || v === 'ogr' || v === 'room' ? `<div class="ent-nav"><button class="btn sm ghost" data-act="entStep" data-d="-1" title="Önceki" aria-label="Önceki" ${ents.length <= 1 ? 'disabled' : ''}>◀</button><select data-ui="ent">${ents.map(e => `<option value="${e.id}" ${e.id === ent.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select><button class="btn sm ghost" data-act="entStep" data-d="1" title="Sonraki" aria-label="Sonraki" ${ents.length <= 1 ? 'disabled' : ''}>▶</button></div>` : ''}
        <button class="btn sm ${bulkMode || bulkSel.size ? 'pri' : ''}" data-act="toggleBulkLock" title="Kilitli veya açık dersleri seçip topluca kilitleyin/açın">${bulkMode ? '✓ Toplu Kilit Seçimi Açık' : 'Toplu Kilit Seçimi'}${bulkSel.size ? ` (${bulkSel.size})` : ''}</button>
      </div></div>`;
    let bulkBar = '';
    if (bulkMode || bulkSel.size > 0) {
      const selIds = [...bulkSel].filter(id => Boolean(S.place[id]));
      const lkCnt = selIds.filter(id => S.place[id].lock).length;
      const ulCnt = selIds.length - lkCnt;
      bulkBar = `<div class="bulk-bar">
        <span class="small"><b>Toplu Kilit Seçimi:</b> ${selIds.length} ders seçili (${lkCnt} kilitli · ${ulCnt} açık) — tablodan derslere tıklayarak seçin.</span>
        <div class="row" style="gap:6px">
          <button class="btn sm pri" data-act="bulkToggleSel" ${selIds.length ? '' : 'disabled'} title="Seçili kilitlileri açar, açıkları kilitler">Seçilenleri Tersine Çevir (Kilitli↔Açık)</button>
          <button class="btn sm" data-act="bulkLockSel" data-v="1" ${ulCnt ? '' : 'disabled'}>Seçilenleri Kilitle (${ulCnt})</button>
          <button class="btn sm" data-act="bulkLockSel" data-v="0" ${lkCnt ? '' : 'disabled'}>Kilidi Aç (${lkCnt})</button>
          <button class="btn sm ghost" data-act="bulkSelectVis" data-v="unlocked">Açıkları Seç</button>
          <button class="btn sm ghost" data-act="bulkSelectVis" data-v="locked">Kilitlileri Seç</button>
          <button class="btn sm ghost" data-act="bulkClearSel">Temizle</button>
        </div>
      </div>`;
    }
    const g = (v === 'sinif' || v === 'ogr' || v === 'room') ? grid1(o, v === 'sinif' ? 'c' : v === 'ogr' ? 't' : 'r', ent, ed) : sheet(o, isC ? 'c' : 't', ed);
    const legend = `<div class="legend" style="margin-top:10px"><span><i style="background:repeating-linear-gradient(135deg,var(--closed) 0 2px,transparent 2px 6px)"></i>Kapalı saat</span><span><i style="box-shadow:inset 0 0 0 2px var(--warn)"></i>Tercihen boş</span><span><i style="background:var(--okBg);box-shadow:inset 0 0 0 2px var(--ok)"></i>Taşınabilir</span><span><i style="box-shadow:inset 0 0 0 3px var(--ok)"></i>Yer değiştirilebilir</span><span><i style="background:#dc2626"></i>Kilitli (Çift tıkla değiştir)</span><span><i style="box-shadow:inset 0 0 0 3px #2563eb"></i>Toplu seçim</span></div>`;
    return `<div class="board-stack"><div class="card">${tabs}${bulkBar}<div class="scroll">${g}</div>${legend}</div><div class="grid2" style="align-items:start">${selPanel(o, ed)}${trayHtml(o)}</div></div>`;
  }

  function renderSugActionButtons(acts) {
    return (acts || []).map(ac => {
      const dAttrs = Object.entries(ac.data || {}).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
      return `<button class="btn sm ${ac.pri ? 'pri' : ''}" data-act="${esc(ac.act)}" ${dAttrs}>${esc(ac.label)}</button>`;
    }).join('');
  }

  function reasonsHtml(o) {
    if (!o.un.length || running) return '';
    const { m, c } = EP.placedCore(S), cm = EP.cardMap(S), D = +S.school.D, P = +S.school.P;
    const sug = getUnplacedSug();
    const byBlock = (sug && sug.byBlock) || {};
    const Lnk = (txt, attrs) => `<a href="#" class="lnk" ${attrs}>${txt}</a>`;
    const entries = [];

    for (const i of o.un) {
      const id = m.bid[i], b = m.blocks[i], cd = cm.get(id.split(':')[0]);
      if (!cd) continue;
      const cls = S.classes[b.c], t = b.t >= 0 ? S.teachers[b.t] : null, links = [];
      const df = byBlock[id] || null;
      let msg = '';
      if (!t) {
        msg = 'Bu derse öğretmen atanmamış; öğretmensiz ders yerleştirilmez.';
        links.push(Lnk('Öğretmen ata →', `data-act="goCls" data-id="${cls.id}"`));
      } else {
        const cs = c.cands[i];
        if (!cs.length) {
          let tc = 0, cc = 0, fb = 0;
          for (let d = 0; d < D; d++) for (let p = 0; p + b.len <= P; p++) {
            let rc = false, rt = false;
            for (let k = 0; k < b.len; k++) { const key = d + '-' + (p + k); if ((cls.closed || []).includes(key)) rc = true; if ((t.av || {})[key] === 1) rt = true; }
            if (rt) tc++; if (rc) cc++; if (!rt && !rc) fb++;
          }
          const parts = [tc && `${tc} başlangıçta öğretmen kapalı`, cc && `${cc} tanesinde sınıf kapalı`, fb && `${fb} tanesinde saat yasağı / öğle kuralı var`].filter(Boolean);
          msg = `Bu ${b.len} saatlik blok için uygun saat yok: ${parts.join(', ')}.`;
          links.push(Lnk(esc(t.name) + ' müsaitliği →', `data-act="goFix" data-go="teachers" data-id="${t.id}"`), Lnk(esc(cls.name) + ' saatleri →', `data-act="goFix" data-go="classes" data-id="${cls.id}"`));
        } else {
          const cnt = {}, top = {};
          for (const s of cs) { const w = c.why(i, s), k = w.startsWith('tch:') ? 'tch' : w; cnt[k] = (cnt[k] || 0) + 1; if (k === 'tch') { const nm = S.classes[m.blocks[+w.slice(4)].c].name; top[nm] = (top[nm] || 0) + 1; } }
          const tt = Object.entries(top).sort((a, b2) => b2[1] - a[1]).slice(0, 2).map(x => x[0]).join(', ');
          const parts = [cnt.cls && `${cnt.cls} sınıfta başka ders var`, cnt.tch && `${cnt.tch} öğretmen başka sınıfta (${esc(tt)})`, cnt.dmax && `${cnt.dmax} günlük sınır`, cnt.cmax && `${cnt.cmax} ardışık sınır`, cnt.diff && `${cnt.diff} farklı gün kuralı`, cnt.pair && `${cnt.pair} aynı gün olmasın`, cnt.lunch && `${cnt.lunch} öğle arası`].filter(Boolean);
          msg = cnt[''] ? `${cnt['']} boş yer var; “Dağıtılmayanları dağıt” ile yerleştirilebilir.` : `${cs.length} olası saatin tamamı dolu: ${parts.join(', ')}.`;
          links.push(Lnk('Dersi seç →', `data-act="pick" data-id="${id}"`), Lnk(esc(t.name) + ' →', `data-act="goFix" data-go="teachers" data-id="${t.id}"`));
        }
      }
      entries.push({ id, cls, t, cd, len: b.len, msg, links, df });
    }

    const renderInlineFix = en => {
      const df = en.df;
      if (!df) return '';
      return `<div style="margin-top:6px;padding-top:6px;border-top:1px dashed var(--line)">
        ${df.address ? `<div class="addr-badge">📍 Adres: ${esc(df.address)}</div>` : ''}
        <div class="small" style="margin-top:4px;color:${df.guaranteed ? 'var(--ok)' : 'var(--ink)'};font-weight:600">${df.guaranteed ? '✓ ' : ''}${esc(df.impact || df.detail)}</div>
        ${df.actions && df.actions.length ? `<div class="row" style="gap:6px;margin-top:5px;flex-wrap:wrap">${renderSugActionButtons(df.actions)}</div>` : ''}
      </div>`;
    };

    const totHours = entries.reduce((a, x) => a + x.len, 0);
    const byClass = new Map();
    const byTeacher = new Map();
    for (const en of entries) {
      const ck = en.cls.id;
      if (!byClass.has(ck)) byClass.set(ck, { cls: en.cls, items: [], hours: 0 });
      const cg = byClass.get(ck); cg.items.push(en); cg.hours += en.len;

      const tk = en.t ? en.t.id : '__none__';
      if (!byTeacher.has(tk)) byTeacher.set(tk, { t: en.t, items: [], hours: 0 });
      const tg = byTeacher.get(tk); tg.items.push(en); tg.hours += en.len;
    }

    const utab = S.ui.unTab || 'class';
    const tabs = `<div class="tabs" style="margin:10px 0 12px;display:inline-flex">
      <button data-act="unTab" data-v="class" class="${utab === 'class' ? 'on' : ''}">Sınıfa göre (${byClass.size} sınıf)</button>
      <button data-act="unTab" data-v="teacher" class="${utab === 'teacher' ? 'on' : ''}">Öğretmene göre (${byTeacher.size} öğretmen)</button>
      <button data-act="unTab" data-v="all" class="${utab === 'all' ? 'on' : ''}">Tüm liste (${entries.length} blok)</button>
    </div>`;

    let body = '';
    if (utab === 'class') {
      const groups = [...byClass.values()].sort((a, b) => a.cls.name.localeCompare(b.cls.name, 'tr'));
      body = `<div class="grid2">${groups.map(g => `<div class="card" style="background:var(--soft);border:0;padding:12px 14px">
        <div class="row" style="justify-content:space-between;margin-bottom:8px">
          <h3>${esc(g.cls.name)}</h3>
          <span class="pill err">${g.items.length} blok · ${g.hours} saat</span>
        </div>
        <div class="diag" style="gap:6px">${g.items.map(en => `<div class="msg warn" style="padding:8px 10px"><span class="ic">!</span><div>
          <b><span class="tag ${colorOf(en.cd.subj)}">${esc(SS(en.cd.subj))}</span> ${esc(SN(en.cd.subj))} · ${en.len} sa</b>
          <span class="small muted"> — ${esc(en.t ? en.t.name : 'Öğretmen atanmamış')}</span>
          ${en.df && en.df.guaranteed ? '<span class="guar-badge">✓ Kesin Çözüm</span>' : ''}
          <div class="sug">${en.msg}</div>
          ${renderInlineFix(en)}
          <div class="row small" style="gap:12px;margin-top:4px">${en.links.join('')}</div>
        </div><span></span></div>`).join('')}</div>
      </div>`).join('')}</div>`;
    } else if (utab === 'teacher') {
      const groups = [...byTeacher.values()].sort((a, b) => {
        if (!a.t) return -1; if (!b.t) return 1;
        return a.t.name.localeCompare(b.t.name, 'tr');
      });
      body = `<div class="grid2">${groups.map(g => `<div class="card" style="background:var(--soft);border:0;padding:12px 14px">
        <div class="row" style="justify-content:space-between;margin-bottom:8px">
          <div><h3>${esc(g.t ? g.t.name : 'Öğretmen Atanmamış Dersler')}</h3>${g.t ? `<small class="muted">${esc(g.t.branch || '')}</small>` : ''}</div>
          <span class="pill err">${g.items.length} blok · ${g.hours} saat</span>
        </div>
        <div class="diag" style="gap:6px">${g.items.map(en => `<div class="msg warn" style="padding:8px 10px"><span class="ic">!</span><div>
          <b>${esc(en.cls.name)}</b> · <span class="tag ${colorOf(en.cd.subj)}">${esc(SS(en.cd.subj))}</span> <b>${esc(SN(en.cd.subj))} · ${en.len} sa</b>
          ${en.df && en.df.guaranteed ? '<span class="guar-badge">✓ Kesin Çözüm</span>' : ''}
          <div class="sug">${en.msg}</div>
          ${renderInlineFix(en)}
          <div class="row small" style="gap:12px;margin-top:4px">${en.links.join('')}</div>
        </div><span></span></div>`).join('')}</div>
      </div>`).join('')}</div>`;
    } else {
      body = `<div class="diag">${entries.map(en => `<div class="msg warn"><span class="ic">!</span><div><b>${esc(en.cls.name)} · <span class="tag ${colorOf(en.cd.subj)}">${esc(SS(en.cd.subj))}</span> ${esc(SN(en.cd.subj))} · ${en.len} saat</b> <span class="small muted">${esc(en.t ? en.t.name : 'öğretmen yok')}</span>${en.df && en.df.guaranteed ? '<span class="guar-badge">✓ Kesin Çözüm</span>' : ''}<div class="sug">${en.msg}</div>${renderInlineFix(en)}<div class="row small" style="gap:14px;margin-top:6px">${en.links.join('')}</div></div><span></span></div>`).join('')}</div>`;
    }

    const sugHtml = S.ui.dtool === 'sug' ? '' : suggestionsPanelHtml(o, 0, false);

    return `<div class="card" style="margin-top:16px" id="reasons">
      <div class="row" style="justify-content:space-between">
        <div>
          <h2>Dağıtılamayan Dersler · ${entries.length} blok (${totHours} saat)</h2>
          <p class="small muted" style="margin-top:3px">${byClass.size} sınıf · ${byTeacher.size} öğretmen etkilendi. Her ders için doğrudan tam adres ve doğrulanmış kesin çözüm aşağıda gösterilmektedir.</p>
        </div>
      </div>
      ${sugHtml}
      ${tabs}${body}
    </div>`;
  }

  function suggestionsPanelHtml(o, errs, isTop) {
    const sug = getUnplacedSug();
    if (!sug || !o.un.length) {
      return `<div class="card" id="sugBox" style="background:var(--soft);border:1.5px solid light-dark(#d97706,#fbbf24);padding:14px 16px;margin:${isTop ? '0 0 12px' : '12px 0 14px'}">
        <div class="row" style="justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div>
            <h3 style="font-size:15px">Dağıtılamayan Dersler İçin Çözüm Önerileri</h3>
            <p class="small muted" style="margin-top:3px">${errs
              ? `Ön kontrolde ${errs} çakışma görünüyor. Dağıtım yaptığınızda yerleşmeyen her ders için tam adresli (Menü → Öğretmen/Sınıf → Gün/Saat) kesin çözümler burada listelenir.`
              : 'Şu an tüm dersler yerleşik durumda (dağıtılamayan ders yok). Çakışmalı bir durumda her ders için doğrudan adresli kesin çözüm önerileri burada otomatik açılır.'}</p>
          </div>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            ${errs ? `<button class="btn sm pri" data-act="relax" ${running ? 'disabled' : ''}>Otomatik Deneme ile Çözüm Bul</button>` : ''}
            <button class="btn sm" data-act="dtool" data-v="diag">Ön Kontrolü Aç</button>
          </div>
        </div>
        ${errs ? `<div class="diag" style="margin-top:10px">${diagHtml()}</div>` : ''}
        ${relax ? `<div class="msg info" style="margin-top:10px"><span class="ic">?</span><div><b>Otomatik Deneme Sonucu</b>${relaxHtml()}</div><span></span></div>` : ''}
      </div>`;
    }

    const directList = Array.isArray(sug.directFixes) ? sug.directFixes : [];
    const guarCnt = directList.filter(x => x.guaranteed).length;
    const sugTabs = [
      ['direct', '★ Kesin Çözümler (Tam Adresli)', directList],
      ['teacher', 'Öğretmen Bazında', sug.byTeacher],
      ['class', 'Sınıf Bazında', sug.byClass],
      ['day', 'Gün Bazında', sug.byDay],
      ['other', 'Diğer Öneriler', sug.other]
    ];
    let curSugTab = S.ui.sugTab || 'direct';
    if (!sugTabs.some(x => x[0] === curSugTab)) curSugTab = 'direct';
    const curList = (sugTabs.find(x => x[0] === curSugTab) || sugTabs[0])[2];

    const sugCards = curList.length
      ? `<div class="diag" style="gap:8px">${curList.map(item => {
          const sev = item.guaranteed ? 'ok' : (item.severity || 'info');
          const ic = item.guaranteed ? '✓' : (item.severity === 'err' ? '!' : item.severity === 'warn' ? '!' : '★');
          return `<div class="msg ${sev}" style="align-items:flex-start"><span class="ic">${ic}</span><div>
            <div><b>${esc(item.title)}</b>${item.guaranteed ? '<span class="guar-badge">✓ KESİN ÇÖZÜM · Doğrulandı</span>' : ''}</div>
            ${item.address ? `<div><span class="addr-badge">📍 Tam Adres: ${esc(item.address)}</span></div>` : ''}
            <div class="sug" style="margin-top:4px">${esc(item.detail)}</div>
            ${item.impact ? `<div class="small" style="margin-top:3px;font-weight:${item.guaranteed ? '700' : '500'};color:${item.guaranteed ? 'var(--ok)' : 'var(--mute)'}">${esc(item.impact)}</div>` : ''}
            ${item.actions && item.actions.length ? `<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">${renderSugActionButtons(item.actions)}</div>` : ''}
          </div><span></span></div>`;
        }).join('')}</div>`
      : `<p class="small muted" style="padding:8px 2px">Bu kategoride ek engel tespit edilmedi. “★ Kesin Çözümler (Tam Adresli)” sekmesini veya “Otomatik Deneme ile Çözüm Bul” düğmesini kullanabilirsiniz.</p>`;

    return `<div class="card" id="sugBox" style="background:var(--soft);border:1.5px solid light-dark(#059669,#34d399);padding:14px 16px;margin:${isTop ? '0 0 12px' : '12px 0 14px'}">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
        <div>
          <h3 style="font-size:15px">Dağıtılamayan Dersler İçin Tam Adresli Kesin Çözümler · ${sug.totalUnplaced} blok (${sug.totalHours} saat)${guarCnt ? ` · ${guarCnt} doğrulanmış anında çözüm` : ''}</h3>
          <p class="small muted" style="margin-top:3px">Her yerleşmeyen ders için <b>📍 Tam Adres</b> (Menü → Öğretmen/Şube → Gün ve Saat) ve kurallara göre simüle edilip doğrulanmış <b>✓ Kesin Çözüm</b> üretildi. Tek tıkla doğrudan uygulayıp yerleştirebilirsiniz.</p>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          ${guarCnt > 0 ? `<button class="btn sm pri" data-act="applyAllExactFixes" ${running ? 'disabled' : ''} title="Doğrulanmış kesin çözümleri sırayla uygulayıp yerleşmeyen dersleri anında tabloya yerleştirir">✓ Kesin Çözümleri Tek Tıkla Uygula (${guarCnt})</button>` : ''}
          <button class="btn sm ${guarCnt ? '' : 'pri'}" data-act="relax" ${running ? 'disabled' : ''} title="Kapalı saati olan öğretmenleri tek tek deneyerek tüm programı %100 çözen öğretmeni bulur">Otomatik Deneme ile Çözüm Bul</button>
          <button class="btn sm" data-act="fill" ${running ? 'disabled' : ''}>Dağıtılmayanları Dağıt</button>
          <button class="btn sm" data-act="solve" ${running ? 'disabled' : ''}>Baştan Dağıt</button>
        </div>
      </div>
      ${relax ? `<div class="msg info" style="margin-top:10px"><span class="ic">?</span><div><b>Otomatik Deneme Sonucu</b>${relaxHtml()}</div><span></span></div>` : ''}
      <div class="tabs" style="margin:10px 0 10px;display:inline-flex;flex-wrap:wrap">
        ${sugTabs.map(([k, lbl, arr]) => `<button data-act="sugTab" data-v="${k}" class="${curSugTab === k ? 'on' : ''}">${lbl} (${arr.length})</button>`).join('')}
      </div>
      ${sugCards}
    </div>`;
  }

  /* 7. Dağıtım ve Program (Otomatik Dağıtım + Elle Düzenleme + Toplu Kilitleme tek ekranda) */
  function lockToolsCard() {
    const lk = EP.lockedIds(S).length;
    return `<details class="card" style="margin-bottom:12px;padding:12px 16px"><summary><b>Toplu kilitleme araçları</b> <span class="small muted">· ${lk} kilitli blok · öğretmen, sınıf veya gün bazlı toplu kilitleme</span></summary>
      <div class="row" style="gap:8px;align-items:flex-end;margin-top:10px">
        <label class="f">Öğretmen<select id="lkT"><option value="">— seçin —</option>${S.teachers.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label>
        <button class="btn sm" data-act="lockByT" data-v="1">Kilitle</button><button class="btn sm ghost" data-act="lockByT" data-v="0">Aç</button>
        <label class="f">Sınıf<select id="lkC"><option value="">— seçin —</option>${S.classes.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
        <button class="btn sm" data-act="lockByC" data-v="1">Kilitle</button><button class="btn sm ghost" data-act="lockByC" data-v="0">Aç</button>
        <label class="f">Gün<select id="lkD">${GUN.slice(0, +S.school.D).map((g, i) => `<option value="${i}">${g}</option>`).join('')}</select></label>
        <button class="btn sm" data-act="lockByD" data-v="1">Kilitle</button><button class="btn sm ghost" data-act="lockByD" data-v="0">Aç</button>
        <button class="btn sm ghost" data-act="unlockAll" ${lk ? '' : 'disabled'}>Tüm Kilitleri Aç (${lk})</button>
      </div></details>`;
  }

  function snapScheduleMetrics(placeObj) {
    const prev = S.place;
    try {
      if (placeObj) S.place = placeObj;
      const D = +S.school.D || 5;
      const o = EP.occ(S), tot = o.m.blocks.length, pl = tot - o.un.length;
      const q = EP.quality(S);
      const gaps = q.reduce((a, x) => a + (x.gaps || 0), 0);
      const freeDays = q.reduce((a, x) => a + (x.load > 0 ? Math.max(0, D - (x.days || 0)) : 0), 0);
      return { tot, pl, un: o.un.length, gaps, freeDays };
    } finally {
      S.place = prev;
    }
  }

  /* Alternatif sekmesine özgü (bağımsız) program girdileri:
   * Öğretmenler ve Müsaitlik, Dersler ve Bloklar, Ders Görevlendirmeleri, Kural ve Kısıt Yönetimi.
   * Okul, şube/sınıf, derslik gibi temel kadro verisi tüm alternatiflerde ortaktır. */
  const ALT_CFG_KEYS = ['teachers', 'classes', 'rooms', 'buildings', 'subjects', 'cards', 'rules', 'blk', 'blkMode', 'duty', 'custom', 'customClubs', 'rehSlot'];
  const ALT_META_KEYS = ['lastSolvedHash', 'pendingChangeMenus', 'dismissedChangeHash'];
  const ALT_EDIT_STEPS = ['teachers', 'subjects', 'assignments', 'constraints'];

  function altCfgSnap() {
    const cfg = {};
    for (const k of ALT_CFG_KEYS) if (S[k] !== undefined) cfg[k] = JSON.parse(JSON.stringify(S[k]));
    return cfg;
  }
  function altMetaSnap() {
    const meta = {};
    for (const k of ALT_META_KEYS) if (S[k] !== undefined) meta[k] = JSON.parse(JSON.stringify(S[k]));
    return meta;
  }
  function altCfgApply(cfg, meta) {
    if (cfg) for (const k of ALT_CFG_KEYS) {
      if (Object.prototype.hasOwnProperty.call(cfg, k) && cfg[k] !== undefined) S[k] = JSON.parse(JSON.stringify(cfg[k]));
    }
    if (Array.isArray(S.rules) && typeof EP.ensureCoreRules === 'function') EP.ensureCoreRules(S.rules);
    if (meta) for (const k of ALT_META_KEYS) {
      if (Object.prototype.hasOwnProperty.call(meta, k)) S[k] = JSON.parse(JSON.stringify(meta[k]));
      else delete S[k];
    }
  }
  /* Girdi ve yerleşim senkronu: diğer menülerde yapılan saat kapatma / boşa düşürme değişikliklerini de aktif sekmeye yazar */
  function syncAltCfgOnly() {
    if (!S || !Array.isArray(S.altPlans) || !S.altPlans.length) return;
    const cur = S.altPlans.find(p => p.id === (S.ui.altTabId || S.activeAltId));
    if (!cur) return;
    cur.cfg = altCfgSnap();
    cur.meta = altMetaSnap();
    cur.place = JSON.parse(JSON.stringify(S.place || {}));
    cur.stats = snapScheduleMetrics(S.place);
  }

  function ensureAltTabsInitialized() {
    S.altPlans = Array.isArray(S.altPlans) ? S.altPlans : [];
    if (!S.altPlans.length) {
      const mainId = 'alt_main_' + Date.now().toString(36);
      S.altPlans.push({
        id: mainId,
        name: 'Ana Program',
        createdAt: S.lastSolvedAt || new Date().toISOString(),
        place: JSON.parse(JSON.stringify(S.place || {})),
        last: S.last ? JSON.parse(JSON.stringify(S.last)) : null,
        stats: snapScheduleMetrics(S.place),
        qualityScore: S.last && S.last.qualityScore != null ? S.last.qualityScore : null,
        cfg: altCfgSnap(),
        meta: altMetaSnap()
      });
      S.activeAltId = mainId;
      S.ui.altTabId = mainId;
    }
    if (!S.activeAltId || !S.altPlans.some(p => p.id === S.activeAltId)) {
      S.activeAltId = S.altPlans[0].id;
    }
    if (!S.ui.altTabId || !S.altPlans.some(p => p.id === S.ui.altTabId)) {
      S.ui.altTabId = S.activeAltId;
    }
    // Eski sürümden gelen sekmeler: mevcut girdileri kendi bağımsız kopyaları olarak al
    for (const p of S.altPlans) {
      if (!p.cfg) { p.cfg = altCfgSnap(); p.meta = altMetaSnap(); }
    }
  }

  function syncActiveAltTabFromState() {
    if (!S || !Array.isArray(S.altPlans) || !S.altPlans.length) return;
    const curId = S.ui.altTabId || S.activeAltId;
    const cur = S.altPlans.find(p => p.id === curId);
    if (!cur) return;
    cur.place = JSON.parse(JSON.stringify(S.place || {}));
    cur.last = S.last ? JSON.parse(JSON.stringify(S.last)) : null;
    cur.cfg = altCfgSnap();
    cur.meta = altMetaSnap();
    cur.stats = snapScheduleMetrics(S.place);
    cur.qualityScore = S.last && S.last.qualityScore != null ? S.last.qualityScore : cur.qualityScore;
  }

  function loadAltTabIntoState(targetId) {
    if (!S || !Array.isArray(S.altPlans)) return;
    const tgt = S.altPlans.find(p => p.id === targetId);
    if (!tgt) return;
    altCfgApply(tgt.cfg, tgt.meta);
    S.place = JSON.parse(JSON.stringify(tgt.place || {}));
    S.last = tgt.last ? JSON.parse(JSON.stringify(tgt.last)) : null;
    S.ui.altTabId = tgt.id;
    bumpDataRev();
  }

  function restoreMainAltBeforeLeaving() {
    if (!S || !Array.isArray(S.altPlans) || !S.altPlans.length) return;
    syncActiveAltTabFromState();
    if (S.activeAltId && S.ui.altTabId !== S.activeAltId) {
      loadAltTabIntoState(S.activeAltId);
    }
  }

  function freeDayAdvisorHtml() {
    const rec = getFreeDayRec();
    if (!rec) return '';
    const D = +S.school.D || 5;
    const autoOn = Boolean(S.ui.autoFreeDays);
    const solverTargetCnt = (S.teachers || []).filter(t => Number(t.wantFreeDays || 0) > 0).length;
    const dayChips = (rec.dayStats || []).map(ds => {
      const tone = ds.slack >= 10 ? 'ok' : ds.slack >= 0 ? 'warn' : 'err';
      return `<div class="kpi" style="padding:9px 11px">
        <small>${esc(ds.name)}</small>
        <b style="font-size:17px;color:var(--${tone})">${ds.slack >= 0 ? '+' + ds.slack : ds.slack} sa</b>
        <span>Talep ${ds.classDemand} · Arz ${ds.teacherSupply} · ${ds.closedTeachers} kapalı</span>
      </div>`;
    }).join('');

    const allRows = [
      ...rec.safeList.map(x => Object.assign({ grp: 'safe' }, x)),
      ...rec.solverOnlyList.map(x => Object.assign({ grp: 'solver' }, x)),
      ...rec.alreadyList.map(x => Object.assign({ grp: 'already' }, x)),
      ...rec.ineligibleList.map(x => Object.assign({ grp: 'ineligible' }, x))
    ];

    const badgeFor = r => r.grp === 'safe'
      ? '<span class="pill ok">Güvenli Öneri</span>'
      : r.grp === 'solver'
        ? '<span class="pill warn">Esnek (Çözücü)</span>'
        : r.grp === 'already'
          ? '<span class="pill" style="background:var(--infoBg);color:var(--info)">Boş Günü Var</span>'
          : '<span class="pill err">Uygun Değil</span>';

    const targetSelectFor = r => {
      const tid = r.teacher.id;
      const wf = Math.max(0, Math.min(Math.min(4, D - 1), Number(r.teacher.wantFreeDays || 0)));
      const mf = Number(r.maxFreeDays || 0);
      const opts = [0, 1, 2, 3, 4].filter(n => n === 0 || n < D).map(n => {
        const lbl = n === 0 ? '0 (Özel hedef yok)' : `${n} boş gün${n <= mf ? '' : ' (yük fazla)'}`;
        return `<option value="${n}" ${wf === n ? 'selected' : ''}>${lbl}</option>`;
      }).join('');
      return `<select data-t="${tid}" data-f="wantFreeDays" style="min-height:30px;padding:3px 6px;font-size:12px" title="Öğretmenler > Otomatik Boş Gün (Çözücü Seçsin) hedefi ile doğrudan senkronize">${opts}</select>`;
    };

    const actionFor = r => {
      const tid = r.teacher.id;
      if (r.grp === 'safe') {
        return `<div class="row" style="gap:5px;justify-content:flex-end;flex-wrap:nowrap">
          <button class="btn sm free-pill" data-act="closeRecFreeDay" data-id="${tid}" data-d="${r.recommendedDay}" title="${esc(r.teacher.name)} için ${esc(r.recommendedDayName)} gününü kapat">${esc(r.recommendedDayName)} Kapat</button>
          <button class="btn sm" data-act="setSolverFreeDay" data-id="${tid}" title="Sabit gün kapatmadan çözücünün en uygun günü seçmesini iste">1 Hedefle</button>
        </div>`;
      }
      if (r.grp === 'solver') {
        return `<div class="row" style="gap:5px;justify-content:flex-end;flex-wrap:nowrap">
          <button class="btn sm pri" data-act="setSolverFreeDay" data-id="${tid}" title="Dağıtım sırasında çözücüye boş gün hedefi ver">Hedef Ver</button>
          ${r.recommendedDay >= 0 ? `<button class="btn sm ghost" data-act="closeRecFreeDay" data-id="${tid}" data-d="${r.recommendedDay}" title="İsterseniz sabit ${esc(r.recommendedDayName)} gününü kapatabilirsiniz">${esc(r.recommendedDayName)} Kapat</button>` : ''}
        </div>`;
      }
      if (r.grp === 'already' && r.wantFreeDays > 0 && (!r.closedDays || !r.closedDays.length)) {
        return `<button class="btn sm ghost" data-act="clearSolverFreeDay" data-id="${tid}">Hedefi Kaldır</button>`;
      }
      return '<span class="small muted">—</span>';
    };

    const maxEligibleCnt = allRows.filter(r => Number(r.maxFreeDays || 0) > (Array.isArray(r.closedDays) ? r.closedDays.length : 0)).length;

    return `<div class="card" id="freeDaySugBox" style="margin-bottom:12px;padding:14px 16px;border:2px solid light-dark(#059669,#34d399)">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:10px">
        <div>
          <h3 style="margin:0">Öğretmenlere Maksimum Boş Gün &amp; Otomatik Hedef (1–4)</h3>
          <p class="small muted" style="margin-top:3px">Öğretmenlerin ders yükü, okulun gün bazlı ders talebi ve <b>Öğretmenler → Otomatik Boş Gün (Çözücü Seçsin)</b> hedefleri birbirine bağlı olarak yönetilir.</p>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button class="btn sm pri" data-act="enableAutoFreeAndSolve" ${running ? 'disabled' : ''} title="Maksimum boş gün modunu etkinleştirip hemen dağıtım başlatır">Maksimum Boş Günle Dağıt</button>
          <button class="btn sm free-pill" data-act="applyRecFreeDaysMaxSolver" ${!maxEligibleCnt ? 'disabled' : ''} title="Her uygun öğretmene yükünün izin verdiği en fazla (1–4) otomatik boş gün hedefini atar ve Maksimum Boş Gün modunu açar">Maksimum Hedef Ata (1–4)</button>
          <button class="btn sm" data-act="applyRecFreeDaysClose" ${!rec.safeList.length ? 'disabled' : ''} title="Okul yükü ve branş dengesi açısından güvenli görünen öğretmenlerin önerilen günlerini kapatır">Güvenli Önerilenleri Kapat (${rec.safeList.length})</button>
          <button class="btn sm" data-act="applyRecFreeDaysSolver" ${!rec.recommendedCount ? 'disabled' : ''} title="Önerilen uygun öğretmenlere en az 1 esnek boş gün hedefi tanımlar">Önerilenlere Çözücü Hedefi Ata (${rec.recommendedCount})</button>
          ${solverTargetCnt ? `<button class="btn sm ghost" data-act="clearAllFreeDayTargets">Hedefleri Sıfırla (${solverTargetCnt})</button>` : ''}
        </div>
      </div>

      <div class="msg ${autoOn ? 'ok' : 'info'}" style="margin-bottom:10px">
        <span class="ic">${autoOn ? '✓' : 'i'}</span>
        <div>
          <b>Maksimum Boş Gün Modu: ${autoOn ? 'AÇIK' : 'KAPALI'}${solverTargetCnt ? ` · ${solverTargetCnt} öğretmende bireysel (1–4) hedef aktif` : ''}</b>
          <div class="sug">${autoOn
            ? 'Dağıtım başlatıldığında tüm uygun öğretmenlere kısıtlar izin verdiği ölçüde mümkün olan maksimum sayıda (1–4) boş gün otomatik verilir; Öğretmenler sayfasındaki Otomatik Boş Gün (1–4) seçimleriyle birlikte çalışır.'
            : 'Yukarıdaki “Maksimum boş gün” kutucuğunu işaretlediğinizde veya Öğretmenler sayfasından 1–4 arası boş gün hedefi seçtiğinizde çözücü mümkün olan maksimum boş günü oluşturur.'}</div>
        </div>
        <span class="pill ok">${rec.safeList.length} güvenli · ${rec.solverOnlyList.length} esnek</span>
      </div>

      <div class="small muted" style="font-weight:700;margin-bottom:6px">Okulun Günlük Ders Yükü ve Öğretmen Arz Dengesi:</div>
      <div class="kpis" style="margin-bottom:12px">${dayChips}</div>

      ${allRows.length ? `<div class="scroll" style="max-height:340px;overflow:auto;border:1px solid var(--line);border-radius:10px">
        <table class="tbl tbl-compact">
          <thead><tr><th>Öğretmen</th><th>Branş</th><th class="n">Yük</th><th>Durum</th><th>Çözücü Hedefi (1–4)</th><th>Önerilen Boş Gün &amp; Analiz</th><th style="text-align:right">İşlem</th></tr></thead>
          <tbody>
            ${allRows.map(r => `<tr>
              <td><b>${esc(r.teacher.name)}</b></td>
              <td class="small muted">${esc(r.teacher.branch || '—')}</td>
              <td class="n">${r.load}/${r.openTotal} sa</td>
              <td>${badgeFor(r)}</td>
              <td>${targetSelectFor(r)}</td>
              <td class="small">${r.recommendedDayName ? `<b>${esc(r.recommendedDayName)}</b> — ` : ''}${esc(r.reason)}${Number(r.maxFreeDays || 0) > 1 ? ` <span class="muted">(Maks: ${r.maxFreeDays} gün)</span>` : ''}</td>
              <td style="text-align:right;white-space:nowrap">${actionFor(r)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>` : '<div class="empty">Henüz öğretmen eklenmemiş.</div>'}
    </div>`;
  }

  function vDagitim() {
    const o = getOcc(), tot = o.m.blocks.length, pl = tot - o.un.length, L = S.last;
    const errs = pc.filter(x => x.lvl === 'err').length;
    const warns = pc.filter(x => x.lvl === 'warn').length;
    const lkCnt = EP.lockedIds(S).length;
    const plansCnt = Array.isArray(S.savedPlans) ? S.savedPlans.length : 0;
    const dtool = S.ui.dtool || (errs ? 'diag' : '');
    const dirty = hasPendingScheduleChanges();
    const dirtyMenus = (S.pendingChangeMenus && S.pendingChangeMenus.length) ? S.pendingChangeMenus.join(', ') : 'Program girdileri';
    const freeRec = getFreeDayRec();
    const freeRecCnt = freeRec ? freeRec.recommendedCount : 0;
    const solverTargetCnt = (S.teachers || []).filter(t => Number(t.wantFreeDays || 0) > 0).length;
    const curPrio = S.ui.prio || 'gaps_max';

    const plans = Array.isArray(S.altPlans) && S.altPlans.length ? S.altPlans : null;
    const curTabId = plans ? (S.ui.altTabId || S.activeAltId || plans[0].id) : '__single__';
    const curPlan = plans ? (plans.find(p => p.id === curTabId) || plans[0]) : null;
    const mainPlan = plans ? (plans.find(p => p.id === S.activeAltId) || plans[0]) : null;
    const isMainTab = !plans || (curPlan && curPlan.id === S.activeAltId);

    // Yan yana sekmeler: [ ★ Ana Program ] [ Alternatif #2 ] [ Alternatif #3 ] [ + Yeni Alternatif ]
    const tabBar = `<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:12px;gap:8px;flex-wrap:wrap">
      <div class="tabs" style="display:inline-flex;flex-wrap:wrap">
        ${plans
          ? plans.map(p => {
              const isM = p.id === S.activeAltId;
              const isOn = p.id === curTabId;
              const st = isOn ? { pl, tot } : (p.stats || { pl: 0, tot });
              return `<button data-act="altSwitch" data-id="${p.id}" class="${isOn ? 'on' : ''}" ${running ? 'disabled' : ''}>${isM ? '★ ' : ''}${esc(p.name)} <span class="small muted" style="font-weight:500">(${st.pl}/${st.tot})</span></button>`;
            }).join('')
          : `<button class="on">★ Ana Program <span class="small muted" style="font-weight:500">(${pl}/${tot})</span></button>`}
        <button data-act="altAddTab" ${running ? 'disabled' : ''} style="color:var(--info);font-weight:700" title="Mevcut Ana Programı bozmadan yeni bir alternatif çalışma sekmesi aç">+ Yeni Alternatif</button>
      </div>
      ${plans && curPlan && !isMainTab ? (() => {
        const curM = snapScheduleMetrics(S.place);
        const mainPlace = (mainPlan && mainPlan.place) || {};
        const keys = new Set([...Object.keys(S.place || {}), ...Object.keys(mainPlace)]);
        let diff = 0;
        for (const k of keys) {
          const a = (S.place || {})[k], b = mainPlace[k];
          if (!a || !b || a.d !== b.d || a.p !== b.p) diff++;
        }
        return `<div class="row" style="gap:6px;flex-wrap:wrap">
          <input data-altname="${curPlan.id}" value="${esc(curPlan.name)}" title="Sekme adını düzenle" style="min-height:34px;max-width:170px;font-size:13px;font-weight:600">
          <span class="pill" style="background:var(--infoBg);color:var(--info)" title="Boş pencere ve Ana Programla blok farkı">${curM.gaps} boş · ${diff} blok fark</span>
          <button class="btn sm" data-act="comparePlans" data-a="${esc(mainPlan.id)}" data-b="${esc(curPlan.id)}" ${running ? 'disabled' : ''} title="Ana Program ile bu alternatifi sınıf, öğretmen ve çarşaf bazında görsel/yazılı karşılaştır">⇄ Ana Programla Karşılaştır</button>
          <button class="btn sm pri" data-act="altSetMain" data-id="${curPlan.id}" ${running ? 'disabled' : ''}>★ Ana Program Yap</button>
          <button class="btn sm danger-ghost" data-act="altDel" data-id="${curPlan.id}" ${running ? 'disabled' : ''}>Sekmeyi Sil</button>
        </div>`;
      })() : (plans && curPlan ? `<div class="row" style="gap:6px;flex-wrap:wrap">
        <span class="pill ok">★ Aktif Ana Program</span>
        ${(plans.length >= 2 || plansCnt > 0) ? `<button class="btn sm" data-act="comparePlans" data-a="${esc(mainPlan.id)}" data-b="${esc((plans.find(p => p.id !== mainPlan.id) || {}).id || '')}" ${running ? 'disabled' : ''} title="Ana Program ile alternatif veya kayıtlı dağıtımları sınıf, öğretmen ve çarşaf bazında karşılaştır">⇄ Karşılaştır (Görsel &amp; Yazı)</button>` : ''}
      </div>` : '')}
    </div>`;

    const changeBanner = dirty ? `<div class="msg warn" id="changeAlertBanner" style="margin-bottom:12px">
      <span class="ic">!</span>
      <div>
        <b>Değişiklik Algılandı (${esc(dirtyMenus)}) — Yeniden Dağıtım Önerilir</b>
        <div class="sug">Mevcut programınız son değişikliklerden önce dağıtılmıştı. Değişiklikleri mevcut programınızı bozmadan yeni bir sekmede denemek için <b>+ Yeni Alternatif</b> açabilir, doğrudan <b>Baştan dağıt</b> yapabilir veya uyarıyı geçici olarak kapatabilirsiniz.</div>
      </div>
      <div class="row" style="gap:6px;flex-wrap:nowrap">
        <button class="btn sm pri" data-act="altAddTab" ${running ? 'disabled' : ''}>+ Yeni Alternatif Aç</button>
        <button class="btn sm" data-act="solve" ${running || !tot ? 'disabled' : ''}>Yeniden Dağıt</button>
        <button class="btn sm ghost" data-act="dismissChangeBanner" title="Uyarıyı kapat (yeni bir değişiklik yapıldığında tekrar görünür)">Kapat ✕</button>
      </div>
    </div>` : '';

    const altInfoStrip = !isMainTab && curPlan ? `<div class="msg info" style="margin-bottom:10px">
      <span class="ic">i</span>
      <div><b>${esc(curPlan.name)}</b> sekmesindesiniz — burada yaptığınız dağıtım, iyileştirme, kilitleme ve sürükle-bırak değişiklikleri <b>★ Ana Program</b>'ı etkilemez. Hazır olduğunuzda sağ üstten <b>★ Ana Program Yap</b> diyerek onaylayabilirsiniz.</div>
      <span></span>
    </div>` : '';

    const eng = `<div class="card" style="margin-bottom:10px;padding:12px 16px">
      <div class="row" style="justify-content:space-between;gap:8px">
        <div class="row" style="gap:6px">
          <button class="btn sm pri" data-act="solve" ${running || !tot ? 'disabled' : ''}>Baştan dağıt</button>
          <button class="btn sm" data-act="fill" ${running || !o.un.length ? 'disabled' : ''}>Dağıtılmayanları dağıt</button>
          <button class="btn sm" data-act="improve" ${running || !pl || !tot ? 'disabled' : ''} title="Mevcut yerleşimi bozmadan tüm optimizasyon motorlarını (OR-Tools CP-SAT + Timefold + Çoklu Motor Portföyü) kullanarak öğretmen boşluklarını (0 pencere), boş günleri ve günlük dengeyi maksimum iyileştirir">İyileştir</button>
          ${running ? `<button class="btn sm danger-ghost" data-act="stop">Durdur</button>
          <button class="btn sm" data-act="maxFinish" title="Şu ana kadar dağıtılan dersleri şablona işler ve bitirir; yerleşmeyenler altta listelenir">Maksimumda bitir</button>` : ''}
          <button class="btn sm" data-act="quickSavePlan" ${running || !pl ? 'disabled' : ''} title="Mevcut ders dağıtımını kayıtlı dağıtımlar listesine ekler (Ctrl+S)">Dağıtımı Kaydet</button>
          <button class="btn sm ghost" data-act="verify">Kontrol et</button>
          <button class="btn sm danger-ghost" data-act="clearPlan" ${running || !pl ? 'disabled' : ''}>Temizle</button>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
          <label class="chip ${S.ui.autoFreeDays ? 'on' : ''}" style="min-height:34px;border-color:light-dark(#059669,#34d399)" title="Öğretmenler sayfasındaki 'Otomatik Boş Gün (1–4)' seçimleriyle paralel çalışır; kısıtlar elverdiğince her öğretmene mümkün olan maksimum boş günü (1–4) oluşturur">
            <input type="checkbox" data-ui="autoFreeDays" ${S.ui.autoFreeDays ? 'checked' : ''}> Maksimum boş gün${solverTargetCnt ? ` <span class="small muted">(${solverTargetCnt} öğr. 1–4)</span>` : ''}
          </label>
          <select data-ui="prio" style="min-height:34px;font-size:13px" aria-label="Öncelik" title="Öğretmen boşluk (pencere) azaltma düzeyi">
            <option value="gaps_max" ${curPrio === 'gaps_max' ? 'selected' : ''}>Öğretmen boşluklarını maksimum azalt (0 pencere)</option>
            <option value="gaps" ${curPrio === 'gaps' ? 'selected' : ''}>Boşlukları azalt (dengeli)</option>
            <option value="bal" ${curPrio === 'bal' ? 'selected' : ''}>Günlere dengeli dağıt</option>
          </select>
          <select data-ui="time" style="min-height:34px;font-size:13px" aria-label="Süre sınırı" title="Süre sınırı (Otomatik seçildiğinde dağıtım tamamlanınca çalışma kendiliğinden biter)">${EP.TIME_PRESETS.map(([v, l]) => `<option value="${v}" ${(S.ui.time == null ? -1 : Number(S.ui.time)) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </div>
      </div>
      <div class="stats" style="margin-top:8px;padding-top:8px">
        <div><small>Yerleşen blok</small><b id="kPl">${running ? Math.min(live.total || tot, live.placed || 0) : pl} / ${running ? (live.total || tot) : tot}</b><div class="bar"><i id="kBar" style="width:${tot ? Math.round(100 * (running ? Math.min(live.total || tot, live.placed || 0) : pl) / (running ? (live.total || tot) : tot)) : 0}%"></i></div></div>
        <div><small>Yerleşmeyen</small><b id="kUn" style="color:${o.un.length && !running ? 'var(--err)' : 'inherit'}">${running ? Math.max(0, (live.total || tot) - (live.placed || 0)) : o.un.length}</b></div>
        <div><small>Kalite / Durum</small><b id="kNd">${running ? (live.qualityScore != null ? `${live.kind === 'improve' && live.baseQuality != null && live.qualityScore >= live.baseQuality ? `${live.baseQuality} → ` : ''}${live.qualityScore}/100${live.solutionsFound ? ` (#${live.solutionsFound})` : ''}` : ((live.placed || 0) < (live.total || tot) ? `Bloklar yerleştiriliyor (%${Math.round(100 * (live.placed || 0) / Math.max(1, live.total || tot))})…` : 'Optimize ediliyor…')) : (L && L.qualityScore != null ? L.qualityScore + '/100' : (pl === tot && tot ? 'Tam' : '—'))}</b></div>
        <div><small>Süre</small><b id="kMs">${running ? fmtMs(live.ms) : L ? fmtMs(L.ms) : '—'}</b> <span id="kSt" class="small muted">${L && !running ? esc(L.note || '') : (running ? esc(live.status || 'En iyi program aranıyor…') : '')}</span></div>
      </div></div>`;

    const toolBar = `<div class="dtools">
      <button class="btn sm ${errs ? 'err-pill' : ''} ${dtool === 'diag' ? 'on' : ''}" data-act="dtool" data-v="diag">Ön Kontrol: ${errs ? errs + ' çakışma' : warns ? 'çakışma yok, ' + warns + ' uyarı' : 'temiz ✓'}</button>
      <button class="btn sm sug-pill ${dtool === 'sug' ? 'on' : ''}" data-act="dtool" data-v="sug" title="Dağıtılamayan dersler için öğretmen, sınıf, gün ve kural bazlı çözüm önerileri">Çözüm Önerileri${o.un.length ? ` (${o.un.length} blok)` : errs ? ` (${errs} çakışma)` : ''}</button>
      <button class="btn sm free-pill ${dtool === 'freeday' ? 'on' : ''}" data-act="dtool" data-v="freeday" title="Öğretmen yükü, okul yükü ve Öğretmenler sayfası (1–4) hedefleriyle bağlantılı akıllı boş gün yönetimi">Boş Gün &amp; Maks. Öneri${freeRecCnt || solverTargetCnt ? ` (${freeRecCnt || solverTargetCnt})` : ''}</button>
      <button class="btn sm ${dtool === 'reh' ? 'on' : ''}" data-act="dtool" data-v="reh">Ortak Rehberlik Saati</button>
      <button class="btn sm ${dtool === 'lock' ? 'on' : ''}" data-act="dtool" data-v="lock">Toplu Kilitleme (${lkCnt})</button>
      <button class="btn sm ${dtool === 'saved' ? 'on' : ''}" data-act="dtool" data-v="saved">Kayıtlı Dağıtımlar (${plansCnt})</button>
      ${((plans && plans.length >= 2) || plansCnt) ? `<button class="btn sm ghost" data-act="comparePlans">⇄ Karşılaştır</button>` : ''}
    </div>`;

    let activePanel = '';
    if (dtool === 'diag') {
      activePanel = `<div class="card" id="diagBox" style="margin-bottom:12px;padding:12px 16px"><div class="diag">${diagHtml()}
        ${(errs || (L && L.status === 'partial')) ? `<div class="msg info"><span class="ic">?</span><div><b>Hangi öğretmenin kapalı saatini açarsam çözülür?</b><div class="sug">Kapalı saati olan her öğretmen için kısa deneme yapılarak sorunu tek başına çözen öğretmenler bulunur.</div>${relaxHtml()}</div><button class="btn sm" data-act="relax" ${running ? 'disabled' : ''}>Öneri bul</button></div>` : ''}
      </div></div>`;
    } else if (dtool === 'sug') {
      activePanel = suggestionsPanelHtml(o, errs, true);
    } else if (dtool === 'freeday') {
      activePanel = freeDayAdvisorHtml();
    } else if (dtool === 'reh') {
      activePanel = rehSlotCard(true);
    } else if (dtool === 'lock') {
      activePanel = lockToolsCard().replace('<details class="card"', '<details class="card" open');
    } else if (dtool === 'saved') {
      activePanel = savedPlansCard(true).replace('<details class="card"', '<details class="card" open');
    }

    const showCompMini = !running && pl > 0 && (pl === tot || pl > lkCnt || Boolean(L));
    return H('Dağıtım ve Program', 'Üstten yan yana alternatif sekmeler açıp her birinde bağımsız dağıtım yapabilir, beğendiğinizi ★ Ana Program olarak belirleyebilirsiniz. Dolu derse çift tıklayarak kilitleyin/açın.') +
      tabBar + changeBanner + altInfoStrip + eng + (showCompMini ? ruleComplianceCardHtml(false) : '') + toolBar + activePanel + board(o, true) + reasonsHtml(o);
  }

  /* 8. Haftalık Ders Programları */
  function vTimetables() {
    const o = getOcc(), lkCnt = EP.lockedIds(S).length, openLk = Boolean(S.ui.ttLockOpen);
    const bar = `<div class="dtools">
      <button class="btn sm ${openLk ? 'on' : ''}" data-act="ttLock">Toplu Kilitleme (${lkCnt})</button>
    </div>`;
    return H('Haftalık Ders Programları', 'Sınıf, öğretmen, derslik ve tam çarşaf görünümleri. Gün başlığına çift tıklayarak günü kapatıp açabilir, boş hücreye çift tıklayarak saati kapatıp açabilir, dolu derse çift tıklayarak kilitleyebilirsiniz.',
      `<button class="btn pri" data-step="reports">Resmi Belge Önizle / Yazdır</button>`) + bar + (openLk ? lockToolsCard().replace('<details class="card"', '<details class="card" open') : '') + board(o, true);
  }

  /* 9. Analiz, 10. Okul Nöbeti, 11. Raporlar (EP.vRapor), 12-15. Operasyonel Görünümler -> ui-ops.js */

  /* =========================================================================
   * YÜZEN BAĞLAM MENÜSÜ (#pop) & SAĞ TIK DERS EKLEME MENÜSÜ (addMenuHtml)
   * ========================================================================= */
  const popEl = document.createElement('div'); popEl.id = 'pop'; document.body.appendChild(popEl);
  function closePop() { pop = null; popEl.innerHTML = ''; popEl.className = ''; }
  function entOf(kind, id) { return kind === 'c' ? S.classes.find(x => x.id === id) : kind === 't' ? S.teachers.find(x => x.id === id) : (S.rooms || []).find(x => x.id === id); }
  function slotClosed(kind, e, key) { return (kind === 'c' || kind === 'r') ? (e.closed || []).includes(key) : (e.av || {})[key] === 1; }

  function pmEntries(cls) {
    const T = EP.typeOf(S), g = cls.grade, cards = S.cards.filter(x => x.classId === cls.id), out = { z: [], s: [], e: [] }, seen = new Set();
    const so = n => g >= 1 && g <= 4 && EP.SO_SET.has(n);
    for (const z of EP.zFor(S, T, g)) { const k = EP.findSubj(S, z.name, so(z.name)), cd = k && cards.find(x => x.subj === k && x.kind !== 'secmeli'); if (cd) seen.add(cd.id); out.z.push({ name: z.name, hours: [z.hours], kind: 'zorunlu', card: cd || null }); }
    for (const p of EP.poolFor(S, T, g)) { const k = EP.findSubj(S, p.name, false), cd = k && cards.find(x => x.subj === k && x.kind === 'secmeli'); if (cd) seen.add(cd.id); out.s.push({ name: p.name, hours: p.opts, kind: 'secmeli', card: cd || null }); }
    for (const cd of cards) if (!seen.has(cd.id)) (cd.kind === 'secmeli' ? out.s : cd.kind === 'zorunlu' ? out.z : out.e).push({ name: SN(cd.subj), hours: [+cd.hours], kind: cd.kind, card: cd });
    return out;
  }

  function addMenuHtml() {
    const P = +S.school.P, x = pop.key.split('-').map(Number), s0 = x[0] * P + x[1], e = entOf(pop.kind, pop.ent);
    if (!e || pop.kind === 'r') return '';
    const head = `<div><b>${esc(e.name)}</b> <span class="small muted">· ${GUN[x[0]]}, ${x[1] + 1}. ders</span><div class="small muted">Ders ekle veya yerleştir</div></div>`;
    if (slotClosed(pop.kind, e, pop.key)) return head + `<p class="small muted">Bu saat kapalı. Ders eklemek için önce saati açın.</p><button class="btn sm" data-act="pSlot">Bu saati aç</button>`;
    const o = EP.occ(S);
    const cls = pop.kind === 'c' ? e : S.classes.find(c => c.id === pop.cls), tch = pop.kind === 't' ? e : null;
    let h = head;
    if (tch) {
      h += `<label class="f">Sınıf<select data-pcls="1"><option value="">— sınıf seçin —</option>${S.classes.map(c => { const f = (o.cG[c.id] || {})[pop.key]; return `<option value="${c.id}" ${pop.cls === c.id ? 'selected' : ''} ${f ? 'disabled' : ''}>${esc(c.name)}${f ? ' · dolu (' + esc(SS(f.card.subj)) + ')' : ''}</option>`; }).join('')}</select></label>`;
      if (!cls) return h + '<p class="small muted">Bu saat boş olan bir sınıf seçin.</p>';
    }
    if ((o.cG[cls.id] || {})[pop.key]) return h + `<p class="small muted">${esc(cls.name)} sınıfının bu saati dolu.</p>`;
    const { m, c } = EP.placedCore(S), E = pmEntries(cls), st = EP.clsStat(S, cls);
    const row = en => {
      const cd = en.card, q = (en.name + ' ' + (cd ? SS(cd.subj) : '')).toLocaleLowerCase('tr'); let body = '';
      if (cd) {
        const t = S.teachers.find(z => z.id === cd.teacherId), parts = EP.parsePat(cd.pattern, cd.hours), other = tch && cd.teacherId && cd.teacherId !== tch.id;
        const chips = parts.map((len, k) => {
          const id = cd.id + ':' + k, i = m.bid.indexOf(id); if (i < 0) return '';
          if (c.pos[i] >= 0) { const pl = S.place[id]; return `<span class="tag" style="background:var(--soft)">×${len} ✓ ${pl ? GUN[pl.d].slice(0, 3) + ' ' + (pl.p + 1) : ''}</span>`; }
          if (!cd.teacherId) return `<span class="tag" style="background:var(--warnBg);color:var(--warn)">×${len} öğretmensiz</span>`;
          if (!other && c.valid(i, s0)) return `<button class="btn sm pri" data-act="pmPlace" data-id="${id}" style="width:auto">×${len} buraya</button>`;
          const why = other ? 'Bu ders başka öğretmende' : EP.whyAt(S, m, c, i, s0);
          const closedT = t && !other && Array.from({ length: len }, (_, q2) => x[0] + '-' + (x[1] + q2)).some(kk => (t.av || {})[kk] === 1);
          return `<button class="btn sm" disabled style="width:auto">×${len} buraya</button><div class="small" style="width:100%;color:var(--err)">Yerleşmez: ${esc(why)}.</div>${closedT ? `<button class="btn sm" data-act="pmOpenT" data-id="${id}" style="width:auto">${esc(tName(t))} için saati aç ve yerleştir</button>` : ''}`;
        }).join('');
        const alt = EP.effPats(S, cd).filter(p => p !== cd.pattern);
        body = `<div class="small muted">${esc(cd.pattern)} · ${cd.hours} sa · ${esc(t ? tShort(t) : 'öğretmensiz')}</div><div class="row" style="gap:4px;flex-wrap:wrap;margin-top:4px">${chips}${alt.map(p => `<button class="btn sm ghost" data-act="pmPat" data-id="${cd.id}" data-p="${p}" style="width:auto">→ ${p}</button>`).join('')}</div>`;
      } else {
        const btns = en.hours.map(hh => {
          const tmp = { subj: EP.findSubj(S, en.name, cls.grade >= 1 && cls.grade <= 4 && EP.SO_SET.has(en.name)) || en.name, hours: hh };
          return EP.effPats(S, tmp).map(p => `<button class="btn sm" data-act="pmAdd" data-n="${esc(en.name)}" data-kind="${en.kind}" data-h="${hh}" data-p="${p}" style="width:auto">${en.hours.length > 1 || EP.effPats(S, tmp).length > 1 ? hh + ' sa · ' : ''}${p}</button>`).join('');
        }).join('');
        body = `<div class="row" style="gap:4px;flex-wrap:wrap;margin-top:4px">${btns}</div>`;
      }
      return `<div class="pmi" data-q="${esc(q)}" style="border-top:1px solid var(--line);padding:6px 0"><div><b style="font-size:13.5px">${esc(en.name)}</b>${cd ? '' : ' <span class="small muted">· sınıfta yok</span>'}</div>${body}</div>`;
    };
    const sec = (t, arr, extra) => arr.length ? `<div class="pms"><div style="font-weight:600;margin-top:6px">${t}${extra || ''}</div>${arr.map(row).join('')}</div>` : '';
    const ord = a => a.slice().sort((p, q) => (q.card ? 1 : 0) - (p.card ? 1 : 0));
    return h + `<label class="row small" style="gap:6px;cursor:pointer"><input type="checkbox" data-ui="pmLock" ${S.ui.pmLock ? 'checked' : ''}> Yerleştirirken kilitle</label>
      <input id="pmQ" placeholder="Ders ara…" value="${esc(pop.q || '')}">` +
      sec('Zorunlu dersler', ord(E.z)) + sec('Seçmeli dersler', ord(E.s), st.lim ? ` <span class="small muted">· ${st.s}/${st.lim} saat</span>` : '') + sec('Ek ve branş dışı', E.e);
  }

  function pmFilter() {
    const q = (pop && pop.q || '').toLocaleLowerCase('tr').trim();
    popEl.querySelectorAll('.pmi').forEach(r => { r.style.display = !q || r.dataset.q.includes(q) ? '' : 'none'; });
    popEl.querySelectorAll('.pms').forEach(s => { s.style.display = [...s.querySelectorAll('.pmi')].some(r => r.style.display !== 'none') ? '' : 'none'; });
  }

  function renderPop() {
    if (!pop || !['auto_schedule', 'manual_schedule', 'timetables'].includes(step)) { popEl.innerHTML = ''; popEl.className = ''; return; }
    const td = document.querySelector(`td[data-act="cell"][data-key="${pop.key}"][data-ent="${pop.ent}"]`);
    if (!td) { closePop(); return; }
    const P = +S.school.P, x = pop.key.split('-').map(Number), e = entOf(pop.kind, pop.ent);
    if (!e) { closePop(); return; }
    let h = '';
    if (pop.add) {
      h = addMenuHtml();
      popEl.className = 'pop wide';
      popEl.innerHTML = h + `<button class="btn sm ghost" data-act="pClose">Kapat</button>`;
      pmFilter();
    } else if (pop.id && S.place[pop.id]) {
      const cd = EP.cardMap(S).get(pop.id.split(':')[0]), pl = S.place[pop.id], len = EP.parsePat(cd.pattern, cd.hours)[+pop.id.split(':')[1]] || 1, t = getTeacher(cd.teacherId);
      h = `<div><span class="tag ${colorOf(cd.subj)}">${esc(SS(cd.subj))}</span> <b>${esc(SN(cd.subj))}</b><div class="small muted">${esc(cName(cd.classId))} · ${esc(tName(t))}<br>${GUN[pl.d]}, ${pl.p + 1}${len > 1 ? '–' + (pl.p + len) : ''}. ders${pl.lock ? ' · kilitli' : ''}</div></div>
        <button class="btn sm" data-act="pLock">${pl.lock ? 'Kilidi aç' : 'Kilitle'}</button>
        <label class="f">Öğretmeni değiştir<select data-pt="${cd.id}">${tOptions(cd, true)}</select></label>
        <button class="btn sm" data-act="pUnplace">Programdan çıkar (yerleşmeyenlere)</button>
        <button class="btn sm" data-act="pDelCard" style="color:var(--err)">Dersi tamamen sil</button>
        <p class="small muted">Taşımak için yeşil hücreye tıklayın ya da dersi sürükleyin.</p>`;
      popEl.className = 'pop';
      popEl.innerHTML = h + `<button class="btn sm ghost" data-act="pClose">Kapat</button>`;
    } else {
      const closed = slotClosed(pop.kind, e, pop.key), dayKeys = Array.from({ length: P }, (_, p) => x[0] + '-' + p), dayClosed = dayKeys.every(k => slotClosed(pop.kind, e, k));
      let fits = '';
      if (!closed && pop.kind !== 'r') {
        const { m, c } = EP.placedCore(S), s0 = x[0] * P + x[1], list = [];
        m.bid.forEach((id, i) => {
          if (c.pos[i] >= 0) return;
          const b = m.blocks[i], rel = pop.kind === 'c' ? S.classes[b.c].id === pop.ent : (b.t >= 0 && S.teachers[b.t].id === pop.ent);
          if (rel && c.valid(i, s0)) list.push([id, b]);
        });
        const cm = EP.cardMap(S);
        fits = list.length ? `<div class="small muted">Buraya yerleştirilebilecek dersler</div>${list.slice(0, 8).map(([id, b]) => { const cd = cm.get(id.split(':')[0]); return `<button class="btn sm ${colorOf(cd.subj)}" data-act="pPlace" data-id="${id}">${esc(cName(cd.classId))} ${esc(SS(cd.subj))} ×${b.len}</button>`; }).join('')}`
          : `<p class="small muted">Buraya sığan yerleşmemiş ders yok.</p>`;
      }
      h = `<div><b>${esc(e.name)}</b><div class="small muted">${GUN[x[0]]}, ${x[1] + 1}. ders · ${closed ? 'kapalı' : 'boş'}</div></div>
        <button class="btn sm" data-act="pSlot">${closed ? 'Bu saati aç' : 'Bu saati kapat'}</button>
        <button class="btn sm" data-act="pDay">${dayClosed ? GUN[x[0]] + ' gününü aç' : GUN[x[0]] + ' gününü kapat'}</button>
        ${!closed && pop.kind !== 'r' ? '<button class="btn sm" data-act="pmOpen">Ders ekle… (sağ tık)</button>' : ''}${fits}`;
      popEl.className = 'pop';
      popEl.innerHTML = h + `<button class="btn sm ghost" data-act="pClose">Kapat</button>`;
    }
    const r = td.getBoundingClientRect(), w = pop.add ? 390 : 305;
    let left = r.left + window.scrollX;
    if (left + w > window.scrollX + document.documentElement.clientWidth - 8) left = window.scrollX + document.documentElement.clientWidth - w - 8;
    popEl.style.left = Math.max(8, left) + 'px';
    popEl.style.top = (r.bottom + window.scrollY + 6) + 'px';
  }

  async function guardLock(ids, okLabel) {
    const items = EP.impactFor(S, ids);
    if (!items.length) return true;
    const goOk = await warnAsk('Bu kilit kapalı saat kurallarıyla çakışıyor', items, okLabel);
    if (!goOk && undo.length) { S = restoreUndoSnap(undo.pop()); sel = ''; closePop(); commit(); toast('Vazgeçildi; değişiklik geri alındı.'); }
    return goOk;
  }

  /* =========================================================================
   * 6 GERÇEK MOTOR ÇAĞRILARI (Desktop/Web API) & SINIRLI TARAYICI YEDEĞİ
   * ========================================================================= */
  function upLive() {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const tot = live.total || 1;
    const pl = Math.min(live.total || 0, Math.max(0, live.placed || 0));
    const un = Math.max(0, (live.total || 0) - pl);
    set('kPl', pl + ' / ' + (live.total || 0));
    set('kUn', un);
    const qPrefix = (live.kind === 'improve' && live.baseQuality != null && live.qualityScore != null && live.qualityScore >= live.baseQuality)
      ? `${live.baseQuality} → `
      : '';
    const qTxt = live.qualityScore != null
      ? `${qPrefix}${live.qualityScore}/100${live.solutionsFound ? ` (#${live.solutionsFound})` : ''}${live.optimalityGap === 0 ? ' · Optimal' : ''}`
      : (pl < (live.total || 0) ? `Bloklar yerleştiriliyor (%${Math.round(100 * pl / tot)})…` : 'Optimize ediliyor…');
    set('kNd', qTxt);
    set('kMs', fmtMs(live.ms));
    if (live.status) set('kSt', live.status);
    const b = document.getElementById('kBar');
    if (b) b.style.width = Math.min(100, Math.round(100 * pl / tot)) + '%';
  }

  function applyMaxFinishPartial(bestPlacements, elapsedMs, chosenPatterns, v3Proj) {
    const m = EP.buildModel(S);
    const lockOf = {};
    for (const k in S.place) if (S.place[k].lock) lockOf[k] = 1;

    if (bestPlacements && Object.keys(bestPlacements).length > 0) {
      snap();
      const cnt = EP.applyV3SolutionToState(S, { placements: bestPlacements, chosenPatterns: chosenPatterns || live.chosenPatterns || null }, true, v3Proj);
      const finalTot = EP.buildModel(S).blocks.length;
      S.last = {
        status: cnt >= finalTot ? 'ok' : 'partial',
        ms: elapsedMs || live.ms || 0,
        note: `Maksimumda bitirildi: ${cnt}/${finalTot} blok`
      };
      if (cnt < finalTot) S.ui.dtool = 'sug';
      running = null;
      runCtx = null;
      hist('Maksimumda bitirildi');
      commit();
      toast(`Maksimumda bitirildi: ${cnt}/${finalTot} blok şablona işlendi.` + (finalTot > cnt ? ` ${finalTot - cnt} blok için Çözüm Önerileri açıldı.` : ''));
      return;
    }

    // Henüz ara çözüm gelmediyse (erken durdurma veya çakışmalı okul) kilitlileri koruyarak sığan maksimum dersleri anında şablona işle
    const tot = m.blocks.length;
    const fh = fixedHint(m, 'full');
    const r = EP.CORE().make(m).solve({ prio: S.ui.prio || 'gaps_max', time: 1800, fixed: fh.fixed }, null);
    applyBrowserResult(m, r.pos, lockOf, {
      status: r.best >= tot ? 'ok' : 'partial',
      ms: (elapsedMs || live.ms || 0) + (r.ms || 0),
      note: `Maksimumda bitirildi: ${r.best}/${tot} blok`
    }, m.bid, null);
    hist('Maksimumda bitirildi');
    toast(`Maksimumda bitirildi: ${r.best}/${tot} blok şablona işlendi.` + (tot > r.best ? ` ${tot - r.best} blok için Çözüm Önerileri açıldı.` : ''));
  }

  async function runNativeSolve(kind, overrideOpts) {
    const o = getOcc(), tot = o.m.blocks.length, plNow = tot - o.un.length;
    if (!tot) { toast('Dağıtılacak ders bloğu yok.'); return; }
    const isImprove = kind === 'improve';
    if (isImprove && !plNow) { toast('Önce programı dağıtın; ardından İyileştir ile kaliteyi yükseltebilirsiniz.'); return; }
    const beforeMetrics = isImprove ? snapScheduleMetrics(S.place) : null;
    const curSolveHash = typeof EP.scheduleInputHash === 'function' ? EP.scheduleInputHash(S) : '';
    const baseQuality = (isImprove && S.last && S.last.qualityScore != null && (!S.last.inputHash || S.last.inputHash === curSolveHash))
      ? S.last.qualityScore
      : null;
    closePop(); sel = '';
    running = 'native';
    nativeStopMode = null;
    const ALL_ENGINES = ['ortools', 'timefold', 'choco', 'minizinc', 'scip', 'highs'];
    const mode = (overrideOpts && overrideOpts.mode) || (isImprove ? 'improve' : 'ultimate');
    const engine = (overrideOpts && overrideOpts.engine) || undefined;
    const rawTime = (S.ui.time == null || Number.isNaN(Number(S.ui.time))) ? -1 : Number(S.ui.time);
    const isAutoTime = rawTime < 0;
    const stopWhenComplete = isAutoTime && !isImprove;
    const timeLimitSeconds = isAutoTime ? (isImprove ? 60 : 180) : (rawTime > 0 ? rawTime : 10800);
    const t0 = Date.now();
    live = {
      kind,
      placed: kind === 'full' ? 0 : plNow,
      total: tot,
      ms: 0,
      bestPlacements: null,
      chosenPatterns: null,
      baseQuality,
      qualityScore: baseQuality,
      solutionsFound: 0,
      optimalityGap: null,
      status: isImprove
        ? 'Tüm optimizasyon motorlarıyla derin kalite iyileştirmesi çalışıyor (0 pencere, boş günler ve günlük denge)…'
        : (stopWhenComplete ? 'Tüm optimizasyon motorlarıyla otomatik dağıtım çalışıyor (tamamlanınca biter)…' : 'Tüm optimizasyon motorları en iyi programı arıyor…')
    };
    render();
    const timer = setInterval(() => { if (running === 'native') { live.ms = Date.now() - t0; upLive(); } }, 150);

    try {
      const v3Proj = EP.stateToV3Project(S, { mode: kind, useHints: kind !== 'full' });
      const opts = {
        mode,
        engines: (overrideOpts && overrideOpts.engines) || ALL_ENGINES,
        ...(engine ? { engine } : {}),
        timeLimitSeconds,
        objectivePriority: S.ui.prio || 'gaps_max',
        autoFreeDayForOpenTeachers: Boolean(S.ui.autoFreeDays),
        useHints: kind !== 'full',
        improveMode: isImprove,
        autoImproveStop: Boolean(isAutoTime && isImprove),
        streamPlacementProgress: !isImprove || plNow < tot,
        findPartialOnInfeasible: true,
        stopWhenComplete,
        autoStopGraceSeconds: 1.2
      };
      let res = null;
      if (bridge && typeof bridge.solve === 'function') {
        res = await bridge.solve(v3Proj, opts);
      } else if (webApi) {
        const r = await fetch(`${webApi}?route=solver/solve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.EVRAKPLUS_CSRF || '' },
          body: JSON.stringify({ project: v3Proj, options: opts })
        });
        res = await r.json();
      }

      clearInterval(timer);
      if (nativeStopMode === 'maxFinish') {
        // maxFinish düğmesi zaten şablona işledi
        nativeStopMode = null;
        return;
      }
      if (nativeStopMode === 'stop') {
        nativeStopMode = null;
        running = null;
        render();
        return;
      }
      running = null;
      if (!res) { render(); toast('Dağıtım yanıtı alınamadı.'); return; }

      const best = res.bestResult;
      if (best && best.placements && Object.keys(best.placements).length > 0) {
        lastInfeasibleDiag = null;
        relax = null;
        const score = best.evaluation?.qualityScore ?? 0;
        const hardV = best.evaluation?.validation?.hardViolationCount ?? 0;
        const baseQ = res.baselineQualityScore != null ? res.baselineQualityScore : baseQuality;
        const noQualityGainOnValid = Boolean(
          isImprove &&
          baseQ != null &&
          baseQ > 0 &&
          plNow >= tot &&
          score < baseQ
        );

        if (isImprove && (res.improved === false || best.isBaseline || noQualityGainOnValid)) {
          const keepScore = (baseQ != null && baseQ > score) ? baseQ : score;
          S.last = Object.assign({}, S.last || {}, {
            status: plNow >= tot && hardV === 0 ? 'ok' : 'partial',
            ms: res.elapsedMs || (Date.now() - t0),
            qualityScore: keepScore,
            inputHash: curSolveHash,
            note: `Maksimum kalitede (${keepScore}/100 · ${beforeMetrics ? beforeMetrics.gaps : 0} pencere · ${beforeMetrics ? beforeMetrics.freeDays : 0} boş gün)`
          });
          syncActiveAltTabFromState();
          save();
          render();
          toast(`Mevcut program zaten maksimum kalitede: ${keepScore}/100 (${beforeMetrics ? beforeMetrics.gaps : 0} pencere, ${beforeMetrics ? beforeMetrics.freeDays : 0} boş gün).`);
          return;
        }

        snap();
        const count = EP.applyV3SolutionToState(S, best, true, v3Proj);
        const finalTot = EP.buildModel(S).blocks.length;
        const afterSolveHash = typeof EP.scheduleInputHash === 'function' ? EP.scheduleInputHash(S) : curSolveHash;
        const engineTag = best.engine && best.engine !== 'mevcut' ? ` · ${best.engine.toUpperCase()}` : '';

        if (isImprove && beforeMetrics) {
          const afterMetrics = snapScheduleMetrics(S.place);
          const parts = [
            baseQ != null && baseQ > 0 && score >= baseQ && baseQ !== score ? `Kalite ${baseQ} → ${score}/100` : `Kalite ${score}/100`,
            beforeMetrics.gaps !== afterMetrics.gaps ? `Pencere ${beforeMetrics.gaps} → ${afterMetrics.gaps}` : `${afterMetrics.gaps} pencere`,
            beforeMetrics.freeDays !== afterMetrics.freeDays ? `Boş gün ${beforeMetrics.freeDays} → ${afterMetrics.freeDays}` : `${afterMetrics.freeDays} boş gün`
          ];
          S.last = {
            status: count >= finalTot && hardV === 0 ? 'ok' : 'partial',
            ms: res.elapsedMs || (Date.now() - t0),
            qualityScore: score,
            inputHash: afterSolveHash,
            note: `İyileştirildi (${parts.join(' · ')})${engineTag}`
          };
          if (count < finalTot) S.ui.dtool = 'sug';
          hist('Program iyileştirildi');
          commit();
          toast(`Program ${fmtMs(S.last.ms)} içinde iyileştirildi: ${parts.join(' · ')}.`);
          return;
        }

        S.last = {
          status: count >= finalTot && hardV === 0 ? 'ok' : 'partial',
          ms: res.elapsedMs || (Date.now() - t0),
          qualityScore: score,
          inputHash: afterSolveHash,
          note: count >= finalTot && hardV === 0 ? ((stopWhenComplete ? 'Tamamlandı (otomatik bitirildi)' : 'Tamamlandı') + engineTag) : `${finalTot - count} blok yerleşemedi`
        };
        if (count < finalTot) S.ui.dtool = 'sug';
        hist('Dağıtım tamamlandı');
        commit();
        if (count > 0) trackUsageEvent('solve_done');
        toast(`Program ${fmtMs(S.last.ms)} içinde hazırlandı: ${count}/${finalTot} blok, kalite ${score}/100.` + (stopWhenComplete && count >= finalTot && hardV === 0 ? ' (Otomatik bitirildi)' : ''));
      } else {
        // Tam çözüm bulunamadıysa OR-Tools'un bulduğu en yüksek geçerli kısmi yerleşimi (yoksa ara çözüm/yerel yedek) işle
        lastInfeasibleDiag = res.infeasibleDiagnostics || (best && best.infeasibleDiagnostics) || null;
        const partialPl = (res.partialPlacements && Object.keys(res.partialPlacements).length > 0)
          ? res.partialPlacements
          : (best && best.partialPlacements && Object.keys(best.partialPlacements).length > 0)
            ? best.partialPlacements
            : live.bestPlacements;
        applyMaxFinishPartial(partialPl, res.elapsedMs || (Date.now() - t0), best?.chosenPatterns, v3Proj);
      }
    } catch (err) {
      clearInterval(timer);
      if (nativeStopMode === 'maxFinish') { nativeStopMode = null; return; }
      running = null;
      render();
      toast('Dağıtım hatası: ' + (err && err.message ? err.message : String(err)));
    }
  }

  function fixedHint(m, kind) {
    const o = { fixed: {}, hint: {}, fixedId: {}, hintId: {} };
    m.bid.forEach((id, i) => {
      const pl = S.place[id]; if (!pl || pl.d >= m.D) return;
      const s = pl.d * m.P + pl.p;
      if (pl.lock || kind === 'fill') { o.fixed[i] = s; o.fixedId[id] = s; }
      else if (kind !== 'full') { o.hint[i] = s; o.hintId[id] = s; }
    });
    return o;
  }

  function applyBrowserResult(m, pos, lockOf, info, bid, choice) {
    snap(); bid = bid || m.bid; let pcN = 0;
    if (choice && m.cards) m.cards.forEach((c, ci) => { const p = c.pats[choice[ci]]; if (!p) return; const ps = p.join('+'), cd = S.cards.find(x => x.id === c.id); if (cd && cd.pattern !== ps) { cd.pattern = ps; pcN++; } });
    const np = {};
    pos.forEach((s, i) => { if (s >= 0) np[bid[i]] = { d: (s / m.P) | 0, p: s % m.P, lock: !!lockOf[bid[i]] }; });
    S.place = np; info.patChanged = pcN; S.last = info; running = null;
    if (typeof EP.scheduleInputHash === 'function') S.lastSolvedHash = EP.scheduleInputHash(S);
    S.pendingChangeMenus = [];
    S.dismissedChangeHash = '';
    if (info && info.status === 'partial' && !bootSolveRunning) S.ui.dtool = 'sug';
    if (wk) { wk.terminate(); wk = null; }
    runCtx = null; commit();
    bootSolveRunning = false;
  }

  function runBrowserSolve(kind) {
    const o = getOcc(), m = o.m; if (!m.blocks.length) return;
    const plNow = m.blocks.length - o.un.length;
    const fh = fixedHint(m, kind); closePop();
    if (kind === 'full') { const fr = new Set(Object.keys(fh.fixedId).map(x => x.split(':')[0])); m.cards.forEach(c => { if (!fr.has(c.id)) c.ch = 0; }); }
    if (wk) wk.terminate();
    wk = EP.newWorker(); running = kind;
    live = { kind, placed: kind === 'full' ? 0 : plNow, total: m.blocks.length, nodes: 0, restarts: 0, ms: 0 }; sel = '';
    const lockOf = {}; for (const k in S.place) if (S.place[k].lock) lockOf[k] = 1;
    runCtx = { m, lockOf, best: null }; render();
    const rawTime = (S.ui.time == null || Number.isNaN(Number(S.ui.time))) ? -1 : Number(S.ui.time);
    const isAutoTime = rawTime < 0;
    const limitMs = isAutoTime ? 60000 : (rawTime === 0 ? 180000 : Math.min(180000, Math.max(5000, rawTime * 1000)));
    wk.onmessage = e => {
      const d = e.data;
      if (d.type === 'prog') {
        live.placed = Math.max(live.placed || 0, d.p.placed || 0);
        live.total = d.p.total || live.total;
        live.nodes = d.p.nodes || 0;
        live.restarts = d.p.restarts || 0;
        live.ms = d.p.ms || 0;
        upLive();
      }
      if (d.type === 'best' && runCtx) {
        runCtx.best = { pos: d.pos, n: d.n, bid: d.bid, choice: d.choice };
        if (d.n != null && d.n > (live.placed || 0)) { live.placed = d.n; upLive(); }
      }
      if (d.type === 'done') {
        const r = d.r;
        if (kind === 'fill' && r.status !== 'ok' && runCtx && !runCtx.soft) {
          runCtx.soft = true; const fh2 = fixedHint(m, 'soft');
          wk.postMessage({ cmd: 'solve', m, o: { time: limitMs, prio: S.ui.prio || 'gaps_max', autoFreeDays: Boolean(S.ui.autoFreeDays), fixedId: fh2.fixedId, hintId: fh2.hintId } });
          return;
        }
        const wasBoot = bootSolveRunning;
        applyBrowserResult(m, r.pos, lockOf, {
          status: r.status, ms: r.ms, nodes: r.nodes, restarts: r.restarts,
          note: r.status === 'ok' ? (isAutoTime ? 'Tamamlandı (otomatik bitirildi)' : 'Tamamlandı') : `${r.total - r.best} blok yerleşemedi`
        }, r.bid, r.choice);
        if (!wasBoot && r.best > 0) trackUsageEvent('solve_done');
        hist(r.status === 'ok' ? 'Dağıtım tamamlandı' : 'Kısmi dağıtım');
        toast(r.status === 'ok' ? `Program ${fmtMs(r.ms)} içinde tam yerleşti.` + (isAutoTime ? ' (Otomatik bitirildi)' : '') : `${r.total - r.best} blok yerleşemedi.`);
      }
    };
    wk.postMessage({ cmd: 'solve', m, o: { time: kind === 'fill' ? Math.min(4000, limitMs) : limitMs, prio: S.ui.prio || 'gaps_max', autoFreeDays: Boolean(S.ui.autoFreeDays), fixedId: fh.fixedId, hintId: fh.hintId } });
  }

  function runSolve(kind) {
    if (bridge || webApi) runNativeSolve(kind);
    else runBrowserSolve(kind);
  }

  function runImprove() {
    if (bridge || webApi) {
      runNativeSolve('improve', { mode: 'improve', engines: ['ortools', 'timefold', 'choco', 'minizinc', 'scip', 'highs'] });
      return;
    }
    const beforeMetrics = snapScheduleMetrics(S.place);
    const m = EP.buildModel(S), start = m.bid.map(id => { const pl = S.place[id]; return pl ? pl.d * m.P + pl.p : -1; });
    const plCnt = start.filter(s => s >= 0).length;
    if (!plCnt) { toast('Önce programı dağıtın; ardından İyileştir ile kaliteyi yükseltebilirsiniz.'); return; }
    const lf = {}; m.bid.forEach((id, i) => { if (S.place[id] && S.place[id].lock) lf[i] = 1; });
    const rawTime = (S.ui.time == null || Number.isNaN(Number(S.ui.time))) ? -1 : Number(S.ui.time);
    const impMs = rawTime < 0 ? 10000 : Math.min(60000, Math.max(6000, rawTime * 1000));
    if (wk) wk.terminate(); wk = EP.newWorker(); running = 'improve';
    live = { kind: 'improve', placed: plCnt, total: m.blocks.length, ms: 0, status: 'Derin tavlama benzetimi (SA) ile boşluklar ve boş günler iyileştiriliyor…' };
    sel = ''; render();
    wk.onmessage = e => {
      const d = e.data;
      if (d.type === 'iprog') {
        live.ms = d.p.ms || 0;
        live.status = `Ceza ${d.p.first} → ${d.p.pen} (${(d.p.it || 0).toLocaleString('tr-TR')} adım)`;
        upLive();
      }
      if (d.type === 'idone') {
        const r = d.r;
        if (r.pen >= r.first) {
          running = null; wk.terminate(); wk = null;
          S.last = Object.assign({}, S.last || {}, { ms: r.ms, note: `Maksimum kalitede (${beforeMetrics.gaps} pencere · ${beforeMetrics.freeDays} boş gün)` });
          render();
          toast(`Mevcut program zaten en iyi düzende (${beforeMetrics.gaps} pencere, ${beforeMetrics.freeDays} boş gün).`);
          return;
        }
        snap(); const np = {};
        r.pos.forEach((s, i) => { if (s >= 0) np[m.bid[i]] = { d: (s / m.P) | 0, p: s % m.P, lock: !!(S.place[m.bid[i]] || {}).lock }; });
        S.place = np;
        const afterMetrics = snapScheduleMetrics(S.place);
        const parts = [
          beforeMetrics.gaps !== afterMetrics.gaps ? `Pencere ${beforeMetrics.gaps} → ${afterMetrics.gaps}` : `${afterMetrics.gaps} pencere`,
          beforeMetrics.freeDays !== afterMetrics.freeDays ? `Boş gün ${beforeMetrics.freeDays} → ${afterMetrics.freeDays}` : `${afterMetrics.freeDays} boş gün`,
          `Ceza ${r.first} → ${r.pen}`
        ];
        S.last = Object.assign({}, S.last || {}, { ms: r.ms, note: `İyileştirildi (${parts.join(' · ')})` });
        running = null; wk.terminate(); wk = null; hist('Program iyileştirildi'); commit();
        toast(`Program ${fmtMs(r.ms)} içinde iyileştirildi: ${parts.join(' · ')}.`);
      }
    };
    wk.postMessage({ cmd: 'improve', m, o: { time: impMs, prio: S.ui.prio || 'gaps_max', autoFreeDays: Boolean(S.ui.autoFreeDays), fixed: lf, start } });
  }

  function runRelax() {
    const m = EP.buildModel(S);
    const list = S.teachers.map((t, i) => [i, Object.values(t.av || {}).filter(v => v === 1).length]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x[0]);
    if (!list.length) { toast('Kapalı saati olan öğretmen yok.'); return; }
    const fx = {}; m.bid.forEach((id, i) => { const pl = S.place[id]; if (pl && pl.lock) fx[i] = pl.d * m.P + pl.p; });
    if (wk) wk.terminate(); wk = EP.newWorker(); running = 'relax'; relax = { run: true, done: 0, total: list.length }; render();
    wk.onmessage = e => {
      const d = e.data;
      if (d.type === 'rprog') { relax.done = d.done; render(); }
      if (d.type === 'rdone') { relax = { run: false, out: d.out }; running = null; wk.terminate(); wk = null; render(); }
    };
    wk.postMessage({ cmd: 'relax', m, o: { list, each: 2500, prio: S.ui.prio || 'gaps_max', fixed: fx } });
  }

  /* ---------- Ortak Rehberlik Saati (Salt-Okunur Atama Korumalı) & Yardımcı İşlemler ---------- */
  function toggleCellLockQuick(bid) {
    if (!bid || !S.place[bid]) return;
    const now = Date.now();
    if (now - lastDblToggleAt < 250) return;
    lastDblToggleAt = now;
    lastCellClick = null;
    snap();
    S.place[bid].lock = !S.place[bid].lock;
    const isLocked = S.place[bid].lock;
    const cd = EP.cardMap(S).get(bid.split(':')[0]);
    sel = '';
    closePop();
    commit();
    toast(`${cd ? cName(cd.classId) + ' ' + SS(cd.subj) : 'Ders'} ${isLocked ? 'kilitlendi' : 'kilidi açıldı'}.`);
  }

  async function toggleEntityDayQuick(kind, entId, d) {
    const e = entOf(kind, entId);
    if (!e) return;
    const now = Date.now();
    if (now - lastDblToggleAt < 250) return;
    lastDblToggleAt = now;
    lastCellClick = null;
    const P = +S.school.P || 7;
    const keys = Array.from({ length: P }, (_, p) => d + '-' + p);
    const allClosed = keys.every(k => slotClosed(kind, e, k));
    const kd = kind === 'c' ? 'cls' : kind === 'r' ? 'room' : 't';
    const pre = new Set(EP.lockedInClosed(S, kd, entId).map(x => x.k));
    snap();
    if (kind === 'c' || kind === 'r') {
      const cl = new Set(e.closed || []);
      keys.forEach(k => (allClosed ? cl.delete(k) : cl.add(k)));
      e.closed = [...setFrom(cl)];
    } else {
      e.av = e.av || {};
      keys.forEach(k => { if (allClosed) { if (e.av[k] === 1) delete e.av[k]; } else e.av[k] = 1; });
      if (typeof EP.reconcileTeacherFreeDayTarget === 'function') EP.reconcileTeacherFreeDayTarget(S, e);
    }
    let evictedCnt = 0;
    if (!allClosed) {
      const hit = EP.lockedInClosed(S, kd, entId).filter(x => !pre.has(x.k));
      if (hit.length) {
        commit();
        const goOk = await warnAsk(`${GUN[d]} gününde kilitli ders var`, hit.map(x => x.txt + ' kilitli'), 'Yine de günü kapat ve kilitli dersleri çıkar');
        if (!goOk) { S = restoreUndoSnap(undo.pop()); commit(); toast('Vazgeçildi.'); return; }
        hit.forEach(x => delete S.place[x.k]);
        evictedCnt += hit.length;
      }
      const ev = EP.evictClosedPlacements(S);
      evictedCnt += ev.length;
    }
    sel = '';
    closePop();
    commit();
    toast(`${e.name} · ${GUN[d]} günü ${allClosed ? 'açıldı' : 'kapatıldı'}.${evictedCnt ? ` (${evictedCnt} ders dağıtılamayan derslere aktarıldı)` : ''}`);
  }

  function setFrom(s) { return [...s]; }

  async function toggleEntitySlotQuick(kind, entId, key) {
    const e = entOf(kind, entId);
    if (!e) return;
    const now = Date.now();
    if (now - lastDblToggleAt < 250) return;
    lastDblToggleAt = now;
    lastCellClick = null;
    const wasClosed = slotClosed(kind, e, key);
    const kd = kind === 'c' ? 'cls' : kind === 'r' ? 'room' : 't';
    const pre = new Set(EP.lockedInClosed(S, kd, entId).map(x => x.k));
    snap();
    if (kind === 'c' || kind === 'r') {
      const cl = new Set(e.closed || []);
      if (wasClosed) cl.delete(key); else cl.add(key);
      e.closed = [...cl];
    } else {
      e.av = e.av || {};
      if (wasClosed) { if (e.av[key] === 1) delete e.av[key]; } else e.av[key] = 1;
      if (typeof EP.reconcileTeacherFreeDayTarget === 'function') EP.reconcileTeacherFreeDayTarget(S, e);
    }
    let evictedCnt = 0;
    if (!wasClosed) {
      const hit = EP.lockedInClosed(S, kd, entId).filter(x => !pre.has(x.k));
      if (hit.length) {
        commit();
        const goOk = await warnAsk('Kapattığınız saatte kilitli ders var', hit.map(x => x.txt + ' kilitli'), 'Yine de kapat ve dersi çıkar');
        if (!goOk) { S = restoreUndoSnap(undo.pop()); commit(); toast('Vazgeçildi.'); return; }
        hit.forEach(x => delete S.place[x.k]);
        evictedCnt += hit.length;
      }
      const ev = EP.evictClosedPlacements(S);
      evictedCnt += ev.length;
    }
    sel = '';
    closePop();
    commit();
    const x = key.split('-').map(Number);
    toast(`${e.name} · ${GUN[x[0]]} ${x[1] + 1}. ders ${wasClosed ? 'açıldı' : 'kapatıldı'}.${evictedCnt ? ` (${evictedCnt} ders dağıtılamayan derslere aktarıldı)` : ''}`);
  }

  function saveCurrentPlanSnapshot(customName, customNote) {
    const o = EP.occ(S), tot = o.m.blocks.length, pl = tot - o.un.length;
    if (!pl) { toast('Kaydedilecek yerleşmiş ders yok; önce dağıtım yapın.'); return null; }
    S.savedPlans = Array.isArray(S.savedPlans) ? S.savedPlans : [];
    const autoName = `${S.school.name || 'Program'} · Dağıtım #${S.savedPlans.length + 1}`;
    const cardPatterns = {};
    for (const c of S.cards || []) cardPatterns[c.id] = c.pattern;
    const entry = {
      id: uid(),
      name: (customName || '').trim() || autoName,
      note: (customNote || '').trim(),
      savedAt: new Date().toISOString(),
      placed: pl,
      total: tot,
      locked: EP.lockedIds(S).length,
      place: JSON.parse(JSON.stringify(S.place || {})),
      cardPatterns,
      cfg: EP.capturePlanSnapshotCfg(S),
      last: S.last ? JSON.parse(JSON.stringify(S.last)) : null
    };
    S.savedPlans.unshift(entry);
    const maxPlans = (bridge && typeof bridge.saveSavedPlan === 'function') ? 100 : 30;
    if (S.savedPlans.length > maxPlans) S.savedPlans = S.savedPlans.slice(0, maxPlans);
    if (bridge && typeof bridge.saveSavedPlan === 'function') {
      try { bridge.saveSavedPlan(S.id || 'default', entry).catch(() => {}); } catch (_) {}
    }
    return entry;
  }

  function checkRehSlot(d, p, clsIds) {
    const P = +S.school.P;
    const cls = clsIds.map(id => S.classes.find(c => c.id === id)).filter(Boolean);
    const o = EP.occ(S);
    const usedTeachers = new Map();
    const valid = [];
    const fail = [];

    for (const c of cls) {
      const cd = rehCard(c);
      if (!cd) {
        fail.push(`${c.name}: Ders Görevlendirmeleri menüsünde rehberlik dersi tanımlı değil.`);
        continue;
      }
      const cardTid = cd.teacherId && S.teachers.some(x => x.id === cd.teacherId) ? cd.teacherId : '';
      const clsTid = c.rehber && S.teachers.some(x => x.id === c.rehber) ? c.rehber : '';
      if (cardTid && clsTid && cardTid !== clsTid) {
        const t1 = S.teachers.find(x => x.id === cardTid), t2 = S.teachers.find(x => x.id === clsTid);
        fail.push(`${c.name}: Ders Görevlendirmeleri (${t1.name}) ile Sınıflar ve Şubeler (${t2.name}) rehber öğretmeni uyuşmuyor; önce eşitleyin.`);
        continue;
      }
      if (!cardTid) {
        if (clsTid) {
          const t2 = S.teachers.find(x => x.id === clsTid);
          fail.push(`${c.name}: Sınıflar menüsünde rehber öğretmen (${t2.name}) seçili ancak Ders Görevlendirmeleri'ndeki rehberlik dersine atanmamış.`);
        } else {
          fail.push(`${c.name}: Rehber öğretmen atanmamış. Önce Sınıflar ve Şubeler / Ders Görevlendirmeleri menüsünden atayın.`);
        }
        continue;
      }
      const t = S.teachers.find(x => x.id === cardTid);
      if (usedTeachers.has(t.id)) {
        fail.push(`${c.name} (${t.name}): Aynı öğretmen aynı saatte iki sınıfta (${usedTeachers.get(t.id)} ve ${c.name}) rehberlik dersine giremez.`);
        continue;
      }
      const len = EP.parsePat(cd.pattern, cd.hours)[0] || 1;
      if (p + len > P) {
        fail.push(`${c.name} (${t.name}): ${p + 1}. ders saatine ${len} saatlik blok sığmıyor.`);
        continue;
      }

      let slotErr = '';
      for (let k = 0; k < len; k++) {
        const kk = d + '-' + (p + k);
        if ((c.closed || []).includes(kk)) {
          slotErr = `${c.name}: ${GUN[d]} ${p + k + 1}. ders saati sınıfa kapalı.`;
          break;
        }
        if ((t.av || {})[kk] === 1) {
          slotErr = `${c.name} (${t.name}): Öğretmen ${GUN[d]} ${p + k + 1}. ders saatinde kapalı / müsait değil.`;
          break;
        }
        const ownBlockId = cd.id + ':0';
        for (const cell of [(o.cG[c.id] || {})[kk], (o.tG[t.id] || {})[kk]]) {
          if (!cell || cell.id === ownBlockId) continue;
          if (cell.lock) {
            slotErr = `${c.name} (${t.name}): ${GUN[d]} ${p + k + 1}. ders saatinde kilitli ders çakışması var (${cName(cell.card.classId)} ${SS(cell.card.subj)}).`;
            break;
          }
        }
        if (slotErr) break;
      }
      if (slotErr) {
        fail.push(slotErr);
        continue;
      }

      usedTeachers.set(t.id, c.name);
      valid.push({ c, cd, t, len });
    }
    return { valid, fail };
  }

  function applyRehSlot(d, p, validList) {
    const res = { ok: [], moved: 0 };
    const mine = new Set(validList.map(v => v.cd.id + ':0'));
    const o = EP.occ(S);
    for (const v of validList) {
      for (let k = 0; k < v.len; k++) {
        const kk = d + '-' + (p + k);
        for (const cell of [(o.cG[v.c.id] || {})[kk], (o.tG[v.t.id] || {})[kk]]) {
          if (!cell || mine.has(cell.id) || cell.lock) continue;
          if (S.place[cell.id]) { delete S.place[cell.id]; res.moved++; }
        }
      }
    }
    for (const v of validList) {
      for (const k in S.place) if (k.split(':')[0] === v.cd.id) delete S.place[k];
      S.place[v.cd.id + ':0'] = { d, p, lock: true };
      res.ok.push(v.c);
    }
    const { bad } = EP.placedCore(S);
    for (const b of bad) { delete S.place[b]; res.moved++; }
    return res;
  }

  function showRehWarningModal(title, items, okLabel) {
    return new Promise(res => {
      const M = $('#modalRoot');
      M.innerHTML = `<div class="modal"><div class="box" style="width:min(580px,100%)">
        <h2>${esc(title)}</h2>
        <p class="small muted">Sınıflar ve Şubeler ile Ders Görevlendirmeleri menülerindeki rehber öğretmen atamalarınız <b>kesinlikle değiştirilmez</b>. Aşağıdaki koşullar sağlanmadı:</p>
        <ul style="margin:8px 0 12px 18px;line-height:1.55">${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <div class="row" style="justify-content:flex-end">
          <button class="btn" id="mRehNo">${okLabel ? 'Vazgeç' : 'Tamam'}</button>
          ${okLabel ? `<button class="btn pri" id="mRehOk">${esc(okLabel)}</button>` : ''}
        </div>
      </div></div>`;
      $('#mRehNo').addEventListener('click', () => { M.innerHTML = ''; res(false); });
      if (okLabel) $('#mRehOk').addEventListener('click', () => { M.innerHTML = ''; res(true); });
    });
  }

  function placeHere(cardId) {
    const P = +S.school.P, x = pop.key.split('-').map(Number), s0 = x[0] * P + x[1], { m, c } = EP.placedCore(S);
    let why = '';
    const ids = m.bid.map((id, i) => [id, i]).filter(([id, i]) => id.split(':')[0] === cardId && c.pos[i] < 0).sort((a, b) => m.blocks[b[1]].len - m.blocks[a[1]].len);
    for (const [id, i] of ids) {
      if (m.blocks[i].t < 0) { why = 'öğretmen atanmadı'; continue; }
      if (c.valid(i, s0)) { S.place[id] = { d: x[0], p: x[1], lock: false }; return { ok: true, len: m.blocks[i].len }; }
      why = why || EP.whyAt(S, m, c, i, s0);
    }
    return { ok: false, why };
  }

  function moveTo(id, key, targetId, ent) {
    const P = +S.school.P, x = key.split('-').map(Number), s = x[0] * P + x[1], ed = EP.editInfoFor(S, id);
    if (!ed) return false;
    const b = ed.m.blocks[ed.i];
    if (!(ent === S.classes[b.c].id || (b.t >= 0 && ent === S.teachers[b.t].id))) return false;
    if (targetId && ed.sw.has(targetId)) {
      const a = S.place[id], ts = ed.sw.get(targetId);
      snap(); S.place[targetId] = { d: a.d, p: a.p, lock: !!(S.place[targetId] || {}).lock };
      S.place[id] = { d: (ts / P) | 0, p: ts % P, lock: !!a.lock };
      return true;
    }
    if (!targetId && ed.tg.has(s)) { snap(); S.place[id] = { d: x[0], p: x[1], lock: !!(S.place[id] || {}).lock }; return true; }
    return false;
  }

  function cycleMx(kind, id, keys, force) {
    const o = kind === 'cls' ? S.classes.find(c => c.id === id) : kind === 'room' ? (S.rooms || []).find(r => r.id === id) : S.teachers.find(t => t.id === id);
    if (!o) return;
    if (kind === 'cls' || kind === 'room') {
      const set = new Set(o.closed || []), all = keys.every(k => set.has(k));
      keys.forEach(k => { if (force === 'row' || force === 'day') { all ? set.delete(k) : set.add(k); } else set.has(k) ? set.delete(k) : set.add(k); });
      o.closed = [...set];
    } else {
      o.av = o.av || {};
      const brush = S.ui && S.ui.availBrush ? S.ui.availBrush : 'cycle';
      if (force) {
        const all = keys.every(k => o.av[k] === 1);
        keys.forEach(k => { if (all) delete o.av[k]; else o.av[k] = 1; });
      } else if (brush === 'close') {
        keys.forEach(k => { if (o.av[k] === 1) delete o.av[k]; else o.av[k] = 1; });
      } else if (brush === 'open') {
        keys.forEach(k => { delete o.av[k]; });
      } else if (brush === 'pref') {
        keys.forEach(k => { if (o.av[k] === 2) delete o.av[k]; else o.av[k] = 2; });
      } else {
        keys.forEach(k => { const v = ((o.av[k] || 0) + 1) % 3; if (v) o.av[k] = v; else delete o.av[k]; });
      }
      if (typeof EP.reconcileTeacherFreeDayTarget === 'function') EP.reconcileTeacherFreeDayTarget(S, o);
    }
  }

  function setPath(path, val) { const k = path.split('.'); let o = S; for (let i = 0; i < k.length - 1; i++) o = o[k[i]]; o[k.at(-1)] = val; }
  function go(s) {
    closePop();
    if (s !== 'auto_schedule') {
      if (ALT_EDIT_STEPS.includes(s)) {
        // Alternatife özgü düzenleme menüleri: seçili alternatifte kal, girdilerini sekmeye yaz
        syncAltCfgOnly();
      } else {
        restoreMainAltBeforeLeaving();
      }
    }
    if (s === 'rooms' || s === 'classes') { S.ui.stab = s; s = 'school'; }
    step = s;
    try { history.replaceState(null, '', '#' + s); } catch (_) { location.hash = s; }
    sel = '';
    render();
    window.scrollTo(0, 0);
  }

  /* =========================================================================
   * ANA RENDER DÖNGÜSÜ
   * ========================================================================= */
  function statPill() {
    const p = $('#topStatus'), o = getOcc(), tot = o.m.blocks.length, un = o.un.length;
    if (running) { p.className = 'pill warn'; p.textContent = running === 'improve' ? 'İyileştiriliyor…' : running === 'relax' ? 'Öneri aranıyor…' : 'Dağıtılıyor…'; return; }
    if (pc.some(x => x.lvl === 'err')) { p.className = 'pill err'; p.textContent = 'Çakışma var'; return; }
    if (tot && !un) { p.className = 'pill ok'; p.textContent = 'Program tam: ' + tot + '/' + tot + ' blok'; return; }
    p.className = 'pill'; p.textContent = tot ? `${tot - un}/${tot} blok yerleşik` : 'Veri bekleniyor';
  }

  let _lastSideMenuKey = '';
  let _lastSideFootKey = '';
  let _lastTopSchoolText = '';

  const MENU_ICONS = {
    dashboard: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    school: '<path d="M12 3 2 8l10 5 10-5-10-5zm-7 8v6l7 4 7-4v-6"/>',
    teachers: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    subjects: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    assignments: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h6"/>',
    constraints: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    auto_schedule: '<path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48 2.83-2.83"/>',
    timetables: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    analytics: '<path d="M3 3v18h18"/><path d="M7 15l4-4 4 3 5-6"/>',
    duty: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    reports: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    backup_sync: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
    account: '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>',
    system: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.8 2.1c-.8.5-1.3 1-1.3 1.9"/><circle cx="12" cy="17" r=".5"/>'
  };
  const menuSvg = id => `<svg class="mico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${MENU_ICONS[id] || MENU_ICONS.dashboard}</svg>`;

  let _idlePcTimer = 0;
  let _hasInitialPrecheck = false;

  function updateSideErrDot(hasErrDot) {
    const menuEl = $('#sideMenu');
    if (!menuEl) return;
    if (!menuEl.firstElementChild || _lastSideMenuKey !== hasErrDot) {
      _lastSideMenuKey = hasErrDot;
      const menuGroups = { dashboard: 'Kurulum', auto_schedule: 'Program & Analiz', duty: 'Yönetim & Çıktı', backup_sync: 'Sistem' };
      menuEl.innerHTML = EP.MENUS.map((m, i) => (menuGroups[m[0]] ? `<div class="menu-grp">${menuGroups[m[0]]}</div>` : '') + `<a href="#${m[0]}" class="${step === m[0] ? 'on' : ''}" data-step="${m[0]}">${menuSvg(m[0])}<i>${i + 1}</i><span>${m[1]}</span>${m[0] === 'auto_schedule' && hasErrDot === '1' ? '<b class="dot" title="Çakışma var"></b>' : ''}</a>`).join('');
    } else {
      menuEl.querySelectorAll('a[data-step]').forEach(el => el.classList.toggle('on', el.dataset.step === step));
    }
  }

  function scheduleIdlePrecheck() {
    if (_idlePcTimer) clearTimeout(_idlePcTimer);
    const targetRev = dataRev;
    _idlePcTimer = setTimeout(() => {
      _idlePcTimer = 0;
      reqIdle(() => {
        if (!S || dataRev !== targetRev) return;
        pc = getPrecheck();
        _hasInitialPrecheck = true;
        updateSideErrDot(pc.some(x => x.lvl === 'err') ? '1' : '0');
        statPill();
      });
    }, 240);
  }

  function render() {
    syncSubj();
    const needsSyncPrecheck = step === 'dashboard' || step === 'auto_schedule' || !_hasInitialPrecheck || (S.teachers || []).length <= 25;
    if (needsSyncPrecheck) {
      if (_idlePcTimer) { clearTimeout(_idlePcTimer); _idlePcTimer = 0; }
      pc = getPrecheck();
      _hasInitialPrecheck = true;
    } else if (_rc.rev === dataRev && _rc.precheck) {
      pc = _rc.precheck;
    } else {
      scheduleIdlePrecheck();
    }
    applyTheme(S.ui.theme || 'auto');
    applySideCollapsed();

    updateSideErrDot(pc.some(x => x.lvl === 'err') ? '1' : '0');
    const topSchoolText = S.school.name + ' · ' + S.school.year + (S.school.donem && S.school.donem !== 'Yıllık' ? ' · ' + S.school.donem : '');
    if (_lastTopSchoolText !== topSchoolText) {
      _lastTopSchoolText = topSchoolText;
      $('#topSchoolName').textContent = topSchoolText;
    }
    const curM = EP.MENUS.find(m => m[0] === step);
    const pgEl = $('#topPageName');
    if (pgEl) pgEl.textContent = curM ? curM[1] : 'Dağıtım ve Program';
    const sfEl = $('#sideFoot');
    if (sfEl) {
      const mem = isMember();
      const disp = mem ? (authUser.displayName || authUser.username || 'EvrakPlus Üyesi') : 'EvrakPlus Üyeliği';
      const sfKey = (S.ui.uiStyle === 'modern' ? 'M' : 'C') + '|' + (mem ? '1' : '0') + '|' + disp;
      if (!sfEl.firstElementChild || _lastSideFootKey !== sfKey) {
        _lastSideFootKey = sfKey;
        if (S.ui.uiStyle === 'modern') {
          const inits = disp.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toLocaleUpperCase('tr')).join('') || 'EP';
          sfEl.innerHTML = `<a href="#account" class="side-prof" data-step="account">
            <span class="side-av">${esc(inits)}</span>
            <div style="min-width:0;flex:1">
              <b>${esc(disp)}</b>
              <small style="color:${mem ? 'var(--ok)' : 'var(--sideMute)'}">${mem ? '● Üye Girişi Aktif' : 'Yerel kayıt aktif · Giriş yap'}</small>
            </div>
          </a>`;
        } else {
          sfEl.innerHTML = `Veriler yerel olarak otomatik saklanır. Kalıcı yedek için <b>JSON Yedek</b> indirin.<br><a href="${EP.EVRAKPLUS_SITE_URL}" target="_blank" rel="noopener" style="color:inherit">evrakplus.com</a>`;
        }
      }
    }
    const rtEl = $('#topRuntime');
    rtEl.textContent = isMember() ? ('Üye: ' + (authUser.displayName || authUser.username)) : (bridge ? 'Masaüstü' : webApi ? 'Web' : 'Çevrimdışı');
    rtEl.className = 'pill ' + (isMember() ? 'ok' : bridge ? 'ok' : webApi ? 'warn' : '');
    $('#bUndo').disabled = !undo.length;
    $('#bRedo').disabled = !redo.length;
    statPill();

    document.querySelectorAll('#mobNav button').forEach(b => b.classList.toggle('on', b.dataset.nav === step));

    const views = {
      dashboard: vDashboard, school: vOkul, teachers: vOgretmen, classes: () => { S.ui.stab = 'classes'; return vOkul(); },
      subjects: vHavuz, rooms: () => { S.ui.stab = 'rooms'; return vOkul(); }, assignments: vDersler, constraints: vKural,
      auto_schedule: vDagitim, timetables: vTimetables, analytics: vAnalytics, duty: vDuty,
      reports: () => EP.vRapor(S, H, isMember()), backup_sync: vProje, account: vAccount,
      system: vSystem, help: vHelp
    };
    const prevScrolls = [...document.querySelectorAll('#view .scroll')].map(el => [el.scrollLeft, el.scrollTop]);
    let viewHtml = (views[step] || vDagitim)();
    if (ALT_EDIT_STEPS.includes(step) && Array.isArray(S.altPlans) && S.altPlans.length > 1 && S.ui.altTabId && S.ui.altTabId !== S.activeAltId) {
      const ap = S.altPlans.find(p => p.id === S.ui.altTabId);
      if (ap) {
        viewHtml = `<div class="msg info" style="margin-bottom:12px"><span class="ic">i</span><div><b>“${esc(ap.name)}” alternatifi üzerinde çalışıyorsunuz</b><div class="sug">Bu menüdeki değişiklikler yalnızca bu alternatife uygulanır; Ana Program etkilenmez. Bitince <b>Dağıtım ve Program</b> sayfasında bu alternatif için Baştan dağıt yapın.</div></div><div class="row" style="gap:6px"><button class="btn sm pri" data-step="auto_schedule">Dağıtıma Dön</button></div></div>` + viewHtml;
      }
    }
    $('#view').innerHTML = viewHtml;
    const nextScrolls = document.querySelectorAll('#view .scroll');
    prevScrolls.forEach(([sl, st], idx) => {
      if (nextScrolls[idx]) { nextScrolls[idx].scrollLeft = sl; nextScrolls[idx].scrollTop = st; }
    });
    applyReportZoom();
    renderUpdateBanner();
    renderPop();
  }

  /* =========================================================================
   * OLAY YÖNETİCİLERİ (100% Delegated — Zero Inline JS)
   * ========================================================================= */
  const onLazySelectTrigger = e => {
    const selEl = e.target && e.target.closest ? e.target.closest('select[data-lazy-topt],select[data-lazy-coopt],select[data-lazy-rehopt]') : null;
    if (selEl) hydrateLazySelect(selEl);
  };
  document.addEventListener('mousedown', onLazySelectTrigger, true);
  document.addEventListener('focusin', onLazySelectTrigger, true);
  document.addEventListener('keydown', onLazySelectTrigger, true);

  document.addEventListener('click', async e => {
    const mob = e.target.closest('#mobNav button[data-nav]');
    if (mob) { go(mob.dataset.nav); return; }
    const st = e.target.closest('[data-step]');
    if (st) { e.preventDefault(); go(st.dataset.step); return; }
    if (pop && !e.target.closest('#pop') && !e.target.closest('td.cell,.sh td[data-act]')) closePop();

    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.tagName === 'A') e.preventDefault();
    const act = a.dataset.act, id = a.dataset.id;

    switch (act) {
      case 'toggleSide':
        S.ui.sideCollapsed = !S.ui.sideCollapsed;
        saveUi();
        applySideCollapsed(); applyReportZoom();
        break;
      case 'toggleTheme': {
        const cur = S.ui.theme || 'auto';
        const isDark = cur === 'dark' || (cur !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        S.ui.theme = isDark ? 'light' : 'dark';
        saveUi();
        applyTheme(S.ui.theme);
        toast(S.ui.theme === 'dark' ? 'Koyu tema açıldı.' : 'Açık tema açıldı.');
      } break;
      case 'dtool':
        S.ui.dtool = S.ui.dtool === a.dataset.v ? '' : a.dataset.v;
        saveUi();
        render();
        break;
      case 'ttab':
        S.ui.ttab = a.dataset.v || 'profile';
        saveUi();
        render();
        break;
      case 'ttLock':
        S.ui.ttLockOpen = !S.ui.ttLockOpen;
        saveUi();
        render();
        break;
      case 'entStep': {
        const v = S.ui.view || 'sinif';
        const ents = v === 'room' ? (S.rooms || []) : (v === 'sinif' || v === 'csh') ? S.classes : S.teachers;
        if (ents.length > 1) {
          const curIdx = Math.max(0, ents.findIndex(e => e.id === S.ui.ent));
          const delta = Number(a.dataset.d || 1);
          const nextIdx = (curIdx + delta + ents.length) % ents.length;
          S.ui.ent = ents[nextIdx].id;
          closePop(); sel = ''; saveUi(); render();
        }
      } break;
      case 'openTeacherTT':
        S.ui.view = 'ogr';
        S.ui.ent = a.dataset.id || '';
        go('timetables');
        break;
      case 'goQualityReport':
        S.ui.rtab = 'kq';
        go('reports');
        break;
      case 'openClassTT':
        S.ui.view = 'sinif';
        S.ui.ent = a.dataset.id || '';
        go('timetables');
        break;
      case 'goCompliance':
        go('analytics');
        setTimeout(() => { const el = document.getElementById('ruleCompliance'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
        break;
      case 'undo': if (undo.length) { redo.push(serializeUndoSnap(S)); S = restoreUndoSnap(undo.pop()); sel = ''; commit(); } break;
      case 'redo': if (redo.length) { undo.push(serializeUndoSnap(S)); S = restoreUndoSnap(redo.pop()); sel = ''; commit(); } break;
      case 'saveJson': downloadBlob(fileName('json'), projJson(), 'application/json'); break;
      case 'copyJson': showText('Proje JSON', projJson()); break;
      case 'solve': runSolve('full'); break;
      case 'altAddTab': {
        ensureAltTabsInitialized();
        syncActiveAltTabFromState();
        const num = S.altPlans.length + 1;
        const altId = 'alt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        const newTab = {
          id: altId,
          name: `Alternatif #${num}`,
          createdAt: new Date().toISOString(),
          place: JSON.parse(JSON.stringify(S.place || {})),
          last: S.last ? JSON.parse(JSON.stringify(S.last)) : null,
          stats: snapScheduleMetrics(S.place),
          qualityScore: S.last && S.last.qualityScore != null ? S.last.qualityScore : null,
          cfg: altCfgSnap(),
          meta: altMetaSnap()
        };
        S.altPlans.push(newTab);
        loadAltTabIntoState(altId);
        bumpDataRev(); save(); render();
        toast(`"${newTab.name}" sekmesi açıldı. Öğretmenler ve Müsaitlik, Dersler ve Bloklar, Ders Görevlendirmeleri ve Kural/Kısıt menülerinde yapacağınız değişiklikler yalnızca bu alternatife uygulanır; Ana Program bozulmaz.`, 9000);
      } break;
      case 'altSwitch': {
        ensureAltTabsInitialized();
        syncActiveAltTabFromState();
        loadAltTabIntoState(id);
        bumpDataRev(); saveUi(); render();
      } break;
      case 'altSetMain': {
        ensureAltTabsInitialized();
        syncActiveAltTabFromState();
        const p = S.altPlans.find(x => x.id === id);
        if (!p) break;
        snap();
        S.activeAltId = p.id;
        loadAltTabIntoState(p.id);
        S.lastSolvedHash = typeof EP.scheduleInputHash === 'function' ? EP.scheduleInputHash(S) : '';
        S.pendingChangeMenus = [];
        S.dismissedChangeHash = '';
        bumpDataRev(); save(); render();
        toast(`★ "${p.name}" artık okulun Ana Programı olarak belirlendi! Tüm tablolar, PDF ve çıktılar bu programı kullanacak.`);
      } break;
      case 'altDel': {
        if (!Array.isArray(S.altPlans) || S.altPlans.length <= 1) break;
        const p = S.altPlans.find(x => x.id === id);
        if (!p) break;
        if (p.id === S.activeAltId) {
          toast('Ana Program sekmesi silinemez; önce başka bir sekmeyi Ana Program yapın.');
          break;
        }
        S.altPlans = S.altPlans.filter(x => x.id !== id);
        loadAltTabIntoState(S.activeAltId);
        bumpDataRev(); save(); render();
        toast(`"${p.name}" sekmesi silindi.`);
      } break;
      case 'fixRehMismatch': {
        const cl = S.classes.find(x => x.id === id);
        if (!cl || !cl.rehber) break;
        const rCard = S.cards.find(cd => cd.classId === cl.id && typeof EP.isRehberCard === 'function' && EP.isRehberCard(S, cd));
        if (rCard) {
          snap();
          rCard.teacherId = cl.rehber;
          commit();
          toast(`${cl.name} Rehberlik dersi şube rehberiyle (${tName(S.teachers.find(x => x.id === cl.rehber))}) eşitlendi.`);
        }
      } break;
      case 'saveDisplayName': {
        const val = ($('#authDispName') || {}).value || '';
        const clean = val.replace(/\s+/g, ' ').trim();
        if (bridge && typeof bridge.setAuthDisplayName === 'function') {
          const st = await bridge.setAuthDisplayName(clean);
          if (st) authUser = st;
          render();
          toast(clean ? `Görünen ad güncellendi: ${clean}` : 'Görünen ad varsayılana döndürüldü.');
        } else if (authUser) {
          authUser.displayName = clean || authUser.username;
          render();
          toast('Görünen ad güncellendi.');
        }
      } break;
      case 'fill': runSolve('fill'); break;
      case 'improve': runImprove(); break;
      case 'relax': runRelax(); break;
      case 'goDutyTab': go('duty'); break;
      case 'unTab': S.ui.unTab = a.dataset.v; saveUi(); render(); break;
      case 'sugTab': S.ui.sugTab = a.dataset.v; saveUi(); render(); break;
      case 'tViewMode': {
        const m = a.dataset.v;
        S.ui.tViewMode = (m === 'sheet' || m === 'sort') ? m : 'card';
        if (S.ui.tViewMode === 'card' && S.ui.ttab === 'avail') S.ui.availView = 'single';
        if (S.ui.tViewMode === 'sheet') S.ui.availView = 'sheet';
        saveUi(); render();
      } break;
      case 'goTeacherSort':
        S.ui.tViewMode = 'sort';
        go('teachers');
        break;
      case 'openTeacherSheetReport':
        S.ui.rtab = 'ts';
        go('reports');
        break;
      case 'moveTUp':
        if (e && e.stopPropagation) e.stopPropagation();
        moveTeacherByOffset(id, -1);
        break;
      case 'moveTDown':
        if (e && e.stopPropagation) e.stopPropagation();
        moveTeacherByOffset(id, 1);
        break;
      case 'moveTTop':
        if (e && e.stopPropagation) e.stopPropagation();
        moveTeacherToIndex(id, 0);
        break;
      case 'moveTBottom':
        if (e && e.stopPropagation) e.stopPropagation();
        moveTeacherToIndex(id, (S.teachers || []).length - 1);
        break;
      case 'sortTeachers':
        sortTeachersBy(a.dataset.v);
        break;
      case 'availSingleMode':
        S.ui.tViewMode = 'card';
        S.ui.ttab = 'avail';
        S.ui.availView = 'single';
        saveUi(); render();
        break;
      case 'availFilter': S.ui.availFilter = a.dataset.v || 'all'; saveUi(); render(); break;
      case 'availBrush': S.ui.availBrush = a.dataset.v || 'cycle'; saveUi(); render(); break;
      case 'goTeacherCard':
        if (id) S.ui.tsel = id;
        S.ui.tViewMode = 'card';
        S.ui.ttab = 'profile';
        saveUi(); render();
        break;
      case 'clearAllTeachersClosed': {
        snap();
        let opened = 0, tCnt = 0;
        for (const t of (S.teachers || [])) {
          if (!t.av) continue;
          let hitT = false;
          for (const k of Object.keys(t.av)) {
            if (t.av[k] === 1) { delete t.av[k]; opened++; hitT = true; }
          }
          if (hitT) tCnt++;
        }
        commit();
        toast(`${tCnt} öğretmende toplam ${opened} kapalı saat açıldı.`);
      } break;
      case 'openAvailFreeDay': {
        S.ui.ttab = 'avail';
        S.ui.tViewMode = 'sheet';
        S.ui.availView = 'sheet';
        const curT = S.teachers.find(x => x.id === S.ui.tsel);
        if (!curT || (typeof EP.teacherClosedDays === 'function' && EP.teacherClosedDays(S, curT).length > 0)) {
          const openT = S.teachers.find(x => typeof EP.teacherClosedDays === 'function' && EP.teacherClosedDays(S, x).length === 0);
          if (openT) S.ui.tsel = openT.id;
        }
        saveUi();
        render();
        const box = $('#freeDayBox');
        if (box && typeof box.scrollIntoView === 'function') box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } break;
      case 'makeTeacherFreeDay': {
        const t = S.teachers.find(x => x.id === id);
        if (!t) break;
        const pick = EP.pickBestFreeDayForTeacher(S, t);
        if (!pick.ok) { toast(pick.reason || 'Bu öğretmen için uygun boş gün oluşturulamadı.'); break; }
        snap();
        EP.applyFreeDayClose(S, t, pick.day);
        commit();
        toast(`${t.name} için ${pick.dayName} günü boş gün olarak kapatıldı.${pick.isDutyDay ? ' (Not: Nöbet günüyle çakışıyor, nöbet ekranını güncelleyebilirsiniz.)' : ''}`);
      } break;
      case 'clearTeacherClosed': {
        const t = S.teachers.find(x => x.id === id);
        if (!t) break;
        snap();
        t.av = t.av || {};
        let opened = 0;
        for (const k of Object.keys(t.av)) {
          if (t.av[k] === 1) { delete t.av[k]; opened++; }
        }
        commit();
        toast(`${t.name}: ${opened} kapalı saat açıldı.`);
      } break;
      case 'autoFreeDaysMaxSolver': {
        snap();
        const res = EP.assignFreeDaysToOpenTeachers(S, 'solver_max');
        S.ui.autoFreeDays = true;
        commit();
        if (!res.updated.length) {
          toast('Uygun boş gün hedefi tanımlanabilecek öğretmen bulunamadı; Maksimum boş gün modu yine de açıldı.');
        } else {
          toast(`${res.updated.length} öğretmene yüküne göre maksimum (1–4) boş gün hedefi atandı ve Dağıtım > Maksimum boş gün modu açıldı.`);
        }
      } break;
      case 'autoFreeDaysSolver': {
        snap();
        const res = EP.assignFreeDaysToOpenTeachers(S, 'solver');
        commit();
        if (!res.updated.length) {
          toast(res.totalOpen ? 'Günü kapatılmayan öğretmenlerin ders yükü 1 boş gün bırakmaya yetmedi.' : 'Günü kapatılmayan öğretmen bulunamadı.');
        } else {
          toast(`${res.updated.length} açık öğretmene “1 gün otomatik boş gün (çözücü seçsin)” hedefi atandı.${res.skipped.length ? ` (${res.skipped.length} öğretmen yük/kural nedeniyle atlandı)` : ''}`);
        }
      } break;
      case 'autoFreeDaysClose': {
        snap();
        const res = EP.assignFreeDaysToOpenTeachers(S, 'close');
        commit();
        if (!res.updated.length) {
          toast(res.totalOpen ? 'Günü kapatılmayan öğretmenler için kapasite/kilit nedeniyle boş gün kapatılamadı.' : 'Günü kapatılmayan öğretmen bulunamadı.');
        } else {
          const dist = Object.entries(res.closedByDay).map(([dn, cnt]) => `${dn}: ${cnt}`).join(', ');
          toast(`${res.updated.length} açık öğretmene dengeli boş gün kapatıldı (${dist}).${res.skipped.length ? ` ${res.skipped.length} öğretmen atlandı.` : ''}`);
        }
      } break;
      case 'clearAllFreeDayTargets': {
        snap();
        const res = EP.assignFreeDaysToOpenTeachers(S, 'clearSolver');
        commit();
        toast(`${res.cleared || 0} öğretmenin otomatik boş gün hedefi sıfırlandı.`);
      } break;
      case 'dismissChangeBanner': {
        const curHash = typeof EP.scheduleInputHash === 'function' ? EP.scheduleInputHash(S) : '';
        S.dismissedChangeHash = curHash || ('rev-' + (S.revision || 0));
        S.pendingChangeMenus = [];
        saveUi();
        render();
        toast('Değişiklik uyarısı kapatıldı. Yeni bir değişiklik olduğunda tekrar gösterilecektir.');
      } break;
      case 'closeRecFreeDay': {
        const t = S.teachers.find(x => x.id === id);
        const d0 = Number(a.dataset.d);
        if (!t || !Number.isInteger(d0) || d0 < 0) break;
        snap();
        EP.applyFreeDayClose(S, t, d0);
        commit();
        toast(`${t.name} için ${GUN[d0] || ''} günü önerilen boş gün olarak kapatıldı.`);
      } break;
      case 'setSolverFreeDay': {
        const t = S.teachers.find(x => x.id === id);
        if (!t) break;
        snap();
        t.wantFreeDays = Math.max(1, Number(t.wantFreeDays || 0));
        commit();
        toast(`${t.name} için “${t.wantFreeDays} boş gün (çözücü seçsin)” hedefi atandı.`);
      } break;
      case 'clearSolverFreeDay': {
        const t = S.teachers.find(x => x.id === id);
        if (!t) break;
        snap();
        t.wantFreeDays = 0;
        commit();
        toast(`${t.name} otomatik boş gün hedefi kaldırıldı.`);
      } break;
      case 'applyRecFreeDaysClose': {
        snap();
        const res = EP.applyRecommendedFreeDays(S, 'safe_close');
        commit();
        toast(res.updated.length
          ? `${res.updated.length} öğretmenin güvenli önerilen boş günü kapatıldı.`
          : 'Kapatılacak güvenli boş gün önerisi bulunamadı.');
      } break;
      case 'applyRecFreeDaysSolver': {
        snap();
        const res = EP.applyRecommendedFreeDays(S, 'solver_all');
        commit();
        toast(res.updated.length
          ? `${res.updated.length} uygun öğretmene çözücü boş gün hedefi atandı.`
          : 'Çözücü boş gün hedefi atanacak uygun öğretmen bulunamadı.');
      } break;
      case 'applyRecFreeDaysMaxSolver': {
        snap();
        const res = EP.applyRecommendedFreeDays(S, 'solver_max');
        S.ui.autoFreeDays = true;
        commit();
        toast(res.updated.length
          ? `${res.updated.length} öğretmene maksimum (1–4) boş gün hedefi atandı ve Maksimum boş gün açıldı.`
          : 'Maksimum boş gün hedefi güncellenecek ek öğretmen bulunamadı; Maksimum boş gün açıldı.');
      } break;
      case 'enableAutoFreeAndSolve': {
        S.ui.autoFreeDays = true;
        saveUi();
        runSolve('full');
      } break;
      case 'openTeacherDay': {
        const t = S.teachers.find(x => x.id === id);
        const d0 = Number(a.dataset.d);
        if (!t || !Number.isInteger(d0)) break;
        snap();
        t.av = t.av || {};
        let opened = 0;
        for (let p = 0; p < (+S.school.P || 7); p++) {
          if (t.av[d0 + '-' + p] === 1) { delete t.av[d0 + '-' + p]; opened++; }
        }
        commit();
        toast(`${t.name} · ${GUN[d0] || ''} günündeki ${opened} kapalı saat açıldı. Şimdi yeniden dağıtabilirsiniz.`);
      } break;
      case 'openTeacherAllClosed': {
        const t = S.teachers.find(x => x.id === id);
        if (!t) break;
        snap();
        t.av = t.av || {};
        let opened = 0;
        for (const k of Object.keys(t.av)) {
          if (t.av[k] === 1) { delete t.av[k]; opened++; }
        }
        commit();
        toast(`${t.name}: tüm ${opened} kapalı saat açıldı. Şimdi yeniden dağıtabilirsiniz.`);
      } break;
      case 'openClassDay': {
        const cls = S.classes.find(x => x.id === id);
        const d0 = Number(a.dataset.d);
        if (!cls || !Number.isInteger(d0)) break;
        snap();
        const before = (cls.closed || []).length;
        cls.closed = (cls.closed || []).filter(k => +k.split('-')[0] !== d0);
        const opened = before - cls.closed.length;
        commit();
        toast(`${cls.name} · ${GUN[d0] || ''} günündeki ${opened} kapalı saat açıldı.`);
      } break;
      case 'relaxTeacherLimit': {
        const t = S.teachers.find(x => x.id === id);
        const fld = a.dataset.f;
        const val = Number(a.dataset.v);
        if (!t || (fld !== 'dmax' && fld !== 'cmax')) break;
        snap();
        t[fld] = Math.max(0, val);
        commit();
        toast(`${t.name}: ${fld === 'dmax' ? 'günlük ders sınırı ' + t.dmax : (t.cmax ? 'ardışık ders sınırı ' + t.cmax : 'ardışık ders sınırı sınırsız')} yapıldı.`);
      } break;
      case 'assignCardTeacher':
      case 'reassignCardTeacher': {
        const card = S.cards.find(x => x.id === id);
        const t = S.teachers.find(x => x.id === a.dataset.t);
        if (!card || !t) break;
        snap();
        card.teacherId = t.id;
        if (SB(card.subj) === EP.REHB) {
          const cl = S.classes.find(x => x.id === card.classId);
          if (cl) cl.rehber = t.id;
        }
        const { bad } = EP.placedCore(S);
        bad.filter(b => b.split(':')[0] === card.id).forEach(b => delete S.place[b]);
        commit();
        toast(`${cName(card.classId)} ${SN(card.subj)} → ${t.name} üzerine atandı.`);
      } break;
      case 'placeSingleDirect': {
        const d0 = Number(a.dataset.d), p0 = Number(a.dataset.p);
        if (!id || !Number.isInteger(d0) || !Number.isInteger(p0)) break;
        snap();
        S.place[id] = { d: d0, p: p0, lock: false };
        const { bad } = EP.placedCore(S);
        if (bad.includes(id)) {
          S = restoreUndoSnap(undo.pop());
          commit();
          toast('Bu slot artık uygun değil; “Dağıtılmayanları dağıt” ile deneyin.');
          break;
        }
        commit();
        toast(`✓ Ders ${GUN[d0] || ''} ${p0 + 1}. saate yerleştirildi.`);
      } break;
      case 'exactAssignAndPlace': {
        const card = S.cards.find(x => x.id === a.dataset.cid);
        const t = S.teachers.find(x => x.id === a.dataset.t);
        const bid = a.dataset.bid;
        const d0 = Number(a.dataset.d), p0 = Number(a.dataset.p);
        if (!card || !t || !bid || !Number.isInteger(d0) || !Number.isInteger(p0)) break;
        snap();
        card.teacherId = t.id;
        if (SB(card.subj) === EP.REHB) {
          const cl = S.classes.find(x => x.id === card.classId);
          if (cl) cl.rehber = t.id;
        }
        S.place[bid] = { d: d0, p: p0, lock: false };
        const { bad } = EP.placedCore(S);
        if (bad.includes(bid)) {
          delete S.place[bid];
          commit();
          toast(`${t.name} atandı; kalan bloklar için Dağıtılmayanları Dağıt çalıştırabilirsiniz.`);
          break;
        }
        commit();
        toast(`✓ Kesin çözüm uygulandı: ${t.name} atandı ve ${GUN[d0] || ''} ${p0 + 1}. derse yerleştirildi.`);
      } break;
      case 'exactSwapAndPlace':
      case 'exactUnlockSwapAndPlace': {
        const bid = a.dataset.bid, moveBid = a.dataset.moveBid || a.dataset.movebid;
        const d1 = Number(a.dataset.d1), p1 = Number(a.dataset.p1);
        const d2 = Number(a.dataset.d2), p2 = Number(a.dataset.p2);
        if (!bid || !moveBid || !S.place[moveBid]) break;
        snap();
        const wasLocked = Boolean(S.place[moveBid].lock);
        S.place[moveBid] = { d: d2, p: p2, lock: act === 'exactUnlockSwapAndPlace' ? false : wasLocked };
        S.place[bid] = { d: d1, p: p1, lock: false };
        const { bad } = EP.placedCore(S);
        if (bad.includes(bid) || bad.includes(moveBid)) {
          S = restoreUndoSnap(undo.pop());
          commit();
          toast('Tablo değiştiği için kaydırma uygulanamadı; öneriler güncellendi.');
          break;
        }
        commit();
        toast(`✓ Kesin çözüm uygulandı: engelleyen ders ${GUN[d2] || ''} ${p2 + 1}. derse kaydırıldı ve ders ${GUN[d1] || ''} ${p1 + 1}. derse yerleştirildi.`);
      } break;
      case 'exactSplitAndPlace': {
        const card = S.cards.find(x => x.id === a.dataset.cid);
        const origBid = a.dataset.origBid || a.dataset.origbid || '';
        const nextPat = a.dataset.pat || '';
        const slotsCode = a.dataset.slots || '';
        if (!card || !nextPat || !slotsCode || EP.patSum(nextPat) !== +card.hours) break;
        snap();
        const oldParts = EP.parsePat(card.pattern, card.hours);
        const keepPool = [];
        for (let k = 0; k < oldParts.length; k++) {
          const bk = card.id + ':' + k;
          if (bk !== origBid && S.place[bk]) keepPool.push({ ...S.place[bk], len: oldParts[k] });
        }
        const newSlots = slotsCode.split(',').filter(Boolean).map(tok => {
          const [sd, sp, sl] = tok.split(':').map(Number);
          return { d: sd, p: sp, len: sl, lock: false };
        });
        const pool = [...keepPool, ...newSlots];
        EP.dropPlace(S, card.id);
        card.pattern = nextPat;
        card.bmode = 'fixed';
        card.bpats = [nextPat];
        const newParts = EP.parsePat(nextPat, card.hours);
        newParts.forEach((plen, nk) => {
          const idx = pool.findIndex(x => x.len === plen);
          if (idx >= 0) {
            const it = pool.splice(idx, 1)[0];
            S.place[card.id + ':' + nk] = { d: it.d, p: it.p, lock: Boolean(it.lock) };
          }
        });
        const { bad } = EP.placedCore(S);
        if (bad.some(b => b.split(':')[0] === card.id)) {
          S = restoreUndoSnap(undo.pop());
          commit();
          toast('Blok bölme sırasında tablo çakışması oluştu; öneriler yenilendi.');
          break;
        }
        commit();
        toast(`✓ Kesin çözüm uygulandı: ${cName(card.classId)} ${SN(card.subj)} bloğu ${nextPat} yapıldı ve tüm parçaları yerleştirildi.`);
      } break;
      case 'exactOpenSlotsAndPlace': {
        const bid = a.dataset.bid;
        const t = S.teachers.find(x => x.id === a.dataset.tid);
        const cls = S.classes.find(x => x.id === a.dataset.cid);
        const d0 = Number(a.dataset.d), p0 = Number(a.dataset.p), len0 = Math.max(1, Number(a.dataset.len) || 1);
        if (!bid || !Number.isInteger(d0) || !Number.isInteger(p0)) break;
        snap();
        if (t) {
          t.av = t.av || {};
          for (let k = 0; k < len0; k++) {
            const key = d0 + '-' + (p0 + k);
            if (t.av[key] === 1) delete t.av[key];
          }
          if (typeof EP.reconcileTeacherFreeDayTarget === 'function') EP.reconcileTeacherFreeDayTarget(S, t);
        }
        if (cls && Array.isArray(cls.closed)) {
          const rm = new Set(Array.from({ length: len0 }, (_, k) => d0 + '-' + (p0 + k)));
          cls.closed = cls.closed.filter(k => !rm.has(k));
        }
        S.place[bid] = { d: d0, p: p0, lock: false };
        const { bad } = EP.placedCore(S);
        if (bad.includes(bid)) {
          S = restoreUndoSnap(undo.pop());
          commit();
          toast('Saat açılsa da başka bir kural engelledi; öneriler güncellendi.');
          break;
        }
        commit();
        toast(`✓ Kesin çözüm uygulandı: yalnızca ${GUN[d0] || ''} ${p0 + 1}${len0 > 1 ? '–' + (p0 + len0) : ''}. ders açıldı ve blok yerleştirildi.`);
      } break;
      case 'exactRelaxAndPlace': {
        const bid = a.dataset.bid;
        const t = S.teachers.find(x => x.id === a.dataset.tid);
        const kind = a.dataset.kind;
        const d0 = Number(a.dataset.d), p0 = Number(a.dataset.p);
        const ruleId = a.dataset.ruleId || a.dataset.ruleid || '';
        if (!bid || !Number.isInteger(d0) || !Number.isInteger(p0)) break;
        snap();
        if (kind === 'dmax' && t) t.dmax = Math.max(+t.dmax || 1, Number(a.dataset.val) || (+S.school.P || 7));
        else if (kind === 'cmax' && t) t.cmax = 0;
        else if (kind === 'diff') {
          const r = (S.rules || []).find(x => x.id === ruleId || x.type === 'diff');
          if (r) r.on = false;
        }
        S.place[bid] = { d: d0, p: p0, lock: false };
        const { bad } = EP.placedCore(S);
        if (bad.includes(bid)) {
          S = restoreUndoSnap(undo.pop());
          commit();
          toast('Kural esnetilse de yerleşemedi; Baştan Dağıt ile deneyin.');
          break;
        }
        commit();
        toast(`✓ Kesin çözüm uygulandı ve ders ${GUN[d0] || ''} ${p0 + 1}. derse yerleştirildi.`);
      } break;
      case 'applyAllExactFixes': {
        const beforeUn = EP.occ(S).un.length;
        if (!beforeUn) break;
        snap();
        let applied = 0;
        for (let stepIdx = 0; stepIdx < beforeUn; stepIdx++) {
          const curSug = EP.analyzeUnplacedSuggestions(S, lastInfeasibleDiag);
          const topGuar = (curSug.directFixes || []).find(f => f.guaranteed && f.actions && f.actions[0]);
          if (!topGuar) break;
          const ac = topGuar.actions[0];
          const dt = ac.data || {};
          let okStep = false;
          if (ac.act === 'placeSingleDirect') {
            S.place[dt.id] = { d: +dt.d, p: +dt.p, lock: false };
            okStep = !EP.placedCore(S).bad.includes(dt.id);
            if (!okStep) delete S.place[dt.id];
          } else if (ac.act === 'exactSwapAndPlace' || ac.act === 'exactUnlockSwapAndPlace') {
            const prevMove = S.place[dt.moveBid] ? { ...S.place[dt.moveBid] } : null;
            if (prevMove) {
              S.place[dt.moveBid] = { d: +dt.d2, p: +dt.p2, lock: ac.act === 'exactUnlockSwapAndPlace' ? false : Boolean(prevMove.lock) };
              S.place[dt.bid] = { d: +dt.d1, p: +dt.p1, lock: false };
              const bad = EP.placedCore(S).bad;
              okStep = !bad.includes(dt.bid) && !bad.includes(dt.moveBid);
              if (!okStep) { S.place[dt.moveBid] = prevMove; delete S.place[dt.bid]; }
            }
          } else if (ac.act === 'exactOpenSlotsAndPlace') {
            const tObj = S.teachers.find(x => x.id === dt.tid);
            const clsObj = S.classes.find(x => x.id === dt.cid);
            const d0 = +dt.d, p0 = +dt.p, len0 = Math.max(1, +dt.len || 1);
            if (tObj) {
              tObj.av = tObj.av || {};
              for (let k = 0; k < len0; k++) if (tObj.av[d0 + '-' + (p0 + k)] === 1) delete tObj.av[d0 + '-' + (p0 + k)];
            }
            if (clsObj && Array.isArray(clsObj.closed)) {
              const rm = new Set(Array.from({ length: len0 }, (_, k) => d0 + '-' + (p0 + k)));
              clsObj.closed = clsObj.closed.filter(k => !rm.has(k));
            }
            S.place[dt.bid] = { d: d0, p: p0, lock: false };
            okStep = !EP.placedCore(S).bad.includes(dt.bid);
            if (!okStep) delete S.place[dt.bid];
          } else if (ac.act === 'exactAssignAndPlace') {
            const cardObj = S.cards.find(x => x.id === dt.cid);
            if (cardObj) {
              cardObj.teacherId = dt.t;
              S.place[dt.bid] = { d: +dt.d, p: +dt.p, lock: false };
              okStep = !EP.placedCore(S).bad.includes(dt.bid);
              if (!okStep) delete S.place[dt.bid];
            }
          } else if (ac.act === 'exactSplitAndPlace') {
            const cardObj = S.cards.find(x => x.id === dt.cid);
            if (cardObj && EP.patSum(dt.pat) === +cardObj.hours) {
              const oldP = EP.parsePat(cardObj.pattern, cardObj.hours);
              const pool = [];
              for (let k = 0; k < oldP.length; k++) {
                const bk = cardObj.id + ':' + k;
                if (bk !== dt.origBid && S.place[bk]) pool.push({ ...S.place[bk], len: oldP[k] });
              }
              for (const tok of String(dt.slots || '').split(',').filter(Boolean)) {
                const [sd, sp, sl] = tok.split(':').map(Number);
                pool.push({ d: sd, p: sp, len: sl, lock: false });
              }
              EP.dropPlace(S, cardObj.id);
              cardObj.pattern = dt.pat; cardObj.bmode = 'fixed'; cardObj.bpats = [dt.pat];
              EP.parsePat(dt.pat, cardObj.hours).forEach((plen, nk) => {
                const idx = pool.findIndex(x => x.len === plen);
                if (idx >= 0) { const it = pool.splice(idx, 1)[0]; S.place[cardObj.id + ':' + nk] = { d: it.d, p: it.p, lock: Boolean(it.lock) }; }
              });
              okStep = !EP.placedCore(S).bad.some(b => b.split(':')[0] === cardObj.id);
            }
          } else if (ac.act === 'exactRelaxAndPlace') {
            const tObj = S.teachers.find(x => x.id === dt.tid);
            if (dt.kind === 'dmax' && tObj) tObj.dmax = Math.max(+tObj.dmax || 1, +dt.val || (+S.school.P || 7));
            else if (dt.kind === 'cmax' && tObj) tObj.cmax = 0;
            else if (dt.kind === 'diff') { const r = (S.rules || []).find(x => x.id === dt.ruleId || x.type === 'diff'); if (r) r.on = false; }
            S.place[dt.bid] = { d: +dt.d, p: +dt.p, lock: false };
            okStep = !EP.placedCore(S).bad.includes(dt.bid);
            if (!okStep) delete S.place[dt.bid];
          }
          if (!okStep) break;
          applied++;
        }
        const afterUn = EP.occ(S).un.length;
        commit();
        toast(applied
          ? `✓ ${applied} kesin çözüm uygulandı! Yerleşmeyen blok: ${beforeUn} → ${afterUn}.`
          : 'Doğrudan uygulanabilecek kesin çözüm kalmadı; Baştan Dağıt ile tüm motorları çalıştırabilirsiniz.');
      } break;
      case 'splitUnplacedCard': {
        const card = S.cards.find(x => x.id === id);
        const np = a.dataset.p;
        if (!card || !np || EP.patSum(np) !== +card.hours) break;
        snap();
        card.pattern = np;
        card.bmode = 'fixed';
        card.bpats = [np];
        EP.dropPlace(S, card.id);
        commit();
        toast(`${cName(card.classId)} ${SN(card.subj)} blok düzeni ${np} yapıldı. Şimdi “Dağıtılmayanları dağıt” ile deneyin.`);
      } break;
      case 'unlockSingleBlock': {
        if (!id || !S.place[id]) break;
        snap();
        S.place[id].lock = false;
        commit();
        toast('Engelleyen dersin kilidi açıldı.');
      } break;
      case 'unlockClassBlocks': {
        const cm = EP.cardMap(S);
        snap();
        let n = 0;
        for (const [bid, pl] of Object.entries(S.place || {})) {
          if (!pl || !pl.lock) continue;
          const cd = cm.get(bid.split(':')[0]);
          if (cd && cd.classId === id) { pl.lock = false; n++; }
        }
        commit();
        toast(`${cName(id)}: ${n} kilitli dersin kilidi açıldı.`);
      } break;
      case 'unlockDayBlocks': {
        const d0 = Number(a.dataset.d);
        if (!Number.isInteger(d0)) break;
        snap();
        let n = 0;
        for (const pl of Object.values(S.place || {})) {
          if (pl && pl.lock && pl.d === d0) { pl.lock = false; n++; }
        }
        commit();
        toast(`${GUN[d0] || ''} günündeki ${n} kilitli dersin kilidi açıldı.`);
      } break;
      case 'relaxRule': {
        const r = (S.rules || []).find(x => x.id === id);
        if (!r) break;
        snap();
        r.on = false;
        commit();
        toast('İlgili kural geçici olarak devre dışı bırakıldı. Şimdi yeniden dağıtabilirsiniz.');
      } break;
      case 'clearCardRoom': {
        const card = S.cards.find(x => x.id === id);
        if (!card) break;
        snap();
        card.roomId = '';
        commit();
        toast(`${cName(card.classId)} ${SN(card.subj)} sabit derslik kısıtı kaldırıldı.`);
      } break;
      case 'applyRelaxTeacher': {
        const t = S.teachers.find(x => x.id === id);
        if (!t) break;
        snap();
        t.av = t.av || {};
        let opened = 0;
        for (const k of Object.keys(t.av)) {
          if (t.av[k] === 1) { delete t.av[k]; opened++; }
        }
        relax = null;
        commit();
        toast(`${t.name} için ${opened} kapalı saat açıldı; yeniden dağıtım başlatılıyor…`);
        runSolve('full');
      } break;
      case 'dutyTab': S.ui.dutyTab = a.dataset.v; saveUi(); render(); break;
      case 'toggleBulkLock':
        bulkMode = !bulkMode;
        if (!bulkMode) bulkSel.clear();
        closePop(); sel = ''; render();
        break;
      case 'bulkClearSel': bulkSel.clear(); bulkMode = false; render(); break;
      case 'bulkSelectVis': {
        const wantLock = a.dataset.v === 'locked';
        const seen = new Set();
        document.querySelectorAll('td[data-act="cell"][data-id]').forEach(td => {
          const bid = td.dataset.id;
          if (!bid || seen.has(bid) || !S.place[bid]) return;
          seen.add(bid);
          if (Boolean(S.place[bid].lock) === wantLock) bulkSel.add(bid);
        });
        bulkMode = true; render();
      } break;
      case 'bulkLockSel': {
        const lockVal = a.dataset.v === '1';
        const ids = [...bulkSel].filter(bid => Boolean(S.place[bid]));
        if (!ids.length) break;
        snap();
        let n = 0;
        for (const bid of ids) {
          if (Boolean(S.place[bid].lock) !== lockVal) { S.place[bid].lock = lockVal; n++; }
        }
        bulkSel.clear();
        commit();
        toast(`${n} ders ${lockVal ? 'kilitlendi' : 'kilidi açıldı'}.`);
      } break;
      case 'bulkToggleSel': {
        const ids = [...bulkSel].filter(bid => Boolean(S.place[bid]));
        if (!ids.length) break;
        snap();
        let lk = 0, ul = 0;
        for (const bid of ids) {
          S.place[bid].lock = !S.place[bid].lock;
          if (S.place[bid].lock) lk++; else ul++;
        }
        bulkSel.clear();
        commit();
        toast(`Toplu işlem tamamlandı: ${lk} ders kilitlendi, ${ul} dersin kilidi açıldı.`);
      } break;
      case 'goTAssign': S.ui.tsel = id; S.ui.dtab = 'ogretmen'; go('assignments'); break;
      case 'swapCardModal': openSwapCardModal(id); break;
      case 'unassignCard': {
        const c = S.cards.find(x => x.id === id); if (!c) break;
        snap(); c.teacherId = ''; EP.dropPlace(S, c.id); commit();
        toast(`${cName(c.classId)} ${SN(c.subj)} öğretmenden çıkarıldı (boştaki derslere alındı).`);
      } break;
      case 'claimCard':
      case 'takeOverCard': {
        const c = S.cards.find(x => x.id === id), t = S.teachers.find(x => x.id === a.dataset.t);
        if (!c || !t) break;
        snap(); c.teacherId = t.id;
        if (SB(c.subj) === EP.REHB) { const cl = S.classes.find(x => x.id === c.classId); if (cl) cl.rehber = t.id; }
        const { bad } = EP.placedCore(S);
        bad.filter(b => b.split(':')[0] === c.id).forEach(b => delete S.place[b]);
        const v = EP.tcViolation(S, t, c);
        const fb = ttkbFeedback(t, c);
        commit();
        toast(`${cName(c.classId)} ${SN(c.subj)} → ${t.name} üzerine alındı.` + fb + (v ? ` Uyarı: sınıf sınırı aşıldı (${v.h}/${v.r.max}).` : ''));
      } break;
      case 'tQuickAdd': {
        const t = S.teachers.find(x => x.id === id);
        const cid = ($('#tqaC_' + id) || {}).value, sj = ($('#tqaS_' + id) || {}).value;
        const h = Math.max(1, Math.min(12, +($('#tqaH_' + id) || {}).value || 2));
        const kind = ($('#tqaK_' + id) || {}).value || 'zorunlu';
        if (!t || !cid || !sj) { toast('Sınıf ve ders seçin.'); break; }
        if (EP.findClassSubjCard(S, cid, sj)) {
          toast(`${cName(cid)} sınıfına ${SN(sj)} dersi zaten atanmış! Aynı sınıfa aynı ders ikinci kez atanamaz.`);
          break;
        }
        snap();
        const nc = EP.newCard(S, cid, sj, h, kind);
        if (!nc) { toast('Bu sınıfa bu ders zaten atanmış.'); break; }
        nc.teacherId = t.id;
        const fb = ttkbFeedback(t, nc);
        commit();
        toast(`${cName(cid)} ${SN(sj)} (${h} sa) oluşturuldu ve ${t.name} üzerine atandı.` + fb);
      } break;
      case 'delCardConfirm': {
        const c = S.cards.find(x => x.id === id); if (!c) break;
        if (await ask(`${cName(c.classId)} ${SN(c.subj)} (${c.hours} sa) dersi sınıftan tamamen silinecek.`, 'Sil')) {
          snap(); S.cards = S.cards.filter(x => x.id !== id); EP.dropPlace(S, id); commit(); toast('Ders silindi.');
        }
      } break;
      case 'stop':
        nativeStopMode = 'stop';
        if (bridge && typeof bridge.cancelSolve === 'function') bridge.cancelSolve().catch(() => {});
        if (wk) { wk.terminate(); wk = null; }
        running = null; runCtx = null; if (relax && relax.run) relax = null;
        toast('Durduruldu; önceki program korundu.'); render();
        break;
      case 'verify': {
        const { bad } = EP.placedCore(S), o = EP.occ(S);
        if (bad.length) { snap(); bad.forEach(b => delete S.place[b]); commit(); toast(`${bad.length} geçersiz yerleşim boşa alındı.`); }
        else toast(o.un.length ? `Program geçerli; ${o.un.length} blok henüz yerleşmemiş.` : 'Program geçerli: çakışma yok, tüm dersler yerleşik.');
      } break;
      case 'view': S.ui.view = a.dataset.v; sel = ''; saveUi(); render(); break;
      case 'cell': {
        if (running) break;
        const key = a.dataset.key, tid = a.dataset.id || '', ent = a.dataset.ent, kind = a.dataset.kind;
        if (Date.now() - suppressNextCellClickAt < 250) break;
        if (tid && (bulkMode || e.ctrlKey || e.metaKey)) {
          if (cellClickTimer) { clearTimeout(cellClickTimer); cellClickTimer = null; }
          if (bulkSel.has(tid)) bulkSel.delete(tid); else bulkSel.add(tid);
          lastCellClick = null; sel = ''; closePop(); render();
          break;
        }
        const now = Date.now();
        if (tid && S.place[tid] && (e.detail >= 2 || (lastCellClick && lastCellClick.id === tid && lastCellClick.ent === ent && (now - lastCellClick.at) <= 550))) {
          if (cellClickTimer) { clearTimeout(cellClickTimer); cellClickTimer = null; }
          toggleCellLockQuick(tid);
          break;
        }
        if (sel && tid !== sel && moveTo(sel, key, tid, ent)) {
          if (cellClickTimer) { clearTimeout(cellClickTimer); cellClickTimer = null; }
          lastCellClick = null; sel = ''; closePop(); commit(); toast('Ders taşındı.');
          break;
        }
        if (tid && S.place[tid]) {
          lastCellClick = { id: tid, ent, key, at: now };
          if (cellClickTimer) clearTimeout(cellClickTimer);
          cellClickTimer = setTimeout(() => {
            cellClickTimer = null;
            if (tid === sel && pop && pop.id === tid) { sel = ''; closePop(); render(); }
            else { sel = tid; pop = { key, ent, kind, id: tid }; render(); }
          }, 230);
          break;
        }
        if (!tid && (e.detail >= 2 || (lastCellClick && !lastCellClick.id && lastCellClick.ent === ent && lastCellClick.key === key && (now - lastCellClick.at) <= 550))) {
          if (cellClickTimer) { clearTimeout(cellClickTimer); cellClickTimer = null; }
          toggleEntitySlotQuick(kind, ent, key);
          break;
        }
        lastCellClick = { id: '', ent, key, at: now };
        if (cellClickTimer) clearTimeout(cellClickTimer);
        cellClickTimer = setTimeout(() => {
          cellClickTimer = null;
          sel = ''; pop = { key, ent, kind, id: '' }; render();
        }, 230);
      } break;
      case 'pClose': closePop(); break;
      case 'pmOpen': if (pop) { pop.add = true; pop.id = ''; pop.cls = pop.cls || ''; sel = ''; renderPop(); } break;
      case 'pmPlace': if (pop) {
        const x = pop.key.split('-').map(Number); snap(); S.place[id] = { d: x[0], p: x[1], lock: !!S.ui.pmLock }; sel = ''; closePop(); commit();
        if (!await guardLock([id], S.ui.pmLock ? 'Yine de kilitle' : 'Yine de yerleştir')) break;
        toast(S.ui.pmLock ? 'Blok yerleştirildi ve kilitlendi.' : 'Blok yerleştirildi.');
      } break;
      case 'pmOpenT': if (pop) {
        const x = pop.key.split('-').map(Number), cd = S.cards.find(z => z.id === id.split(':')[0]), t = cd && S.teachers.find(z => z.id === cd.teacherId);
        if (!t) break;
        const len = EP.parsePat(cd.pattern, cd.hours)[+id.split(':')[1]] || 1;
        snap(); t.av = t.av || {};
        for (let q = 0; q < len; q++) { const kk = x[0] + '-' + (x[1] + q); if (t.av[kk] === 1) delete t.av[kk]; }
        S.place[id] = { d: x[0], p: x[1], lock: !!S.ui.pmLock };
        const { bad } = EP.placedCore(S);
        if (bad.includes(id)) { S = JSON.parse(undo.pop()); closePop(); commit(); toast('Saat açılsa da yerleşmiyor; değişiklik geri alındı.'); break; }
        sel = ''; closePop(); commit();
        if (!await guardLock([id], 'Yine de devam et')) break;
        toast(`${t.name} için saat açıldı ve ders yerleştirildi.`);
      } break;
      case 'pmPat': {
        const cd = S.cards.find(z => z.id === id); if (!cd) break;
        snap(); cd.pattern = a.dataset.p; EP.dropPlace(S, cd.id);
        if (!EP.effCfg(S, cd).own && EP.effCfg(S, cd).mode !== 'auto') { cd.bmode = 'fixed'; cd.bpats = [a.dataset.p]; }
        commit(); toast(`Blok ${a.dataset.p} yapıldı.`);
      } break;
      case 'pmAdd': if (pop) {
        const tch = pop.kind === 't' ? entOf('t', pop.ent) : null, cls = pop.kind === 'c' ? entOf('c', pop.ent) : S.classes.find(c => c.id === pop.cls);
        if (!cls) break;
        const k0 = EP.findSubj(S, a.dataset.n, cls.grade >= 1 && cls.grade <= 4 && EP.SO_SET.has(a.dataset.n));
        if (k0 && EP.findClassSubjCard(S, cls.id, k0)) {
          toast(`${cls.name} sınıfına ${a.dataset.n} dersi zaten atanmış!`);
          break;
        }
        snap(); const k = EP.ensureSubj(S, a.dataset.n, cls.grade), h = +a.dataset.h, kind = a.dataset.kind; syncSubj();
        const nc = EP.newCard(S, cls.id, k, h, kind);
        if (!nc) { toast(`${cls.name} sınıfına ${a.dataset.n} dersi zaten atanmış!`); break; }
        nc.pattern = a.dataset.p;
        if (!EP.effPats(S, nc).includes(nc.pattern)) { nc.bmode = 'fixed'; nc.bpats = [nc.pattern]; }
        if (tch) nc.teacherId = tch.id; else if (S.ui.amode !== 'off') EP.assignCards(S, [nc]);
        const r = placeHere(nc.id);
        if (r.ok && S.ui.pmLock) for (const kk in S.place) if (kk.split(':')[0] === nc.id) S.place[kk].lock = true;
        closePop(); sel = ''; commit();
        if (r.ok && !await guardLock(Object.keys(S.place).filter(kk => kk.split(':')[0] === nc.id), 'Yine de ekle')) break;
        toast(`${cls.name} ${a.dataset.n} eklendi${r.ok ? ' ve yerleştirildi.' : ' (yerleşmeyenlere alındı).'}`);
      } break;
      case 'pLock': if (pop && S.place[pop.id]) { snap(); const pid = pop.id; S.place[pid].lock = !S.place[pid].lock; const on = S.place[pid].lock; commit(); if (on) await guardLock([pid], 'Yine de kilitle'); } break;
      case 'pUnplace': if (pop && S.place[pop.id]) { snap(); delete S.place[pop.id]; sel = ''; closePop(); commit(); toast('Ders programdan çıkarıldı.'); } break;
      case 'pDelCard': if (pop && pop.id) {
        const cid = pop.id.split(':')[0], cd = EP.cardMap(S).get(cid);
        if (await ask(`${cName(cd.classId)} ${SN(cd.subj)} dersi tamamen silinecek.`, 'Sil')) { snap(); S.cards = S.cards.filter(c => c.id !== cid); EP.dropPlace(S, cid); sel = ''; closePop(); commit(); }
      } break;
      case 'pSlot': if (pop) {
        const e2 = entOf(pop.kind, pop.ent);
        const kd2 = pop.kind === 'c' ? 'cls' : pop.kind === 'r' ? 'room' : 't';
        const pre2 = new Set(EP.lockedInClosed(S, kd2, pop.ent).map(x => x.k));
        snap();
        if (pop.kind === 'c' || pop.kind === 'r') { const set = new Set(e2.closed || []); set.has(pop.key) ? set.delete(pop.key) : set.add(pop.key); e2.closed = [...set]; }
        else {
          e2.av = e2.av || {};
          if (e2.av[pop.key] === 1) delete e2.av[pop.key]; else e2.av[pop.key] = 1;
          if (typeof EP.reconcileTeacherFreeDayTarget === 'function') EP.reconcileTeacherFreeDayTarget(S, e2);
        }
        const hit2 = EP.lockedInClosed(S, kd2, pop.ent).filter(x => !pre2.has(x.k));
        if (hit2.length) {
          commit();
          const goOk = await warnAsk('Kapattığınız saatte kilitli ders var', hit2.map(x => x.txt + ' kilitli'), 'Yine de kapat ve dersi çıkar');
          if (!goOk) { S = restoreUndoSnap(undo.pop()); commit(); toast('Vazgeçildi.'); break; }
          hit2.forEach(x => delete S.place[x.k]);
        }
        const ev2 = EP.evictClosedPlacements(S);
        const totEv = hit2.length + ev2.length;
        closePop();
        commit();
        if (totEv) toast(`${totEv} ders kapatılan saatten çıkarılıp dağıtılamayan derslere düşürüldü.`);
      } break;
      case 'pDay': if (pop) {
        const e2 = entOf(pop.kind, pop.ent), d0 = +pop.key.split('-')[0], P = +S.school.P, keys = Array.from({ length: P }, (_, p) => d0 + '-' + p);
        const allC = keys.every(k => slotClosed(pop.kind, e2, k)), o2 = EP.occ(S), G = (pop.kind === 'c' ? o2.cG : pop.kind === 't' ? o2.tG : o2.rG)[e2.id] || {};
        const ids = [...new Set(keys.map(k => G[k] && G[k].id).filter(Boolean))];
        if (!allC && ids.length && !await ask(`${e2.name} için ${GUN[d0]} kapatılacak; ${ids.length} ders programdan çıkarılacak.`, 'Günü kapat')) break;
        snap();
        if (pop.kind === 'c' || pop.kind === 'r') { const set = new Set(e2.closed || []); keys.forEach(k => allC ? set.delete(k) : set.add(k)); e2.closed = [...set]; }
        else { e2.av = e2.av || {}; keys.forEach(k => { if (allC) delete e2.av[k]; else e2.av[k] = 1; }); }
        if (!allC) ids.forEach(x => delete S.place[x]);
        commit(); toast(allC ? GUN[d0] + ' açıldı.' : GUN[d0] + ' kapatıldı.');
      } break;
      case 'pPlace': if (pop) { const x = pop.key.split('-').map(Number); snap(); S.place[id] = { d: x[0], p: x[1], lock: false }; sel = ''; closePop(); commit(); await guardLock([id], 'Yine de yerleştir'); } break;
      case 'maxFinish':
        if (running === 'native') {
          nativeStopMode = 'maxFinish';
          let bestFromCancel = null;
          if (bridge && typeof bridge.cancelSolve === 'function') {
            try { bestFromCancel = await bridge.cancelSolve(); } catch (_) {}
          }
          const pl = (bestFromCancel && bestFromCancel.placements && Object.keys(bestFromCancel.placements).length > 0)
            ? bestFromCancel.placements
            : live.bestPlacements;
          applyMaxFinishPartial(pl, live.ms);
        } else if (runCtx && runCtx.best) {
          const b = runCtx.best, tot = runCtx.m.blocks.length;
          applyBrowserResult(runCtx.m, b.pos, runCtx.lockOf, { status: b.n >= tot ? 'ok' : 'partial', ms: live.ms, nodes: live.nodes, restarts: live.restarts, note: `Maksimumda bitirildi: ${b.n}/${tot}` }, b.bid, b.choice);
          hist('Maksimumda bitirildi'); toast(`Maksimumda bitirildi: ${b.n}/${tot} blok şablona işlendi.`);
        } else if (running) {
          if (wk) { wk.terminate(); wk = null; }
          applyMaxFinishPartial(null, live.ms);
        } else {
          toast('Şu an çalışan bir dağıtım yok.');
        }
        break;
      case 'clearPlan': {
        const n = Object.keys(S.place).length, lk = EP.lockedIds(S).length;
        const v = await askChoice('Dağıtımı temizle', `${n} yerleşik blok var${lk ? `, ${lk} tanesi kilitli` : ''}.`, [{ label: 'Vazgeç', v: null }, ...(lk ? [{ label: 'Kilitliler kalsın', v: 'keep' }] : []), { label: 'Hepsini temizle', v: 'all', pri: true }]);
        if (!v) break;
        snap(); if (v === 'keep') { for (const k in S.place) if (!S.place[k].lock) delete S.place[k]; } else S.place = {};
        S.last = null; sel = ''; closePop(); hist('Dağıtım temizlendi'); commit(); toast('Dağıtım temizlendi.');
      } break;
      case 'rehSlot': {
        const d = +$('#rsD').value, p2 = +$('#rsP').value, ids = [...document.querySelectorAll('.rsC:checked')].map(x => x.value);
        if (!ids.length) { toast('En az bir sınıf seçin.'); break; }
        const chk = checkRehSlot(d, p2, ids);
        if (chk.fail.length) {
          if (!chk.valid.length) {
            await showRehWarningModal('Ortak rehberlik saati yerleştirilemedi', chk.fail, null);
            break;
          }
          const okGo = await showRehWarningModal(
            `Bazı sınıflar ${GUN[d]} ${p2 + 1}. derse yerleştirilemiyor`,
            chk.fail,
            `Yalnızca uygun ${chk.valid.length} sınıfı yerleştir ve kilitle`
          );
          if (!okGo) break;
        }
        snap();
        S.rehSlot = { d, p: p2, cls: ids };
        const r = applyRehSlot(d, p2, chk.valid);
        sel = ''; closePop(); commit();
        toast(`${r.ok.length} sınıfın rehberlik dersi mevcut rehber öğretmenleriyle ${GUN[d]} ${p2 + 1}. saate kilitlendi.`);
      } break;
      case 'rehAuto': { snap(); const n = EP.rehberAuto(S); const { bad } = EP.placedCore(S); bad.forEach(b => delete S.place[b]); commit(); toast(`${n} şubenin rehber öğretmeni güncellendi.`); } break;
      case 'pick': sel = sel === id ? '' : id; closePop(); render(); break;
      case 'desel': sel = ''; render(); break;
      case 'lock': if (S.place[sel]) { snap(); const pid = sel; S.place[pid].lock = !S.place[pid].lock; const on = S.place[pid].lock; commit(); if (on) await guardLock([pid], 'Yine de kilitle'); } break;
      case 'unplace': if (S.place[sel]) { snap(); delete S.place[sel]; commit(); } break;
      case 'unlockAll': snap(); for (const k in S.place) S.place[k].lock = false; commit(); toast('Tüm kilitler açıldı.'); break;
      case 'lockByT': case 'lockByC': case 'lockByD': {
        const lockVal = a.dataset.v === '1', cm = EP.cardMap(S); let n = 0;
        const target = act === 'lockByT' ? $('#lkT').value : act === 'lockByC' ? $('#lkC').value : $('#lkD').value;
        if (target === '') { toast('Önce seçim yapın.'); break; }
        snap();
        for (const [k, pl] of Object.entries(S.place)) {
          const cd = cm.get(k.split(':')[0]); if (!cd) continue;
          const match = (act === 'lockByT' && cd.teacherId === target) || (act === 'lockByC' && cd.classId === target) || (act === 'lockByD' && pl.d === +target);
          if (match) { pl.lock = lockVal; n++; }
        }
        commit(); toast(`${n} blok ${lockVal ? 'kilitlendi' : 'kilidi açıldı'}.`);
      } break;
      case 'applySol': {
        const s0 = (S.solutions || [])[+a.dataset.i];
        if (!s0 || !s0.placements) break;
        snap(); const cnt = EP.applyV3SolutionToState(S, s0, false);
        S.last = { status: s0.isHardValid ? 'ok' : 'partial', ms: s0.elapsedMs, engineName: s0.engineName, note: `${s0.engineName} çözümü uygulandı (${s0.qualityScore}/100)` };
        commit(); toast(`${s0.engineName} çözümü (${cnt} blok) programa uygulandı.`);
      } break;
      case 'goFix':
        if (a.dataset.go === 'teachers') {
          if (a.dataset.id) S.ui.tsel = a.dataset.id;
          S.ui.ttab = 'avail';
          S.ui.tViewMode = 'sheet';
        }
        if (a.dataset.go === 'classes' && a.dataset.id) S.ui.openCls = a.dataset.id;
        go(a.dataset.go);
        break;
      case 'goCls': S.ui.csel = id; S.ui.dtab = 'sinif'; go('assignments'); break;
      case 'bulkCls': S.ui.bulk = !S.ui.bulk; render(); break;
      case 'bulkGo': {
        snap(); const T = EP.typeOf(S), G = T ? T.grades : [5, 6, 7, 8], ex = new Set(S.classes.map(c => c.name)), made = [];
        for (const g of G) {
          const n = +($('#bg' + g) || {}).value || 0; let k = 0, mg = 0;
          while (mg < n && k < 26) {
            const nm = (g === 0 ? 'Hz/' : g + '/') + String.fromCharCode(65 + k++); if (ex.has(nm)) continue;
            const c = { id: uid(), name: nm, grade: g, shift: 'full', studentCount: 28, homeRoomId: '', closed: [] };
            S.classes.push(c); EP.closeExtra(S, c); made.push(...(T ? EP.applyTemplate(S, c, false) : [])); mg++;
          }
        }
        syncSubj(); const r = S.ui.amode === 'off' ? null : EP.assignCards(S, made); S.ui.bulk = false; commit();
        toast('Şubeler ve zorunlu dersler oluşturuldu. ' + (r ? assignMsg(r) : ''));
      } break;
      case 'addCls': { const T = EP.typeOf(S), g0 = T && T.grades.length ? T.grades[0] : 5; snap(); S.classes.push({ id: uid(), name: 'Yeni şube', grade: g0, shift: 'full', studentCount: 28, homeRoomId: '', closed: [] }); commit(); } break;
      case 'tplMissing': {
        const c = S.classes.find(x => x.id === id);
        if (!EP.typeOf(S) || EP.gIdx(EP.typeOf(S), c.grade) < 0) { toast('Bu sınıf düzeyi için çizelge yok.'); break; }
        snap(); const made = EP.applyTemplate(S, c, true); syncSubj();
        const r = S.ui.amode === 'off' ? null : EP.assignCards(S, made); commit();
        toast(made.length ? made.length + ' zorunlu ders eklendi. ' + (r ? assignMsg(r) : '') : 'Eksik zorunlu ders yok.');
      } break;
      case 'delCls': if (await ask('Şube ve tüm ders kartları silinecek.', 'Sil')) { snap(); S.classes = S.classes.filter(c => c.id !== id); S.cards = S.cards.filter(c => c.classId !== id); commit(); } break;
      case 'clsSlots': S.ui.openCls = S.ui.openCls === id ? '' : id; saveUi(); render(); break;
      case 'roomSlots': S.ui.openRoom = S.ui.openRoom === id ? '' : id; saveUi(); render(); break;
      case 'addBld': snap(); S.buildings.push({ id: uid(), name: 'Ek Bina ' + (S.buildings.length + 1), code: 'B' + (S.buildings.length + 1), transitionPeriods: {} }); commit(); break;
      case 'delBld': if (S.buildings.length > 1) { snap(); S.buildings = S.buildings.filter(b => b.id !== id); commit(); } break;
      case 'addRoom': snap(); S.rooms.push({ id: uid(), name: 'Derslik ' + (101 + S.rooms.length), type: 'classroom', buildingId: (S.buildings[0] || {}).id || '', capacity: 32, closed: [] }); commit(); break;
      case 'delRoom': snap(); S.rooms = S.rooms.filter(r => r.id !== id); commit(); break;
      case 'mx': case 'mxDay': case 'mxRow': {
        snap(); const kd = a.dataset.kind;
        const keys = act === 'mx' ? [a.dataset.d + '-' + a.dataset.p] : act === 'mxDay' ? Array.from({ length: +S.school.P }, (_, p) => a.dataset.d + '-' + p) : Array.from({ length: +S.school.D }, (_, d) => d + '-' + a.dataset.p);
        const pre = new Set(EP.lockedInClosed(S, kd, id).map(x => x.k));
        cycleMx(kd, id, keys, act === 'mx' ? undefined : act === 'mxDay' ? 'day' : 'row');
        const hit = EP.lockedInClosed(S, kd, id).filter(x => !pre.has(x.k));
        if (hit.length) {
          commit();
          const goOk = await warnAsk('Kapattığınız saatte kilitli ders var', hit.map(x => x.txt + ' kilitli'), 'Yine de kapat ve dersi çıkar');
          if (!goOk) { S = restoreUndoSnap(undo.pop()); commit(); toast('Vazgeçildi.'); break; }
          hit.forEach(x => delete S.place[x.k]);
        }
        const evicted = EP.evictClosedPlacements(S);
        const totalDropped = hit.length + evicted.length;
        commit();
        if (totalDropped > 0) {
          const names = [...hit.map(x => x.txt.split(' · ')[0]), ...evicted.map(x => x.short)];
          const preview = names.slice(0, 3).join(', ') + (names.length > 3 ? '…' : '');
          toast(`${totalDropped} ders kapatılan gün/saatten çıkarılıp dağıtılamayan derslere aktarıldı (${preview}).`);
        }
      } break;
      case 'tsel': S.ui.tsel = id; saveUi(); render(); break;
      case 'addT': snap(); { const t = { id: uid(), name: 'Yeni Öğretmen', short: '', branch: BRANS[0], dmin: 0, dmax: +S.school.P, cmax: 0, wmax: EP.schoolWeeklyMax(S), av: {}, extra: [], dutyD: '', dutyP: '', kulup: '' }; S.teachers.push(t); S.ui.tsel = t.id; commit(); } break;
      case 'bulkT': {
        snap(); let n = 0; const hrs = {}, cls = {};
        const wkMax = EP.schoolWeeklyMax(S);
        for (const c of S.cards) { const br = SB(c.subj); if (!br || br === EP.REHB) continue; hrs[br] = (hrs[br] || 0) + (+c.hours || 0); (cls[br] = cls[br] || new Set()).add(c.classId); }
        for (const br in hrs) {
          const have = S.teachers.filter(t => t.branch === br).length;
          const need = br === 'Sınıf Öğretmenliği' ? cls[br].size : Math.ceil(hrs[br] / 27);
          for (let k = have; k < need; k++) { S.teachers.push({ id: uid(), name: (br === 'Sınıf Öğretmenliği' ? 'Sınıf' : br) + ' Öğretmeni ' + (k + 1), short: '', branch: br, dmin: 0, dmax: +S.school.P, cmax: 0, wmax: wkMax, av: {}, extra: [] }); n++; }
        }
        commit(); toast(n ? n + ' öğretmen eklendi.' : 'Her branşta yeterli öğretmen var.');
      } break;
      case 'delT': if (await ask('Öğretmen silinecek; dersleri öğretmensiz kalacak.', 'Sil')) { snap(); S.teachers = S.teachers.filter(t => t.id !== id); S.cards.forEach(c => { if (c.teacherId === id) c.teacherId = ''; }); commit(); } break;
      case 'autoAssign':
      case 'autoAssignRemaining': {
        if (!S.teachers.length) { toast('Önce öğretmen ekleyin.'); break; }
        snap();
        const mode = S.ui.amode === 'off' ? 'brans_ek' : S.ui.amode;
        const r = EP.assignCardsBalanced(S, { fromScratch: false, mode });
        commit();
        toast(r.n ? `Kalan dersler eşit dağıtıldı: ${assignMsg(r)}` : assignMsg(r));
      } break;
      case 'autoAssignScratch': {
        if (!S.teachers.length) { toast('Önce öğretmen ekleyin.'); break; }
        if (!S.cards.length) { toast('Dağıtılacak ders kartı yok.'); break; }
        const ok = await ask(
          'Mevcut tüm ders-öğretmen atamaları sıfırlanıp her branşın dersleri o branştaki öğretmenlere eşit saat olacak şekilde sıfırdan dağıtılacak. Devam edilsin mi?',
          'Sıfırdan Eşit Dağıt'
        );
        if (!ok) break;
        snap();
        const mode = S.ui.amode === 'off' ? 'brans_ek' : S.ui.amode;
        const r = EP.assignCardsBalanced(S, { fromScratch: true, mode });
        commit();
        toast(`Sıfırdan branşa göre eşit dağıtıldı (${r.totalHours} saat): ${assignMsg(r)}`);
      } break;
      case 'autoAssignBranchScratch': {
        const br = a.dataset.br || '';
        if (!br) break;
        const ok = await ask(
          `“${br}” branşındaki mevcut öğretmen atamaları sıfırlanıp bu branşın dersleri öğretmenlere eşit saat olacak şekilde sıfırdan dağıtılacak. Devam edilsin mi?`,
          'Branşı Sıfırdan Dağıt'
        );
        if (!ok) break;
        snap();
        const mode = S.ui.amode === 'off' ? 'brans_ek' : S.ui.amode;
        const r = EP.assignCardsBalanced(S, { fromScratch: true, scopeBranch: br, mode });
        commit();
        const bs = r.branchStats && r.branchStats[br];
        const spreadTxt = bs && bs.teachers > 1 ? ` (${bs.minLoad}–${bs.maxLoad} sa aralığında)` : '';
        toast(`${br} sıfırdan eşit dağıtıldı${spreadTxt}: ${assignMsg(r)}`);
      } break;
      case 'autoAssignBranchRemaining': {
        const br = a.dataset.br || '';
        if (!br) break;
        snap();
        const mode = S.ui.amode === 'off' ? 'brans_ek' : S.ui.amode;
        const r = EP.assignCardsBalanced(S, { fromScratch: false, scopeBranch: br, mode });
        commit();
        toast(`${br} kalan dersleri eşit dağıtıldı: ${assignMsg(r)}`);
      } break;
      case 'autoFillAssignSec': {
        const T = EP.typeOf(S);
        if (!T) { toast('Önce Okul Ayarları ekranından okul türü seçin.'); break; }
        if (!S.classes.length) { toast('Önce Sınıflar ve Şubeler adımından şube ekleyin.'); break; }
        snap();
        const mode = S.ui.amode === 'off' ? 'brans_ek' : S.ui.amode;
        const res = EP.autoFillAndAssignElectives(S, S.classes, { mode });
        syncSubj();
        commit();
        const addedHrs = res.made.reduce((acc, x) => acc + (+x.hours || 0), 0);
        if (!res.made.length && !res.assigned) {
          toast('Tüm şubelerin seçmeli dersleri zaten dolu ve öğretmenleri atanmış.');
        } else {
          const parts = [];
          if (res.made.length) parts.push(`${res.classesFilled} şubeye ${res.made.length} seçmeli ders (${addedHrs} sa) eklendi`);
          if (res.assigned) parts.push(`${res.assigned} seçmeli ders branş öğretmenlerine eşit atandı`);
          if (res.remainingHours) parts.push(`${res.remainingHours} sa seçmeli açık kaldı`);
          if (res.miss) parts.push(`${res.miss} seçmeli ders öğretmensiz kaldı`);
          toast(parts.join(' · ') + '.');
        }
      } break;
      case 'autoAssignClass': {
        const clsCards = S.cards.filter(c => c.classId === id);
        if (!clsCards.length) break;
        snap();
        const mode = S.ui.amode === 'off' ? 'brans_ek' : S.ui.amode;
        const r = EP.assignCardsBalanced(S, { targetCards: clsCards, fromScratch: false, mode });
        commit();
        toast(`${cName(id)}: ${assignMsg(r)}`);
      } break;
      case 'stab': S.ui.stab = a.dataset.v; saveUi(); render(); break;
      case 'dtab': S.ui.dtab = a.dataset.v; saveUi(); render(); break;
      case 'bgFilter': S.ui.bgFilter = a.dataset.v || 'all'; saveUi(); render(); break;
      case 'bgSelPreset': {
        const plan = EP.calculateFreeDayPlan(S);
        getFreeDayUiSelection(plan);
        const mode = a.dataset.v || 'eligible';
        S.ui.bgSel = {};
        if (mode !== 'none') {
          for (const r of plan.rows) {
            if (mode === 'eligible' && r.eligible) S.ui.bgSel[r.teacherId] = true;
            else if (mode === 'safe' && r.category === 'safe') S.ui.bgSel[r.teacherId] = true;
          }
        }
        saveUi();
        render();
      } break;
      case 'bgTransferOne': {
        const plan = EP.calculateFreeDayPlan(S);
        const { cntMap, dayMap } = getFreeDayUiSelection(plan);
        const row = plan.rows.find(r => r.teacherId === id);
        if (!row || !row.eligible) break;
        snap();
        const cnt = Math.max(1, Math.min(row.teacherMaxFree, Number(cntMap[id]) || row.defaultCount || 1));
        const mode = dayMap[id] || 'solver';
        const res = EP.transferSelectedFreeDays(S, [{ teacherId: id, count: cnt, mode }], 'respect_row');
        commit();
        if (res.closedDaysCount > 0) {
          const dNames = (res.details[0] && res.details[0].closedDays || []).join(', ');
          toast(`${row.name}: ${dNames || res.closedDaysCount + ' gün'} boş gün olarak kapatılıp müsaitliğe aktarıldı.${res.evictedCount ? ` (${res.evictedCount} yerleşik ders boşa alındı)` : ''}`);
        } else {
          toast(`${row.name}: ${cnt} boş gün esnek çözücü hedefi olarak aktarıldı.`);
        }
      } break;
      case 'bgResetOne': {
        const t = S.teachers.find(x => x.id === id);
        if (!t) break;
        snap();
        const res = EP.transferSelectedFreeDays(S, [{ teacherId: id, mode: 'reset', openClosedDays: false }], 'reset');
        commit();
        toast(res.resetCount ? `${t.name}: otomatik boş gün hedefi sıfırlandı.` : `${t.name}: sıfırlanacak esnek boş gün hedefi yok (kapalı günleri Müsaitlik ekranından açabilirsiniz).`);
      } break;
      case 'bgTransferBulk':
      case 'bgTransferAndGoSolve': {
        const plan = EP.calculateFreeDayPlan(S);
        const { selMap, cntMap, dayMap } = getFreeDayUiSelection(plan);
        const actionMode = act === 'bgTransferAndGoSolve' ? 'solver' : (a.dataset.v || 'solver');
        const chosen = plan.rows
          .filter(r => Boolean(selMap[r.teacherId]))
          .map(r => ({
            teacherId: r.teacherId,
            count: Math.max(1, Math.min(Math.max(1, r.teacherMaxFree), Number(cntMap[r.teacherId]) || r.defaultCount || 1)),
            mode: dayMap[r.teacherId] || 'solver',
            openClosedDays: false
          }));
        if (!chosen.length) { toast('Lütfen listeden en az bir öğretmen seçin.'); break; }
        snap();
        const res = EP.transferSelectedFreeDays(S, chosen, actionMode);
        if (act === 'bgTransferAndGoSolve') step = 'auto_schedule';
        commit();
        if (actionMode === 'reset') {
          toast(`${res.resetCount} öğretmenin esnek boş gün hedefi sıfırlandı.`);
        } else {
          const parts = [];
          if (res.solverTargetsCount) parts.push(`${res.solverTargetsCount} öğretmene esnek çözücü boş gün hedefi`);
          if (res.closedDaysCount) parts.push(`${res.closedDaysCount} kapalı boş gün müsaitliğe`);
          if (res.evictedCount) parts.push(`${res.evictedCount} çakışan ders boşa alındı`);
          toast(res.transferred ? `Aktarıldı: ${parts.join(' · ')}.` : 'Seçili öğretmenler için aktarılacak uygun boş gün bulunamadı.');
        }
      } break;
      case 'htab': S.ui.htab = a.dataset.v; saveUi(); render(); break;
      case 'ttkbPickCourse': S.ui.ttkbCourse = a.dataset.name || ''; saveUi(); render(); break;
      case 'ttkbCardModal': openCourseEligibleModal(id); break;
      case 'addAllMissingZor': {
        const T = EP.typeOf(S);
        if (!T) { toast('Önce Okul Ayarları ekranından okul türü seçin.'); break; }
        snap();
        const made = EP.addMissingMandatoryForClasses(S);
        syncSubj();
        const r = made.length && S.ui.amode !== 'off' ? EP.assignCardsBalanced(S, { targetCards: made, fromScratch: false, mode: S.ui.amode }) : null;
        commit();
        toast(made.length ? `${made.length} eksik zorunlu ders sınıflara eklendi. ` + (r ? assignMsg(r) : '') : 'Eksik zorunlu ders bulunmadı.');
      } break;
      case 'autoSecClass': {
        const T = EP.typeOf(S);
        const c = S.classes.find(x => x.id === id);
        if (!T || !c) { toast('Önce Okul Ayarları ekranından okul türü seçin.'); break; }
        snap();
        const res = EP.autoFillElectives(S, [c]);
        syncSubj();
        commit();
        if (!res.made.length) toast(`${c.name} için eklenecek uygun seçmeli ders bulunamadı.`);
        else toast(`${c.name} için ${res.made.length} seçmeli ders (${res.made.reduce((a, x) => a + (+x.hours || 0), 0)} sa) otomatik dağıtıldı.` + (res.remainingHours ? ` (${res.remainingHours} sa açık kaldı)` : ''));
      } break;
      case 'autoFillAllSec': {
        const T = EP.typeOf(S);
        if (!T) { toast('Önce Okul Ayarları ekranından okul türü seçin.'); break; }
        snap();
        const res = EP.autoFillElectives(S);
        syncSubj();
        commit();
        if (!res.made.length) toast('Tüm şubelerin seçmeli dersleri zaten tamam veya uygun havuz bulunamadı.');
        else toast(`${res.classesFilled} şubeye toplam ${res.made.length} seçmeli ders (${res.made.reduce((a, x) => a + (+x.hours || 0), 0)} sa) otomatik dağıtıldı.` + (res.remainingHours ? ` (${res.remainingHours} sa açık kaldı)` : ''));
      } break;
      case 'fixAllClassGaps': {
        const T = EP.typeOf(S);
        if (!T) { toast('Önce Okul Ayarları ekranından okul türü seçin.'); break; }
        snap();
        const zorMade = EP.addMissingMandatoryForClasses(S);
        const secRes = EP.autoFillElectives(S);
        syncSubj();
        const mode = S.ui.amode === 'off' ? 'brans_ek' : S.ui.amode;
        const assignRes = EP.assignCardsBalanced(S, { fromScratch: false, mode });
        commit();
        toast(`Tamamlandı: +${zorMade.length} zorunlu, +${secRes.made.length} seçmeli eklendi; ${assignRes.n} ders öğretmene eşit atandı${assignRes.miss ? ` (${assignRes.miss} ders hala boşta)` : ''}.`);
      } break;
      case 'ttkbOpenCourse':
        S.ui.htab = 't';
        S.ui.ttkbCourse = a.dataset.name || '';
        saveUi();
        if (step !== 'subjects') go('subjects'); else render();
        break;
      case 'ttkbAssignFree': {
        const c = S.cards.find(x => x.id === id), t = S.teachers.find(x => x.id === a.dataset.t);
        if (!c || !t) break;
        snap(); c.teacherId = t.id;
        if (SB(c.subj) === EP.REHB) { const cl = S.classes.find(x => x.id === c.classId); if (cl) cl.rehber = t.id; }
        const fb = ttkbFeedback(t, c);
        commit();
        toast(`${cName(c.classId)} ${SN(c.subj)} → ${t.name} üzerine atandı.` + fb);
      } break;
      case 'rtab': S.ui.rtab = a.dataset.v; saveUi(); render(); break;
      case 'csel': S.ui.csel = id; saveUi(); render(); break;
      case 'applyP': { const T = EP.typeOf(S); if (T) { snap(); const prevD = +S.school.D || 5, prevP = +S.school.P || 7; S.school.P = T.P; EP.syncTeachersWithSchoolLimits(S, prevD, prevP); commit(); } } break;
      case 'zorOneAdd': {
        const c = S.classes.find(x => x.id === id); if (!c) break;
        const h = Math.max(1, +a.dataset.h || 2), k = EP.ensureSubj(S, a.dataset.n, c.grade); syncSubj();
        if (EP.findClassSubjCard(S, id, k)) {
          toast(`${c.name} sınıfına ${a.dataset.n} dersi zaten ekli!`);
          break;
        }
        snap();
        const nc = EP.newCard(S, id, k, h, 'zorunlu');
        if (nc && S.ui.amode !== 'off') EP.assignCards(S, [nc]);
        commit();
        toast(`${c.name} için ${a.dataset.n} (${h} sa) zorunlu ders olarak eklendi.`);
      } break;
      case 'secAdd': {
        const c = S.classes.find(x => x.id === id), h = +a.dataset.h, k = EP.ensureSubj(S, a.dataset.n, c.grade); syncSubj();
        const cur = EP.findClassSubjCard(S, id, k);
        if (cur && cur.kind !== 'secmeli') {
          toast(`${c.name} sınıfında ${a.dataset.n} zaten zorunlu/ek ders olarak atanmış! Aynı sınıfa aynı ders iki kez atanamaz.`);
          break;
        }
        snap();
        if (cur) { cur.hours = h; cur.pattern = EP.patFor(h); commit(); break; }
        const nc = EP.newCard(S, id, k, h, 'secmeli'); if (nc && S.ui.amode !== 'off') EP.assignCards(S, [nc]); commit();
        toast(`${a.dataset.n} eklendi (${h} sa).`);
      } break;
      case 'copySec': {
        const c = S.classes.find(x => x.id === id), src = S.cards.filter(x => x.classId === id && x.kind === 'secmeli'), others = S.classes.filter(x => x.grade === c.grade && x.id !== id);
        if (!others.length) { toast('Bu düzeyde başka şube yok.'); break; }
        if (!await ask(`${others.map(x => x.name).join(', ')} şubelerinin seçmelileri ${c.name} ile aynı yapılacak.`, 'Kopyala')) break;
        snap(); const gone = new Set(others.map(x => x.id)), del = new Set(S.cards.filter(x => gone.has(x.classId) && x.kind === 'secmeli').map(x => x.id));
        S.cards = S.cards.filter(x => !del.has(x.id)); for (const k in S.place) if (del.has(k.split(':')[0])) delete S.place[k];
        const made = [];
        for (const o of others) for (const x of src) {
          if (EP.findClassSubjCard(S, o.id, x.subj)) continue;
          const nc = EP.newCard(S, o.id, x.subj, x.hours, 'secmeli');
          if (!nc) continue;
          if (x.bmode) { nc.bmode = x.bmode; nc.bpats = (x.bpats || []).slice(); nc.pattern = EP.effPats(S, nc)[0]; }
          made.push(nc);
        }
        const r = S.ui.amode === 'off' ? null : EP.assignCards(S, made); commit();
        toast(others.length + ' şubeye kopyalandı. ' + (r ? assignMsg(r) : ''));
      } break;
      case 'clearSec': if (await ask('Bu şubenin tüm seçmeli dersleri silinecek.', 'Sil')) { snap(); const del = new Set(S.cards.filter(x => x.classId === id && x.kind === 'secmeli').map(x => x.id)); S.cards = S.cards.filter(x => !del.has(x.id)); for (const k in S.place) if (del.has(k.split(':')[0])) delete S.place[k]; commit(); } break;
      case 'ekAdd': {
        const c = S.classes.find(x => x.id === id); if (!c) break;
        let k = $('#ekS').value;
        const h = Math.max(1, Math.min(12, +$('#ekH').value || 1));
        const kind = ($('#ekKind') && $('#ekKind').value) || 'zorunlu';
        if (k === '__new') {
          const nm = $('#ekN').value.trim();
          if (!nm) { toast('Yeni dersin adını yazın.'); break; }
          const existingKey = EP.findSubj(S, nm, c.grade >= 1 && c.grade <= 4 && EP.SO_SET.has(nm));
          if (existingKey && EP.findClassSubjCard(S, id, existingKey)) {
            toast(`${c.name} sınıfına ${nm} dersi zaten atanmış! Aynı sınıfa aynı ders iki kez atanamaz.`);
            break;
          }
          snap(); k = EP.ensureSubj(S, nm, c.grade); const br = $('#ekB').value.trim(); if (br) S.subjects[k][2] = br; syncSubj();
        } else {
          if (EP.findClassSubjCard(S, id, k)) {
            toast(`${c.name} sınıfına ${SN(k)} dersi zaten atanmış! Aynı sınıfa aynı ders iki kez atanamaz.`);
            break;
          }
          snap();
        }
        const nc = EP.newCard(S, id, k, h, kind);
        if (!nc) { toast(`${c.name} sınıfına ${SN(k)} dersi zaten atanmış!`); break; }
        const tsel = $('#ekT').value;
        if (tsel) nc.teacherId = tsel; else if (S.ui.amode !== 'off') EP.assignCards(S, [nc]);
        commit(); toast(`${c.name} için ${SN(k)} (${kind === 'zorunlu' ? 'Zorunlu' : kind === 'secmeli' ? 'Seçmeli' : 'Ek'} · ${h} sa) eklendi.`);
      } break;
      case 'subjAdd': { const nm = $('#nsN').value.trim(); if (!nm) { toast('Ders adı yazın.'); break; } snap(); const k = EP.ensureSubj(S, nm, 9); const sh = $('#nsS').value.trim(), br = $('#nsB').value.trim(); if (sh) S.subjects[k][1] = sh; if (br) S.subjects[k][2] = br; commit(); toast(nm + ' eklendi.'); } break;
      case 'subjDel': if (!S.cards.some(c => c.subj === id) && await ask(SN(id) + ' silinecek.', 'Sil')) { snap(); delete S.subjects[id]; S.teachers.forEach(t => { t.extra = (t.extra || []).filter(x => x !== id); }); S.rules = S.rules.filter(r => r.a !== id && r.b !== id); commit(); } break;
      case 'exAdd': case 'exBulk': {
        const t = S.teachers.find(x => x.id === id);
        const vals = act === 'exAdd' ? [$('#exSel') && $('#exSel').value].filter(Boolean) : [...document.querySelectorAll('.exChk:checked')].map(x => x.value);
        if (!vals.length) { toast('Ders seçin.'); break; }
        snap(); const ks = vals.map(v => { const [k, g, ...n] = v.split('|'); return S.subjects[k] ? k : EP.ensureSubj(S, n.join('|'), +g); }); syncSubj();
        t.extra = [...new Set([...(t.extra || []), ...ks])].filter(k => SB(k) !== t.branch); commit(); toast(ks.length + ' ders eklendi.');
      } break;
      case 'exClear': if (await ask('Branş dışı ders listesi boşaltılacak.', 'Boşalt')) { snap(); S.teachers.find(x => x.id === id).extra = []; commit(); } break;
      case 'exAll': document.querySelectorAll('.exi').forEach(l => { if (l.style.display !== 'none') { const c = l.querySelector('input'); if (!c.disabled) c.checked = true; } }); break;
      case 'exNone': document.querySelectorAll('.exChk').forEach(c => { c.checked = false; }); break;
      case 'exDel': { const t = S.teachers.find(x => x.id === id); snap(); t.extra = (t.extra || []).filter(x => x !== a.dataset.k); commit(); } break;
      case 'delCard': snap(); S.cards = S.cards.filter(c => c.id !== id); EP.dropPlace(S, id); commit(); break;
      case 'ruleTog': snap(); { const r = S.rules.find(x => x.id === id); r.on = !r.on; commit(); } break;
      case 'ruleDel': snap(); S.rules = S.rules.filter(x => x.id !== id); commit(); break;
      case 'ruleForbid': { const ps = [...document.querySelectorAll('.rfP:checked')].map(x => +x.value); if (!ps.length) { toast('En az bir saat seçin.'); break; } snap(); S.rules.push({ id: uid(), type: 'forbid', on: true, level: 'HARD', a: $('#rfA').value, periods: ps }); commit(); } break;
      case 'rulePair': { const x = $('#rpA').value, y = $('#rpB').value; if (x === y) { toast('İki farklı ders seçin.'); break; } snap(); S.rules.push({ id: uid(), type: 'pair', on: true, level: 'HIGH', a: x, b: y }); commit(); } break;
      case 'tcAdd': { const who = $('#tcWho').value, ids = [...document.querySelectorAll('.tcChk:checked')].map(x => x.value); if (who === 'sel' && !ids.length) { toast('En az bir öğretmen işaretleyin.'); break; } snap(); S.rules.push({ id: uid(), type: 'tclass', on: true, scope: $('#tcScope').value, max: +$('#tcMax').value, who, ids: who === 'all' ? [] : ids }); commit(); } break;
      case 'tcAddT': snap(); S.rules.push({ id: uid(), type: 'tclass', on: true, scope: $('#tcScopeT').value, max: +$('#tcMaxT').value, who: 'sel', ids: [id] }); commit(); break;
      case 'tcOne': { const r = S.rules.find(x => x.id === id); snap(); r.ids = (r.ids || []).filter(x => x !== a.dataset.t); if (!r.ids.length) S.rules = S.rules.filter(x => x.id !== id); commit(); } break;
      case 'tcFix': {
        snap(); const v = EP.tcAll(S), old = new Map();
        for (const x of v) if (!old.has(x.c.id)) { old.set(x.c.id, x.c.teacherId); x.c.teacherId = ''; }
        const cards = S.cards.filter(c => old.has(c.id)); EP.assignCards(S, cards, S.ui.amode === 'off' ? 'brans_ek' : S.ui.amode);
        let kept = 0; for (const c of cards) if (!c.teacherId) { c.teacherId = old.get(c.id); kept++; }
        commit(); toast(`${cards.length - kept} ders yeniden atandı.`);
      } break;
      case 'blkMode': snap(); S.blkMode = a.dataset.v; EP.syncAll(S, c => !c.bmode && !(S.blk || {})[EP.blkKey(S, c.subj, +c.hours)]); commit(); break;
      case 'cardPat': {
        const c = S.cards.find(x => x.id === a.dataset.id), p2 = a.dataset.p; if (!c || c.bmode !== 'auto') break;
        const h = +c.hours, ps = (c.bpats || []).slice(), i = ps.indexOf(p2);
        if (i >= 0) { if (ps.length <= EP.minPats(h)) { toast('En az 2 blok tipi seçili kalmalı.'); break; } ps.splice(i, 1); } else ps.push(p2);
        snap(); c.bpats = ps; EP.syncPattern(S, c); commit();
      } break;
      case 'bchip': {
        const sc = a.dataset.bsc, bid = a.dataset.bid, h = +a.dataset.h, p2 = a.dataset.p;
        let cur = bGet(sc, bid, h); cur = cur ? { mode: cur.mode, pats: cur.pats.slice() } : (() => { const g = bEff(sc, bid, h); return { mode: g.mode, pats: g.pats.slice() }; })();
        if (cur.mode === 'fixed') cur.pats = [p2, ...cur.pats.filter(x => x !== p2)];
        else { const i = cur.pats.indexOf(p2); if (i >= 0) { if (cur.pats.length <= EP.minPats(h)) { toast('En az 2 blok tipi seçili kalmalı.'); break; } cur.pats.splice(i, 1); } else cur.pats.push(p2); }
        if (sc === 'g') { snap(); bSet(sc, bid, h, cur); commit(); } else { bSet(sc, bid, h, cur); save(); render(); }
      } break;
      case 'blkReset': { const k = a.dataset.k; snap(); for (const c of S.cards) if (EP.blkKey(S, c.subj, +c.hours) === k && c.bmode) { delete c.bmode; delete c.bpats; EP.syncPattern(S, c); } commit(); } break;
      case 'cdCancel': S.ui.cd = null; save(); render(); break;
      case 'cdEdit': {
        const x = (S.custom || []).find(y => y.id === id); if (!x) break;
        const blk = {}; for (const h of customHours(x)) { const b = (S.blk || {})[x.name + '|' + h]; if (b) blk[h] = { mode: b.mode, pats: b.pats.slice() }; }
        const k = EP.findSubj(S, x.name, false);
        S.ui.cd = { kind: x.kind, name: x.name, short: k ? SS(k) : x.short || '', branch: k ? SB(k) : x.branch || '', times: x.times || 1, hrs: Object.assign({}, x.hrs), blk, edit: x.id };
        save(); render();
      } break;
      case 'cdSave': {
        const d = S.ui.cd; if (!d) break; const nm = (d.name || '').trim();
        if (!nm) { toast('Ders adı yazın.'); break; }
        if (!Object.keys(d.hrs).length) { toast('En az bir sınıf için saat yazın.'); break; }
        if (!d.edit && (catalogNames().has(nm) || (S.custom || []).some(x => x.name === nm))) { toast(nm + ' zaten var.'); break; }
        snap(); S.custom = S.custom || []; const k = EP.ensureSubj(S, nm, 9);
        if (d.short && d.short.trim()) S.subjects[k][1] = d.short.trim();
        if (d.branch && d.branch.trim()) S.subjects[k][2] = d.branch.trim();
        syncSubj();
        let x = d.edit && S.custom.find(y => y.id === d.edit);
        if (!x) { x = { id: uid() }; S.custom.push(x); }
        Object.assign(x, { name: nm, kind: d.kind, short: SS(k), branch: SB(k), times: d.times || 1, hrs: Object.assign({}, d.hrs) });
        S.blk = S.blk || {};
        for (const h of customHours(x)) { if (d.blk && d.blk[h]) S.blk[nm + '|' + h] = { mode: d.blk[h].mode, pats: d.blk[h].pats.slice() }; else delete S.blk[nm + '|' + h]; }
        EP.syncAll(S, c => EP.nameOf(S, c.subj) === nm && !c.bmode); S.ui.cd = null; commit(); toast(nm + ' kaydedildi.');
      } break;
      case 'cdApply': {
        const x = (S.custom || []).find(y => y.id === id); if (!x) break;
        snap(); const k = EP.ensureSubj(S, x.name, 9); syncSubj(); let n = 0;
        for (const c of S.classes) { const h = +x.hrs[c.grade]; if (!h || S.cards.some(y => y.classId === c.id && y.subj === k)) continue; EP.newCard(S, c.id, k, h, 'zorunlu'); n++; }
        commit(); toast(n ? `${x.name} ${n} sınıfa eklendi.` : 'Eklenecek sınıf yok.');
      } break;
      case 'cdDel': {
        const x = (S.custom || []).find(y => y.id === id); if (!x) break;
        snap(); const k = EP.findSubj(S, x.name, false), rm = k ? S.cards.filter(c => c.subj === k && c.kind === x.kind) : [];
        for (const c of rm) EP.dropPlace(S, c.id);
        S.cards = S.cards.filter(c => !rm.includes(c)); S.custom = S.custom.filter(y => y !== x);
        if (S.ui.cd && S.ui.cd.edit === x.id) S.ui.cd = null; commit();
      } break;
      case 'myAdd': snap(); S.school.myard = EP.myList(S); S.school.myard.push({ id: uid(), name: '', gorev: '' }); commit(); break;
      case 'myDel': snap(); S.school.myard = EP.myList(S).filter(m => m.id !== id); if (S.report && S.report.myId === id) S.report.myId = ''; commit(); break;
      case 'dutyAuto': snap(); { const n = EP.dutyAuto(S); commit(); toast(n + ' öğretmene ders programına göre haftalık nöbet verildi (idareciler ve nöbet tutmayanlar hariç tutuldu).'); } break;
      case 'toggleDutyExempt': {
        const t = S.teachers.find(x => x.id === id);
        if (!t || EP.staffAdminKind(S, t)) break;
        snap();
        t.dutyExempt = !t.dutyExempt;
        if (t.dutyExempt) { t.dutyD = ''; t.dutyP = ''; }
        commit();
        toast(`${t.name}: ${t.dutyExempt ? 'Nöbet Tutmaz (Muaf)' : 'Nöbet Tutar'} olarak güncellendi.`);
      } break;
      case 'buildMonthlyDuty': {
        const ym = (S.duty && S.duty.month) || EP.defaultYearMonth();
        const mode = (S.duty && S.duty.monthlyMode) || 'rotate';
        snap();
        const rows = EP.buildMonthlyDuty(S, ym, mode);
        S.ui.dutyTab = 'monthly';
        commit();
        const openN = rows.filter(r => !r.closed).length;
        toast(`${ym} için ${openN} açık okul gününde (haftada max 1 gün/öğretmen) aylık nöbet oluşturuldu.`);
      } break;
      case 'toggleDutyDate': {
        if (!id) break;
        snap();
        const closedNow = EP.toggleDutyClosedDate(S, id);
        S.ui.dutyTab = 'monthly';
        commit();
        toast(`${id.split('-').reverse().join('.')} ${closedNow ? 'kapatıldı (tatil)' : 'tekrar açıldı'} ve aylık nöbet kurala göre yeniden dağıtıldı.`);
      } break;
      case 'applyMebHolidays': {
        const ym = (S.duty && S.duty.month) || EP.defaultYearMonth();
        snap();
        const res = EP.applyMebHolidaysForMonth(S, ym);
        commit();
        if (!res.total) toast(`${ym} ayında kayıtlı MEB resmî tatil veya ara tatil günü bulunmuyor.`);
        else toast(`${res.total} MEB tatil günü kontrol edildi (${res.added} yeni gün takvimde kapatıldı).`);
      } break;
      case 'clearMonthClosed': {
        const ym = (S.duty && S.duty.month) || EP.defaultYearMonth();
        snap();
        const cnt = EP.clearMonthClosedDates(S, ym);
        commit();
        toast(`${cnt} kapalı gün açıldı ve aylık nöbet yeniden dağıtıldı.`);
      } break;
      case 'exDutyPdf': case 'exDutyPrint': case 'exDutyWord': {
        const label = act === 'exDutyWord' ? 'Haftalık nöbet Word (.doc)' : act === 'exDutyPrint' ? 'Haftalık nöbet yazdırma' : 'Haftalık nöbet PDF (.pdf)';
        const mode = await resolveExportMode(label);
        if (!mode) break;
        const wm = mode !== 'clean', title = S.school.name + ' Haftalik Nobet';
        const body = EP.docsFor(S, 'nb', '', { watermark: wm });
        if (act === 'exDutyWord') downloadBlob(title.replace(/[\\/:*?"<>|]+/g, '') + '.doc', `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><style>${EP.DOC_CSS}</style></head><body>${body}</body></html>`, 'application/msword;charset=utf-8');
        else if (act === 'exDutyPrint') await printPdfReport(EP.docFile(S, body, title), false, title);
        else await exportReportPdf(EP.docFile(S, body, title), title, false);
      } break;
      case 'exMonthlyPdf': case 'exMonthlyPrint': case 'exMonthlyExcel': case 'exMonthlyWord': {
        const label = act === 'exMonthlyExcel' ? 'Aylık nöbet Excel (.xls)' : act === 'exMonthlyWord' ? 'Aylık nöbet Word (.doc)' : act === 'exMonthlyPrint' ? 'Aylık nöbet yazdırma' : 'Aylık nöbet PDF (.pdf)';
        const mode = await resolveExportMode(label);
        if (!mode) break;
        const wm = mode !== 'clean', ym = (S.duty && S.duty.month) || EP.defaultYearMonth();
        const title = `${S.school.name} Aylik Nobet ${ym}`;
        const body = EP.docMonthlyDuty(S, ym, { watermark: wm });
        if (act === 'exMonthlyExcel') downloadBlob(title.replace(/[\\/:*?"<>|]+/g, '') + '.xls', `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><style>${EP.DOC_CSS}</style></head><body>${body}</body></html>`, 'application/vnd.ms-excel;charset=utf-8');
        else if (act === 'exMonthlyWord') downloadBlob(title.replace(/[\\/:*?"<>|]+/g, '') + '.doc', `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><style>${EP.DOC_CSS}</style></head><body>${body}</body></html>`, 'application/msword;charset=utf-8');
        else if (act === 'exMonthlyPrint') await printPdfReport(EP.docFile(S, body, title), false, title);
        else await exportReportPdf(EP.docFile(S, body, title), title, false);
      } break;
      case 'clubAuto': snap(); { const n = EP.clubAuto(S); commit(); toast(n ? n + ' öğretmene MEB sosyal kulüp atandı.' : 'Tüm öğretmenlerin kulübü zaten tanımlı.'); } break;
      case 'addClub': {
        const inp = $('#newClubName'), nm = inp ? inp.value.trim() : '';
        if (!nm) { toast('Kulüp adını yazın.'); break; }
        snap(); S.customClubs = S.customClubs || [];
        if (!S.customClubs.includes(nm) && !(EP.SOCIAL_CLUBS || []).includes(nm)) S.customClubs.push(nm);
        commit(); toast(nm + ' kulüp listesine eklendi.');
      } break;
      case 'dutyClear': if (await ask('Tüm öğretmenlerin nöbet günü silinecek.', 'Temizle')) { snap(); S.teachers.forEach(t => { t.dutyD = ''; t.dutyP = ''; }); commit(); } break;
      /* Çıktılar (Gerçek PDF + Doğrudan Yazdırma + Excel/Word/CSV/PNG · Üyeler temiz, Üyesizler EVRAK PLUS filigranlı) */
      case 'exPdf': case 'exAllPdf': case 'exDoc': case 'exAllDocs': {
        const isAll = act === 'exAllPdf' || act === 'exAllDocs';
        const mode = await resolveExportMode(isAll ? 'Tüm belgeleri PDF olarak indirme' : 'PDF belgesi indirme');
        if (!mode) break;
        const wm = mode !== 'clean', tab = S.ui.rtab || 'cp';
        let body, title, isLandscape = false;
        if (isAll) {
          body = ['cp', 'cs', 'tp', 'ts', 'nb', 'ek', 'kq'].map(t => EP.docsFor(S, t, '', { watermark: wm })).join('');
          title = S.school.name + ' tum belgeler';
        } else {
          const selId = tab === 'cp' ? S.ui.rselc : tab === 'tp' ? S.ui.rselt : '';
          body = EP.docsFor(S, tab, selId || '', { watermark: wm });
          title = S.school.name + ' ' + ((EP.RTABS.find(x => x[0] === tab) || [])[1] || 'program');
          isLandscape = tab === 'cs' || tab === 'ts';
        }
        await exportReportPdf(EP.docFile(S, body, title), title, isLandscape);
        trackUsageEvent('export_done');
      } break;
      case 'exPrint': {
        const mode = await resolveExportMode('Doğrudan yazdırma');
        if (!mode) break;
        const wm = mode !== 'clean', tab = S.ui.rtab || 'cp';
        const selId = tab === 'cp' ? S.ui.rselc : tab === 'tp' ? S.ui.rselt : '';
        const body = EP.docsFor(S, tab, selId || '', { watermark: wm });
        const title = S.school.name + ' ' + ((EP.RTABS.find(x => x[0] === tab) || [])[1] || 'program');
        const isLandscape = tab === 'cs' || tab === 'ts';
        await printPdfReport(EP.docFile(S, body, title), isLandscape, title);
        trackUsageEvent('export_done');
      } break;
      case 'exExcel': {
        const mode = await resolveExportMode('Excel (.xls) dışa aktarma');
        if (!mode) break;
        const tab = S.ui.rtab || 'cp', selId = tab === 'cp' ? S.ui.rselc : tab === 'tp' ? S.ui.rselt : '';
        downloadBlob(fileName('xls'), EP.excelExport(S, tab, selId || '', { watermark: mode !== 'clean' }), 'application/vnd.ms-excel;charset=utf-8');
        trackUsageEvent('export_done');
      } break;
      case 'exWord': {
        const mode = await resolveExportMode('Word (.doc) dışa aktarma');
        if (!mode) break;
        const tab = S.ui.rtab || 'cp', selId = tab === 'cp' ? S.ui.rselc : tab === 'tp' ? S.ui.rselt : '';
        downloadBlob(fileName('doc'), EP.wordExport(S, tab, selId || '', { watermark: mode !== 'clean' }), 'application/msword;charset=utf-8');
        trackUsageEvent('export_done');
      } break;
      case 'exCsv': {
        const mode = await resolveExportMode('Çarşaf CSV dışa aktarma');
        if (!mode) break;
        downloadBlob(fileName('csv').replace('.csv', ' carsaf.csv'), EP.csvExport(S, { watermark: mode !== 'clean' }), 'text/csv;charset=utf-8');
        trackUsageEvent('export_done');
      } break;
      case 'quickSavePlan': {
        const entry = saveCurrentPlanSnapshot('', S.last && S.last.note ? S.last.note : '');
        if (!entry) break;
        S.ui.dtool = 'saved';
        commit();
        toast(`"${entry.name}" (${entry.placed}/${entry.total} blok) kaydedildi.`);
      } break;
      case 'savePlanNow': {
        const src = a.dataset.src || 'd';
        const nmEl = $('#spName_' + src), ntEl = $('#spNote_' + src);
        const entry = saveCurrentPlanSnapshot(nmEl ? nmEl.value : '', ntEl ? ntEl.value : '');
        if (!entry) break;
        commit();
        toast(`"${entry.name}" kayıtlı dağıtımlara eklendi.`);
      } break;
      case 'loadSavedPlan': {
        const sp = (S.savedPlans || []).find(x => x.id === id);
        if (!sp) break;
        const hasFullCfg = Boolean(sp.cfg && typeof sp.cfg === 'object');
        const askMsg = hasFullCfg
          ? `"${sp.name}" (${sp.placed}/${sp.total} blok) kendi öğretmenleri, müsaitlikleri, ders/blok yapısı, ders görevlendirmeleri ve kural/kısıt ayarlarıyla birlikte geri yüklenecek.`
          : `"${sp.name}" (${sp.placed}/${sp.total} blok) mevcut ders programına geri yüklenecek.`;
        if (!await ask(askMsg, 'Uygula')) break;
        snap();
        EP.applyPlanSnapshotCfg(S, sp);
        ensureAltTabsInitialized();
        syncActiveAltTabFromState();
        step = 'auto_schedule';
        commit();
        toast(hasFullCfg
          ? `"${sp.name}" tüm öğretmen, ders, blok, görevlendirme ve kurallarıyla programa geri yüklendi.`
          : `"${sp.name}" programa geri yüklendi.`);
      } break;
      case 'dlSavedPlan': {
        const sp = (S.savedPlans || []).find(x => x.id === id);
        if (!sp) break;
        const clone = JSON.parse(JSON.stringify(S));
        EP.applyPlanSnapshotCfg(clone, sp);
        const safeNm = (sp.name || 'dagitim').replace(/[\\/:*?"<>|]+/g, '').trim() || 'dagitim';
        downloadBlob(safeNm + '.json', JSON.stringify(EP.stateToV3Project(clone), null, 2), 'application/json');
      } break;
      case 'importTeachers': openBulkImportModal('teachers'); break;
      case 'importClasses': openBulkImportModal('classes'); break;
      case 'comparePlans': {
        syncActiveAltTabFromState();
        openComparePlansModal(a.dataset.a || '', a.dataset.b || '');
      } break;
      case 'delSavedPlan': {
        const sp = (S.savedPlans || []).find(x => x.id === id);
        if (!sp) break;
        if (!await ask(`"${sp.name}" kayıtlı dağıtımı silinecek.`, 'Sil')) break;
        snap();
        S.savedPlans = (S.savedPlans || []).filter(x => x.id !== id);
        if (bridge && typeof bridge.deleteSavedPlan === 'function') {
          try { bridge.deleteSavedPlan(id).catch(() => {}); } catch (_) {}
        }
        commit();
        toast('Kayıtlı dağıtım silindi.');
      } break;
      case 'setRepToday': {
        const now = new Date();
        const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        snap();
        S.report = S.report || {};
        S.report.gecerli = iso;
        S.ui.repSetsOpen = true;
        commit();
        toast('Geçerlilik tarihi bugüne ayarlandı.');
      } break;
      case 'resetCustomTimes': {
        snap();
        S.school.customTimes = [];
        commit();
        toast('Ders saatleri otomatik hesaplamaya sıfırlandı.');
      } break;
      case 'waSingle': {
        const kind = a.dataset.kind === 't' ? 't' : 'c';
        const mode = await resolveExportMode(kind === 't' ? 'Öğretmen WhatsApp görseli (PNG)' : 'Sınıf WhatsApp görseli (PNG)');
        if (!mode) break;
        const list = kind === 't' ? S.teachers : S.classes;
        const uiKey = kind === 't' ? 'waTch' : 'waCls';
        const targetId = (S.ui[uiKey] && list.some(x => x.id === S.ui[uiKey])) ? S.ui[uiKey] : (list[0] ? list[0].id : '');
        if (!targetId) { toast(kind === 't' ? 'Öğretmen bulunamadı.' : 'Sınıf bulunamadı.'); break; }
        const cv = EP.pngCanvas(S, kind, targetId, { watermark: mode !== 'clean' });
        if (!cv) break;
        const nm = (list.find(x => x.id === targetId) || {}).name || 'program';
        showImg(cv, `${kind === 't' ? 'Ogretmen' : 'Sinif'}-${nm}`);
        trackUsageEvent('export_done');
      } break;
      case 'waBatch': {
        const kind = a.dataset.kind === 't' ? 't' : 'c';
        const list = kind === 't' ? S.teachers : S.classes;
        if (!list.length) { toast(kind === 't' ? 'Öğretmen bulunamadı.' : 'Sınıf bulunamadı.'); break; }
        const mode = await resolveExportMode(kind === 't' ? `Tüm öğretmenler (${list.length}) WhatsApp görselleri` : `Tüm sınıflar (${list.length}) WhatsApp görselleri`);
        if (!mode) break;
        const safeSchool = String(S.school.name || 'DersMatrix').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'DersMatrix';
        const subName = `${safeSchool}-${kind === 't' ? 'Ogretmenler' : 'Siniflar'}-WhatsApp`;
        toast(`${list.length} adet WhatsApp PNG görseli hazırlanıyor…`);
        const prepared = [];
        const usedNames = new Set();
        for (const ent of list) {
          const cv = EP.pngCanvas(S, kind, ent.id, { watermark: mode !== 'clean' });
          if (!cv) continue;
          const baseSafe = String(ent.name || 'program').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'program';
          let fname = `${kind === 't' ? 'Ogretmen' : 'Sinif'}-${baseSafe}.png`;
          let idx = 2;
          while (usedNames.has(fname.toLowerCase())) {
            fname = `${kind === 't' ? 'Ogretmen' : 'Sinif'}-${baseSafe}-${idx++}.png`;
          }
          usedNames.add(fname.toLowerCase());
          prepared.push({ name: fname, dataUrl: cv.toDataURL('image/png') });
        }
        if (!prepared.length) { toast('Görsel üretilemedi.'); break; }

        if (bridge && typeof bridge.savePngBatch === 'function') {
          try {
            const res = await bridge.savePngBatch({ folderName: subName, files: prepared });
            if (res && res.ok) {
              toast(`${res.count} adet WhatsApp görseli klasöre kaydedildi: ${res.dir}`);
              trackUsageEvent('export_done');
            } else if (res && !res.canceled) {
              toast('Görseller klasöre kaydedilemedi.');
            }
          } catch (err) {
            toast('Klasöre kaydetme hatası: ' + (err && err.message ? err.message : String(err)));
          }
          break;
        }

        const zipEntries = prepared.map(item => {
          const b64 = item.dataUrl.split(',')[1] || '';
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return { name: item.name, data: bytes };
        });
        const zipBytes = EP.buildZipBytes(zipEntries);
        downloadBlob(`${subName}.zip`, zipBytes, 'application/zip');
        trackUsageEvent('export_done');
        toast(`${prepared.length} adet ${kind === 't' ? 'öğretmen' : 'sınıf'} WhatsApp görseli tek ZIP arşivi olarak indirildi.`);
      } break;
      case 'exPng2': {
        const mode = await resolveExportMode('WhatsApp PNG görseli oluşturma');
        if (!mode) break;
        const tab = S.ui.rtab, kind = tab === 'cp' ? 'c' : 't', id2 = tab === 'cp' ? S.ui.rselc : S.ui.rselt;
        if (!id2) break;
        const cv = EP.pngCanvas(S, kind, id2, { watermark: mode !== 'clean' }); if (!cv) break;
        const nm = ((kind === 't' ? S.teachers : S.classes).find(x => x.id === id2) || {}).name || 'program';
        showImg(cv, nm);
      } break;
      case 'cloudSync': requireCloudMembership('EvrakPlus Bulut Senkronizasyonu'); break;
      case 'openLogin': await doEvrakPlusLogin(); break;
      case 'openBrowserLogin': await doEvrakPlusBrowserLogin(); break;
      case 'refreshAuth': await refreshEvrakPlusAuth(false); break;
      case 'logoutAuth': await doEvrakPlusLogout(); break;
      case 'checkUpdate': {
        if (!bridge || typeof bridge.checkUpdate !== 'function') break;
        toast('Güncellemeler kontrol ediliyor…');
        updateInfo = await bridge.checkUpdate();
        render();
        if (updateInfo && updateInfo.updateAvailable) toast(`Yeni sürüm mevcut: v${updateInfo.latestVersion}!`);
        else if (updateInfo && updateInfo.error) toast('Güncelleme kontrolü: ' + updateInfo.error);
        else toast(`Uygulamanız güncel (v${APP_VER}).`);
      } break;
      case 'installUpdate': {
        if (!bridge || typeof bridge.downloadAndInstallUpdate !== 'function') break;
        try {
          updateProgress = { percent: 1, message: 'Güncelleme başlatılıyor…' };
          render();
          await bridge.downloadAndInstallUpdate(updateInfo);
        } catch (err) {
          updateProgress = null;
          render();
          toast('Güncelleme hatası: ' + (err && err.message ? err.message : String(err)));
        }
      } break;
      case 'dismissUpdate': updateInfo = Object.assign({}, updateInfo, { updateAvailable: false }); $('#banner').innerHTML = ''; render(); break;
      case 'setTheme': S.ui.theme = a.dataset.v; saveUi(); render(); break;
      case 'setUiStyle':
        S.ui.uiStyle = a.dataset.v === 'modern' ? 'modern' : 'classic';
        saveUi(); render();
        toast(S.ui.uiStyle === 'modern' ? 'Modern Web (Tema Uyumlu) görünümü açıldı.' : 'Klasik Antrasit görünümüne geçildi.');
        break;
      case 'quickJump': openQuickJump(); break;
      case 'repZoom':
        S.ui.repZoom = a.dataset.v || '100';
        saveUi(); render();
        break;
      case 'applyLoadBalance': {
        const card = S.cards.find(x => x.id === id);
        const toT = S.teachers.find(x => x.id === a.dataset.t);
        if (!card || !toT) break;
        snap();
        card.teacherId = toT.id;
        const { bad } = EP.placedCore(S);
        bad.filter(b => b.split(':')[0] === card.id).forEach(b => delete S.place[b]);
        commit();
        toast(`${cName(card.classId)} ${SN(card.subj)} (${card.hours} sa) → ${toT.name} üzerine dengelendi.`);
      } break;
      case 'applyAllLoadBalance': {
        const bals = typeof EP.balanceLoadSuggestions === 'function' ? EP.balanceLoadSuggestions(S) : [];
        if (!bals.length) break;
        snap();
        let moved = 0;
        for (const b of bals) {
          const card = S.cards.find(x => x.id === b.cardId);
          const toT = S.teachers.find(x => x.id === b.toId);
          if (card && toT) {
            card.teacherId = toT.id;
            moved++;
          }
        }
        const { bad } = EP.placedCore(S);
        bad.forEach(b => delete S.place[b]);
        commit();
        toast(`${moved} ders kartı öğretmenler arasında dengeli biçimde aktarıldı.`);
      } break;
      case 'resumeSchoolProfile': {
        const targetType = a.dataset.type ?? '';
        await switchSchoolType(targetType, { mode: 'resume' });
      } break;
      case 'deleteSchoolProfile': {
        const targetType = a.dataset.type ?? '';
        const targetKey = EP.schoolTypeKey(targetType);
        const label = EP.schoolTypeLabel(targetType);
        if (await ask(`"${label}" okul türü için kaydedilmiş çalışma verileri silinecek.`, 'Sil')) {
          const profiles = loadSchoolProfiles();
          delete profiles[targetKey];
          saveSchoolProfiles(profiles);
          render();
          toast(`${label} kaydı silindi.`);
        }
      } break;
      case 'cleanCurrentSchoolType': {
        const curType = S.school && S.school.type ? S.school.type : '';
        const label = EP.schoolTypeLabel(curType);
        const ok = isUntouchedDemo || await ask(`"${label}" için girilmiş tüm sınıf, öğretmen, ders ve program verileri temizlenecek.`, 'Temizle');
        if (ok) {
          await switchSchoolType(curType, { forceClean: true, mode: 'clean' });
        }
      } break;
      case 'newEmpty': if (await ask('Mevcut proje kapanacak. Önce JSON yedek aldığınızdan emin olun.', 'Boş proje aç')) { snap(); const curKey = EP.schoolTypeKey(S.school && S.school.type); const profiles = loadSchoolProfiles(); delete profiles[curKey]; saveSchoolProfiles(profiles); S = EP.blank(); isUntouchedDemo = false; resetTransientUiState(); hist('Boş proje'); step = 'school'; commit(); } break;
      case 'demo': case 'demoX': if (await ask('Mevcut projenin yerine örnek okul yüklenecek.', 'Yükle')) { snap(); S = EP.demo(act === 'demoX'); isUntouchedDemo = true; relax = null; bumpDataRev(); hist(act === 'demoX' ? 'Çakışmalı örnek' : 'Örnek okul'); step = 'auto_schedule'; render(); save(); if (act === 'demo' && !bridge && !webApi) { bootSolveRunning = true; runBrowserSolve('full'); } } break;
      case 'restore': { const h = getHist()[+a.dataset.i]; if (h && await ask('Bu kayıt geri yüklenecek.', 'Geri yükle')) { snap(); S = EP.migrateState(JSON.parse(h.json)); isUntouchedDemo = false; commit(); toast('Geri yüklendi.'); } } break;
    }
  });

  document.addEventListener('change', e => {
    const el = e.target;
    if (el.id === 'openFile' && el.files && el.files[0]) {
      const fr = new FileReader();
      fr.onload = () => {
        try {
          const o = JSON.parse(fr.result);
          if (!o || !o.school || (!Array.isArray(o.cards) && !Array.isArray(o.assignments))) throw 0;
          snap(); S = EP.migrateState(o); isUntouchedDemo = false; hist('Dosya açıldı: ' + el.files[0].name); step = 'auto_schedule'; commit(); toast('Proje başarıyla açıldı.');
        } catch (_) { toast('Geçerli bir Çarşaf (v2) veya DersMatrix Ultimate (v3) JSON dosyası değil.'); }
      };
      fr.readAsText(el.files[0]); return;
    }
    if (el.dataset.ctime) {
      const [pStr, field] = el.dataset.ctime.split('|');
      const p = +pStr;
      if (Number.isInteger(p) && p >= 0) {
        snap();
        const base = EP.autoTimes(S);
        S.school.customTimes = Array.isArray(S.school.customTimes) ? S.school.customTimes.slice() : [];
        for (let i = 0; i < base.length; i++) {
          if (!S.school.customTimes[i]) S.school.customTimes[i] = { start: base[i].start, end: base[i].end };
        }
        S.school.customTimes[p][field] = el.value;
        commit();
      }
      return;
    }
    if (el.dataset.k) {
      if (el.dataset.k === 'school.type') {
        switchSchoolType(el.value);
        return;
      }
      if (el.type === 'date') {
        const val = String(el.value || '').trim();
        const yr = val ? Number(val.split('-')[0]) : 0;
        // Yıl yazılırken (ör. 0002) erken render edip odak ve takvimi bozma!
        if (val && (yr < 1900 || yr > 2100)) return;
        snap();
        setPath(el.dataset.k, val);
        save();
        return;
      }
      snap(); let v = el.value;
      const prevD = +S.school.D || 5, prevP = +S.school.P || 7;
      if (el.type === 'number' || el.dataset.k === 'school.D') v = Math.max(0, +v || 0);
      if (el.dataset.k === 'school.P') v = Math.min(12, Math.max(1, v));
      setPath(el.dataset.k, v);
      if (el.dataset.k === 'school.D' || el.dataset.k === 'school.P') {
        EP.syncTeachersWithSchoolLimits(S, prevD, prevP);
      }
      commit(); return;
    }
    if (el.dataset.tqac) {
      const tid = el.dataset.tqac, cid = el.value, selEl = $('#tqaS_' + tid);
      if (selEl) {
        const opts = [...SK].sort((a, b) => SN(a).localeCompare(SN(b), 'tr')).map(k => {
          const dup = cid && EP.findClassSubjCard(S, cid, k);
          return `<option value="${k}" ${dup ? 'disabled' : ''}>${esc(SN(k))} · ${esc(SB(k))}${dup ? ' (Sınıfta zaten var)' : ''}</option>`;
        }).join('');
        selEl.innerHTML = opts;
        const firstFree = [...selEl.options].find(o => !o.disabled);
        if (firstFree) selEl.value = firstFree.value;
      }
      return;
    }
    if (el.dataset.tpool) {
      const tid = el.dataset.tid, cid = el.dataset.cid, nm = el.dataset.name, h = Math.max(1, +el.dataset.h || 2), kind = el.dataset.kind || 'zorunlu';
      const t = S.teachers.find(x => x.id === tid), c = S.classes.find(x => x.id === cid);
      if (!t || !c) return;
      const existingCard = (el.dataset.cardId && S.cards.find(x => x.id === el.dataset.cardId)) || EP.findClassSubjCard(S, cid, el.dataset.subj);
      if (el.checked) {
        if (existingCard && existingCard.teacherId && existingCard.teacherId !== t.id) {
          el.checked = false;
          toast(`${c.name} ${SN(existingCard.subj)} başka öğretmende; aktarmak için “Devral ⇄” düğmesini kullanın.`);
          return;
        }
        snap();
        let card = existingCard;
        if (!card) {
          const k = EP.ensureSubj(S, nm, c.grade); syncSubj();
          card = EP.newCard(S, cid, k, h, kind);
        }
        if (card) {
          card.teacherId = t.id;
          if (SB(card.subj) === EP.REHB) c.rehber = t.id;
          const v = EP.tcViolation(S, t, card);
          const fb = ttkbFeedback(t, card);
          commit();
          toast(`${c.name} ${SN(card.subj)} (${card.hours} sa) → ${t.name} üzerine atandı.` + fb + (v ? ` Sınır uyarısı: ${v.h}/${v.r.max}.` : ''));
        }
      } else {
        if (existingCard && existingCard.teacherId === t.id) {
          snap();
          existingCard.teacherId = '';
          EP.dropPlace(S, existingCard.id);
          commit();
          toast(`${c.name} ${SN(existingCard.subj)} öğretmenden çıkarıldı (sınıfta boşa alındı).`);
        }
      }
      return;
    }
    if (el.dataset.bgsel) {
      const plan = EP.calculateFreeDayPlan(S);
      getFreeDayUiSelection(plan);
      if (el.checked) S.ui.bgSel[el.dataset.bgsel] = true;
      else delete S.ui.bgSel[el.dataset.bgsel];
      saveUi(); render(); return;
    }
    if (el.dataset.bgcnt) {
      S.ui.bgCnt = (S.ui.bgCnt && typeof S.ui.bgCnt === 'object') ? S.ui.bgCnt : {};
      S.ui.bgCnt[el.dataset.bgcnt] = Math.max(1, Math.min(4, Number(el.value) || 1));
      saveUi(); render(); return;
    }
    if (el.dataset.bgday) {
      S.ui.bgDay = (S.ui.bgDay && typeof S.ui.bgDay === 'object') ? S.ui.bgDay : {};
      S.ui.bgDay[el.dataset.bgday] = el.value || 'solver';
      saveUi(); render(); return;
    }
    if (el.dataset.ui) {
      S.ui[el.dataset.ui] = el.type === 'checkbox' ? el.checked : el.value;
      if (el.dataset.ui === 'time') S.ui.time = +el.value;
      saveUi(); if (el.dataset.ui === 'ent') sel = ''; render(); return;
    }
    if (el.dataset.t) {
      const t = S.teachers.find(x => x.id === el.dataset.t); if (!t) return; snap();
      if (el.type === 'checkbox') {
        t[el.dataset.f] = el.checked;
        if (el.dataset.f === 'dutyExempt' && el.checked) { t.dutyD = ''; t.dutyP = ''; }
      } else if (el.dataset.f === 'wantFreeDays') {
        const maxFree = Math.min(4, Math.max(1, (+S.school.D || 5) - 1));
        t.wantFreeDays = Math.max(0, Math.min(maxFree, Number(el.value) || 0));
      } else {
        t[el.dataset.f] = el.type === 'number' ? (+el.value || 0) : el.value;
        if (el.dataset.f === 'role') {
          const isEx = t.role !== 'ogretmen';
          t.dutyExempt = isEx;
          if (isEx) { t.dutyD = ''; t.dutyP = ''; }
        }
      }
      commit(); return;
    }
    if (el.dataset.cls) {
      const c = S.classes.find(x => x.id === el.dataset.cls); if (!c) return; snap();
      if (el.dataset.f === 'rehber') { EP.setRehber(S, c, el.value); const { bad } = EP.placedCore(S); bad.forEach(b => delete S.place[b]); commit(); return; }
      c[el.dataset.f] = el.dataset.f === 'grade' ? Math.max(0, Math.min(12, el.value === '' ? c.grade : +el.value)) : el.value; commit(); return;
    }
    if (el.dataset.bld) { const b = S.buildings.find(x => x.id === el.dataset.bld); if (b) { snap(); b[el.dataset.f] = el.value; commit(); } return; }
    if (el.dataset.btr) { const [b1, b2] = el.dataset.btr.split('|'); const b = S.buildings.find(x => x.id === b1); if (b) { snap(); b.transitionPeriods = b.transitionPeriods || {}; b.transitionPeriods[b2] = Math.max(0, +el.value || 0); commit(); } return; }
    if (el.dataset.room) { const r = S.rooms.find(x => x.id === el.dataset.room); if (r) { snap(); r[el.dataset.f] = el.type === 'number' ? Math.max(1, +el.value || 30) : el.value; commit(); } return; }
    if (el.dataset.rep) {
      if (el.type === 'date') {
        const val = String(el.value || '').trim();
        const yr = val ? Number(val.split('-')[0]) : 0;
        // Yıl hanesi henüz tamamlanmadıysa (ör. 0002-11-27) DOM'u yenileyip takvimi / odağı kapatma!
        if (val && (yr < 1900 || yr > 2100)) return;
        snap();
        S.report = S.report || {};
        S.report[el.dataset.rep] = val;
        save();
        // Yalnızca belge önizlemesini yerinde güncelle; tarih kutusu ve Belge Bilgileri paneli açık ve odakta kalsın
        const pw = document.querySelector('#view .paperwrap');
        if (pw && step === 'reports') {
          const tab = S.ui.rtab || 'cp';
          const selId = tab === 'cp' ? S.ui.rselc : tab === 'tp' ? S.ui.rselt : '';
          pw.innerHTML = EP.docsFor(S, tab, selId || '', { watermark: !isMember() });
        }
        return;
      }
      snap(); S.report = S.report || {}; S.report[el.dataset.rep] = el.value; commit(); return;
    }
    if (el.dataset.dplaces) { snap(); S.duty = S.duty || { admin: {} }; S.duty.places = el.value.split(',').map(x => x.trim()).filter(Boolean); commit(); return; }
    if (el.dataset.dadmin != null) { snap(); S.duty = S.duty || { places: [] }; S.duty.admin = S.duty.admin || {}; S.duty.admin[el.dataset.dadmin] = el.value; commit(); return; }
    if (el.dataset.dutycfg) {
      snap();
      S.duty = S.duty || { places: ['Bahçe', 'Koridor'], admin: {}, closedDates: [], monthly: {} };
      const f = el.dataset.dutycfg;
      S.duty[f] = el.type === 'checkbox' ? el.checked : el.value;
      if (['month', 'monthlyMode', 'reassignClosedDay', 'strategy', 'avoidZeroDay'].includes(f)) {
        EP.buildMonthlyDuty(S, S.duty.month || EP.defaultYearMonth(), S.duty.monthlyMode || 'rotate');
      }
      commit(); return;
    }
    if (el.dataset.mcell) {
      const [ym, rIdxStr, place] = el.dataset.mcell.split('|');
      const rIdx = +rIdxStr;
      const rows = S.duty && S.duty.monthly && S.duty.monthly[ym];
      const row = rows && rows[rIdx];
      if (row) {
        const nextNames = el.value.split(',').map(x => x.trim()).filter(Boolean);
        const dup = EP.checkMonthlyWeekDup(rows, rIdx, place, nextNames);
        if (dup) {
          toast(`Kural uyarısı: ${dup.name} bu hafta (${GUN[dup.dow]} ${dup.date.split('-').reverse().join('.')}) zaten nöbetçi! Bir öğretmen haftada en fazla 1 gün nöbet tutabilir.`);
          el.value = ((row.posts || {})[place] || []).join(', ');
          return;
        }
        snap();
        row.posts = row.posts || {};
        row.posts[place] = nextNames;
        save();
      }
      return;
    }
    if (el.dataset.madmin) {
      const [ym, rIdxStr] = el.dataset.madmin.split('|');
      const rows = S.duty && S.duty.monthly && S.duty.monthly[ym];
      const row = rows && rows[+rIdxStr];
      if (row) { snap(); row.admin = el.value; save(); }
      return;
    }
    if (el.dataset.pcls) { if (pop) { pop.cls = el.value; renderPop(); } return; }
    if (el.dataset.pt) {
      const c = S.cards.find(x => x.id === el.dataset.pt); if (!c) return;
      snap(); c.teacherId = el.value;
      const { bad } = EP.placedCore(S); bad.filter(b => b.split(':')[0] === c.id).forEach(b => delete S.place[b]);
      const t = S.teachers.find(x => x.id === el.value);
      const fb = ttkbFeedback(t, c);
      commit(); toast('Öğretmen değiştirildi.' + fb); return;
    }
    if (el.dataset.rule) { const r = S.rules.find(x => x.id === el.dataset.rule); if (!r) return; snap(); r[el.dataset.f] = el.dataset.f === 'max' ? +el.value : el.value; commit(); return; }
    if (el.dataset.subj) { const k = el.dataset.subj, i = +el.dataset.i, v = el.value.trim(); if (!v || !S.subjects[k]) { render(); return; } snap(); S.subjects[k][i] = v; commit(); return; }
    if (el.dataset.bsc) {
      const sc = el.dataset.bsc, bid = el.dataset.bid, h = +el.dataset.h, v = el.value;
      if (sc === 'g') snap();
      let nv = null;
      if (v !== 'inherit') { const old = bGet(sc, bid, h) || bEff(sc, bid, h); nv = { mode: v, pats: v === 'auto' ? EP.ensure2((old.mode === 'auto' ? old.pats : [old.pats[0]]).slice(), h) : old.pats.slice() }; }
      bSet(sc, bid, h, nv); if (sc === 'g') commit(); else { save(); render(); } return;
    }
    if (el.dataset.cd) {
      const d = S.ui.cd, f = el.dataset.cd; if (!d) return;
      if (f === 'h') {
        const v = el.value.trim().replace(/\s+/g, '');
        if (v && !/^\d+(\/\d+)*$/.test(v)) { toast('Saati 2 veya 1/2 biçiminde yazın.'); render(); return; }
        if (v) d.hrs[el.dataset.g] = v; else delete d.hrs[el.dataset.g];
      } else d[f] = f === 'times' ? Math.max(1, +el.value || 1) : el.value;
      save(); render(); return;
    }
    if (el.dataset.my) { snap(); const m = EP.myList(S).find(x => x.id === el.dataset.my); if (m) m[el.dataset.f] = el.value; commit(); return; }
    if (el.dataset.tsortPos) {
      const tid = el.dataset.tsortPos;
      const pos = Math.max(1, Math.min((S.teachers || []).length, parseInt(el.value, 10) || 1));
      if (!moveTeacherToIndex(tid, pos - 1)) render();
      return;
    }
    if (el.dataset.altname) {
      const p = (S.altPlans || []).find(x => x.id === el.dataset.altname);
      if (p) { p.name = el.value.trim() || p.name; save(); render(); }
      return;
    }
    if (el.dataset.card && el.dataset.f === 'blk') {
      const c = S.cards.find(x => x.id === el.dataset.card); snap(); const v = el.value, h = +c.hours;
      if (v === 'inherit') { delete c.bmode; delete c.bpats; }
      else if (v === 'auto') { c.bmode = 'auto'; const g = EP.blkCfg(S, c.subj, h); c.bpats = EP.ensure2((g.mode === 'auto' ? g.pats : [c.pattern]).slice(), h); }
      else { c.bmode = 'fixed'; c.bpats = [v.slice(2)]; }
      EP.syncPattern(S, c); if (c.bmode === 'fixed' && c.pattern !== c.bpats[0]) { c.pattern = c.bpats[0]; EP.dropPlace(S, c.id); }
      commit(); return;
    }
    if (el.dataset.card) {
      const c = S.cards.find(x => x.id === el.dataset.card); if (!c) return; snap(); const f = el.dataset.f;
      if (f === 'teacherId' && SB(c.subj) === EP.REHB && el.value) { const cl = S.classes.find(x => x.id === c.classId); if (cl) cl.rehber = el.value; }
      c[f] = f === 'hours' ? (+el.value || 1) : el.value;
      if (f === 'teacherId') {
        const { bad } = EP.placedCore(S);
        const mine = bad.filter(b => b.split(':')[0] === c.id);
        mine.forEach(b => delete S.place[b]);
        const t = S.teachers.find(x => x.id === el.value), v = t && EP.tcViolation(S, t, c);
        const fb = ttkbFeedback(t, c);
        if (t) toast(`${cName(c.classId)} ${SS(c.subj)} → ${t.name} olarak güncellendi.` + fb + (mine.length ? ' Çakışan yerleşim boşa alındı.' : '') + (v ? ` Sınır uyarısı: ${v.h}/${v.r.max}.` : ''));
      }
      if (f === 'hours') { if (c.bmode && !(c.bpats || []).some(p => EP.patSum(p) === +c.hours)) { delete c.bmode; delete c.bpats; } EP.syncPattern(S, c); }
      commit();
    }
  });

  /* <details> panellerinin açık/kapalı durumunu koru (yeniden çizimde kapanmasın) */
  document.addEventListener('toggle', e => {
    const d = e.target;
    if (d && d.tagName === 'DETAILS' && d.dataset && d.dataset.detailsUi && S && S.ui) {
      S.ui[d.dataset.detailsUi] = Boolean(d.open);
      save();
    }
  }, true);

  document.addEventListener('input', e => {
    if (e.target.id === 'pmQ') { if (pop) pop.q = e.target.value; pmFilter(); return; }
    if (e.target.id === 'unQ') {
      unQ = e.target.value; const q = unQ.toLocaleLowerCase('tr').trim(); let n = 0, t = 0;
      document.querySelectorAll('.unq').forEach(b => { t++; const v = !q || b.dataset.q.includes(q); b.style.display = v ? '' : 'none'; if (v) n++; });
      const c = $('#unN'); if (c) c.textContent = q ? `${n} / ${t} gösteriliyor` : '';
      return;
    }
    if (e.target.id === 'tpQ') {
      S.ui.tpQ = e.target.value;
      const q = e.target.value.toLocaleLowerCase('tr').trim();
      document.querySelectorAll('.tpool-row').forEach(r => { r.style.display = !q || r.dataset.q.includes(q) ? '' : 'none'; });
      return;
    }
    if (e.target.id === 'tSearchQ') {
      S.ui.tSearchQ = e.target.value;
      const q = e.target.value.toLocaleLowerCase('tr').trim();
      document.querySelectorAll('.tmain-item, .as-row, .tsort-row').forEach(r => { r.style.display = !q || r.dataset.q.includes(q) ? '' : 'none'; });
      return;
    }
    if (e.target.id === 'tAssignQ') {
      S.ui.tAssignQ = e.target.value;
      const q = e.target.value.toLocaleLowerCase('tr').trim();
      document.querySelectorAll('.tassign-item').forEach(r => { r.style.display = !q || r.dataset.q.includes(q) ? '' : 'none'; });
      return;
    }
    if (e.target.id === 'bgSearchQ') {
      S.ui.bgSearchQ = e.target.value;
      const q = e.target.value.toLocaleLowerCase('tr').trim();
      document.querySelectorAll('.bg-calc-row').forEach(r => { r.style.display = !q || (r.dataset.q || '').includes(q) ? '' : 'none'; });
      return;
    }
    if (e.target.id === 'ttkbCourseQ') {
      S.ui.ttkbCourseQ = e.target.value;
      const q = e.target.value.toLocaleLowerCase('tr').trim();
      document.querySelectorAll('.ttkb-citem').forEach(r => { r.style.display = !q || r.dataset.q.includes(q) ? '' : 'none'; });
      return;
    }
    if (e.target.id === 'tcTeacherQ') {
      S.ui.tcTeacherQ = e.target.value;
      const q = e.target.value.toLocaleLowerCase('tr').trim();
      document.querySelectorAll('.tc-chip').forEach(ch => { ch.style.display = !q || (ch.dataset.q || '').includes(q) ? '' : 'none'; });
      return;
    }
    if (e.target.id === 'bQ') { const q = e.target.value.toLocaleLowerCase('tr').trim(); document.querySelectorAll('.bqi').forEach(r => { r.style.display = !q || r.dataset.q.includes(q) ? '' : 'none'; }); return; }
    if (e.target.id === 'exQ') {
      const q = e.target.value.toLocaleLowerCase('tr').trim();
      document.querySelectorAll('.exi').forEach(l => { l.style.display = !q || l.dataset.q.includes(q) ? '' : 'none'; });
      document.querySelectorAll('.exg').forEach(g => { g.style.display = [...g.querySelectorAll('.exi')].some(l => l.style.display !== 'none') ? '' : 'none'; });
    }
  });

  /* Sürükle-Bırak (Program Panosu + Öğretmenler Arası Ders Aktarma + Öğretmen Sıralama) & Sağ Tık */
  document.addEventListener('dragstart', e => {
    const tsr = e.target.closest && e.target.closest('tr.tsort-row[data-tsort-id]');
    if (tsr && !e.target.closest('input,select,button')) {
      dragTeacherSortId = tsr.dataset.tsortId;
      tsr.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', dragTeacherSortId); } catch (_) {}
      return;
    }
    const ac = e.target.closest && e.target.closest('[data-drag-card]');
    if (ac && !e.target.closest('input,select,button')) {
      dragCardId = ac.dataset.dragCard;
      ac.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', dragCardId); } catch (_) {}
      return;
    }
    const el = e.target.closest && e.target.closest('[draggable="true"][data-id]');
    if (!el || running) return;
    const id = el.dataset.id, off = +(el.dataset.k || 0), ed = EP.editInfoFor(S, id);
    if (!ed) { e.preventDefault(); return; }
    drag = { id, off, ed }; closePop(); e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', id); } catch (_) {}
    const P = +S.school.P, b = ed.m.blocks[ed.i], cid = S.classes[b.c].id, tid = b.t >= 0 ? S.teachers[b.t].id : null;
    setTimeout(() => document.querySelectorAll('td[data-act="cell"]').forEach(td => {
      const ent = td.dataset.ent; if (ent !== cid && ent !== tid) return;
      const x = td.dataset.key.split('-').map(Number), p0 = x[1] - off;
      if (td.dataset.id && td.dataset.id !== id) { if (ed.sw.has(td.dataset.id)) td.classList.add('dswp'); return; }
      if (p0 < 0 || td.classList.contains('closed')) return;
      if (ed.tg.has(x[0] * P + p0)) td.classList.add('dtgt');
    }), 0);
  });
  document.addEventListener('dragover', e => {
    if (dragTeacherSortId) {
      const tsr = e.target.closest && e.target.closest('tr.tsort-row[data-tsort-id]');
      if (tsr && tsr.dataset.tsortId !== dragTeacherSortId) {
        e.preventDefault(); e.dataTransfer.dropEffect = 'move';
        document.querySelectorAll('tr.tsort-row.drop-over').forEach(r => { if (r !== tsr) r.classList.remove('drop-over'); });
        tsr.classList.add('drop-over');
        return;
      }
    }
    if (dragCardId) {
      const tl = e.target.closest && e.target.closest('.tl[data-drop-t]');
      if (tl) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; tl.classList.add('drop-over'); return; }
    }
    if (drag && e.target.closest('td.dtgt,td.dswp')) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
  });
  document.addEventListener('dragleave', e => {
    const tl = e.target.closest && e.target.closest('.tl.drop-over, tr.tsort-row.drop-over');
    if (tl && !tl.contains(e.relatedTarget)) tl.classList.remove('drop-over');
  });
  document.addEventListener('drop', e => {
    if (dragTeacherSortId) {
      const tsr = e.target.closest && e.target.closest('tr.tsort-row[data-tsort-id]');
      const srcId = dragTeacherSortId;
      dragTeacherSortId = null;
      document.querySelectorAll('.drop-over,.dragging').forEach(x => x.classList.remove('drop-over', 'dragging'));
      if (tsr && tsr.dataset.tsortId !== srcId) {
        e.preventDefault();
        const tgtIdx = (S.teachers || []).findIndex(x => x.id === tsr.dataset.tsortId);
        if (tgtIdx >= 0) moveTeacherToIndex(srcId, tgtIdx);
        return;
      }
    }
    if (dragCardId) {
      const tl = e.target.closest && e.target.closest('.tl[data-drop-t]');
      if (tl) {
        e.preventDefault();
        const cid = dragCardId, tid = tl.dataset.dropT;
        dragCardId = null;
        document.querySelectorAll('.drop-over,.dragging').forEach(x => x.classList.remove('drop-over', 'dragging'));
        const card = S.cards.find(c => c.id === cid), tgt = S.teachers.find(t => t.id === tid);
        if (card && tgt && card.teacherId !== tgt.id) {
          snap();
          card.teacherId = tgt.id;
          const { bad } = EP.placedCore(S);
          bad.filter(b => b.split(':')[0] === card.id).forEach(b => delete S.place[b]);
          S.ui.tsel = tgt.id;
          const fb = ttkbFeedback(tgt, card);
          commit();
          toast(`${cName(card.classId)} ${SN(card.subj)} → ${tgt.name} öğretmenine aktarıldı.` + fb);
        }
        return;
      }
    }
    const td = e.target.closest('td.dtgt,td.dswp'); if (!drag || !td) return; e.preventDefault();
    const x = td.dataset.key.split('-').map(Number);
    const ok = td.classList.contains('dswp') ? moveTo(drag.id, td.dataset.key, td.dataset.id, td.dataset.ent) : moveTo(drag.id, x[0] + '-' + (x[1] - drag.off), '', td.dataset.ent);
    drag = null; sel = ''; if (ok) { commit(); toast('Ders taşındı.'); } else render();
  });
  document.addEventListener('dragend', () => {
    drag = null; dragCardId = null; dragTeacherSortId = null;
    document.querySelectorAll('.dtgt,.dswp,.drop-over,.dragging').forEach(x => x.classList.remove('dtgt', 'dswp', 'drop-over', 'dragging'));
  });

  /* Toplu Kilit Seçimi sürükleyerek tarama (click-and-drag seçim) */
  function markBulkDom(bid, on) {
    document.querySelectorAll(`td[data-act="cell"][data-id="${CSS.escape ? CSS.escape(bid) : bid}"]`).forEach(el => {
      el.classList.toggle('bsel', on);
    });
  }
  document.addEventListener('mousedown', e => {
    if (!bulkMode || running || e.button !== 0) return;
    const td = e.target.closest && e.target.closest('td[data-act="cell"][data-id]');
    if (!td) return;
    const bid = td.dataset.id;
    if (!bid || !S.place[bid]) return;
    e.preventDefault();
    const add = !bulkSel.has(bid);
    if (add) bulkSel.add(bid); else bulkSel.delete(bid);
    markBulkDom(bid, add);
    bulkDrag = { add, visited: new Set([bid]) };
  });
  document.addEventListener('mouseover', e => {
    if (!bulkDrag || !bulkMode || running) return;
    const td = e.target.closest && e.target.closest('td[data-act="cell"][data-id]');
    if (!td) return;
    const bid = td.dataset.id;
    if (!bid || !S.place[bid] || bulkDrag.visited.has(bid)) return;
    bulkDrag.visited.add(bid);
    if (bulkDrag.add) bulkSel.add(bid); else bulkSel.delete(bid);
    markBulkDom(bid, bulkDrag.add);
  });
  document.addEventListener('mouseup', () => {
    if (!bulkDrag) return;
    bulkDrag = null;
    suppressNextCellClickAt = Date.now();
    sel = '';
    closePop();
    render();
  });

  /* Çift tık: gün başlığı -> günü kapat/aç; boş hücre -> saati kapat/aç; dolu ders -> kilitle/kilidi aç */
  document.addEventListener('dblclick', e => {
    if (running) return;
    const thDay = e.target.closest && e.target.closest('th[data-daytoggle="1"]');
    if (thDay) {
      e.preventDefault();
      if (cellClickTimer) { clearTimeout(cellClickTimer); cellClickTimer = null; }
      toggleEntityDayQuick(thDay.dataset.kind, thDay.dataset.ent, +thDay.dataset.d);
      return;
    }
    const td = e.target.closest && e.target.closest('td[data-act="cell"]');
    if (!td || bulkMode) return;
    const bid = td.dataset.id || '';
    e.preventDefault();
    if (cellClickTimer) { clearTimeout(cellClickTimer); cellClickTimer = null; }
    if (bid && S.place[bid]) {
      toggleCellLockQuick(bid);
    } else if (!bid && td.dataset.key && td.dataset.ent) {
      toggleEntitySlotQuick(td.dataset.kind, td.dataset.ent, td.dataset.key);
    }
  });

  document.addEventListener('contextmenu', e => {
    const td = e.target.closest && e.target.closest('td[data-act="cell"]');
    if (!td || !['auto_schedule', 'manual_schedule', 'timetables'].includes(step) || running) return;
    e.preventDefault();
    const key = td.dataset.key, ent = td.dataset.ent, kind = td.dataset.kind, id = td.dataset.id || '';
    if (id) { sel = id; pop = { key, ent, kind, id }; }
    else { sel = ''; pop = { key, ent, kind, id: '', add: true, cls: '', q: '' }; }
    render();
  });

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openQuickJump();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.target.closest('input,textarea,select')) {
      if (e.key === 'z') { e.preventDefault(); $('#bUndo').click(); }
      if (e.key === 'y') { e.preventDefault(); $('#bRedo').click(); }
      if (e.key.toLowerCase() === 'b') { e.preventDefault(); $('#bToggleSide')?.click(); }
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (step === 'auto_schedule' || step === 'timetables') {
          const entry = saveCurrentPlanSnapshot('', S.last && S.last.note ? S.last.note : '');
          if (entry) { commit(); toast(`"${entry.name}" hızlı kaydedildi.`); }
        } else {
          save(); toast('Değişiklikler yerel olarak kaydedildi.');
        }
      }
    }
    if (e.key === 'Escape') {
      if ($('#modalRoot').innerHTML) { $('#modalRoot').innerHTML = ''; return; }
      if (pop) { closePop(); return; }
      if (sel) { sel = ''; render(); }
    }
    if (e.key === 'Enter' && e.target.matches('td.cell')) e.target.click();
  });

  window.addEventListener('resize', () => { if (pop) renderPop(); if (step === 'reports' && S && S.ui && S.ui.repZoom === 'fit') applyReportZoom(); });
  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1);
    if (EP.MENUS.some(m => m[0] === h) && h !== step) { step = h; sel = ''; render(); }
  });

  /* Çoklu Sekme Uyarısı (BroadcastChannel) */
  try {
    const bc = new BroadcastChannel('evrakplus-multi-plus');
    bc.onmessage = e => {
      if (e.data === 'merhaba') bc.postMessage('buradayim');
      if (e.data === 'merhaba' || e.data === 'buradayim') {
        $('#banner').innerHTML = '<div class="banner">DersMatrix Ultimate başka bir sekmede de açık. İki sekme aynı yerel kaydı kullanır ve birbirinin üzerine yazabilir; birini kapatın.</div>';
      }
    };
    bc.postMessage('merhaba');
  } catch (_) {}

  /* PWA Yükleme Desteği */
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferredInstall = e;
    const b = $('#btnInstallPwa'); if (b) b.style.display = 'inline-flex';
  });
  $('#btnInstallPwa')?.addEventListener('click', async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    $('#btnInstallPwa').style.display = 'none';
  });

  /* Electron Canlı Motor, Oturum ve Güncelleme Dinleyicileri */
  if (bridge && typeof bridge.onSolverProgress === 'function') {
    bridge.onSolverProgress(({ engineId, progress }) => {
      if (running === 'native') {
        live.engine = engineId;
        if (progress && progress.totalBlocks != null && progress.totalBlocks > 0) live.total = progress.totalBlocks;
        if (progress && progress.assignedBlocks != null) {
          live.placed = Math.max(live.placed || 0, progress.assignedBlocks);
        }
        if (progress && progress.bestPlacements && Object.keys(progress.bestPlacements).length > 0) {
          const bpCnt = Object.keys(progress.bestPlacements).length;
          if (bpCnt >= (live.placed || 0)) {
            live.bestPlacements = progress.bestPlacements;
            live.placed = bpCnt;
          }
        }
        if (progress && progress.chosenPatterns) live.chosenPatterns = progress.chosenPatterns;
        if (progress && progress.qualityScore != null) {
          live.qualityScore = live.qualityScore != null ? Math.max(live.qualityScore, progress.qualityScore) : progress.qualityScore;
        }
        if (progress && progress.solutionsFound != null) live.solutionsFound = progress.solutionsFound;
        if (progress && progress.optimalityGap != null) live.optimalityGap = progress.optimalityGap;
        if (progress && progress.message) live.status = progress.message;
        upLive();
      }
    });
  }
  if (bridge && typeof bridge.onAuthChanged === 'function') {
    bridge.onAuthChanged(st => {
      authUser = st && st.loggedIn ? st : null;
      render();
    });
  }
  if (bridge && typeof bridge.onUpdaterEvent === 'function') {
    bridge.onUpdaterEvent(ev => {
      if (!ev) return;
      if (ev.type === 'available' && ev.info) {
        updateInfo = ev.info;
        renderUpdateBanner();
        if (step === 'system') render();
      } else if (ev.type === 'progress' || ev.type === 'verifying' || ev.type === 'ready') {
        updateProgress = { percent: ev.percent || 0, message: ev.message || '' };
        renderUpdateBanner();
        if (step === 'system') render();
      }
    });
  }

  /* Başlangıç */
  async function init() {
    let saved = loadLocal();
    if (!saved && bridge && typeof bridge.listProjects === 'function') {
      try {
        const list = await bridge.listProjects();
        if (Array.isArray(list) && list.length) {
          const loaded = await bridge.loadProject(list[0].id);
          if (loaded) saved = EP.migrateState(loaded);
        }
      } catch (_) {}
    }
    isUntouchedDemo = !saved;
    S = EP.migrateState(saved || EP.demo(false));
    await mergeNativeSavedPlans(S);
    if (!isUntouchedDemo) {
      syncActiveProfileSnapshot(S);
    }
    syncSubj();
    const h0 = location.hash.slice(1);
    step = EP.MENUS.some(m => m[0] === h0) ? h0 : 'auto_schedule';
    render();

    if (!saved) {
      hist('Örnek okul');
      if (!bridge && !webApi) {
        bootSolveRunning = true;
        runBrowserSolve('full');
      }
    }
    if (bridge && typeof bridge.getSystemInfo === 'function') {
      bridge.getSystemInfo().then(info => { sysInfo = info; if (step === 'system') render(); }).catch(() => {});
    }
    refreshEvrakPlusAuth(true);
    if (!bridge && !(webApi && webApi.disabled)) {
      try {
        const sent = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('evrakplus.tel.open');
        if (!sent) {
          if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('evrakplus.tel.open', '1');
          setTimeout(() => trackUsageEvent('app_open'), 2500);
        }
      } catch (_) {}
    }
  }

  init();
})();
