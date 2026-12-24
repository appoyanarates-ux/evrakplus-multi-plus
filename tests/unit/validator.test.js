import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBlankProject,
  createConstraint,
  buildSolverInput,
  SolverStatus,
  ConstraintLevel,
  RoomType
} from '../../packages/core-schema/src/index.js';
import {
  validateSchedule,
  evaluateSolution,
  compareEvaluations,
  runPrecheck
} from '../../packages/validator/src/index.js';

function makeSampleProject() {
  const p = createBlankProject({ school: { name: 'Test Ortaokulu', daysPerWeek: 5, periodsPerDay: 6 } });
  const b1 = p.buildings[0];
  const b2 = { id: 'b2', revision: 1, updatedAt: '', deletedAt: null, name: 'Ek Bina', code: 'B2', transitionPeriods: { [b1.id]: 1 } };
  b1.transitionPeriods = { b2: 1 };
  p.buildings.push(b2);

  p.rooms.push(
    { id: 'r1', revision: 1, updatedAt: '', deletedAt: null, name: 'Derslik 101', type: RoomType.CLASSROOM, buildingId: b1.id, capacity: 35, closed: [] },
    { id: 'r2', revision: 1, updatedAt: '', deletedAt: null, name: 'Fen Lab', type: RoomType.LAB_SCIENCE, buildingId: b2.id, capacity: 30, closed: [] }
  );
  p.teachers.push(
    { id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Matematikçi', branch: 'Matematik', dmin: 0, dmax: 5, wmin: 0, wmax: 25, cmax: 3, maxDailyGaps: 1, maxWeeklyGaps: 3, maxDailyBuildingChanges: 1, maxWeeklyBuildingChanges: 3, preferredDays: [], avoidDays: [], av: { '0-0': 1, '1-0': 2 }, extra: [] },
    { id: 't2', revision: 1, updatedAt: '', deletedAt: null, name: 'Fenci', branch: 'Fen Bilimleri', dmin: 0, dmax: 5, wmin: 0, wmax: 25, cmax: 3, maxDailyGaps: null, maxWeeklyGaps: null, maxDailyBuildingChanges: null, maxWeeklyBuildingChanges: null, preferredDays: [], avoidDays: [], av: {}, extra: [] }
  );
  p.classes.push(
    { id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '5/A', grade: 5, shift: 'full', studentCount: 30, homeRoomId: 'r1', dmin: 0, dmax: 6, maxDailyGaps: 0, maxWeeklyGaps: 0, closed: ['4-5'], rehber: 't1', studentGroups: [] },
    { id: 'c2', revision: 1, updatedAt: '', deletedAt: null, name: '5/B', grade: 5, shift: 'full', studentCount: 30, homeRoomId: 'r1', dmin: 0, dmax: 6, maxDailyGaps: 0, maxWeeklyGaps: 0, closed: [], rehber: 't2', studentGroups: [] }
  );
  p.subjects = {
    MAT: { key: 'MAT', name: 'Matematik', short: 'MAT', branch: 'Matematik', requiredRoomType: null, forbidAcrossLunch: true },
    FEN: { key: 'FEN', name: 'Fen Bilimleri', short: 'FEN', branch: 'Fen Bilimleri', requiredRoomType: RoomType.LAB_SCIENCE, forbidAcrossLunch: true }
  };
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 4, pattern: '2+2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'FEN', hours: 2, pattern: '2', teacherId: 't2', requiredRoomType: RoomType.LAB_SCIENCE, kind: 'zorunlu' }
  );
  return p;
}

test('Geçerli çizelge doğrulamadan geçmeli ve 100 üzerinden yüksek puan almalı', () => {
  const p = makeSampleProject();
  const input = buildSolverInput(p);
  const placements = {
    'a1:0': { day: 0, period: 1, roomId: 'r1' },
    'a1:1': { day: 2, period: 0, roomId: 'r1' },
    'a2:0': { day: 0, period: 3, roomId: 'r2' }
  };

  const ev = evaluateSolution(input, placements, SolverStatus.OPTIMAL);
  assert.equal(ev.validation.isValid, true);
  assert.equal(ev.validation.verifiedStatus, SolverStatus.OPTIMAL);
  assert.equal(ev.validation.metrics.hardViolationCount, 0);
  assert.equal(ev.rankTier, 2);
  assert.ok(ev.qualityScore >= 95, `Beklenen >= 95, gelen: ${ev.qualityScore}`);
});

test('Motor OPTIMAL iddia etse bile öğretmen/sınıf/derslik çakışması reddedilmeli ve geçerli çözümün gerisinde kalmalı', () => {
  const p = makeSampleProject();
  const input = buildSolverInput(p);

  // Çakışmalı (a1:0 ve a2:0 aynı sınıfta aynı saatte)
  const invalidPlacements = {
    'a1:0': { day: 0, period: 1, roomId: 'r1' },
    'a1:1': { day: 2, period: 0, roomId: 'r1' },
    'a2:0': { day: 0, period: 1, roomId: 'r2' }
  };
  const badEv = evaluateSolution(input, invalidPlacements, SolverStatus.OPTIMAL);
  assert.equal(badEv.validation.isValid, false);
  assert.equal(badEv.validation.verifiedStatus, SolverStatus.ERROR);
  assert.equal(badEv.qualityScore, 0);
  assert.equal(badEv.rankTier, 0);
  assert.ok(badEv.validation.hardViolations.some(v => v.code === 'CLASS_CONFLICT'));

  // Geçerli ama tercihen boş saat ihlalli (düşük kaliteli) çözüm yine de geçersizden üstün olmalı
  const lowQualityValid = {
    'a1:0': { day: 1, period: 0, roomId: 'r1' }, // 1-0 tercihen boş ihlali
    'a1:1': { day: 2, period: 0, roomId: 'r1' },
    'a2:0': { day: 3, period: 0, roomId: 'r2' }
  };
  const goodEv = evaluateSolution(input, lowQualityValid, SolverStatus.FEASIBLE);
  assert.equal(goodEv.validation.isValid, true);
  assert.ok(compareEvaluations(goodEv, badEv) > 0, 'Geçerli çözüm her zaman geçersizden üstün olmalıdır');
});

test('Kapalı saat, kilitli ders bozulması ve bina geçiş süresi ihlalleri yakalanmalı', () => {
  const p = makeSampleProject();
  // a1:0'ı kilitle
  p.placements['a1:0'] = { day: 0, period: 1, roomId: 'r1', lock: true };
  // t1'e ikinci derste b2'de ders ver (bina geçiş süresi 1 saat, ama ardışık saatte koyacağız)
  p.assignments[1].teacherId = 't1';
  const input = buildSolverInput(p);

  const placements = {
    'a1:0': { day: 0, period: 0, roomId: 'r1' }, // hem kapalı (0-0) hem kilit bozuldu (0-1 idi)
    'a1:1': { day: 2, period: 0, roomId: 'r1' },
    'a2:0': { day: 0, period: 2, roomId: 'r2' }  // b1(0-0,0-1) -> b2(0-2): 0 boşluk < gereken 1
  };
  const val = validateSchedule(input, placements, SolverStatus.FEASIBLE);
  assert.equal(val.isValid, false);
  const codes = new Set(val.hardViolations.map(v => v.code));
  assert.ok(codes.has('TEACHER_CLOSED'));
  assert.ok(codes.has('LOCKED_VIOLATION'));
  assert.ok(codes.has('BUILDING_TRANSITION'));
});

test('Farklı alt öğrenci grupları aynı sınıfta paralel ders alabilmeli', () => {
  const p = createBlankProject({ school: { daysPerWeek: 5, periodsPerDay: 6 } });
  p.teachers.push(
    { id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'İngilizceci', branch: 'İngilizce', dmax: 6, wmax: 30, cmax: 0, av: {} },
    { id: 't2', revision: 1, updatedAt: '', deletedAt: null, name: 'Almancacı', branch: 'Almanca', dmax: 6, wmax: 30, cmax: 0, av: {} }
  );
  p.classes.push({ id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '9/A', grade: 9, dmax: 6, closed: [], studentGroups: [{ id: 'g1', name: 'Grup 1' }, { id: 'g2', name: 'Grup 2' }] });
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', studentGroupId: 'g1', parallelGroupId: 'pg1', subjectKey: 'ING', hours: 2, pattern: '2', teacherId: 't1', kind: 'secmeli' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', studentGroupId: 'g2', parallelGroupId: 'pg1', subjectKey: 'ALM', hours: 2, pattern: '2', teacherId: 't2', kind: 'secmeli' }
  );
  const input = buildSolverInput(p);

  // Aynı saatte paralel yerleşim -> GEÇERLİ
  const ok = validateSchedule(input, {
    'a1:0': { day: 0, period: 0 },
    'a2:0': { day: 0, period: 0 }
  });
  assert.equal(ok.isValid, true);

  // Farklı saatte yerleşim -> PARALLEL_GROUP_DESYNC
  const desync = validateSchedule(input, {
    'a1:0': { day: 0, period: 0 },
    'a2:0': { day: 1, period: 0 }
  });
  assert.equal(desync.isValid, false);
  assert.ok(desync.hardViolations.some(v => v.code === 'PARALLEL_GROUP_DESYNC'));
});

test('PASS 0 ön kontrolü öğretmen kapasite aşımını ve Hall gün grubu açığını yakalamalı', () => {
  const p = createBlankProject({ school: { daysPerWeek: 2, periodsPerDay: 2 } });
  // 2 gün x 2 saat = 4 saatlik 2 sınıf = 8 saat toplam talep
  // 2 öğretmen var ama ikisi de 0. gün (Pazartesi) kapalı!
  const closedDay0 = { '0-0': 1, '0-1': 1 };
  p.teachers.push(
    { id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Öğr 1', dmax: 2, av: closedDay0 },
    { id: 't2', revision: 1, updatedAt: '', deletedAt: null, name: 'Öğr 2', dmax: 2, av: closedDay0 }
  );
  p.classes.push(
    { id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '5/A', grade: 5, dmax: 2, closed: [] },
    { id: 'c2', revision: 1, updatedAt: '', deletedAt: null, name: '5/B', grade: 5, dmax: 2, closed: [] }
  );
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 4, pattern: '2+2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c2', subjectKey: 'TRK', hours: 4, pattern: '2+2', teacherId: 't2', kind: 'zorunlu' }
  );
  const input = buildSolverInput(p);
  const pre = runPrecheck(input);
  assert.equal(pre.passed, false);
  assert.ok(pre.issues.some(i => i.code === 'TEACHER_OVERLOAD'));
  assert.ok(pre.issues.some(i => i.code === 'HALL_DAY_GROUP_SHORTAGE'));
});

test('Blok paritesi ön kontrolü sığmayan sabit 2+2 bloklarını yakalamalı, auto esnek blokta yalancı alarm vermemeli', () => {
  // 5 gün x 7 saat = 35 saat/hafta, ancak gün başına en fazla floor(7/2)=3 adet 2 saatlik blok sığar (5x3 = 15 < 16).
  const p = createBlankProject({ school: { daysPerWeek: 5, periodsPerDay: 7 } });
  for (let i = 0; i < 4; i++) {
    p.teachers.push({ id: `t${i}`, revision: 1, updatedAt: '', deletedAt: null, name: `Öğr ${i}`, dmax: 7, av: {} });
  }
  p.classes.push({ id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '9/A', grade: 9, dmax: 7, closed: [] });
  // 16 adet 2 saatlik sabit blok (32 saat + 3 tek = 35 saat) -> sınıf 2'li blok paritesi taşması
  for (let i = 0; i < 16; i++) {
    p.assignments.push({
      id: `a${i}`, revision: 1, updatedAt: '', deletedAt: null,
      classId: 'c1', subjectKey: `D${i}`, hours: 2, pattern: '2', teacherId: `t${i % 4}`, kind: 'zorunlu'
    });
  }
  p.assignments.push({
    id: 'a_tail', revision: 1, updatedAt: '', deletedAt: null,
    classId: 'c1', subjectKey: 'REH', hours: 3, pattern: '1+1+1', teacherId: 't0', kind: 'zorunlu'
  });

  const input = buildSolverInput(p);
  const pre = runPrecheck(input);
  assert.equal(pre.passed, false);
  assert.ok(pre.issues.some(i => i.code === 'CLASS_BLOCK_PARITY_OVERFLOW'), 'Sınıf 2+2 blok paritesi taşması yakalanmalı');

  // Aynı atamalarda candidatePatterns 1+1 alternatifi sunuyorsa (v3 şema) yalancı hata vermemeli
  const relaxedInput = {
    ...input,
    patternCandidates: input.blocks
      .filter(b => b.length === 2)
      .map(b => ({ assignmentId: b.assignmentId, candidatePatterns: ['2', '1+1'] }))
  };
  const preRelaxed = runPrecheck(relaxedInput);
  assert.ok(!preRelaxed.issues.some(i => i.code === 'CLASS_BLOCK_PARITY_OVERFLOW'), 'Esnek patternCandidates varsa sınıf parite hatası vermemeli');

  // Öğretmen paritesi taşması: 2 gün x 5 saat (gün başı max 2 adet 2'lik -> toplam 4 adet 2'lik sığar), 5 adet sabit 2'lik atanmış
  const pT = createBlankProject({ school: { daysPerWeek: 2, periodsPerDay: 5 } });
  pT.teachers.push({ id: 't_only', revision: 1, updatedAt: '', deletedAt: null, name: 'Tek Öğrt', dmax: 5, av: {} });
  pT.classes.push(
    { id: 'cA', revision: 1, updatedAt: '', deletedAt: null, name: '5/A', grade: 5, dmax: 5, closed: [] },
    { id: 'cB', revision: 1, updatedAt: '', deletedAt: null, name: '5/B', grade: 5, dmax: 5, closed: [] }
  );
  for (let i = 0; i < 5; i++) {
    pT.assignments.push({
      id: `ta${i}`, revision: 1, updatedAt: '', deletedAt: null,
      classId: i < 3 ? 'cA' : 'cB', subjectKey: `D${i}`, hours: 2, pattern: '2', teacherId: 't_only', kind: 'zorunlu'
    });
  }
  const preT = runPrecheck(buildSolverInput(pT));
  assert.equal(preT.passed, false);
  assert.ok(preT.issues.some(i => i.code === 'TEACHER_BLOCK_PARITY_OVERFLOW'), 'Öğretmen blok paritesi taşması yakalanmalı');
});

test('Öğretmen-sınıf aynı gün tekrarı (teacher_class_diff_days) ve art arda ders (teacher_class_no_adjacent) doğrulaması', () => {
  const p = createBlankProject({ school: { daysPerWeek: 3, periodsPerDay: 5 } });
  p.teachers.push({ id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Branş Dışı Öğrt', dmax: 5, av: {} });
  p.classes.push({ id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '6/A', grade: 6, dmax: 5, closed: [] });
  p.assignments.push(
    { id: 'a_mat', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a_sec', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'ZKA', hours: 1, pattern: '1', teacherId: 't1', kind: 'secmeli' }
  );
  p.constraints.push(
    { id: 'c_tcd', revision: 1, updatedAt: '', deletedAt: null, type: 'teacher_class_diff_days', level: 'HIGH', weight: 200, enabled: true, params: {} },
    { id: 'c_tcg', revision: 1, updatedAt: '', deletedAt: null, type: 'teacher_class_no_adjacent', level: 'HARD', weight: 1000000, enabled: true, params: {} }
  );
  const input = buildSolverInput(p);

  // 1) Farklı günlerde yerleşim -> tek başına 2 saatlik blok iç geçişte asla TEACHER_CLASS_ADJACENT üretmemeli
  const diffDays = validateSchedule(input, {
    'a_mat:0': { day: 0, period: 0 },
    'a_sec:0': { day: 1, period: 0 }
  });
  assert.equal(diffDays.isValid, true);
  assert.equal(diffDays.softViolations.length, 0);

  // 2) Aynı gün ama arada 1 saat boşluk var (0-1. saat MAT, 3. saat ZKA) -> HARD art arda ihlali YOK, yalnızca HIGH aynı gün esnek uyarısı
  const separated = validateSchedule(input, {
    'a_mat:0': { day: 0, period: 0 },
    'a_sec:0': { day: 0, period: 3 }
  });
  assert.equal(separated.isValid, true, 'Arada 1 saat varken HARD art arda kuralı geçerli olmalı');
  assert.ok(separated.softViolations.some(v => v.code === 'TEACHER_CLASS_SAME_DAY'));
  assert.ok(!separated.hardViolations.some(v => v.code === 'TEACHER_CLASS_ADJACENT'));

  // 3) Aynı gün peş peşe (0-1. saat MAT, 2. saat ZKA -> 0+2 === 2) -> TEACHER_CLASS_ADJACENT yakalanmalı
  const backToBack = validateSchedule(input, {
    'a_mat:0': { day: 0, period: 0 },
    'a_sec:0': { day: 0, period: 2 }
  });
  assert.equal(backToBack.isValid, false);
  assert.ok(backToBack.hardViolations.some(v => v.code === 'TEACHER_CLASS_ADJACENT'));

  // 4) runPrecheck: HARD teacher_class_diff_days seçiliyken ortak açık gün yetmiyorsa TEACHER_CLASS_DIFF_DAY_OVERFLOW yakalamalı
  p.teachers[0].av = { '2-0': 1, '2-1': 1, '2-2': 1, '2-3': 1, '2-4': 1 }; // 2 açık gün kaldı
  p.assignments.push({ id: 'a_reh', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'REH', hours: 1, pattern: '1', teacherId: 't1', kind: 'zorunlu' }); // toplam 3 blok > 2 açık gün
  assert.equal(runPrecheck(buildSolverInput(p)).passed, true, 'HIGH tc_diff açık gün aşımında precheck hatası vermemeli');
  p.constraints.find(c => c.id === 'c_tcd').level = 'HARD';
  const preHard = runPrecheck(buildSolverInput(p));
  assert.equal(preHard.passed, false);
  assert.ok(preHard.issues.some(i => i.code === 'TEACHER_CLASS_DIFF_DAY_OVERFLOW'));
});

test('scorer.js asimptotik puanlama: 4 esnek ihlal ile 10 esnek ihlali ayırt etmeli (0 tabanında kilitlenmemeli)', () => {
  const p = createBlankProject({ school: { daysPerWeek: 5, periodsPerDay: 6, bellSchedule: { full: { lunchAfterPeriod: 3 } } } });
  p.constraints = [
    createConstraint({ id: 'c_ln', type: 'block_no_across_lunch', level: ConstraintLevel.HIGH, enabled: true })
  ];
  for (let i = 0; i < 10; i++) {
    p.teachers.push({ id: `t${i}`, revision: 1, updatedAt: '', deletedAt: null, name: `Öğr ${i}`, dmax: 6, wmax: 30, av: {} });
    p.classes.push({ id: `c${i}`, revision: 1, updatedAt: '', deletedAt: null, name: `9/${i}`, grade: 9, dmax: 6, closed: [] });
    p.subjects[`S${i}`] = { key: `S${i}`, name: `Ders ${i}`, short: `D${i}`, forbidAcrossLunch: true };
    p.assignments.push({ id: `a${i}`, revision: 1, updatedAt: '', deletedAt: null, classId: `c${i}`, subjectKey: `S${i}`, hours: 2, pattern: '2', teacherId: `t${i}`, kind: 'zorunlu' });
  }
  const input = buildSolverInput(p);
  const pl4 = {};
  const pl10 = {};
  for (let i = 0; i < 10; i++) {
    pl4[`a${i}:0`] = { day: 0, period: i < 4 ? 2 : 0 };   // 4 adet öğle arası (p=2..3) HIGH esnek ihlali
    pl10[`a${i}:0`] = { day: 0, period: 2 };              // 10 adet öğle arası HIGH esnek ihlali
  }
  const ev4 = evaluateSolution(input, pl4, SolverStatus.FEASIBLE);
  const ev10 = evaluateSolution(input, pl10, SolverStatus.FEASIBLE);
  assert.ok(ev4.breakdown.softConstraintScore > ev10.breakdown.softConstraintScore, `4 ihlal (${ev4.breakdown.softConstraintScore}) > 10 ihlal (${ev10.breakdown.softConstraintScore}) olmalı`);
  assert.ok(ev4.qualityScore > ev10.qualityScore, `Kalite puanı 4 ihlalde (${ev4.qualityScore}) > 10 ihlalden (${ev10.qualityScore}) yüksek olmalı`);
});

test('teacher_class_daily_max_hours (bir öğretmen bir sınıfa günde en fazla X saat) doğrulama ve ön kontrol testleri', () => {
  const p = createBlankProject({ school: { daysPerWeek: 3, periodsPerDay: 6 } });
  p.teachers.push({ id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Matematik Öğrt', dmax: 6, av: {} });
  p.classes.push({ id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '7/A', grade: 7, dmax: 6, closed: [] });
  p.assignments.push(
    { id: 'a_mat', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a_sec', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'ZKA', hours: 1, pattern: '1', teacherId: 't1', kind: 'secmeli' }
  );
  p.constraints = [
    createConstraint({ id: 'c_tcm', type: 'teacher_class_daily_max_hours', level: ConstraintLevel.HIGH, enabled: true, params: { maxHours: 2 } })
  ];

  // 1) Ayrı günlerde 2 sa ve 1 sa -> X=2 sınırına tam uyumlu
  const okRes = validateSchedule(buildSolverInput(p), {
    'a_mat:0': { day: 0, period: 0 },
    'a_sec:0': { day: 1, period: 0 }
  });
  assert.equal(okRes.isValid, true);
  assert.equal(okRes.softViolations.length, 0);

  // 2) Aynı günde 2 + 1 = 3 saat -> HIGH iken softViolation, HARD iken hardViolation
  const overSoft = validateSchedule(buildSolverInput(p), {
    'a_mat:0': { day: 0, period: 0 },
    'a_sec:0': { day: 0, period: 3 }
  });
  assert.equal(overSoft.isValid, true);
  assert.ok(overSoft.softViolations.some(v => v.code === 'TEACHER_CLASS_DAILY_MAX_HOURS'));

  p.constraints[0].level = ConstraintLevel.HARD;
  const overHard = validateSchedule(buildSolverInput(p), {
    'a_mat:0': { day: 0, period: 0 },
    'a_sec:0': { day: 0, period: 3 }
  });
  assert.equal(overHard.isValid, false);
  assert.ok(overHard.hardViolations.some(v => v.code === 'TEACHER_CLASS_DAILY_MAX_HOURS'));

  // 3) X = 3 yapıldığında aynı günde 2 + 1 = 3 saat geçerli olmalı!
  p.constraints[0].params.maxHours = 3;
  const okWith3 = validateSchedule(buildSolverInput(p), {
    'a_mat:0': { day: 0, period: 0 },
    'a_sec:0': { day: 0, period: 3 }
  });
  assert.equal(okWith3.isValid, true);

  // 4) runPrecheck: X=2 (HARD) iken ortak açık gün (1 gün -> maks 2 sa < 3 sa) taşmasını ve tekil 3 saatlik blok taşmasını yakalamalı
  p.constraints[0].params.maxHours = 2;
  p.teachers[0].av = {
    '1-0': 1, '1-1': 1, '1-2': 1, '1-3': 1, '1-4': 1, '1-5': 1,
    '2-0': 1, '2-1': 1, '2-2': 1, '2-3': 1, '2-4': 1, '2-5': 1
  };
  const preCap = runPrecheck(buildSolverInput(p));
  assert.equal(preCap.passed, false);
  assert.ok(preCap.issues.some(i => i.code === 'TEACHER_CLASS_DAILY_HOURS_OVERFLOW'));

  p.teachers[0].av = {};
  p.assignments.push({ id: 'a_blk3', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'FEN', hours: 3, pattern: '3', teacherId: 't1', kind: 'zorunlu' });
  const preBlk = runPrecheck(buildSolverInput(p));
  assert.equal(preBlk.passed, false);
  assert.ok(preBlk.issues.some(i => i.code === 'TEACHER_CLASS_DAILY_HOURS_BLOCK_OVERFLOW'));
});

test('compareEvaluations: 91/91 bölünmüş düşük kaliteli çözüm (78.86) asla 90/90 tam yüksek kaliteli çözümün (80.11) önüne geçmemeli ve boş INFEASIBLE kilitli blokta ERROR olmamalı', () => {
  const p = createBlankProject({ school: { daysPerWeek: 5, periodsPerDay: 6 } });
  p.teachers.push({ id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Öğr 1', dmax: 6, av: {} });
  p.classes.push({ id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '5/A', grade: 5, dmax: 6, closed: [] });
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' }
  );
  p.placements = { 'a1:0': { day: 0, period: 0, lock: true } };

  // 1) Kilitli blok varken motor INFEASIBLE/TIME_LIMIT ile boş placements döndürdüğünde durum ERROR olmamalı
  const inLocked = buildSolverInput(p);
  const vInf = validateSchedule(inLocked, {}, SolverStatus.INFEASIBLE);
  assert.equal(vInf.verifiedStatus, SolverStatus.INFEASIBLE, 'Boş INFEASIBLE sonucu kilitli blok yüzünden ERROR sayılmamalı');
  const vTl = validateSchedule(inLocked, {}, SolverStatus.TIME_LIMIT);
  assert.equal(vTl.verifiedStatus, SolverStatus.TIME_LIMIT, 'Boş TIME_LIMIT sonucu kilitli blok yüzünden ERROR sayılmamalı');

  // 2) 2 bloklu (%100 tam, 0 pencereli yüksek kalite) vs 3 bloklu 1+1 bölünmüş (%100 tam ama pencereli düşük kalite)
  const pUnsplit = createBlankProject({ school: { daysPerWeek: 5, periodsPerDay: 6 } });
  pUnsplit.teachers.push({ id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Öğr 1', dmax: 6, av: {} });
  pUnsplit.classes.push(
    { id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '5/A', grade: 5, dmax: 6, closed: [] },
    { id: 'c2', revision: 1, updatedAt: '', deletedAt: null, name: '5/B', grade: 5, dmax: 6, closed: [] }
  );
  pUnsplit.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c2', subjectKey: 'MAT', hours: 1, pattern: '1', teacherId: 't1', kind: 'zorunlu' }
  );
  const evHigh = evaluateSolution(buildSolverInput(pUnsplit), { 'a1:0': { day: 0, period: 0 }, 'a2:0': { day: 0, period: 2 } }, SolverStatus.FEASIBLE);

  const pSplit = JSON.parse(JSON.stringify(pUnsplit));
  pSplit.assignments[0].pattern = '1+1';
  // a1 iki ayrı günde (subject_diff_days HARD tam uyumlu), ancak gün 0'da t1 (0,0) ve (0,4)'te derse girerek 3 öğretmen penceresi yapıyor (3/3 blok > 2/2 blok ama kalite daha düşük!)
  const evLowMoreBlocks = evaluateSolution(buildSolverInput(pSplit), {
    'a1:0': { day: 0, period: 0 },
    'a1:1': { day: 1, period: 0 },
    'a2:0': { day: 0, period: 4 }
  }, SolverStatus.FEASIBLE);

  assert.equal(evHigh.validation.isValid, true);
  assert.equal(evLowMoreBlocks.validation.isValid, true);
  assert.ok(evLowMoreBlocks.validation.metrics.assignedBlocks > evHigh.validation.metrics.assignedBlocks);
  assert.ok(evHigh.qualityScore > evLowMoreBlocks.qualityScore, `${evHigh.qualityScore} > ${evLowMoreBlocks.qualityScore} olmalı`);
  assert.ok(compareEvaluations(evHigh, evLowMoreBlocks) > 0, 'Daha yüksek kaliteli tam çözüm (2/2 blok) daha düşük kaliteli bölünmüş tam çözümden (3/3 blok) üstün sıralanmalı');
  assert.ok(compareEvaluations(evLowMoreBlocks, evHigh) < 0);
});
