/* =========================================================================
 * EvrakPlus Ders Dağıtım Multi Plus v1.0.0 — Model, Ön Kontrol ve v3 6-Motor Köprüsü
 * - Çarşaf (v2) ve EvrakPlus Multi Plus (v3) veri biçimleri arasında kayıpsız dönüşüm
 * - 6 yerel optimizasyon motoru (OR-Tools, Timefold, Choco, MiniZinc, SCIP, HiGHS)
 *   için standart v3 proje nesnesi üretimi ve çözüm yerleştirme haritalaması
 * - PASS 0 Ön Kontrol (Hall gün-grubu kapasite denetimi, kilit etkisi, derslik kontrolü)
 * ========================================================================= */
(function (root) {
  'use strict';
  const EP = (root.EP = root.EP || {});

  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 12) : Math.random().toString(36).slice(2, 10));
  const hrsList = v => String(v || '').split('/').map(Number).filter(x => x > 0);
  const patSum = p => String(p || '').split('+').reduce((a, x) => a + (+x || 0), 0);
  const patFor = h => { h = +h || 0; const r = []; while (h >= 2) { r.push(2); h -= 2; } if (h) r.push(1); return r.join('+') || '1'; };

  function parsePat(pat, h) {
    const a = String(pat || '').split('+').map(x => parseInt(x, 10)).filter(x => x > 0);
    if (a.length && a.reduce((x, y) => x + y, 0) === +h) return a;
    const r = []; let n = +h || 0;
    while (n >= 2) { r.push(2); n -= 2; }
    if (n > 0) r.push(n);
    return r;
  }
  function patOk(c) {
    const a = String(c.pattern || '').split('+').map(x => parseInt(x, 10));
    return a.length > 0 && a.every(x => x > 0) && a.reduce((x, y) => x + y, 0) === +c.hours;
  }
  const _autoDefCache = new Map();
  function autoDefault(h) {
    h = +h || 1;
    const hit = _autoDefCache.get(h);
    if (hit) return hit.slice();
    const r = [];
    let a = patFor(h).split('+').map(Number);
    r.push(a.join('+'));
    while (a.includes(2)) {
      const i = a.lastIndexOf(2);
      a = [...a.slice(0, i), 1, 1, ...a.slice(i + 1)];
      r.push(a.join('+'));
    }
    if (_autoDefCache.size < 64) _autoDefCache.set(h, r);
    return r.slice();
  }
  const _partCache = new Map();
  function partitions(h) {
    h = +h || 1;
    const hit = _partCache.get(h);
    if (hit) return hit.slice();
    const out = [];
    const rec = (rem, max, acc) => {
      if (!rem) { out.push(acc.join('+')); return; }
      for (let p = Math.min(max, rem); p >= 1; p--) { acc.push(p); rec(rem - p, p, acc); acc.pop(); }
    };
    rec(h, Math.min(3, h), []);
    const def = autoDefault(h);
    const res = [...def, ...out.filter(p => !def.includes(p)).sort((a, b) => a.split('+').length - b.split('+').length || Math.max(...a.split('+').map(Number)) - Math.max(...b.split('+').map(Number)))];
    if (_partCache.size < 64) _partCache.set(h, res);
    return res.slice();
  }
  const minPats = h => Math.min(2, partitions(h).length);
  function ensure2(pats, h) {
    pats = (pats || []).filter(p => patSum(p) === +h);
    for (const p of [...autoDefault(h), ...partitions(h)]) {
      if (pats.length >= minPats(h)) break;
      if (!pats.includes(p)) pats.push(p);
    }
    return pats;
  }

  /* ---------- Proje Oluşturma, Demo ve Kayıpsız Göç (v2 <-> v3) ---------- */
  function blank() {
    const bId = uid();
    return {
      v: 3,
      schemaVersion: 3,
      appVersion: '2.9.13',
      id: uid(),
      revision: 1,
      updatedAt: new Date().toISOString(),
      school: {
        name: 'Yeni Okul', year: '2026-2027', mudur: '', mudurYardimcisi: '', myard: [], donem: '1. Dönem',
        donemBas: '', donemBit: '', type: 'ilk', educationMode: 'full_day',
        D: 5, P: 7, start: '08:30', morningStart: '07:30', afternoonStart: '13:00', len: 40, brk: 10, lunchAfter: 5, lunchLen: 40, customTimes: []
      },
      buildings: [{ id: bId, name: 'Ana Bina', code: 'B1', transitionPeriods: {} }],
      rooms: [{ id: uid(), name: 'Derslik 101', type: 'classroom', buildingId: bId, capacity: 32, closed: [] }],
      classes: [],
      teachers: [],
      cards: [],
      subjects: {},
      custom: [],
      blk: {},
      blkMode: 'fixed',
      report: { paper: 'A4' },
      duty: { places: ['Bahçe', 'Koridor'], admin: {}, strategy: 'max_lessons', avoidZeroDay: true, reassignClosedDay: true, closedDates: [], month: '', monthlyMode: 'rotate', monthly: {} },
      rules: ensureCoreRules([
        { id: uid(), type: 'diff', on: true, level: 'HARD', weight: 1000000 },
        { id: uid(), type: 'lunch', on: true, level: 'HIGH', weight: 100 },
        { id: uid(), type: 'tc_day', on: true, level: 'HIGH', weight: 100 },
        { id: uid(), type: 'tc_gap', on: true, level: 'HIGH', weight: 100 },
        { id: uid(), type: 'tc_max_h', on: true, level: 'HIGH', max: 2, weight: 100 },
        { id: uid(), type: 'heavy_morning', on: true, level: 'PREFERENCE', weight: 15 }
      ]),
      place: {},
      savedPlans: [],
      last: null,
      solutions: [],
      ui: {
        prio: 'gaps_max', time: -1, autoFreeDays: false, solverMode: 'smart', engine: 'ortools',
        view: 'sinif', ent: '', cf: '', tf: '', kf: '', only: false,
        sel: '', amode: 'brans_ek', stab: 'genel', dtab: 'sinif', htab: 'z', rtab: 'cp', csel: '',
        tsel: '', tpCls: '', tpQ: '', tpOnlyBranch: false, tpHideOther: false,
        unTab: 'class', dutyTab: 'weekly',
        openCls: '', openRoom: '', diagOpen: false, pmLock: false, bused: false,
        theme: 'auto'
      }
    };
  }

  function schoolWeeklyMax(S) {
    const sc = (S && S.school) || {};
    return Math.max(1, (Number(sc.D) || 5) * (Number(sc.P) || 7));
  }

  function demo(conflict) {
    const s = blank();
    s.school.name = conflict ? 'Örnek Ortaokulu (Çakışmalı)' : 'Örnek Ortaokulu';
    s.subjects = JSON.parse(JSON.stringify(EP.LEGACY));
    const bId = s.buildings[0].id;
    s.rooms = [
      { id: uid(), name: 'Derslik 101', type: 'classroom', buildingId: bId, capacity: 32, closed: [] },
      { id: uid(), name: 'Derslik 102', type: 'classroom', buildingId: bId, capacity: 32, closed: [] },
      { id: uid(), name: 'Fen Laboratuvarı', type: 'science_lab', buildingId: bId, capacity: 30, closed: [] },
      { id: uid(), name: 'BT Sınıfı', type: 'computer_lab', buildingId: bId, capacity: 28, closed: [] }
    ];
    s.classes = [5, 6, 7, 8].map((g, idx) => ({
      id: uid(), name: g + '/A', grade: g, shift: 'full', studentCount: 28,
      homeRoomId: idx < 2 ? s.rooms[idx].id : '', closed: []
    }));
    const closed = conflict
      ? [[2], [2, 4], [0], [2, 4], [0, 3], [2, 4], [0, 1], [3, 4], [1, 2, 4]]
      : [[3], [2], [0], [4], [1], [2], [0, 1], [3, 4], [0, 1, 2]];
    const tn = [
      ['Türkçe Öğretmeni', 'Türkçe'], ['Matematik Öğretmeni', 'Matematik'], ['Fen Bilimleri Öğretmeni', 'Fen Bilimleri'],
      ['Sosyal Bilgiler Öğretmeni', 'Sosyal Bilgiler'], ['İngilizce Öğretmeni', 'İngilizce'],
      ['Din Kültürü Öğretmeni', 'Din Kültürü'], ['Beden Eğitimi Öğretmeni', 'Beden Eğitimi'],
      ['İngilizce Öğretmeni 2', 'İngilizce'], ['Görsel Sanatlar Öğretmeni', 'Görsel Sanatlar']
    ];
    const wkMax = schoolWeeklyMax(s);
    const dayMax = +s.school.P || 7;
    s.teachers = tn.map((t, i) => {
      const av = {};
      for (const d of closed[i]) for (let p = 0; p < dayMax; p++) av[d + '-' + p] = 1;
      return { id: uid(), name: t[0], short: '', branch: t[1], role: 'ogretmen', dutyExempt: false, dmin: 0, dmax: dayMax, cmax: 0, wmax: wkMax, av, extra: [], dutyD: '', dutyP: '', kulup: '' };
    });
    s.teachers[2].extra = ['TKT'];
    s.teachers[3].extra = ['AVE'];
    s.teachers[7].extra = ['BTY'];
    s.teachers[8].extra = ['MZK'];
    const T = s.teachers.map(t => t.id);
    const who = (k, g) => ({ TRK: 0, MSL: 0, OKB: 0, MAT: 1, FEN: 2, TKT: 2, CEV: 2, SOS: 3, INK: 3, AVE: 3, REH: 3, ING: 4, DKB: 5, KUR: 5, BES: 6, BTY: 7, GRS: 8, MZK: 8, SYD: g <= 6 ? 4 : 7 })[k];
    for (const c of s.classes) {
      for (const [k, h, pt] of EP.TPL[c.grade]) {
        s.cards.push({ id: uid(), classId: c.id, subj: k, hours: h, pattern: pt, teacherId: T[who(k, c.grade)], roomId: '', kind: EP.LEG_SEC.has(k) ? 'secmeli' : 'zorunlu' });
      }
    }
    s.ui.ent = s.classes[0].id;
    s.ui.csel = s.classes[0].id;
    s.ui.tsel = s.teachers[0].id;
    return s;
  }

  const SCHOOL_TYPE_FROM_V3 = {
    ilkokul: 'ilk', ortaokul: 'ilk', imam_hatip_ortaokulu: 'iho',
    spor_ortaokulu: 'spor_oo', guzel_sanatlar_muzik_ortaokulu: 'muzik_oo',
    anadolu_lisesi: 'al', anadolu_lisesi_hazirlik: 'al_hz',
    fen_lisesi: 'fen', fen_lisesi_hazirlik: 'fen_hz',
    sosyal_bilimler_lisesi: 'sbl', sosyal_bilimler_lisesi_hazirlik: 'sbl_hz',
    ozel_program_anadolu_lisesi: 'ozel_al', ozel_program_fen_lisesi: 'ozel_fen', ozel_program_sosyal_bilimler_lisesi: 'ozel_sbl',
    anadolu_imam_hatip_lisesi: 'aihl', anadolu_imam_hatip_lisesi_hazirlik: 'aihl_hz', anadolu_imam_hatip_lisesi_fsb: 'aihl_fsb',
    gsl_gorsel_sanatlar: 'gsl_gorsel', gsl_tiyatro: 'gsl_tiyatro', gsl_muzik: 'gsl_muzik', gsl_turk_muzigi: 'gsl_tmuzik',
    spor_lisesi: 'spor_lise', spor_lisesi_tematik: 'spor_lise_tematik',
    mesleki_teknik_anadolu_lisesi: 'mtal', cok_programli_anadolu_lisesi: 'cpal',
    ozel_ogretim: 'ozel_ogretim', ozel_egitim: 'ozel_egitim'
  };
  const SCHOOL_TYPE_TO_V3 = {
    ilk: 'ortaokul', iho: 'imam_hatip_ortaokulu',
    spor_oo: 'spor_ortaokulu', muzik_oo: 'guzel_sanatlar_muzik_ortaokulu',
    al: 'anadolu_lisesi', al_hz: 'anadolu_lisesi_hazirlik',
    fen: 'fen_lisesi', fen_hz: 'fen_lisesi_hazirlik',
    sbl: 'sosyal_bilimler_lisesi', sbl_hz: 'sosyal_bilimler_lisesi_hazirlik',
    ozel_al: 'ozel_program_anadolu_lisesi', ozel_fen: 'ozel_program_fen_lisesi', ozel_sbl: 'ozel_program_sosyal_bilimler_lisesi',
    aihl: 'anadolu_imam_hatip_lisesi', aihl_hz: 'anadolu_imam_hatip_lisesi_hazirlik', aihl_fsb: 'anadolu_imam_hatip_lisesi_fsb',
    gsl_gorsel: 'gsl_gorsel_sanatlar', gsl_tiyatro: 'gsl_tiyatro', gsl_muzik: 'gsl_muzik', gsl_tmuzik: 'gsl_turk_muzigi',
    spor_lise: 'spor_lisesi', spor_lise_tematik: 'spor_lisesi_tematik',
    mtal: 'mesleki_teknik_anadolu_lisesi', cpal: 'cok_programli_anadolu_lisesi',
    ozel_ogretim: 'ozel_ogretim', ozel_egitim: 'ozel_egitim', '': 'ortaokul'
  };

  function v3ToState(v3) {
    if (v3 && v3.meta && v3.meta.uiFullState && v3.meta.uiFullState.school) {
      return migrateState(Object.assign(blank(), v3.meta.uiFullState, {
        id: v3.id || v3.meta.uiFullState.id,
        revision: v3.revision || 1,
        updatedAt: v3.updatedAt || new Date().toISOString()
      }));
    }
    const base = blank();
    base.id = v3.id || uid();
    base.revision = v3.revision || 1;
    base.updatedAt = v3.updatedAt || new Date().toISOString();
    const sc = v3.school || {};
    const bell = (sc.bellSchedule && sc.bellSchedule.full) || {};
    base.school = {
      name: sc.name || 'Yeni Okul',
      year: sc.year || '2026-2027',
      mudur: sc.principal || sc.mudur || '',
      mudurYardimcisi: sc.mudurYardimcisi || sc.vicePrincipal || '',
      myard: Array.isArray(sc.vicePrincipals) ? sc.vicePrincipals.map(x => typeof x === 'string' ? { id: uid(), name: x, gorev: '' } : Object.assign({ id: uid(), name: '', gorev: '' }, x)) : (sc.myard || []),
      donem: sc.term || sc.donem || '1. Dönem',
      donemBas: sc.termStart || sc.donemBas || '',
      donemBit: sc.termEnd || sc.donemBit || '',
      type: SCHOOL_TYPE_FROM_V3[sc.schoolType] || sc.type || 'ilk',
      educationMode: sc.educationMode || 'full_day',
      D: Number(sc.daysPerWeek || sc.D || 5),
      P: Number(sc.periodsPerDay || sc.P || 7),
      start: bell.startTime || sc.start || '08:30',
      morningStart: (sc.bellSchedule && sc.bellSchedule.morning && (sc.bellSchedule.morning.startTime || sc.bellSchedule.morning.start)) || sc.morningStart || '07:30',
      afternoonStart: (sc.bellSchedule && sc.bellSchedule.afternoon && (sc.bellSchedule.afternoon.startTime || sc.bellSchedule.afternoon.start)) || sc.afternoonStart || '13:00',
      len: Number(bell.lessonMinutes || sc.len || 40),
      brk: Number(bell.breakMinutes || sc.brk || 10),
      lunchAfter: Number(bell.lunchAfterPeriod ?? sc.lunchAfter ?? 5),
      lunchLen: Number(bell.lunchMinutes || sc.lunchLen || 40),
      customTimes: Array.isArray(sc.customTimes) ? sc.customTimes : (Array.isArray(sc.customPeriods) ? sc.customPeriods : [])
    };
    if (Array.isArray(v3.buildings) && v3.buildings.length) base.buildings = v3.buildings;
    if (Array.isArray(v3.rooms) && v3.rooms.length) base.rooms = v3.rooms;
    base.classes = (v3.classes || []).filter(c => !c.deletedAt).map(c => ({
      id: c.id || uid(), name: c.name || 'Şube', grade: c.grade != null && c.grade !== '' ? Number(c.grade) : 5,
      shift: c.shift || 'full', studentCount: Number(c.studentCount || 30),
      homeRoomId: c.homeRoomId || '', rehber: c.homeroomTeacherId || c.rehber || '',
      closed: Array.isArray(c.closed) ? c.closed : []
    }));
    const wkMaxBase = schoolWeeklyMax(base);
    base.teachers = (v3.teachers || []).filter(t => !t.deletedAt).map(t => ({
      id: t.id || uid(), name: t.name || 'Öğretmen', short: t.short || '', branch: t.branch || 'Diğer',
      dmin: Number(t.dmin || 0), dmax: Number(t.dmax || base.school.P), cmax: Number(t.cmax || 0), wmax: Number(t.wmax || wkMaxBase),
      wantFreeDays: Math.max(0, Number(t.wantFreeDays || 0)),
      av: Object.assign({}, t.av || {}), extra: Array.isArray(t.extra) ? t.extra : [],
      dutyD: t.dutyD ?? '', dutyP: t.dutyP || '', kulup: t.kulup || ''
    }));
    const subjMap = {};
    for (const [k, v] of Object.entries(v3.subjects || {})) {
      if (Array.isArray(v)) subjMap[k] = v.slice(0, 3);
      else if (v && typeof v === 'object') subjMap[k] = [v.name || k, v.short || EP.autoShort(v.name || k), v.branch || 'Diğer'];
    }
    base.subjects = Object.keys(subjMap).length ? subjMap : JSON.parse(JSON.stringify(EP.LEGACY));
    const cardsSrc = Array.isArray(v3.assignments) ? v3.assignments : (Array.isArray(v3.cards) ? v3.cards : []);
    base.cards = cardsSrc.filter(c => !c.deletedAt).map(c => ({
      id: c.id || uid(), classId: c.classId, subj: c.subjectKey || c.subj, hours: Number(c.hours || 2),
      pattern: c.pattern || patFor(c.hours || 2), teacherId: c.teacherId || '',
      coTeacherId: (Array.isArray(c.coTeacherIds) && c.coTeacherIds[0]) ? c.coTeacherIds[0] : (c.coTeacherId || ''),
      syncGroup: c.parallelGroupId || c.syncGroup || '',
      roomId: c.roomId || '',
      kind: c.kind || (EP.LEG_SEC.has(c.subjectKey || c.subj) ? 'secmeli' : 'zorunlu'),
      bmode: c.bmode, bpats: c.bpats
    }));
    const rules = [];
    for (const r of (v3.constraints || [])) {
      if (r.deletedAt) continue;
      if (r.type === 'subject_diff_days') rules.push({ id: r.id || uid(), type: 'diff', on: r.enabled !== false, level: r.level || 'HARD', weight: r.weight || 1000000 });
      else if (r.type === 'block_no_across_lunch') rules.push({ id: r.id || uid(), type: 'lunch', on: r.enabled !== false, level: r.level || 'HIGH', weight: r.weight || 100 });
      else if (r.type === 'subject_forbid_periods') rules.push({ id: r.id || uid(), type: 'forbid', on: r.enabled !== false, level: r.level || 'HARD', a: r.params?.subjectKey || '', periods: r.params?.periods || [] });
      else if (r.type === 'subject_pair_diff_day') rules.push({ id: r.id || uid(), type: 'pair', on: r.enabled !== false, level: r.level || 'HIGH', a: r.params?.subjectA || '', b: r.params?.subjectB || '' });
      else if (r.type === 'teacher_class_diff_days') rules.push({ id: r.id || uid(), type: 'tc_day', on: r.enabled !== false, level: r.level || 'HIGH', weight: r.weight || 100 });
      else if (r.type === 'teacher_class_no_adjacent') rules.push({ id: r.id || uid(), type: 'tc_gap', on: r.enabled !== false, level: r.level || 'HIGH', weight: r.weight || 100 });
      else if (r.type === 'teacher_class_daily_max_hours') rules.push({ id: r.id || uid(), type: 'tc_max_h', on: r.enabled !== false, level: r.level || 'HIGH', max: Math.max(1, Math.floor(Number(r.params?.maxHours || r.max || 2))), weight: r.weight || 100 });
      else if (r.type === 'heavy_subjects_morning') rules.push({ id: r.id || uid(), type: 'heavy_morning', on: r.enabled !== false, level: r.level || 'PREFERENCE', weight: r.weight || 15 });
    }
    ensureCoreRules(rules);
    base.rules = rules;
    const plSrc = v3.placements || v3.place || {};
    base.place = {};
    for (const [k, p] of Object.entries(plSrc)) {
      if (!p) continue;
      base.place[k] = { d: Number(p.day ?? p.d ?? 0), p: Number(p.period ?? p.p ?? 0), lock: Boolean(p.lock), roomId: p.roomId || '' };
    }
    if (Array.isArray(v3.solutions)) base.solutions = v3.solutions;
    if (base.classes[0]) { base.ui.ent = base.classes[0].id; base.ui.csel = base.classes[0].id; }
    if (base.teachers[0]) base.ui.tsel = base.teachers[0].id;
    return migrateState(base);
  }

  function migrateState(o) {
    if (!o || typeof o !== 'object') return blank();
    if (o.schemaVersion === 3 && Array.isArray(o.assignments) && !Array.isArray(o.cards)) {
      return v3ToState(o);
    }
    const b = blank();
    o = Object.assign(b, o);
    o.school = Object.assign(b.school, o.school || {});
    if (!Array.isArray(o.school.myard)) o.school.myard = [];
    if (!Array.isArray(o.school.customTimes)) o.school.customTimes = [];
    if (o.school.mudurYardimcisi == null) o.school.mudurYardimcisi = '';
    if (!o.school.mudur && o.report && o.report.mudur) o.school.mudur = o.report.mudur;
    if (!Array.isArray(o.savedPlans)) o.savedPlans = [];
    if (!Array.isArray(o.custom)) o.custom = [];
    if (!Array.isArray(o.buildings) || !o.buildings.length) o.buildings = b.buildings;
    if (!Array.isArray(o.rooms)) o.rooms = b.rooms;
    if (!Array.isArray(o.solutions)) o.solutions = [];
    if (o.blk && o.subjects) {
      for (const k of Object.keys(o.blk)) {
        const [a, h] = k.split('|');
        if (o.subjects[a]) {
          const nk = o.subjects[a][0] + '|' + h;
          if (!o.blk[nk]) o.blk[nk] = o.blk[k];
          delete o.blk[k];
        }
      }
    }
    if (!o.subjects || !Object.keys(o.subjects).length) o.subjects = JSON.parse(JSON.stringify(EP.LEGACY));
    if (o.school.type === undefined) o.school.type = 'ilk';
    for (const c of o.cards || []) {
      if (!c.kind) c.kind = EP.LEG_SEC.has(c.subj) ? 'secmeli' : 'zorunlu';
      if (c.bmode === 'auto') c.bpats = ensure2(c.bpats, +c.hours);
      else if (!c.bmode && c.pattern && patSum(c.pattern) === +c.hours && c.pattern !== autoDefault(+c.hours)[0]) {
        c.bmode = 'fixed'; c.bpats = [c.pattern];
      }
    }
    const wkMaxMig = schoolWeeklyMax(o);
    for (const t of o.teachers || []) {
      if (!Array.isArray(t.extra)) t.extra = [];
      if (!t.av) t.av = {};
      if (!t.role) t.role = 'ogretmen';
      if (t.dutyExempt == null) t.dutyExempt = t.role !== 'ogretmen';
      if (t.dmax == null) t.dmax = +o.school.P || 7;
      if (t.cmax == null) t.cmax = 0;
      if (t.wmax == null) t.wmax = wkMaxMig;
      if (t.wantFreeDays == null) t.wantFreeDays = 0;
    }
    if (!Array.isArray(o.customClubs)) o.customClubs = [];
    for (const c of o.classes || []) {
      if (!Array.isArray(c.closed)) c.closed = [];
      if (!c.shift) c.shift = 'full';
      if (!c.studentCount) c.studentCount = 30;
    }
    for (const k in o.blk || {}) {
      const bk = o.blk[k];
      if (bk && bk.mode === 'auto') bk.pats = ensure2(bk.pats, +k.split('|')[1]);
    }
    if (!o.report) o.report = { paper: 'A4' };
    if (!o.duty) o.duty = { places: ['Bahçe', 'Koridor'], admin: {}, strategy: 'min_lessons', avoidZeroDay: true, reassignClosedDay: true, closedDates: [], month: '', monthlyMode: 'rotate', monthly: {} };
    else o.duty = Object.assign({ places: ['Bahçe', 'Koridor'], admin: {}, strategy: 'min_lessons', avoidZeroDay: true, reassignClosedDay: true, closedDates: [], month: '', monthlyMode: 'rotate', monthly: {} }, o.duty);
    if (!Array.isArray(o.rules)) o.rules = b.rules;
    ensureCoreRules(o.rules);
    if (Array.isArray(o.altPlans)) {
      for (const ap of o.altPlans) {
        if (ap && ap.cfg && Array.isArray(ap.cfg.rules)) ensureCoreRules(ap.cfg.rules);
      }
    }
    o.ui = Object.assign(b.ui, o.ui || {});
    if (!o.id) o.id = uid();
    return o;
  }

  const HEAVY_RE = /matematik|türkçe|türk dili|edebiyat|fen bilimleri|fizik|kimya|biyoloji|ingilizce|yabancı dil|tarih|inkılap|coğrafya|sosyal bilgiler/i;
  const NON_HEAVY_RE = /rehberlik|beden eğitimi|görsel sanat|müzik|resim|spor|kulüp|oyun/i;
  function isHeavySubjectKey(S, k) {
    const arr = (S.subjects || {})[k];
    if (!arr) return false;
    const nm = Array.isArray(arr) ? arr[0] : (arr.name || k);
    const br = Array.isArray(arr) ? arr[2] : (arr.branch || '');
    const txt = `${nm} ${br}`;
    if (NON_HEAVY_RE.test(txt)) return false;
    return HEAVY_RE.test(txt);
  }
  function heavySubjectKeys(S) {
    return Object.keys(S.subjects || {}).filter(k => isHeavySubjectKey(S, k));
  }

  function defaultRuleLevel(type) {
    if (type === 'heavy_morning') return 'PREFERENCE';
    return (type === 'lunch' || type === 'pair' || type === 'tc_day' || type === 'tc_gap' || type === 'tc_max_h') ? 'HIGH' : 'HARD';
  }
  function isRuleHard(r) {
    return Boolean(r && r.on && (r.level || defaultRuleLevel(r.type)) === 'HARD');
  }
  function ensureCoreRules(rules) {
    if (!Array.isArray(rules)) return rules;
    if (!rules.some(r => r.type === 'diff')) rules.unshift({ id: uid(), type: 'diff', on: true, level: 'HARD', weight: 1000000 });
    if (!rules.some(r => r.type === 'lunch')) rules.push({ id: uid(), type: 'lunch', on: true, level: 'HIGH', weight: 100 });
    if (!rules.some(r => r.type === 'tc_day')) rules.push({ id: uid(), type: 'tc_day', on: true, level: 'HIGH', weight: 100 });
    if (!rules.some(r => r.type === 'tc_gap')) rules.push({ id: uid(), type: 'tc_gap', on: true, level: 'HIGH', weight: 100 });
    const tcMaxEx = rules.find(r => r.type === 'tc_max_h');
    if (!tcMaxEx) {
      const gapIdx = rules.findIndex(r => r.type === 'tc_gap');
      const entry = { id: uid(), type: 'tc_max_h', on: true, level: 'HIGH', max: 2, weight: 100 };
      if (gapIdx >= 0) rules.splice(gapIdx + 1, 0, entry);
      else rules.push(entry);
    } else if (!(+tcMaxEx.max >= 1)) {
      tcMaxEx.max = 2;
    }
    if (!rules.some(r => r.type === 'heavy_morning')) rules.push({ id: uid(), type: 'heavy_morning', on: true, level: 'PREFERENCE', weight: 15 });
    return rules;
  }

  /* ---------- 6 Gerçek Motor İçin v3 Proje Dönüştürücü ---------- */
  function stateToV3Project(S, options) {
    const opt = options || {};
    const D = Number(S.school.D || 5);
    const P = Number(S.school.P || 7);
    const subjectsV3 = {};
    for (const [k, arr] of Object.entries(S.subjects || {})) {
      subjectsV3[k] = {
        key: k,
        name: Array.isArray(arr) ? arr[0] : (arr.name || k),
        short: Array.isArray(arr) ? arr[1] : (arr.short || k),
        branch: Array.isArray(arr) ? arr[2] : (arr.branch || 'Diğer'),
        forbidAcrossLunch: (S.rules || []).some(r => r.type === 'lunch' && r.on)
      };
    }

    const lvlWeight = lvl => lvl === 'HARD' ? 1000000 : lvl === 'HIGH' ? 200 : lvl === 'PREFERENCE' ? 45 : 90;
    const constraintsV3 = [];
    for (const r of (S.rules || [])) {
      if (!r.on) continue;
      const lvl = r.level || defaultRuleLevel(r.type);
      if (r.type === 'diff') {
        constraintsV3.push({ id: r.id, type: 'subject_diff_days', level: lvl, weight: lvlWeight(lvl), enabled: true, params: {} });
      } else if (r.type === 'lunch') {
        constraintsV3.push({ id: r.id, type: 'block_no_across_lunch', level: lvl, weight: lvlWeight(lvl), enabled: true, params: { lunchAfterPeriod: Number(S.school.lunchAfter || 0) } });
      } else if (r.type === 'forbid' && r.a) {
        constraintsV3.push({ id: r.id, type: 'subject_forbid_periods', level: lvl, weight: lvlWeight(lvl), enabled: true, params: { subjectKey: r.a, periods: (r.periods || []).map(Number) } });
      } else if (r.type === 'pair' && r.a && r.b) {
        constraintsV3.push({ id: r.id, type: 'subject_pair_diff_day', level: lvl, weight: lvlWeight(lvl), enabled: true, params: { subjectA: r.a, subjectB: r.b } });
      } else if (r.type === 'tc_day') {
        constraintsV3.push({ id: r.id, type: 'teacher_class_diff_days', level: lvl, weight: lvlWeight(lvl), enabled: true, params: {} });
      } else if (r.type === 'tc_gap') {
        constraintsV3.push({ id: r.id, type: 'teacher_class_no_adjacent', level: lvl, weight: lvlWeight(lvl), enabled: true, params: {} });
      } else if (r.type === 'tc_max_h') {
        const maxH = Math.max(1, Math.floor(Number(r.max || 2)));
        constraintsV3.push({ id: r.id, type: 'teacher_class_daily_max_hours', level: lvl, weight: lvlWeight(lvl), enabled: true, params: { maxHours: maxH } });
      } else if (r.type === 'heavy_morning' && P >= 5) {
        const hKeys = heavySubjectKeys(S);
        if (hKeys.length > 0) {
          constraintsV3.push({ id: r.id, type: 'heavy_subjects_morning', level: lvl, weight: lvlWeight(lvl), enabled: true, params: { subjectKeys: hKeys, lateStartPeriod: Math.max(1, P - 2) } });
        }
      }
    }

    const placementsV3 = {};
    const lockedCardIds = new Set();
    const keepUnplacedMode = opt.mode === 'fill';
    for (const [bid, pl] of Object.entries(S.place || {})) {
      if (!pl || pl.d >= D || pl.p >= P) continue;
      const isLocked = Boolean(pl.lock) || keepUnplacedMode;
      if (isLocked) lockedCardIds.add(bid.split(':')[0]);
      if (isLocked || opt.useHints !== false) {
        placementsV3[bid] = {
          day: Number(pl.d),
          period: Number(pl.p),
          lock: isLocked,
          roomId: pl.roomId || null
        };
      }
    }

    const diffHard = constraintsV3.some(x => x.type === 'subject_diff_days' && x.level === 'HARD');
    const tcMaxHardRuleV3 = constraintsV3.find(x => x.type === 'teacher_class_daily_max_hours' && x.level === 'HARD');
    const tcMaxHardVal = tcMaxHardRuleV3 ? Math.max(1, Number(tcMaxHardRuleV3.params?.maxHours || 2)) : 0;
    const tOpenDaysMap = new Map((S.teachers || []).map(t => [t.id, openOf(S, t).per.filter(v => v > 0).length]));
    const cOpenDaysMap = new Map((S.classes || []).map(cl => [cl.id, classOpen(S, cl).per.filter(v => v > 0).length]));
    const preChosenPatterns = {};

    const cleanUiState = sanitizeExportProject(S);
    return {
      schemaVersion: 3,
      appVersion: '2.9.13',
      id: S.id || uid(),
      revision: Number(S.revision || 1),
      updatedAt: new Date().toISOString(),
      school: {
        name: S.school.name || 'Okul',
        year: S.school.year || '2026-2027',
        term: S.school.donem || '1. Dönem',
        termStart: S.school.donemBas || '',
        termEnd: S.school.donemBit || '',
        schoolType: SCHOOL_TYPE_TO_V3[S.school.type] || 'ortaokul',
        educationMode: S.school.educationMode || 'full_day',
        daysPerWeek: D,
        periodsPerDay: P,
        principal: S.school.mudur || '',
        mudurYardimcisi: S.school.mudurYardimcisi || '',
        vicePrincipals: (S.school.myard || []).map(m => ({ id: m.id, name: m.name, gorev: m.gorev || '' })),
        customTimes: Array.isArray(S.school.customTimes) ? S.school.customTimes : [],
        bellSchedule: {
          full: {
            startTime: S.school.start || '08:30',
            lessonMinutes: Number(S.school.len || 40),
            breakMinutes: Number(S.school.brk || 10),
            lunchAfterPeriod: Number(S.school.lunchAfter || 0),
            lunchMinutes: Number(S.school.lunchLen || 40)
          },
          morning: {
            startTime: S.school.morningStart || '07:30',
            lessonMinutes: Number(S.school.len || 40),
            breakMinutes: Number(S.school.brk || 10),
            lunchAfterPeriod: 0,
            lunchMinutes: 0
          },
          afternoon: {
            startTime: S.school.afternoonStart || '13:00',
            lessonMinutes: Number(S.school.len || 40),
            breakMinutes: Number(S.school.brk || 10),
            lunchAfterPeriod: 0,
            lunchMinutes: 0
          }
        }
      },
      buildings: (S.buildings || []).map(b => ({ id: b.id, name: b.name, code: b.code || '', transitionPeriods: b.transitionPeriods || {} })),
      rooms: (S.rooms || []).map(r => ({ id: r.id, name: r.name, type: r.type || 'classroom', buildingId: r.buildingId || null, capacity: Number(r.capacity || 30), closed: r.closed || [] })),
      teachers: (() => {
        const v3FreeCtx = buildFreeDayContext(S);
        return (S.teachers || []).map(t => {
          const exempt = typeof EP.isDutyExempt === 'function' ? EP.isDutyExempt(S, t) : Boolean(t.dutyExempt);
          const dObj = (!exempt && typeof EP.dutyOf === 'function') ? EP.dutyOf(t) : null;
          const ddRaw = dObj ? dObj.d : (t.dutyD != null && t.dutyD !== '' ? Number(t.dutyD) : (t.dutyDay != null && t.dutyDay !== '' ? Number(t.dutyDay) : -1));
          const dutyDay = (!exempt && Number.isInteger(ddRaw) && ddRaw >= 0 && ddRaw < D) ? ddRaw : null;
          const rawWant = Math.max(0, Math.min(D - 1, Number(t.wantFreeDays || 0)));
          const mf = rawWant > 0 ? teacherMaxFreeDays(S, t, v3FreeCtx) : null;
          const safeWant = rawWant > 0 && mf ? (mf.fitsCurrent ? Math.min(rawWant, mf.maxTotalFree) : 0) : rawWant;
          return {
            id: t.id, name: t.name, short: t.short || '', branch: t.branch || 'Diğer',
            dmin: Number(t.dmin || 0), dmax: Math.max(1, Math.min(P, Number(t.dmax || P))),
            wmin: Number(t.wmin || 0), wmax: Number(t.wmax || D * P), cmax: Number(t.cmax || 0),
            maxDailyGaps: t.maxDailyGaps ?? null,
            maxWeeklyGaps: t.maxWeeklyGaps ?? null,
            maxDailyBuildingChanges: t.maxDailyBuildingChanges ?? null,
            maxWeeklyBuildingChanges: t.maxWeeklyBuildingChanges ?? null,
            avoidDays: t.avoidDays || [],
            dutyDay,
            wantFreeDays: safeWant,
            compactDays: Boolean(t.compactDays),
            av: t.av || {}, extra: t.extra || []
          };
        });
      })(),
      classes: (S.classes || []).map(c => ({
        id: c.id, name: c.name, grade: c.grade != null && c.grade !== '' ? Number(c.grade) : 5, shift: c.shift || 'full',
        studentCount: Number(c.studentCount || 30), homeRoomId: c.homeRoomId || null,
        homeroomTeacherId: c.rehber || null, dmin: Number(c.dmin || 0), dmax: Number(c.dmax || P),
        maxDailyGaps: c.maxDailyGaps ?? 0, maxWeeklyGaps: c.maxWeeklyGaps ?? 0, closed: c.closed || []
      })),
      subjects: subjectsV3,
      assignments: (S.cards || []).map(c => {
        const eff = effCfg(S, c);
        let candPats = Array.isArray(c.candidatePatterns) && c.candidatePatterns.length > 0
          ? c.candidatePatterns.map(String)
          : (eff.mode === 'auto' ? eff.pats.slice() : []);
        if (tcMaxHardVal > 0 && (c.teacherId || c.coTeacherId) && candPats.length > 1 && !lockedCardIds.has(c.id)) {
          const fitMax = candPats.filter(p => p.split('+').every(x => (+x || 0) <= tcMaxHardVal));
          if (fitMax.length > 0) candPats = fitMax;
        }
        let activePat = c.pattern || candPats[0] || ((eff.own || !eff.def) ? eff.pats[0] : patFor(c.hours || 1));
        if (candPats.length > 0 && !candPats.includes(activePat)) {
          activePat = candPats[0];
          if (!lockedCardIds.has(c.id)) preChosenPatterns[c.id] = activePat;
        }
        if (candPats.length > 1 && !lockedCardIds.has(c.id) && diffHard) {
          let maxAllowedDays = cOpenDaysMap.has(c.classId) ? cOpenDaysMap.get(c.classId) : D;
          if (c.teacherId && tOpenDaysMap.has(c.teacherId)) maxAllowedDays = Math.min(maxAllowedDays, tOpenDaysMap.get(c.teacherId));
          if (c.coTeacherId && tOpenDaysMap.has(c.coTeacherId)) maxAllowedDays = Math.min(maxAllowedDays, tOpenDaysMap.get(c.coTeacherId));
          const curBlkCnt = activePat.split('+').length;
          if (curBlkCnt <= D && curBlkCnt > maxAllowedDays) {
            const fitPat = candPats.find(p => p.split('+').length <= maxAllowedDays);
            if (fitPat && fitPat !== activePat) {
              activePat = fitPat;
              preChosenPatterns[c.id] = fitPat;
            }
          }
        }
        const out = {
          id: c.id, classId: c.classId, subjectKey: c.subj, hours: Number(c.hours || 1),
          pattern: activePat, teacherId: c.teacherId || null,
          coTeacherIds: (c.coTeacherId && c.coTeacherId !== c.teacherId) ? [c.coTeacherId] : [],
          parallelGroupId: (c.syncGroup && String(c.syncGroup).trim()) ? String(c.syncGroup).trim() : null,
          roomId: c.roomId || null, kind: c.kind || 'zorunlu'
        };
        if (candPats.length > 1) out.candidatePatterns = candPats;
        return out;
      }),
      constraints: constraintsV3,
      placements: placementsV3,
      ui: {
        timeSeconds: Number(S.ui?.time) > 0 ? Number(S.ui.time) : 180,
        prio: S.ui?.prio || 'gaps_max',
        autoFreeDays: Boolean(S.ui?.autoFreeDays),
        solverMode: S.ui?.solverMode || 'smart'
      },
      meta: { uiFullState: cleanUiState, preChosenPatterns }
    };
  }

  function applyV3SolutionToState(S, bestResult, preserveLocks, v3Proj) {
    if (!bestResult || !bestResult.placements) return 0;
    const chosenMap = Object.assign(
      {},
      (v3Proj && v3Proj.meta && v3Proj.meta.preChosenPatterns) || {},
      bestResult.chosenPatterns || {}
    );
    for (const [cid, patStr] of Object.entries(chosenMap)) {
      const cd = (S.cards || []).find(x => x.id === cid);
      if (cd && patStr) cd.pattern = String(patStr);
    }
    const oldLocks = {};
    if (preserveLocks !== false) {
      for (const [k, v] of Object.entries(S.place || {})) if (v && v.lock) oldLocks[k] = true;
    }
    const nextPlace = {};
    let count = 0;
    for (const [bid, pl] of Object.entries(bestResult.placements)) {
      if (!pl || pl.day == null || pl.period == null) continue;
      nextPlace[bid] = {
        d: Number(pl.day),
        p: Number(pl.period),
        lock: Boolean(oldLocks[bid] || pl.lock),
        roomId: pl.roomId || ''
      };
      count++;
    }
    S.place = nextPlace;
    S.lastSolvedHash = scheduleInputHash(S);
    S.lastSolvedAt = new Date().toISOString();
    S.pendingChangeMenus = [];
    S.dismissedChangeHash = '';
    return count;
  }

  function sanitizeExportProject(S) {
    const forbidden = /password|token|secret|apikey|api_key|session|cookie|authHeader|refreshToken/i;
    const walk = v => {
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === 'object') {
        const out = {};
        for (const [k, val] of Object.entries(v)) {
          if (forbidden.test(k)) continue;
          if (k === 'meta' && val && val.uiFullState) continue;
          out[k] = walk(val);
        }
        return out;
      }
      return v;
    };
    return walk(S);
  }

  /* ---------- Ders / Blok / Müfredat Yardımcıları ---------- */
  function typeOf(S) { return EP.TYPES[S.school.type] || null; }
  function gIdx(T, g) { return T ? T.grades.indexOf(+g) : -1; }
  function zFor(S, T, g) {
    const i = gIdx(T, g); if (i < 0) return [];
    return T.z.filter(r => r[1][i] > 0).map(r => ({ name: r[0], hours: r[1][i] }))
      .concat((S.custom || []).filter(x => x.kind === 'zorunlu' && +x.hrs[g] > 0).map(x => ({ name: x.name, hours: +x.hrs[g] })));
  }
  function poolFor(S, T, g) {
    if (!T) return [];
    const i = T.poolGrades.indexOf(+g);
    return (i < 0 ? [] : T.pool).map(r => {
      const o = (r[3].split('|')[i] || '').split('/').filter(Boolean).map(Number);
      return { name: r[0], grp: r[1], times: r[2], opts: o };
    }).filter(x => x.opts.length)
      .concat((S.custom || []).filter(x => x.kind === 'secmeli' && hrsList(x.hrs[g]).length).map(x => ({ name: x.name, grp: 'OZEL', times: x.times || 1, opts: hrsList(x.hrs[g]) })));
  }
  function secLimit(T, g) { const i = gIdx(T, g); return i < 0 ? 0 : T.sec[i]; }
  function targetOf(T, g) { const i = gIdx(T, g); return i < 0 ? 0 : T.total[i]; }

  function findSubj(S, name, so) { return Object.keys(S.subjects).find(k => S.subjects[k][0] === name && k.endsWith('_SO') === so); }
  function ensureSubj(S, name, grade) {
    const g = Number(grade), so = g >= 1 && g <= 4 && EP.SO_SET.has(name);
    const ex = findSubj(S, name, so); if (ex) return ex;
    const key = EP.trSlug(name) + (so ? '_SO' : '');
    if (!S.subjects[key]) {
      let sh = EP.autoShort(name);
      if (!so && !EP.SHORTS[name]) {
        const used = new Set(Object.values(S.subjects).map(v => v[1]));
        let k = 2, b = sh;
        while (used.has(sh)) sh = b + (k++);
      }
      S.subjects[key] = [name, sh, EP.branchOf(name, grade, S.school.type)];
    }
    return key;
  }

  const SN = (S, k) => (S.subjects[k] ? S.subjects[k][0] : '(silinmiş ders)');
  const SS = (S, k) => (S.subjects[k] ? S.subjects[k][1] : '?');
  const SB = (S, k) => (S.subjects[k] ? S.subjects[k][2] : '');
  const nameOf = (S, k) => (S.subjects[k] ? S.subjects[k][0] : k);
  const blkKey = (S, subj, h) => nameOf(S, subj) + '|' + h;

  function blkCfgN(S, name, h) {
    const b = (S.blk || {})[name + '|' + h];
    return b && b.pats && b.pats.length ? { mode: b.mode, pats: b.pats } : { mode: S.blkMode || 'fixed', pats: autoDefault(h), def: true };
  }
  function blkCfg(S, subj, h) { return blkCfgN(S, nameOf(S, subj), h); }
  function effCfg(S, c) {
    const h = +c.hours || 1;
    if (c.bmode) {
      const ps = (c.bpats || []).filter(p => patSum(p) === h);
      return { mode: c.bmode, pats: ps.length ? ps : (c.bmode === 'auto' ? blkCfg(S, c.subj, h).pats : autoDefault(h)), own: true };
    }
    return Object.assign({ own: false }, blkCfg(S, c.subj, h));
  }
  function effPats(S, c) { const e = effCfg(S, c); return e.mode === 'auto' ? e.pats : [e.pats[0]]; }
  function dropPlace(S, cid) { for (const k in S.place) if (k.split(':')[0] === cid) delete S.place[k]; }
  function syncPattern(S, c) { const ps = effPats(S, c); if (!ps.includes(c.pattern)) { c.pattern = ps[0]; dropPlace(S, c.id); return true; } return false; }
  function syncAll(S, f) { let n = 0; for (const c of S.cards) if (!f || f(c)) if (syncPattern(S, c)) n++; return n; }

  /* ---------- Model, Yerleşim ve Ön Kontrol ---------- */
  function autoTimesForStart(S, startOverride, skipLunch) {
    const s = S.school, x = (startOverride || s.start || '08:30').split(':').map(Number);
    let t = (x[0] || 8) * 60 + (x[1] || 0);
    const f = v => String(Math.floor(v / 60) % 24).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'), out = [];
    for (let p = 0; p < +s.P; p++) {
      const a = t, b = t + (+s.len || 40);
      out.push({ start: f(a), end: f(b) });
      t = b + ((!skipLunch && (p + 1) === (+s.lunchAfter)) ? (+s.lunchLen || 40) : (+s.brk || 10));
    }
    return out;
  }

  function autoTimes(S) {
    return autoTimesForStart(S, S.school && S.school.start, false);
  }

  function times(S, shift) {
    if (S.school && S.school.educationMode === 'dual_shift' && (shift === 'morning' || shift === 'afternoon')) {
      const st = shift === 'morning' ? (S.school.morningStart || '07:30') : (S.school.afternoonStart || '13:00');
      return autoTimesForStart(S, st, true).map(b => b.start + '–' + b.end);
    }
    const base = autoTimes(S);
    const ct = Array.isArray(S.school && S.school.customTimes) ? S.school.customTimes : [];
    return base.map((b, p) => {
      const c = ct[p];
      const st = (c && c.start) ? c.start : b.start;
      const en = (c && c.end) ? c.end : b.end;
      return st + '–' + en;
    });
  }

  const cardMap = S => new Map(S.cards.map(c => [c.id, c]));
  const tName = t => (t ? t.name : 'Öğretmen yok');
  const tShort = t => (t ? (t.short || t.name.split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase()) : '—');
  const cName = (S, id) => { const c = S.classes.find(x => x.id === id); return c ? c.name : '?'; };
  function loads(S) {
    const L = {};
    for (const c of S.cards) {
      const h = +c.hours || 0;
      if (c.teacherId) L[c.teacherId] = (L[c.teacherId] || 0) + h;
      if (c.coTeacherId && c.coTeacherId !== c.teacherId) L[c.coTeacherId] = (L[c.coTeacherId] || 0) + h;
    }
    return L;
  }
  function openOf(S, t) {
    const D = +S.school.D, P = +S.school.P, dm = Math.min(P, +t.dmax || P);
    let tot = 0; const per = [];
    for (let d = 0; d < D; d++) {
      let o = 0; for (let p = 0; p < P; p++) if ((t.av || {})[d + '-' + p] !== 1) o++;
      per.push(Math.min(o, dm)); tot += Math.min(o, dm);
    }
    return { tot, per };
  }
  function classHours(S, id) { return S.cards.filter(c => c.classId === id).reduce((a, c) => a + (+c.hours || 0), 0); }
  function classOpen(S, c) {
    const D = +S.school.D, P = +S.school.P, cl = new Set(c.closed || []);
    const per = []; let tot = 0;
    for (let d = 0; d < D; d++) { let o = 0; for (let p = 0; p < P; p++) if (!cl.has(d + '-' + p)) o++; per.push(o); tot += o; }
    return { tot, per };
  }

  function buildModel(S) {
    const SK = Object.keys(S.subjects || {});
    const D = +S.school.D, P = +S.school.P, N = D * P;
    const ci = new Map(S.classes.map((c, i) => [c.id, i])), ti = new Map(S.teachers.map((t, i) => [t.id, i]));
    const classes = S.classes.map(c => {
      const a = new Uint8Array(N);
      for (const k of c.closed || []) { const x = k.split('-').map(Number); if (x[0] < D && x[1] < P) a[x[0] * P + x[1]] = 1; }
      return a;
    });
    const teachers = S.teachers.map(t => {
      const a = new Int8Array(N);
      for (const k in t.av || {}) { const x = k.split('-').map(Number); if (x[0] < D && x[1] < P) a[x[0] * P + x[1]] = t.av[k]; }
      return { av: a, dmax: Math.max(1, Math.min(P, +t.dmax || P)), cmax: +t.cmax || 0, wantFreeDays: Math.max(0, Math.min(D - 1, Number(t.wantFreeDays || 0))) };
    });
    const cards = []; let nL = 0;
    for (const cd of S.cards) {
      if (!ci.has(cd.classId)) continue;
      const l = nL++;
      const pats = effPats(S, cd).map(p => parsePat(p, cd.hours));
      let ch = pats.findIndex(p => p.join('+') === cd.pattern);
      if (ch < 0) { pats.unshift(parsePat(cd.pattern, cd.hours)); ch = 0; }
      cards.push({ id: cd.id, c: ci.get(cd.classId), t: ti.has(cd.teacherId) ? ti.get(cd.teacherId) : -1, l, sj: SK.indexOf(cd.subj), pats, ch });
    }
    const ex = EP.CX.expand({ P, cards }, cards.map(c => c.ch));
    const rules = { diff: false, diffSoft: 0, noLunch: false, noLunchSoft: 0, forbid: {}, pairs: [], tcDayHard: false, tcDaySoft: 0, tcGapHard: false, tcGapSoft: 0, tcMaxHard: 0, tcMaxSoft: 0, tcMaxLim: 0, heavySoft: 0, heavyLate: Math.max(1, P - 2), heavySjSet: null };
    const softLvlW = (lv, hi, nm, pr) => lv === 'HIGH' ? hi : lv === 'PREFERENCE' ? pr : nm;
    for (const r of S.rules || []) {
      if (!r.on) continue;
      const lv = r.level || defaultRuleLevel(r.type);
      if (r.type === 'diff') {
        if (lv === 'HARD') rules.diff = true;
        else rules.diffSoft = Math.max(rules.diffSoft, softLvlW(lv, 28, 14, 6));
      }
      if (r.type === 'lunch') {
        if (lv === 'HARD') rules.noLunch = true;
        else rules.noLunchSoft = Math.max(rules.noLunchSoft, softLvlW(lv, 22, 11, 5));
      }
      if (r.type === 'forbid' && lv === 'HARD') { const j = SK.indexOf(r.a); if (j >= 0) (rules.forbid[j] = rules.forbid[j] || []).push(...(r.periods || []).map(Number)); }
      if (r.type === 'pair' && lv === 'HARD') rules.pairs.push([SK.indexOf(r.a), SK.indexOf(r.b)]);
      if (r.type === 'tc_day') {
        if (lv === 'HARD') rules.tcDayHard = true;
        else rules.tcDaySoft = Math.max(rules.tcDaySoft, softLvlW(lv, 26, 13, 5));
      }
      if (r.type === 'tc_gap') {
        if (lv === 'HARD') rules.tcGapHard = true;
        else rules.tcGapSoft = Math.max(rules.tcGapSoft, softLvlW(lv, 36, 18, 7));
      }
      if (r.type === 'tc_max_h') {
        const mh = Math.max(1, Math.floor(Number(r.max || 2)));
        if (lv === 'HARD') rules.tcMaxHard = rules.tcMaxHard > 0 ? Math.min(rules.tcMaxHard, mh) : mh;
        else {
          rules.tcMaxLim = rules.tcMaxLim > 0 ? Math.min(rules.tcMaxLim, mh) : mh;
          rules.tcMaxSoft = Math.max(rules.tcMaxSoft, softLvlW(lv, 30, 15, 6));
        }
      }
      if (r.type === 'heavy_morning' && P >= 5) {
        const sjMask = new Uint8Array(Math.max(1, SK.length));
        let anyH = false;
        SK.forEach((k, idx) => { if (isHeavySubjectKey(S, k)) { sjMask[idx] = 1; anyH = true; } });
        if (anyH) {
          rules.heavySjSet = sjMask;
          if (lv === 'HARD') {
            SK.forEach((k, idx) => {
              if (!sjMask[idx]) return;
              for (let lp = Math.max(1, P - 2); lp < P; lp++) (rules.forbid[idx] = rules.forbid[idx] || []).push(lp);
            });
          } else {
            rules.heavySoft = Math.max(rules.heavySoft, softLvlW(lv, 12, 6, 2.5));
          }
        }
      }
    }
    return { D, P, lunchAfter: Number(S.school.lunchAfter || 0), classes, teachers, blocks: ex.blocks, bid: ex.bid, cards, nL, nSj: Math.max(1, SK.length), rules };
  }

  function placedCore(S) {
    const m = buildModel(S), c = EP.CORE().make(m), bad = [];
    m.bid.forEach((id, i) => {
      const pl = S.place[id]; if (!pl) return;
      const b = m.blocks[i];
      if (pl.d >= m.D || pl.p + b.len > m.P) { bad.push(id); return; }
      const s = pl.d * m.P + pl.p;
      if (c.valid(i, s)) c.place(i, s); else bad.push(id);
    });
    return { m, c, bad };
  }

  function occ(S) {
    const m = buildModel(S), cm = cardMap(S), cG = {}, tG = {}, rG = {}, un = [];
    m.bid.forEach((id, i) => {
      const b = m.blocks[i], pl = S.place[id], card = cm.get(id.split(':')[0]);
      if (!pl || pl.d >= m.D || pl.p + b.len > m.P) { un.push(i); return; }
      const rid = pl.roomId || (card && card.roomId) || '';
      for (let k = 0; k < b.len; k++) {
        const key = pl.d + '-' + (pl.p + k), cell = { id, i, card, k, len: b.len, lock: !!pl.lock, roomId: rid };
        const cid = S.classes[b.c].id;
        (cG[cid] = cG[cid] || {})[key] = cell;
        if (b.t >= 0) { const tid = S.teachers[b.t].id; (tG[tid] = tG[tid] || {})[key] = cell; }
        if (card && card.coTeacherId && card.coTeacherId !== card.teacherId) {
          (tG[card.coTeacherId] = tG[card.coTeacherId] || {})[key] = cell;
        }
        if (rid) { (rG[rid] = rG[rid] || {})[key] = cell; }
      }
    });
    return { m, cG, tG, rG, un };
  }

  /* ---------- Öğretmen Atama, TTKB 9 Sayılı Karar, Branş Dışı & Sınıf Başına Sınır ---------- */
  const SCOPE = { dis: 'branş dışı', brans: 'branş / TTKB aylık karşılığı', all: 'branş ve branş dışı (toplam)' };
  const inScope = (scope, m) => (scope === 'all' ? true : scope === 'dis' ? (m === 'ek' || m === 'dis' || m === 'ttkb_cert') : (m === 'brans' || m === 'ttkb'));
  const _ttkbCheckCache = new Map();
  function ttkbInfoFor(S, t, subjKey) {
    if (!t || !subjKey || typeof EP.ttkbCheckCourse !== 'function') return { eligible: false, kind: 'outside', reason: '', suggestedAreas: [] };
    const br = t.branch || '', cNameStr = SN(S, subjKey), cBrStr = SB(S, subjKey);
    const ck = `${br}\u0001${cNameStr}\u0001${cBrStr}`;
    let hit = _ttkbCheckCache.get(ck);
    if (!hit) {
      hit = EP.ttkbCheckCourse(br, cNameStr, cBrStr);
      if (_ttkbCheckCache.size > 4096) _ttkbCheckCache.clear();
      _ttkbCheckCache.set(ck, hit);
    }
    return hit;
  }
  function modeFor(S, t, card) {
    const br = SB(S, card.subj);
    if (br === EP.REHB) return 'rehber';
    if (t.branch === br) return 'brans';
    const ti = ttkbInfoFor(S, t, card.subj);
    if (ti.eligible) {
      if (ti.kind === 'direct') return 'brans';
      if (ti.kind === 'ttkb' || ti.kind === 'all_any') return 'ttkb';
      if (ti.kind === 'all_cert') return 'ttkb_cert';
    }
    return (t.extra || []).includes(card.subj) ? 'ek' : 'dis';
  }
  function tMode(S, card) { const t = S.teachers.find(x => x.id === card.teacherId); return t ? modeFor(S, t, card) : ''; }
  function tcRulesFor(S, t) { return (S.rules || []).filter(r => r.type === 'tclass' && r.on && (r.who === 'all' || (r.ids || []).includes(t.id))); }
  function tcHours(S, t, classId, scope, excl) {
    return S.cards.filter(c => c.teacherId === t.id && c.classId === classId && c.id !== excl && inScope(scope, modeFor(S, t, c))).reduce((a, c) => a + (+c.hours || 0), 0);
  }
  function tcViolation(S, t, card) {
    const m = modeFor(S, t, card);
    for (const r of tcRulesFor(S, t)) {
      if (!inScope(r.scope, m)) continue;
      const h = tcHours(S, t, card.classId, r.scope, card.id) + (+card.hours || 0);
      if (h > r.max) return { r, h };
    }
    return null;
  }
  function tcAll(S) {
    const out = [];
    for (const c of S.cards) {
      const t = S.teachers.find(x => x.id === c.teacherId); if (!t) continue;
      const v = tcViolation(S, t, c); if (v) out.push({ c, t, v });
    }
    return out;
  }

  function rehberOf(S, c) {
    const rc = S.cards.find(x => x.classId === c.id && SB(S, x.subj) === EP.REHB && x.teacherId && S.teachers.some(t => t.id === x.teacherId));
    if (rc) return rc.teacherId;
    return c.rehber && S.teachers.some(t => t.id === c.rehber) ? c.rehber : '';
  }

  function clsStat(S, c) {
    const T = typeOf(S), cards = S.cards.filter(x => x.classId === c.id);
    const sum = k => cards.filter(x => (x.kind || 'zorunlu') === k).reduce((a, x) => a + (+x.hours || 0), 0);
    return {
      z: sum('zorunlu'), s: sum('secmeli'), e: sum('ek'),
      tot: cards.reduce((a, x) => a + (+x.hours || 0), 0),
      lim: secLimit(T, c.grade), tg: targetOf(T, c.grade),
      noT: cards.filter(x => !x.teacherId).length,
      dis: cards.filter(x => tMode(S, x) === 'dis').length
    };
  }

  function pickTeacher(S, card, L, mode) {
    mode = mode || S.ui.amode;
    if (mode === 'off') return null;
    const br = SB(S, card.subj), h = +card.hours || 0, wkMax = schoolWeeklyMax(S);
    const cap = t => Math.min(+t.wmax || wkMax, openOf(S, t).tot) - (L[t.id] || 0) >= h && !tcViolation(S, t, card);
    const inCls = {};
    for (const c of S.cards) if (c.classId === card.classId && c.teacherId && c.id !== card.id) inCls[c.teacherId] = (inCls[c.teacherId] || 0) + (+c.hours || 0);
    const order = (a, b) => ((inCls[b.id] ? 1 : 0) - (inCls[a.id] ? 1 : 0)) || (L[a.id] || 0) - (L[b.id] || 0);
    let pool;
    if (br === EP.REHB) {
      const cl = S.classes.find(x => x.id === card.classId);
      const own = cl && cl.rehber && S.teachers.find(t => t.id === cl.rehber);
      if (own) return { t: own, m: 'rehber' };
      const rc = {};
      for (const c of S.cards) if (c.id !== card.id && c.classId !== card.classId && c.teacherId && SB(S, c.subj) === EP.REHB) rc[c.teacherId] = (rc[c.teacherId] || 0) + 1;
      for (const c of S.classes) if (c.id !== card.classId && c.rehber) rc[c.rehber] = (rc[c.rehber] || 0) + 1;
      pool = S.teachers.filter(t => inCls[t.id] && cap(t)).sort((a, b) => (rc[a.id] || 0) - (rc[b.id] || 0) || (inCls[b.id] || 0) - (inCls[a.id] || 0));
      if (!pool.length) pool = S.teachers.filter(cap).sort((a, b) => (rc[a.id] || 0) - (rc[b.id] || 0) || (L[a.id] || 0) - (L[b.id] || 0));
      return pool[0] ? { t: pool[0], m: 'rehber' } : null;
    }
    pool = S.teachers.filter(t => t.branch === br && cap(t)).sort(order);
    if (pool[0]) return { t: pool[0], m: 'brans' };
    if (mode === 'brans_ttkb' || mode === 'brans_ek') {
      pool = S.teachers.filter(t => t.branch !== br && modeFor(S, t, card) === 'ttkb' && cap(t)).sort(order);
      if (pool[0]) return { t: pool[0], m: 'ttkb' };
    }
    if (mode === 'brans_ek') {
      pool = S.teachers.filter(t => t.branch !== br && (t.extra || []).includes(card.subj) && cap(t)).sort(order);
      if (pool[0]) return { t: pool[0], m: 'ek' };
      pool = S.teachers.filter(t => t.branch !== br && modeFor(S, t, card) === 'ttkb_cert' && cap(t)).sort(order);
      if (pool[0]) return { t: pool[0], m: 'ttkb_cert' };
    }
    return null;
  }

  function assignCards(S, cards, mode) {
    const L = loads(S); let n = 0, ttkb = 0, ek = 0;
    const rehber = cards.filter(c => SB(S, c.subj) === EP.REHB), rest = cards.filter(c => SB(S, c.subj) !== EP.REHB);
    for (const c of [...rest, ...rehber]) {
      if (c.teacherId) continue;
      const r = pickTeacher(S, c, L, mode);
      if (r) {
        c.teacherId = r.t.id;
        L[r.t.id] = (L[r.t.id] || 0) + (+c.hours || 0);
        n++;
        if (r.m === 'ttkb' || r.m === 'ttkb_cert') ttkb++;
        else if (r.m === 'ek') ek++;
      }
    }
    return { n, ttkb, ek, miss: cards.filter(c => !c.teacherId).length };
  }

  function pickTeacherBalanced(S, card, L, mode, cardCnt, capMap) {
    mode = (mode && mode !== 'off') ? mode : ((S.ui && S.ui.amode && S.ui.amode !== 'off') ? S.ui.amode : 'brans_ek');
    const br = SB(S, card.subj), h = +card.hours || 0, wkMax = schoolWeeklyMax(S);
    const cnt = cardCnt || {};
    const capOf = t => (capMap && capMap[t.id] != null) ? capMap[t.id] : Math.min(+t.wmax || wkMax, openOf(S, t).tot);
    const cap = t => capOf(t) - (L[t.id] || 0) >= h && !tcViolation(S, t, card);

    if (br === EP.REHB) {
      const cl = S.classes.find(x => x.id === card.classId);
      const own = cl && cl.rehber && S.teachers.find(t => t.id === cl.rehber);
      if (own && cap(own)) return { t: own, m: 'rehber' };
      const inCls = {};
      for (const c of S.cards) if (c.classId === card.classId && c.teacherId && c.id !== card.id && SB(S, c.subj) !== EP.REHB) inCls[c.teacherId] = (inCls[c.teacherId] || 0) + (+c.hours || 0);
      const rc = {};
      for (const c of S.cards) if (c.id !== card.id && c.classId !== card.classId && c.teacherId && SB(S, c.subj) === EP.REHB) rc[c.teacherId] = (rc[c.teacherId] || 0) + 1;
      for (const c of S.classes) if (c.id !== card.classId && c.rehber) rc[c.rehber] = (rc[c.rehber] || 0) + 1;
      let pool = S.teachers.filter(t => inCls[t.id] && cap(t)).sort((a, b) =>
        (rc[a.id] || 0) - (rc[b.id] || 0) ||
        (L[a.id] || 0) - (L[b.id] || 0) ||
        (inCls[b.id] || 0) - (inCls[a.id] || 0)
      );
      if (!pool.length) {
        pool = S.teachers.filter(cap).sort((a, b) =>
          (rc[a.id] || 0) - (rc[b.id] || 0) ||
          (L[a.id] || 0) - (L[b.id] || 0) ||
          String(a.name || '').localeCompare(String(b.name || ''), 'tr')
        );
      }
      return pool[0] ? { t: pool[0], m: 'rehber' } : null;
    }

    // İlkokul Sınıf Öğretmenliği derslerinde aynı şubeye tek sınıf öğretmeni önceliği ver
    const sameClassOwner = {};
    if (br === 'Sınıf Öğretmenliği') {
      for (const c of S.cards) {
        if (c.classId === card.classId && c.teacherId && c.id !== card.id && SB(S, c.subj) === br) {
          sameClassOwner[c.teacherId] = (sameClassOwner[c.teacherId] || 0) + (+c.hours || 0);
        }
      }
    }

    const order = (a, b) => {
      if (br === 'Sınıf Öğretmenliği') {
        const oa = sameClassOwner[a.id] ? 1 : 0;
        const ob = sameClassOwner[b.id] ? 1 : 0;
        if (oa !== ob) return ob - oa;
      }
      const loadDiff = (L[a.id] || 0) - (L[b.id] || 0);
      if (loadDiff !== 0) return loadDiff;
      const cntDiff = (cnt[a.id] || 0) - (cnt[b.id] || 0);
      if (cntDiff !== 0) return cntDiff;
      const remDiff = (capOf(b) - (L[b.id] || 0)) - (capOf(a) - (L[a.id] || 0));
      if (remDiff !== 0) return remDiff;
      return String(a.name || '').localeCompare(String(b.name || ''), 'tr');
    };

    let pool = S.teachers.filter(t => t.branch === br && cap(t)).sort(order);
    if (pool[0]) return { t: pool[0], m: 'brans' };

    pool = S.teachers.filter(t => t.branch !== br && modeFor(S, t, card) === 'brans' && cap(t)).sort(order);
    if (pool[0]) return { t: pool[0], m: 'brans' };

    if (mode === 'brans_ttkb' || mode === 'brans_ek') {
      pool = S.teachers.filter(t => t.branch !== br && modeFor(S, t, card) === 'ttkb' && cap(t)).sort(order);
      if (pool[0]) return { t: pool[0], m: 'ttkb' };
    }
    if (mode === 'brans_ek') {
      pool = S.teachers.filter(t => t.branch !== br && (t.extra || []).includes(card.subj) && cap(t)).sort(order);
      if (pool[0]) return { t: pool[0], m: 'ek' };
      pool = S.teachers.filter(t => t.branch !== br && modeFor(S, t, card) === 'ttkb_cert' && cap(t)).sort(order);
      if (pool[0]) return { t: pool[0], m: 'ttkb_cert' };
    }
    return null;
  }

  function assignCardsBalanced(S, opts) {
    const o = opts || {};
    const fromScratch = Boolean(o.fromScratch);
    const scopeBranch = o.scopeBranch ? String(o.scopeBranch).trim() : '';
    const mode = (o.mode && o.mode !== 'off') ? o.mode : ((S.ui && S.ui.amode && S.ui.amode !== 'off') ? S.ui.amode : 'brans_ek');
    const teacherById = new Map((S.teachers || []).map(t => [t.id, t]));
    const baseCards = Array.isArray(o.targetCards) ? o.targetCards : (S.cards || []);
    const scopeCards = scopeBranch ? baseCards.filter(c => SB(S, c.subj) === scopeBranch) : baseCards.slice();

    const prevTeacher = new Map(scopeCards.map(c => [c.id, c.teacherId || '']));
    let cleared = 0;
    if (fromScratch) {
      for (const c of scopeCards) {
        if (c.teacherId) {
          c.teacherId = '';
          cleared++;
        }
      }
    } else {
      // Silinmiş/geçersiz öğretmeni gösteren kartları boş olarak değerlendir
      for (const c of scopeCards) {
        if (c.teacherId && !teacherById.has(c.teacherId)) c.teacherId = '';
      }
    }

    const wkMax = schoolWeeklyMax(S);
    const capMap = {};
    for (const t of (S.teachers || [])) {
      capMap[t.id] = Math.min(+t.wmax || wkMax, openOf(S, t).tot);
    }

    const L = loads(S);
    const cardCnt = {};
    for (const c of (S.cards || [])) {
      if (c.teacherId && teacherById.has(c.teacherId)) {
        cardCnt[c.teacherId] = (cardCnt[c.teacherId] || 0) + 1;
      }
    }

    const toAssign = scopeCards.filter(c => !c.teacherId);
    const rehberCards = toAssign.filter(c => SB(S, c.subj) === EP.REHB);
    const regularCards = toAssign.filter(c => SB(S, c.subj) !== EP.REHB);

    // LPT (en yüksek saatli kartlar önce): branş içinde yük dağılımını en eşit hale getirir
    regularCards.sort((a, b) =>
      ((+b.hours || 0) - (+a.hours || 0)) ||
      SB(S, a.subj).localeCompare(SB(S, b.subj), 'tr') ||
      cName(S, a.classId).localeCompare(cName(S, b.classId), 'tr')
    );

    const assignedIds = new Set();
    let n = 0, brans = 0, ttkb = 0, ek = 0, totalHours = 0;

    for (const c of [...regularCards, ...rehberCards]) {
      const r = pickTeacherBalanced(S, c, L, mode, cardCnt, capMap);
      if (r) {
        c.teacherId = r.t.id;
        const h = +c.hours || 0;
        L[r.t.id] = (L[r.t.id] || 0) + h;
        cardCnt[r.t.id] = (cardCnt[r.t.id] || 0) + 1;
        assignedIds.add(c.id);
        n++;
        totalHours += h;
        if (r.m === 'brans' || r.m === 'rehber') brans++;
        else if (r.m === 'ttkb' || r.m === 'ttkb_cert') ttkb++;
        else if (r.m === 'ek') ek++;
        if (SB(S, c.subj) === EP.REHB) {
          const cl = S.classes.find(x => x.id === c.classId);
          if (cl && !cl.rehber) cl.rehber = r.t.id;
        }
      }
    }

    // Branş içi ince dengeleme (yalnızca bu işlemde atanan normal kartlar üzerinde taşıma / takas)
    const branchesInScope = [...new Set(
      scopeCards
        .filter(c => assignedIds.has(c.id))
        .map(c => SB(S, c.subj))
        .filter(br => br && br !== EP.REHB && br !== 'Sınıf Öğretmenliği')
    )];

    for (const br of branchesInScope) {
      const brTeachers = (S.teachers || []).filter(t => t.branch === br);
      if (brTeachers.length < 2) continue;
      for (let iter = 0; iter < 60; iter++) {
        brTeachers.sort((a, b) => (L[b.id] || 0) - (L[a.id] || 0));
        const hi = brTeachers[0], lo = brTeachers[brTeachers.length - 1];
        const diff = (L[hi.id] || 0) - (L[lo.id] || 0);
        if (diff <= 1) break;

        let improved = false;
        const hiCards = scopeCards.filter(c => assignedIds.has(c.id) && c.teacherId === hi.id && SB(S, c.subj) === br);
        const loCards = scopeCards.filter(c => assignedIds.has(c.id) && c.teacherId === lo.id && SB(S, c.subj) === br);

        // 1) Tek kart taşıma: hi -> lo
        let bestMove = null, bestMoveDiff = diff;
        for (const c of hiCards) {
          const h = +c.hours || 0;
          if (!h || (L[lo.id] || 0) + h > capMap[lo.id]) continue;
          const nd = Math.abs(((L[hi.id] || 0) - h) - ((L[lo.id] || 0) + h));
          if (nd >= bestMoveDiff) continue;
          const oldTid = c.teacherId;
          c.teacherId = lo.id;
          const badTc = tcViolation(S, lo, c);
          c.teacherId = oldTid;
          if (!badTc) { bestMove = c; bestMoveDiff = nd; }
        }
        if (bestMove) {
          const h = +bestMove.hours || 0;
          bestMove.teacherId = lo.id;
          L[hi.id] = (L[hi.id] || 0) - h;
          L[lo.id] = (L[lo.id] || 0) + h;
          cardCnt[hi.id] = Math.max(0, (cardCnt[hi.id] || 1) - 1);
          cardCnt[lo.id] = (cardCnt[lo.id] || 0) + 1;
          improved = true;
          continue;
        }

        // 2) Karşılıklı takas: hi'den daha büyük saatli kart ↔ lo'dan daha küçük saatli kart
        let bestSwap = null, bestSwapDiff = diff;
        for (const c1 of hiCards) {
          const h1 = +c1.hours || 0;
          for (const c2 of loCards) {
            const h2 = +c2.hours || 0;
            const delta = h1 - h2;
            if (delta <= 0) continue;
            if ((L[lo.id] || 0) + delta > capMap[lo.id]) continue;
            if ((L[hi.id] || 0) - delta > capMap[hi.id]) continue;
            const nd = Math.abs(((L[hi.id] || 0) - delta) - ((L[lo.id] || 0) + delta));
            if (nd >= bestSwapDiff) continue;
            c1.teacherId = lo.id;
            c2.teacherId = hi.id;
            const badTc = tcViolation(S, lo, c1) || tcViolation(S, hi, c2);
            c1.teacherId = hi.id;
            c2.teacherId = lo.id;
            if (!badTc) { bestSwap = [c1, c2, delta]; bestSwapDiff = nd; }
          }
        }
        if (bestSwap) {
          const [c1, c2, delta] = bestSwap;
          c1.teacherId = lo.id;
          c2.teacherId = hi.id;
          L[hi.id] = (L[hi.id] || 0) - delta;
          L[lo.id] = (L[lo.id] || 0) + delta;
          improved = true;
        }
        if (!improved) break;
      }
    }

    // Öğretmeni değişen kartların eski yerleşimlerini temizle (çakışma oluşmasın)
    for (const c of scopeCards) {
      if ((c.teacherId || '') !== (prevTeacher.get(c.id) || '')) {
        dropPlace(S, c.id);
      }
    }

    const branchStats = {};
    for (const t of (S.teachers || [])) {
      const br = t.branch || 'Diğer';
      if (scopeBranch && br !== scopeBranch) continue;
      const ld = L[t.id] || 0;
      if (!branchStats[br]) branchStats[br] = { teachers: 0, minLoad: ld, maxLoad: ld, spread: 0 };
      const bs = branchStats[br];
      bs.teachers++;
      if (ld < bs.minLoad) bs.minLoad = ld;
      if (ld > bs.maxLoad) bs.maxLoad = ld;
      bs.spread = bs.maxLoad - bs.minLoad;
    }

    return {
      n,
      brans,
      ttkb,
      ek,
      cleared,
      totalHours,
      miss: scopeCards.filter(c => !c.teacherId).length,
      branchStats
    };
  }

  function setRehber(S, c, tid) {
    c.rehber = tid; let n = 0;
    for (const x of S.cards) if (x.classId === c.id && SB(S, x.subj) === EP.REHB && tid && x.teacherId !== tid) { x.teacherId = tid; n++; }
    return n;
  }

  function rehberAuto(S) {
    const used = new Set(), L = loads(S); let n = 0;
    for (const c of S.classes) {
      let t = c.rehber && !used.has(c.rehber) ? S.teachers.find(x => x.id === c.rehber) : null;
      if (!t) {
        const inCls = {};
        for (const x of S.cards) if (x.classId === c.id && x.teacherId && SB(S, x.subj) !== EP.REHB) inCls[x.teacherId] = (inCls[x.teacherId] || 0) + (+x.hours || 0);
        const cand = S.teachers.filter(x => !used.has(x.id)).sort((a, b) => (inCls[b.id] || 0) - (inCls[a.id] || 0) || (L[a.id] || 0) - (L[b.id] || 0));
        t = cand[0] || null;
      }
      if (t) { used.add(t.id); if (c.rehber !== t.id) n++; setRehber(S, c, t.id); }
    }
    return n;
  }

  function findClassSubjCard(S, classId, subj) {
    const targetName = String(SN(S, subj) || '').trim().toLocaleLowerCase('tr');
    return (S.cards || []).find(c =>
      c.classId === classId &&
      (c.subj === subj || (targetName && String(SN(S, c.subj) || '').trim().toLocaleLowerCase('tr') === targetName))
    ) || null;
  }

  function newCard(S, classId, subj, hours, kind) {
    if (findClassSubjCard(S, classId, subj)) return null;
    const c = { id: uid(), classId, subj, hours: +hours, pattern: patFor(hours), teacherId: '', roomId: '', kind };
    c.pattern = effPats(S, c)[0];
    S.cards.push(c);
    return c;
  }

  function applyTemplate(S, cls, onlyMissing) {
    const T = typeOf(S), out = [];
    for (const z of zFor(S, T, cls.grade)) {
      const k = ensureSubj(S, z.name, cls.grade);
      if (findClassSubjCard(S, cls.id, k)) continue;
      const nc = newCard(S, cls.id, k, z.hours, 'zorunlu');
      if (nc) out.push(nc);
    }
    return out;
  }

  function closeExtra(S, c) {
    const T = typeOf(S), tg = targetOf(T, c.grade), D = +S.school.D, P = +S.school.P;
    let extra = D * P - tg;
    if (!tg || extra <= 0) return;
    const cl = new Set(c.closed || []);
    for (let p = P - 1; p >= 0 && extra > 0; p--) {
      for (let d = D - 1; d >= 0 && extra > 0; d--) {
        if (!cl.has(d + '-' + p)) { cl.add(d + '-' + p); extra--; }
      }
    }
    c.closed = [...cl];
  }

  /* ---------- Kayıtlı Dağıtım Tam Yapılandırma Snapshot / Geri Yükleme ---------- */
  const PLAN_CFG_KEYS = ['teachers', 'classes', 'rooms', 'buildings', 'subjects', 'cards', 'rules', 'blk', 'blkMode', 'duty', 'custom', 'customClubs', 'rehSlot'];
  const PLAN_SCHOOL_TIMING_KEYS = ['D', 'P', 'type', 'educationMode', 'start', 'morningStart', 'afternoonStart', 'len', 'brk', 'lunchAfter', 'lunchLen', 'customTimes'];

  function capturePlanSnapshotCfg(S) {
    if (!S || typeof S !== 'object') return null;
    const cfg = {};
    for (const k of PLAN_CFG_KEYS) {
      if (S[k] !== undefined) cfg[k] = JSON.parse(JSON.stringify(S[k]));
    }
    if (S.school && typeof S.school === 'object') {
      const st = {};
      for (const sk of PLAN_SCHOOL_TIMING_KEYS) {
        if (S.school[sk] !== undefined) st[sk] = JSON.parse(JSON.stringify(S.school[sk]));
      }
      cfg.schoolTiming = st;
    }
    return cfg;
  }

  function applyPlanSnapshotCfg(S, sp) {
    if (!S || !sp || typeof sp !== 'object') return { restoredFullCfg: false, evicted: [] };
    let restoredFullCfg = false;
    if (sp.cfg && typeof sp.cfg === 'object') {
      restoredFullCfg = true;
      for (const k of PLAN_CFG_KEYS) {
        if (Object.prototype.hasOwnProperty.call(sp.cfg, k) && sp.cfg[k] !== undefined) {
          S[k] = JSON.parse(JSON.stringify(sp.cfg[k]));
        }
      }
      if (sp.cfg.schoolTiming && typeof sp.cfg.schoolTiming === 'object') {
        S.school = S.school || {};
        for (const sk of PLAN_SCHOOL_TIMING_KEYS) {
          if (Object.prototype.hasOwnProperty.call(sp.cfg.schoolTiming, sk) && sp.cfg.schoolTiming[sk] !== undefined) {
            S.school[sk] = JSON.parse(JSON.stringify(sp.cfg.schoolTiming[sk]));
          }
        }
      }
      if (Array.isArray(S.rules)) ensureCoreRules(S.rules);
    } else if (sp.cardPatterns && typeof sp.cardPatterns === 'object') {
      for (const c of (S.cards || [])) {
        if (sp.cardPatterns[c.id]) c.pattern = sp.cardPatterns[c.id];
      }
    }
    S.place = JSON.parse(JSON.stringify(sp.place || {}));
    const evicted = evictClosedPlacements(S);
    const prevLast = sp.last && typeof sp.last === 'object' ? JSON.parse(JSON.stringify(sp.last)) : null;
    S.last = Object.assign({}, prevLast || {}, {
      status: evicted.length ? 'partial' : ((prevLast && prevLast.status) || 'ok'),
      ms: (prevLast && prevLast.ms) || 0,
      note: `Kayıtlı dağıtım yüklendi: ${sp.name || 'Program'}`
    });
    S.lastSolvedHash = scheduleInputHash(S);
    S.pendingChangeMenus = [];
    S.dismissedChangeHash = '';
    return { restoredFullCfg, evicted };
  }

  /* ---------- Kilit Etkisi, Kapalı Saatten Boşa Düşürme & Neden Açıklayıcılar ---------- */
  function lockedIds(S) { return Object.keys(S.place || {}).filter(k => S.place[k].lock); }

  function lockedInClosed(S, kind, id) {
    const cm = cardMap(S), out = [];
    const GN = EP.GUN || ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    for (const k in S.place) {
      const pl = S.place[k]; if (!pl || !pl.lock) continue;
      const cd = cm.get(k.split(':')[0]); if (!cd) continue;
      if (kind === 'cls') {
        if (cd.classId !== id) continue;
      } else if (kind === 'room') {
        if ((pl.roomId || cd.roomId || '') !== id) continue;
      } else {
        if (cd.teacherId !== id && cd.coTeacherId !== id) continue;
      }
      const e = kind === 'cls'
        ? (S.classes || []).find(x => x.id === id)
        : kind === 'room'
          ? (S.rooms || []).find(x => x.id === id)
          : (S.teachers || []).find(x => x.id === id);
      if (!e) continue;
      const len = parsePat(cd.pattern, cd.hours)[+k.split(':')[1]] || 1;
      for (let q = 0; q < len; q++) {
        const kk = pl.d + '-' + (pl.p + q);
        const isClosed = (kind === 'cls' || kind === 'room') ? (e.closed || []).includes(kk) : (e.av || {})[kk] === 1;
        if (isClosed) {
          out.push({ k, txt: `${cName(S, cd.classId)} ${SS(S, cd.subj)} · ${GN[pl.d] || ''} ${pl.p + 1}. ders` });
          break;
        }
      }
    }
    return out;
  }

  function evictClosedPlacements(S) {
    if (!S || !S.place) return [];
    const D = +S.school.D || 5, P = +S.school.P || 7;
    const cm = cardMap(S);
    const tMap = new Map((S.teachers || []).map(t => [t.id, t]));
    const cMap = new Map((S.classes || []).map(c => [c.id, c]));
    const rMap = new Map((S.rooms || []).map(r => [r.id, r]));
    const GN = EP.GUN || ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    const toEvict = new Map();

    const markEvict = (bid, cd, pl, reason) => {
      if (toEvict.has(bid)) return;
      const short = cd ? `${cName(S, cd.classId)} ${SS(S, cd.subj)}` : bid;
      const where = pl && pl.d != null && pl.p != null ? `${GN[pl.d] || ''} ${pl.p + 1}. ders` : '';
      toEvict.set(bid, {
        bid,
        cardId: cd ? cd.id : '',
        classId: cd ? cd.classId : '',
        teacherId: cd ? (cd.teacherId || '') : '',
        short,
        where,
        reason
      });
    };

    for (const [bid, pl] of Object.entries(S.place)) {
      const [cid, idxStr] = bid.split(':');
      const cd = cm.get(cid);
      if (!pl || !cd) { markEvict(bid, cd, pl, 'missing'); continue; }
      const parts = parsePat(cd.pattern, cd.hours);
      const bIdx = Number(idxStr);
      if (!Number.isInteger(bIdx) || bIdx < 0 || bIdx >= parts.length) { markEvict(bid, cd, pl, 'pattern'); continue; }
      const len = parts[bIdx] || 1;
      if (pl.d < 0 || pl.d >= D || pl.p < 0 || pl.p + len > P) { markEvict(bid, cd, pl, 'bounds'); continue; }

      const cls = cMap.get(cd.classId);
      if (!cls) { markEvict(bid, cd, pl, 'no_class'); continue; }
      const clsClosed = new Set(cls.closed || []);
      const t1 = cd.teacherId ? tMap.get(cd.teacherId) : null;
      const t2 = (cd.coTeacherId && cd.coTeacherId !== cd.teacherId) ? tMap.get(cd.coTeacherId) : null;
      const rid = pl.roomId || cd.roomId || '';
      const rm = rid ? rMap.get(rid) : null;
      const rmClosed = rm ? new Set(rm.closed || []) : null;

      for (let q = 0; q < len; q++) {
        const kk = pl.d + '-' + (pl.p + q);
        if (clsClosed.has(kk)) { markEvict(bid, cd, pl, 'class_closed'); break; }
        if (t1 && (t1.av || {})[kk] === 1) { markEvict(bid, cd, pl, 'teacher_closed'); break; }
        if (t2 && (t2.av || {})[kk] === 1) { markEvict(bid, cd, pl, 'coteacher_closed'); break; }
        if (rmClosed && rmClosed.has(kk)) { markEvict(bid, cd, pl, 'room_closed'); break; }
      }
    }

    const { bad } = placedCore(S);
    for (const bid of bad) {
      markEvict(bid, cm.get(bid.split(':')[0]), S.place[bid], 'rule_conflict');
    }

    const evicted = [...toEvict.values()];
    for (const it of evicted) delete S.place[it.bid];
    return evicted;
  }

  function lockImpact(S, fixedIds, ents) {
    const m = buildModel(S), D = m.D, P = m.P, out = [], cm = cardMap(S);
    const fixed = new Set(fixedIds.filter(id => S.place[id]));
    const tOcc = {}, cOcc = {}, tDay = {};
    const mark = (o, k) => { o[k] = (o[k] || 0) + 1; };
    m.bid.forEach((id, i) => {
      if (!fixed.has(id)) return;
      const b = m.blocks[i], pl = S.place[id];
      for (let k = 0; k < b.len; k++) {
        const kk = pl.d + '-' + (pl.p + k);
        mark(cOcc, S.classes[b.c].id + '|' + kk);
        if (b.t >= 0) { mark(tOcc, S.teachers[b.t].id + '|' + kk); mark(tDay, S.teachers[b.t].id + '|' + pl.d); }
      }
    });
    const core = EP.CORE().make(m);
    m.bid.forEach((id, i) => { if (fixed.has(id)) { const pl = S.place[id]; if (core.valid(i, pl.d * P + pl.p)) core.place(i, pl.d * P + pl.p); } });
    const want = (kind, id) => !ents || (kind === 't' ? ents.t.has(id) : ents.c.has(id));

    S.teachers.forEach((t, ti) => {
      if (!want('t', t.id)) return;
      let rem = 0, cap = 0; const lens = [], dm = +t.dmax || P;
      m.bid.forEach((id, i) => { const b = m.blocks[i]; if (b.t === ti && !fixed.has(id)) { rem += b.len; lens.push([id, i]); } });
      if (!rem) return;
      for (let d = 0; d < D; d++) {
        let f = 0;
        for (let p = 0; p < P; p++) { const kk = d + '-' + p; if ((t.av || {})[kk] !== 1 && !tOcc[t.id + '|' + kk]) f++; }
        cap += Math.max(0, Math.min(f, dm - (tDay[t.id + '|' + d] || 0)));
      }
      if (rem > cap) {
        out.push({ who: t.name, kind: 't', id: t.id, msg: `${t.name}: kilitli olmayan ${rem} saatlik dersi var, ama kapalı saatler${t.dmax ? ' ve günlük ' + t.dmax + ' ders sınırı' : ''} ile kilitli derslerden sonra yalnız ${cap} boş saati kalıyor.` });
      } else {
        const stuck = lens.filter(([, i]) => !core.cands[i].some(s => core.valid(i, s)));
        if (stuck.length) {
          const cd = cm.get(stuck[0][0].split(':')[0]);
          out.push({ who: t.name, kind: 't', id: t.id, msg: `${t.name}: ${stuck.length} blok artık hiçbir boş saate sığmıyor (ör. ${cName(S, cd.classId)} ${SS(S, cd.subj)} ×${m.blocks[stuck[0][1]].len}).` });
        } else {
          const diff = S.rules.some(r => r.type === 'diff' && r.on), segs = [], dcap = [], used = [];
          for (let d = 0; d < D; d++) {
            const sg = []; let run = 0;
            for (let p = 0; p <= P; p++) {
              const kk = d + '-' + p;
              if (p < P && (t.av || {})[kk] !== 1 && !tOcc[t.id + '|' + kk]) run++;
              else { if (run) sg.push(run); run = 0; }
            }
            segs.push(sg); dcap.push(dm - (tDay[t.id + '|' + d] || 0)); used.push(new Set());
          }
          const bl = lens.map(([id, i]) => ({ cid: id.split(':')[0], len: m.blocks[i].len })).sort((x, y) => y.len - x.len);
          let fail = null;
          for (const b of bl) {
            let best = null;
            for (let d = 0; d < D; d++) {
              if (dcap[d] < b.len || (diff && used[d].has(b.cid))) continue;
              const free = segs[d].reduce((x, y) => x + y, 0);
              segs[d].forEach((g, j) => { if (g >= b.len && (!best || free > best.free || (free === best.free && g < best.g))) best = { d, j, g, free }; });
            }
            if (!best) { fail = b; break; }
            segs[best.d][best.j] -= b.len; dcap[best.d] -= b.len; used[best.d].add(b.cid);
          }
          if (fail) {
            const cd = cm.get(fail.cid);
            out.push({ who: t.name, kind: 't', id: t.id, msg: `${t.name}: kapalı saatler ve kilitli derslerden sonra kalan boşluklar parçalı; ${cName(S, cd.classId)} ${SS(S, cd.subj)} ×${fail.len} bloğu sığmıyor.` });
          }
        }
      }
    });

    S.classes.forEach((c, ci) => {
      if (!want('c', c.id)) return;
      let rem = 0, cap = 0;
      m.bid.forEach((id, i) => { const b = m.blocks[i]; if (b.c === ci && !fixed.has(id)) rem += b.len; });
      if (!rem) return;
      for (let d = 0; d < D; d++) for (let p = 0; p < P; p++) { const kk = d + '-' + p; if (!(c.closed || []).includes(kk) && !cOcc[c.id + '|' + kk]) cap++; }
      if (rem > cap) out.push({ who: c.name, kind: 'c', id: c.id, msg: `${c.name}: kilitli olmayan ${rem} saatlik dersi var, ama kapalı ve kilitli saatlerden sonra yalnız ${cap} boş saat kalıyor.` });
    });
    return out;
  }

  function impactFor(S, ids) {
    const cm = cardMap(S), ents = { t: new Set(), c: new Set() }, notes = [];
    for (const id of ids) {
      const cd = cm.get(id.split(':')[0]), pl = S.place[id];
      if (!cd || !pl) continue;
      ents.c.add(cd.classId); if (cd.teacherId) ents.t.add(cd.teacherId);
      const t = S.teachers.find(x => x.id === cd.teacherId), len = parsePat(cd.pattern, cd.hours)[+id.split(':')[1]] || 1;
      for (let k = 0; k < len; k++) {
        const kk = pl.d + '-' + (pl.p + k);
        if (t && (t.av || {})[kk] === 2) notes.push(`${t.name} ${EP.GUN[pl.d]} ${pl.p + k + 1}. saati “tercihen boş” olarak işaretlemiş.`);
      }
    }
    const lk = lockedIds(S);
    const before = new Set(lockImpact(S, lk.filter(x => !ids.includes(x)), ents).map(x => x.msg));
    const after = lockImpact(S, [...new Set([...lk, ...ids])], ents).filter(x => !before.has(x.msg)).map(x => x.msg);
    return [...notes, ...after];
  }

  function whyText(S, w, m) {
    if (!w) return '';
    if (w === 'lunch') return 'blok öğle arasından bölünüyor';
    if (w === 'allow') return 'kapalı saat ya da blok gün sonuna taşıyor';
    if (w === 'cls') return 'sınıfın bu saati dolu';
    if (w === 'dmax') return 'öğretmenin günlük ders sınırı doluyor';
    if (w === 'cmax') return 'öğretmenin üst üste ders sınırı aşılıyor';
    if (w === 'diff') return 'aynı ders aynı güne düşüyor';
    if (w === 'pair') return 'birlikte yazılmayacak ders kuralı';
    if (w === 'tc_day') return 'öğretmen bu sınıfa aynı gün başka bir dersle zaten giriyor';
    if (w === 'tc_gap') return 'öğretmenin aynı sınıftaki diğer dersiyle arasında en az 1 saat boşluk olmalı';
    if (w === 'tc_max_h') return `öğretmenin bu sınıftaki günlük azami ders saati sınırı (${(m && m.rules && m.rules.tcMaxHard) || 2} sa) aşılıyor`;
    if (w.startsWith('tch:')) {
      const j = +w.slice(4), cd = cardMap(S).get(m.bid[j].split(':')[0]);
      return 'öğretmenin bu saatte ' + (cd ? cName(S, cd.classId) + ' ' + SS(S, cd.subj) : 'başka') + ' dersi var';
    }
    return w;
  }

  function whyAt(S, m, c, i, s0) {
    const w = c.why(i, s0);
    if (w !== 'allow') return whyText(S, w, m);
    const b = m.blocks[i], P = m.P, d = (s0 / P) | 0, p = s0 % P, cl = S.classes[b.c], t = b.t >= 0 ? S.teachers[b.t] : null;
    for (let k = 0; k < b.len; k++) {
      const key = d + '-' + (p + k);
      if (p + k >= P) return b.len + ' saatlik blok gün sonuna taşıyor';
      if ((cl.closed || []).includes(key)) return cl.name + ' sınıfının ' + (p + k + 1) + '. saati kapalı';
      if (t && (t.av || {})[key] === 1) return t.name + ' bu saatte kapalı (öğretmen kısıtı)';
    }
    return 'bu saat bu ders için kapalı';
  }

  function isRehberCard(S, card) {
    if (!card) return false;
    if (SB(S, card.subj) === EP.REHB) return true;
    const nm = String(SN(S, card.subj) || '').toLocaleLowerCase('tr');
    return /rehberlik|kariyer planlama/.test(nm);
  }

  function scheduleInputHash(S) {
    if (!S) return '';
    const normObj = o => Object.keys(o || {}).sort().map(k => k + ':' + o[k]).join(',');
    const parts = [
      String((S.school && S.school.D) || 5),
      String((S.school && S.school.P) || 7),
      String((S.school && S.school.educationMode) || 'full_day'),
      (S.classes || []).map(c => `${c.id}|${c.grade}|${c.shift || ''}|${c.homeRoomId || ''}|${(c.closed || []).slice().sort().join(',')}`).sort().join(';'),
      (S.teachers || []).map(t => `${t.id}|${t.branch || ''}|${t.dmax || 0}|${t.cmax || 0}|${t.wmax || 0}|${t.wantFreeDays || 0}|${normObj(t.av)}`).sort().join(';'),
      (S.cards || []).map(c => `${c.id}|${c.classId}|${c.subj}|${c.hours}|${c.pattern || ''}|${c.bmode || ''}|${(c.bpats || []).join(',')}|${c.teacherId || ''}|${c.coTeacherId || ''}|${c.syncGroup || ''}|${c.roomId || ''}`).sort().join(';'),
      (S.rules || []).map(r => `${r.id}|${r.type}|${r.on ? 1 : 0}|${r.level || ''}|${r.a || ''}|${r.b || ''}|${(r.periods || []).join(',')}|${r.who || ''}|${(r.ids || []).slice().sort().join(',')}|${r.scope || ''}|${r.max || 0}`).sort().join(';'),
      (S.rooms || []).map(r => `${r.id}|${r.buildingId || ''}|${(r.closed || []).slice().sort().join(',')}`).sort().join(';'),
      normObj(S.blk ? Object.fromEntries(Object.entries(S.blk).map(([k, v]) => [k, JSON.stringify(v)])) : {})
    ].join('#');
    let h = 2166136261;
    for (let i = 0; i < parts.length; i++) {
      h ^= parts.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36) + '-' + parts.length;
  }

  function assignmentAlerts(S) {
    const out = [];
    const L = loads(S);
    const byReh = new Map();
    const byRehCards = new Map();

    for (const c of (S.cards || [])) {
      if (isRehberCard(S, c) && c.teacherId) {
        if (!byReh.has(c.teacherId)) byReh.set(c.teacherId, new Set());
        byReh.get(c.teacherId).add(cName(S, c.classId));
        if (!byRehCards.has(c.teacherId)) byRehCards.set(c.teacherId, []);
        byRehCards.get(c.teacherId).push(c);
      }
    }
    for (const cl of (S.classes || [])) {
      if (cl.rehber) {
        if (!byReh.has(cl.rehber)) byReh.set(cl.rehber, new Set());
        byReh.get(cl.rehber).add(cl.name);
      }
      const rCard = (S.cards || []).find(cd => cd.classId === cl.id && isRehberCard(S, cd));
      if (cl.rehber && rCard && rCard.teacherId && cl.rehber !== rCard.teacherId) {
        const t1 = S.teachers.find(x => x.id === cl.rehber);
        const t2 = S.teachers.find(x => x.id === rCard.teacherId);
        out.push({
          type: 'rehber_mismatch', lvl: 'warn', classId: cl.id, cardId: rCard.id,
          msg: `${esc(cl.name)} şube rehberi (${esc(t1 ? t1.name : '?')}) ile Rehberlik ders kartındaki öğretmen (${esc(t2 ? t2.name : '?')}) farklı.`,
          sug: 'Rehberlik kartı ile şube rehberini eşitleyin.',
          go: 'assignments', id: cl.id
        });
      }
    }

    for (const [tid, clsSet] of byReh.entries()) {
      const t = (S.teachers || []).find(x => x.id === tid);
      const clsArr = [...clsSet];
      if (clsArr.length > 1) {
        out.push({
          type: 'dup_rehber', lvl: 'warn', teacherId: tid, classes: clsArr, cards: byRehCards.get(tid) || [],
          msg: `Çift sınıf rehberliği: ${esc(t ? t.name : '?')} öğretmeni ${clsArr.length} farklı şubede (${clsArr.map(esc).join(', ')}) Rehberlik alıyor.`,
          sug: 'Her şubeye ayrı rehber öğretmen atayın veya Okul Ayarları → Sınıflar sekmesinde “Rehber öğretmenleri dağıt” düğmesini kullanın.',
          go: 'teachers', id: tid
        });
      }
      if (t && typeof EP.staffAdminKind === 'function') {
        const ak = EP.staffAdminKind(S, t);
        if (ak === 'mudur' || ak === 'mudur_yardimcisi' || ak === 'rehber') {
          const roleLbl = ak === 'mudur' ? 'Okul Müdürü' : ak === 'mudur_yardimcisi' ? 'Müdür Yardımcısı' : 'PDR / Rehber Öğretmen';
          out.push({
            type: 'admin_rehber', lvl: 'info', teacherId: tid, classes: clsArr,
            msg: `${esc(t.name)} (${roleLbl}) üzerine sınıf rehberliği atanmış (${clsArr.map(esc).join(', ')}).`,
            sug: 'İsteğinizle atanmışsa sorun yok; yanlışlıkla atandıysa şube rehberini değiştirin.',
            go: 'teachers', id: tid
          });
        }
      }
    }

    const wkMaxAlert = schoolWeeklyMax(S);
    for (const t of (S.teachers || [])) {
      const l = L[t.id] || 0;
      const wm = +t.wmax || wkMaxAlert;
      if (l > wm) {
        out.push({
          type: 'wmax_over', lvl: 'warn', teacherId: t.id, load: l, wmax: wm,
          msg: `${esc(t.name)} haftalık üst sınırını aşıyor (${l}/${wm} saat).`,
          sug: 'Öğretmenin ders yükünü azaltın veya haftalık üst sınırını güncelleyin.',
          go: 'teachers', id: t.id
        });
      }
    }

    return out;
  }

  /* ---------- PASS 0 Ön Kontrol (Kapasite + Hall Gün Grubu + Kilit + Derslik) ---------- */
  function dayList(S, mask) {
    const r = [];
    for (let d = 0; d < +S.school.D; d++) if (mask >> d & 1) r.push(EP.GUN[d]);
    return r.length > 1 ? r.slice(0, -1).join(', ') + ' ve ' + r.at(-1) : r[0];
  }

  function precheck(S) {
    const out = [], D = +S.school.D, P = +S.school.P, L = loads(S);
    const noT = S.cards.filter(c => !c.teacherId || !S.teachers.some(t => t.id === c.teacherId));
    if (noT.length) out.push({ lvl: 'err', msg: `${noT.length} ders kartının öğretmeni yok (${noT.slice(0, 4).map(c => esc(cName(S, c.classId)) + ' ' + esc(SS(S, c.subj))).join(', ')}${noT.length > 4 ? '…' : ''}).`, sug: 'Ders Görevlendirmeleri ekranında “Boştaki derslere ata” ile doldurabilirsiniz.', go: 'assignments' });
    const badP = S.cards.filter(c => !patOk(c));
    if (badP.length) out.push({ lvl: 'err', msg: `${badP.length} kartın blok düzeni saatle tutmuyor (örnek: ${esc(cName(S, badP[0].classId))} ${esc(SN(S, badP[0].subj))}: ${esc(badP[0].pattern)} ≠ ${badP[0].hours} saat).`, sug: 'Blok düzenini güncelleyin.', go: 'assignments' });

    const T = S.teachers.map(t => ({ t, load: L[t.id] || 0, op: openOf(S, t) }));
    const C = S.classes.map(c => ({ c, h: classHours(S, c.id), op: classOpen(S, c) }));

    for (const x of T) {
      if (!x.load) continue;
      if (x.load > x.op.tot) out.push({ lvl: 'err', msg: `${esc(x.t.name)}: ${x.load} saat dersi var ama haftada en fazla ${x.op.tot} saat girebiliyor.`, sug: `Kapalı saatlerinden en az ${x.load - x.op.tot} saati açın veya bazı derslerini başka öğretmene verin.`, go: 'teachers', id: x.t.id });
      else if (x.load === x.op.tot) out.push({ lvl: 'warn', msg: `${esc(x.t.name)}: ${x.load} saat ders, ${x.op.tot} açık saat. Hiç esneklik yok; her açık saati dolu olmak zorunda.`, sug: 'Mümkünse 1–2 saat daha açın; dağıtım çok daha kolay bulunur.', go: 'teachers', id: x.t.id });
    }
    for (const x of C) {
      if (x.h > x.op.tot) out.push({ lvl: 'err', msg: `${esc(x.c.name)}: ${x.h} saat ders var, sınıfın açık saati ${x.op.tot}.`, sug: 'Sınıfın kapalı saatlerini azaltın veya ders saatlerini düşürün.', go: 'classes', id: x.c.id });
    }
    const full = C.filter(x => x.h && x.h === x.op.tot).length;
    if (full) out.push({ lvl: 'info', msg: `${full} sınıfta ders saati açık saate eşit; bu sınıflarda boş ders olmayacak.` });

    const m = buildModel(S), core = EP.CORE().make(m), cm = cardMap(S), seen = new Set();
    m.bid.forEach((id, i) => {
      const cid = id.split(':')[0]; if (seen.has(cid)) return;
      if (core.cands[i].length === 0 && effPats(S, cm.get(cid)).length === 1) {
        seen.add(cid); const cd = cm.get(cid);
        out.push({ lvl: 'err', msg: `${esc(cName(S, cd.classId))} ${esc(SN(S, cd.subj))}: ${m.blocks[i].len} saatlik blok için sınıfın ve öğretmenin aynı anda boş olduğu ardışık saat yok.`, sug: 'Öğretmenin kapalı saatlerini, öğle arası blok kuralını veya saat yasağını gözden geçirin.', go: 'teachers', id: cd.teacherId });
      }
    });
    if (S.rules.some(r => r.type === 'diff' && isRuleHard(r))) {
      for (const cd of S.cards) {
        const t = S.teachers.find(x => x.id === cd.teacherId); if (!t) continue;
        const n = Math.min(...effPats(S, cd).map(p => p.split('+').length)); if (n > D) continue;
        const days = openOf(S, t).per.filter(v => v > 0).length;
        if (n > days) out.push({ lvl: 'err', msg: `${esc(cName(S, cd.classId))} ${esc(SN(S, cd.subj))} ${n} bloğa bölünmüş ve her blok ayrı güne gitmeli, ama ${esc(t.name)} yalnızca ${days} gün açık.`, sug: 'Blok düzenini azaltın (örneğin 3+2) veya öğretmene bir gün açın.', go: 'teachers', id: t.id });
      }
    }

    // Öğretmen - Sınıf Tüm Dersler (Branş + Branş Dışı) Gün Yayılımı & Kapalı Gün Uyumu Kontrolü
    const tcDayRule = (S.rules || []).find(r => r.type === 'tc_day' && r.on);
    const tcGapRule = (S.rules || []).find(r => r.type === 'tc_gap' && r.on);
    const tcMaxRule = (S.rules || []).find(r => r.type === 'tc_max_h' && r.on);
    const tcMaxVal = tcMaxRule ? Math.max(1, Math.floor(Number(tcMaxRule.max || 2))) : 0;
    if (tcDayRule || (tcGapRule && isRuleHard(tcGapRule)) || (tcMaxRule && isRuleHard(tcMaxRule))) {
      const tcCards = new Map();
      for (const cd of S.cards) {
        const tids = [cd.teacherId, cd.coTeacherId].filter(Boolean);
        for (const tid of tids) {
          const k = tid + '|' + cd.classId;
          if (!tcCards.has(k)) tcCards.set(k, []);
          tcCards.get(k).push(cd);
        }
      }
      let softRepeatNotes = 0;
      for (const [k, list] of tcCards.entries()) {
        const [tid, cid] = k.split('|');
        const t = S.teachers.find(x => x.id === tid);
        const cls = S.classes.find(x => x.id === cid);
        if (!t || !cls) continue;
        let minBlkCnt = 0;
        let minHrsCnt = 0;
        let overBlockCard = null;
        let overBlockMinLen = 0;
        for (const cd of list) {
          const pats = effPats(S, cd);
          minBlkCnt += Math.min(...pats.map(p => p.split('+').length));
          minHrsCnt += (+cd.hours || 0);
          if (tcMaxRule && isRuleHard(tcMaxRule)) {
            const minMaxPiece = Math.min(...pats.map(p => Math.max(...p.split('+').map(Number))));
            if (minMaxPiece > tcMaxVal && !overBlockCard) {
              overBlockCard = cd;
              overBlockMinLen = minMaxPiece;
            }
          }
        }
        const tOp = openOf(S, t), cOp = classOpen(S, cls);
        const jointDays = [];
        for (let d = 0; d < D; d++) {
          if (tOp.per[d] > 0 && cOp.per[d] > 0) jointDays.push(d);
        }
        if (tcMaxRule && isRuleHard(tcMaxRule)) {
          if (overBlockCard) {
            out.push({
              lvl: 'err',
              msg: `${esc(t.name)} öğretmeninin ${esc(cls.name)} sınıfındaki ${esc(SN(S, overBlockCard.subj))} dersi ${overBlockMinLen} saatlik blok içeriyor; ancak “Bir öğretmenin bir sınıfta günlük azami ders saati” kuralı Zorunlu olarak en fazla ${tcMaxVal} saat seçili.`,
              sug: `Blok düzenini en fazla ${tcMaxVal} saatlik parçalara bölün veya Kural ve Kısıt Yönetimi’nde sınırı en az ${overBlockMinLen} saat / Yüksek Öncelik yapın.`,
              go: 'constraints'
            });
          } else if (minHrsCnt > jointDays.length * tcMaxVal) {
            out.push({
              lvl: 'err',
              msg: `${esc(t.name)} öğretmeninin ${esc(cls.name)} sınıfında haftalık toplam ${minHrsCnt} saat dersi var, ancak ortak açık gün sayısı ${jointDays.length} ve Zorunlu günlük azami sınır ${tcMaxVal} saat (en fazla ${jointDays.length * tcMaxVal} saat sığabilir).`,
              sug: `${esc(t.name)} öğretmenine kapalı gün açın, Kural ve Kısıt Yönetimi’nde sınırı ${Math.ceil(minHrsCnt / Math.max(1, jointDays.length))} saate çıkarın veya kuralı Yüksek Öncelik yapın.`,
              go: 'constraints'
            });
          }
        }
        if (minBlkCnt < 2) continue;
        if (tcDayRule && isRuleHard(tcDayRule) && minBlkCnt <= D && minBlkCnt > jointDays.length) {
          out.push({
            lvl: 'err',
            msg: `${esc(t.name)} öğretmeninin ${esc(cls.name)} sınıfında toplam ${minBlkCnt} ayrı ders bloğu var ve “Aynı sınıfa günde tek giriş” kuralı Zorunlu seçili, ancak ortak açık gün sayısı yalnızca ${jointDays.length}.`,
            sug: `${esc(t.name)} öğretmenine ${minBlkCnt - jointDays.length} gün açın veya Kural ve Kısıt Yönetimi’nde bu kuralı “Yüksek Öncelik” yapın.`,
            go: 'teachers',
            id: t.id
          });
        } else if (tcDayRule && !isRuleHard(tcDayRule) && list.length > 1 && minBlkCnt > jointDays.length && softRepeatNotes < 4) {
          softRepeatNotes++;
          out.push({
            lvl: 'info',
            msg: `${esc(t.name)} öğretmeninin ${esc(cls.name)} sınıfında ${list.length} farklı dersten toplam ${minBlkCnt} bloğu var, ancak ortak açık gün sayısı ${jointDays.length}. Bu sınıfa en az ${minBlkCnt - jointDays.length} günde 2 kez girecektir (art arda gelmeme kuralı araya en az 1 saat koyar).`
          });
        }
        if (tcGapRule && isRuleHard(tcGapRule) && jointDays.length === 1 && minBlkCnt >= 2) {
          const d0 = jointDays[0];
          const clsClosed = new Set(cls.closed || []);
          let firstOpen = -1, lastOpen = -1;
          for (let p = 0; p < P; p++) {
            if (((t.av || {})[d0 + '-' + p] || 0) !== 1 && !clsClosed.has(d0 + '-' + p)) {
              if (firstOpen < 0) firstOpen = p;
              lastOpen = p;
            }
          }
          const span = firstOpen >= 0 ? (lastOpen - firstOpen + 1) : 0;
          if (minHrsCnt + (minBlkCnt - 1) > span) {
            out.push({
              lvl: 'err',
              msg: `${esc(t.name)} öğretmeni ${esc(cls.name)} sınıfına yalnızca tek açık günde (${minBlkCnt} ayrı blok, ${minHrsCnt} saat) girebiliyor; Zorunlu “en az 1 saat ara” kuralıyla ${span} saatlik aralığa sığamaz.`,
              sug: 'Öğretmene ek bir gün açın veya “Aynı sınıfta iki ayrı ders art arda gelmesin” kuralını Yüksek Öncelik yapın.',
              go: 'constraints'
            });
          }
        }
      }
    }

    // İmkânsız Blok Paritesi / Bitişik Saat Kapasitesi Ön-Kontrolü (örn. 7 saatlik 5 günde 16×2 sa sığmaz)
    const lunchAfter = Number(S.school.lunchAfter || 0);
    const lunchHard = S.rules.some(r => r.type === 'lunch' && isRuleHard(r));
    const maxSegCap = (avObj, dmaxVal, minLen) => {
      const av = avObj || {};
      const effDmax = Number(dmaxVal) > 0 ? Math.min(P, Number(dmaxVal)) : P;
      let cap = 0;
      for (let d = 0; d < D; d++) {
        let run = 0, dayCap = 0;
        for (let p = 0; p < P; p++) {
          if (lunchHard && lunchAfter > 0 && p === lunchAfter && run > 0) {
            dayCap += Math.floor(run / minLen);
            run = 0;
          }
          if ((av[d + '-' + p] || 0) !== 1) run++;
          else if (run > 0) { dayCap += Math.floor(run / minLen); run = 0; }
        }
        if (run > 0) dayCap += Math.floor(run / minLen);
        cap += Math.min(Math.floor(effDmax / minLen), dayCap);
      }
      return cap;
    };
    const cardMinBlocksGe = (cd, minLen) => {
      const pats = effPats(S, cd);
      let best = Infinity;
      for (const pat of pats) {
        const cnt = pat.split('+').map(Number).filter(h => h >= minLen).length;
        if (cnt < best) best = cnt;
      }
      return Number.isFinite(best) ? best : 0;
    };
    for (const c of S.classes) {
      const clsCards = S.cards.filter(cd => cd.classId === c.id && !cd.studentGroupId);
      if (!clsCards.length) continue;
      for (let minLen = 2; minLen <= P; minLen++) {
        let need = 0;
        for (const cd of clsCards) need += cardMinBlocksGe(cd, minLen);
        if (!need) continue;
        const cap = maxSegCap(c.av, P, minLen);
        if (need > cap) {
          out.push({
            lvl: 'err',
            msg: `${esc(c.name)}: En az ${need} adet ${minLen}+ saatlik blok var, ancak açık bitişik ders saatlerine en fazla ${cap} adet sığabiliyor (ör. ${P} saatlik günde en fazla ${Math.floor(P / minLen)} adet ${minLen} saatlik blok yer alır).`,
            sug: `Ders Görevlendirmeleri veya Dersler ve Bloklar menüsünde bazı ${minLen} saatlik blokları 1+1 olarak bölün (ya da Otomatik Blok modunu açın).`,
            go: 'assignments'
          });
          break;
        }
      }
    }
    for (const x of T) {
      if (!x.load) continue;
      const tCards = S.cards.filter(cd => cd.teacherId === x.t.id || cd.coTeacherId === x.t.id);
      for (let minLen = 2; minLen <= P; minLen++) {
        let need = 0;
        for (const cd of tCards) need += cardMinBlocksGe(cd, minLen);
        if (!need) continue;
        const cap = maxSegCap(x.t.av, x.t.dmax || P, minLen);
        if (need > cap) {
          out.push({
            lvl: 'err',
            msg: `${esc(x.t.name)}: En az ${need} adet ${minLen}+ saatlik blok atanmış, ancak öğretmenin açık bitişik saatlerine en fazla ${cap} adet sığabiliyor.`,
            sug: `Öğretmenin kapalı saatlerini açın veya bazı ${minLen} saatlik blokları 1+1 olarak bölün.`,
            go: 'teachers',
            id: x.t.id
          });
          break;
        }
      }
    }

    // Hall Gün Grubu Kapasite Kontrolü
    const found = [];
    for (let mask = 1; mask < (1 << D); mask++) {
      if (found.some(f => (f & mask) === f)) continue;
      let demand = 0, room = 0;
      for (const x of C) {
        let inD = 0, outD = 0;
        x.op.per.forEach((v, d) => { if (mask >> d & 1) inD += v; else outD += v; });
        room += inD; demand += Math.max(0, x.h - outD);
      }
      let supply = 0, tneed = 0; const lack = [], needers = [];
      for (const x of T) {
        if (!x.load) continue;
        let inD = 0, outD = 0, fullIn = 0;
        x.op.per.forEach((v, d) => { if (mask >> d & 1) { inD += v; fullIn += Math.min(P, +x.t.dmax || P); } else outD += v; });
        supply += Math.min(x.load, inD);
        const nd = Math.max(0, x.load - outD); tneed += nd;
        if (nd > 0) needers.push(x);
        const gain = Math.min(x.load, fullIn) - Math.min(x.load, inD);
        if (gain > 0) lack.push({ x, gain });
      }
      if (demand > supply) {
        found.push(mask); lack.sort((a, b) => b.gain - a.gain);
        out.push({
          lvl: 'err', grp: true, go: 'teachers', id: lack[0] && lack[0].x.t.id,
          msg: `${dayList(S, mask)}: sınıflarda bu günlerde en az ${demand} ders saati dolmalı, ama açık öğretmenler en fazla ${supply} saat girebilir (${demand - supply} saat eksik).`,
          sug: lack.length ? 'Öneri: ' + lack.slice(0, 3).map(l => `${esc(l.x.t.name)} kapalı saatlerini açarsa +${l.gain} saat`).join('; ') + '.' : 'Bu günlerde sınıf saatlerini azaltın.'
        });
      } else if (tneed > room) {
        found.push(mask);
        out.push({
          lvl: 'err', grp: true, go: 'teachers', id: needers[0] && needers[0].t.id,
          msg: `${dayList(S, mask)}: ${needers.map(x => esc(x.t.name)).slice(0, 4).join(', ')} başka günlere sığmayan toplam ${tneed} saati bu günlere koymak zorunda, ama sınıflarda ${room} saat var.`,
          sug: 'Öneri: bu öğretmenlerin diğer günlerdeki kapalı saatlerinden bazılarını açın.'
        });
      }
    }

    const ST = typeOf(S);
    if (ST) {
      const secBad = [], totBad = [];
      for (const c of S.classes) {
        if (gIdx(ST, c.grade) < 0) continue;
        const st = clsStat(S, c);
        if (st.lim && st.s !== st.lim) secBad.push(esc(c.name) + ' ' + st.s + '/' + st.lim);
        if (st.tg && st.tot !== st.tg) totBad.push(esc(c.name) + ' ' + st.tot + '/' + st.tg);
      }
      if (secBad.length) out.push({ lvl: 'warn', msg: `${secBad.length} şubede seçmeli ders saati çizelgeyle tutmuyor: ${secBad.slice(0, 6).join(', ')}${secBad.length > 6 ? '…' : ''}.`, sug: 'Ders Görevlendirmeleri adımında seçmeli havuzundan düzenleyin.', go: 'assignments' });
      if (totBad.length) out.push({ lvl: 'info', msg: `${totBad.length} şubenin haftalık toplamı çizelgeden farklı: ${totBad.slice(0, 6).join(', ')}${totBad.length > 6 ? '…' : ''}.`, go: 'assignments' });
    }

    const lk = lockedIds(S);
    if (lk.length) {
      const bad = [];
      for (const t of S.teachers) bad.push(...lockedInClosed(S, 'tch', t.id).map(x => x.txt + ' (' + esc(t.name) + ' bu saatte kapalı)'));
      for (const c of S.classes) bad.push(...lockedInClosed(S, 'cls', c.id).map(x => x.txt + ' (sınıfın bu saati kapalı)'));
      if (bad.length) out.push({ lvl: 'err', msg: `${bad.length} kilitli ders kapalı bir saatte duruyor: ${bad.slice(0, 3).join('; ')}.`, sug: 'Saati açın ya da Dağıtım ekranında kilidi açıp taşıyın.', go: 'auto_schedule' });
      const cm2 = cardMap(S), le = { t: new Set(), c: new Set() };
      for (const k of lk) { const cd = cm2.get(k.split(':')[0]); if (cd) { le.c.add(cd.classId); if (cd.teacherId) le.t.add(cd.teacherId); } }
      for (const x of lockImpact(S, lk, le).slice(0, 6)) out.push({ lvl: 'err', msg: esc(x.msg), sug: 'Kilitli derslerden birini taşıyın, kilidini açın ya da kapalı saatleri gevşetin.', go: x.kind === 't' ? 'teachers' : 'classes', id: x.id });
    }

    for (const al of assignmentAlerts(S)) {
      if (al.type === 'dup_rehber' || al.type === 'rehber_mismatch' || al.type === 'admin_rehber') {
        out.push({ lvl: al.lvl, msg: al.msg, sug: al.sug, go: al.go, id: al.id });
      }
    }

    const vtc = tcAll(S);
    if (vtc.length) out.push({ lvl: 'warn', msg: `${vtc.length} ders, sınıf başına öğretmen ders sınırını aşıyor (ör. ${esc(vtc[0].t.name)}: ${esc(cName(S, vtc[0].c.classId))} ${vtc[0].v.h}/${vtc[0].v.r.max} sa).`, sug: 'Kural ve Kısıt Yönetimi adımındaki “yeniden ata” düğmesini kullanın.', go: 'constraints' });

    const order = { err: 0, warn: 1, info: 2 };
    return out.sort((a, b) => order[a.lvl] - order[b.lvl]);
  }

  function quality(S) {
    const D = +S.school.D, P = +S.school.P, o = occ(S), L = loads(S);
    return S.teachers.map(t => {
      const G = o.tG[t.id] || {}, per = [];
      let gaps = 0, maxc = 0, pv = 0, days = 0;
      for (let d = 0; d < D; d++) {
        let n = 0, f = -1, l = -1, run = 0;
        for (let p = 0; p < P; p++) {
          const c = G[d + '-' + p];
          if (c) { n++; if (f < 0) f = p; l = p; run++; maxc = Math.max(maxc, run); if ((t.av || {})[d + '-' + p] === 2) pv++; }
          else run = 0;
        }
        per.push(n); if (n) { days++; gaps += l - f + 1 - n; }
      }
      return { t, load: L[t.id] || 0, per, days, gaps, maxc, pv };
    });
  }

  /* ---------- Dağıtım Sonrası Kural ve Kısıt Uyum Analizi ---------- */
  const RULE_LEVEL_LABEL = { HARD: 'Zorunlu', HIGH: 'Yüksek öncelik', NORMAL: 'Normal', PREFERENCE: 'Tercih' };
  const RULE_LEVEL_W = { HARD: 3, HIGH: 2, NORMAL: 1.5, PREFERENCE: 1 };
  function analyzeRuleCompliance(S) {
    const D = +S.school.D || 5, P = +S.school.P || 8, GN = EP.GUN || ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    const m = buildModel(S), cm = cardMap(S), MAXI = 60;
    const tNm = i => (i >= 0 && S.teachers[i] ? S.teachers[i].name : 'Öğretmen yok');
    const cNm = i => (S.classes[i] ? S.classes[i].name : '?');
    const tId = i => (i >= 0 && S.teachers[i] ? S.teachers[i].id : '');
    const cId = i => (S.classes[i] ? S.classes[i].id : '');
    const pl = [];
    let totalHours = 0, placedHours = 0;
    m.bid.forEach((id, i) => {
      const b = m.blocks[i], p = S.place[id];
      totalHours += b.len;
      if (!p || p.d >= D || p.d < 0 || p.p + b.len > P) return;
      placedHours += b.len;
      const card = cm.get(id.split(':')[0]);
      pl.push({ i, id, b, d: +p.d, p: +p.p, len: b.len, lock: !!p.lock, card, roomId: p.roomId || (card && card.roomId) || '' });
    });
    const out = { hasSchedule: pl.length > 0, placedBlocks: pl.length, totalBlocks: m.blocks.length, placedHours, totalHours, rules: [] };
    if (!pl.length) { out.overallPct = 0; out.hardTotal = 0; out.hardPassed = 0; out.softTotal = 0; out.softPassed = 0; out.forcedCount = 0; out.flexCount = 0; return out; }
    const sjName = (c) => (c ? SN(S, c.subj) : '?');
    const where = x => `${GN[x.d] || (x.d + 1) + '. gün'} ${x.p + 1}${x.len > 1 ? '–' + (x.p + x.len) : ''}. ders`;
    const ruleOf = type => (S.rules || []).find(r => r.type === type);
    const lvOf = r => (r ? (r.level || defaultRuleLevel(r.type)) : 'HARD');
    const push = (row) => {
      row.items = (row.items || []).slice(0, MAXI);
      row.forced = row.forced || 0;
      row.violated = Math.max(0, row.checked - row.satisfied);
      row.pct = row.checked ? Math.round(1000 * row.satisfied / row.checked) / 10 : 100;
      if (!row.on) row.status = 'off';
      else if (row.violated - row.forced <= 0) row.status = 'ok';
      else row.status = row.level === 'HARD' ? 'err' : 'warn';
      row.levelLabel = row.on ? (RULE_LEVEL_LABEL[row.level] || row.level) : 'Kapalı';
      out.rules.push(row);
    };

    /* 1) Temel çakışmasızlık & kapalı saat */
    {
      const items = []; let bad = 0;
      const cOcc = {}, tOcc = {}, rOcc = {};
      const clsClosed = S.classes.map(c => new Set(c.closed || []));
      for (const x of pl) {
        let ok = true;
        for (let k = 0; k < x.len; k++) {
          const key = x.d + '-' + (x.p + k);
          const ck = x.b.c + '|' + key;
          if (cOcc[ck]) { ok = false; items.push({ text: `${cNm(x.b.c)}: ${GN[x.d]} ${x.p + k + 1}. ders sınıf çakışması`, classId: cId(x.b.c), day: x.d }); }
          cOcc[ck] = 1;
          const tids = [];
          if (x.b.t >= 0) tids.push(tId(x.b.t));
          if (x.card && x.card.coTeacherId && x.card.coTeacherId !== tId(x.b.t)) tids.push(x.card.coTeacherId);
          for (const tid of tids) {
            const tk = tid + '|' + key;
            if (tOcc[tk]) { ok = false; const t = S.teachers.find(z => z.id === tid); items.push({ text: `${t ? t.name : '?'}: ${GN[x.d]} ${x.p + k + 1}. ders öğretmen çakışması`, teacherId: tid, day: x.d }); }
            tOcc[tk] = 1;
            const t = S.teachers.find(z => z.id === tid);
            if (t && (t.av || {})[key] === 1) { ok = false; items.push({ text: `${t.name}: kapalı saate ders (${GN[x.d]} ${x.p + k + 1}. ders · ${cNm(x.b.c)} ${sjName(x.card)})`, teacherId: tid, day: x.d }); }
          }
          if (x.roomId) {
            const rk = x.roomId + '|' + key;
            if (rOcc[rk]) { ok = false; const r = (S.rooms || []).find(z => z.id === x.roomId); items.push({ text: `${r ? r.name : 'Derslik'}: ${GN[x.d]} ${x.p + k + 1}. ders derslik çakışması`, classId: cId(x.b.c), day: x.d }); }
            rOcc[rk] = 1;
          }
          if (clsClosed[x.b.c] && clsClosed[x.b.c].has(key)) { ok = false; items.push({ text: `${cNm(x.b.c)}: kapalı saate ders (${GN[x.d]} ${x.p + k + 1}. ders · ${sjName(x.card)})`, classId: cId(x.b.c), day: x.d }); }
        }
        if (!ok) bad++;
      }
      push({ key: 'core', title: 'Çakışmasızlık & Kapalı Saat Koruması', desc: 'Öğretmen, sınıf ve derslik çakışması olmaması; kapalı saatlere ders yerleşmemesi.', on: true, level: 'HARD', unit: 'blok', checked: pl.length, satisfied: pl.length - bad, items });
    }

    /* 2) Yerleşim tamamlanma */
    {
      const items = [];
      const placedSet = new Set(pl.map(x => x.id));
      m.bid.forEach((id, i) => {
        if (placedSet.has(id)) return;
        const b = m.blocks[i], card = cm.get(id.split(':')[0]);
        items.push({ text: `${cNm(b.c)} · ${sjName(card)} (${b.len} sa) · ${tNm(b.t)} — yerleşmedi`, teacherId: tId(b.t), classId: cId(b.c) });
      });
      push({ key: 'placed', title: 'Yerleşim Tamamlanma', desc: 'Tüm ders bloklarının haftalık programa yerleşmesi.', on: true, level: 'HARD', unit: 'blok', checked: m.blocks.length, satisfied: pl.length, items });
    }

    /* 3) Farklı gün kuralı (aynı dersin blokları) */
    {
      const r = ruleOf('diff'), lv = lvOf(r), items = [];
      const byL = new Map();
      m.bid.forEach((id, i) => { const b = m.blocks[i]; (byL.get(b.l) || byL.set(b.l, { n: 0, xs: [] }).get(b.l)).n++; });
      for (const x of pl) byL.get(x.b.l).xs.push(x);
      let checked = 0, sat = 0, forced = 0;
      for (const [, g] of byL) {
        if (g.n < 2 || g.xs.length < 2) continue;
        checked++;
        const days = new Set(g.xs.map(x => x.d));
        if (days.size === g.xs.length) { sat++; continue; }
        const x0 = g.xs[0], isForced = g.n > D;
        if (isForced) forced++;
        const cnt = {}; g.xs.forEach(x => { cnt[x.d] = (cnt[x.d] || 0) + 1; });
        const dd = Object.keys(cnt).filter(d => cnt[d] > 1).map(d => GN[d]).join(', ');
        items.push({ text: `${cNm(x0.b.c)} · ${sjName(x0.card)}: ${dd} gününde aynı dersin ${g.xs.length - days.size + 1}+ bloğu${isForced ? ' (blok sayısı gün sayısından fazla — mecburi)' : ''}`, classId: cId(x0.b.c), teacherId: tId(x0.b.t), day: +Object.keys(cnt).find(d => cnt[d] > 1), forced: isForced });
      }
      push({ key: 'diff', title: 'Farklı Gün Kuralı (Aynı Dersin Blokları)', desc: 'Çok bloklu bir dersin blokları farklı günlere yayılır.', on: Boolean(r && r.on), level: lv, unit: 'ders', checked, satisfied: sat, forced, items });
    }

    /* 4) Aynı sınıfa günde tek giriş (tc_day) + 5) art arda gelmeme (tc_gap) + 5b) günlük azami ders saati (tc_max_h) */
    {
      const r1 = ruleOf('tc_day'), r2 = ruleOf('tc_gap'), r3 = ruleOf('tc_max_h');
      const maxH = Math.max(1, Math.floor(Number((r3 && r3.max) || 2)));
      const pairs = new Map();
      const ensurePair = (tiIdx, ciIdx) => {
        const k = tiIdx + '|' + ciIdx;
        let g = pairs.get(k);
        if (!g) { g = { t: tiIdx, c: ciIdx, n: 0, totAssignedHrs: 0, forcedBlkExcess: 0, xs: [] }; pairs.set(k, g); }
        return g;
      };
      const tIdxById = new Map((S.teachers || []).map((t, idx) => [t.id, idx]));
      m.bid.forEach((id, i) => {
        const b = m.blocks[i];
        const card = cm.get(id.split(':')[0]);
        const tIndices = [];
        if (b.t >= 0) tIndices.push(b.t);
        if (card && card.coTeacherId) {
          const coIdx = tIdxById.get(card.coTeacherId);
          if (coIdx != null && coIdx !== b.t) tIndices.push(coIdx);
        }
        for (const tiIdx of tIndices) {
          const g = ensurePair(tiIdx, b.c);
          g.n++;
          g.totAssignedHrs += b.len;
          if (b.len > maxH) {
            const minMaxPiece = card ? Math.min(...effPats(S, card).map(p => Math.max(...p.split('+').map(Number)))) : b.len;
            if (minMaxPiece > maxH) g.forcedBlkExcess += (b.len - maxH);
          }
        }
      });
      for (const x of pl) {
        const tIndices = [];
        if (x.b.t >= 0) tIndices.push(x.b.t);
        if (x.card && x.card.coTeacherId) {
          const coIdx = tIdxById.get(x.card.coTeacherId);
          if (coIdx != null && coIdx !== x.b.t) tIndices.push(coIdx);
        }
        for (const tiIdx of tIndices) ensurePair(tiIdx, x.b.c).xs.push(x);
      }
      const classes = S.classes, teachers = S.teachers;
      const dayOpenT = (t, d) => { for (let p = 0; p < P; p++) if (((t.av || {})[d + '-' + p]) !== 1) return true; return false; };
      const dayOpenC = (c, d) => { const cl = new Set(c.closed || []); for (let p = 0; p < P; p++) if (!cl.has(d + '-' + p)) return true; return false; };
      let ck1 = 0, sat1 = 0, forced1 = 0; const it1 = [];
      let ck2 = 0, sat2 = 0; const it2 = [];
      let ck3 = 0, sat3 = 0, forced3 = 0; const it3 = [];
      for (const [, g] of pairs) {
        if (!g.xs.length) continue;
        const t = teachers[g.t], c = classes[g.c];
        if (!t || !c) continue;
        let joint = 0; for (let d = 0; d < D; d++) if (dayOpenT(t, d) && dayOpenC(c, d)) joint++;
        const byD = {}; g.xs.forEach(x => (byD[x.d] = byD[x.d] || []).push(x));

        // 5b) Bir öğretmenin bir sınıfta günlük azami ders saati (en fazla X saat)
        ck3++;
        const placedPairHrs = g.xs.reduce((s, x) => s + x.len, 0);
        const overDays = Object.keys(byD)
          .map(d => ({ d: +d, hrs: byD[d].reduce((s, x) => s + x.len, 0), xs: byD[d] }))
          .filter(e => e.hrs > maxH)
          .sort((a, b) => a.d - b.d);
        if (!overDays.length) {
          sat3++;
        } else {
          const capForcedExcess = Math.max(0, placedPairHrs - Math.max(1, joint) * maxH);
          const minForcedExcess = Math.max(capForcedExcess, g.forcedBlkExcess);
          const actualExcess = overDays.reduce((s, e) => s + (e.hrs - maxH), 0);
          const isForced3 = lvOf(r3) !== 'HARD' && minForcedExcess > 0 && actualExcess <= minForcedExcess;
          if (isForced3) forced3++;
          const reason3 = isForced3
            ? (g.forcedBlkExcess >= actualExcess
              ? ` — mecburi (tekil blok uzunluğu ${maxH} saatten büyük)`
              : ` — mecburi (toplam ${placedPairHrs} saat, ortak açık gün ${joint})`)
            : (lvOf(r3) !== 'HARD' && minForcedExcess > 0
              ? ` — ${minForcedExcess} sa mecburi, ${actualExcess - minForcedExcess} sa esnetildi`
              : (lvOf(r3) === 'HARD' ? ' — sınır ihlali' : ' — esnetildi'));
          it3.push({
            text: `${t.name} → ${c.name}: ${overDays.map(e => `${GN[e.d]} ${e.hrs} saat (${e.xs.map(x => `${sjName(x.card)} ${x.len} sa`).join(' + ')})`).join('; ')} (sınır: en fazla ${maxH} saat)${reason3}`,
            teacherId: t.id,
            classId: c.id,
            day: overDays[0].d,
            forced: isForced3
          });
        }

        if (g.n < 2 || g.xs.length < 2) continue;
        const minRep = Math.max(0, g.xs.length - Math.max(1, joint));
        const rep = g.xs.length - Object.keys(byD).length;
        ck1++;
        if (rep === 0) sat1++;
        else {
          const isForced = rep <= minRep;
          if (isForced) forced1++;
          const dd = Object.keys(byD).filter(d => byD[d].length > 1);
          it1.push({ text: `${t.name} → ${c.name}: ${dd.map(d => GN[d] + ' (' + byD[d].length + ' giriş: ' + byD[d].map(x => sjName(x.card)).join(', ') + ')').join('; ')}${isForced ? ` — mecburi (${g.xs.length} blok, ortak açık gün ${joint})` : minRep > 0 ? ` — ${minRep} tekrar mecburi, ${rep - minRep} esnetildi` : ' — esnetildi'}`, teacherId: t.id, classId: c.id, day: +dd[0], forced: isForced });
        }
        for (const d of Object.keys(byD)) {
          const xs = byD[d].sort((a, b) => a.p - b.p);
          for (let k = 1; k < xs.length; k++) {
            ck2++;
            const a = xs[k - 1], b = xs[k];
            if (b.p > a.p + a.len - 1 + 1) sat2++;
            else it2.push({ text: `${t.name} → ${c.name}: ${GN[d]} ${a.p + 1}${a.len > 1 ? '–' + (a.p + a.len) : ''}. (${sjName(a.card)}) ve ${b.p + 1}${b.len > 1 ? '–' + (b.p + b.len) : ''}. ders (${sjName(b.card)}) art arda`, teacherId: t.id, classId: c.id, day: +d });
          }
        }
      }
      push({ key: 'tc_day', title: 'Aynı Sınıfa Günde Tek Giriş (Dersleri Farklı Günlere Yay)', desc: 'Öğretmenin aynı sınıftaki tüm dersleri (branş + branş dışı) farklı günlere yayılır. Kapalı günler nedeniyle matematiksel olarak kaçınılmaz tekrarlar "mecburi" sayılır.', on: Boolean(r1 && r1.on), level: lvOf(r1), unit: 'öğretmen-sınıf', checked: ck1, satisfied: sat1, forced: forced1, items: it1 });
      push({ key: 'tc_gap', title: 'Aynı Sınıfta Art Arda Ders Olmasın (En Az 1 Saat Ara)', desc: 'Aynı gün aynı sınıfa ikinci kez giriliyorsa iki ders arasında en az 1 ders saati ara bulunur.', on: Boolean(r2 && r2.on), level: lvOf(r2), unit: 'tekrar giriş', checked: ck2, satisfied: sat2, items: it2 });
      push({ key: 'tc_max_h', title: `Bir Öğretmenin Bir Sınıfta Günlük Azami Ders Saati (En Fazla ${maxH} Saat)`, desc: `Bir öğretmenin aynı sınıfta bir günde (branş ve branş dışı tüm dersleri toplamı) en fazla ${maxH} saat derse girmesi.`, on: Boolean(r3 && r3.on), level: lvOf(r3), unit: 'öğretmen-sınıf', checked: ck3, satisfied: sat3, forced: forced3, items: it3 });
    }

    /* 6) Öğle arası blok koruması */
    {
      const r = ruleOf('lunch'), la = Number(S.school.lunchAfter || 0), items = [];
      let ck = 0, sat = 0;
      if (la > 0 && la < P) for (const x of pl) {
        if (x.len < 2) continue; ck++;
        if (x.p < la && x.p + x.len > la) items.push({ text: `${cNm(x.b.c)} · ${sjName(x.card)} (${tNm(x.b.t)}): ${where(x)} öğle arasını bölüyor`, classId: cId(x.b.c), teacherId: tId(x.b.t), day: x.d });
        else sat++;
      }
      push({ key: 'lunch', title: 'Öğle Arası Blok Koruması', desc: `Çok saatli bloklar öğle arası (${la || '—'}. dersten sonra) ile bölünmez.`, on: Boolean(r && r.on), level: lvOf(r), unit: 'blok', checked: ck, satisfied: sat, items });
    }

    /* 7) Saat yasakları & 8) Aynı gün olmasın çiftleri */
    for (const r of (S.rules || []).filter(z => z.type === 'forbid')) {
      const per = new Set((r.periods || []).map(Number)), items = []; let ck = 0, sat = 0;
      for (const x of pl) {
        if (!x.card || x.card.subj !== r.a) continue;
        for (let k = 0; k < x.len; k++) {
          ck++;
          if (per.has(x.p + k)) items.push({ text: `${cNm(x.b.c)} · ${SN(S, r.a)}: ${GN[x.d]} ${x.p + k + 1}. ders yasaklı saatte`, classId: cId(x.b.c), teacherId: tId(x.b.t), day: x.d });
          else sat++;
        }
      }
      push({ key: 'forbid:' + r.id, title: `Saat Yasağı: ${SN(S, r.a)}`, desc: `${SN(S, r.a)} dersi ${[...per].sort((a, b) => a - b).map(p => p + 1).join(', ')}. saatlerde yapılmaz.`, on: Boolean(r.on), level: lvOf(r), unit: 'ders saati', checked: ck, satisfied: sat, items });
    }
    for (const r of (S.rules || []).filter(z => z.type === 'pair')) {
      const items = []; let ck = 0, sat = 0;
      S.classes.forEach((c, ci) => {
        const A = pl.filter(x => x.b.c === ci && x.card && x.card.subj === r.a), B = pl.filter(x => x.b.c === ci && x.card && x.card.subj === r.b);
        if (!A.length || !B.length) return;
        ck++;
        const dA = new Set(A.map(x => x.d)), common = [...new Set(B.map(x => x.d))].filter(d => dA.has(d));
        if (!common.length) sat++;
        else items.push({ text: `${c.name}: ${SN(S, r.a)} ve ${SN(S, r.b)} aynı gün (${common.map(d => GN[d]).join(', ')})`, classId: c.id, day: common[0] });
      });
      push({ key: 'pair:' + r.id, title: `Aynı Gün Olmasın: ${SN(S, r.a)} / ${SN(S, r.b)}`, desc: 'İki ders aynı şubede aynı güne denk gelmez.', on: Boolean(r.on), level: lvOf(r), unit: 'şube', checked: ck, satisfied: sat, items });
    }

    /* 9) Sınıf başına öğretmen ders sınırı */
    {
      const rs = (S.rules || []).filter(z => z.type === 'tclass');
      if (rs.length) {
        const on = rs.some(z => z.on);
        const vio = on ? tcAll(S) : [];
        const covered = S.cards.filter(c => { const t = S.teachers.find(x => x.id === c.teacherId); return t && tcRulesFor(S, t).length; });
        push({ key: 'tclass', title: 'Sınıf Başına Öğretmen Ders Sınırı', desc: 'Bir öğretmenin bir şubede okutabileceği azami saat sınırı.', on, level: 'HARD', unit: 'ders kartı', checked: covered.length, satisfied: covered.length - vio.length, items: vio.map(v => ({ text: `${v.t.name} → ${cName(S, v.c.classId)} ${SN(S, v.c.subj)}: ${v.v.h} sa (sınır ${v.v.r.max})`, teacherId: v.t.id, classId: v.c.classId })) });
      }
    }

    /* 10) Öğretmen günlük / ardışık / haftalık sınırlar */
    {
      const o = occ(S), L = loads(S), wk = schoolWeeklyMax(S), items = []; let ck = 0, sat = 0;
      for (const t of S.teachers) {
        const G = o.tG[t.id] || {}; if (!Object.keys(G).length) continue;
        ck++; let ok = true;
        const dmax = Math.max(1, Math.min(P, +t.dmax || P)), cmax = +t.cmax || 0, wmax = +t.wmax || wk;
        for (let d = 0; d < D; d++) {
          let n = 0, run = 0, mr = 0;
          for (let p = 0; p < P; p++) { if (G[d + '-' + p]) { n++; run++; mr = Math.max(mr, run); } else run = 0; }
          if (n > dmax) { ok = false; items.push({ text: `${t.name}: ${GN[d]} ${n} ders (günlük sınır ${dmax})`, teacherId: t.id, day: d }); }
          if (cmax > 0 && mr > cmax) { ok = false; items.push({ text: `${t.name}: ${GN[d]} ${mr} ardışık ders (sınır ${cmax})`, teacherId: t.id, day: d }); }
        }
        if (wmax && (L[t.id] || 0) > wmax) { ok = false; items.push({ text: `${t.name}: haftalık ${L[t.id]} saat (sınır ${wmax})`, teacherId: t.id }); }
        if (ok) sat++;
      }
      push({ key: 'tlimits', title: 'Öğretmen Günlük / Ardışık / Haftalık Sınırları', desc: 'Öğretmen kartındaki günlük en çok, ardışık en çok ve haftalık en çok ders sınırları.', on: true, level: 'HARD', unit: 'öğretmen', checked: ck, satisfied: sat, items });
    }

    /* 11) Tercihen boş saatler */
    {
      const o = occ(S), items = []; let ck = 0, sat = 0;
      for (const t of S.teachers) {
        const G = o.tG[t.id] || {};
        for (const k in (t.av || {})) {
          if (t.av[k] !== 2) continue;
          const [d, p] = k.split('-').map(Number); if (d >= D || p >= P) continue;
          ck++;
          if (G[k]) items.push({ text: `${t.name}: ${GN[d]} ${p + 1}. ders (tercihen boş) → ${G[k].card ? cName(S, G[k].card.classId) + ' ' + SN(S, G[k].card.subj) : 'ders'}`, teacherId: t.id, day: d });
          else sat++;
        }
      }
      if (ck) push({ key: 'pref', title: 'Öğretmen Tercihen Boş Saatleri', desc: 'Müsaitlikte "tercihen boş" işaretlenen saatlerin boş bırakılması.', on: true, level: 'PREFERENCE', unit: 'saat', checked: ck, satisfied: sat, items });
    }

    /* 12) Boş gün hedefleri */
    {
      const o = occ(S), items = []; let ck = 0, sat = 0;
      for (const t of S.teachers) {
        const want = Math.max(0, Math.min(D - 1, Number(t.wantFreeDays || 0))); if (!want) continue;
        const G = o.tG[t.id] || {}; let busy = 0;
        for (let d = 0; d < D; d++) { for (let p = 0; p < P; p++) if (G[d + '-' + p]) { busy++; break; } }
        const free = D - busy; ck++;
        if (free >= want) sat++;
        else items.push({ text: `${t.name}: hedef ${want} boş gün, sağlanan ${free}`, teacherId: t.id });
      }
      if (ck) push({ key: 'freeday', title: 'Öğretmen Boş Gün Hedefleri', desc: 'Öğretmenler sayfasında belirlenen 1–4 boş gün hedefleri.', on: true, level: 'NORMAL', unit: 'öğretmen', checked: ck, satisfied: sat, items });
    }

    /* 13) Ana / akademik derslerin verimli (sabah / öğle öncesi) saatlere dağılımı */
    if (P >= 5) {
      const r = ruleOf('heavy_morning'), hSet = new Set(heavySubjectKeys(S));
      if (hSet.size) {
        const lateStart = Math.max(1, P - 2), items = [];
        let ck = 0, sat = 0, forced = 0;
        const clsEarlyCap = new Map(), clsHeavyTot = new Map(), clsLateSeen = new Map();
        const tEarlyCap = new Map(), tHeavyTot = new Map(), tLateSeen = new Map();
        S.classes.forEach((c, ci) => {
          const cl = new Set(c.closed || []); let cap = 0;
          for (let d = 0; d < D; d++) for (let p = 0; p < lateStart; p++) if (!cl.has(d + '-' + p)) cap++;
          clsEarlyCap.set(ci, cap);
        });
        S.teachers.forEach((t, ti) => {
          let cap = 0;
          for (let d = 0; d < D; d++) for (let p = 0; p < lateStart; p++) if (((t.av || {})[d + '-' + p]) !== 1) cap++;
          tEarlyCap.set(ti, cap);
        });
        for (const x of pl) {
          if (!x.card || !hSet.has(x.card.subj)) continue;
          clsHeavyTot.set(x.b.c, (clsHeavyTot.get(x.b.c) || 0) + x.len);
          if (x.b.t >= 0) tHeavyTot.set(x.b.t, (tHeavyTot.get(x.b.t) || 0) + x.len);
        }
        for (const x of pl) {
          if (!x.card || !hSet.has(x.card.subj)) continue;
          for (let k = 0; k < x.len; k++) {
            ck++;
            if (x.p + k < lateStart) { sat++; continue; }
            const cMin = Math.max(0, (clsHeavyTot.get(x.b.c) || 0) - (clsEarlyCap.get(x.b.c) || 0));
            const tMin = x.b.t >= 0 ? Math.max(0, (tHeavyTot.get(x.b.t) || 0) - (tEarlyCap.get(x.b.t) || 0)) : 0;
            const cSeen = (clsLateSeen.get(x.b.c) || 0) + 1; clsLateSeen.set(x.b.c, cSeen);
            const tSeen = x.b.t >= 0 ? (tLateSeen.get(x.b.t) || 0) + 1 : 0; if (x.b.t >= 0) tLateSeen.set(x.b.t, tSeen);
            const isForced = cSeen <= cMin || (x.b.t >= 0 && tSeen <= tMin);
            if (isForced) forced++;
            items.push({ text: `${cNm(x.b.c)} · ${sjName(x.card)} (${tNm(x.b.t)}): ${GN[x.d]} ${x.p + k + 1}. ders${isForced ? ' (kapasite nedeniyle mecburi)' : ''}`, classId: cId(x.b.c), teacherId: tId(x.b.t), day: x.d, forced: isForced });
          }
        }
        if (ck) push({ key: 'heavy_morning', title: 'Ana Derslerin Sabah / Öğle Öncesine Önceliklendirilmesi', desc: `Temel akademik derslerin günün ilk ${lateStart} ders saatine önceliklendirilmesi (son 2 saatten kaçınma).`, on: Boolean(r && r.on), level: r ? (r.level || 'PREFERENCE') : 'PREFERENCE', unit: 'ders saati', checked: ck, satisfied: sat, forced, items });
      }
    }

    /* 13b) İkili öğretim (Sabahçı + Öğlenci) öğretmen devre geçiş uyumu */
    if (S.school && S.school.educationMode === 'dual_shift') {
      const items = []; let ck = 0, sat = 0;
      const byTD = new Map();
      for (const x of pl) {
        if (x.b.t < 0) continue;
        const sh = (S.classes[x.b.c] && S.classes[x.b.c].shift) || 'full';
        if (sh !== 'morning' && sh !== 'afternoon') continue;
        const k = x.b.t + '|' + x.d;
        const entry = byTD.get(k) || { t: x.b.t, d: x.d, m: false, a: false };
        if (sh === 'morning') entry.m = true; else entry.a = true;
        byTD.set(k, entry);
      }
      for (const [, e] of byTD) {
        ck++;
        if (!(e.m && e.a)) sat++;
        else items.push({ text: `${tNm(e.t)}: ${GN[e.d]} gününde hem Sabahçı hem Öğlenci devrede dersi var`, teacherId: tId(e.t), day: e.d });
      }
      if (ck) push({ key: 'dual_shift', title: 'İkili Öğretim Öğretmen Devre Uyumu', desc: 'Öğretmenlerin aynı günde hem sabahçı hem öğlenci devrede bölünmeden tek devrede toplanması.', on: true, level: 'PREFERENCE', unit: 'öğretmen-gün', checked: ck, satisfied: sat, items });
    }

    /* 14) Pencere (boş ders) özeti */
    {
      const q = quality(S).filter(x => x.days > 0), items = [];
      const sat = q.filter(x => x.gaps === 0).length;
      q.filter(x => x.gaps > 0).sort((a, b) => b.gaps - a.gaps).forEach(x => items.push({ text: `${x.t.name}: ${x.gaps} pencere (boş ders)`, teacherId: x.t.id }));
      push({ key: 'gaps', title: 'Öğretmen Pencere (Boş Ders) Durumu', desc: 'Gün içinde iki ders arasında boş saat kalmaması (penceresiz öğretmen oranı).', on: true, level: 'PREFERENCE', unit: 'öğretmen', checked: q.length, satisfied: sat, items, totalGaps: q.reduce((a, x) => a + x.gaps, 0) });
    }

    let wSum = 0, wPct = 0, hT = 0, hP = 0, sT = 0, sP = 0, forced = 0, flex = 0;
    for (const r of out.rules) {
      if (!r.on || !r.checked) continue;
      const w = RULE_LEVEL_W[r.level] || 1;
      const effSat = Math.min(r.checked, r.satisfied + r.forced);
      wSum += w; wPct += w * (100 * effSat / r.checked);
      forced += r.forced;
      if (r.level === 'HARD') { hT++; if (r.status === 'ok') hP++; }
      else { sT++; if (r.status === 'ok') sP++; flex += Math.max(0, r.violated - r.forced); }
    }
    out.overallPct = wSum ? Math.round(10 * wPct / wSum) / 10 : 100;
    out.hardTotal = hT; out.hardPassed = hP; out.softTotal = sT; out.softPassed = sP;
    out.forcedCount = forced; out.flexCount = flex;
    return out;
  }

  function editInfoFor(S, targetId) {
    const { m, c } = placedCore(S), i = m.bid.indexOf(targetId);
    if (i < 0) return null;
    const from = c.pos[i];
    if (from >= 0) c.unplace(i);
    const tg = new Set(c.cands[i].filter(s => c.valid(i, s))), sw = new Map();
    if (from >= 0) {
      const b = m.blocks[i];
      m.bid.forEach((id, j) => {
        if (j === i) return;
        const bj = m.blocks[j], sj = c.pos[j];
        if (sj < 0 || bj.c !== b.c || bj.len !== b.len) return;
        c.unplace(j); let ok = false;
        if (c.valid(i, sj)) { c.place(i, sj); ok = c.valid(j, from); c.unplace(i); }
        c.place(j, sj);
        if (ok) sw.set(id, sj);
      });
    }
    return { i, from, tg, sw, m };
  }

  /* e-Okul / Excel / CSV Toplu Veri İçe Aktarım Ayrıştırıcıları */
  function normTrKey(str) {
    return String(str || '')
      .replace(/^\uFEFF/, '')
      .toLocaleLowerCase('tr')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ı/g, 'i')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function splitDelimitedLine(line, delim) {
    const out = [];
    let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (ch === delim && !inQ) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function detectDelimiter(lines) {
    const sample = lines.slice(0, 6);
    const counts = { '\t': 0, ';': 0, ',': 0 };
    for (const l of sample) {
      counts['\t'] += (l.match(/\t/g) || []).length;
      counts[';'] += (l.match(/;/g) || []).length;
      counts[','] += (l.match(/,/g) || []).length;
    }
    if (counts['\t'] > 0 && counts['\t'] >= counts[';'] && counts['\t'] >= counts[',']) return '\t';
    if (counts[';'] > 0 && counts[';'] >= counts[',']) return ';';
    if (counts[','] > 0) return ',';
    return '\t';
  }

  function matchBranchName(rawBranch) {
    const cleaned = String(rawBranch || '').trim();
    if (!cleaned) return 'Matematik';
    const branches = Array.isArray(EP.BASE_BRANS) ? EP.BASE_BRANS : [];
    const exact = branches.find(b => b.toLocaleLowerCase('tr') === cleaned.toLocaleLowerCase('tr'));
    if (exact) return exact;
    const nk = normTrKey(cleaned);
    const byNorm = branches.find(b => normTrKey(b) === nk);
    if (byNorm) return byNorm;
    const partial = branches.find(b => normTrKey(b).includes(nk) || nk.includes(normTrKey(b)));
    return partial || cleaned;
  }

  function detectStaffRole(rawRole, branch) {
    const r = normTrKey(rawRole);
    if (r.includes('mudur yard') || r === 'md yrd' || r === 'my') return 'mudur_yardimcisi';
    if (r.includes('mudur')) return 'mudur';
    if (r.includes('rehber') || r.includes('pdr') || normTrKey(branch).includes('rehber')) return 'rehber';
    return 'ogretmen';
  }

  function parseBulkTeachers(text, S) {
    const raw = String(text || '').replace(/^\uFEFF/, '');
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) return [];
    const delim = detectDelimiter(lines);
    const existing = new Set((S && S.teachers ? S.teachers : []).map(t => normTrKey(t.name)));
    const seenBatch = new Set();
    const rows = [];

    for (let i = 0; i < lines.length; i++) {
      const cols = splitDelimitedLine(lines[i], delim);
      if (!cols.length || !cols[0]) continue;
      // Başlık satırını atla
      const c0n = normTrKey(cols[0]);
      if (i === 0 && (c0n === 'ad soyad' || c0n === 'adi soyadi' || c0n === 'ogretmen' || c0n === 'ogretmen adi' || c0n === 'sira' || c0n === 'no')) {
        continue;
      }
      // İlk sütun sıra numarasıysa (1, 2, 3...) kaydır
      const offset = (/^\d+\.?$/.test(cols[0]) && cols.length >= 2) ? 1 : 0;
      const name = String(cols[offset] || '').trim();
      if (!name) continue;
      const rawBranch = cols[offset + 1] || '';
      const rawRole = cols[offset + 2] || '';
      const rawDuty = normTrKey(cols[offset + 3] || '');

      const branch = matchBranchName(rawBranch);
      const role = detectStaffRole(rawRole, branch);
      const dutyExempt = role !== 'ogretmen' || rawDuty === 'hayir' || rawDuty === 'muaf' || rawDuty === 'tutmaz' || rawDuty === '0';
      const key = normTrKey(name);
      const duplicate = existing.has(key) || seenBatch.has(key);
      seenBatch.add(key);

      rows.push({ name, branch, role, dutyExempt, duplicate });
    }
    return rows;
  }

  function inferGradeFromClassName(name, fallbackGrade) {
    const s = String(name || '').trim();
    const nk = normTrKey(s);
    if (nk.startsWith('hz') || nk.startsWith('hazirlik')) return 0;
    const m = /^(\d{1,2})\b/.exec(s) || /(\d{1,2})\s*[\/\-]/.exec(s);
    if (m) {
      const g = Number(m[1]);
      if (g >= 0 && g <= 12) return g;
    }
    return fallbackGrade != null ? Number(fallbackGrade) : 5;
  }

  function parseBulkClasses(text, S) {
    const raw = String(text || '').replace(/^\uFEFF/, '');
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) return [];
    const delim = detectDelimiter(lines);
    const T = S ? typeOf(S) : null;
    const defaultGrade = T && T.grades && T.grades.length ? T.grades[0] : 5;
    const existing = new Set((S && S.classes ? S.classes : []).map(c => normTrKey(c.name)));
    const seenBatch = new Set();
    const rows = [];

    for (let i = 0; i < lines.length; i++) {
      const cols = splitDelimitedLine(lines[i], delim);
      if (!cols.length || !cols[0]) continue;
      const c0n = normTrKey(cols[0]);
      if (i === 0 && (c0n === 'sube' || c0n === 'sinif' || c0n === 'sinif adi' || c0n === 'sube adi' || c0n === 'sira' || c0n === 'no')) {
        continue;
      }
      const offset = (/^\d+\.?$/.test(cols[0]) && cols.length >= 2) ? 1 : 0;
      const name = String(cols[offset] || '').trim();
      if (!name) continue;
      const rawGrade = cols[offset + 1] || '';
      const rawRehber = cols[offset + 2] || '';
      const rawShift = normTrKey(cols[offset + 3] || '');

      let grade;
      if (rawGrade && (normTrKey(rawGrade).startsWith('hz') || normTrKey(rawGrade).startsWith('hazirlik'))) {
        grade = 0;
      } else if (rawGrade && /^\d{1,2}$/.test(rawGrade.trim())) {
        grade = Math.max(0, Math.min(12, Number(rawGrade.trim())));
      } else {
        grade = inferGradeFromClassName(name, defaultGrade);
      }

      let rehberId = '';
      let rehberName = rawRehber.trim();
      if (rehberName && S && Array.isArray(S.teachers)) {
        const rn = normTrKey(rehberName);
        const found = S.teachers.find(t => normTrKey(t.name) === rn) || S.teachers.find(t => normTrKey(t.name).includes(rn));
        if (found) { rehberId = found.id; rehberName = found.name; }
      }

      const shift = rawShift.includes('sabah') ? 'morning' : rawShift.includes('oglen') ? 'afternoon' : 'full';
      const key = normTrKey(name);
      const duplicate = existing.has(key) || seenBatch.has(key);
      seenBatch.add(key);

      rows.push({ name, grade, shift, rehberId, rehberName, duplicate });
    }
    return rows;
  }

  /**
   * Çoklu öğretmen yük dengeleme önerisi:
   * Açık saatini / haftalık üst sınırını aşan veya aynı branş/TTKB havuzunda
   * belirgin biçimde fazla yüklü öğretmenlerden, aynı dersi Ana Branş veya TTKB
   * kapsamında okutabilecek yükü hafif öğretmenlere kart aktarım önerisi üretir.
   */
  function balanceLoadSuggestions(S) {
    if (!S || !Array.isArray(S.teachers) || !Array.isArray(S.cards)) return [];
    const simL = loads(S);
    const wkMax = schoolWeeklyMax(S);
    const capMap = {};
    for (const t of S.teachers) {
      const openTot = openOf(S, t).tot || wkMax;
      capMap[t.id] = Math.min(+t.wmax || wkMax, openTot);
    }
    const suggestions = [];
    const usedCards = new Set();

    // 1. Önce kapasite/üst sınır aşan öğretmenler, ardından yüksek yüklüler
    const donors = S.teachers.slice().sort((a, b) => {
      const aOver = (simL[a.id] || 0) - capMap[a.id];
      const bOver = (simL[b.id] || 0) - capMap[b.id];
      return bOver - aOver || (simL[b.id] || 0) - (simL[a.id] || 0);
    });

    for (const fromT of donors) {
      const fromCards = S.cards
        .filter(c => c.teacherId === fromT.id && !usedCards.has(c.id) && !isRehberCard(S, c))
        .sort((a, b) => (+a.hours || 0) - (+b.hours || 0));

      for (const card of fromCards) {
        const h = +card.hours || 0;
        if (!h) continue;
        const fromCur = simL[fromT.id] || 0;
        const fromOver = fromCur > capMap[fromT.id];

        let bestRec = null;
        let bestScore = -1e9;
        let bestKind = '';

        for (const toT of S.teachers) {
          if (toT.id === fromT.id) continue;
          const m = modeFor(S, toT, card);
          if (m !== 'brans' && m !== 'ttkb') continue;
          const toCur = simL[toT.id] || 0;
          if (toCur + h > capMap[toT.id]) continue;
          if (tcViolation(S, toT, card)) continue;

          // Yük dengesini iyileştiriyor mu?
          const diffBefore = fromCur - toCur;
          const diffAfter = Math.abs((fromCur - h) - (toCur + h));
          if (!fromOver && (diffBefore < 5 || diffAfter >= diffBefore)) continue;
          if (fromOver && toCur + h > fromCur) continue;

          const score = (fromOver ? 1000 : 0) + (m === 'brans' ? 120 : 40) + (diffBefore - diffAfter) * 10 - toCur;
          if (score > bestScore) {
            bestScore = score;
            bestRec = toT;
            bestKind = m;
          }
        }

        if (bestRec) {
          const fromBefore = simL[fromT.id] || 0;
          const toBefore = simL[bestRec.id] || 0;
          simL[fromT.id] = fromBefore - h;
          simL[bestRec.id] = toBefore + h;
          usedCards.add(card.id);
          suggestions.push({
            cardId: card.id,
            classId: card.classId,
            className: cName(S, card.classId),
            subj: card.subj,
            subjName: SN(S, card.subj),
            hours: h,
            fromId: fromT.id,
            fromName: fromT.name,
            fromLoad: fromBefore,
            fromAfter: simL[fromT.id],
            fromCap: capMap[fromT.id],
            toId: bestRec.id,
            toName: bestRec.name,
            toLoad: toBefore,
            toAfter: simL[bestRec.id],
            toCap: capMap[bestRec.id],
            matchKind: bestKind,
            reason: fromOver
              ? `${fromT.name} kapasite sınırını aşıyordu (${fromBefore}/${capMap[fromT.id]} sa)`
              : `Yük farkı dengelenir (${fromBefore} sa ↔ ${toBefore} sa)`
          });
          // Her öğretmen için tek seferde makul sayıda öneri yeterlidir
          if (simL[fromT.id] <= capMap[fromT.id] && !fromOver) break;
        }
      }
    }
    return suggestions;
  }

  /* ---------- Öğretmen Üst Sınır Senkronu, Eksik Zorunlu / Seçmeli Dağıtım & Sınıf Özeti ---------- */
  function syncTeachersWithSchoolLimits(S, prevD, prevP) {
    if (!S || !Array.isArray(S.teachers)) return 0;
    const oldD = Number(prevD || S.school.D || 5);
    const oldP = Number(prevP || S.school.P || 7);
    const oldWmax = Math.max(1, oldD * oldP);
    const newP = Number(S.school.P || 7);
    const newWmax = schoolWeeklyMax(S);
    let updated = 0;
    for (const t of S.teachers) {
      let changed = false;
      if (t.wmax == null || Number(t.wmax) === oldWmax) {
        t.wmax = newWmax;
        changed = true;
      }
      if (t.dmax == null || Number(t.dmax) === oldP) {
        t.dmax = newP;
        changed = true;
      }
      if (changed) updated++;
    }
    return updated;
  }

  function addMissingMandatoryForClasses(S, targetClasses) {
    const T = typeOf(S);
    if (!T) return [];
    const list = Array.isArray(targetClasses) ? targetClasses : (S.classes || []);
    const made = [];
    for (const c of list) {
      const haveNames = new Set((S.cards || []).filter(x => x.classId === c.id).map(x => SN(S, x.subj).toLocaleLowerCase('tr')));
      for (const z of zFor(S, T, c.grade)) {
        const so = c.grade >= 1 && c.grade <= 4 && EP.SO_SET.has(z.name);
        const k0 = findSubj(S, z.name, so) || '';
        if ((k0 && findClassSubjCard(S, c.id, k0)) || haveNames.has(z.name.toLocaleLowerCase('tr'))) continue;
        const k = ensureSubj(S, z.name, c.grade);
        const nc = newCard(S, c.id, k, z.hours, 'zorunlu');
        if (nc) {
          made.push(nc);
          haveNames.add(z.name.toLocaleLowerCase('tr'));
        }
      }
    }
    return made;
  }

  function pickElectiveSubset(candidates, targetHours) {
    if (targetHours <= 0 || !candidates.length) return [];
    let best = [];
    let bestSum = 0;
    let steps = 0;
    const cur = [];
    function dfs(idx, sum) {
      if (steps > 400 || bestSum === targetHours) return;
      steps++;
      if (sum > bestSum || (sum === bestSum && cur.length > best.length)) {
        best = cur.slice();
        bestSum = sum;
      }
      if (sum === targetHours || idx >= candidates.length) return;
      const item = candidates[idx];
      // Büyükten küçüğe saat seçeneklerini dene (ör. 2 saat -> 1 saat)
      const opts = item.validOpts;
      for (let oi = 0; oi < opts.length; oi++) {
        const h = opts[oi];
        if (sum + h <= targetHours) {
          cur.push({ item, hours: h });
          dfs(idx + 1, sum + h);
          cur.pop();
          if (bestSum === targetHours) return;
        }
      }
      dfs(idx + 1, sum);
    }
    dfs(0, 0);
    return best;
  }

  function autoFillElectives(S, targetClasses) {
    const T = typeOf(S);
    if (!T) return { made: [], classesFilled: 0, remainingHours: 0 };
    const list = Array.isArray(targetClasses) ? targetClasses : (S.classes || []);
    const L = loads(S);
    const cardCnt = {};
    for (const cd of (S.cards || [])) if (cd.teacherId) cardCnt[cd.teacherId] = (cardCnt[cd.teacherId] || 0) + 1;
    const hasTeachers = Array.isArray(S.teachers) && S.teachers.length > 0;
    const assignMode = (S.ui && S.ui.amode && S.ui.amode !== 'off') ? S.ui.amode : 'brans_ek';
    const autoAssignOn = !(S.ui && S.ui.amode === 'off');
    const made = [];
    let classesFilled = 0;
    let remainingHours = 0;

    list.forEach((c, clsIdx) => {
      const secLim = secLimit(T, c.grade);
      if (secLim <= 0) return;
      const st = clsStat(S, c);
      const need = secLim - st.s;
      if (need <= 0) return;

      const haveNames = new Set((S.cards || []).filter(x => x.classId === c.id).map(x => SN(S, x.subj).toLocaleLowerCase('tr')));
      const pool = poolFor(S, T, c.grade);
      const rawCands = [];
      pool.forEach((p, idx) => {
        const k0 = findSubj(S, p.name, false) || '';
        if ((k0 && findClassSubjCard(S, c.id, k0)) || haveNames.has(p.name.toLocaleLowerCase('tr'))) return;
        const validOpts = [...new Set((p.opts || []).map(Number).filter(h => h > 0 && h <= need))];
        if (!validOpts.length) return;
        // Deneme/hızlı dağıtımda 2 saatlik dengeli blokları öncele, 1 saatliği tamamlayıcı olarak tut
        validOpts.sort((a, b) => {
          const pa = a === 2 ? 0 : a > 2 ? 1 : 2;
          const pb = b === 2 ? 0 : b > 2 ? 1 : 2;
          return pa - pb || b - a;
        });
        let teacherRank = 2;
        if (hasTeachers) {
          const probeKey = k0 || ensureSubj(S, p.name, c.grade);
          const probeCard = { id: '__probe__', classId: c.id, subj: probeKey, hours: validOpts[0], kind: 'secmeli' };
          const picked = pickTeacherBalanced(S, probeCard, L, assignMode, cardCnt);
          if (picked) teacherRank = picked.m === 'brans' ? 0 : 1;
        }
        rawCands.push({
          name: p.name,
          grp: p.grp,
          validOpts,
          teacherRank,
          rotIdx: (idx + clsIdx * 3) % Math.max(1, pool.length)
        });
      });

      rawCands.sort((a, b) => a.teacherRank - b.teacherRank || a.rotIdx - b.rotIdx);
      const chosen = pickElectiveSubset(rawCands, need);
      let addedCls = 0;
      for (const ch of chosen) {
        const k = ensureSubj(S, ch.item.name, c.grade);
        if (findClassSubjCard(S, c.id, k)) continue;
        const nc = newCard(S, c.id, k, ch.hours, 'secmeli');
        if (nc) {
          made.push(nc);
          addedCls += ch.hours;
          if (hasTeachers && autoAssignOn) {
            const r = pickTeacherBalanced(S, nc, L, assignMode, cardCnt);
            if (r) {
              nc.teacherId = r.t.id;
              L[r.t.id] = (L[r.t.id] || 0) + ch.hours;
              cardCnt[r.t.id] = (cardCnt[r.t.id] || 0) + 1;
            }
          }
        }
      }
      if (addedCls > 0) classesFilled++;
      remainingHours += Math.max(0, need - addedCls);
    });

    return { made, classesFilled, remainingHours };
  }

  function autoFillAndAssignElectives(S, targetClasses, opts) {
    const o = opts || {};
    const list = Array.isArray(targetClasses) ? targetClasses : (S.classes || []);
    const classIds = new Set(list.map(c => c.id));
    const fillRes = autoFillElectives(S, list);
    const assignedDuringFill = fillRes.made.filter(c => Boolean(c.teacherId)).length;
    const secCards = (S.cards || []).filter(c => classIds.has(c.classId) && c.kind === 'secmeli');
    const mode = (o.mode && o.mode !== 'off') ? o.mode : ((S.ui && S.ui.amode && S.ui.amode !== 'off') ? S.ui.amode : 'brans_ek');
    const assignRes = assignCardsBalanced(S, {
      targetCards: secCards,
      fromScratch: Boolean(o.fromScratch),
      mode
    });
    return {
      made: fillRes.made,
      classesFilled: fillRes.classesFilled,
      remainingHours: fillRes.remainingHours,
      assigned: assignedDuringFill + assignRes.n,
      newlyAssignedExisting: assignRes.n,
      miss: secCards.filter(c => !c.teacherId).length
    };
  }

  function collectClassGaps(S) {
    const T = typeOf(S);
    const rows = [];
    let unassignedCount = 0;
    let unassignedHours = 0;
    let missingZorCount = 0;
    let missingZorHours = 0;
    let missingSecClasses = 0;
    let missingSecHours = 0;
    let gapClassCount = 0;

    for (const c of (S.classes || [])) {
      const clsCards = (S.cards || []).filter(x => x.classId === c.id);
      const st = clsStat(S, c);
      const unassigned = clsCards.filter(x => !x.teacherId).sort((a, b) => SN(S, a.subj).localeCompare(SN(S, b.subj), 'tr'));
      const clsUnHrs = unassigned.reduce((a, x) => a + (+x.hours || 0), 0);
      unassignedCount += unassigned.length;
      unassignedHours += clsUnHrs;

      const haveNames = new Set(clsCards.map(x => SN(S, x.subj).toLocaleLowerCase('tr')));
      const missingZor = [];
      for (const z of zFor(S, T, c.grade)) {
        const so = c.grade >= 1 && c.grade <= 4 && EP.SO_SET.has(z.name);
        const k = findSubj(S, z.name, so) || '';
        const exists = (k && findClassSubjCard(S, c.id, k)) || haveNames.has(z.name.toLocaleLowerCase('tr'));
        if (!exists) {
          const br = k && S.subjects[k] ? SB(S, k) : EP.branchOf(z.name, c.grade, S.school.type);
          missingZor.push({ cls: c, name: z.name, hours: z.hours, branch: br, subjKey: k });
          missingZorCount++;
          missingZorHours += (+z.hours || 0);
        }
      }

      const secLim = secLimit(T, c.grade);
      const missingSecDiff = secLim > 0 ? Math.max(0, secLim - st.s) : 0;
      if (missingSecDiff > 0) {
        missingSecClasses++;
        missingSecHours += missingSecDiff;
      }

      const hasGap = unassigned.length > 0 || missingZor.length > 0 || missingSecDiff > 0;
      if (hasGap) gapClassCount++;
      rows.push({
        cls: c,
        stat: st,
        unassigned,
        unassignedHours: clsUnHrs,
        missingZor,
        missingZorHours: missingZor.reduce((a, x) => a + (+x.hours || 0), 0),
        missingSecHave: st.s,
        missingSecNeed: secLim,
        missingSecDiff,
        hasGap
      });
    }

    return {
      rows,
      unassignedCount,
      unassignedHours,
      missingZorCount,
      missingZorHours,
      missingSecClasses,
      missingSecHours,
      gapClassCount
    };
  }

  /* ---------- Okul Türü Bazlı Temiz Çalışma Alanı ve Özet Yardımcıları ---------- */
  function schoolTypeKey(type) {
    const t = String(type || '').trim();
    return t || '__custom__';
  }

  function schoolTypeLabel(type) {
    const k = String(type || '').trim();
    if (k && EP.TYPES && EP.TYPES[k]) return EP.TYPES[k].ad;
    return 'Diğer / şablonsuz';
  }

  function hasWorkspaceData(state) {
    if (!state || typeof state !== 'object') return false;
    if (Array.isArray(state.classes) && state.classes.length > 0) return true;
    if (Array.isArray(state.teachers) && state.teachers.length > 0) return true;
    if (Array.isArray(state.cards) && state.cards.length > 0) return true;
    if (Array.isArray(state.custom) && state.custom.length > 0) return true;
    if (state.place && Object.keys(state.place).length > 0) return true;
    if (Array.isArray(state.savedPlans) && state.savedPlans.length > 0) return true;
    if (Array.isArray(state.altPlans) && state.altPlans.length > 0) return true;
    if (Array.isArray(state.buildings) && state.buildings.length > 1) return true;
    if (Array.isArray(state.rooms) && (state.rooms.length > 1 || (state.rooms[0] && state.rooms[0].name !== 'Derslik 101'))) return true;
    const sc = state.school || {};
    const nm = String(sc.name || '').trim();
    if (nm && nm !== 'Yeni Okul') return true;
    if (sc.mudur || sc.mudurYardimcisi || (Array.isArray(sc.myard) && sc.myard.length > 0)) return true;
    if (sc.donemBas || sc.donemBit) return true;
    if (Array.isArray(sc.customTimes) && sc.customTimes.some(x => x && (x.start || x.end))) return true;
    if (sc.educationMode === 'dual_shift' || (sc.start && sc.start !== '08:30')) return true;
    if (Number(sc.len || 40) !== 40 || Number(sc.brk || 10) !== 10) return true;
    return false;
  }

  function createCleanSchoolState(newType, prevState) {
    const next = blank();
    const typeVal = newType ? String(newType).trim() : '';
    next.school.type = typeVal;
    const T = typeVal && EP.TYPES ? EP.TYPES[typeVal] : null;
    if (T && T.P) {
      next.school.P = Number(T.P);
    }
    next.subjects = JSON.parse(JSON.stringify(EP.LEGACY || {}));
    const prevUi = (prevState && prevState.ui) || {};
    if (prevUi.theme) next.ui.theme = prevUi.theme;
    if (prevUi.uiStyle) next.ui.uiStyle = prevUi.uiStyle;
    if (prevUi.sideCollapsed != null) next.ui.sideCollapsed = Boolean(prevUi.sideCollapsed);
    if (prevUi.repZoom) next.ui.repZoom = prevUi.repZoom;
    return migrateState(next);
  }

  function summarizeWorkspace(state) {
    const sc = (state && state.school) || {};
    const typeVal = sc.type ? String(sc.type).trim() : '';
    return {
      type: typeVal,
      typeKey: schoolTypeKey(typeVal),
      typeLabel: schoolTypeLabel(typeVal),
      projectId: (state && state.id) || '',
      schoolName: String(sc.name || 'Yeni Okul').trim() || 'Yeni Okul',
      updatedAt: (state && state.updatedAt) || new Date().toISOString(),
      classCount: Array.isArray(state && state.classes) ? state.classes.length : 0,
      teacherCount: Array.isArray(state && state.teachers) ? state.teachers.length : 0,
      cardCount: Array.isArray(state && state.cards) ? state.cards.length : 0,
      placedCount: state && state.place ? Object.keys(state.place).length : 0
    };
  }

  /* ---------- Günü Kapatılmayan Öğretmenler İçin Boş Gün Oluşturma ---------- */
  function teacherClosedDays(S, t) {
    const D = +S.school.D || 5, P = +S.school.P || 7;
    const av = (t && t.av) || {};
    const out = [];
    for (let d = 0; d < D; d++) {
      let allClosed = true;
      for (let p = 0; p < P; p++) {
        if (av[d + '-' + p] !== 1) { allClosed = false; break; }
      }
      if (allClosed) out.push(d);
    }
    return out;
  }

  function buildFreeDayContext(S) {
    const D = +S.school.D || 5;
    const diffOn = (S.rules || []).some(r => r.type === 'diff' && isRuleHard(r));
    const tcDayHardOn = (S.rules || []).some(r => r.type === 'tc_day' && isRuleHard(r));
    const tcMaxRule = (S.rules || []).find(r => r.type === 'tc_max_h' && isRuleHard(r));
    const tcMaxVal = tcMaxRule ? Math.max(1, Math.floor(Number(tcMaxRule.max || 2))) : 0;
    const loadsMap = loads(S);
    const minDaysMap = new Map();
    const tcCountMap = new Map();
    const tcHoursMap = new Map();
    if (diffOn || tcDayHardOn || tcMaxVal > 0) {
      for (const cd of (S.cards || [])) {
        if (!cd.teacherId && !cd.coTeacherId) continue;
        const n = Math.min(...effPats(S, cd).map(p => p.split('+').length));
        const h = +cd.hours || 0;
        if (diffOn && n <= D && n > 1) {
          if (cd.teacherId && n > (minDaysMap.get(cd.teacherId) || 1)) minDaysMap.set(cd.teacherId, n);
          if (cd.coTeacherId && n > (minDaysMap.get(cd.coTeacherId) || 1)) minDaysMap.set(cd.coTeacherId, n);
        }
        if (tcDayHardOn || tcMaxVal > 0) {
          for (const tid of [cd.teacherId, cd.coTeacherId].filter(Boolean)) {
            const k = tid + '|' + cd.classId;
            if (tcDayHardOn) tcCountMap.set(k, (tcCountMap.get(k) || 0) + n);
            if (tcMaxVal > 0) tcHoursMap.set(k, (tcHoursMap.get(k) || 0) + h);
          }
        }
      }
      if (tcDayHardOn) {
        for (const [k, tot] of tcCountMap.entries()) {
          if (tot <= D && tot > 1) {
            const tid = k.split('|')[0];
            if (tot > (minDaysMap.get(tid) || 1)) minDaysMap.set(tid, tot);
          }
        }
      }
      if (tcMaxVal > 0) {
        for (const [k, hrs] of tcHoursMap.entries()) {
          const req = Math.ceil(hrs / tcMaxVal);
          if (req <= D && req > 1) {
            const tid = k.split('|')[0];
            if (req > (minDaysMap.get(tid) || 1)) minDaysMap.set(tid, req);
          }
        }
      }
    }
    const openMap = new Map();
    const closedDaysMap = new Map();
    for (const t of (S.teachers || [])) {
      openMap.set(t.id, openOf(S, t));
      closedDaysMap.set(t.id, teacherClosedDays(S, t));
    }
    return { loadsMap, minDaysMap, openMap, closedDaysMap };
  }

  function teacherMinDistinctDays(S, t, ctx) {
    if (!t) return 1;
    if (ctx && ctx.minDaysMap) return ctx.minDaysMap.get(t.id) || 1;
    const diffOn = (S.rules || []).some(r => r.type === 'diff' && isRuleHard(r));
    const tcDayHardOn = (S.rules || []).some(r => r.type === 'tc_day' && isRuleHard(r));
    const tcMaxRule = (S.rules || []).find(r => r.type === 'tc_max_h' && isRuleHard(r));
    const tcMaxVal = tcMaxRule ? Math.max(1, Math.floor(Number(tcMaxRule.max || 2))) : 0;
    if (!diffOn && !tcDayHardOn && !(tcMaxVal > 0)) return 1;
    const D = +S.school.D || 5;
    let need = 1;
    const byCls = new Map();
    const byClsHrs = new Map();
    for (const cd of (S.cards || [])) {
      if (cd.teacherId !== t.id && cd.coTeacherId !== t.id) continue;
      const n = Math.min(...effPats(S, cd).map(p => p.split('+').length));
      if (diffOn && n <= D && n > need) need = n;
      if (tcDayHardOn) byCls.set(cd.classId, (byCls.get(cd.classId) || 0) + n);
      if (tcMaxVal > 0) byClsHrs.set(cd.classId, (byClsHrs.get(cd.classId) || 0) + (+cd.hours || 0));
    }
    if (tcDayHardOn) {
      for (const tot of byCls.values()) {
        if (tot <= D && tot > need) need = tot;
      }
    }
    if (tcMaxVal > 0) {
      for (const hrs of byClsHrs.values()) {
        const req = Math.ceil(hrs / tcMaxVal);
        if (req <= D && req > need) need = req;
      }
    }
    return need;
  }

  function canTeacherHaveFreeDay(S, t, extraDays = 1, ctx) {
    const D = +S.school.D || 5, P = +S.school.P || 7;
    const extra = Math.max(1, Number(extraDays) || 1);
    const closedDays = (ctx && ctx.closedDaysMap && ctx.closedDaysMap.get(t.id)) || teacherClosedDays(S, t);
    const openDays = D - closedDays.length;
    const load = (ctx && ctx.loadsMap ? ctx.loadsMap[t.id] : loads(S)[t.id]) || 0;
    const dmax = Math.max(1, Math.min(P, +t.dmax || P));
    const minDays = teacherMinDistinctDays(S, t, ctx);
    const maxFreeByDiff = Math.max(0, openDays - minDays);

    if (openDays - extra < 1) {
      return {
        ok: false,
        load,
        closedDays,
        openDays,
        maxFreePossible: 0,
        reason: closedDays.length
          ? `Mevcut ${closedDays.length} boş güne ek gün kapatılamaz; en az 1 açık gün kalmalıdır.`
          : 'En az 1 açık gün kalmalıdır.'
      };
    }
    if (openDays - extra < minDays) {
      return {
        ok: false,
        load,
        closedDays,
        openDays,
        maxFreePossible: maxFreeByDiff,
        reason: closedDays.length
          ? `Aynı ders farklı gün kuralı nedeniyle en az ${minDays} açık gün gerekiyor (mevcut ${closedDays.length} boş güne ek gün kapatılamaz).`
          : `Aynı ders farklı gün kuralı nedeniyle en az ${minDays} açık gün gerekiyor.`
      };
    }

    // Kapatılacak extra gün sonrası kalan kapasite kontrolü (en az açık olan günleri kapatarak en iyi durum)
    const op = (ctx && ctx.openMap && ctx.openMap.get(t.id)) || openOf(S, t);
    const openDayCaps = [];
    for (let d = 0; d < D; d++) {
      if (!closedDays.includes(d)) openDayCaps.push(op.per[d]);
    }
    openDayCaps.sort((a, b) => a - b);
    const remCap = openDayCaps.slice(extra).reduce((a, b) => a + b, 0);
    let maxFreeByCap = 0;
    for (let k = 1; k < openDayCaps.length; k++) {
      const capAfter = openDayCaps.slice(k).reduce((a, b) => a + b, 0);
      if (capAfter >= load) maxFreeByCap = k;
    }
    const maxFreePossible = Math.min(maxFreeByCap, maxFreeByDiff);
    if (load > remCap) {
      return {
        ok: false,
        load,
        closedDays,
        openDays,
        maxFreePossible,
        reason: closedDays.length
          ? `Mevcut ${closedDays.length} boş güne ek ${extra} gün daha kapatılırsa ders yükü (${load} sa) kalan ${openDays - extra} açık güne (en fazla ${remCap} sa, günlük üst sınır ${dmax}) sığmaz.`
          : `Ders yükü (${load} sa) ${openDays - extra} açık güne (en fazla ${remCap} sa, günlük üst sınır ${dmax}) sığmadığı için tam boş gün kapatılamaz.`
      };
    }
    return { ok: true, load, closedDays, openDays, maxFreePossible, reason: '' };
  }

  function teacherMaxFreeDays(S, t, ctx) {
    const D = Math.max(1, +S.school.D || 5);
    const cap0 = canTeacherHaveFreeDay(S, t, 1, ctx);
    const closedCount = cap0.closedDays.length;
    const opObj = (ctx && ctx.openMap && ctx.openMap.get(t.id)) || openOf(S, t);
    const opTot = opObj.tot;
    if (cap0.load > opTot) {
      return { closedCount, maxExtraFree: 0, maxTotalFree: closedCount, fitsCurrent: false, cap: cap0 };
    }
    const maxExtraFree = Math.max(0, cap0.maxFreePossible || 0);
    const maxCap = Math.min(4, Math.max(1, D - 1));
    const maxTotalFree = Math.min(maxCap, closedCount + maxExtraFree);
    return { closedCount, maxExtraFree, maxTotalFree, fitsCurrent: true, cap: cap0 };
  }

  function reconcileTeacherFreeDayTarget(S, t, ctx) {
    if (!S || !t) return { clamped: false, fitsCurrent: true, prev: 0, next: 0, mf: null };
    const mf = teacherMaxFreeDays(S, t, ctx);
    const prev = Math.max(0, Number(t.wantFreeDays || 0));
    if (!mf.fitsCurrent) {
      if (prev > 0) t.wantFreeDays = 0;
      return { clamped: prev > 0, fitsCurrent: false, prev, next: 0, mf };
    }
    if (prev > mf.maxTotalFree) {
      t.wantFreeDays = mf.maxTotalFree;
      return { clamped: true, fitsCurrent: true, prev, next: mf.maxTotalFree, mf };
    }
    return { clamped: false, fitsCurrent: true, prev, next: prev, mf };
  }

  function pickBestFreeDayForTeacher(S, t, options = {}, ctx) {
    const GUN = (EP && EP.GUN) || ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    const D = +S.school.D || 5, P = +S.school.P || 7;
    const capCheck = canTeacherHaveFreeDay(S, t, 1, ctx);
    if (!capCheck.ok) {
      return { ok: false, day: -1, dayName: '', reason: capCheck.reason, scores: [] };
    }

    const op = (ctx && ctx.openMap && ctx.openMap.get(t.id)) || openOf(S, t);
    const load = capCheck.load;
    const av = (t && t.av) || {};
    const dutyDay = (typeof EP.dutyOf === 'function') ? EP.dutyOf(t).d : (t.dutyD !== '' && t.dutyD != null ? +t.dutyD : -1);

    // Kilitli derslerin bulunduğu günler
    const lockedDays = new Set();
    const cm = cardMap(S);
    for (const [bid, pl] of Object.entries(S.place || {})) {
      if (!pl || !pl.lock) continue;
      const cd = cm.get(bid.split(':')[0]);
      if (cd && (cd.teacherId === t.id || cd.coTeacherId === t.id)) lockedDays.add(pl.d);
    }

    // Okul ve aynı branştaki diğer öğretmenlerin kapalı gün dağılımı (dengeli yayılım için)
    const schoolClosedByDay = new Array(D).fill(0);
    const branchClosedByDay = new Array(D).fill(0);
    for (const other of (S.teachers || [])) {
      if (other.id === t.id) continue;
      const oClosed = teacherClosedDays(S, other);
      for (const d of oClosed) {
        schoolClosedByDay[d]++;
        if (t.branch && other.branch === t.branch) branchClosedByDay[d]++;
      }
    }

    const candidates = [];
    for (let d = 0; d < D; d++) {
      if (capCheck.closedDays.includes(d)) continue;
      if (!options.allowLocked && lockedDays.has(d)) continue;
      const remCap = op.tot - op.per[d];
      if (remCap < load) continue;

      let closedSlots = 0, prefFreeSlots = 0;
      for (let p = 0; p < P; p++) {
        const v = av[d + '-' + p] || 0;
        if (v === 1) closedSlots++;
        else if (v === 2) prefFreeSlots++;
      }

      let cost = 0;
      if (dutyDay === d) cost += 500;
      cost += branchClosedByDay[d] * 35;
      cost += schoolClosedByDay[d] * 8;
      cost -= closedSlots * 15;
      cost -= prefFreeSlots * 10;
      // Eşitlik durumunda Pazartesi/Cuma hafif tercih (kullanıcı deneyimi için), dengeli dağılım baskındır
      if (d === 0 || d === D - 1) cost -= 2;

      candidates.push({
        day: d,
        dayName: GUN[d] || `Gün ${d + 1}`,
        cost,
        remCap,
        branchClosed: branchClosedByDay[d],
        schoolClosed: schoolClosedByDay[d],
        isDutyDay: dutyDay === d
      });
    }

    if (!candidates.length) {
      return {
        ok: false,
        day: -1,
        dayName: '',
        reason: lockedDays.size ? 'Uygun tüm günlerde öğretmenin kilitli dersi bulunuyor.' : 'Kalan kapasite bu öğretmen için boş gün kapatmaya yetmiyor.',
        scores: []
      };
    }

    candidates.sort((a, b) => a.cost - b.cost || a.day - b.day);
    const best = candidates[0];
    return {
      ok: true,
      day: best.day,
      dayName: best.dayName,
      reason: '',
      isDutyDay: best.isDutyDay,
      scores: candidates
    };
  }

  function applyFreeDayClose(S, t, day) {
    const D = +S.school.D || 5, P = +S.school.P || 7;
    const d = Number(day);
    if (!t || !Number.isInteger(d) || d < 0 || d >= D) return false;
    t.av = t.av || {};
    for (let p = 0; p < P; p++) t.av[d + '-' + p] = 1;
    t.wantFreeDays = 0;
    evictClosedPlacements(S);
    return true;
  }

  function assignFreeDaysToOpenTeachers(S, mode = 'solver') {
    const GUN = (EP && EP.GUN) || ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    const fCtx = buildFreeDayContext(S);
    const L = fCtx.loadsMap;
    const updated = [];
    const skipped = [];
    const closedByDay = {};

    if (mode === 'clearSolver') {
      let cleared = 0;
      for (const t of (S.teachers || [])) {
        if (Number(t.wantFreeDays || 0) > 0) {
          t.wantFreeDays = 0;
          cleared++;
        }
      }
      return { mode, updated: [], skipped: [], cleared, closedByDay };
    }

    const openTeachers = (S.teachers || [])
      .filter(t => (fCtx.closedDaysMap.get(t.id) || []).length === 0)
      .sort((a, b) => (L[b.id] || 0) - (L[a.id] || 0) || String(a.branch || '').localeCompare(String(b.branch || ''), 'tr'));

    if (mode === 'solver_max') {
      const D = Math.max(1, +S.school.D || 5);
      for (const t of (S.teachers || [])) {
        const mf = teacherMaxFreeDays(S, t, fCtx);
        if (mf.fitsCurrent && mf.maxTotalFree > 0 && mf.maxExtraFree > 0) {
          t.wantFreeDays = Math.min(4, D - 1, mf.maxTotalFree);
          updated.push({ teacherId: t.id, name: t.name, mode: 'solver_max', wantFreeDays: t.wantFreeDays });
        } else if (mf.closedCount === 0) {
          skipped.push({ teacherId: t.id, name: t.name, reason: (mf.cap && mf.cap.reason) || 'Kapasite sığmıyor.' });
        }
      }
      return { mode, totalOpen: openTeachers.length, updated, skipped, closedByDay };
    }

    for (const t of openTeachers) {
      if (mode === 'solver') {
        const chk = canTeacherHaveFreeDay(S, t, 1, fCtx);
        if (chk.ok) {
          t.wantFreeDays = Math.max(1, Number(t.wantFreeDays || 0));
          updated.push({ teacherId: t.id, name: t.name, mode: 'solver', wantFreeDays: t.wantFreeDays });
        } else {
          skipped.push({ teacherId: t.id, name: t.name, reason: chk.reason });
        }
      } else if (mode === 'close') {
        const pick = pickBestFreeDayForTeacher(S, t);
        if (pick.ok) {
          applyFreeDayClose(S, t, pick.day);
          const dn = GUN[pick.day] || `Gün ${pick.day + 1}`;
          closedByDay[dn] = (closedByDay[dn] || 0) + 1;
          updated.push({ teacherId: t.id, name: t.name, mode: 'close', day: pick.day, dayName: dn });
        } else {
          skipped.push({ teacherId: t.id, name: t.name, reason: pick.reason });
        }
      }
    }

    return { mode, totalOpen: openTeachers.length, updated, skipped, closedByDay };
  }

  function recommendFreeDaysForSchedule(S) {
    const GUN = (EP && EP.GUN) || ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    const D = Math.max(1, +S.school.D || 5);
    const P = Math.max(1, +S.school.P || 7);
    const fCtx = buildFreeDayContext(S);
    const L = fCtx.loadsMap;
    const teachers = S.teachers || [];
    const classes = S.classes || [];
    const cards = S.cards || [];
    const cm = cardMap(S);

    // 1. Okulun gün bazlı ders talebi (Hall tek gün alt sınırı + ortalama sınıf yükü)
    const clsHrsMap = {};
    for (const cd of cards) clsHrsMap[cd.classId] = (clsHrsMap[cd.classId] || 0) + (+cd.hours || 0);
    const classDemandHard = new Array(D).fill(0);
    const classOpenByDay = new Array(D).fill(0);
    let totalClassHours = 0;
    for (const c of classes) {
      const h = clsHrsMap[c.id] || 0;
      const op = classOpen(S, c);
      totalClassHours += h;
      for (let d = 0; d < D; d++) {
        classOpenByDay[d] += op.per[d];
        const outD = op.tot - op.per[d];
        classDemandHard[d] += Math.max(0, h - outD);
      }
    }
    const avgClassDayLoad = D > 0 ? Math.ceil(totalClassHours / D) : 0;
    const classDemand = Array.from({ length: D }, (_, d) => Math.max(classDemandHard[d], Math.min(classOpenByDay[d], avgClassDayLoad)));

    // 2. Öğretmenlerin gün bazlı arzı, kapalı günleri, branşları ve ortak sınıfları
    const teacherOpenMap = fCtx.openMap;
    const teacherClosedMap = fCtx.closedDaysMap;
    const teacherClassesMap = new Map();
    const teacherLockedDaysMap = new Map();
    const teacherSupply = new Array(D).fill(0);
    const schoolClosedByDay = new Array(D).fill(0);
    const branchClosedByDay = {};
    const classClosedByDay = {};

    for (const cd of cards) {
      if (cd.teacherId) {
        if (!teacherClassesMap.has(cd.teacherId)) teacherClassesMap.set(cd.teacherId, new Set());
        teacherClassesMap.get(cd.teacherId).add(cd.classId);
      }
      if (cd.coTeacherId) {
        if (!teacherClassesMap.has(cd.coTeacherId)) teacherClassesMap.set(cd.coTeacherId, new Set());
        teacherClassesMap.get(cd.coTeacherId).add(cd.classId);
      }
    }
    for (const [bid, pl] of Object.entries(S.place || {})) {
      if (!pl || !pl.lock) continue;
      const cd = cm.get(bid.split(':')[0]);
      if (!cd) continue;
      if (cd.teacherId) {
        if (!teacherLockedDaysMap.has(cd.teacherId)) teacherLockedDaysMap.set(cd.teacherId, new Set());
        teacherLockedDaysMap.get(cd.teacherId).add(pl.d);
      }
      if (cd.coTeacherId) {
        if (!teacherLockedDaysMap.has(cd.coTeacherId)) teacherLockedDaysMap.set(cd.coTeacherId, new Set());
        teacherLockedDaysMap.get(cd.coTeacherId).add(pl.d);
      }
    }

    for (const t of teachers) {
      const op = teacherOpenMap.get(t.id) || openOf(S, t);
      const clDays = teacherClosedMap.get(t.id) || [];
      const ld = L[t.id] || 0;
      if (ld > 0) {
        for (let d = 0; d < D; d++) teacherSupply[d] += Math.min(ld, op.per[d]);
      }
      const br = t.branch || 'Diğer';
      if (!branchClosedByDay[br]) branchClosedByDay[br] = new Array(D).fill(0);
      const tCls = teacherClassesMap.get(t.id) || new Set();
      for (const d of clDays) {
        schoolClosedByDay[d]++;
        branchClosedByDay[br][d]++;
        for (const cid of tCls) {
          if (!classClosedByDay[cid]) classClosedByDay[cid] = new Array(D).fill(0);
          classClosedByDay[cid][d]++;
        }
      }
    }

    const baseSlack = Array.from({ length: D }, (_, d) => teacherSupply[d] - classDemand[d]);
    const simSlack = baseSlack.slice();
    const simSchoolClosed = schoolClosedByDay.slice();
    const simBranchClosed = {};
    for (const [br, arr] of Object.entries(branchClosedByDay)) simBranchClosed[br] = arr.slice();
    const simClassClosed = {};
    for (const [cid, arr] of Object.entries(classClosedByDay)) simClassClosed[cid] = arr.slice();

    const safeList = [];
    const solverOnlyList = [];
    const alreadyList = [];
    const ineligibleList = [];

    // 3. Önce zaten kapalı günü veya boş gün hedefi olanları / hiç dersi olmayanları ayır
    const candidates = [];
    for (const t of teachers) {
      const ld = L[t.id] || 0;
      const op = teacherOpenMap.get(t.id);
      const clDays = teacherClosedMap.get(t.id) || [];
      const wantFree = Number(t.wantFreeDays || 0);
      const mf = teacherMaxFreeDays(S, t, fCtx);
      const maxFreeDays = mf.fitsCurrent ? mf.maxTotalFree : clDays.length;
      if (clDays.length > 0 || wantFree > 0) {
        alreadyList.push({
          teacher: t,
          load: ld,
          openTotal: op.tot,
          closedDays: clDays,
          wantFreeDays: wantFree,
          maxFreeDays,
          status: 'already',
          reason: clDays.length > 0
            ? `Zaten ${clDays.map(d => GUN[d] || `Gün ${d + 1}`).join(', ')} kapalı${mf.maxExtraFree > 0 ? ` (en fazla ${maxFreeDays} boş gün mümkün)` : ''}.`
            : `Çözücüde ${wantFree} esnek boş gün hedefi aktif${maxFreeDays > wantFree ? ` (en fazla ${maxFreeDays} mümkün)` : ''}.`
        });
        continue;
      }
      if (ld <= 0) {
        ineligibleList.push({
          teacher: t,
          load: 0,
          openTotal: op.tot,
          maxFreeDays,
          status: 'ineligible',
          reason: 'Atanmış ders yükü yok.'
        });
        continue;
      }
      const chk = canTeacherHaveFreeDay(S, t, 1, fCtx);
      if (!chk.ok) {
        ineligibleList.push({
          teacher: t,
          load: ld,
          openTotal: op.tot,
          maxFreeDays: 0,
          status: 'ineligible',
          reason: chk.reason
        });
        continue;
      }
      const dmax = Math.max(1, Math.min(P, +t.dmax || P));
      const margin = Math.max(0, (D - 1) * dmax - ld);
      candidates.push({ t, ld, op, dmax, margin, minDays: teacherMinDistinctDays(S, t, fCtx), maxFreeDays });
    }

    // Daha esnek (yükü hafif) öğretmenlerden başla; okul gün fazlası dengeli dağılsın
    candidates.sort((a, b) => a.ld - b.ld || b.margin - a.margin || String(a.t.branch || '').localeCompare(String(b.t.branch || ''), 'tr'));

    for (const item of candidates) {
      const { t, ld, op, dmax, margin, minDays, maxFreeDays } = item;
      const br = t.branch || 'Diğer';
      if (!simBranchClosed[br]) simBranchClosed[br] = new Array(D).fill(0);
      const lockedDays = teacherLockedDaysMap.get(t.id) || new Set();
      const tCls = teacherClassesMap.get(t.id) || new Set();
      const dutyDay = (typeof EP.dutyOf === 'function') ? EP.dutyOf(t).d : (t.dutyD !== '' && t.dutyD != null ? +t.dutyD : -1);
      const av = (t && t.av) || {};

      let best = null;
      for (let d = 0; d < D; d++) {
        if (lockedDays.has(d)) continue;
        const remCap = op.tot - op.per[d];
        if (remCap < ld) continue;

        const supplyLoss = Math.min(ld, op.per[d]);
        const slackAfter = simSlack[d] - supplyLoss;
        const brClosed = simBranchClosed[br][d] || 0;
        let sharedClsClosed = 0;
        for (const cid of tCls) sharedClsClosed += (simClassClosed[cid] && simClassClosed[cid][d]) || 0;

        let closedSlots = 0, prefFreeSlots = 0;
        for (let p = 0; p < P; p++) {
          const v = av[d + '-' + p] || 0;
          if (v === 1) closedSlots++;
          else if (v === 2) prefFreeSlots++;
        }

        // Skor: düşük maliyet = daha güvenli boş gün
        let cost = 0;
        if (dutyDay === d) cost += 600;
        if (slackAfter < 0) cost += 400 + Math.abs(slackAfter) * 25;
        else if (slackAfter < 4) cost += 60;
        cost -= Math.min(40, Math.max(0, slackAfter)) * 2;
        cost += brClosed * 45;
        cost += sharedClsClosed * 18;
        cost += simSchoolClosed[d] * 12;
        cost -= closedSlots * 14;
        cost -= prefFreeSlots * 10;
        if (d === 0 || d === D - 1) cost -= 2;

        if (!best || cost < best.cost) {
          best = { d, dayName: GUN[d] || `Gün ${d + 1}`, cost, slackAfter, supplyLoss, brClosed, sharedClsClosed, isDutyDay: dutyDay === d, remCap };
        }
      }

      if (!best) {
        solverOnlyList.push({
          teacher: t,
          load: ld,
          openTotal: op.tot,
          margin,
          maxFreeDays,
          recommendedDay: -1,
          recommendedDayName: 'Çözücü seçsin',
          status: 'solver_only',
          risk: 'medium',
          reason: lockedDays.size
            ? `Yükü (${ld} sa) ${D - 1} güne sığıyor ama kilitli dersler sabit gün kapatmayı engelliyor; esnek mod önerilir${maxFreeDays > 1 ? ` (en fazla ${maxFreeDays} boş gün mümkün)` : ''}.`
            : `Yükü (${ld} sa) ${D - 1} güne sığıyor; çözücü en uygun günü kendisi seçebilir${maxFreeDays > 1 ? ` (en fazla ${maxFreeDays} boş gün mümkün)` : ''}.`
        });
        continue;
      }

      // Okul günlük arzı + nöbet günü + yük marjı güvenli mi?
      const isSchoolSafe = best.slackAfter >= 0 && !best.isDutyDay;
      const isTeacherComfortable = margin >= 2 || (best.remCap - ld) >= 2;
      if (isSchoolSafe && isTeacherComfortable) {
        simSlack[best.d] -= best.supplyLoss;
        simSchoolClosed[best.d]++;
        simBranchClosed[br][best.d]++;
        for (const cid of tCls) {
          if (!simClassClosed[cid]) simClassClosed[cid] = new Array(D).fill(0);
          simClassClosed[cid][best.d]++;
        }
        const notes = [
          `Yük ${ld}/${best.remCap} sa (${D - 1} güne rahat sığar${maxFreeDays > 1 ? `, maks. ${maxFreeDays} boş gün mümkün` : ''})`,
          `${best.dayName} okul fazlası +${best.slackAfter} sa`,
          best.brClosed === 0 ? `${br} branşında o gün çakışan kapalı öğretmen yok` : `${br} branşında o gün ${best.brClosed} kapalı öğretmen var`
        ];
        safeList.push({
          teacher: t,
          load: ld,
          openTotal: op.tot,
          margin,
          minDays,
          maxFreeDays,
          recommendedDay: best.d,
          recommendedDayName: best.dayName,
          slackAfter: best.slackAfter,
          branchClosed: best.brClosed,
          status: 'safe',
          risk: 'low',
          reason: notes.join(' · ')
        });
      } else {
        const whySolver = best.isDutyDay
          ? `Uygun gün (${best.dayName}) nöbet gününe denk geliyor; sabit kapatma yerine çözücüye bırakılması daha güvenli${maxFreeDays > 1 ? ` (en fazla ${maxFreeDays} boş gün mümkün)` : ''}.`
          : best.slackAfter < 0
            ? `${best.dayName} kapatılırsa okulun o günkü öğretmen arzı sıkışır (${best.slackAfter} sa); esnek çözücü modu güvenlidir.`
            : `Yük (${ld} sa) ${D - 1} güne ucu ucuna sığıyor (marj ${margin} sa); esnek çözücü hedefi daha güvenlidir.`;
        solverOnlyList.push({
          teacher: t,
          load: ld,
          openTotal: op.tot,
          margin,
          minDays,
          maxFreeDays,
          recommendedDay: best.d,
          recommendedDayName: best.dayName,
          slackAfter: best.slackAfter,
          branchClosed: best.brClosed,
          status: 'solver_only',
          risk: 'medium',
          reason: whySolver
        });
      }
    }

    const dayStats = Array.from({ length: D }, (_, d) => ({
      d,
      name: GUN[d] || `Gün ${d + 1}`,
      classDemand: classDemand[d],
      teacherSupply: teacherSupply[d],
      slack: baseSlack[d],
      simSlackAfterSafe: simSlack[d],
      closedTeachers: schoolClosedByDay[d]
    }));

    return {
      dayStats,
      safeList,
      solverOnlyList,
      alreadyList,
      ineligibleList,
      recommendedCount: safeList.length + solverOnlyList.length
    };
  }

  /**
   * 5. Ders Görevlendirmeleri sayfası için okulun toplam ders yükü, şube sayısı,
   * şubelerin ders yükleri, öğretmenlerin ders yükleri ve aktif kurallara göre
   * her öğretmenin kaç gün boş gün (0..4) alabileceğini ve hangi günlerin uygun olduğunu hesaplar.
   */
  function calculateFreeDayPlan(S) {
    const GUN = (EP && EP.GUN) || ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    const D = Math.max(1, +S.school.D || 5);
    const P = Math.max(1, +S.school.P || 7);
    const maxPossibleFree = Math.min(4, Math.max(0, D - 1));
    const fCtx = buildFreeDayContext(S);
    const L = fCtx.loadsMap;
    const teachers = S.teachers || [];
    const classes = S.classes || [];
    const cards = S.cards || [];
    const cm = cardMap(S);
    const clsNameMap = new Map(classes.map(c => [c.id, c.name || c.id]));

    // 1. Sınıf sayısı, sınıf ders yükleri ve günlük sınıf ders talebi
    const clsHrsMap = {};
    let unassignedCardHours = 0;
    let unassignedCardCount = 0;
    for (const cd of cards) {
      const h = +cd.hours || 0;
      clsHrsMap[cd.classId] = (clsHrsMap[cd.classId] || 0) + h;
      if (!cd.teacherId) {
        unassignedCardHours += h;
        unassignedCardCount++;
      }
    }

    const classDemandHard = new Array(D).fill(0);
    const classOpenByDay = new Array(D).fill(0);
    let totalClassAssignedHours = 0;
    let totalClassOpenHours = 0;
    for (const c of classes) {
      const h = clsHrsMap[c.id] || 0;
      const op = classOpen(S, c);
      totalClassAssignedHours += h;
      totalClassOpenHours += op.tot;
      for (let d = 0; d < D; d++) {
        classOpenByDay[d] += op.per[d];
        const outD = op.tot - op.per[d];
        classDemandHard[d] += Math.max(0, h - outD);
      }
    }
    const avgClassDayLoad = D > 0 ? Math.ceil(totalClassAssignedHours / D) : 0;
    const classDemand = Array.from({ length: D }, (_, d) => Math.max(classDemandHard[d], Math.min(classOpenByDay[d], avgClassDayLoad)));

    // 2. Öğretmen ders yükleri, girdikleri şubeler, kilitli günler ve arz hesabı
    const teacherOpenMap = fCtx.openMap;
    const teacherClosedMap = fCtx.closedDaysMap;
    const teacherClassesMap = new Map();
    const teacherCardCountMap = new Map();
    const teacherLockedDaysMap = new Map();
    const teacherSupply = new Array(D).fill(0);
    const schoolClosedByDay = new Array(D).fill(0);
    const branchClosedByDay = {};
    const classClosedByDay = {};

    for (const cd of cards) {
      if (cd.teacherId) {
        if (!teacherClassesMap.has(cd.teacherId)) teacherClassesMap.set(cd.teacherId, new Set());
        teacherClassesMap.get(cd.teacherId).add(cd.classId);
        teacherCardCountMap.set(cd.teacherId, (teacherCardCountMap.get(cd.teacherId) || 0) + 1);
      }
      if (cd.coTeacherId && cd.coTeacherId !== cd.teacherId) {
        if (!teacherClassesMap.has(cd.coTeacherId)) teacherClassesMap.set(cd.coTeacherId, new Set());
        teacherClassesMap.get(cd.coTeacherId).add(cd.classId);
        teacherCardCountMap.set(cd.coTeacherId, (teacherCardCountMap.get(cd.coTeacherId) || 0) + 1);
      }
    }
    for (const [bid, pl] of Object.entries(S.place || {})) {
      if (!pl || !pl.lock) continue;
      const cd = cm.get(bid.split(':')[0]);
      if (!cd) continue;
      for (const tid of [cd.teacherId, cd.coTeacherId].filter(Boolean)) {
        if (!teacherLockedDaysMap.has(tid)) teacherLockedDaysMap.set(tid, new Set());
        teacherLockedDaysMap.get(tid).add(pl.d);
      }
    }

    let totalTeacherLoad = 0;
    let totalTeacherOpenHours = 0;
    let activeTeacherCount = 0;
    for (const t of teachers) {
      const op = teacherOpenMap.get(t.id) || openOf(S, t);
      const clDays = teacherClosedMap.get(t.id) || [];
      const ld = L[t.id] || 0;
      totalTeacherLoad += ld;
      totalTeacherOpenHours += op.tot;
      if (ld > 0) {
        activeTeacherCount++;
        for (let d = 0; d < D; d++) teacherSupply[d] += Math.min(ld, op.per[d]);
      }
      const br = t.branch || 'Diğer';
      if (!branchClosedByDay[br]) branchClosedByDay[br] = new Array(D).fill(0);
      const tCls = teacherClassesMap.get(t.id) || new Set();
      for (const d of clDays) {
        schoolClosedByDay[d]++;
        branchClosedByDay[br][d]++;
        for (const cid of tCls) {
          if (!classClosedByDay[cid]) classClosedByDay[cid] = new Array(D).fill(0);
          classClosedByDay[cid][d]++;
        }
      }
    }

    const baseSlack = Array.from({ length: D }, (_, d) => teacherSupply[d] - classDemand[d]);
    const simSlack = baseSlack.slice();
    const simSchoolClosed = schoolClosedByDay.slice();
    const simBranchClosed = {};
    for (const [br, arr] of Object.entries(branchClosedByDay)) simBranchClosed[br] = arr.slice();
    const simClassClosed = {};
    for (const [cid, arr] of Object.entries(classClosedByDay)) simClassClosed[cid] = arr.slice();

    // 3. Her öğretmen için bireysel boş gün tavanını ve girdiği sınıfların yoğunluğunu hazırla
    const rawItems = teachers.map((t, orderIdx) => {
      const ld = L[t.id] || 0;
      const op = teacherOpenMap.get(t.id) || openOf(S, t);
      const clDays = (teacherClosedMap.get(t.id) || []).slice();
      const wantFree = Math.max(0, Math.min(maxPossibleFree, Number(t.wantFreeDays || 0)));
      const dmax = Math.max(1, Math.min(P, +t.dmax || P));
      const mf = teacherMaxFreeDays(S, t, fCtx);
      // Kullanıcının daha önce kapattığı tam günleri açmadan ve açarak toplam olası tavanı ayrı ayrı değerlendir
      const teacherMaxFree = ld > 0
        ? (mf.fitsCurrent ? Math.min(maxPossibleFree, mf.maxTotalFree) : 0)
        : 0;
      const minWorkDays = ld > 0 ? Math.max(1, D - teacherMaxFree) : 0;
      const tClsSet = teacherClassesMap.get(t.id) || new Set();
      const classIds = [...tClsSet];
      const classNames = classIds.map(cid => clsNameMap.get(cid) || cid).sort((a, b) => String(a).localeCompare(String(b), 'tr'));
      let enteredClassesLoadSum = 0;
      let enteredClassesCapSum = 0;
      for (const cid of classIds) {
        const cObj = classes.find(x => x.id === cid);
        enteredClassesLoadSum += clsHrsMap[cid] || 0;
        enteredClassesCapSum += cObj ? classOpen(S, cObj).tot : D * P;
      }
      const classFillRatio = enteredClassesCapSum > 0 ? Math.min(1, enteredClassesLoadSum / enteredClassesCapSum) : 0;
      const exempt = typeof EP.isDutyExempt === 'function' ? EP.isDutyExempt(S, t) : Boolean(t.dutyExempt);
      const dutyObj = (!exempt && typeof EP.dutyOf === 'function') ? EP.dutyOf(t) : null;
      const dutyDay = (!exempt && dutyObj && Number.isInteger(dutyObj.d) && dutyObj.d >= 0 && dutyObj.d < D) ? dutyObj.d : -1;

      return {
        orderIdx,
        teacherId: t.id,
        teacher: t,
        name: t.name || 'Öğretmen',
        branch: t.branch || 'Diğer',
        load: ld,
        cardCount: teacherCardCountMap.get(t.id) || 0,
        classIds,
        classCount: classIds.length,
        classNames,
        classFillRatio,
        openTotal: op.tot,
        openPerDay: op.per.slice(),
        dmax,
        closedDays: clDays,
        wantFreeDays: wantFree,
        dutyDay,
        dutyDayName: dutyDay >= 0 ? (GUN[dutyDay] || `Gün ${dutyDay + 1}`) : '',
        minWorkDays,
        teacherMaxFree,
        fitsCurrent: mf.fitsCurrent
      };
    });

    // 4. Okul çapında çok turlu (1..4 boş gün) arz-talep simülasyonu: önce herkese 1. güvenli boş gün, sonra kapasite kalırsa 2., 3., 4. boş gün!
    const allocatedExtraDays = new Map(teachers.map(t => [t.id, []]));
    const simOrdered = rawItems
      .filter(it => it.load > 0 && it.teacherMaxFree > it.closedDays.length)
      .sort((a, b) => a.load - b.load || b.teacherMaxFree - a.teacherMaxFree || a.classCount - b.classCount);

    for (let round = 1; round <= maxPossibleFree; round++) {
      for (const it of simOrdered) {
        const curExtra = allocatedExtraDays.get(it.teacherId) || [];
        const totalSoFar = it.closedDays.length + curExtra.length;
        if (totalSoFar >= it.teacherMaxFree) continue;

        const lockedDays = teacherLockedDaysMap.get(it.teacherId) || new Set();
        const takenSet = new Set([...it.closedDays, ...curExtra]);
        const usedCapLoss = curExtra.reduce((acc, d0) => acc + it.openPerDay[d0], 0);
        const av = (it.teacher && it.teacher.av) || {};
        const br = it.branch;
        if (!simBranchClosed[br]) simBranchClosed[br] = new Array(D).fill(0);

        // Ortalama günlük yük kaybı: öğretmenin haftalık yükünün çalışacağı günlere oranı kadar o günkü arz eksilir
        const avgDailySupplyLoss = Math.max(1, Math.ceil(it.load / Math.max(1, D - totalSoFar)));

        let best = null;
        for (let d = 0; d < D; d++) {
          if (takenSet.has(d) || lockedDays.has(d)) continue;
          const remCap = it.openTotal - usedCapLoss - it.openPerDay[d];
          if (remCap < it.load) continue;
          // Kalan açık günlerin dmax toplamı da öğretmenin yüküne yetmeli
          let remDmaxCap = 0;
          for (let dk = 0; dk < D; dk++) {
            if (dk === d || takenSet.has(dk)) continue;
            remDmaxCap += Math.min(it.dmax, it.openPerDay[dk]);
          }
          if (remDmaxCap < it.load) continue;

          const supplyLoss = Math.min(avgDailySupplyLoss, it.openPerDay[d]);
          const slackAfter = simSlack[d] - supplyLoss;
          // Girdiği sınıflar %100 doluysa (ör. 35/35) o gün okulda en az 2 saatlik güvenlik marjı bırak
          const minSafeSlack = it.classFillRatio >= 0.97 ? 2 : 0;
          if (slackAfter < minSafeSlack) continue;
          if (it.dutyDay === d) continue;

          const brClosed = simBranchClosed[br][d] || 0;
          let sharedClsClosed = 0;
          for (const cid of it.classIds) sharedClsClosed += (simClassClosed[cid] && simClassClosed[cid][d]) || 0;

          let closedSlots = 0, prefFreeSlots = 0;
          for (let p = 0; p < P; p++) {
            const v = av[d + '-' + p] || 0;
            if (v === 1) closedSlots++;
            else if (v === 2) prefFreeSlots++;
          }

          let cost = 0;
          cost -= Math.min(45, Math.max(0, slackAfter)) * 2;
          cost += brClosed * 45;
          cost += sharedClsClosed * 18;
          cost += simSchoolClosed[d] * 12;
          cost -= closedSlots * 14;
          cost -= prefFreeSlots * 10;
          if (d === 0 || d === D - 1) cost -= 2;

          if (!best || cost < best.cost) {
            best = { d, supplyLoss, slackAfter, brClosed, sharedClsClosed, cost };
          }
        }

        if (best) {
          curExtra.push(best.d);
          allocatedExtraDays.set(it.teacherId, curExtra);
          simSlack[best.d] -= best.supplyLoss;
          simSchoolClosed[best.d]++;
          simBranchClosed[br][best.d]++;
          for (const cid of it.classIds) {
            if (!simClassClosed[cid]) simClassClosed[cid] = new Array(D).fill(0);
            simClassClosed[cid][best.d]++;
          }
        }
      }
    }

    // 5. Her öğretmen satırı için önerilen gün sıralaması, açıklama ve kategori oluştur
    let eligibleTeacherCount = 0;
    let safeTeacherCount = 0;
    let alreadyActiveCount = 0;
    let fullTeacherCount = 0;
    let totalIndividualMaxFreeDays = 0;
    let totalSchoolSafeFreeDays = 0;

    const rows = rawItems.map(it => {
      const lockedDays = teacherLockedDaysMap.get(it.teacherId) || new Set();
      const extraSafeDays = allocatedExtraDays.get(it.teacherId) || [];
      const schoolSafeFree = it.load > 0
        ? Math.min(it.teacherMaxFree, it.closedDays.length + extraSafeDays.length)
        : 0;

      // Tüm aday açık günleri uygunluk sırasına göre puanla (kullanıcı gün seçerken marjı görsün)
      const av = (it.teacher && it.teacher.av) || {};
      const dayOptions = [];
      for (let d = 0; d < D; d++) {
        const alreadyClosed = it.closedDays.includes(d);
        const isLocked = lockedDays.has(d);
        const remCap = it.openTotal - (alreadyClosed ? 0 : it.openPerDay[d]);
        const capOk = alreadyClosed || (remCap >= it.load && !isLocked);
        const isDuty = it.dutyDay === d;
        let prefCnt = 0, partClosedCnt = 0;
        for (let p = 0; p < P; p++) {
          const v = av[d + '-' + p] || 0;
          if (v === 1) partClosedCnt++;
          else if (v === 2) prefCnt++;
        }
        const daySlack = baseSlack[d];
        const score = (alreadyClosed ? -1000 : 0)
          + (isDuty ? 500 : 0)
          - daySlack * 2
          - partClosedCnt * 12
          - prefCnt * 8
          + (schoolClosedByDay[d] || 0) * 10;
        dayOptions.push({
          d,
          name: GUN[d] || `Gün ${d + 1}`,
          alreadyClosed,
          isLocked,
          capOk,
          isDuty,
          daySlack,
          score
        });
      }
      const candidateOpenDays = dayOptions
        .filter(x => !x.alreadyClosed && x.capOk)
        .sort((a, b) => a.score - b.score);

      const orderedRecDays = [];
      const pushed = new Set();
      for (const d0 of extraSafeDays) {
        const found = dayOptions.find(x => x.d === d0);
        if (found && !pushed.has(d0)) { orderedRecDays.push({ ...found, safe: true }); pushed.add(d0); }
      }
      for (const opt of candidateOpenDays) {
        if (!pushed.has(opt.d)) { orderedRecDays.push({ ...opt, safe: false }); pushed.add(opt.d); }
      }

      const recommendedDays = orderedRecDays.slice(0, Math.max(0, it.teacherMaxFree - it.closedDays.length));
      const hasExisting = it.closedDays.length > 0 || it.wantFreeDays > 0;
      const defaultCount = it.teacherMaxFree > 0
        ? Math.max(1, it.wantFreeDays > 0 ? Math.min(it.wantFreeDays, it.teacherMaxFree) : (schoolSafeFree > 0 ? schoolSafeFree : Math.min(1, it.teacherMaxFree)))
        : 0;

      let category = 'full';
      let reason = '';
      if (it.load <= 0) {
        category = 'unassigned';
        reason = 'Henüz atanmış ders yükü yok (önce ders görevlendirmesi yapın).';
      } else if (!it.fitsCurrent) {
        category = 'full';
        fullTeacherCount++;
        reason = `Mevcut kapalı saatlerle kapasite aşımı var (${it.load}/${it.openTotal} sa); boş gün verilemez.`;
      } else if (it.teacherMaxFree <= 0) {
        category = 'full';
        fullTeacherCount++;
        const chk = canTeacherHaveFreeDay(S, it.teacher, 1, fCtx);
        reason = chk.reason || `Yük (${it.load} sa) ve sınıf/blok kuralları ${D} günün tamamında ders gerektiriyor (0 boş gün).`;
      } else {
        eligibleTeacherCount++;
        totalIndividualMaxFreeDays += it.teacherMaxFree;
        totalSchoolSafeFreeDays += Math.max(schoolSafeFree, Math.min(it.closedDays.length, it.teacherMaxFree));
        if (hasExisting) {
          alreadyActiveCount++;
          category = 'active';
          const parts = [];
          if (it.closedDays.length) parts.push(`Kapalı: ${it.closedDays.map(d => GUN[d] || `Gün ${d + 1}`).join(', ')}`);
          if (it.wantFreeDays > 0) parts.push(`Çözücü hedefi: ${it.wantFreeDays} boş gün`);
          if (it.teacherMaxFree > Math.max(it.closedDays.length, it.wantFreeDays)) {
            parts.push(`Kapasitesi ${it.teacherMaxFree} boş güne kadar uygun`);
          }
          reason = parts.join(' · ');
        } else if (schoolSafeFree > 0) {
          safeTeacherCount++;
          category = 'safe';
          const recNames = recommendedDays.slice(0, schoolSafeFree).map(x => x.name).join(', ');
          reason = `${it.load} sa yük · ${it.classCount} şube · En az ${it.minWorkDays} çalışma günü yeterli → Okul dengeli ${schoolSafeFree} boş gün${it.teacherMaxFree > schoolSafeFree ? ` (bireysel tavan ${it.teacherMaxFree} gün)` : ''}${recNames ? ` · Önerilen: ${recNames}` : ''}.`;
        } else {
          category = 'solver_flex';
          reason = `${it.load} sa yük bireysel olarak ${it.teacherMaxFree} boş güne sığıyor; ancak sınıf/okul günlük yoğunluğu nedeniyle sabit gün kapatmak yerine “Çözücü Seçsin (Esnek)” olarak aktarılması önerilir.`;
        }
      }

      return {
        ...it,
        schoolSafeFree,
        defaultCount,
        recommendedDays,
        dayOptions,
        category,
        eligible: it.load > 0 && it.teacherMaxFree > 0,
        reason
      };
    });

    const avgDailyTeacherLoad = activeTeacherCount > 0 ? Math.max(3, Math.round(totalTeacherLoad / (activeTeacherCount * Math.max(1, D - 1)))) : 4;
    const dayStats = Array.from({ length: D }, (_, d) => ({
      d,
      name: GUN[d] || `Gün ${d + 1}`,
      classDemand: classDemand[d],
      teacherSupply: teacherSupply[d],
      slack: baseSlack[d],
      slackAfterSim: simSlack[d],
      closedTeachers: schoolClosedByDay[d],
      extraClosableTeachers: Math.max(0, Math.floor(Math.max(0, baseSlack[d]) / Math.max(1, avgDailyTeacherLoad)))
    }));

    return {
      schoolSummary: {
        daysPerWeek: D,
        periodsPerDay: P,
        maxPossibleFree,
        classCount: classes.length,
        totalClassAssignedHours,
        totalClassOpenHours,
        unassignedCardHours,
        unassignedCardCount,
        teacherCount: teachers.length,
        activeTeacherCount,
        totalTeacherLoad,
        totalTeacherOpenHours,
        schoolNetSlackHours: totalTeacherOpenHours - totalClassAssignedHours,
        eligibleTeacherCount,
        safeTeacherCount,
        alreadyActiveCount,
        fullTeacherCount,
        totalIndividualMaxFreeDays,
        totalSchoolSafeFreeDays
      },
      dayStats,
      rows
    };
  }

  /**
   * 5. Ders Görevlendirmeleri > Boş Gün Hesaplama & Aktarma tablosundan seçilen öğretmenlerin
   * boş gün hedeflerini veya sabit kapalı günlerini topluca ya da tekil olarak aktarır.
   */
  function transferSelectedFreeDays(S, selections, actionMode = 'respect_row') {
    const GUN = (EP && EP.GUN) || ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    const D = Math.max(1, +S.school.D || 5);
    const P = Math.max(1, +S.school.P || 7);
    const plan = calculateFreeDayPlan(S);
    const rowMap = new Map(plan.rows.map(r => [r.teacherId, r]));
    const placeKeysBefore = Object.keys(S.place || {});

    let transferred = 0;
    let solverTargetsCount = 0;
    let closedDaysCount = 0;
    let resetCount = 0;
    const details = [];

    for (const sel of (selections || [])) {
      if (!sel || !sel.teacherId) continue;
      const t = (S.teachers || []).find(x => x.id === sel.teacherId);
      const row = rowMap.get(sel.teacherId);
      if (!t || !row) continue;

      const mode = actionMode === 'respect_row' ? (sel.mode || 'solver') : actionMode;
      if (mode === 'reset') {
        const prevWant = Number(t.wantFreeDays || 0);
        t.wantFreeDays = 0;
        let openedDays = 0;
        if (sel.openClosedDays && t.av) {
          for (const cd of row.closedDays) {
            for (let p = 0; p < P; p++) delete t.av[cd + '-' + p];
            openedDays++;
          }
        }
        if (prevWant > 0 || openedDays > 0) {
          resetCount++;
          transferred++;
          details.push({ teacherId: t.id, name: t.name, mode: 'reset', openedDays });
        }
        continue;
      }

      if (!row.eligible || row.teacherMaxFree <= 0) continue;
      const targetCount = Math.max(1, Math.min(row.teacherMaxFree, Math.min(4, D - 1), Number(sel.count) || row.defaultCount || 1));

      if (mode === 'solver') {
        t.wantFreeDays = targetCount;
        solverTargetsCount++;
        transferred++;
        details.push({ teacherId: t.id, name: t.name, mode: 'solver', wantFreeDays: targetCount });
      } else if (mode === 'auto_close' || mode === 'close') {
        const already = new Set(row.closedDays);
        const closedNow = [];
        // Seçili satırda özel bir gün ("day:3") belirtilmişse önce onu kapat
        if (typeof sel.mode === 'string' && sel.mode.startsWith('day:')) {
          const dPick = Number(sel.mode.slice(4));
          if (Number.isInteger(dPick) && dPick >= 0 && dPick < D && !already.has(dPick)) {
            const opt = row.dayOptions.find(x => x.d === dPick);
            if (opt && opt.capOk && applyFreeDayClose(S, t, dPick)) {
              already.add(dPick);
              closedNow.push(dPick);
            }
          }
        }
        for (const rec of row.recommendedDays) {
          if (already.size >= targetCount) break;
          if (already.has(rec.d)) continue;
          if (applyFreeDayClose(S, t, rec.d)) {
            already.add(rec.d);
            closedNow.push(rec.d);
          }
        }
        // Eğer sabit kapatılabilen gün sayısı seçilen adetten azsa kalanını esnek çözücü hedefi olarak koru
        t.wantFreeDays = already.size < targetCount ? targetCount : Math.max(Number(t.wantFreeDays || 0), 0);
        reconcileTeacherFreeDayTarget(S, t);
        if (closedNow.length > 0 || t.wantFreeDays > 0) {
          closedDaysCount += closedNow.length;
          if (t.wantFreeDays > 0) solverTargetsCount++;
          transferred++;
          details.push({
            teacherId: t.id,
            name: t.name,
            mode: 'close',
            closedDays: closedNow.map(d => GUN[d] || `Gün ${d + 1}`),
            wantFreeDays: t.wantFreeDays
          });
        }
      } else if (typeof mode === 'string' && mode.startsWith('day:')) {
        const dPick = Number(mode.slice(4));
        const closedNow = [];
        if (Number.isInteger(dPick) && dPick >= 0 && dPick < D && !row.closedDays.includes(dPick)) {
          if (applyFreeDayClose(S, t, dPick)) closedNow.push(dPick);
        }
        const totClosed = new Set([...row.closedDays, ...closedNow]).size;
        t.wantFreeDays = targetCount > totClosed ? targetCount : Number(t.wantFreeDays || 0);
        reconcileTeacherFreeDayTarget(S, t);
        closedDaysCount += closedNow.length;
        if (t.wantFreeDays > 0) solverTargetsCount++;
        transferred++;
        details.push({
          teacherId: t.id,
          name: t.name,
          mode: 'day',
          closedDays: closedNow.map(d => GUN[d] || `Gün ${d + 1}`),
          wantFreeDays: t.wantFreeDays
        });
      }
    }

    if (solverTargetsCount > 0) {
      S.ui = S.ui || {};
      S.ui.autoFreeDays = true;
    }
    if (closedDaysCount > 0) evictClosedPlacements(S);
    const evictedCount = closedDaysCount > 0
      ? placeKeysBefore.filter(k => !S.place || !S.place[k]).length
      : 0;

    return {
      transferred,
      solverTargetsCount,
      closedDaysCount,
      resetCount,
      evictedCount,
      details
    };
  }

  function applyRecommendedFreeDays(S, mode = 'safe_close') {
    const rec = recommendFreeDaysForSchedule(S);
    const updated = [];
    if (mode === 'safe_close') {
      for (const item of rec.safeList) {
        if (item.recommendedDay >= 0 && applyFreeDayClose(S, item.teacher, item.recommendedDay)) {
          updated.push({ teacherId: item.teacher.id, name: item.teacher.name, day: item.recommendedDay, dayName: item.recommendedDayName, mode: 'close' });
        }
      }
      return { mode, updated, rec };
    }
    if (mode === 'solver_all') {
      for (const item of [...rec.safeList, ...rec.solverOnlyList]) {
        item.teacher.wantFreeDays = Math.max(1, Number(item.teacher.wantFreeDays || 0));
        updated.push({ teacherId: item.teacher.id, name: item.teacher.name, mode: 'solver', wantFreeDays: item.teacher.wantFreeDays });
      }
      return { mode, updated, rec };
    }
    if (mode === 'solver_max') {
      const D = Math.max(1, +S.school.D || 5);
      for (const item of [...rec.safeList, ...rec.solverOnlyList, ...rec.alreadyList]) {
        const mf = Number(item.maxFreeDays || 0);
        const curClosed = Array.isArray(item.closedDays) ? item.closedDays.length : 0;
        if (mf > curClosed && mf > 0) {
          item.teacher.wantFreeDays = Math.min(4, D - 1, mf);
          updated.push({ teacherId: item.teacher.id, name: item.teacher.name, mode: 'solver_max', wantFreeDays: item.teacher.wantFreeDays });
        }
      }
      return { mode, updated, rec };
    }
    return { mode, updated, rec };
  }

  /* ---------- Dağıtılamayan Dersler İçin Çok Boyutlu Çözüm Önerisi Motoru ---------- */
  function analyzeUnplacedSuggestions(S, extraDiag) {
    const GUN = (EP && EP.GUN) || ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    const o = occ(S);
    if (!o.un.length) {
      return {
        totalUnplaced: 0,
        totalHours: 0,
        summary: { directCount: 0, guaranteedCount: 0, teacherCount: 0, classCount: 0, dayCount: 0, otherCount: 0 },
        directFixes: [],
        byBlock: {},
        byTeacher: [],
        byClass: [],
        byDay: [],
        other: []
      };
    }

    const { m, c } = placedCore(S);
    const cm = cardMap(S);
    const L = loads(S);
    const D = +S.school.D || 5, P = +S.school.P || 7;
    const lunchRule = (S.rules || []).find(r => r.type === 'lunch' && isRuleHard(r)) || null;
    const diffRule = (S.rules || []).find(r => r.type === 'diff' && isRuleHard(r)) || null;
    const tcDayHardRule = (S.rules || []).find(r => r.type === 'tc_day' && isRuleHard(r)) || null;
    const tcGapHardRule = (S.rules || []).find(r => r.type === 'tc_gap' && isRuleHard(r)) || null;
    const tcMaxHardRule = (S.rules || []).find(r => r.type === 'tc_max_h' && isRuleHard(r)) || null;
    const tcMaxHardLimit = tcMaxHardRule ? Math.max(1, Math.floor(Number(tcMaxHardRule.max || 2))) : 0;
    const lunchAfter = Number(S.school.lunchAfter || 0);
    const SK = Object.keys(S.subjects || {});

    const forbidBySubj = new Map();
    for (const r of (S.rules || [])) {
      if (r.type === 'forbid' && isRuleHard(r) && r.a) {
        if (!forbidBySubj.has(r.a)) forbidBySubj.set(r.a, []);
        forbidBySubj.get(r.a).push(r);
      }
    }
    const pairBySubj = new Map();
    for (const r of (S.rules || [])) {
      if (r.type === 'pair' && isRuleHard(r) && r.a && r.b) {
        if (!pairBySubj.has(r.a)) pairBySubj.set(r.a, []);
        if (!pairBySubj.has(r.b)) pairBySubj.set(r.b, []);
        pairBySubj.get(r.a).push(r);
        pairBySubj.get(r.b).push(r);
      }
    }

    const byTeacher = [];
    const byClass = [];
    const byDay = [];
    const other = [];

    const totalHours = o.un.reduce((acc, i) => acc + (m.blocks[i] ? m.blocks[i].len : 0), 0);

    // Veri toplayıcı haritalar
    const tInfo = new Map(); // tid -> { t, blocks: [], hours, closedByDay: Map(d -> Set(bid)), dmaxBlocks: Set, cmaxBlocks: Set, busyBlocks: Set }
    const cInfo = new Map(); // cid -> { cls, blocks: [], hours, closedByDay: Map(d -> Set(bid)), directFree: [], lockingBids: Set }
    const dayStats = Array.from({ length: D }, (_, d) => ({
      d,
      dayName: GUN[d] || `Gün ${d + 1}`,
      teacherClosedMap: new Map(), // tid -> { t, bids: Set, closedSlots: n }
      classClosedMap: new Map(),   // cid -> { cls, bids: Set, closedSlots: n }
      lockingBids: new Set(),
      unplacedAffected: new Set()
    }));

    const lockingBlockHits = new Map(); // lockedBid -> { bid, cd, pl, blockedUnplaced: Set }
    const unassignedCards = new Map();
    const unplacedCards = new Map(); // cardId -> { cd, cls, t, maxLen, blocks: [] }
    const ruleHits = { lunch: new Set(), diff: new Set(), pair: new Map(), forbid: new Map() };

    const ensureT = t => {
      if (!tInfo.has(t.id)) {
        tInfo.set(t.id, { t, blocks: [], hours: 0, closedByDay: new Map(), dmaxBlocks: new Set(), cmaxBlocks: new Set(), busyBlocks: new Set(), diffBlocks: new Set() });
      }
      return tInfo.get(t.id);
    };
    const ensureC = cls => {
      if (!cInfo.has(cls.id)) {
        cInfo.set(cls.id, { cls, blocks: [], hours: 0, closedByDay: new Map(), directFree: [], lockingBids: new Set() });
      }
      return cInfo.get(cls.id);
    };
    const markLockHit = (lockedBid, unplacedBid, dayIdx) => {
      const pl = S.place[lockedBid];
      if (!pl || !pl.lock) return;
      if (!lockingBlockHits.has(lockedBid)) {
        lockingBlockHits.set(lockedBid, { bid: lockedBid, cd: cm.get(lockedBid.split(':')[0]), pl, blockedUnplaced: new Set() });
      }
      lockingBlockHits.get(lockedBid).blockedUnplaced.add(unplacedBid);
      if (dayIdx >= 0 && dayIdx < D) dayStats[dayIdx].lockingBids.add(lockedBid);
    };

    for (const i of o.un) {
      const bid = m.bid[i];
      const b = m.blocks[i];
      const cd = cm.get(bid.split(':')[0]);
      if (!cd) continue;
      const cls = S.classes[b.c];
      const t = b.t >= 0 ? S.teachers[b.t] : null;
      if (!cls) continue;

      const ci = ensureC(cls);
      ci.blocks.push({ i, bid, b, cd, t });
      ci.hours += b.len;

      if (!unplacedCards.has(cd.id)) {
        unplacedCards.set(cd.id, { cd, cls, t, maxLen: b.len, blocks: [] });
      }
      const uc = unplacedCards.get(cd.id);
      uc.blocks.push({ i, bid, b });
      if (b.len > uc.maxLen) uc.maxLen = b.len;

      if (!t) {
        unassignedCards.set(cd.id, { cd, cls });
        continue;
      }

      const ti = ensureT(t);
      ti.blocks.push({ i, bid, b, cd, cls });
      ti.hours += b.len;

      const clsClosedSet = new Set(cls.closed || []);
      const tAv = t.av || {};
      const subjForbids = forbidBySubj.get(cd.subj) || [];
      const forbidPeriodSet = new Set(subjForbids.flatMap(r => (r.periods || []).map(Number)));

      // Tüm (d, p) başlangıçları için kapalı/yasak/öğle analizi
      for (let d = 0; d < D; d++) {
        let tBlockedThisDay = false;
        let cBlockedThisDay = false;
        for (let p = 0; p + b.len <= P; p++) {
          let clsC = false, tC = false, fbC = false;
          for (let k = 0; k < b.len; k++) {
            const skey = d + '-' + (p + k);
            if (clsClosedSet.has(skey)) clsC = true;
            if (tAv[skey] === 1) tC = true;
            if (forbidPeriodSet.has(p + k)) fbC = true;
          }
          const lunchC = Boolean(lunchRule && lunchAfter > 0 && b.len > 1 && p < lunchAfter && p + b.len > lunchAfter);
          if (!clsC && tC) tBlockedThisDay = true;
          if (clsC && !tC) cBlockedThisDay = true;
          if (!clsC && !tC && fbC) {
            for (const fr of subjForbids) {
              if (!ruleHits.forbid.has(fr.id)) ruleHits.forbid.set(fr.id, { rule: fr, bids: new Set() });
              ruleHits.forbid.get(fr.id).bids.add(bid);
            }
          }
          if (!clsC && !tC && lunchC) ruleHits.lunch.add(bid);
        }
        if (tBlockedThisDay) {
          if (!ti.closedByDay.has(d)) ti.closedByDay.set(d, new Set());
          ti.closedByDay.get(d).add(bid);
          const ds = dayStats[d];
          ds.unplacedAffected.add(bid);
          if (!ds.teacherClosedMap.has(t.id)) {
            let cs = 0;
            for (let p = 0; p < P; p++) if (tAv[d + '-' + p] === 1) cs++;
            ds.teacherClosedMap.set(t.id, { t, bids: new Set(), closedSlots: cs });
          }
          ds.teacherClosedMap.get(t.id).bids.add(bid);
        }
        if (cBlockedThisDay) {
          if (!ci.closedByDay.has(d)) ci.closedByDay.set(d, new Set());
          ci.closedByDay.get(d).add(bid);
          const ds = dayStats[d];
          ds.unplacedAffected.add(bid);
          if (!ds.classClosedMap.has(cls.id)) {
            let cs = 0;
            for (let p = 0; p < P; p++) if (clsClosedSet.has(d + '-' + p)) cs++;
            ds.classClosedMap.set(cls.id, { cls, bids: new Set(), closedSlots: cs });
          }
          ds.classClosedMap.get(cls.id).bids.add(bid);
        }
      }

      // Aday slotlardaki mevcut çakışma/kural nedenleri
      const cs = c.cands[i] || [];
      for (const s of cs) {
        const w = c.why(i, s);
        const d = (s / P) | 0, p = s % P;
        if (!w) {
          ci.directFree.push({ bid, cd, t, d, p, len: b.len });
        } else if (w === 'dmax') {
          ti.dmaxBlocks.add(bid);
        } else if (w === 'cmax') {
          ti.cmaxBlocks.add(bid);
        } else if (w === 'diff') {
          ti.diffBlocks.add(bid);
          ruleHits.diff.add(bid);
        } else if (w === 'lunch') {
          ruleHits.lunch.add(bid);
        } else if (w === 'pair') {
          for (const pr of (pairBySubj.get(cd.subj) || [])) {
            if (!ruleHits.pair.has(pr.id)) ruleHits.pair.set(pr.id, { rule: pr, bids: new Set() });
            ruleHits.pair.get(pr.id).bids.add(bid);
          }
        } else if (w === 'cls') {
          const cg = o.cG[cls.id] || {};
          for (let k = 0; k < b.len; k++) {
            const cell = cg[d + '-' + (p + k)];
            if (cell && cell.lock) {
              ci.lockingBids.add(cell.id);
              markLockHit(cell.id, bid, d);
            }
          }
        } else if (w.startsWith('tch:')) {
          ti.busyBlocks.add(bid);
          const j = +w.slice(4);
          const otherBid = m.bid[j];
          if (otherBid && S.place[otherBid] && S.place[otherBid].lock) {
            markLockHit(otherBid, bid, d);
          }
        }
      }
    }

    // --- 1) ÖĞRETMEN BAZINDA ÖNERİLER ---
    for (const { cd, cls } of unassignedCards.values()) {
      const picked = pickTeacher(S, cd, Object.assign({}, L), 'brans_ek');
      const acts = [];
      if (picked && picked.t) {
        acts.push({
          act: 'assignCardTeacher',
          label: `${picked.t.name} Öğretmenine Ata`,
          pri: true,
          data: { id: cd.id, t: picked.t.id }
        });
      }
      acts.push({ act: 'goCls', label: `${cls.name} Derslerine Git →`, data: { id: cls.id } });
      byTeacher.push({
        id: 't_unassigned_' + cd.id,
        severity: 'err',
        priority: 100,
        title: `${cls.name} · ${SN(S, cd.subj)} (${cd.hours} sa) için öğretmen atanmamış`,
        detail: picked && picked.t
          ? `Öğretmensiz dersler dağıtıma giremez. Uygun aday bulundu: ${picked.t.name} (${picked.t.branch}, mevcut yük ${L[picked.t.id] || 0}/${openOf(S, picked.t).tot} sa).`
          : `Bu derse uygun branş (${SB(S, cd.subj) || 'belirsiz'}) öğretmeni atanmadığı için yerleştirilemiyor.`,
        impact: 'Öğretmen atandığında ders doğrudan dağıtılabilir.',
        actions: acts
      });
    }

    for (const ti of tInfo.values()) {
      const t = ti.t;
      const op = openOf(S, t);
      const load = L[t.id] || 0;
      const deficit = Math.max(0, load - op.tot);
      const closedDayEntries = [...ti.closedByDay.entries()].map(([d, set]) => {
        let closedSlots = 0;
        for (let p = 0; p < P; p++) if ((t.av || {})[d + '-' + p] === 1) closedSlots++;
        return { d, dayName: GUN[d] || `Gün ${d + 1}`, count: set.size, closedSlots };
      }).sort((a, b) => b.count - a.count || b.closedSlots - a.closedSlots);

      if (deficit > 0 || closedDayEntries.length > 0) {
        const top = closedDayEntries[0];
        const acts = [];
        if (top) {
          acts.push({
            act: 'openTeacherDay',
            label: `${top.dayName} Gününü Aç (+${top.closedSlots} sa)`,
            pri: true,
            data: { id: t.id, d: top.d }
          });
        }
        if (closedDayEntries.length > 1 || deficit > P) {
          acts.push({
            act: 'openTeacherAllClosed',
            label: 'Tüm Kapalı Saatleri Aç',
            data: { id: t.id }
          });
        }
        acts.push({ act: 'goFix', label: 'Müsaitlik Matrisi →', data: { go: 'teachers', id: t.id } });

        byTeacher.push({
          id: 't_closed_' + t.id,
          severity: deficit > 0 ? 'err' : 'warn',
          priority: deficit > 0 ? 95 + deficit : 75 + (top ? top.count * 4 : 0),
          title: `${t.name} (${t.branch || 'Öğretmen'}) — ${ti.blocks.length} blok (${ti.hours} sa) yerleşmedi`,
          detail: deficit > 0
            ? `Haftalık yükü (${load} sa) açık kapasitesinden (${op.tot} sa) ${deficit} saat fazla! Kapalı saatleri engelliyor: ${closedDayEntries.slice(0, 3).map(x => `${x.dayName} (${x.closedSlots} sa kapalı)`).join(', ')}.`
            : `Kapalı gün/saatleri ${ti.blocks.length} yerleşmeyen bloğun aday saatlerini daraltıyor: ${closedDayEntries.slice(0, 3).map(x => `${x.dayName} (${x.count} blok etkilendi)`).join(', ')}.`,
          impact: top ? `${top.dayName} açılırsa +${top.closedSlots} saat kapasite ve ${top.count} blok için yeni aday saatler oluşur.` : 'Kapasite açılır.',
          actions: acts
        });
      }

      if (ti.dmaxBlocks.size > 0 && (+t.dmax || P) < P) {
        const curDmax = +t.dmax || P;
        const nextDmax = Math.min(P, curDmax + 1);
        byTeacher.push({
          id: 't_dmax_' + t.id,
          severity: 'warn',
          priority: 82 + ti.dmaxBlocks.size,
          title: `${t.name} — Günlük en fazla ders sınırı (${curDmax} sa) engelliyor`,
          detail: `${ti.dmaxBlocks.size} yerleşmeyen blok, öğretmenin günlük ${curDmax} saat sınırına takıldığı için boş saatlere yerleşemiyor.`,
          impact: `Günlük sınırı ${nextDmax} saate çıkarmak yeni gün içi slotlar açar.`,
          actions: [
            { act: 'relaxTeacherLimit', label: `Günlük Sınırı ${nextDmax} Yap`, pri: true, data: { id: t.id, f: 'dmax', v: nextDmax } },
            { act: 'goFix', label: 'Profili Aç →', data: { go: 'teachers', id: t.id } }
          ]
        });
      }

      if (ti.cmaxBlocks.size > 0 && (+t.cmax || 0) > 0) {
        const curCmax = +t.cmax || 0;
        byTeacher.push({
          id: 't_cmax_' + t.id,
          severity: 'warn',
          priority: 80 + ti.cmaxBlocks.size,
          title: `${t.name} — Ardışık ders sınırı (${curCmax} sa) engelliyor`,
          detail: `${ti.cmaxBlocks.size} yerleşmeyen blok, üst üste en fazla ${curCmax} ders sınırı nedeniyle boş saatlere koyulamıyor.`,
          impact: 'Ardışık sınırı artırmak veya sınırsız yapmak blokları serbest bırakır.',
          actions: [
            { act: 'relaxTeacherLimit', label: `Ardışık Sınırı ${curCmax + 1} Yap`, pri: true, data: { id: t.id, f: 'cmax', v: curCmax + 1 } },
            { act: 'relaxTeacherLimit', label: 'Ardışık Sınırı Kaldır', data: { id: t.id, f: 'cmax', v: 0 } }
          ]
        });
      }

      // Aynı branş / TTKB başka öğretmene yük devri önerisi
      const seenCardIds = new Set();
      for (const blk of ti.blocks) {
        if (seenCardIds.has(blk.cd.id)) continue;
        seenCardIds.add(blk.cd.id);
        const cd = blk.cd;
        const wkMax = schoolWeeklyMax(S);
        const alts = (S.teachers || []).filter(other => {
          if (other.id === t.id) return false;
          const md = modeFor(S, other, cd);
          if (!['brans', 'ttkb', 'ek', 'rehber'].includes(md)) return false;
          const oCap = Math.min(+other.wmax || wkMax, openOf(S, other).tot);
          if (oCap - (L[other.id] || 0) < (+cd.hours || 0)) return false;
          if (tcViolation(S, other, cd)) return false;
          return true;
        }).sort((a, b) => (L[a.id] || 0) - (L[b.id] || 0));

        if (alts.length > 0) {
          const alt = alts[0];
          byTeacher.push({
            id: 't_transfer_' + cd.id,
            severity: 'info',
            priority: 65,
            title: `Ders Devri: ${cName(S, cd.classId)} ${SN(S, cd.subj)} (${cd.hours} sa) → ${alt.name}`,
            detail: `${t.name} (${L[t.id] || 0}/${op.tot} sa) sıkışık durumda. Aynı ders için uygun ${alt.name} (${L[alt.id] || 0}/${openOf(S, alt).tot} sa) öğretmenin boş kapasitesi var.`,
            impact: `${t.name} üzerinden ${cd.hours} saat yük alınarak çakışma azaltılır.`,
            actions: [
              { act: 'reassignCardTeacher', label: `${alt.name} Üzerine Aktar`, pri: true, data: { id: cd.id, t: alt.id } },
              { act: 'goCls', label: 'Görevlendirmeye Git →', data: { id: cd.classId } }
            ]
          });
          break; // öğretmen başına en anlamlı 1 devir önerisi yeterli
        }
      }
    }

    // --- 2) SINIF BAZINDA ÖNERİLER ---
    for (const ci of cInfo.values()) {
      const cls = ci.cls;
      const ch = classHours(S, cls.id);
      const cop = classOpen(S, cls);
      const deficit = Math.max(0, ch - cop.tot);

      if (ci.directFree.length > 0) {
        const first = ci.directFree[0];
        const uniqueDirect = [...new Set(ci.directFree.map(x => x.bid))];
        byClass.push({
          id: 'c_direct_' + cls.id,
          severity: 'info',
          priority: 98,
          title: `${cls.name} — ${uniqueDirect.length} blok doğrudan boş saate yerleşebilir`,
          detail: `${SN(S, first.cd.subj)} (${first.len} sa) dahil ${uniqueDirect.length} blok için ${GUN[first.d]} ${first.p + 1}. ders gibi çakışmasız boş yer hazır durumda.`,
          impact: 'Tek tıkla mevcut boş saatlere yerleştirilebilir.',
          actions: [
            { act: 'placeSingleDirect', label: `${SN(S, first.cd.subj)} Hemen Yerleştir`, pri: true, data: { id: first.bid, d: first.d, p: first.p } },
            { act: 'fill', label: 'Tüm Boşlara Dağıt', data: {} }
          ]
        });
      }

      const clsClosedDays = [...ci.closedByDay.entries()].map(([d, set]) => {
        let closedSlots = 0;
        for (let p = 0; p < P; p++) if ((cls.closed || []).includes(d + '-' + p)) closedSlots++;
        return { d, dayName: GUN[d] || `Gün ${d + 1}`, count: set.size, closedSlots };
      }).sort((a, b) => b.count - a.count || b.closedSlots - a.closedSlots);

      if (deficit > 0 || clsClosedDays.length > 0) {
        const top = clsClosedDays[0];
        const acts = [];
        if (top) {
          acts.push({
            act: 'openClassDay',
            label: `${cls.name} · ${top.dayName} Saatlerini Aç (+${top.closedSlots} sa)`,
            pri: true,
            data: { id: cls.id, d: top.d }
          });
        }
        acts.push({ act: 'goFix', label: 'Sınıf Saatleri →', data: { go: 'classes', id: cls.id } });
        byClass.push({
          id: 'c_closed_' + cls.id,
          severity: deficit > 0 ? 'err' : 'warn',
          priority: deficit > 0 ? 94 + deficit : 76 + (top ? top.count * 3 : 0),
          title: `${cls.name} — Kapalı sınıf saatleri ${ci.blocks.length} bloğu (${ci.hours} sa) engelliyor`,
          detail: deficit > 0
            ? `${cls.name} sınıfında ${ch} saat ders var ama yalnızca ${cop.tot} açık saat tanımlı (${deficit} saat açık gerekli).`
            : `Öğretmenler açık olmasına rağmen ${cls.name} sınıfının kapalı saatleri (${clsClosedDays.slice(0, 3).map(x => `${x.dayName}: ${x.closedSlots} sa`).join(', ')}) yerleşimi engelliyor.`,
          impact: top ? `${top.dayName} açılırsa +${top.closedSlots} saat sınıf kapasitesi kazanılır.` : 'Sınıf kapasitesi artar.',
          actions: acts
        });
      }

      if (ci.lockingBids.size > 0) {
        byClass.push({
          id: 'c_locks_' + cls.id,
          severity: 'warn',
          priority: 83 + ci.lockingBids.size,
          title: `${cls.name} — ${ci.lockingBids.size} kilitli ders yerleşmeyen bloklarla çakışıyor`,
          detail: `${cls.name} sınıfındaki kilitli dersler, yerleşemeyen blokların öğretmenlerinin müsait olduğu saatleri tutuyor.`,
          impact: 'Bu sınıfın kilitleri açılırsa çözücü dersleri kaydırarak boş yer açabilir.',
          actions: [
            { act: 'unlockClassBlocks', label: `${cls.name} Kilitlerini Aç (${ci.lockingBids.size})`, pri: true, data: { id: cls.id } }
          ]
        });
      }

      if (!ci.directFree.length && !clsClosedDays.length && deficit === 0 && !ci.lockingBids.size) {
        const subjs = [...new Set(ci.blocks.map(x => `${SS(S, x.cd.subj)}×${x.b.len}`))].slice(0, 4).join(', ');
        byClass.push({
          id: 'c_summary_' + cls.id,
          severity: 'info',
          priority: 60 + ci.hours,
          title: `${cls.name} — ${ci.blocks.length} blok (${ci.hours} sa) öğretmen/sınıf yoğunluğuna takıldı`,
          detail: `Yerleşmeyenler: ${subjs}. Sınıfın kendi kapalı saati yok; öğretmen müsaitlikleri veya kilitli/büyük blok düzeni nedeniyle çakışma oluşuyor.`,
          impact: 'İlk yerleşmeyen bloğu seçip tabloda yeşil hedefleri veya öğretmen sekmesindeki önerileri inceleyebilirsiniz.',
          actions: [
            { act: 'pick', label: 'İlk Bloğu Tabloda Seç', pri: true, data: { id: ci.blocks[0].bid } },
            { act: 'goCls', label: 'Sınıf Dersleri →', data: { id: cls.id } }
          ]
        });
      }
    }

    // --- 3) GÜN BAZINDA ÖNERİLER ---
    const TList = (S.teachers || []).map(t => ({ t, load: L[t.id] || 0, op: openOf(S, t) }));
    const CList = (S.classes || []).map(cls => ({ cls, h: classHours(S, cls.id), op: classOpen(S, cls) }));
    for (const ds of dayStats) {
      let demand = 0, supply = 0;
      for (const x of CList) {
        const otherOpen = x.op.tot - x.op.per[ds.d];
        demand += Math.max(0, x.h - otherOpen);
      }
      for (const x of TList) {
        if (!x.load) continue;
        supply += Math.min(x.load, x.op.per[ds.d]);
      }
      const shortfall = Math.max(0, demand - supply);

      const topTeachers = [...ds.teacherClosedMap.values()].sort((a, b) => b.bids.size - a.bids.size || b.closedSlots - a.closedSlots);
      const topClasses = [...ds.classClosedMap.values()].sort((a, b) => b.bids.size - a.bids.size || b.closedSlots - a.closedSlots);

      if (!topTeachers.length && !topClasses.length && !ds.lockingBids.size && shortfall === 0) continue;

      const reasons = [];
      if (shortfall > 0) reasons.push(`günlük arz açığı: ${shortfall} saat (talep ${demand} / arz ${supply})`);
      if (topTeachers.length) reasons.push(`${topTeachers.length} öğretmenin kapalı saati (${topTeachers.slice(0, 3).map(x => x.t.name).join(', ')})`);
      if (topClasses.length) reasons.push(`${topClasses.length} sınıfın kapalı saati (${topClasses.slice(0, 2).map(x => x.cls.name).join(', ')})`);
      if (ds.lockingBids.size) reasons.push(`${ds.lockingBids.size} kilitli blok çakışması`);

      const acts = [];
      for (const tt of topTeachers.slice(0, 2)) {
        acts.push({
          act: 'openTeacherDay',
          label: `${tShort(tt.t)}: ${ds.dayName} Aç (+${tt.closedSlots} sa)`,
          pri: acts.length === 0,
          data: { id: tt.t.id, d: ds.d }
        });
      }
      if (ds.lockingBids.size > 0) {
        acts.push({
          act: 'unlockDayBlocks',
          label: `${ds.dayName} Kilitlerini Aç (${ds.lockingBids.size})`,
          pri: acts.length === 0,
          data: { d: ds.d }
        });
      }
      if (topClasses.length > 0 && acts.length < 3) {
        acts.push({
          act: 'openClassDay',
          label: `${topClasses[0].cls.name}: ${ds.dayName} Aç`,
          pri: acts.length === 0,
          data: { id: topClasses[0].cls.id, d: ds.d }
        });
      }

      byDay.push({
        id: 'd_day_' + ds.d,
        severity: shortfall > 0 ? 'err' : 'warn',
        priority: (shortfall > 0 ? 95 + shortfall : 60) + ds.unplacedAffected.size * 5 + ds.lockingBids.size * 4,
        title: `${ds.dayName} — ${ds.unplacedAffected.size || topTeachers.length || ds.lockingBids.size} yerleşim darboğazı`,
        detail: `Bu günde tespit edilen engeller: ${reasons.join(' · ')}.`,
        impact: topTeachers.length
          ? `${ds.dayName} gününde öncelikli öğretmen(ler) açıldığında gün yoğunluğu önemli ölçüde rahatlar.`
          : `${ds.dayName} günündeki kilit/kapalı saat kısıtları gevşetildiğinde dağıtılamayan derslere alan açılır.`,
        actions: acts
      });
    }

    // --- 4) DİĞER PROGRAM ÖNERİLERİ (Blok Bölme, Kilit Açma, Kural Gevşetme, Derslik, Otomatik Deneme) ---
    // 4a. Blok bölme / parçalama (2+ saatlik yerleşmeyen blokları 1 saatlik parçalara ayırma)
    let splitAdded = 0;
    for (const uc of unplacedCards.values()) {
      if (splitAdded >= 6) break;
      const cd = uc.cd;
      if (uc.maxLen < 2) continue;
      const parts = parsePat(cd.pattern, cd.hours);
      const idx = parts.findIndex(x => x === uc.maxLen);
      if (idx < 0) continue;
      const splitPiece = uc.maxLen === 2 ? [1, 1] : uc.maxLen === 3 ? [2, 1] : [Math.ceil(uc.maxLen / 2), Math.floor(uc.maxLen / 2)];
      const nextParts = [...parts.slice(0, idx), ...splitPiece, ...parts.slice(idx + 1)].sort((a, b) => b - a);
      const nextPat = nextParts.join('+');
      if (nextPat === cd.pattern) continue;
      // Eğer 'diff' kuralı açıksa ve bölme gün sayısını aşarsa uyar ama yine de seçenek sun
      const exceedsDays = Boolean(diffRule && nextParts.length > D);
      other.push({
        id: 'o_split_' + cd.id,
        severity: 'info',
        priority: exceedsDays ? 62 : 84,
        title: `Blok Bölme: ${uc.cls.name} ${SN(S, cd.subj)} (${cd.pattern} → ${nextPat})`,
        detail: `${uc.maxLen} saatlik ardışık blok tek parça halinde boşluklara sığmıyor.${exceedsDays ? ' (Not: Blok sayısı gün sayısını aştığı için aynı güne 2 blok düşebilir.)' : ' Daha küçük parçalara bölmek parçalı boş saatlere yerleşmesini sağlar.'}`,
        impact: `Blok düzeni ${nextPat} yapılarak esneklik artırılır.`,
        actions: [
          { act: 'splitUnplacedCard', label: `Bloku ${nextPat} Yap`, pri: true, data: { id: cd.id, p: nextPat } }
        ]
      });
      splitAdded++;
    }

    // 4b. Aynı ders farklı gün ('diff') nedeniyle blok birleştirme önerisi
    if (diffRule) {
      for (const uc of unplacedCards.values()) {
        if (!uc.t) continue;
        const cd = uc.cd;
        const parts = parsePat(cd.pattern, cd.hours);
        const openDays = openOf(S, uc.t).per.filter(v => v > 0).length;
        if (parts.length > openDays && parts.length <= D && parts.length >= 2) {
          // En küçük iki bloğu birleştir (P'yi aşmadan)
          const sorted = parts.slice().sort((a, b) => a - b);
          if (sorted[0] + sorted[1] <= P) {
            const merged = [sorted[0] + sorted[1], ...sorted.slice(2)].sort((a, b) => b - a).join('+');
            other.push({
              id: 'o_merge_' + cd.id,
              severity: 'err',
              priority: 92,
              title: `Blok Birleştirme: ${uc.cls.name} ${SN(S, cd.subj)} (${cd.pattern} → ${merged})`,
              detail: `Bu ders ${parts.length} bloğa bölünmüş ama ${uc.t.name} yalnızca ${openDays} gün açık; “aynı ders farklı günlere” kuralıyla sığması imkânsız.`,
              impact: `Blok sayısı ${parts.length - 1}’e düşürülerek mevcut açık günlere sığması sağlanır.`,
              actions: [
                { act: 'splitUnplacedCard', label: `Bloku ${merged} Yap`, pri: true, data: { id: cd.id, p: merged } }
              ]
            });
          }
        }
      }
    }

    // 4c. Doğrudan engelleyen kilitli dersler
    const topLocks = [...lockingBlockHits.values()].sort((a, b) => b.blockedUnplaced.size - a.blockedUnplaced.size);
    if (topLocks.length > 0) {
      const top = topLocks[0];
      const lbl = top.cd ? `${cName(S, top.cd.classId)} ${SS(S, top.cd.subj)} (${GUN[top.pl.d]} ${top.pl.p + 1}. ders)` : top.bid;
      const acts = [
        { act: 'unlockSingleBlock', label: `Bu Kilidi Aç`, pri: true, data: { id: top.bid } }
      ];
      if (topLocks.length > 1) {
        acts.push({ act: 'unlockAll', label: `Tüm Kilitleri Aç (${lockedIds(S).length})`, data: {} });
      }
      other.push({
        id: 'o_locks_top',
        severity: 'warn',
        priority: 88 + top.blockedUnplaced.size,
        title: `Kilitli Ders Engeli: ${lbl}`,
        detail: `Toplam ${topLocks.length} kilitli blok, yerleşmeyen derslerin aday saatleriyle doğrudan çakışıyor. En çok etkileyen kilit: ${lbl} (${top.blockedUnplaced.size} bloğu blokluyor).`,
        impact: 'Kilidi açmak çözücünün çakışan dersleri kaydırmasına izin verir.',
        actions: acts
      });
    }

    // 4d. Kural gevşetme önerileri (öğle arası, farklı gün, iki ders aynı gün, saat yasağı)
    if (ruleHits.lunch.size > 0 && lunchRule) {
      other.push({
        id: 'o_rule_lunch',
        severity: 'warn',
        priority: 81,
        title: `Öğle Arası Blok Kuralı (${ruleHits.lunch.size} bloğu kısıtlıyor)`,
        detail: `${lunchAfter}. ders sonrasındaki öğle arası nedeniyle çok saatli bloklar öğle öncesinden sonrasına geçemiyor.`,
        impact: 'Kural geçici olarak kapatılırsa çok saatli bloklar için ekstra saatler açılır.',
        actions: [
          { act: 'relaxRule', label: 'Öğle Arası Kuralını Kapat', pri: true, data: { id: lunchRule.id } }
        ]
      });
    }
    if (ruleHits.diff.size > 0 && diffRule) {
      other.push({
        id: 'o_rule_diff',
        severity: 'warn',
        priority: 79,
        title: `Aynı Ders Farklı Günlere Kuralı (${ruleHits.diff.size} blokta engel)`,
        detail: 'Bazı derslerin kalan blokları, öğretmenin veya sınıfın diğer günleri dolu olduğu için aynı güne konamadığından açıkta kaldı.',
        impact: 'Kuralı geçici olarak esnetmek veya blok birleştirmek kalan dersleri yerleştirebilir.',
        actions: [
          { act: 'relaxRule', label: 'Farklı Gün Kuralını Kapat', data: { id: diffRule.id } }
        ]
      });
    }
    for (const { rule, bids } of ruleHits.pair.values()) {
      other.push({
        id: 'o_rule_pair_' + rule.id,
        severity: 'warn',
        priority: 77,
        title: `Aynı Gün Olmasın Kuralı: ${SN(S, rule.a)} ↔ ${SN(S, rule.b)}`,
        detail: `Bu kural ${bids.size} yerleşmeyen bloğun aday günlerini kısıtlıyor.`,
        impact: 'Kural kapatıldığında her iki ders aynı günde de yerleştirilebilir.',
        actions: [
          { act: 'relaxRule', label: 'Kuralı Devre Dışı Bırak', pri: true, data: { id: rule.id } }
        ]
      });
    }
    for (const { rule, bids } of ruleHits.forbid.values()) {
      other.push({
        id: 'o_rule_forbid_' + rule.id,
        severity: 'warn',
        priority: 78,
        title: `Saat Yasağı Kuralı: ${SN(S, rule.a)} (${(rule.periods || []).map(x => (+x + 1) + '.').join(', ')} saatler)`,
        detail: `Saat yasağı ${bids.size} yerleşmeyen bloğun aday saatlerini daraltıyor.`,
        impact: 'Saat yasağını kaldırmak bu ders için yasaklı saatleri yeniden açar.',
        actions: [
          { act: 'relaxRule', label: 'Saat Yasağını Kaldır', pri: true, data: { id: rule.id } }
        ]
      });
    }

    // 4e. Sabit derslik / OR-Tools derslik tanısı
    const roomBlockedCards = new Set();
    if (extraDiag && Array.isArray(extraDiag.zeroCandidateBlocks)) {
      for (const z of extraDiag.zeroCandidateBlocks) {
        if (z.reason === 'NO_ELIGIBLE_ROOM' && z.blockId) roomBlockedCards.add(z.blockId.split(':')[0]);
      }
    }
    for (const uc of unplacedCards.values()) {
      if (uc.cd.roomId || roomBlockedCards.has(uc.cd.id)) {
        const rm = (S.rooms || []).find(r => r.id === uc.cd.roomId);
        if (rm || roomBlockedCards.has(uc.cd.id)) {
          other.push({
            id: 'o_room_' + uc.cd.id,
            severity: 'warn',
            priority: 85,
            title: `Derslik Kısıtı: ${uc.cls.name} ${SN(S, uc.cd.subj)}${rm ? ` (${rm.name})` : ''}`,
            detail: 'Sabit derslik seçimi, derslik kapasitesi veya dersliğin kapalı saatleri bu bloğun yerleşmesini engelliyor olabilir.',
            impact: 'Sabit derslik zorunluluğu kaldırıldığında ders uygun başka dersliklere yerleşebilir.',
            actions: [
              ...(uc.cd.roomId ? [{ act: 'clearCardRoom', label: 'Sabit Dersliği Kaldır', pri: true, data: { id: uc.cd.id } }] : []),
              { act: 'goFix', label: 'Derslikleri İncele →', data: { go: 'school', id: '' } }
            ]
          });
        }
      }
    }

    // 4e-2. OR-Tools CP-SAT gün darboğazı, farklı gün ve paralel grup tanıları
    if (extraDiag && Array.isArray(extraDiag.dayBottlenecks)) {
      for (const db of extraDiag.dayBottlenecks) {
        const d = Number(db.day);
        const dayName = GUN[d] || `Gün ${d + 1}`;
        if (!byDay.some(x => x.id === 'd_day_' + d)) {
          byDay.push({
            id: 'd_ortools_day_' + d,
            severity: 'err',
            priority: 98 + Number(db.deficit || 0),
            title: `${dayName} — OR-Tools Kapasite Darboğazı (${db.deficit} saat açık)`,
            detail: `Sınıfların diğer günlerdeki açık kapasiteleri nedeniyle ${dayName} gününde en az ${db.requiredClassHours} saat ders işlenmesi zorunlu, ancak görevli öğretmenlerin bu gündeki açık kapasitesi toplam ${db.availableTeacherSlots} saat.`,
            impact: `${dayName} gününde kapalı olan öğretmenlerin saatleri açıldığında darboğaz giderilir.`,
            actions: [{ act: 'goFix', label: 'Öğretmen Müsaitliklerini Aç →', pri: true, data: { go: 'teachers', id: '' } }]
          });
        }
      }
    }
    if (extraDiag && Array.isArray(extraDiag.diffDayConflicts)) {
      for (const dc of extraDiag.diffDayConflicts) {
        const cd = (S.cards || []).find(x => x.id === dc.assignmentId);
        if (!cd || other.some(x => x.id === 'o_merge_' + cd.id)) continue;
        const parts = parsePat(cd.pattern, cd.hours).slice().sort((a, b) => a - b);
        const canMerge = parts.length >= 2 && (parts[0] + parts[1]) <= P;
        const merged = canMerge ? [parts[0] + parts[1], ...parts.slice(2)].sort((a, b) => b - a).join('+') : '';
        other.push({
          id: 'o_merge_' + cd.id,
          severity: 'err',
          priority: 94,
          title: `OR-Tools Farklı Gün Çakışması: ${cName(S, cd.classId)} ${SN(S, cd.subj)} (${dc.blockCount} blok > ${dc.openDays} açık gün)`,
          detail: `Ders ${dc.blockCount} ayrı bloğa bölünmüş ancak öğretmen/sınıf ortak açık gün sayısı yalnızca ${dc.openDays}. Zorunlu farklı gün kuralıyla sığamaz.`,
          impact: merged ? `Blok düzeni ${merged} yapılarak veya kapalı gün açılarak çözülebilir.` : 'Kapalı günlerden biri açılmalı veya farklı gün kuralı esnetilmelidir.',
          actions: [
            ...(merged ? [{ act: 'splitUnplacedCard', label: `Bloku ${merged} Yap`, pri: true, data: { id: cd.id, p: merged } }] : []),
            { act: 'goFix', label: 'Öğretmeni Aç →', data: { go: 'teachers', id: dc.teacherId || '' } }
          ]
        });
      }
    }
    if (extraDiag && Array.isArray(extraDiag.parallelGroupConflicts)) {
      for (const pgc of extraDiag.parallelGroupConflicts) {
        other.push({
          id: 'o_pg_' + pgc.parallelGroupId,
          severity: 'err',
          priority: 93,
          title: `Ortak Seçmeli / Paralel Grup Uyuşmazlığı (${pgc.parallelGroupId})`,
          detail: `"${pgc.parallelGroupId}" ortak blok grubundaki derslerin öğretmen ve sınıflarında aynı anda açık olan hiçbir ortak ders saati bulunmuyor.`,
          impact: 'Gruptaki öğretmenlerin kapalı saatleri uyumlu hale getirildiğinde paralel dersler aynı saate yerleşir.',
          actions: [{ act: 'goFix', label: 'Görevlendirmeleri İncele →', pri: true, data: { go: 'assignments', id: '' } }]
        });
      }
    }

    // 4f. Otomatik Deneme (hangi tek öğretmen açılırsa %100 çözülür?)
    const closedTeachersCnt = (S.teachers || []).filter(t => Object.values(t.av || {}).some(v => v === 1)).length;
    if (closedTeachersCnt > 0) {
      other.push({
        id: 'o_auto_relax',
        severity: 'info',
        priority: 70,
        address: '7. Dağıtım ve Program → Çözüm Önerileri → Otomatik Tek-Tek Deneme',
        title: 'Otomatik Tek-Tek Deneme ile Kesin Çözüm Bul',
        detail: `Kapalı saati bulunan ${closedTeachersCnt} öğretmen tek tek test edilerek yalnızca birinin saatlerini açmanın tüm programı %100 çözüp çözmediği ölçülür.`,
        impact: 'Deneme sonunda kesin çözüm sağlayan öğretmenler tek tıkla uygulanabilir olarak listelenir.',
        actions: [
          { act: 'relax', label: 'Otomatik Denemeyi Başlat', pri: true, data: {} }
        ]
      });
    }

    // --- 5) HER YERLEŞMEYEN BLOK İÇİN DOĞRUDAN ADRESLİ & DOĞRULANMIŞ KESİN ÇÖZÜM SİMÜLATÖRÜ ---
    const fmtSpan = (d, p, len) => `${GUN[d] || ('Gün ' + (d + 1))} ${p + 1}${len > 1 ? '–' + (p + len) : ''}. ders`;
    const wkMaxSchool = schoolWeeklyMax(S);
    const directFixes = [];
    const byBlock = {};

    const countTeacherDayLoad = (tid, d) => {
      const tg = o.tG[tid] || {};
      let h = 0;
      for (let p = 0; p < P; p++) if (tg[d + '-' + p]) h++;
      return h;
    };
    const hasPartnerOnDay = (cid, subjKey, d) => {
      const prs = pairBySubj.get(subjKey) || [];
      if (!prs.length) return false;
      const cg = o.cG[cid] || {};
      const partners = new Set();
      for (const r of prs) {
        if (r.a === subjKey && r.b) partners.add(r.b);
        if (r.b === subjKey && r.a) partners.add(r.a);
      }
      for (let p = 0; p < P; p++) {
        const cell = cg[d + '-' + p];
        if (cell && cell.card && partners.has(cell.card.subj)) return true;
      }
      return false;
    };
    const cardUsedDays = (cdObj, exclBid) => {
      const used = new Set();
      const ps = parsePat(cdObj.pattern, cdObj.hours);
      for (let k = 0; k < ps.length; k++) {
        const bKey = cdObj.id + ':' + k;
        if (bKey === exclBid) continue;
        const pl = S.place[bKey];
        if (pl && Number.isInteger(pl.d)) used.add(pl.d);
      }
      return used;
    };
    const canSlotRespectRules = (clsObj, tObj, cdObj, exclBid, d, p, len, opts = {}) => {
      if (p < 0 || p + len > P) return false;
      const cg = o.cG[clsObj.id] || {};
      const tg = tObj ? (o.tG[tObj.id] || {}) : {};
      for (let k = 0; k < len; k++) {
        const key = d + '-' + (p + k);
        if (cg[key] || (tObj && tg[key])) return false;
      }
      if (!opts.ignoreLunch && lunchRule && lunchAfter > 0 && len > 1 && p < lunchAfter && p + len > lunchAfter) return false;
      const fbSet = new Set((forbidBySubj.get(cdObj.subj) || []).flatMap(r => (r.periods || []).map(Number)));
      if (!opts.ignoreForbid) {
        for (let k = 0; k < len; k++) if (fbSet.has(p + k)) return false;
      }
      if (!opts.ignorePair && hasPartnerOnDay(clsObj.id, cdObj.subj, d)) return false;
      const totalPieces = opts.totalPieces || parsePat(cdObj.pattern, cdObj.hours).length;
      if (!opts.ignoreDiff && diffRule && !cdObj.allowMultipleSameDay && totalPieces <= D) {
        const uDays = opts.usedDays || cardUsedDays(cdObj, exclBid);
        if (uDays.has(d)) return false;
      }
      if (tObj) {
        const dm = Math.max(1, Math.min(P, +tObj.dmax || P));
        const extraDayLoad = (opts.extraTeacherDayLoad && opts.extraTeacherDayLoad[d]) || 0;
        if (!opts.ignoreDmax && countTeacherDayLoad(tObj.id, d) + extraDayLoad + len > dm) return false;
        const cmx = +tObj.cmax || 0;
        if (!opts.ignoreCmax && cmx > 0 && cmx < P) {
          let run = len;
          for (let q = p - 1; q >= 0 && (tg[d + '-' + q] || (opts.extraTeacherSlots && opts.extraTeacherSlots.has(d + '-' + q))); q--) run++;
          for (let q = p + len; q < P && (tg[d + '-' + q] || (opts.extraTeacherSlots && opts.extraTeacherSlots.has(d + '-' + q))); q++) run++;
          if (run > cmx) return false;
        }
        if (!opts.ignoreTcDay && tcDayHardRule) {
          let totTcBlk = 0;
          for (const cd2 of S.cards) {
            if (cd2.classId === clsObj.id && (cd2.teacherId === tObj.id || cd2.coTeacherId === tObj.id)) {
              totTcBlk += parsePat(cd2.pattern, cd2.hours).length;
            }
          }
          const cap = Math.max(1, Math.ceil(totTcBlk / D));
          const seenBids = new Set();
          for (let q = 0; q < P; q++) {
            const cell = tg[d + '-' + q];
            if (cell && cell.id !== exclBid && cell.card && cell.card.classId === clsObj.id) seenBids.add(cell.id);
          }
          if (seenBids.size >= cap) return false;
        }
        if (!opts.ignoreTcGap && tcGapHardRule) {
          if (p > 0) {
            const pv = tg[d + '-' + (p - 1)];
            if (pv && pv.id !== exclBid && pv.card && pv.card.classId === clsObj.id) return false;
          }
          if (p + len < P) {
            const nx = tg[d + '-' + (p + len)];
            if (nx && nx.id !== exclBid && nx.card && nx.card.classId === clsObj.id) return false;
          }
        }
        if (!opts.ignoreTcMax && tcMaxHardLimit > 0) {
          let curClsDayH = (opts.extraTeacherClassDayLoad && opts.extraTeacherClassDayLoad[d]) || 0;
          for (let q = 0; q < P; q++) {
            const cell = tg[d + '-' + q];
            if (cell && cell.id !== exclBid && cell.card && cell.card.classId === clsObj.id) curClsDayH++;
          }
          if (curClsDayH + len > tcMaxHardLimit) return false;
        }
      }
      return true;
    };

    for (const i of o.un) {
      const bid = m.bid[i];
      const b = m.blocks[i];
      const cd = cm.get(bid.split(':')[0]);
      if (!cd) continue;
      const cls = S.classes[b.c];
      const t = b.t >= 0 ? S.teachers[b.t] : null;
      if (!cls) continue;
      const subjName = SN(S, cd.subj);
      const partsAll = parsePat(cd.pattern, cd.hours);
      const clsClosedSet = new Set(cls.closed || []);
      let fix = null;

      // DURUM 0: Öğretmen atanmamış ders -> hem branşça uygun hem de boş saatte müsait öğretmen bul
      if (!t) {
        const eligibles = (S.teachers || []).filter(cand => {
          const md = modeFor(S, cand, cd);
          if (!['brans', 'ttkb', 'ek', 'rehber'].includes(md)) return false;
          const cap = Math.min(+cand.wmax || wkMaxSchool, openOf(S, cand).tot);
          if (cap - (L[cand.id] || 0) < (+cd.hours || 0)) return false;
          if (tcViolation(S, cand, cd)) return false;
          return true;
        }).sort((a, b2) => (L[a.id] || 0) - (L[b2.id] || 0));

        let bestPair = null;
        for (const cand of eligibles) {
          const cAv = cand.av || {};
          for (let d = 0; d < D && !bestPair; d++) {
            for (let p = 0; p + b.len <= P; p++) {
              let openOk = true;
              for (let k = 0; k < b.len; k++) {
                const key = d + '-' + (p + k);
                if (clsClosedSet.has(key) || cAv[key] === 1) { openOk = false; break; }
              }
              if (openOk && canSlotRespectRules(cls, cand, cd, bid, d, p, b.len)) {
                bestPair = { cand, d, p };
                break;
              }
            }
          }
          if (bestPair) break;
        }

        if (bestPair && partsAll.length === 1) {
          const { cand, d, p } = bestPair;
          fix = {
            id: 'df_assign_place_' + bid,
            blockId: bid,
            guaranteed: true,
            severity: 'ok',
            priority: 100,
            address: `5. Ders Görevlendirmeleri → ${cls.name} → ${subjName} (Öğretmen Seçimi)`,
            title: `${cls.name} · ${subjName} (${b.len} sa) — Öğretmen Ata ve ${fmtSpan(d, p, b.len)}'e Yerleştir`,
            detail: `Bu derse henüz öğretmen atanmamış. Uygun branş/TTKB öğretmeni ${cand.name} (${L[cand.id] || 0}/${openOf(S, cand).tot} sa) ${cls.name} sınıfının boş olduğu ${fmtSpan(d, p, b.len)} saatinde tamamen müsait.`,
            impact: `KESİN ÇÖZÜM: ${cand.name} atanır ve blok anında ${fmtSpan(d, p, b.len)} saatine yerleştirilir.`,
            actions: [
              { act: 'exactAssignAndPlace', label: `✓ ${cand.name} Ata & ${fmtSpan(d, p, b.len)}'e Yerleştir`, pri: true, data: { cid: cd.id, bid, t: cand.id, d, p } },
              { act: 'goCls', label: 'Adrese Git →', data: { id: cls.id } }
            ]
          };
        } else if (eligibles.length > 0) {
          const cand = bestPair ? bestPair.cand : eligibles[0];
          fix = {
            id: 'df_assign_' + bid,
            blockId: bid,
            guaranteed: Boolean(bestPair),
            severity: 'err',
            priority: 97,
            address: `5. Ders Görevlendirmeleri → ${cls.name} → ${subjName}`,
            title: `${cls.name} · ${subjName} (${b.len} sa) — Öğretmen Atanmamış`,
            detail: `Öğretmensiz ders dağıtıma giremez. Uygun öğretmen: ${cand.name} (${cand.branch || ''}, yük ${L[cand.id] || 0}/${openOf(S, cand).tot} sa).`,
            impact: `${cand.name} atandıktan sonra tüm bloklar doğrudan dağıtılır.`,
            actions: [
              ...(bestPair ? [{ act: 'exactAssignAndPlace', label: `✓ ${cand.name} Ata & ${fmtSpan(bestPair.d, bestPair.p, b.len)}'e Yerleştir`, pri: true, data: { cid: cd.id, bid, t: cand.id, d: bestPair.d, p: bestPair.p } }] : [{ act: 'assignCardTeacher', label: `${cand.name} Öğretmenini Ata`, pri: true, data: { id: cd.id, t: cand.id } }]),
              { act: 'goCls', label: 'Adrese Git →', data: { id: cls.id } }
            ]
          };
        } else {
          fix = {
            id: 'df_not_' + bid,
            blockId: bid,
            guaranteed: false,
            severity: 'err',
            priority: 96,
            address: `3. Öğretmenler ve Müsaitlik → Öğretmen Ekle (${SB(S, cd.subj) || 'Branş'})`,
            title: `${cls.name} · ${subjName} (${b.len} sa) — Uygun Branş Öğretmeni Yok / Kapasite Dolu`,
            detail: `${SB(S, cd.subj) || subjName} alanında boş kapasitesi olan öğretmen bulunamadı.`,
            impact: 'Yeni öğretmen ekleyin veya mevcut branş öğretmeninin haftalık/kapalı saat kapasitesini artırın.',
            actions: [
              { act: 'goFix', label: '3. Öğretmenler Sayfasına Git →', pri: true, data: { go: 'teachers', id: '' } },
              { act: 'goCls', label: `${cls.name} Derslerine Git →`, data: { id: cls.id } }
            ]
          };
        }
      }

      // DURUM 1: Doğrudan çakışmasız boş saat zaten hazır
      if (!fix && t) {
        for (const s of (c.cands[i] || [])) {
          if (c.valid(i, s)) {
            const d = (s / P) | 0, p = s % P;
            fix = {
              id: 'df_direct_' + bid,
              blockId: bid,
              guaranteed: true,
              severity: 'ok',
              priority: 100,
              address: `7. Dağıtım ve Program → ${cls.name} Tablosu → ${fmtSpan(d, p, b.len)}`,
              title: `${cls.name} · ${subjName} (${b.len} sa · ${t.name}) — Hazır Boş Yer Var`,
              detail: `Hem ${cls.name} sınıfı hem ${t.name} öğretmeni ${fmtSpan(d, p, b.len)} saatinde tamamen boş ve tüm kurallara uygun.`,
              impact: `KESİN ÇÖZÜM: Hiçbir kapalı saati veya kuralı değiştirmeden ${fmtSpan(d, p, b.len)} saatine anında yerleşir.`,
              actions: [
                { act: 'placeSingleDirect', label: `✓ ${fmtSpan(d, p, b.len)}'e Hemen Yerleştir`, pri: true, data: { id: bid, d, p } },
                { act: 'pick', label: 'Tabloda Göster →', data: { id: bid } }
              ]
            };
            break;
          }
        }
      }

      // DURUM 2: 1-Adımlı Kempe / Kaydırma ile Sıfır Kısıt Değişiklikli Kesin Çözüm
      if (!fix && t) {
        const cg = o.cG[cls.id] || {};
        const tg = o.tG[t.id] || {};
        for (const s1 of (c.cands[i] || [])) {
          const d1 = (s1 / P) | 0, p1 = s1 % P;
          const blockers = new Set();
          for (let k = 0; k < b.len; k++) {
            const key = d1 + '-' + (p1 + k);
            if (cg[key]) blockers.add(cg[key].i);
            if (tg[key]) blockers.add(tg[key].i);
          }
          if (blockers.size !== 1) continue;
          const j = [...blockers][0];
          const otherBid = m.bid[j];
          const otherPl = S.place[otherBid];
          if (!otherPl || otherPl.lock || c.pos[j] < 0) continue;
          const prevS = c.pos[j];
          c.unplace(j);
          let foundS2 = -1;
          if (c.valid(i, s1)) {
            c.place(i, s1);
            for (const s2 of (c.cands[j] || [])) {
              if (s2 !== prevS && c.valid(j, s2)) { foundS2 = s2; break; }
            }
            c.unplace(i);
          }
          c.place(j, prevS);
          if (foundS2 >= 0) {
            const d2 = (foundS2 / P) | 0, p2 = foundS2 % P;
            const otherB = m.blocks[j];
            const otherCd = cm.get(otherBid.split(':')[0]);
            const otherCls = S.classes[otherB.c];
            const otherT = otherB.t >= 0 ? S.teachers[otherB.t] : null;
            const otherLbl = `${otherCls ? otherCls.name : ''} ${otherCd ? SN(S, otherCd.subj) : otherBid}`;
            fix = {
              id: 'df_swap_' + bid,
              blockId: bid,
              guaranteed: true,
              severity: 'ok',
              priority: 99,
              address: `7. Dağıtım ve Program → ${otherLbl} (${fmtSpan(otherPl.d, otherPl.p, otherB.len)} → ${fmtSpan(d2, p2, otherB.len)})`,
              title: `${cls.name} · ${subjName} (${b.len} sa · ${t.name}) — 1 Ders Kaydırarak Kesin Çözüm`,
              detail: `${fmtSpan(d1, p1, b.len)} saatinde yalnızca ${otherLbl}${otherT ? ' (' + otherT.name + ')' : ''} dersi bulunuyor ve o ders ${fmtSpan(d2, p2, otherB.len)} boş saatine hiçbir kuralı bozmadan kayabiliyor.`,
              impact: `KESİN ÇÖZÜM (Kapalı saat açmadan): ${otherLbl} → ${fmtSpan(d2, p2, otherB.len)} kaydırılır, ${cls.name} ${subjName} → ${fmtSpan(d1, p1, b.len)} yerleşir.`,
              actions: [
                { act: 'exactSwapAndPlace', label: `✓ Kaydır ve ${fmtSpan(d1, p1, b.len)}'e Yerleştir`, pri: true, data: { bid, d1, p1, moveBid: otherBid, d2, p2 } },
                { act: 'pick', label: 'Tabloda Göster →', data: { id: otherBid } }
              ]
            };
            break;
          }
        }
      }

      // DURUM 3: Nokta Atışı Blok Bölme (2 -> 1+1 veya 3 -> 2+1) ile Mevcut Boş Saatlere Kesin Çözüm
      if (!fix && t && b.len >= 2) {
        const subPieces = b.len === 2 ? [1, 1] : b.len === 3 ? [2, 1] : [Math.ceil(b.len / 2), Math.floor(b.len / 2)];
        const idxInPat = partsAll.indexOf(b.len);
        if (idxInPat >= 0) {
          const nextParts = [...partsAll.slice(0, idxInPat), ...subPieces, ...partsAll.slice(idxInPat + 1)].sort((a, b2) => b2 - a);
          const nextPat = nextParts.join('+');
          // Yalnızca bu kartın tek yerleşmeyen bloğu buysa mevcut yerleşmiş diğer parçaları koruyarak kalan parçaları boş saatlere doğrula
          const otherUnplacedOnSameCard = o.un.some(uIdx => uIdx !== i && m.bid[uIdx].split(':')[0] === cd.id);
          if (!otherUnplacedOnSameCard && nextPat !== cd.pattern) {
            const tAv = t.av || {};
            const uDays = new Set(cardUsedDays(cd, bid));
            const extraLoad = {};
            const extraSlots = new Set();
            const pickedSlots = [];
            for (const plen of subPieces) {
              let found = null;
              for (let d = 0; d < D && !found; d++) {
                for (let p = 0; p + plen <= P; p++) {
                  let openOk = true;
                  for (let k = 0; k < plen; k++) {
                    const key = d + '-' + (p + k);
                    if (clsClosedSet.has(key) || tAv[key] === 1 || extraSlots.has(key)) { openOk = false; break; }
                  }
                  if (!openOk) continue;
                  if (canSlotRespectRules(cls, t, cd, bid, d, p, plen, {
                    usedDays: uDays,
                    totalPieces: nextParts.length,
                    extraTeacherDayLoad: extraLoad,
                    extraTeacherClassDayLoad: extraLoad,
                    extraTeacherSlots: extraSlots
                  })) {
                    found = { d, p, len: plen };
                    break;
                  }
                }
              }
              if (!found) break;
              pickedSlots.push(found);
              uDays.add(found.d);
              extraLoad[found.d] = (extraLoad[found.d] || 0) + plen;
              for (let k = 0; k < plen; k++) extraSlots.add(found.d + '-' + (found.p + k));
            }
            if (pickedSlots.length === subPieces.length) {
              const slotsDesc = pickedSlots.map(s => fmtSpan(s.d, s.p, s.len)).join(' + ');
              const slotsCode = pickedSlots.map(s => `${s.d}:${s.p}:${s.len}`).join(',');
              fix = {
                id: 'df_split_' + bid,
                blockId: bid,
                guaranteed: true,
                severity: 'ok',
                priority: 98,
                address: `5. Ders Görevlendirmeleri → ${cls.name} → ${subjName} → Blok Düzeni (${cd.pattern} → ${nextPat})`,
                title: `${cls.name} · ${subjName} (${b.len} sa · ${t.name}) — Blok Bölme ile Kesin Çözüm`,
                detail: `${b.len} saat üst üste boşluk yok; ancak blok ${nextPat} yapıldığında ${slotsDesc} saatleri hem sınıfta hem öğretmende boş ve kurallara tam uygun.`,
                impact: `KESİN ÇÖZÜM (Kapalı saat açmadan): Blok ${nextPat} yapılır ve parçalar anında ${slotsDesc} saatlerine yerleştirilir.`,
                actions: [
                  { act: 'exactSplitAndPlace', label: `✓ Bloğu ${nextPat} Yap & Yerleştir (${slotsDesc})`, pri: true, data: { cid: cd.id, origBid: bid, pat: nextPat, slots: slotsCode } },
                  { act: 'goCls', label: 'Adrese Git →', data: { id: cls.id } }
                ]
              };
            }
          }
        }
      }

      // DURUM 4: Nokta Atışı Kapalı Saat Açma (Tüm günü açmadan yalnızca gereken 1–2 saati açarak %100 Kesin Çözüm)
      if (!fix && t) {
        const tAv = t.av || {};
        let bestOpen = null;
        for (let d = 0; d < D; d++) {
          for (let p = 0; p + b.len <= P; p++) {
            if (!canSlotRespectRules(cls, t, cd, bid, d, p, b.len)) continue;
            const tClosed = [];
            const cClosed = [];
            for (let k = 0; k < b.len; k++) {
              const key = d + '-' + (p + k);
              if (tAv[key] === 1) tClosed.push(key);
              if (clsClosedSet.has(key)) cClosed.push(key);
            }
            if (!tClosed.length && !cClosed.length) continue;
            const cost = cClosed.length * 4 + tClosed.length;
            if (!bestOpen || cost < bestOpen.cost) {
              bestOpen = { d, p, tClosed, cClosed, cost };
            }
          }
        }
        if (bestOpen) {
          const { d, p, tClosed, cClosed } = bestOpen;
          const span = fmtSpan(d, p, b.len);
          const addr = tClosed.length && !cClosed.length
            ? `3. Öğretmenler ve Müsaitlik → ${t.name} → Müsaitlik Çarşafı → ${span}`
            : (!tClosed.length && cClosed.length
              ? `2. Okul Ayarları → Sınıflar ve Şubeler → ${cls.name} Saatleri → ${span}`
              : `3. Öğretmenler (${t.name}) & 2. Sınıflar (${cls.name}) → ${span}`);
          const whoTxt = [
            tClosed.length ? `${t.name} öğretmeninin ${tClosed.length} kapalı saati` : '',
            cClosed.length ? `${cls.name} sınıfının ${cClosed.length} kapalı saati` : ''
          ].filter(Boolean).join(' ve ');
          fix = {
            id: 'df_openslot_' + bid,
            blockId: bid,
            guaranteed: true,
            severity: 'warn',
            priority: 96 - bestOpen.cost,
            address: addr,
            title: `${cls.name} · ${subjName} (${b.len} sa · ${t.name}) — Yalnızca ${span} Açılarak Kesin Çözüm`,
            detail: `${span} saatinde ne ${cls.name} sınıfının ne de ${t.name} öğretmeninin başka bir dersi var; tüm kurallar uygun, yalnızca ${whoTxt} kapalı işaretlenmiş.`,
            impact: `KESİN ÇÖZÜM: Tüm günü açmaya gerek kalmadan yalnızca ${span} açılır ve ders anında o saate yerleştirilir.`,
            actions: [
              { act: 'exactOpenSlotsAndPlace', label: `✓ Yalnızca ${span} Aç & Hemen Yerleştir`, pri: true, data: { bid, tid: t.id, cid: cls.id, d, p, len: b.len } },
              { act: 'goFix', label: 'Müsaitlik Çarşafına Git →', data: { go: tClosed.length ? 'teachers' : 'classes', id: tClosed.length ? t.id : cls.id } }
            ]
          };
        }
      }

      // DURUM 5: Kural / Sınır Esnetme (dmax, cmax, diff), Kilitli Ders Kaydırma veya Uygun Boş Öğretmene Devir
      if (!fix && t) {
        const tAv = t.av || {};
        for (let d = 0; d < D && !fix; d++) {
          for (let p = 0; p + b.len <= P; p++) {
            let openOk = true;
            for (let k = 0; k < b.len; k++) {
              const key = d + '-' + (p + k);
              if (clsClosedSet.has(key) || tAv[key] === 1) { openOk = false; break; }
            }
            if (!openOk) continue;
            const span = fmtSpan(d, p, b.len);
            if (canSlotRespectRules(cls, t, cd, bid, d, p, b.len, { ignoreDmax: true }) && !canSlotRespectRules(cls, t, cd, bid, d, p, b.len)) {
              const nextDm = Math.min(P, countTeacherDayLoad(t.id, d) + b.len);
              fix = {
                id: 'df_dmax_' + bid,
                blockId: bid,
                guaranteed: true,
                severity: 'warn',
                priority: 91,
                address: `3. Öğretmenler ve Müsaitlik → ${t.name} → Profil → Günlük En Fazla Ders (${t.dmax} → ${nextDm})`,
                title: `${cls.name} · ${subjName} (${b.len} sa · ${t.name}) — Günlük Sınırı ${nextDm} Yapıp ${span}'e Yerleştir`,
                detail: `${span} saati hem ${cls.name} sınıfında hem ${t.name} öğretmeninde açık ve boş; yalnızca öğretmenin günlük ${t.dmax} saat üst sınırı engelliyor.`,
                impact: `KESİN ÇÖZÜM: ${t.name} günlük üst sınırı ${nextDm} yapılır ve ders anında ${span} saatine yerleştirilir.`,
                actions: [
                  { act: 'exactRelaxAndPlace', label: `✓ Günlük Sınırı ${nextDm} Yap & ${span}'e Yerleştir`, pri: true, data: { bid, tid: t.id, cid: cd.id, kind: 'dmax', val: nextDm, d, p } },
                  { act: 'goFix', label: 'Profil Adresine Git →', data: { go: 'teachers', id: t.id } }
                ]
              };
              break;
            }
            if (canSlotRespectRules(cls, t, cd, bid, d, p, b.len, { ignoreCmax: true }) && !canSlotRespectRules(cls, t, cd, bid, d, p, b.len)) {
              fix = {
                id: 'df_cmax_' + bid,
                blockId: bid,
                guaranteed: true,
                severity: 'warn',
                priority: 90,
                address: `3. Öğretmenler ve Müsaitlik → ${t.name} → Profil → En Fazla Ardışık Ders (${t.cmax} → 0)`,
                title: `${cls.name} · ${subjName} (${b.len} sa · ${t.name}) — Ardışık Sınırı Kaldırıp ${span}'e Yerleştir`,
                detail: `${span} saati hem sınıfta hem öğretmende açık ve boş; yalnızca öğretmenin üst üste en fazla ${t.cmax} ardışık ders sınırı engelliyor.`,
                impact: `KESİN ÇÖZÜM: ${t.name} ardışık sınırı esnetilir ve ders anında ${span} saatine yerleştirilir.`,
                actions: [
                  { act: 'exactRelaxAndPlace', label: `✓ Ardışık Sınırı Esnet & ${span}'e Yerleştir`, pri: true, data: { bid, tid: t.id, cid: cd.id, kind: 'cmax', val: 0, d, p } },
                  { act: 'goFix', label: 'Profil Adresine Git →', data: { go: 'teachers', id: t.id } }
                ]
              };
              break;
            }
            if (diffRule && canSlotRespectRules(cls, t, cd, bid, d, p, b.len, { ignoreDiff: true }) && !canSlotRespectRules(cls, t, cd, bid, d, p, b.len)) {
              fix = {
                id: 'df_diff_' + bid,
                blockId: bid,
                guaranteed: true,
                severity: 'warn',
                priority: 89,
                address: `6. Kural ve Kısıt Yönetimi → Aynı Ders Farklı Günlere Kuralı (${cls.name} ${subjName} · ${span})`,
                title: `${cls.name} · ${subjName} (${b.len} sa · ${t.name}) — Farklı Gün Kuralı Esnetilerek ${span}'e Yerleşir`,
                detail: `${span} saati hem ${cls.name} hem ${t.name} için boş; ancak bu dersin başka bir bloğu da ${GUN[d]} gününde olduğu için “Aynı ders farklı günlere” kuralına takılıyor.`,
                impact: `KESİN ÇÖZÜM: Farklı gün kuralı kapatılır ve ders anında ${span} saatine yerleştirilir.`,
                actions: [
                  { act: 'exactRelaxAndPlace', label: `✓ Kuralı Esnet & ${span}'e Yerleştir`, pri: true, data: { bid, tid: t.id, cid: cd.id, kind: 'diff', ruleId: diffRule.id, d, p } },
                  { act: 'goFix', label: 'Kurallara Git →', data: { go: 'constraints', id: '' } }
                ]
              };
              break;
            }
          }
        }
      }

      // DURUM 5b: Kilitli tek bir dersi kaydırarak kesin çözüm
      if (!fix && t) {
        const cg = o.cG[cls.id] || {};
        const tg = o.tG[t.id] || {};
        for (const s1 of (c.cands[i] || [])) {
          const d1 = (s1 / P) | 0, p1 = s1 % P;
          const blockers = new Set();
          for (let k = 0; k < b.len; k++) {
            const key = d1 + '-' + (p1 + k);
            if (cg[key]) blockers.add(cg[key].i);
            if (tg[key]) blockers.add(tg[key].i);
          }
          if (blockers.size !== 1) continue;
          const j = [...blockers][0];
          const lockBid = m.bid[j];
          const lockPl = S.place[lockBid];
          if (!lockPl || !lockPl.lock || c.pos[j] < 0) continue;
          const prevS = c.pos[j];
          c.unplace(j);
          let foundS2 = -1;
          if (c.valid(i, s1)) {
            c.place(i, s1);
            for (const s2 of (c.cands[j] || [])) {
              if (s2 !== prevS && c.valid(j, s2)) { foundS2 = s2; break; }
            }
            c.unplace(i);
          }
          c.place(j, prevS);
          if (foundS2 >= 0) {
            const d2 = (foundS2 / P) | 0, p2 = foundS2 % P;
            const lB = m.blocks[j];
            const lCd = cm.get(lockBid.split(':')[0]);
            const lCls = S.classes[lB.c];
            const lLbl = `${lCls ? lCls.name : ''} ${lCd ? SN(S, lCd.subj) : lockBid}`;
            fix = {
              id: 'df_unlock_swap_' + bid,
              blockId: bid,
              guaranteed: true,
              severity: 'warn',
              priority: 88,
              address: `7. Dağıtım ve Program → Kilitli Ders: ${lLbl} (${fmtSpan(lockPl.d, lockPl.p, lB.len)})`,
              title: `${cls.name} · ${subjName} (${b.len} sa · ${t.name}) — Kilitli ${lLbl} Kaydırılarak Kesin Çözüm`,
              detail: `${fmtSpan(d1, p1, b.len)} saatindeki kilitli ${lLbl} dersi ${fmtSpan(d2, p2, lB.len)} boş saatine taşındığında bu ders çakışmasız yerleşiyor.`,
              impact: `KESİN ÇÖZÜM: ${lLbl} kilidi açılıp ${fmtSpan(d2, p2, lB.len)} saatine kaydırılır, ${cls.name} ${subjName} → ${fmtSpan(d1, p1, b.len)} yerleşir.`,
              actions: [
                { act: 'exactUnlockSwapAndPlace', label: `✓ Kilidi Kaydır & ${fmtSpan(d1, p1, b.len)}'e Yerleştir`, pri: true, data: { bid, d1, p1, moveBid: lockBid, d2, p2 } },
                { act: 'pick', label: 'Kilitli Dersi Göster →', data: { id: lockBid } }
              ]
            };
            break;
          }
        }
      }

      // DURUM 5c: Sınıfın boş saatinde müsait olan başka uygun branş/TTKB öğretmenine devir
      if (!fix && t) {
        const alts = (S.teachers || []).filter(otherT => {
          if (otherT.id === t.id) return false;
          const md = modeFor(S, otherT, cd);
          if (!['brans', 'ttkb', 'ek', 'rehber'].includes(md)) return false;
          const cap = Math.min(+otherT.wmax || wkMaxSchool, openOf(S, otherT).tot);
          if (cap - (L[otherT.id] || 0) < (+cd.hours || 0)) return false;
          if (tcViolation(S, otherT, cd)) return false;
          return true;
        }).sort((a, b2) => (L[a.id] || 0) - (L[b2.id] || 0));

        for (const altT of alts) {
          const aAv = altT.av || {};
          for (let d = 0; d < D && !fix; d++) {
            for (let p = 0; p + b.len <= P; p++) {
              let openOk = true;
              for (let k = 0; k < b.len; k++) {
                const key = d + '-' + (p + k);
                if (clsClosedSet.has(key) || aAv[key] === 1) { openOk = false; break; }
              }
              if (openOk && canSlotRespectRules(cls, altT, cd, bid, d, p, b.len, { ignoreDiff: true })) {
                const span = fmtSpan(d, p, b.len);
                const singleBlk = partsAll.length === 1;
                fix = {
                  id: 'df_transfer_' + bid,
                  blockId: bid,
                  guaranteed: singleBlk,
                  severity: 'info',
                  priority: singleBlk ? 87 : 78,
                  address: `5. Ders Görevlendirmeleri → ${cls.name} → ${subjName} (${t.name} → ${altT.name})`,
                  title: `${cls.name} · ${subjName} (${b.len} sa) — Müsait Branş Öğretmeni ${altT.name}'e Devir`,
                  detail: `Mevcut öğretmen ${t.name} (${L[t.id] || 0}/${openOf(S, t).tot} sa) ${cls.name} sınıfının boş olduğu saatlerde dolu/kapalı. Aynı branş/TTKB uygun ${altT.name} (${L[altT.id] || 0}/${openOf(S, altT).tot} sa) ise ${span} saatinde tamamen boş.`,
                  impact: singleBlk
                    ? `KESİN ÇÖZÜM: Ders ${altT.name} üzerine aktarılır ve anında ${span} saatine yerleştirilir.`
                    : `Ders ${altT.name} üzerine aktarıldıktan sonra yeniden dağıtımda rahatça yerleşir.`,
                  actions: [
                    singleBlk
                      ? { act: 'exactAssignAndPlace', label: `✓ ${altT.name}'e Aktar & ${span}'e Yerleştir`, pri: true, data: { cid: cd.id, bid, t: altT.id, d, p } }
                      : { act: 'reassignCardTeacher', label: `${altT.name} Üzerine Aktar`, pri: true, data: { id: cd.id, t: altT.id } },
                    { act: 'goCls', label: 'Adrese Git →', data: { id: cls.id } }
                  ]
                };
                break;
              }
            }
          }
          if (fix) break;
        }
      }

      // DURUM 6: Kök-Neden Kapasite Açığı / Çoklu Çakışma Tam Adres Tanısı
      if (!fix && t) {
        const tOp = openOf(S, t);
        const tLoad = L[t.id] || 0;
        const cOp = classOpen(S, cls);
        const cHrs = classHours(S, cls.id);
        let bestClosedDay = -1, bestClosedCnt = 0;
        for (let d = 0; d < D; d++) {
          let cc = 0;
          for (let p = 0; p < P; p++) if ((t.av || {})[d + '-' + p] === 1) cc++;
          if (cc > bestClosedCnt) { bestClosedCnt = cc; bestClosedDay = d; }
        }
        if (tLoad > tOp.tot && bestClosedDay >= 0) {
          const dn = GUN[bestClosedDay] || `Gün ${bestClosedDay + 1}`;
          fix = {
            id: 'df_tcap_' + bid,
            blockId: bid,
            guaranteed: false,
            severity: 'err',
            priority: 95,
            address: `3. Öğretmenler ve Müsaitlik → ${t.name} → Müsaitlik Çarşafı → ${dn} (${bestClosedCnt} kapalı saat)`,
            title: `${cls.name} · ${subjName} (${b.len} sa · ${t.name}) — Öğretmen Kapasite Açığı (${tLoad - tOp.tot} saat eksik)`,
            detail: `${t.name} öğretmenine ${tLoad} saat ders atanmış fakat açık müsait saati yalnızca ${tOp.tot} saat! Matematiksel olarak en az ${tLoad - tOp.tot} kapalı saati açılmalıdır.`,
            impact: `${dn} günü açıldığında (+${bestClosedCnt} saat) kapasite açığı kapanır; ardından Baştan Dağıt ile %100 yerleşir.`,
            actions: [
              { act: 'openTeacherDay', label: `${t.name} · ${dn} Gününü Aç (+${bestClosedCnt} sa)`, pri: true, data: { id: t.id, d: bestClosedDay } },
              { act: 'goFix', label: 'Müsaitlik Çarşafına Git →', data: { go: 'teachers', id: t.id } }
            ]
          };
        } else if (cHrs > cOp.tot) {
          let cDay = 0;
          for (let d = 0; d < D; d++) if ((cls.closed || []).some(k => k.startsWith(d + '-'))) { cDay = d; break; }
          const dn = GUN[cDay] || `Gün ${cDay + 1}`;
          fix = {
            id: 'df_ccap_' + bid,
            blockId: bid,
            guaranteed: false,
            severity: 'err',
            priority: 95,
            address: `2. Okul Ayarları → Sınıflar ve Şubeler → ${cls.name} Saatleri → ${dn}`,
            title: `${cls.name} · ${subjName} (${b.len} sa) — Sınıf Açık Saat Kapasitesi Yetersiz (${cHrs}/${cOp.tot} sa)`,
            detail: `${cls.name} sınıfında toplam ${cHrs} saat ders tanımlı ancak yalnızca ${cOp.tot} açık ders saati var (${cHrs - cOp.tot} saat açık eksik).`,
            impact: `${cls.name} sınıfının kapalı saatleri açıldığında tüm dersler sığar.`,
            actions: [
              { act: 'openClassDay', label: `${cls.name} · ${dn} Saatlerini Aç`, pri: true, data: { id: cls.id, d: cDay } },
              { act: 'goFix', label: 'Sınıf Saatlerine Git →', data: { go: 'classes', id: cls.id } }
            ]
          };
        } else if (bestClosedDay >= 0) {
          const dn = GUN[bestClosedDay] || `Gün ${bestClosedDay + 1}`;
          fix = {
            id: 'df_deep_' + bid,
            blockId: bid,
            guaranteed: false,
            severity: 'warn',
            priority: 82,
            address: `3. Öğretmenler ve Müsaitlik → ${t.name} → Müsaitlik Çarşafı → ${dn}`,
            title: `${cls.name} · ${subjName} (${b.len} sa · ${t.name}) — Çoklu Zincir Darboğazı (${dn} Kapalı)`,
            detail: `${cls.name} sınıfının boş kalan saatlerinde ${t.name} öğretmeni başka sınıflarda derste; diğer günlerde ise ${t.name} öğretmeninin ${dn} (${bestClosedCnt} sa) kapalılığı zincirleme kaydırmayı kilitliyor.`,
            impact: `${t.name} için ${dn} gününü açıp Baştan Dağıt yaptığınızda veya Otomatik Deneme çalıştırdığınızda zincir çözülür.`,
            actions: [
              { act: 'openTeacherDay', label: `${t.name} · ${dn} Gününü Aç (+${bestClosedCnt} sa)`, pri: true, data: { id: t.id, d: bestClosedDay } },
              { act: 'relax', label: 'Otomatik Deneme ile Kesin Öğretmeni Bul', data: {} },
              { act: 'goFix', label: 'Müsaitlik Çarşafına Git →', data: { go: 'teachers', id: t.id } }
            ]
          };
        } else {
          fix = {
            id: 'df_reopt_' + bid,
            blockId: bid,
            guaranteed: false,
            severity: 'info',
            priority: 75,
            address: `7. Dağıtım ve Program → ${cls.name} (${subjName})`,
            title: `${cls.name} · ${subjName} (${b.len} sa · ${t.name}) — Tam Yeniden Dağıtım / Kilit Kontrolü`,
            detail: `${t.name} ve ${cls.name} üzerinde kapalı saat açığı yok; mevcut kısmi yerleşim sırası nedeniyle çok adımlı yer değişimi gerekiyor.`,
            impact: 'Baştan Dağıt tüm motorları (OR-Tools CP-SAT + Timefold + Choco + HiGHS + SCIP + MiniZinc) çalıştırarak çoklu zinciri çözer.',
            actions: [
              { act: 'solve', label: 'Tüm Motorlarla Baştan Dağıt', pri: true, data: {} },
              { act: 'pick', label: 'Bloğu Tabloda Seç →', data: { id: bid } }
            ]
          };
        }
      }

      if (fix) {
        directFixes.push(fix);
        byBlock[bid] = fix;
      }
    }

    // Mevcut kategori öğelerine de otomatik Tam Adres (address) bilgisi ekle
    for (const item of byTeacher) {
      if (!item.address) {
        const goClsAct = (item.actions || []).find(a => a.act === 'goCls');
        const goFixAct = (item.actions || []).find(a => a.act === 'goFix');
        item.address = goClsAct
          ? `5. Ders Görevlendirmeleri → ${cName(S, goClsAct.data.id)}`
          : (goFixAct ? `3. Öğretmenler ve Müsaitlik → Müsaitlik Çarşafı` : '3. Öğretmenler ve Müsaitlik');
      }
    }
    for (const item of byClass) {
      if (!item.address) {
        item.address = '2. Okul Ayarları → Sınıflar ve Şubeler / 7. Dağıtım Tablosu';
      }
    }
    for (const item of byDay) {
      if (!item.address) {
        item.address = '3. Öğretmenler ve Müsaitlik → Müsaitlik Çarşafı (Gün Sütunu)';
      }
    }
    for (const item of other) {
      if (!item.address) {
        item.address = item.id.startsWith('o_rule_')
          ? '6. Kural ve Kısıt Yönetimi'
          : (item.id.startsWith('o_split_') || item.id.startsWith('o_merge_')
            ? '5. Ders Görevlendirmeleri → Blok Düzeni'
            : '7. Dağıtım ve Program');
      }
    }

    const sortByPrio = arr => arr.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    sortByPrio(directFixes);
    sortByPrio(byTeacher);
    sortByPrio(byClass);
    sortByPrio(byDay);
    sortByPrio(other);

    const guaranteedCount = directFixes.filter(f => f.guaranteed).length;

    return {
      totalUnplaced: o.un.length,
      totalHours,
      summary: {
        directCount: directFixes.length,
        guaranteedCount,
        teacherCount: byTeacher.length,
        classCount: byClass.length,
        dayCount: byDay.length,
        otherCount: other.length
      },
      directFixes,
      byBlock,
      byTeacher,
      byClass,
      byDay,
      other
    };
  }

  Object.assign(EP, {
    esc, uid, hrsList, patSum, patFor, parsePat, patOk, autoDefault, partitions, minPats, ensure2,
    blank, demo, v3ToState, migrateState, stateToV3Project, applyV3SolutionToState, sanitizeExportProject, ensureCoreRules, isRuleHard, isHeavySubjectKey, heavySubjectKeys,
    typeOf, gIdx, zFor, poolFor, secLimit, targetOf, findSubj, ensureSubj,
    SN, SS, SB, nameOf, blkKey, blkCfgN, blkCfg, effCfg, effPats, dropPlace, syncPattern, syncAll,
    autoTimes, times, cardMap, tName, tShort, cName, loads, openOf, classHours, classOpen,
    buildModel, placedCore, occ, SCOPE, ttkbInfoFor, modeFor, tMode, tcRulesFor, tcHours, tcViolation, tcAll,
    rehberOf, clsStat, pickTeacher, pickTeacherBalanced, assignCards, assignCardsBalanced, setRehber, rehberAuto, findClassSubjCard, newCard, applyTemplate, closeExtra,
    lockedIds, lockedInClosed, evictClosedPlacements, capturePlanSnapshotCfg, applyPlanSnapshotCfg, PLAN_CFG_KEYS, lockImpact, impactFor, whyText, whyAt, precheck, quality, editInfoFor,
    isRehberCard, scheduleInputHash, assignmentAlerts, balanceLoadSuggestions,
    parseBulkTeachers, parseBulkClasses,
    schoolWeeklyMax, syncTeachersWithSchoolLimits, addMissingMandatoryForClasses, autoFillElectives, autoFillAndAssignElectives, collectClassGaps,
    schoolTypeKey, schoolTypeLabel, hasWorkspaceData, createCleanSchoolState, summarizeWorkspace,
    buildFreeDayContext, teacherClosedDays, teacherMinDistinctDays, canTeacherHaveFreeDay, teacherMaxFreeDays, reconcileTeacherFreeDayTarget, pickBestFreeDayForTeacher, applyFreeDayClose, assignFreeDaysToOpenTeachers,
    recommendFreeDaysForSchedule, applyRecommendedFreeDays, calculateFreeDayPlan, transferSelectedFreeDays,
    analyzeUnplacedSuggestions, analyzeRuleCompliance
  });
})(typeof window !== 'undefined' ? window : globalThis);
