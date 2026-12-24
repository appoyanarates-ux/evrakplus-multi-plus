import test from 'node:test';
import assert from 'node:assert/strict';
import { MultiSolverEngine, SolverMode } from '../../packages/multi-solver/src/index.js';
import { generateRealisticSchool } from '../profiles/school-generator.js';

test('MultiSolverEngine: 6 motorun tamamı sağlık kontrolünden geçmeli', async () => {
  const engine = new MultiSolverEngine();
  const health = await engine.healthCheckAll();
  const ids = Object.keys(health);
  assert.deepEqual(ids, ['ortools', 'timefold', 'choco', 'minizinc', 'scip', 'highs']);
  for (const [id, info] of Object.entries(health)) {
    assert.equal(info.healthy, true, `${id} sağlıklı değil: ${info.error}`);
    console.log(`  [Health] ${id}: v${info.version} OK`);
  }
});

test('MultiSolverEngine: Paralel mod (CPU/RAM kontrollü) çoklu motor yarışı ve karşılaştırma tablosu', async () => {
  const engine = new MultiSolverEngine();
  const proj = generateRealisticSchool('very_small', { withClosedDays: false });

  const safeConc = engine.computeSafeConcurrency(3);
  assert.ok(safeConc >= 1 && safeConc <= 4);

  const res = await engine.solve(proj, {
    mode: SolverMode.PARALLEL,
    engines: ['ortools', 'choco', 'minizinc', 'highs'],
    timeLimitSeconds: 20,
    perEngineSeconds: 12,
    maxConcurrency: 2
  });

  assert.equal(res.bestResult.evaluation.validation.isValid, true);
  assert.equal(res.comparison.length, 4);
  for (const row of res.comparison) {
    assert.equal(row.isValid, true, `${row.engine} geçersiz sonuç üretti`);
    console.log(`  [Parallel] ${row.engine}: status=${row.status}, quality=${row.qualityScore}/100, time=${row.elapsedMs}ms, gaps=${row.teacherGaps}`);
  }
  // Sıralama en yüksek kalite puanından düşüğe doğru olmalı
  assert.ok(res.comparison[0].qualityScore >= res.comparison[res.comparison.length - 1].qualityScore);
});

test('MultiSolverEngine: Akıllı otomatik mod (Hibrit OR-Tools -> Timefold) en iyi geçerli çözümü seçmeli', async () => {
  const engine = new MultiSolverEngine();
  const proj = generateRealisticSchool('very_small', { withClosedDays: false });

  const res = await engine.solve(proj, {
    mode: SolverMode.SMART,
    timeLimitSeconds: 18
  });

  assert.equal(res.mode, SolverMode.HYBRID);
  assert.equal(res.bestResult.evaluation.validation.isValid, true);
  assert.ok(res.comparison.length === 2, 'Hibrit modda 2 motor (OR-Tools + Timefold) çalışmalı');
  console.log(`  [Smart/Hybrid] winner=${res.bestResult.engine}, quality=${res.bestResult.evaluation.qualityScore}/100, totalTime=${res.elapsedMs}ms`);
});

test('MultiSolverEngine: Otomatik süre (stopWhenComplete=true) tam dağıtım sağlanınca Faz 2 beklemeden bitmeli', async () => {
  const engine = new MultiSolverEngine();
  const proj = generateRealisticSchool('very_small', { withClosedDays: false });

  const t0 = Date.now();
  const res = await engine.solve(proj, {
    mode: SolverMode.SMART,
    timeLimitSeconds: 45,
    stopWhenComplete: true,
    autoStopGraceSeconds: 0.4
  });
  const wallMs = Date.now() - t0;

  assert.equal(res.bestResult.evaluation.validation.isValid, true);
  assert.equal(res.comparison.length, 1, 'stopWhenComplete=true iken Faz 1 geçerli tam çözüm bulduğunda Faz 2 atlanmalı');
  assert.ok(wallMs < 15000, `Otomatik süre 45sn bütçesini beklemeden bitmeliydi, süren: ${wallMs}ms`);
  console.log(`  [Smart/AutoStop] winner=${res.bestResult.engine}, quality=${res.bestResult.evaluation.qualityScore}/100, wallMs=${wallMs}ms`);
});

test('MultiSolverEngine: SolverMode.IMPROVE pencereli programı yükseltmeli ve optimal programı asla bozmamalı', async () => {
  const engine = new MultiSolverEngine();
  const { createBlankProject } = await import('../../packages/core-schema/src/index.js');
  const p = createBlankProject({ school: { name: 'Derin İyileştirme Lisesi', daysPerWeek: 3, periodsPerDay: 6 } });
  p.teachers.push(
    { id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Öğretmen 1', branch: 'Matematik', dmax: 6, wmax: 25, wantFreeDays: 1, av: {} }
  );
  p.classes.push(
    { id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '9/A', grade: 9, dmax: 6, closed: [] },
    { id: 'c2', revision: 1, updatedAt: '', deletedAt: null, name: '9/B', grade: 9, dmax: 6, closed: [] },
    { id: 'c3', revision: 1, updatedAt: '', deletedAt: null, name: '9/C', grade: 9, dmax: 6, closed: [] }
  );
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 1, pattern: '1', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c2', subjectKey: 'MAT', hours: 1, pattern: '1', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a3', revision: 1, updatedAt: '', deletedAt: null, classId: 'c3', subjectKey: 'MAT', hours: 1, pattern: '1', teacherId: 't1', kind: 'zorunlu' }
  );
  // Başlangıç: 3 ayrı günde ve pencere/dağınık yerleşim (0 boş gün + dengesiz/pencereli)
  p.schedule = {
    placements: {
      'a1:0': { day: 0, period: 0 },
      'a2:0': { day: 0, period: 5 },
      'a3:0': { day: 2, period: 4 }
    }
  };

  const res = await engine.solve(p, {
    mode: SolverMode.IMPROVE,
    improveMode: true,
    autoImproveStop: true,
    autoFreeDayForOpenTeachers: true,
    objectivePriority: 'gaps_max',
    timeLimitSeconds: 14
  });

  assert.equal(res.bestResult.evaluation.validation.isValid, true);
  assert.equal(res.improved, true, 'Pencereli başlangıç programı iyileştirilmiş olmalı');
  assert.ok(res.bestResult.evaluation.qualityScore > res.baselineQualityScore, `Kalite ${res.baselineQualityScore} -> ${res.bestResult.evaluation.qualityScore} artmalı`);
  assert.equal(res.bestResult.evaluation.validation.metrics.totalTeacherGaps, 0, 'Öğretmen pencereleri 0 olmalı');

  // İkinci kez IMPROVE çalıştırıldığında kalite asla düşmemeli
  p.schedule.placements = res.bestResult.placements;
  const res2 = await engine.solve(p, {
    mode: SolverMode.IMPROVE,
    improveMode: true,
    autoImproveStop: true,
    autoFreeDayForOpenTeachers: true,
    objectivePriority: 'gaps_max',
    timeLimitSeconds: 10
  });
  assert.ok(res2.bestResult.evaluation.qualityScore >= res2.baselineQualityScore, 'İyileştir modu mevcut kaliteyi asla düşürmemeli');
});

test('MultiSolverEngine: SolverMode.ULTIMATE (tüm 6 motor otomatik) kullanıcı motor seçmeden en iyi geçerli çözümü üretmeli', async () => {
  const engine = new MultiSolverEngine();
  const proj = generateRealisticSchool('very_small', { withClosedDays: false });

  const res = await engine.solve(proj, {
    mode: SolverMode.ULTIMATE,
    timeLimitSeconds: 22,
    stopWhenComplete: true,
    autoStopGraceSeconds: 0.4
  });

  assert.equal(res.bestResult.evaluation.validation.isValid, true);
  assert.ok(res.strategyNote.includes('ortools') && res.strategyNote.includes('scip') && res.strategyNote.includes('highs'), `6 motorun tamamı portföyde yer almalı: ${res.strategyNote}`);
});

test('MultiSolverEngine: 6 motorun tamamı (OR-Tools, Timefold, Choco, MiniZinc, SCIP, HiGHS) HARD tc_day + tc_gap + heavy_subjects_morning kurallarını desteklemeli', async () => {
  const engine = new MultiSolverEngine();
  const { createBlankProject, createConstraint, ConstraintLevel } = await import('../../packages/core-schema/src/index.js');
  const p = createBlankProject({ school: { name: '6 Motor Eşlik Lisesi', daysPerWeek: 3, periodsPerDay: 6 } });
  p.teachers.push(
    { id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Matematikçi', branch: 'Matematik', dmax: 5, wmax: 20, av: {} },
    { id: 't2', revision: 1, updatedAt: '', deletedAt: null, name: 'Türkçeci', branch: 'Türkçe', dmax: 5, wmax: 20, av: {} }
  );
  p.classes.push({ id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '9/A', grade: 9, dmax: 6, closed: [] });
  p.subjects = {
    MAT: { key: 'MAT', name: 'Matematik', short: 'MAT', branch: 'Matematik' },
    ZKA: { key: 'ZKA', name: 'Zeka Oyunları', short: 'ZKA', branch: 'Matematik' },
    TUR: { key: 'TUR', name: 'Türkçe', short: 'TÜR', branch: 'Türkçe' }
  };
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'ZKA', hours: 1, pattern: '1', teacherId: 't1', kind: 'secmeli' },
    { id: 'a3', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'TUR', hours: 2, pattern: '2', teacherId: 't2', kind: 'zorunlu' }
  );
  p.constraints.push(
    createConstraint({ id: 'c_tcd', type: 'teacher_class_diff_days', level: ConstraintLevel.HARD, enabled: true }),
    createConstraint({ id: 'c_tcg', type: 'teacher_class_no_adjacent', level: ConstraintLevel.HARD, enabled: true }),
    createConstraint({ id: 'c_hvy', type: 'heavy_subjects_morning', level: ConstraintLevel.HARD, enabled: true, params: { subjectKeys: ['MAT', 'TUR'], lateStartPeriod: 4 } })
  );

  for (const eid of ['ortools', 'timefold', 'choco', 'minizinc', 'scip', 'highs']) {
    const r = await engine.solve(p, { mode: SolverMode.SINGLE, engine: eid, timeLimitSeconds: 8 });
    assert.equal(r.bestResult?.evaluation?.validation?.isValid, true, `${eid} motoru yeni HARD kurallarla geçerli çözüm üretmeliydi (durum=${r.status})`);
  }
});

test('MultiSolverEngine: 6 motorun tamamı HARD teacher_class_daily_max_hours (günde en fazla X saat) kuralını zorunlu olarak sağlamalı', async () => {
  const engine = new MultiSolverEngine();
  for (const cap of engine.listEngines()) {
    assert.ok(cap.supportedConstraints.includes('teacher_class_daily_max_hours'), `${cap.id} teacher_class_daily_max_hours kısıtını ilan etmeli`);
  }

  const { createBlankProject, createConstraint, ConstraintLevel } = await import('../../packages/core-schema/src/index.js');
  // 3 gün x 5 saat, aynı öğretmenin 7/A sınıfında 3 farklı dersi var: MAT (2), SEÇ1 (2), REH (1) -> toplam 5 saat.
  // tc_diff KAPALI olsa bile teacher_class_daily_max_hours (X = 2, HARD) nedeniyle 3 güne en fazla [2, 2, 1] şeklinde dağılmak zorunda!
  const p = createBlankProject({ school: { name: 'Günlük Azami X Saat Lisesi', daysPerWeek: 3, periodsPerDay: 5 } });
  p.teachers.push(
    { id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Ali Öğr', branch: 'Matematik', dmax: 5, wmax: 15, av: {} }
  );
  p.classes.push({ id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '7/A', grade: 7, dmax: 5, closed: [] });
  p.subjects = {
    MAT: { key: 'MAT', name: 'Matematik', short: 'MAT', branch: 'Matematik' },
    ZKA: { key: 'ZKA', name: 'Zeka Oyunları', short: 'ZKA', branch: 'Matematik' },
    REH: { key: 'REH', name: 'Rehberlik', short: 'REH', branch: 'Rehberlik' }
  };
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'ZKA', hours: 2, pattern: '1+1', teacherId: 't1', kind: 'secmeli' },
    { id: 'a3', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'REH', hours: 1, pattern: '1', teacherId: 't1', kind: 'zorunlu' }
  );
  p.constraints = [
    createConstraint({ id: 'c_tcm', type: 'teacher_class_daily_max_hours', level: ConstraintLevel.HARD, enabled: true, params: { maxHours: 2 } })
  ];

  for (const eid of ['ortools', 'timefold', 'choco', 'minizinc', 'scip', 'highs']) {
    const r = await engine.solve(p, { mode: SolverMode.SINGLE, engine: eid, timeLimitSeconds: 8 });
    assert.equal(r.bestResult?.evaluation?.validation?.isValid, true, `${eid} motoru X=2 HARD günlük azami ders saati kuralıyla geçerli çözüm üretmeliydi (durum=${r.status})`);
    const byDay = [0, 0, 0];
    for (const [bid, pl] of Object.entries(r.bestResult.placements)) {
      const len = bid === 'a1:0' ? 2 : 1;
      byDay[pl.day] += len;
    }
    assert.ok(byDay.every(h => h <= 2), `${eid} motoru hiçbir günde 2 saati aşmamalıydı: ${JSON.stringify(byDay)}`);
  }
});

test('MultiSolverEngine: Öğle arası (lunch) ve Ana dersler sabah (heavy_morning) kapalıyken tam dolu 35/35 okul hızla dağılmalı ve IMPROVE kaliteyi asla düşürmemeli', async () => {
  const engine = new MultiSolverEngine();
  const proj = generateRealisticSchool('very_small', { withClosedDays: false });
  // Öğle arası blok korumasını ve Ana dersleri sabah önceliklendirmeyi tamamen kapat
  proj.constraints = proj.constraints.filter(c => c.type !== 'block_no_across_lunch' && c.type !== 'heavy_subjects_morning');

  const t0 = Date.now();
  const solved = await engine.solve(proj, {
    mode: SolverMode.ULTIMATE,
    timeLimitSeconds: 20,
    stopWhenComplete: true,
    autoStopGraceSeconds: 0.4
  });
  const solveMs = Date.now() - t0;

  assert.equal(solved.bestResult?.evaluation?.validation?.isValid, true, 'Esnek kurallar kapalıyken program %100 eksiksiz dağılmalı');
  assert.ok(solveMs < 12000, `Esnek kurallar kapalıyken hızlı çözülmeliydi, süren: ${solveMs}ms`);

  // Şimdi bulunan tam çözümü başlangıç olarak verip autoFreeDayForOpenTeachers=false ile IMPROVE çalıştır: kalite puanı ASLA düşmemeli!
  proj.placements = solved.bestResult.placements;
  const imp = await engine.solve(proj, {
    mode: SolverMode.IMPROVE,
    improveMode: true,
    autoImproveStop: true,
    autoFreeDayForOpenTeachers: false,
    timeLimitSeconds: 10
  });

  assert.ok(imp.baselineQualityScore != null && imp.baselineQualityScore > 0, 'Başlangıç kalite puanı hesaplanmalı');
  assert.equal(imp.bestResult?.evaluation?.validation?.isValid, true);
  assert.ok(
    imp.bestResult.evaluation.qualityScore >= imp.baselineQualityScore,
    `İyileştir modu kalite puanını asla düşürmemeli (${imp.baselineQualityScore} -> ${imp.bestResult.evaluation.qualityScore})`
  );
  if (imp.improved) {
    assert.ok(imp.bestResult.evaluation.qualityScore >= imp.baselineQualityScore);
  }
});

