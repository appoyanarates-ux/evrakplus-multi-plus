import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { validateProjectSchema, buildSolverInput } from '../../packages/core-schema/src/index.js';
import { validateSchedule, evaluateSolution } from '../../packages/validator/src/index.js';
import { OrToolsAdapter } from '../../engines/ortools/adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const uiDir = path.join(rootDir, 'packages', 'ui-shared', 'public');

function loadUiNamespace() {
  const ctx = { console, Math, Date, Set, Map, Array, Object, Number, String, Boolean, JSON, RegExp, Int32Array, Int16Array, Int8Array, Uint8Array };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const file of ['meb-data.js', 'ttkb-okutma.js', 'solver-bridge.js', 'reports-doc.js', 'ui-ops.js']) {
    const src = fs.readFileSync(path.join(uiDir, file), 'utf8');
    vm.runInContext(src, ctx, { filename: file });
  }
  return ctx.EP;
}

test('UI PASS 0 precheck detects Hall day-group shortage in conflict demo', () => {
  const EP = loadUiNamespace();
  const conflictSchool = EP.demo(true);
  const issues = EP.precheck(conflictSchool);
  assert.ok(issues.some(x => x.lvl === 'err' && x.grp === true), 'Conflict demo must trigger Hall day-group error');
});

test('UI state -> v3 schema -> real OR-Tools CP-SAT -> independent validator -> UI board & reports', async () => {
  const EP = loadUiNamespace();
  const schoolState = EP.demo(false);

  // 1. Convert UI state to v3 project and validate against core-schema
  const v3Project = EP.stateToV3Project(schoolState);
  const schemaCheck = validateProjectSchema(v3Project);
  assert.equal(schemaCheck.valid, true, `Schema errors: ${schemaCheck.errors.join('; ')}`);

  // 2. Solve live with real Google OR-Tools CP-SAT
  const venvPython = path.join(rootDir, '.venv', 'Scripts', 'python.exe');
  const adapter = new OrToolsAdapter({ pythonBin: fs.existsSync(venvPython) ? venvPython : 'python' });
  const input = buildSolverInput(v3Project, { timeLimitSeconds: 15, numWorkers: 2 });
  const res = await adapter.solve(input);

  assert.ok(['OPTIMAL', 'FEASIBLE'].includes(res.status), `Unexpected OR-Tools status: ${res.status}`);
  const validation = validateSchedule(input, res.placements);
  assert.equal(validation.isHardValid, true, `Hard violations: ${JSON.stringify(validation.hardViolations)}`);
  const score = evaluateSolution(input, res.placements, res.status);
  assert.ok(score.qualityScore > 50, `Expected high quality score, got ${score.qualityScore}`);

  // 3. Apply placements back into UI state and verify board occupancy + official reports
  const placedCount = EP.applyV3SolutionToState(schoolState, res, true);
  assert.equal(placedCount, input.blocks.length, 'Every block must be mapped back to UI state');

  const occ = EP.occ(schoolState);
  assert.equal(occ.un.length, 0, 'Zero unplaced blocks expected on UI board');

  const classDoc = EP.docsFor(schoolState, 'cp', '');
  const sheetDoc = EP.docsFor(schoolState, 'cs', '');
  const teacherDoc = EP.docsFor(schoolState, 'tp', '');
  const dutyAssigned = EP.dutyAuto(schoolState);
  const dutyDoc = EP.docsFor(schoolState, 'nb', '');
  const csv = EP.csvExport(schoolState);

  assert.ok(classDoc.includes('Sınıflar Ders Programı'));
  assert.ok(sheetDoc.includes('Sınıflar Ders Programı'));
  assert.ok(teacherDoc.includes('Aslını Aldım'));
  assert.ok(dutyAssigned > 0 && dutyDoc.includes('ÖĞRETMEN NÖBET VE SOSYAL KULÜP ÇİZELGESİ'));
  assert.ok(csv.includes('5/A') && csv.includes('MAT'));

  // 4. Verify v2 <-> v3 roundtrip & backup sanitization strips secrets
  schoolState.apiSecretToken = 'should-be-stripped';
  const clean = EP.sanitizeExportProject(schoolState);
  assert.equal(clean.apiSecretToken, undefined);
  const restored = EP.migrateState(v3Project);
  assert.equal(restored.classes.length, schoolState.classes.length);
  assert.equal(restored.teachers.length, schoolState.teachers.length);
});

test('MEB social clubs, admin duty exemption, simplified menus & zero GitHub links in UI', () => {
  const EP = loadUiNamespace();

  // 1. Official MEB 8 mandatory clubs + thematic clubs present
  assert.ok(EP.SOCIAL_CLUBS.length >= 35, 'Expected full MEB social clubs catalog');
  for (const req of ['Kızılay Kulübü', 'Yeşilay Kulübü', 'Beyazay Kulübü', 'Siberay Kulübü', 'Tarih ve Kültürel Miras Kulübü', 'Tabiat ve Yaşanabilir Çevre Kulübü', 'Sağlıklı Yaşam ve Fiziksel Aktivite Kulübü', 'Yaşam Becerileri Kulübü']) {
    assert.ok(EP.SOCIAL_CLUBS.includes(req), `Missing mandatory MEB club: ${req}`);
  }

  // 2. Okul Müdürü & Müdür Yardımcıları never receive teacher duties; VPs fill Nöbetçi İdareci
  const st = EP.demo(false);
  st.school.mudur = 'Ahmet Yılmaz';
  st.school.myard = [{ id: 'my1', name: 'Mehmet Demir', gorev: 'Nöbet' }, { id: 'my2', name: 'Ayşe Kaya', gorev: 'Ders Programı' }];
  st.teachers[0].role = 'mudur';
  st.teachers[1].role = 'mudur_yardimcisi';
  st.teachers[2].dutyExempt = true;
  st.teachers[0].dutyD = '0'; st.teachers[0].dutyP = 'Bahçe';
  st.teachers[1].dutyD = '1'; st.teachers[1].dutyP = 'Koridor';

  EP.dutyAuto(st);
  assert.equal(st.teachers[0].dutyD, '', 'Okul Müdürü must never get teacher duty');
  assert.equal(st.teachers[1].dutyD, '', 'Müdür Yardımcısı must never get teacher duty');
  assert.equal(st.teachers[2].dutyD, '', 'Exempt teacher must never get teacher duty');
  assert.notEqual(st.teachers[3].dutyD, '', 'Regular teacher should get duty assigned');
  assert.equal(st.duty.admin[0], 'Mehmet Demir');
  assert.equal(st.duty.admin[1], 'Ayşe Kaya');

  // 3. Club auto-assign works and skips admins
  const assignedClubs = EP.clubAuto(st);
  assert.ok(assignedClubs >= 7);
  assert.equal(st.teachers[0].kulup, '', 'Okul Müdürü should not be auto-assigned a club');
  assert.ok(EP.SOCIAL_CLUBS.includes(st.teachers[3].kulup));

  // 4. Redundant menus 10 & 11 removed, rooms moved inside school settings, dedicated duty menu present, zero GitHub links in UI files
  const menuIds = EP.MENUS.map(m => m[0]);
  assert.ok(!menuIds.includes('multi_solver'));
  assert.ok(!menuIds.includes('manual_schedule'));
  assert.ok(!menuIds.includes('rooms'), 'Derslikler ve Binalar must live inside Okul Ayarları');
  assert.ok(menuIds.includes('duty'), 'Dedicated Okul Nöbeti menu must exist');
  assert.equal(EP.TYPES.ilk.ad, 'Ortaokul');
  assert.deepEqual([...EP.TYPES.ilk.grades], [5, 6, 7, 8]);
  assert.ok(Array.isArray(EP.VIVID_PALETTE) && EP.VIVID_PALETTE.length >= 30, 'Vivid color palette must have >= 30 distinct colors');

  // 4c. Monthly duty calendar, open/close dates & strict max-1-day/week rule
  const mRows = EP.buildMonthlyDuty(st, '2026-11', 'rotate');
  assert.ok(mRows.length >= 20, 'November 2026 must generate >= 20 school duty days');
  // Close a specific date (e.g. 2026-11-10) and verify it gets zero duties while weekly max-1-day rule holds
  const closedNow = EP.toggleDutyClosedDate(st, '2026-11-10');
  assert.equal(closedNow, true, '2026-11-10 must be marked closed');
  const rowsAfterClose = st.duty.monthly['2026-11'];
  const closedRow = rowsAfterClose.find(r => r.date === '2026-11-10');
  assert.ok(closedRow && closedRow.closed === true, 'Closed date must have closed=true');
  assert.equal(Object.values(closedRow.posts).flat().length, 0, 'Closed date must have zero assigned teachers');
  // Verify NO teacher has duty more than 1 day in ANY calendar week of the month
  const byWeek = new Map();
  for (const r of rowsAfterClose) {
    if (r.closed) continue;
    if (!byWeek.has(r.weekKey)) byWeek.set(r.weekKey, new Set());
    const seen = byWeek.get(r.weekKey);
    for (const arr of Object.values(r.posts || {})) {
      for (const nm of arr) {
        assert.ok(!seen.has(nm), `Teacher "${nm}" assigned more than 1 day in calendar week ${r.weekKey}`);
        seen.add(nm);
      }
    }
  }
  // Verify manual same-week duplicate detector catches violations
  const openInSameWeek = rowsAfterClose.filter(r => !r.closed && r.weekKey === closedRow.weekKey);
  if (openInSameWeek.length >= 2) {
    const firstAssigned = Object.values(openInSameWeek[0].posts).flat()[0];
    if (firstAssigned) {
      const idx2 = rowsAfterClose.indexOf(openInSameWeek[1]);
      const dup = EP.checkMonthlyWeekDup(rowsAfterClose, idx2, EP.dutyPlaces(st)[0], [firstAssigned]);
      assert.ok(dup && dup.name === firstAssigned, 'checkMonthlyWeekDup must detect same-week duplicate');
    }
  }
  const mDocClean = EP.docMonthlyDuty(st, '2026-11', { watermark: false });
  const mDocWm = EP.docMonthlyDuty(st, '2026-11', { watermark: true });
  assert.ok(mDocClean.includes('KASIM 2026 AYI ÖĞRETMEN NÖBET ÇİZELGESİ') && mDocClean.includes('KAPALI / TATİL') && !mDocClean.includes('wm-giant'));
  assert.ok(mDocWm.includes('wm-giant') && mDocWm.includes('EVRAK PLUS'));

  // 4b. Duplicate course assignment to the same class must be blocked
  const cls0 = st.classes[0];
  const beforeCount = st.cards.length;
  const dupAttempt = EP.newCard(st, cls0.id, 'MAT', 5, 'zorunlu');
  assert.equal(dupAttempt, null, 'Assigning the same subject twice to the same class must return null');
  assert.equal(st.cards.length, beforeCount);
  assert.ok(EP.findClassSubjCard(st, cls0.id, 'MAT'));

  for (const f of ['index.html', 'styles.css', 'meb-data.js', 'ttkb-okutma.js', 'solver-bridge.js', 'reports-doc.js', 'ui-ops.js', 'app.js']) {
    const content = fs.readFileSync(path.join(uiDir, f), 'utf8');
    assert.ok(!/github\.com/i.test(content), `Found forbidden github.com reference in ${f}`);
  }

  // 5. Guest export includes giant + small EVRAK PLUS watermarks; member export is 100% clean
  const wmDoc = EP.docsFor(st, 'cp', '', { watermark: true });
  const cleanDoc = EP.docsFor(st, 'cp', '', { watermark: false });
  assert.ok(wmDoc.includes('wm-giant') && wmDoc.includes('EVRAK PLUS') && wmDoc.includes('wm-big') && wmDoc.includes('wm-q1') && wmDoc.includes('wm-top'));
  assert.ok(!cleanDoc.includes('wm-giant') && !cleanDoc.includes('wm-big') && !cleanDoc.includes('wm-layer'));

  const wmCsv = EP.csvExport(st, { watermark: true });
  const cleanCsv = EP.csvExport(st, { watermark: false });
  assert.ok(wmCsv.includes('EVRAK PLUS'));
  assert.ok(!cleanCsv.includes('EVRAK PLUS'));
});

test('TTKB 2025/2026 school type groups, mandatory/elective math audit & Hazırlık (grade 0) roundtrip', () => {
  const EP = loadUiNamespace();

  // 1. TYPE_GROUPS covers 100% of EP.TYPES with zero orphans or duplicates
  assert.equal(EP.TYPE_GROUPS.length, 6, 'Expected 6 MEB school type groups');
  const groupedKeys = EP.TYPE_GROUPS.flatMap(g => g.types);
  const typeKeys = Object.keys(EP.TYPES);
  assert.equal(groupedKeys.length, new Set(groupedKeys).size, 'Duplicate type key in TYPE_GROUPS');
  assert.deepEqual([...groupedKeys].sort(), [...typeKeys].sort(), 'TYPE_GROUPS must match EP.TYPES 1-to-1');
  assert.equal(typeKeys.length, 26, 'Expected 26 school types (22 official TTKB + 4 editable drafts)');

  // 2. Elementary 1-4 grades must NOT be in ilk, muzik_oo, ozel_ogretim, ozel_egitim
  for (const k of ['ilk', 'iho', 'spor_oo', 'muzik_oo']) {
    assert.deepEqual([...EP.TYPES[k].grades], [5, 6, 7, 8], `${k} must cover grades 5-8 only`);
  }
  assert.deepEqual([...EP.TYPES.ozel_ogretim.grades], [5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual([...EP.TYPES.ozel_egitim.grades], [5, 6, 7, 8, 9, 10, 11, 12]);

  // 3. Mathematical integrity check across EVERY school type & grade column
  for (const [key, t] of Object.entries(EP.TYPES)) {
    assert.equal(t.grades.length, t.total.length, `${key}: grades/total length mismatch`);
    assert.equal(t.grades.length, t.sec.length, `${key}: grades/sec length mismatch`);
    assert.ok(!t.poolNote, `${key}: should not carry outdated poolNote warning`);

    for (const row of t.z) {
      assert.equal(row[1].length, t.grades.length, `${key} mandatory "${row[0]}" length mismatch`);
    }
    for (let i = 0; i < t.grades.length; i++) {
      const zSum = t.z.reduce((acc, r) => acc + Number(r[1][i] || 0), 0);
      assert.equal(
        zSum + t.sec[i],
        t.total[i],
        `${key} grade ${t.grades[i]}: mandatory(${zSum}) + elective(${t.sec[i]}) !== total(${t.total[i]})`
      );
    }

    const seenPoolNames = new Set();
    for (const row of t.pool) {
      assert.ok(EP.GRP[row[1]], `${key} elective "${row[0]}" references unknown GRP "${row[1]}"`);
      assert.ok(t.groups.includes(row[1]), `${key} elective "${row[0]}" group "${row[1]}" missing from t.groups`);
      assert.equal(
        row[3].split('|').length,
        t.poolGrades.length,
        `${key} elective "${row[0]}" pipe columns (${row[3].split('|').length}) !== poolGrades (${t.poolGrades.length})`
      );
      assert.ok(!seenPoolNames.has(row[0]), `${key} duplicate elective name "${row[0]}"`);
      seenPoolNames.add(row[0]);
    }
  }

  // 4. Verify specific TTKB fixes (SBL Osmanlı Türkçesi 11th grade = 2, GSL = 43 hrs, Proje = 45 hrs)
  const sblOsm = EP.TYPES.sbl.z.find(r => r[0] === 'Osmanlı Türkçesi');
  assert.deepEqual([...sblOsm[1]], [2, 2, 2, 0]);
  assert.deepEqual([...EP.TYPES.gsl_gorsel.total], [43, 43, 43, 43]);
  assert.deepEqual([...EP.TYPES.ozel_al.total], [45, 45, 45, 45, 45]);
  assert.deepEqual([...EP.TYPES.ozel_fen.total], [45, 45, 45, 45, 45]);
  assert.deepEqual([...EP.TYPES.ozel_sbl.total], [45, 45, 45, 45, 45]);
  assert.deepEqual([...EP.TYPES.spor_lise.total], [40, 40, 40, 40]);

  // 5. Hazırlık (grade: 0) end-to-end roundtrip: applyTemplate -> v3 -> schema validate -> v3ToState
  const st = EP.blank();
  st.school.type = 'ozel_fen';
  st.school.P = 9;
  const hzCls = { id: 'c_hz', name: 'Hz/A', grade: 0, shift: 'full', studentCount: 28, homeRoomId: '', closed: [] };
  st.classes.push(hzCls);
  const created = EP.applyTemplate(st, hzCls, false);
  assert.ok(created.length >= 5, 'Hazırlık template must create mandatory courses');
  const hzHours = created.reduce((a, c) => a + c.hours, 0);
  assert.equal(hzHours, 31, 'Özel Program Fen Lisesi Hazırlık mandatory hours (incl. Rehberlik) must equal 31');
  for (const c of created) {
    assert.ok(!c.subj.endsWith('_SO'), `Hazırlık subject ${c.subj} must never be tagged as Sınıf Öğretmenliği`);
    assert.notEqual(st.subjects[c.subj][2], 'Sınıf Öğretmenliği');
  }
  const v3 = EP.stateToV3Project(st);
  assert.equal(v3.school.schoolType, 'ozel_program_fen_lisesi');
  assert.equal(v3.classes[0].grade, 0, 'v3 export must preserve grade 0 for Hazırlık');
  const check = validateProjectSchema(v3);
  assert.equal(check.valid, true, `Hazırlık v3 schema errors: ${check.errors.join('; ')}`);
  const restored = EP.v3ToState(Object.assign({}, v3, { meta: {} }));
  assert.equal(restored.school.type, 'ozel_fen');
  assert.equal(restored.classes[0].grade, 0, 'v3ToState must preserve grade 0 for Hazırlık');
  assert.equal(EP.gradeLabel(0), 'Hazırlık');
  assert.equal(EP.gradeRange([0, 9, 10, 11, 12]), 'Hazırlık–12. sınıf');
});

test('v2.4.0: haftalık nöbet en yoğun gün + yığılmasız eşit dağıtım (7 öğretmen / 5 gün)', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.D = 5;
  S.school.P = 7;
  S.duty.strategy = 'max_lessons';
  S.duty.avoidZeroDay = true;
  S.classes = [
    { id: 'c1', name: '5/A', grade: 5, closed: [] },
    { id: 'c2', name: '6/A', grade: 6, closed: [] },
    { id: 'c3', name: '7/A', grade: 7, closed: [] },
    { id: 'c4', name: '8/A', grade: 8, closed: [] },
    { id: 'c5', name: '5/B', grade: 5, closed: [] },
    { id: 'c6', name: '6/B', grade: 6, closed: [] },
    { id: 'c7', name: '7/B', grade: 7, closed: [] }
  ];
  // 7 öğretmen: hepsinin en yoğun günleri Pzt(0) ve Sal(1) olmasına rağmen 5 güne eşit [2,2,1,1,1] yayılmalı
  const dailyPatterns = [
    [6, 5, 3, 2, 1], // t0: en yoğun Pzt(6), Sal(5)
    [6, 4, 2, 2, 1], // t1: en yoğun Pzt(6)
    [5, 6, 3, 2, 1], // t2: en yoğun Sal(6)
    [4, 5, 4, 2, 1], // t3: en yoğun Sal(5), Çar(4)
    [3, 4, 5, 3, 2], // t4: en yoğun Çar(5)
    [3, 4, 3, 5, 2], // t5: en yoğun Per(5)
    [3, 4, 2, 3, 5]  // t6: en yoğun Cum(5)
  ];
  S.teachers = dailyPatterns.map((_, i) => ({
    id: `t${i}`,
    name: `Öğretmen ${i + 1}`,
    branch: 'Matematik',
    role: 'ogretmen',
    dutyExempt: false,
    dutyD: '',
    dutyP: '',
    av: {}
  }));
  S.cards = [];
  S.place = {};
  let cardSeq = 0;
  for (let ti = 0; ti < dailyPatterns.length; ti++) {
    for (let d = 0; d < 5; d++) {
      const cnt = dailyPatterns[ti][d];
      for (let p = 0; p < cnt; p++) {
        const cid = `cd_${cardSeq++}`;
        S.cards.push({ id: cid, classId: `c${ti + 1}`, subj: 'MAT', hours: 1, pattern: '1', teacherId: `t${ti}`, kind: 'zorunlu' });
        S.place[`${cid}:0`] = { d, p, lock: false };
      }
    }
  }

  const assigned = EP.dutyAuto(S);
  assert.equal(assigned, 7, 'Tüm 7 öğretmen nöbete atanmalı');

  const counts = [0, 0, 0, 0, 0];
  for (const t of S.teachers) {
    const d = Number(t.dutyD);
    assert.ok(d >= 0 && d < 5, `${t.name} geçerli güne atanmalı`);
    counts[d]++;
  }
  const sorted = [...counts].sort((a, b) => a - b);
  assert.deepEqual(sorted, [1, 1, 1, 2, 2], `7 öğretmen 5 güne yığılmasız [1,1,1,2,2] dağılmalı, gelen: [${counts.join(',')}]`);
  // En yoğun günleri Pzt(0) ve Sal(1) olan öğretmenler ağırlıklı olduğu için 2'şer kişilik günler Pzt ve Sal olmalı
  assert.equal(counts[0], 2, 'En yoğun gün Pzt 2 nöbetçi almalı');
  assert.equal(counts[1], 2, 'İkinci en yoğun gün Sal 2 nöbetçi almalı');
  assert.equal(Number(S.teachers[4].dutyD), 2, 'Çarşamba en yoğun olan t4 Çarşamba atanmalı');
  assert.equal(Number(S.teachers[5].dutyD), 3, 'Perşembe en yoğun olan t5 Perşembe atanmalı');
  assert.equal(Number(S.teachers[6].dutyD), 4, 'Cuma en yoğun olan t6 Cuma atanmalı');
});

test('v2.4.0: özel zil saatleri, müdür yardımcısı bilgisi, WhatsApp görselleri ve Excel kaldırma', () => {
  const EP = loadUiNamespace();
  const S = EP.demo(false);
  S.school.name = 'Cumhuriyet Ortaokulu';
  S.school.mudur = 'Mehmet Demir';
  S.school.mudurYardimcisi = 'Ayşe Kaya';
  S.school.customTimes = [{ start: '08:15', end: '08:55' }, { start: '09:05', end: '09:45' }];

  const tm = EP.times(S);
  assert.equal(tm[0], '08:15–08:55');
  assert.equal(tm[1], '09:05–09:45');
  assert.ok(tm[2].includes('–'), 'Üçüncü ders otomatik hesaplanmalı');

  const o = EP.occ(S);
  const classDoc = EP.docClass(S, S.classes[0], o);
  assert.ok(classDoc.includes('Cumhuriyet Ortaokulu'));
  assert.ok(classDoc.includes('Mehmet Demir'));
  assert.ok(classDoc.includes('Ayşe Kaya'));
  assert.ok(classDoc.includes('08:15<br>08:55'));

  const teacherDoc = EP.docTeacher(S, S.teachers[0], o);
  assert.ok(teacherDoc.includes('Mehmet Demir'));
  assert.ok(teacherDoc.includes('Ayşe Kaya'));
  assert.ok(teacherDoc.includes('08:15<br>08:55'));

  const dutyDoc = EP.docDuty(S);
  assert.ok(dutyDoc.includes('Mehmet Demir'));
  assert.ok(dutyDoc.includes('Ayşe Kaya'));

  // Raporlar ekranı: Excel yok, ayrı Sınıf ve Öğretmen WhatsApp PNG düğmeleri var
  const raporHtml = EP.vRapor(S, (t) => `<h1>${t}</h1>`, true);
  assert.equal(raporHtml.includes('data-act="exExcel"'), false, 'Excel butonu kaldırılmış olmalı');
  assert.ok(raporHtml.includes('data-act="waSingle" data-kind="c"'), 'Sınıf tekli WhatsApp PNG butonu olmalı');
  assert.ok(raporHtml.includes('data-act="waBatch" data-kind="c"'), 'Sınıf toplu WhatsApp PNG butonu olmalı');
  assert.ok(raporHtml.includes('data-act="waSingle" data-kind="t"'), 'Öğretmen tekli WhatsApp PNG butonu olmalı');
  assert.ok(raporHtml.includes('data-act="waBatch" data-kind="t"'), 'Öğretmen toplu WhatsApp PNG butonu olmalı');

  // migrateState savedPlans, mudurYardimcisi ve customTimes alanlarını korumalı
  S.savedPlans = [{ id: 'sp1', name: 'Dönem Başı', placed: 10, total: 10, place: { 'a:0': { d: 0, p: 0, lock: false } } }];
  const migrated = EP.migrateState(JSON.parse(JSON.stringify(S)));
  assert.equal(migrated.school.mudurYardimcisi, 'Ayşe Kaya');
  assert.equal(migrated.school.customTimes[0].start, '08:15');
  assert.equal(migrated.savedPlans.length, 1);
  assert.equal(migrated.savedPlans[0].name, 'Dönem Başı');
});

test('Aşama 1: PKZIP (UTF-8), kayıtlı dağıtım karşılaştırma ve Excel/e-Okul toplu içe aktarım', () => {
  const EP = loadUiNamespace();

  // 1. PKZIP (UTF-8 Türkçe dosya adları) doğrulaması
  const sampleA = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  const sampleB = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 8, 7, 6, 5]);
  const zip = EP.buildZipBytes([
    { name: 'Sinif-5-A.png', data: sampleA },
    { name: 'Ogretmen-Şule-İğde.png', data: sampleB }
  ]);
  assert.ok(zip instanceof Uint8Array && zip.length > 100);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  const eocdOff = zip.length - 22;
  assert.equal(view.getUint32(eocdOff, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOff + 8, true), 2);
  const asUtf8 = Buffer.from(zip).toString('utf8');
  assert.ok(asUtf8.includes('Sinif-5-A.png'));
  assert.ok(asUtf8.includes('Ogretmen-Şule-İğde.png'));

  // 2. Kayıtlı dağıtım yan yana karşılaştırma (daha az öğretmen boşluğu olan plan kazanmalı)
  const S = EP.blank();
  S.school.D = 5;
  S.school.P = 6;
  S.classes = [{ id: 'c1', name: '5/A', grade: 5, closed: [] }];
  S.teachers = [{ id: 't1', name: 'Ali Veli', branch: 'Matematik', av: {} }];
  S.cards = [
    { id: 'cd1', classId: 'c1', subj: 'MAT', hours: 1, pattern: '1', teacherId: 't1', kind: 'zorunlu' },
    { id: 'cd2', classId: 'c1', subj: 'FEN', hours: 1, pattern: '1', teacherId: 't1', kind: 'zorunlu' }
  ];
  const compactPlan = { id: 'pA', name: 'Sıkı Plan', place: { 'cd1:0': { d: 0, p: 0, lock: false }, 'cd2:0': { d: 0, p: 1, lock: false } } };
  const gappyPlan = { id: 'pB', name: 'Boşluklu Plan', place: { 'cd1:0': { d: 0, p: 0, lock: false }, 'cd2:0': { d: 0, p: 4, lock: false } } };
  const cmp = EP.compareSavedPlans(S, compactPlan, gappyPlan);
  assert.equal(cmp.a.teacherGaps, 0);
  assert.equal(cmp.b.teacherGaps, 3);
  assert.equal(cmp.winner, 'A', 'Ara boşluğu olmayan plan daha yüksek puan almalı');

  // 3. e-Okul / Excel / CSV Öğretmen & Şube toplu içe aktarım ayrıştırıcısı
  const csvTeachers = [
    '\uFEFFAd Soyad;Branş;Görev;Nöbet',
    'Ali Veli;Matematik;Öğretmen;Evet',
    '1;Ayşe Yılmaz;turkce;Öğretmen;Evet',
    '2;Mehmet Kaya;Fen Bilimleri;Müdür Yardımcısı;Hayır',
    '3;Zeynep Ak;Rehberlik;;Evet'
  ].join('\n');
  const parsedT = EP.parseBulkTeachers(csvTeachers, S);
  assert.equal(parsedT.length, 4);
  assert.equal(parsedT[0].duplicate, true, 'Mevcut öğretmen mükerrer işaretlenmeli');
  assert.equal(parsedT[1].name, 'Ayşe Yılmaz');
  assert.equal(parsedT[1].branch, 'Türkçe');
  assert.equal(parsedT[1].dutyExempt, false);
  assert.equal(parsedT[2].role, 'mudur_yardimcisi');
  assert.equal(parsedT[2].dutyExempt, true);
  assert.equal(parsedT[3].role, 'rehber');
  assert.equal(parsedT[3].dutyExempt, true);

  const tabClasses = [
    'Şube\tDüzey\tRehber Öğretmen\tDevre',
    '5/A\t5\tAli Veli\tTam gün',
    'Hz/A\t\t\tTam gün',
    '9/B\t\tAli Veli\tSabahçı'
  ].join('\n');
  const parsedC = EP.parseBulkClasses(tabClasses, S);
  assert.equal(parsedC.length, 3);
  assert.equal(parsedC[0].duplicate, true, '5/A zaten var');
  assert.equal(parsedC[1].grade, 0, 'Hz/A Hazırlık (0) olarak algılanmalı');
  assert.equal(parsedC[2].grade, 9);
  assert.equal(parsedC[2].shift, 'morning');
  assert.equal(parsedC[2].rehberId, 't1');
});

test('Aşama 3: Ek Ders ön özeti, MEB resmî tatilleri, iki öğretmenli/ortak blok & ikili öğretim zil saatleri', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.D = 5;
  S.school.P = 6;
  S.school.educationMode = 'dual_shift';
  S.school.morningStart = '07:30';
  S.school.afternoonStart = '13:15';
  S.school.mudur = 'Hakan Öz';
  S.school.mudurYardimcisi = 'Elif Tan';
  S.classes = [
    { id: 'c1', name: '9/A', grade: 9, shift: 'morning', closed: [], rehber: 't1' },
    { id: 'c2', name: '9/B', grade: 9, shift: 'afternoon', closed: [], rehber: '' }
  ];
  S.teachers = [
    { id: 't1', name: 'Ahmet Kültür', branch: 'Matematik', role: 'ogretmen', dutyExempt: false, dutyD: '1', dutyP: 'Bahçe', kulup: 'Matematik Kulübü', av: {} },
    { id: 't2', name: 'Mehmet Atölye', branch: 'Meslek / Alan Dersleri', role: 'ogretmen', dutyExempt: false, dutyD: '', dutyP: '', kulup: '', av: {} }
  ];
  S.cards = [
    // t1: 24 saat (15 maaş + 9 gündüz ek ders + 2 haz.pl + 2 reh/klp + 3 nöbet = 16 haftalık, 64 aylık)
    { id: 'cd1', classId: 'c1', subj: 'MAT', hours: 20, pattern: '2+2+2+2+2+2+2+2+2+2', teacherId: 't1', kind: 'zorunlu' },
    // İki öğretmenli bölünmüş ders (t1 + t2 aynı saatte, ortak blok grubu '9-Sec-A')
    { id: 'cd2', classId: 'c2', subj: 'FEN', hours: 4, pattern: '2+2', teacherId: 't1', coTeacherId: 't2', syncGroup: '9-Sec-A', kind: 'secmeli' }
  ];
  S.place = { 'cd2:0': { d: 0, p: 0, lock: false } };

  // 1. İki öğretmenli ders yükü ve çakışma/program görünümü
  const L = EP.loads(S);
  assert.equal(L.t1, 24);
  assert.equal(L.t2, 4, '2. Eş öğretmenin ders yükü otomatik sayılmalı');
  const o = EP.occ(S);
  assert.ok(o.tG.t1['0-0'] && o.tG.t2['0-0'], 'Bölünmüş ders her iki öğretmenin programında görünmeli');

  // 2. v3 şema dönüşümü coTeacherIds & parallelGroupId & dual_shift bellSchedule doğrulaması
  const v3 = EP.stateToV3Project(S);
  const a2 = v3.assignments.find(a => a.id === 'cd2');
  assert.deepEqual([...a2.coTeacherIds], ['t2']);
  assert.equal(a2.parallelGroupId, '9-Sec-A');
  assert.equal(v3.school.bellSchedule.morning.startTime, '07:30');
  assert.equal(v3.school.bellSchedule.afternoon.startTime, '13:15');
  assert.equal(validateProjectSchema(v3).valid, true);
  assert.equal(EP.times(S, 'morning')[0], '07:30–08:10');
  assert.equal(EP.times(S, 'afternoon')[0], '13:15–13:55');

  // 3. Ek Ders ön hesap özeti & rapor belgesi
  const ek = EP.computeEkDers(S);
  const r1 = ek.rows.find(r => r.teacher.id === 't1');
  assert.equal(r1.dersSaati, 24);
  assert.equal(r1.maasKarsiligi, 15);
  assert.equal(r1.gunduzEkDers, 9);
  assert.equal(r1.hazirlikPlanlama, 2);
  assert.equal(r1.rehberlikKulup, 2);
  assert.equal(r1.nobetEkDers, 3);
  assert.equal(r1.haftalikToplam, 16);
  assert.equal(r1.aylikTahmini, 64);
  const ekHtml = EP.docEkDers(S);
  assert.ok(ekHtml.includes('EK DERS ÖN HESAP ÖZETİ'));
  assert.ok(ekHtml.includes('Hakan Öz') && ekHtml.includes('Elif Tan'));

  // 4. MEB Resmî Tatil & Ara Tatil otomatik işleme (2026-04 -> 23 Nisan, 2026-11 -> 1. Dönem Ara Tatili)
  const apr = EP.applyMebHolidaysForMonth(S, '2026-04');
  assert.ok(apr.items.some(x => x.date === '2026-04-23'), '23 Nisan otomatik tespit edilmeli');
  assert.ok(S.duty.closedDates.includes('2026-04-23'), '23 Nisan kapalı günlere eklenmeli');
  const nov = EP.applyMebHolidaysForMonth(S, '2026-11');
  assert.equal(nov.total, 5, '2026 Kasım 1. Dönem Ara Tatili 5 gün olmalı');
});

test('TTKB 9 Sayılı Karar monthly-salary course matching, smart auto-assign & non-blocking user override', () => {
  const EP = loadUiNamespace();

  // 1. Official TTKB dataset integrity
  assert.ok(Array.isArray(EP.TTKB_AREAS) && EP.TTKB_AREAS.length >= 85, 'Expected full TTKB 9 Sayılı Karar areas');
  assert.ok(Array.isArray(EP.TTKB_SPECIAL_COURSES) && EP.TTKB_SPECIAL_COURSES.length >= 15, 'Expected Page 44-45 special courses');

  // 2. Key official monthly-salary equivalences from the 49-page MEB TTKB PDF
  const bilMedya = EP.ttkbCheckCourse('Bilişim', 'Medya Okuryazarlığı');
  assert.equal(bilMedya.eligible, true);
  assert.equal(bilMedya.kind, 'ttkb');

  const sosAhlak = EP.ttkbCheckCourse('Sosyal Bilgiler', 'Ahlak ve Vatandaşlık Eğitimi');
  assert.equal(sosAhlak.eligible, true);
  assert.equal(sosAhlak.kind, 'ttkb');

  const trkMasal = EP.ttkbCheckCourse('Türkçe', 'Masal ve Destanlarımız');
  assert.equal(trkMasal.eligible, true);
  assert.equal(trkMasal.kind, 'ttkb');

  const fizCevre = EP.ttkbCheckCourse('Fizik', 'Çevre Eğitimi ve İklim Değişikliği');
  assert.equal(fizCevre.eligible, true);
  assert.equal(fizCevre.kind, 'ttkb');

  const matSatranc = EP.ttkbCheckCourse('Matematik', 'Satranç');
  assert.equal(matSatranc.eligible, true);
  assert.equal(matSatranc.kind, 'all_cert');

  const matMuzik = EP.ttkbCheckCourse('Matematik', 'Müzik');
  assert.equal(matMuzik.eligible, false);
  assert.equal(matMuzik.kind, 'outside');
  assert.ok(matMuzik.suggestedAreas.some(a => /Müzik/i.test(a)), 'Outside-TTKB check must suggest official Müzik area');

  // Regression: "Türkçe" must NEVER falsely match "Osmanlı Türkçesi" (Din Kültürü)
  const matTurkce = EP.ttkbCheckCourse('Matematik', 'Türkçe');
  assert.equal(matTurkce.eligible, false);
  assert.equal(matTurkce.suggestedAreas[0], 'Türkçe');
  assert.ok(!matTurkce.suggestedAreas.some(a => /Din Kültürü/i.test(a)), 'Türkçe must not falsely match Din Kültürü via Osmanlı Türkçesi');

  // 3. Auto-assign prefers Ana Branş -> TTKB 9 Sayılı Karar -> Elle Tanımlı Ek
  const S = EP.blank();
  S.school.type = 'ilk';
  S.classes = [{ id: 'c1', name: '6/A', grade: 6, closed: [], rehber: '' }];
  S.teachers = [
    { id: 'tBil', name: 'Ali Bilişim', short: 'AB', branch: 'Bilişim', dmax: 7, cmax: 4, wmax: 30, av: {}, extra: [] },
    { id: 'tMat', name: 'Veli Matematik', short: 'VM', branch: 'Matematik', dmax: 7, cmax: 4, wmax: 30, av: {}, extra: [] }
  ];
  const kMedya = EP.ensureSubj(S, 'Medya Okuryazarlığı', 6);
  const kMuzik = EP.ensureSubj(S, 'Müzik', 6);
  const cardMedya = EP.newCard(S, 'c1', kMedya, 2, 'secmeli');
  const cardMuzik = EP.newCard(S, 'c1', kMuzik, 1, 'zorunlu');

  const r = EP.assignCards(S, [cardMedya, cardMuzik], 'brans_ttkb');
  assert.equal(r.n, 1, 'Only Medya Okuryazarlığı should auto-assign via TTKB');
  assert.equal(r.ttkb, 1, 'Medya Okuryazarlığı should count as TTKB monthly-salary assignment');
  assert.equal(r.miss, 1, 'Müzik has no primary or TTKB teacher in brans_ttkb mode');
  assert.equal(cardMedya.teacherId, 'tBil', 'Bilişim teacher must be selected for Medya Okuryazarlığı via TTKB');
  assert.equal(EP.tMode(S, cardMedya), 'ttkb');

  // 4. User final decision override: outside-TTKB assignment is NEVER blocked and reports mode === 'dis'
  cardMuzik.teacherId = 'tMat';
  assert.equal(EP.tMode(S, cardMuzik), 'dis');
  const info = EP.ttkbInfoFor(S, S.teachers[1], cardMuzik.subj);
  assert.equal(info.eligible, false);
  assert.ok(info.suggestedAreas.some(a => /Müzik/i.test(a)));

  // 5. Reverse lookup: Course -> eligible teachers & official TTKB areas
  assert.ok(EP.ttkbAllCourses().length >= 250, 'Expected full deduplicated TTKB course catalog');
  const revMedya = EP.ttkbTeachersForCourse(S, 'Medya Okuryazarlığı', kMedya, 'Türkçe');
  assert.ok(revMedya.areas.length >= 3, 'Medya Okuryazarlığı must list multiple official TTKB areas');
  assert.ok(revMedya.ttkb.some(x => x.teacher.id === 'tBil'), 'Reverse lookup must find Bilişim teacher for Medya Okuryazarlığı');
  assert.ok(revMedya.other.some(x => x.teacher.id === 'tMat'), 'Matematik teacher must appear in other (non-blocking)');

  // 6. Duplicate Rehberlik detector & scheduleInputHash change detection
  S.classes.push({ id: 'c2', name: '7/A', grade: 7, closed: [], rehber: '' });
  const kReh = EP.ensureSubj(S, 'Rehberlik ve Yönlendirme', 6);
  const r1 = EP.newCard(S, 'c1', kReh, 1, 'zorunlu');
  const r2 = EP.newCard(S, 'c2', kReh, 1, 'zorunlu');
  r1.teacherId = 'tMat';
  r2.teacherId = 'tMat';
  const alerts = EP.assignmentAlerts(S);
  assert.ok(alerts.some(a => a.type === 'dup_rehber' && a.teacherId === 'tMat'), 'Duplicate Rehberlik across 2 classes must be detected');
  const h1 = EP.scheduleInputHash(S);
  r2.teacherId = 'tBil';
  const h2 = EP.scheduleInputHash(S);
  assert.notEqual(h1, h2, 'scheduleInputHash must change when card assignment changes');
});

test('roadmap: balanceLoadSuggestions detects overload, respects wmax & tcViolation, and ui-ops exports', () => {
  const EP = loadUiNamespace();
  assert.equal(typeof EP.createUiOps, 'function', 'ui-ops.js must export EP.createUiOps');

  const S = EP.blank();
  S.school.type = 'ilk';
  S.school.D = 5;
  S.school.P = 7;
  S.classes = [
    { id: 'c1', name: '5/A', grade: 5, closed: [], rehber: '' },
    { id: 'c2', name: '5/B', grade: 5, closed: [], rehber: '' },
    { id: 'c3', name: '6/A', grade: 6, closed: [], rehber: '' },
    { id: 'c4', name: '7/A', grade: 7, closed: [], rehber: '' },
    { id: 'c5', name: '8/A', grade: 8, closed: [], rehber: '' }
  ];
  S.teachers = [
    { id: 't1', name: 'Ali Yılmaz', branch: 'Matematik', dmax: 7, cmax: 4, wmax: 20, av: {}, extra: [] },
    { id: 't2', name: 'Ayşe Kaya', branch: 'Matematik', dmax: 7, cmax: 4, wmax: 24, av: {}, extra: [] },
    { id: 't3', name: 'Mehmet Öz', branch: 'Matematik', dmax: 7, cmax: 4, wmax: 8, av: {}, extra: [] }, // düşük wmax
    { id: 'tReh', name: 'Rehberlik Uzmanı', branch: 'Rehberlik', dmax: 7, cmax: 4, wmax: 30, av: {}, extra: [] }
  ];
  const kMat = EP.ensureSubj(S, 'Matematik', 5);
  const kReh = EP.ensureSubj(S, 'Rehberlik ve Yönlendirme', 5);

  // t1 has 5*5 = 25h > wmax(20), t2 has 5h, t3 has 5h with wmax=8 (cannot fit +5h), plus t1 has Rehberlik
  const cards = [];
  for (const c of S.classes) {
    const cd = EP.newCard(S, c.id, kMat, 5, 'zorunlu');
    cd.teacherId = 't1';
    cards.push(cd);
  }
  const cdExtra = EP.newCard(S, 'c1', EP.ensureSubj(S, 'Matematik Uygulamaları', 5), 5, 'secmeli');
  cdExtra.teacherId = 't2';
  const cdT3 = EP.newCard(S, 'c2', EP.ensureSubj(S, 'Matematik Uygulamaları', 6), 5, 'secmeli');
  cdT3.teacherId = 't3';
  const cdReh = EP.newCard(S, 'c1', kReh, 1, 'zorunlu');
  cdReh.teacherId = 't1';

  // Cap t2 per-class hours at 6 so c1 (5 + 5 = 10 > 6) triggers tcViolation, while c2..c5 (0 + 5 <= 6) remain eligible
  S.rules = [{ id: 'tc_t2', type: 'tclass', on: true, who: 'ids', ids: ['t2'], scope: 'all', max: 6 }];

  const bals = EP.balanceLoadSuggestions(S);
  assert.ok(bals.length >= 1, 'Overloaded teacher t1 must generate load-balancing suggestion');
  assert.ok(bals.every(b => b.fromId === 't1' && b.toId === 't2'), 'Must suggest transfer from t1 to t2 (t3 lacks wmax)');
  assert.ok(bals.every(b => b.subj !== kReh), 'Rehberlik cards must never be transferred');
  assert.ok(bals.every(b => b.classId !== 'c1'), 'tcViolation on c1 (5+5 > max 6) must prevent transferring c1 card to t2');
  assert.equal(bals[0].matchKind, 'brans');
  assert.ok(bals[0].fromAfter < bals[0].fromLoad && bals[0].toAfter > bals[0].toLoad);
});

test('roadmap: EP.diffSchedules detects moved/added blocks, classDiffs, teacherDiffs and textReport', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.D = 5;
  S.school.P = 6;
  S.classes = [
    { id: 'c1', name: '5/A', grade: 5, closed: [] },
    { id: 'c2', name: '5/B', grade: 5, closed: [] }
  ];
  S.teachers = [
    { id: 't1', name: 'Ali Matematik', branch: 'Matematik', av: {} },
    { id: 't2', name: 'Ayşe Türkçe', branch: 'Türkçe', av: {} }
  ];
  const kMat = EP.ensureSubj(S, 'Matematik', 5);
  const kTrk = EP.ensureSubj(S, 'Türkçe', 5);
  const m1 = EP.newCard(S, 'c1', kMat, 2, 'zorunlu'); m1.teacherId = 't1'; m1.pattern = '2'; m1.bmode = 'fixed'; m1.bpats = ['2'];
  const t1 = EP.newCard(S, 'c1', kTrk, 1, 'zorunlu'); t1.teacherId = 't2'; t1.pattern = '1';
  const m2 = EP.newCard(S, 'c2', kMat, 1, 'zorunlu'); m2.teacherId = 't1'; m2.pattern = '1';

  // Plan A: m1 at Pzt 1-2 (t1 has gap: Pzt 1-2 and Pzt 4 = 1 gap on c2@Pzt4)
  const planA = {
    id: 'alt_main',
    name: '★ Ana Program',
    place: {
      [`${m1.id}:0`]: { d: 0, p: 0, lock: false },
      [`${m2.id}:0`]: { d: 0, p: 3, lock: false },
      [`${t1.id}:0`]: { d: 1, p: 0, lock: false }
    }
  };
  // Plan B: move m1 to Pzt 2-3 (eliminates t1 gap -> 0) and keep m2 & t1 identical
  const planB = {
    id: 'alt_2',
    name: 'Alternatif #2',
    place: {
      [`${m1.id}:0`]: { d: 0, p: 1, lock: false },
      [`${m2.id}:0`]: { d: 0, p: 3, lock: false },
      [`${t1.id}:0`]: { d: 1, p: 0, lock: false }
    }
  };

  const diff = EP.diffSchedules(S, planA, planB);
  assert.equal(diff.blockMoves.length, 1, 'Only m1 moved between Plan A and Plan B');
  assert.equal(diff.blockMoves[0].status, 'moved');
  assert.equal(diff.blockMoves[0].classId, 'c1');
  assert.equal(diff.blockMoves[0].teacherId, 't1');
  assert.equal(diff.changedClasses.length, 1, 'Only 5/A changed');
  assert.equal(diff.changedClasses[0].id, 'c1');
  assert.equal(diff.classDiffs.c1.changedSlots, 3, 'Moving 2h block from p=0..1 to p=1..2 changes 3 slot positions (k=0/k=1)');
  assert.equal(diff.classDiffs.c2.changedSlots, 0, '5/B did not change');
  assert.equal(diff.changedTeachers.length, 1, 'Only t1 changed');
  assert.equal(diff.teacherDiffs.t1.aGaps, 1);
  assert.equal(diff.teacherDiffs.t1.bGaps, 0);
  assert.equal(diff.teacherDiffs.t1.gapDelta, -1);
  assert.ok(diff.textReport.includes('5/A') && diff.textReport.includes('Ali Matematik') && diff.textReport.includes('→'));
});

test('school-type workspace helpers isolate clean state and summarize saved work', () => {
  const EP = loadUiNamespace();

  const blank = EP.blank();
  assert.equal(EP.hasWorkspaceData(blank), false, 'Untouched blank state must report hasWorkspaceData=false');
  assert.equal(EP.schoolTypeKey(''), '__custom__');
  assert.equal(EP.schoolTypeKey('al'), 'al');
  assert.equal(EP.schoolTypeLabel('al'), EP.TYPES.al.ad);
  assert.equal(EP.schoolTypeLabel(''), 'Diğer / şablonsuz');

  // Populated Anadolu Lisesi workspace
  const alState = EP.createCleanSchoolState('al', blank);
  assert.equal(alState.school.type, 'al');
  assert.equal(alState.school.P, EP.TYPES.al.P);
  alState.school.name = 'Atatürk Anadolu Lisesi';
  alState.school.mudur = 'Ayşe Yılmaz';
  alState.classes.push({ id: 'c_9a', name: '9/A', grade: 9, shift: 'full', studentCount: 30, closed: [] });
  alState.teachers.push({ id: 't_1', name: 'Mehmet Kaya', short: 'M.KY', branch: 'Matematik', av: {}, extra: [] });
  const kMat = EP.ensureSubj(alState, 'Matematik', 9);
  const card = EP.newCard(alState, 'c_9a', kMat, 6, 'zorunlu');
  card.teacherId = 't_1';
  alState.place[`${card.id}:0`] = { d: 0, p: 0, lock: true };
  alState.ui.theme = 'dark';
  alState.ui.uiStyle = 'modern';
  alState.ui.sideCollapsed = true;
  alState.ui.ent = 'c_9a';
  alState.ui.csel = 'c_9a';

  assert.equal(EP.hasWorkspaceData(alState), true);
  const summary = EP.summarizeWorkspace(alState);
  assert.equal(summary.type, 'al');
  assert.equal(summary.schoolName, 'Atatürk Anadolu Lisesi');
  assert.equal(summary.classCount, 1);
  assert.equal(summary.teacherCount, 1);
  assert.equal(summary.cardCount, 1);
  assert.equal(summary.placedCount, 1);

  // Switch to a different school type -> clean workspace without leaking old school data
  const fenState = EP.createCleanSchoolState('fen', alState);
  assert.notEqual(fenState.id, alState.id);
  assert.equal(fenState.school.type, 'fen');
  assert.equal(fenState.school.P, EP.TYPES.fen.P);
  assert.equal(fenState.school.name, 'Yeni Okul');
  assert.equal(fenState.school.mudur, '');
  assert.equal(fenState.classes.length, 0);
  assert.equal(fenState.teachers.length, 0);
  assert.equal(fenState.cards.length, 0);
  assert.equal(Object.keys(fenState.place).length, 0);
  assert.equal(EP.hasWorkspaceData(fenState), false);
  // Appearance preferences kept, entity selections cleared
  assert.equal(fenState.ui.theme, 'dark');
  assert.equal(fenState.ui.uiStyle, 'modern');
  assert.equal(fenState.ui.sideCollapsed, true);
  assert.equal(fenState.ui.ent, '');
  assert.equal(fenState.ui.csel, '');
});

test('teacher wmax matches schoolWeeklyMax, syncs unless customized, and autoFillElectives + collectClassGaps work cleanly', () => {
  const EP = loadUiNamespace();

  const S = EP.createCleanSchoolState('al', EP.blank()); // Anadolu Lisesi: D=5, P=8 => 40
  assert.equal(EP.schoolWeeklyMax(S), 40);

  S.teachers.push(
    { id: 't1', name: 'Öğretmen 1', branch: 'Matematik', dmax: 8, wmax: 40, av: {}, extra: [] },
    { id: 't2', name: 'Öğretmen 2', branch: 'Türk Dili ve Edebiyatı', dmax: 8, wmax: 24, av: {}, extra: [] }
  );
  // School P changes from 8 -> 7 (35): uncustomized t1 follows 35, customized t2 keeps 24
  S.school.P = 7;
  const synced = EP.syncTeachersWithSchoolLimits(S, 5, 8);
  assert.ok(synced >= 1);
  assert.equal(S.teachers[0].wmax, 35);
  assert.equal(S.teachers[0].dmax, 7);
  assert.equal(S.teachers[1].wmax, 24);

  // Restore P=8 and test collectClassGaps + addMissingMandatoryForClasses + autoFillElectives
  S.school.P = 8;
  EP.syncTeachersWithSchoolLimits(S, 5, 7);
  assert.equal(S.teachers[0].wmax, 40);

  S.classes.push({ id: 'c9a', name: '9/A', grade: 9, shift: 'full', studentCount: 30, closed: [] });
  let gaps = EP.collectClassGaps(S);
  assert.equal(gaps.gapClassCount, 1);
  assert.ok(gaps.missingZorCount > 0, 'New class should report missing mandatory courses');
  const secNeed = EP.secLimit(EP.typeOf(S), 9);
  assert.equal(gaps.missingSecHours, secNeed);
  assert.equal(gaps.missingSecClasses, secNeed > 0 ? 1 : 0);

  const zorMade = EP.addMissingMandatoryForClasses(S);
  assert.ok(zorMade.length > 0);
  const secRes = EP.autoFillElectives(S);
  assert.equal(secRes.remainingHours, 0, 'Elective quota should be filled cleanly');
  const st = EP.clsStat(S, S.classes[0]);
  assert.equal(st.s, secNeed);

  gaps = EP.collectClassGaps(S);
  assert.equal(gaps.missingZorCount, 0);
  assert.equal(gaps.missingSecHours, 0);
  assert.ok(gaps.unassignedCount > 0, 'Classes without enough teachers still show unassigned cards');
});

test('open-teacher free day creation: solver mode, balanced close mode, duty/lock avoidance, and capacity guard', () => {
  const EP = loadUiNamespace();
  const S = EP.createCleanSchoolState('ilk', EP.blank()); // D=5, P=7
  S.classes.push({ id: 'c1', name: '5/A', grade: 5, shift: 'full', studentCount: 28, closed: [] });
  S.teachers.push(
    { id: 't1', name: 'Mat 1', branch: 'Matematik', dmax: 7, wmax: 35, av: {}, extra: [], dutyD: 0, wantFreeDays: 0 },
    { id: 't2', name: 'Mat 2', branch: 'Matematik', dmax: 7, wmax: 35, av: {}, extra: [], dutyD: '', wantFreeDays: 0 },
    { id: 't3', name: 'Ağır Yük', branch: 'Türkçe', dmax: 7, wmax: 35, av: {}, extra: [], dutyD: '', wantFreeDays: 0 }
  );
  S.cards.push(
    { id: 'cd1', classId: 'c1', subj: 'MAT', hours: 5, pattern: '2+2+1', teacherId: 't1', kind: 'zorunlu' },
    { id: 'cd2', classId: 'c1', subj: 'FEN', hours: 4, pattern: '2+2', teacherId: 't2', kind: 'zorunlu' },
    // 32 saat -> 4 günde max 28 saat sığar, 1 tam gün kapatılamaz!
    { id: 'cd3', classId: 'c1', subj: 'TRK', hours: 32, pattern: '2+2+2+2+2+2+2+2+2+2+2+2+2+2+2+2', teacherId: 't3', kind: 'zorunlu' }
  );

  // t1 has dutyD=0 -> pickBestFreeDayForTeacher must NOT pick day 0
  const pick1 = EP.pickBestFreeDayForTeacher(S, S.teachers[0]);
  assert.equal(pick1.ok, true);
  assert.notEqual(pick1.day, 0, 'Duty day should be avoided when picking a free day');

  // t3 has 32 hours (> 4*7=28) -> cannot have a free day
  const cap3 = EP.canTeacherHaveFreeDay(S, S.teachers[2], 1);
  assert.equal(cap3.ok, false);

  // Bulk solver mode: sets wantFreeDays=1 for open eligible teachers (t1, t2) and skips t3
  const rSolver = EP.assignFreeDaysToOpenTeachers(S, 'solver');
  assert.equal(rSolver.updated.length, 2);
  assert.equal(rSolver.skipped.length, 1);
  assert.equal(S.teachers[0].wantFreeDays, 1);
  assert.equal(S.teachers[1].wantFreeDays, 1);
  assert.equal(S.teachers[2].wantFreeDays, 0);

  // Bulk close mode: closes 1 day each for t1 & t2 on DIFFERENT days (same branch balance!)
  const rClose = EP.assignFreeDaysToOpenTeachers(S, 'close');
  assert.equal(rClose.updated.length, 2);
  const d1 = EP.teacherClosedDays(S, S.teachers[0]);
  const d2 = EP.teacherClosedDays(S, S.teachers[1]);
  assert.equal(d1.length, 1);
  assert.equal(d2.length, 1);
  assert.notEqual(d1[0], d2[0], 'Same-branch open teachers should receive distinct balanced free days');
});

test('analyzeUnplacedSuggestions categorizes actionable fixes across teacher, class, day, and other tabs', () => {
  const EP = loadUiNamespace();
  const S = EP.demo(true); // conflict demo
  // Leave some blocks unplaced & introduce specific scenarios:
  // 1) Make one card unassigned
  const firstCard = S.cards[0];
  firstCard.teacherId = '';
  // 2) Lock a placed block on day 0 period 0 for class 0 so we test lock/class/day suggestions
  const c0Card = S.cards.find(c => c.classId === S.classes[0].id && c.teacherId);
  S.place = {};
  S.place[c0Card.id + ':0'] = { d: 0, p: 0, lock: true };
  // 3) Close a day on class 0 to trigger class closed suggestion
  for (let p = 0; p < S.school.P; p++) S.classes[0].closed.push('4-' + p);

  const sug = EP.analyzeUnplacedSuggestions(S);
  assert.ok(sug.totalUnplaced > 0);
  assert.ok(sug.byTeacher.length > 0, 'Should produce teacher-level suggestions');
  assert.ok(sug.byClass.length > 0, 'Should produce class-level suggestions');
  assert.ok(sug.byDay.length > 0, 'Should produce day-level suggestions');
  assert.ok(sug.other.length > 0, 'Should produce other program suggestions');

  // Verify specific actionable buttons exist
  assert.ok(sug.byTeacher.some(x => x.actions.some(a => a.act === 'openTeacherDay')), 'Teacher suggestions should offer openTeacherDay');
  assert.ok(sug.byTeacher.some(x => x.id.startsWith('t_unassigned_')), 'Unassigned card should appear in byTeacher');
  assert.ok(sug.byClass.some(x => x.actions.some(a => a.act === 'openClassDay')), 'Class suggestions should offer openClassDay');
  assert.ok(sug.byDay.some(x => x.actions.some(a => a.act === 'openTeacherDay')), 'Day suggestions should offer opening bottleneck teacher day');
  assert.ok(sug.other.some(x => x.actions.some(a => a.act === 'splitUnplacedCard')), 'Other suggestions should offer block splitting');
  assert.ok(sug.other.some(x => x.actions.some(a => a.act === 'relax')), 'Other suggestions should offer automatic relax trial');
});

test('assignCardsBalanced equalizes branch loads from scratch, assigns remaining courses to underloaded teachers, and scopes single branch', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.D = 5; S.school.P = 7; S.school.type = 'ilk';
  S.subjects = JSON.parse(JSON.stringify(EP.LEGACY));
  // 7 classes, mixed math hours [6, 5, 5, 4, 4, 3, 3] = 30 hours total across 3 math teachers -> exact 10/10/10!
  const mathHrs = [6, 5, 5, 4, 4, 3, 3];
  S.classes = mathHrs.map((_, i) => ({ id: 'c' + i, name: `5/${String.fromCharCode(65 + i)}`, grade: 5, shift: 'full', closed: [] }));
  S.teachers = [
    { id: 'm1', name: 'Mat Öğrt 1', branch: 'Matematik', dmax: 7, wmax: 35, av: {}, extra: [] },
    { id: 'm2', name: 'Mat Öğrt 2', branch: 'Matematik', dmax: 7, wmax: 35, av: {}, extra: [] },
    { id: 'm3', name: 'Mat Öğrt 3', branch: 'Matematik', dmax: 7, wmax: 35, av: {}, extra: [] },
    { id: 't1', name: 'Türkçe Öğrt 1', branch: 'Türkçe', dmax: 7, wmax: 35, av: {}, extra: [] }
  ];
  S.cards = mathHrs.map((h, i) => ({
    id: 'mc' + i, classId: 'c' + i, subj: 'MAT', hours: h, pattern: EP.patFor(h), teacherId: 'm1', roomId: '', kind: 'zorunlu'
  }));
  // Add one Türkçe card assigned to t1
  S.cards.push({ id: 'tc0', classId: 'c0', subj: 'TUR', hours: 6, pattern: '2+2+2', teacherId: 't1', roomId: '', kind: 'zorunlu' });

  // 1) From-scratch single branch (Matematik): resets all math cards and spreads equally to 10/10/10 without touching Türkçe
  const rScratch = EP.assignCardsBalanced(S, { fromScratch: true, scopeBranch: 'Matematik', mode: 'brans' });
  assert.equal(rScratch.cleared, 7);
  assert.equal(rScratch.n, 7);
  assert.equal(rScratch.miss, 0);
  const L1 = EP.loads(S);
  assert.equal(L1.m1, 10, 'Mat Öğrt 1 should get exactly 10h');
  assert.equal(L1.m2, 10, 'Mat Öğrt 2 should get exactly 10h');
  assert.equal(L1.m3, 10, 'Mat Öğrt 3 should get exactly 10h');
  assert.equal(S.cards.find(c => c.id === 'tc0').teacherId, 't1', 'Unscoped Türkçe card must remain untouched');

  // 2) Remaining-only mode: m1 pre-assigned 15h (3 cards), m2 & m3 have 0h, 4 cards (15h) unassigned
  S.cards.filter(c => c.subj === 'MAT').forEach((c, idx) => { c.teacherId = idx < 3 ? 'm1' : ''; });
  const preIds = S.cards.filter(c => c.subj === 'MAT' && c.teacherId === 'm1').map(c => c.id);
  const rRem = EP.assignCardsBalanced(S, { fromScratch: false, mode: 'brans' });
  assert.equal(rRem.n, 4);
  assert.equal(rRem.miss, 0);
  // Pre-assigned cards on m1 must remain untouched
  for (const cid of preIds) assert.equal(S.cards.find(c => c.id === cid).teacherId, 'm1');
  const L2 = EP.loads(S);
  assert.equal(L2.m1, 16, 'm1 pre-assigned 6+5+5=16h must not receive extra cards while m2/m3 are underloaded');
  assert.ok(L2.m2 >= 6 && L2.m2 <= 8 && L2.m3 >= 6 && L2.m3 <= 8, `Remaining 14h should split evenly between m2 (${L2.m2}) and m3 (${L2.m3})`);
  assert.equal(L2.m2 + L2.m3, 14);
});

test('autoFillAndAssignElectives fills missing class electives and assigns branch teachers equally even when amode=off', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.type = 'ilk'; S.school.D = 5; S.school.P = 7;
  S.ui.amode = 'off';
  S.subjects = JSON.parse(JSON.stringify(EP.LEGACY));
  S.classes = [
    { id: 'c1', name: '5/A', grade: 5, shift: 'full', closed: [] },
    { id: 'c2', name: '5/B', grade: 5, shift: 'full', closed: [] }
  ];
  S.teachers = [
    { id: 't1', name: 'Mat 1', branch: 'Matematik', dmax: 7, wmax: 35, av: {}, extra: [] },
    { id: 't2', name: 'Mat 2', branch: 'Matematik', dmax: 7, wmax: 35, av: {}, extra: [] },
    { id: 't3', name: 'Fen 1', branch: 'Fen Bilimleri', dmax: 7, wmax: 35, av: {}, extra: [] },
    { id: 't4', name: 'Tr 1', branch: 'Türkçe', dmax: 7, wmax: 35, av: {}, extra: [] },
    { id: 't5', name: 'Sos 1', branch: 'Sosyal Bilgiler', dmax: 7, wmax: 35, av: {}, extra: [] },
    { id: 't6', name: 'Din 1', branch: 'Din Kültürü ve Ahlak Bilgisi', dmax: 7, wmax: 35, av: {}, extra: [] }
  ];
  const res = EP.autoFillAndAssignElectives(S);
  assert.equal(res.classesFilled, 2);
  assert.ok(res.made.length >= 4);
  assert.ok(res.assigned > 0, 'Electives must receive teachers even when ui.amode is off');
  const secLim = EP.secLimit(EP.typeOf(S), 5);
  for (const cl of S.classes) {
    assert.equal(EP.clsStat(S, cl).s, secLim, `${cl.name} elective hours should match MEB limit (${secLim})`);
  }
});

test('Otomatik time preset (-1) is default in blank() and safely serialized in stateToV3Project', () => {
  const EP = loadUiNamespace();
  assert.equal(EP.TIME_PRESETS[0][0], -1);
  assert.ok(/otomatik/i.test(EP.TIME_PRESETS[0][1]));
  const S = EP.blank();
  assert.equal(S.ui.time, -1);
  const v3 = EP.stateToV3Project(S);
  assert.ok(v3.ui.timeSeconds > 0, 'v3 ui.timeSeconds must remain positive for schema compatibility');
});

test('recommendFreeDaysForSchedule and applyRecommendedFreeDays analyze teacher load, school slack, duty days, and apply safe/solver free days', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  assert.equal(S.ui.prio, 'gaps_max', 'blank() must default objective priority to gaps_max');
  assert.equal(S.ui.autoFreeDays, false, 'blank() must initialize autoFreeDays as false');

  S.school.D = 5;
  S.school.P = 7;
  S.classes = [
    { id: 'c1', name: '5/A', grade: 5, shift: 'full', closed: [] },
    { id: 'c2', name: '5/B', grade: 5, shift: 'full', closed: [] }
  ];
  // 2 teachers in Matematik, 1 already closed on day 0, 1 open with light load & duty on day 1, 1 full-load teacher ineligible
  S.teachers = [
    { id: 't_closed', name: 'Mat 1 (Kapalı)', branch: 'Matematik', dmax: 7, wmax: 35, av: { '0-0': 1, '0-1': 1, '0-2': 1, '0-3': 1, '0-4': 1, '0-5': 1, '0-6': 1 }, extra: [] },
    { id: 't_light', name: 'Mat 2 (Uygun)', branch: 'Matematik', dmax: 7, wmax: 35, dutyD: '1', av: {}, extra: [] },
    { id: 't_full', name: 'Tr 1 (Yoğun)', branch: 'Türkçe', dmax: 7, wmax: 35, av: {}, extra: [] }
  ];
  S.subjects = { MAT: ['Matematik', 'MAT', 'Matematik'], TUR: ['Türkçe', 'TUR', 'Türkçe'] };
  S.cards = [
    { id: 'k1', classId: 'c1', subj: 'MAT', hours: 5, pattern: '2+2+1', teacherId: 't_light', kind: 'zorunlu' },
    { id: 'k2', classId: 'c2', subj: 'MAT', hours: 5, pattern: '2+2+1', teacherId: 't_closed', kind: 'zorunlu' },
    { id: 'k3', classId: 'c1', subj: 'TUR', hours: 16, pattern: '2+2+2+2+2+2+2+2', teacherId: 't_full', kind: 'zorunlu' },
    { id: 'k4', classId: 'c2', subj: 'TUR', hours: 16, pattern: '2+2+2+2+2+2+2+2', teacherId: 't_full', kind: 'zorunlu' }
  ];

  const rec = EP.recommendFreeDaysForSchedule(S);
  assert.equal(rec.dayStats.length, 5);
  assert.ok(rec.alreadyList.some(x => x.teacher.id === 't_closed'), 'Already-closed teacher must be in alreadyList');
  assert.ok(rec.ineligibleList.some(x => x.teacher.id === 't_full'), 'Full-load 32h teacher (4*7=28 < 32) must be ineligible');
  const lightItem = [...rec.safeList, ...rec.solverOnlyList].find(x => x.teacher.id === 't_light');
  assert.ok(lightItem, 'Light-load open teacher must receive a free-day recommendation');
  assert.notEqual(lightItem.recommendedDay, 1, 'Advisor should avoid duty day (1) when picking recommendedDay');
  assert.notEqual(lightItem.recommendedDay, 0, 'Advisor should avoid same-branch already-closed day (0) when better open days exist');

  // Apply solver_all first, then verify v3 project serialization carries prio & autoFreeDays
  const solRes = EP.applyRecommendedFreeDays(S, 'solver_all');
  assert.equal(solRes.updated.length, rec.recommendedCount);
  assert.equal(S.teachers.find(x => x.id === 't_light').wantFreeDays, 1);

  S.ui.autoFreeDays = true;
  const v3 = EP.stateToV3Project(S);
  assert.equal(v3.ui.prio, 'gaps_max');
  assert.equal(v3.ui.autoFreeDays, true);

  // Apply safe_close on fresh (open, no wantFreeDays target) light teacher
  if (rec.safeList.length > 0) {
    S.teachers.find(x => x.id === 't_light').wantFreeDays = 0;
    const closeRes = EP.applyRecommendedFreeDays(S, 'safe_close');
    assert.ok(closeRes.updated.length > 0, 'safe_close must close 1 recommended day for eligible safe teacher');
    const closedSlots = Object.values(S.teachers.find(x => x.id === 't_light').av || {}).filter(v => v === 1).length;
    assert.equal(closedSlots, 7);
  }
});

test('canTeacherHaveFreeDay clearly states when 2 closed days fit current load (20/21h) and only a 3rd extra day exceeds capacity', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.D = 5;
  S.school.P = 7;
  S.subjects = { SOS: ['Sosyal Bilgiler', 'SOS', 'Sosyal Bilgiler'] };
  S.classes = Array.from({ length: 10 }, (_, i) => ({
    id: 'c' + i, name: `${5 + (i % 4)}/${String.fromCharCode(65 + Math.floor(i / 4))}`, grade: 5 + (i % 4), shift: 'full', closed: []
  }));
  const avTwoClosed = {};
  for (let d = 0; d < 2; d++) for (let p = 0; p < 7; p++) avTwoClosed[`${d}-${p}`] = 1;
  S.teachers = [
    { id: 't1', name: 'YUSUF ULUSOY', branch: 'Sosyal Bilgiler', dmax: 7, wmax: 21, av: avTwoClosed, extra: [] }
  ];
  S.cards = S.classes.map((c, i) => ({
    id: 'k' + i, classId: c.id, subj: 'SOS', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu'
  }));

  assert.equal(EP.openOf(S, S.teachers[0]).tot, 21);
  assert.equal(EP.loads(S).t1, 20);
  const chk = EP.canTeacherHaveFreeDay(S, S.teachers[0], 1);
  assert.equal(chk.ok, false);
  assert.ok(chk.reason.includes('Mevcut 2 boş güne ek 1 gün daha kapatılırsa'), `Expected clear extra-day wording, got: ${chk.reason}`);
});

test('teacherMaxFreeDays and solver_max mode compute and assign maximum feasible free days up to 4', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.D = 5;
  S.school.P = 7;
  S.subjects = { MAT: ['Matematik', 'MAT', 'Matematik'] };
  S.classes = [
    { id: 'c1', name: '5/A', grade: 5, shift: 'full', closed: [] },
    { id: 'c2', name: '5/B', grade: 5, shift: 'full', closed: [] }
  ];
  S.teachers = [
    { id: 't4', name: 'Hafif 4h (1 gun yeter -> 4 bos gun)', branch: 'Matematik', dmax: 7, wmax: 35, av: {}, extra: [] },
    { id: 't3', name: 'Orta 14h (2 gun yeter -> 3 bos gun)', branch: 'Matematik', dmax: 7, wmax: 35, av: {}, extra: [] },
    { id: 't2', name: 'Yogun 20h (3 gun gerekir -> 2 bos gun)', branch: 'Matematik', dmax: 7, wmax: 35, av: {}, extra: [] }
  ];
  S.cards = [
    { id: 'k1', classId: 'c1', subj: 'MAT', hours: 4, pattern: '2+2', teacherId: 't4', kind: 'zorunlu' },
    { id: 'k2', classId: 'c2', subj: 'MAT', hours: 14, pattern: '2+2+2+2+2+2+2', teacherId: 't3', kind: 'zorunlu' },
    { id: 'k3', classId: 'c1', subj: 'MAT', hours: 10, pattern: '2+2+2+2+2', teacherId: 't2', kind: 'zorunlu' },
    { id: 'k4', classId: 'c2', subj: 'MAT', hours: 10, pattern: '2+2+2+2+2', teacherId: 't2', kind: 'zorunlu' }
  ];
  // Turn off diff rule so capacity alone dictates days in this pure load check
  S.rules = S.rules.map(r => r.type === 'diff' ? Object.assign({}, r, { on: false }) : r);

  assert.equal(EP.teacherMaxFreeDays(S, S.teachers[0]).maxTotalFree, 4, '4h teacher can have up to 4 free days');
  assert.equal(EP.teacherMaxFreeDays(S, S.teachers[1]).maxTotalFree, 3, '14h teacher can have up to 3 free days');
  assert.equal(EP.teacherMaxFreeDays(S, S.teachers[2]).maxTotalFree, 2, '20h teacher can have up to 2 free days');

  const res = EP.assignFreeDaysToOpenTeachers(S, 'solver_max');
  assert.equal(res.updated.length, 3);
  assert.equal(S.teachers[0].wantFreeDays, 4);
  assert.equal(S.teachers[1].wantFreeDays, 3);
  assert.equal(S.teachers[2].wantFreeDays, 2);
});

test('Large school (110 teachers, 44 classes, 660+ cards): buildFreeDayContext, TTKB memoization & precheck run in milliseconds', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.type = 'al';
  S.school.D = 5;
  S.school.P = 8;

  // 44 classes across grades 9..12 (11 sections per grade)
  const grades = [9, 10, 11, 12];
  for (const g of grades) {
    for (let s = 0; s < 11; s++) {
      const cls = {
        id: `c_${g}_${s}`,
        name: `${g}/${String.fromCharCode(65 + s)}`,
        grade: g,
        shift: 'full',
        studentCount: 30,
        homeRoomId: '',
        closed: []
      };
      S.classes.push(cls);
      EP.applyTemplate(S, cls, false);
    }
  }
  EP.autoFillElectives(S);
  assert.equal(S.classes.length, 44);
  assert.ok(S.cards.length >= 600, `Expected >= 600 cards for 44-class school, got ${S.cards.length}`);

  // 110 teachers across MEB high-school branches
  const branches = [
    'Türk Dili ve Edebiyatı', 'Matematik', 'Fizik', 'Kimya / Kimya Teknolojisi',
    'Biyoloji', 'Tarih', 'Coğrafya', 'İngilizce', 'Almanca',
    'Din Kültürü ve Ahlâk Bilgisi', 'Felsefe', 'Beden Eğitimi',
    'Görsel Sanatlar', 'Müzik', 'Rehberlik'
  ];
  for (let i = 0; i < 110; i++) {
    const br = branches[i % branches.length];
    const av = {};
    if (i % 7 === 0) {
      for (let p = 0; p < 8; p++) av[`${i % 5}-${p}`] = 1;
    }
    S.teachers.push({
      id: `t_${i}`,
      name: `ÖĞRETMEN ${i + 1}`,
      branch: br,
      dmax: 7,
      wmax: 30,
      av,
      extra: []
    });
  }

  // Assign every card to a matching-branch teacher round-robin so all 110 teachers carry realistic loads
  const byBranch = new Map();
  for (const t of S.teachers) {
    if (!byBranch.has(t.branch)) byBranch.set(t.branch, []);
    byBranch.get(t.branch).push(t);
  }
  let rr = 0;
  for (const card of S.cards) {
    const subjBr = (S.subjects[card.subj] && S.subjects[card.subj][2]) || '';
    const pool = byBranch.get(subjBr) || S.teachers;
    card.teacherId = pool[rr % pool.length].id;
    rr++;
  }

  // 1. O(T + K) buildFreeDayContext equivalence & speed (< 120ms for full context + 110 teacher evaluations + recommendFreeDaysForSchedule)
  const t0 = performance.now();
  const ctx = EP.buildFreeDayContext(S);
  const fastMaxFree = S.teachers.map(t => EP.teacherMaxFreeDays(S, t, ctx));
  const rec = EP.recommendFreeDaysForSchedule(S);
  const freeDayMs = performance.now() - t0;

  // Verify 100% mathematical equivalence with uncached per-teacher calls on a sample of 25 teachers
  for (let i = 0; i < 25; i++) {
    const idx = i * 4;
    const uncached = EP.teacherMaxFreeDays(S, S.teachers[idx]);
    assert.deepEqual(fastMaxFree[idx], uncached, `Cached vs uncached mismatch for teacher ${idx}`);
  }
  assert.equal(rec.dayStats.length, 5);
  assert.equal(rec.safeList.length + rec.solverOnlyList.length + rec.alreadyList.length + rec.ineligibleList.length, 110);
  assert.ok(freeDayMs < 200, `Expected 110-teacher free-day analysis < 200ms, took ${freeDayMs.toFixed(1)}ms`);

  // 2. Memoized TTKB lookup across 110 teachers x all subjects (~1,760+ checks)
  const subjKeys = Object.keys(S.subjects);
  const t1 = performance.now();
  const firstPass = [];
  for (const t of S.teachers) {
    for (const sk of subjKeys) {
      firstPass.push(EP.ttkbInfoFor(S, t, sk).status);
    }
  }
  const coldTtkbMs = performance.now() - t1;

  const t2 = performance.now();
  const warmPass = [];
  for (const t of S.teachers) {
    for (const sk of subjKeys) {
      warmPass.push(EP.ttkbInfoFor(S, t, sk).status);
    }
  }
  const warmTtkbMs = performance.now() - t2;
  assert.deepEqual(warmPass, firstPass);
  assert.ok(warmTtkbMs < 80, `Expected warm memoized TTKB 110x${subjKeys.length} checks < 80ms, took ${warmTtkbMs.toFixed(1)}ms (cold: ${coldTtkbMs.toFixed(1)}ms)`);

  // 3. Precheck speed on 110-teacher, 44-class school
  const t3 = performance.now();
  const issues = EP.precheck(S);
  const precheckMs = performance.now() - t3;
  assert.ok(Array.isArray(issues));
  assert.ok(precheckMs < 350, `Expected 110-teacher precheck < 350ms, took ${precheckMs.toFixed(1)}ms`);

  // 4. Verify UI performance hooks exist in app.js
  const appSrc = fs.readFileSync(path.join(uiDir, 'app.js'), 'utf8');
  for (const hook of ['isLazyTeacherSelects', 'hydrateLazySelect', 'serializeUndoSnap', 'restoreUndoSnap', 'scheduleIdlePrecheck', 'getTeacherMap']) {
    assert.ok(appSrc.includes(hook), `Expected performance hook ${hook} in app.js`);
  }
});

test('UI EP.precheck catches impossible 16x2h block parity in 5x7 school', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.D = 5;
  S.school.P = 7;
  for (let i = 0; i < 4; i++) {
    S.teachers.push({ id: `ut${i}`, name: `Öğr ${i}`, branch: 'Matematik', dmax: 7, wmax: 35, av: {} });
  }
  S.classes.push({ id: 'uc1', name: '9/A', grade: 9, closed: [] });
  for (let i = 0; i < 16; i++) {
    const sk = `D${i}`;
    S.subjects[sk] = { k: sk, name: `Ders ${i}` };
    S.cards.push({
      id: `uk${i}`, classId: 'uc1', subj: sk, hours: 2, pattern: '2', teacherId: `ut${i % 4}`, kind: 'zorunlu'
    });
  }
  const issues = EP.precheck(S);
  assert.ok(
    issues.some(i => i.lvl === 'err' && i.msg.includes('16 adet 2+ saatlik blok') && i.msg.includes('en fazla 15 adet')),
    `Expected EP.precheck block parity capacity error, got: ${JSON.stringify(issues)}`
  );
});

test('UI blank(), migrateState() ve stateToV3Project() tc_day ve tc_gap kurallarını varsayılan HIGH olarak taşır', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  assert.ok(S.rules.some(r => r.type === 'tc_day' && r.on && r.level === 'HIGH'), 'blank() tc_day kuralını HIGH açık içermeli');
  assert.ok(S.rules.some(r => r.type === 'tc_gap' && r.on && r.level === 'HIGH'), 'blank() tc_gap kuralını HIGH açık içermeli');

  // Eski kayıtlı projeye (sadece diff kuralı olan) migrateState uygulandığında otomatik eklenmeli
  const legacy = EP.migrateState({ school: { name: 'Eski Okul', D: 5, P: 7 }, rules: [{ id: 'r1', type: 'diff', on: true, level: 'HARD' }] });
  assert.ok(legacy.rules.some(r => r.type === 'tc_day' && r.on));
  assert.ok(legacy.rules.some(r => r.type === 'tc_gap' && r.on));

  const v3 = EP.stateToV3Project(S);
  assert.ok(v3.constraints.some(c => c.type === 'teacher_class_diff_days' && c.level === 'HIGH'));
  assert.ok(v3.constraints.some(c => c.type === 'teacher_class_no_adjacent' && c.level === 'HIGH'));

  // Kayıtlı alternatif sekmelerindeki (altPlans) eski kurallar da migrateState ile tc_day ve tc_gap almalı
  const withAlt = EP.migrateState({
    school: { name: 'Alt Okul', D: 5, P: 7, lunchAfter: 4 },
    rules: [{ id: 'r1', type: 'diff', on: true, level: 'HARD' }],
    altPlans: [{ id: 'alt1', name: 'Alt 1', cfg: { rules: [{ id: 'r1', type: 'diff', on: true, level: 'HARD' }] } }]
  });
  assert.ok(withAlt.altPlans[0].cfg.rules.some(r => r.type === 'tc_day' && r.on));
  assert.ok(withAlt.altPlans[0].cfg.rules.some(r => r.type === 'tc_gap' && r.on));

  // HIGH (esnek) öğle arası kuralı, öğle arasına denk gelen yerleşimi placedCore'da geçersiz (bad) saymamalı
  S.school.D = 5;
  S.school.P = 7;
  S.school.lunchAfter = 4;
  S.teachers.push({ id: 'tl1', name: 'Öğr 1', branch: 'Matematik', dmax: 7, wmax: 35, av: {} });
  S.classes.push({ id: 'cl1', name: '6/A', grade: 6, closed: [] });
  S.subjects.MAT = ['Matematik', 'MAT', 'Matematik'];
  S.subjects.ZKA = ['Zekâ Oyunları', 'ZKA', 'Matematik'];
  S.cards.push(
    { id: 'cm1', classId: 'cl1', subj: 'MAT', hours: 5, pattern: '2+2+1', teacherId: 'tl1', kind: 'zorunlu' },
    { id: 'cz1', classId: 'cl1', subj: 'ZKA', hours: 1, pattern: '1', teacherId: 'tl1', kind: 'secmeli' }
  );
  S.place['cm1:0'] = { d: 0, p: 3 }; // 4. ve 5. ders (lunchAfter=4 üzerinden geçiyor)
  assert.equal(EP.placedCore(S).bad.length, 0, 'HIGH öğle arası kuralı yerleşimi bad olarak reddetmemeli');

  // tc_day HARD yapıldığında 6/A'da toplam 4 blok (3 MAT + 1 ZKA) olduğu için teacherMinDistinctDays 4 olmalı
  const tcDay = S.rules.find(r => r.type === 'tc_day');
  tcDay.level = 'HARD';
  assert.equal(EP.teacherMinDistinctDays(S, S.teachers[0]), 4, 'Zorunlu tc_day aynı sınıftaki 4 bloğu 4 ayrı gün olarak saymalı');

  // Öğretmenin 2 günü kapatılırsa (3 açık gün < 4 blok): HARD iken precheck err, HIGH iken info üretmeli
  for (const d of [3, 4]) {
    for (let p = 0; p < 7; p++) S.teachers[0].av[`${d}-${p}`] = 1;
  }
  assert.ok(EP.precheck(S).some(x => x.lvl === 'err' && x.msg.includes('4 ayrı ders bloğu')), 'HARD tc_day açık gün yetmediğinde err üretmeli');
  tcDay.level = 'HIGH';
  assert.ok(!EP.precheck(S).some(x => x.lvl === 'err' && x.msg.includes('4 ayrı ders bloğu')), 'HIGH tc_day açık gün yetmediğinde err üretmemeli');
  assert.ok(EP.precheck(S).some(x => x.lvl === 'info' && x.msg.includes('4 bloğu var')), 'HIGH tc_day açık gün yetmediğinde bilgilendirme üretmeli');
});




test('EP.analyzeRuleCompliance dağıtım sonrası kural uyumunu (tc_day, tc_gap, lunch, diff, mecburi istisna) doğru sayar', () => {
  const EP = loadUiNamespace();
  const mk = () => {
    const S = EP.blank();
    S.school.D = 5; S.school.P = 6; S.school.lunchAfter = 3;
    S.teachers.push({ id: 'tA', name: 'Ali Öğr', branch: 'Matematik', dmax: 6, wmax: 30, av: {} });
    S.teachers.push({ id: 'tB', name: 'Bek Öğr', branch: 'Türkçe', dmax: 6, wmax: 30, av: {} });
    S.classes.push({ id: 'c1', name: '9/A', grade: 9, closed: [] });
    S.subjects.MAT = ['Matematik', 'MAT', 'Matematik'];
    S.subjects.FEN = ['Fen', 'FEN', 'Matematik'];
    S.subjects.TUR = ['Türkçe', 'TÜR', 'Türkçe'];
    S.cards.push({ id: 'k1', classId: 'c1', subj: 'MAT', hours: 2, pattern: '1+1', teacherId: 'tA', kind: 'zorunlu', bmode: 'fixed', bpats: ['1+1'] });
    S.cards.push({ id: 'k2', classId: 'c1', subj: 'FEN', hours: 1, pattern: '1', teacherId: 'tA', kind: 'zorunlu' });
    S.cards.push({ id: 'k3', classId: 'c1', subj: 'TUR', hours: 2, pattern: '2', teacherId: 'tB', kind: 'zorunlu' });
    S.place = {
      'k1:0': { d: 0, p: 0, lock: false }, 'k1:1': { d: 1, p: 0, lock: false },
      'k2:0': { d: 0, p: 1, lock: false }, 'k3:0': { d: 2, p: 2, lock: false }
    };
    return S;
  };
  const S = mk();
  assert.equal(EP.analyzeRuleCompliance(EP.blank()).hasSchedule, false);
  const R = EP.analyzeRuleCompliance(S);
  const g = k => R.rules.find(r => r.key === k);
  assert.equal(R.hasSchedule, true);
  assert.equal(R.placedBlocks, 4);
  assert.equal(g('core').satisfied, 4);
  assert.equal(g('core').status, 'ok');
  assert.equal(g('placed').pct, 100);
  assert.equal(g('diff').checked, 1); assert.equal(g('diff').satisfied, 1);
  assert.equal(g('tc_day').checked, 1); assert.equal(g('tc_day').satisfied, 0); assert.equal(g('tc_day').forced, 0); assert.equal(g('tc_day').status, 'warn');
  assert.ok(g('tc_day').items[0].text.includes('Ali Öğr') && g('tc_day').items[0].teacherId === 'tA');
  assert.equal(g('tc_gap').checked, 1); assert.equal(g('tc_gap').satisfied, 0); assert.equal(g('tc_gap').status, 'warn');
  assert.equal(g('lunch').checked, 1); assert.equal(g('lunch').satisfied, 0); assert.equal(g('lunch').status, 'warn');
  assert.equal(g('tlimits').status, 'ok');
  assert.equal(R.hardPassed, R.hardTotal);
  assert.ok(R.overallPct < 100 && R.overallPct > 0);
  assert.ok(R.flexCount >= 3);

  // Ali Çar/Per/Cum tamamen kapalı: 3 blok / 2 ortak açık gün -> 1 tekrar mecburi, skor düşmez
  const S2 = mk();
  for (const d of [2, 3, 4]) for (let p = 0; p < 6; p++) S2.teachers[0].av[d + '-' + p] = 1;
  S2.place['k2:0'] = { d: 0, p: 2, lock: false };
  const R2 = EP.analyzeRuleCompliance(S2);
  const tc = R2.rules.find(r => r.key === 'tc_day');
  assert.equal(tc.forced, 1); assert.equal(tc.status, 'ok');
  assert.ok(tc.items[0].forced);
  assert.equal(R2.rules.find(r => r.key === 'tc_gap').status, 'ok');

  // Kural kapalı ise 'off'
  S2.rules.find(r => r.type === 'lunch').on = false;
  assert.equal(EP.analyzeRuleCompliance(S2).rules.find(r => r.key === 'lunch').status, 'off');

  // UI kartları üretilebilir ve Türkçe karakterler bozulmamış olmalı
  const ops = EP.createUiOps({ $: () => null, esc: s => String(s), uid: () => 'x', GUN: ['Pzt', 'Sal', 'Çar', 'Per', 'Cum'], GK: [], get S() { return S; }, H: (a) => a });
  const mini = ops.ruleComplianceCardHtml(false), full = ops.ruleComplianceCardHtml(true);
  assert.ok(mini.includes('goCompliance') && mini.includes('Dağıtım Kural ve Kısıt Uyum Özeti') && mini.includes('Detaylı Kural Uyum Raporunu Aç →'));
  assert.ok(full.includes('ruleCompliance') && full.includes('openTeacherTT') && full.includes('Aynı Sınıfa Günde Tek Giriş') && full.includes('Zorunlu kısıtlar'));

  // Yazdırılabilir / PDF Kalite ve Kural Uyum Raporu (docsFor 'kq') üretilebilmeli
  const kqDoc = EP.docsFor(S, 'kq', '', { watermark: false });
  assert.ok(kqDoc.includes('KURAL VE KISIT UYUM ANALİZİ') && kqDoc.includes('Genel Kural Uyum Skoru'), 'Kalite Raporu PDF belgesi Kural Uyum Analizini içermeli');

  // Ana dersleri sabah/öğle öncesine önceliklendirme (heavy_morning) ve ikili öğretim devre uyumu kontrolü
  assert.ok(S.rules.some(r => r.type === 'heavy_morning' && r.on && r.level === 'PREFERENCE'), 'heavy_morning varsayılan PREFERENCE olarak açık gelmeli');
  assert.ok(R.rules.some(r => r.key === 'heavy_morning'), 'analyzeRuleCompliance heavy_morning satırı üretmeli');

  // Tüm UI dosyalarında UTF-8 mojibake ve BOM bulunmadığını doğrula
  const mojibakeRe = /\u00c3[\u0080-\u00bf\u0152\u0153\u0178\u2013\u2014\u2018-\u2022]|\u00c4[\u0080-\u00bf\u0178\u017e\u2018-\u2022]|\u00c5[\u0080-\u00bf\u0178\u017e]|\u00e2[\u0080-\u00bf\u2010-\u203a\u2122]|\u00c2\u00b7/;
  for (const fn of fs.readdirSync(uiDir).filter(f => /\.(js|css|html)$/i.test(f))) {
    const buf = fs.readFileSync(path.join(uiDir, fn));
    assert.ok(!(buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF), `${fn} dosyasında UTF-8 BOM olmamalı`);
    const txt = buf.toString('utf8');
    const bad = txt.match(mojibakeRe);
    assert.equal(bad, null, `${fn} dosyasında bozuk Türkçe karakter (mojibake) bulundu: ${bad ? bad[0] : ''}`);
  }
});

test('Kayıtlı dağıtım (capturePlanSnapshotCfg / applyPlanSnapshotCfg + SqliteProjectStore) tüm öğretmen, müsaitlik, ders, blok, görevlendirme ve kurallarıyla saklanıp geri yüklenir', async () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.D = 5; S.school.P = 7;
  S.teachers = [
    { id: 't1', name: 'Ayşe Matematik', branch: 'Matematik', dmax: 7, wmax: 30, wantFreeDays: 1, av: { '4-0': 1 } },
    { id: 't2', name: 'Burak Türkçe', branch: 'Türkçe', dmax: 7, wmax: 30, wantFreeDays: 0, av: {} }
  ];
  S.classes = [{ id: 'c1', name: '6/A', grade: 6, closed: [] }];
  S.subjects = { MAT: ['Matematik', 'MAT', 'Matematik'], TUR: ['Türkçe', 'TÜR', 'Türkçe'] };
  S.blkMode = 'fixed';
  S.blk = { 'Matematik|4': { mode: 'fixed', pats: ['2+2'] } };
  S.cards = [
    { id: 'k1', classId: 'c1', subj: 'MAT', hours: 4, pattern: '2+2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'k2', classId: 'c1', subj: 'TUR', hours: 2, pattern: '2', teacherId: 't2', kind: 'zorunlu' }
  ];
  S.rules.find(r => r.type === 'tc_day').level = 'HARD';
  S.rules.push({ id: 'rf1', type: 'forbid', on: true, level: 'HARD', a: 'MAT', periods: [6] });
  S.place = {
    'k1:0': { d: 0, p: 0, lock: true },
    'k1:1': { d: 2, p: 0, lock: false },
    'k2:0': { d: 1, p: 2, lock: false }
  };
  S.last = { status: 'ok', ms: 420, qualityScore: 98.5, note: 'Tamamlandı' };

  const saved1 = {
    id: 'sp_1',
    name: '1. Program (2+2 Sabit)',
    note: 'Ayşe Cuma 1 kapalı',
    savedAt: new Date().toISOString(),
    placed: 3,
    total: 3,
    locked: 1,
    place: JSON.parse(JSON.stringify(S.place)),
    cardPatterns: { k1: '2+2', k2: '2' },
    cfg: EP.capturePlanSnapshotCfg(S),
    last: JSON.parse(JSON.stringify(S.last))
  };

  // Şimdi tamamen farklı özelliklerle 2. bir program oluştur (öğretmenler, müsaitlik, bloklar, görevlendirmeler, kurallar değişsin)
  S.teachers = [
    { id: 't1', name: 'Ayşe Matematik', branch: 'Matematik', dmax: 5, wmax: 25, wantFreeDays: 2, av: { '0-0': 1, '0-1': 1 } },
    { id: 't3', name: 'Cem Fen', branch: 'Fen Bilimleri', dmax: 7, wmax: 30, wantFreeDays: 0, av: {} }
  ];
  S.subjects.FEN = ['Fen Bilimleri', 'FEN', 'Fen Bilimleri'];
  S.blkMode = 'auto';
  S.blk = { 'Matematik|4': { mode: 'auto', pats: ['2+1+1', '2+2'] } };
  S.cards = [
    { id: 'k1', classId: 'c1', subj: 'MAT', hours: 4, pattern: '2+1+1', teacherId: 't1', kind: 'zorunlu' },
    { id: 'k3', classId: 'c1', subj: 'FEN', hours: 2, pattern: '1+1', teacherId: 't3', kind: 'zorunlu' }
  ];
  S.rules = S.rules.filter(r => r.id !== 'rf1');
  S.rules.find(r => r.type === 'tc_day').level = 'PREFERENCE';
  S.place = {
    'k1:0': { d: 1, p: 0, lock: false },
    'k1:1': { d: 2, p: 1, lock: false },
    'k1:2': { d: 3, p: 1, lock: false },
    'k3:0': { d: 0, p: 2, lock: false },
    'k3:1': { d: 4, p: 2, lock: false }
  };

  const saved2 = {
    id: 'sp_2',
    name: '2. Program (Fen + Esnek Blok)',
    note: 'Pazartesi kapalı',
    savedAt: new Date().toISOString(),
    placed: 5,
    total: 5,
    locked: 0,
    place: JSON.parse(JSON.stringify(S.place)),
    cardPatterns: { k1: '2+1+1', k3: '1+1' },
    cfg: EP.capturePlanSnapshotCfg(S),
    last: { status: 'ok', ms: 510, qualityScore: 96.2, note: 'Tamamlandı' }
  };

  // SQLite / JSON proje deposu üzerinden tam kayıt roundtrip kontrolü
  const { SqliteProjectStore } = await import('../../apps/desktop-electron/src/sqlite-store.js');
  const os = await import('node:os');
  const tmpDb = path.join(os.default.tmpdir(), `ep-sp-test-${Date.now()}.db`);
  const store = new SqliteProjectStore(tmpDb);
  store.saveSavedPlan('proj1', saved1);
  store.saveSavedPlan('proj1', saved2);
  const loadedPlans = store.listSavedPlans('proj1');
  const fromDb1 = loadedPlans.find(p => p.id === 'sp_1');
  const fromDb2 = loadedPlans.find(p => p.id === 'sp_2');
  assert.ok(fromDb1 && fromDb1.cfg && fromDb2 && fromDb2.cfg, 'SQLite deposu cfg nesnesini eksiksiz saklamalı');

  // 1. Programı geri çağır -> tüm öğretmenler, müsaitlik, dersler/bloklar, görevlendirmeler, kurallar ve 3/3 yerleşim geri gelmeli!
  const res1 = EP.applyPlanSnapshotCfg(S, fromDb1);
  assert.equal(res1.restoredFullCfg, true);
  assert.equal(res1.evicted.length, 0, 'Kendi müsaitliğiyle geri yüklendiği için hiçbir ders silinmemeli');
  assert.equal(S.teachers.length, 2);
  assert.equal(S.teachers[1].id, 't2');
  assert.equal(S.teachers[0].av['0-0'], undefined, 'Sonradan kapatılan Pazartesi saati 1. programda açık olmalı');
  assert.equal(S.teachers[0].av['4-0'], 1);
  assert.equal(S.blkMode, 'fixed');
  assert.equal(S.cards.length, 2);
  assert.equal(S.cards[0].pattern, '2+2');
  assert.equal(S.cards[1].subj, 'TUR');
  assert.equal(S.rules.find(r => r.type === 'tc_day').level, 'HARD');
  assert.ok(S.rules.some(r => r.id === 'rf1' && r.type === 'forbid'));
  assert.equal(Object.keys(S.place).length, 3);
  assert.equal(EP.occ(S).un.length, 0);

  // 2. Programı geri çağır -> 2. programın tüm özellikleri geri gelmeli!
  const res2 = EP.applyPlanSnapshotCfg(S, fromDb2);
  assert.equal(res2.evicted.length, 0);
  assert.equal(S.teachers[1].id, 't3');
  assert.equal(S.teachers[0].av['0-0'], 1);
  assert.equal(S.blkMode, 'auto');
  assert.equal(S.cards[0].pattern, '2+1+1');
  assert.equal(S.cards[1].subj, 'FEN');
  assert.equal(S.rules.find(r => r.type === 'tc_day').level, 'PREFERENCE');
  assert.ok(!S.rules.some(r => r.id === 'rf1'));
  assert.equal(Object.keys(S.place).length, 5);
  assert.equal(EP.occ(S).un.length, 0);

  // İki farklı yapılandırmalı kayıtlı program yan yana karşılaştırılabilmeli
  const diff = EP.diffSchedules(S, fromDb1, fromDb2);
  assert.equal(diff.cmp.a.total, 3);
  assert.equal(diff.cmp.b.total, 5);
  assert.ok(diff.blockMoves.length > 0);
});

test('Dağıtımdan sonra Öğretmenler (veya Sınıflar/Derslikler) menüsünden gün/saat kapatıldığında o saatteki dersler dağıtılamayan derslere (occ.un) düşer', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.D = 5; S.school.P = 6;
  S.teachers = [
    { id: 't1', name: 'Ali Öğr', branch: 'Matematik', dmax: 6, wmax: 30, av: {} },
    { id: 't2', name: 'Veli Eş Öğr', branch: 'Bilişim', dmax: 6, wmax: 30, av: {} }
  ];
  S.classes = [{ id: 'c1', name: '7/A', grade: 7, closed: [] }];
  S.rooms = [{ id: 'rLab', name: 'BT Lab', type: 'lab_computer', buildingId: S.buildings[0].id, capacity: 35, closed: [] }];
  S.subjects = {
    MAT: ['Matematik', 'MAT', 'Matematik'],
    BIL: ['Bilişim', 'BİL', 'Bilişim']
  };
  S.cards = [
    { id: 'kMat', classId: 'c1', subj: 'MAT', hours: 3, pattern: '2+1', teacherId: 't1', kind: 'zorunlu', bmode: 'fixed', bpats: ['2+1'] },
    { id: 'kBil', classId: 'c1', subj: 'BIL', hours: 2, pattern: '1+1', teacherId: 't1', coTeacherId: 't2', roomId: 'rLab', kind: 'zorunlu', bmode: 'fixed', bpats: ['1+1'] }
  ];
  // kMat:0 -> Pzt 1-2. ders (2 saatlik blok), kMat:1 -> Salı 3. ders, kBil:0 -> Çar 2. ders, kBil:1 -> Per 1. ders
  S.place = {
    'kMat:0': { d: 0, p: 0, lock: false },
    'kMat:1': { d: 1, p: 2, lock: false },
    'kBil:0': { d: 2, p: 1, lock: false },
    'kBil:1': { d: 3, p: 0, lock: false, roomId: 'rLab' }
  };
  assert.equal(EP.occ(S).un.length, 0, 'Başlangıçta tüm 4 blok yerleşmiş olmalı');

  // 1) Öğretmen t1 için Salı 3. ders (1-2) kapatıldığında kMat:1 dağıtılamayanlara düşmeli
  S.teachers[0].av['1-2'] = 1;
  const ev1 = EP.evictClosedPlacements(S);
  assert.equal(ev1.length, 1);
  assert.equal(ev1[0].bid, 'kMat:1');
  assert.equal(S.place['kMat:1'], undefined);
  assert.equal(EP.occ(S).un.length, 1, 'Kapatılan saatteki ders occ(S).un (dağıtılamayan dersler) listesine düşmeli');

  // 2) Öğretmen t1 için Pazartesi 2. ders (0-1) kapatıldığında, 0-0..0-1 aralığını kaplayan 2 saatlik kMat:0 bloğu da düşmeli
  S.teachers[0].av['0-1'] = 1;
  const ev2 = EP.evictClosedPlacements(S);
  assert.equal(ev2.length, 1);
  assert.equal(ev2[0].bid, 'kMat:0');
  assert.equal(EP.occ(S).un.length, 2);

  // 3) 2. eş öğretmen (coTeacherId = t2) Çarşamba 2. ders (2-1) kapattığında kBil:0 düşmeli
  S.teachers[1].av['2-1'] = 1;
  const ev3 = EP.evictClosedPlacements(S);
  assert.equal(ev3.length, 1);
  assert.equal(ev3[0].bid, 'kBil:0');
  assert.equal(EP.occ(S).un.length, 3);

  // 4) Derslik (rLab) Perşembe 1. ders (3-0) kapandığında kilitli kBil:1 hem lockedInClosed ile tespit edilmeli hem de silindiğinde tümü dağıtılamayanlara düşmeli
  S.place['kBil:1'].lock = true;
  S.rooms[0].closed = ['3-0'];
  const lkRoom = EP.lockedInClosed(S, 'room', 'rLab');
  assert.equal(lkRoom.length, 1);
  assert.equal(lkRoom[0].k, 'kBil:1');
  const ev4 = EP.evictClosedPlacements(S);
  assert.equal(ev4.length, 1);
  assert.equal(EP.occ(S).un.length, 4);
});

test('Bir öğretmen bir sınıfa günde en fazla X saat (tc_max_h) kuralı: X değeri ayarlanabilir, v3 dönüşümü, CORE doğrulaması ve Detaylı Kural Uyum Raporu', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.D = 5; S.school.P = 7;

  // 1) Varsayılan kural kontrolü ve X değerinin değiştirilmesi
  const rMax = S.rules.find(r => r.type === 'tc_max_h');
  assert.ok(rMax && rMax.on && rMax.level === 'HIGH' && rMax.max === 2, 'blank() içinde tc_max_h varsayılan X=2 ve HIGH olarak gelmeli');

  rMax.max = 3;
  rMax.level = 'HARD';
  const v3 = EP.stateToV3Project(S);
  const cV3 = v3.constraints.find(c => c.type === 'teacher_class_daily_max_hours');
  assert.ok(cV3 && cV3.level === 'HARD' && cV3.params.maxHours === 3, 'stateToV3Project maxHours=3 taşımalı');

  // Saf v3 JSON üzerinden geri dönüşüm (uiFullState olmadan)
  const v3Bare = JSON.parse(JSON.stringify(v3));
  delete v3Bare.meta;
  const round = EP.v3ToState(v3Bare);
  const rRound = round.rules.find(r => r.type === 'tc_max_h');
  assert.ok(rRound && rRound.level === 'HARD' && rRound.max === 3, 'v3ToState maxHours=3 değerini eksiksiz geri yüklemeli');

  // 2) EP.CORE ve teacherMinDistinctDays kontrolü (X = 2, HARD)
  rMax.max = 2;
  rMax.level = 'HARD';
  S.teachers = [{ id: 't1', name: 'Zeynep Öğr', branch: 'Matematik', dmax: 7, wmax: 35, av: {} }];
  S.classes = [{ id: 'c1', name: '8/A', grade: 8, closed: [] }];
  S.subjects = {
    MAT: ['Matematik', 'MAT', 'Matematik'],
    SECM: ['Matematik Uygulamaları', 'MUY', 'Matematik'],
    REH: ['Rehberlik', 'REH', 'Rehberlik']
  };
  // Toplam 2 + 2 + 1 = 5 saat -> X=2 HARD ile en az ceil(5/2) = 3 ayrı gün gerekir!
  S.cards = [
    { id: 'k1', classId: 'c1', subj: 'MAT', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'k2', classId: 'c1', subj: 'SECM', hours: 2, pattern: '2', teacherId: 't1', kind: 'secmeli' },
    { id: 'k3', classId: 'c1', subj: 'REH', hours: 1, pattern: '1', teacherId: 't1', kind: 'zorunlu' }
  ];
  assert.equal(EP.teacherMinDistinctDays(S, S.teachers[0]), 3, '5 saat / günde en fazla 2 saat => en az 3 gün gerekli');

  // Aynı güne 2 + 1 = 3 saat konduğunda HARD modda placedCore bunu bad olarak yakalamalı
  S.place = {
    'k1:0': { d: 0, p: 0, lock: false },
    'k3:0': { d: 0, p: 3, lock: false },
    'k2:0': { d: 1, p: 0, lock: false }
  };
  assert.equal(EP.placedCore(S).bad.length, 1, 'X=2 HARD iken aynı günde 2+1=3 saat placedCore tarafından reddedilmeli');

  // X = 3 yapıldığında aynı günde 2 + 1 = 3 saat geçerli olmalı
  rMax.max = 3;
  assert.equal(EP.placedCore(S).bad.length, 0, 'X=3 HARD iken aynı günde 2+1=3 saat geçerli olmalı');

  // 3) Detaylı Kural Uyum Raporu (EP.analyzeRuleCompliance + ruleComplianceCardHtml + PDF Kalite Raporu)
  rMax.max = 2;
  rMax.level = 'HIGH'; // Esnek modda 3 saatlik gün raporda "esnetildi" olarak görünmeli
  const R1 = EP.analyzeRuleCompliance(S);
  const row1 = R1.rules.find(r => r.key === 'tc_max_h');
  assert.ok(row1, 'analyzeRuleCompliance tc_max_h satırı içermeli');
  assert.ok(row1.title.includes('En Fazla 2 Saat'), `Başlık X değerini göstermeli: ${row1.title}`);
  assert.equal(row1.checked, 1);
  assert.equal(row1.satisfied, 0);
  assert.equal(row1.forced, 0);
  assert.equal(row1.status, 'warn');
  assert.ok(row1.items[0].text.includes('Zeynep Öğr → 8/A') && row1.items[0].text.includes('3 saat') && row1.items[0].text.includes('en fazla 2 saat'));

  // Eğer öğretmenin 3 günü kapalıysa (yalnızca 2 ortak açık gün -> 2*2=4 < 5 saat), 1 saatlik aşım "mecburi" sayılmalı!
  for (const d of [2, 3, 4]) for (let p = 0; p < 7; p++) S.teachers[0].av[`${d}-${p}`] = 1;
  const RForced = EP.analyzeRuleCompliance(S);
  const rowForced = RForced.rules.find(r => r.key === 'tc_max_h');
  assert.equal(rowForced.forced, 1, 'Kapalı günler nedeniyle kaçınılmaz aşım mecburi sayılmalı');
  assert.equal(rowForced.status, 'ok');

  // Açık günleri geri açıp k3:0'ı ayrı güne taşıdığımızda (günlük [2, 2, 1] <= 2) %100 tam uyum olmalı
  S.teachers[0].av = {};
  S.place['k3:0'] = { d: 2, p: 1, lock: false };
  const ROk = EP.analyzeRuleCompliance(S);
  const rowOk = ROk.rules.find(r => r.key === 'tc_max_h');
  assert.equal(rowOk.satisfied, 1);
  assert.equal(rowOk.pct, 100);
  assert.equal(rowOk.status, 'ok');

  // UI HTML kartında ve PDF raporunda görünürlük doğrulaması
  const ops = EP.createUiOps({ $: () => null, esc: s => String(s), uid: () => 'x', GUN: ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma'], GK: [], get S() { return S; }, H: a => a });
  const fullHtml = ops.ruleComplianceCardHtml(true);
  assert.ok(fullHtml.includes('Bir Öğretmenin Bir Sınıfta Günlük Azami Ders Saati (En Fazla 2 Saat)'));
  const pdfHtml = EP.docsFor(S, 'kq', '', { watermark: false });
  assert.ok(pdfHtml.includes('Bir Öğretmenin Bir Sınıfta Günlük Azami Ders Saati (En Fazla 2 Saat)'));
});

test('5. Ders Görevlendirmeleri: calculateFreeDayPlan ve transferSelectedFreeDays okul, sınıf ve öğretmen yüklerine göre boş gün hesaplar, seçer ve aktarır', () => {
  const EP = loadUiNamespace();
  const S = EP.blank();
  S.school.D = 5;
  S.school.P = 7;
  S.classes = [
    { id: 'c5a', name: '5/A', grade: 5, closed: [] },
    { id: 'c6a', name: '6/A', grade: 6, closed: [] }
  ];
  S.teachers = [
    { id: 't_light', name: 'Az Yüklü Öğr', branch: 'Görsel Sanatlar', dmax: 7, wmax: 30, av: {} },
    { id: 't_med', name: 'Orta Yüklü Öğr', branch: 'Fen Bilimleri', dmax: 7, wmax: 30, av: {} },
    { id: 't_full', name: 'Tam Dolu Öğr', branch: 'Matematik', dmax: 7, wmax: 35, av: {} }
  ];
  S.subjects = {
    GOR: ['Görsel Sanatlar', 'GÖR', 'Görsel Sanatlar'],
    FEN: ['Fen Bilimleri', 'FEN', 'Fen Bilimleri'],
    MAT: ['Matematik', 'MAT', 'Matematik']
  };
  S.cards = [
    // Az yüklü öğretmen: 2 şubede toplam 4 saat (1+1 değil, iki ayrı şubede 2+2 -> en az 1 gün bile yeter, maks 4 boş gün!)
    { id: 'k1', classId: 'c5a', subj: 'GOR', hours: 2, pattern: '2', teacherId: 't_light', kind: 'zorunlu' },
    { id: 'k2', classId: 'c6a', subj: 'GOR', hours: 2, pattern: '2', teacherId: 't_light', kind: 'zorunlu' },
    // Orta yüklü öğretmen: 2 şubede 2+2 = 4'er saatten toplam 8 saat (Farklı gün HARD nedeniyle her şubede en az 2 ayrı gün -> minWorkDays >= 2, maks <= 3 boş gün)
    { id: 'k3', classId: 'c5a', subj: 'FEN', hours: 4, pattern: '2+2', teacherId: 't_med', kind: 'zorunlu' },
    { id: 'k4', classId: 'c6a', subj: 'FEN', hours: 4, pattern: '2+2', teacherId: 't_med', kind: 'zorunlu' },
    // Tam dolu öğretmen: 5 ayrı güne yayılan 2+2+2+2+1 (5 blok, Farklı gün HARD -> 5 gün gerekli -> 0 boş gün!)
    { id: 'k5', classId: 'c5a', subj: 'MAT', hours: 9, pattern: '2+2+2+2+1', teacherId: 't_full', kind: 'zorunlu' }
  ];

  const plan = EP.calculateFreeDayPlan(S);
  assert.equal(plan.schoolSummary.classCount, 2);
  assert.equal(plan.schoolSummary.totalClassAssignedHours, 21);
  assert.equal(plan.schoolSummary.teacherCount, 3);
  assert.equal(plan.schoolSummary.eligibleTeacherCount, 2, 't_light ve t_med boş gün alabilmeli, t_full 0 olmalı');

  const rLight = plan.rows.find(r => r.teacherId === 't_light');
  const rMed = plan.rows.find(r => r.teacherId === 't_med');
  const rFull = plan.rows.find(r => r.teacherId === 't_full');

  assert.equal(rLight.classCount, 2);
  assert.equal(rLight.teacherMaxFree, 4, '4 saat (2+2 ayrı sınıflarda) dmax=7 ile 1 güne sığar -> en fazla 4 boş gün');
  assert.ok(rMed.teacherMaxFree <= 3 && rMed.teacherMaxFree >= 2, `2+2 blok kuralıyla en az 2 gün çalışmalı -> tavan 3 boş gün (bulunan=${rMed.teacherMaxFree})`);
  assert.equal(rFull.teacherMaxFree, 0, '5 ayrı blok + Farklı gün HARD ile 0 boş gün olmalı');
  assert.equal(rFull.eligible, false);

  // 1) Esnek çözücü hedefi olarak seçmeli aktarma (t_light -> 2 boş gün, t_med -> 1 boş gün)
  const trSolver = EP.transferSelectedFreeDays(S, [
    { teacherId: 't_light', count: 2, mode: 'solver' },
    { teacherId: 't_med', count: 1, mode: 'solver' }
  ], 'solver');
  assert.equal(trSolver.solverTargetsCount, 2);
  assert.equal(S.teachers.find(t => t.id === 't_light').wantFreeDays, 2);
  assert.equal(S.teachers.find(t => t.id === 't_med').wantFreeDays, 1);
  assert.equal(S.ui.autoFreeDays, true);

  // 2) Sabit gün kapatarak müsaitliğe aktarma + kapatılan gündeki yerleşik dersin boşa düşmesi
  S.place = { 'k1:0': { d: 4, p: 0, lock: false } }; // Cuma 1. saate ders koy
  const trClose = EP.transferSelectedFreeDays(S, [
    { teacherId: 't_light', count: 1, mode: 'day:4' }
  ], 'respect_row');
  assert.equal(trClose.closedDaysCount, 1);
  assert.equal(S.teachers.find(t => t.id === 't_light').av['4-0'], 1, 'Cuma günü müsaitlikte kapatılmalı');
  assert.equal(trClose.evictedCount, 1, 'Kapatılan Cuma günündeki ders otomatik olarak boşa alınmalı');
  assert.equal(S.place['k1:0'], undefined);
});
