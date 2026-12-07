import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSolverInput, createBlankProject, SolverStatus } from '../../packages/core-schema/src/index.js';
import { OrToolsAdapter } from '../../engines/ortools/adapter.js';
import { generateRealisticSchool } from '../profiles/school-generator.js';

test('OR-Tools CP-SAT sağlık kontrolü ve gerçek sürüm bilgisi', async () => {
  const adapter = new OrToolsAdapter();
  const hc = await adapter.healthCheck();
  assert.equal(hc.healthy, true, `OR-Tools sağlıklı değil: ${hc.error}`);
  assert.ok(hc.version && hc.version.includes('.'), `Geçersiz sürüm: ${hc.version}`);
  assert.equal(await adapter.getVersion(), hc.version);
});

test('OR-Tools CP-SAT: Çok Küçük Okul (10 öğretmen, 5 şube) gerçek çözümü ve bağımsız doğrulaması', async () => {
  const adapter = new OrToolsAdapter();
  await adapter.healthCheck();

  const proj = generateRealisticSchool('very_small', { withClosedDays: false });
  // İlk bloğu kilitleyelim ve korunduğunu doğrulayalım
  proj.placements['a_0:0'] = { day: 1, period: 2, roomId: null, lock: true };

  const input = buildSolverInput(proj, { timeLimitSeconds: 15, numWorkers: 4 });
  let intermediateCount = 0;

  const res = await adapter.solve(input, {
    onIntermediateSolution: () => { intermediateCount++; }
  });

  assert.ok([SolverStatus.OPTIMAL, SolverStatus.FEASIBLE].includes(res.status), `Beklenen OPTIMAL/FEASIBLE, gelen: ${res.status}`);
  assert.equal(res.evaluation.validation.isValid, true, `Doğrulayıcı ihlalleri: ${JSON.stringify(res.evaluation.validation.hardViolations)}`);
  assert.equal(res.evaluation.validation.metrics.hardViolationCount, 0);
  assert.equal(res.evaluation.validation.metrics.unassignedBlocksCount, 0);
  assert.equal(res.placements['a_0:0'].day, 1);
  assert.equal(res.placements['a_0:0'].period, 2);
  assert.ok(intermediateCount >= 1, 'En az 1 ara çözüm akışı bekleniyor');
  assert.ok(res.evaluation.qualityScore >= 70, `Kalite puanı beklenenden düşük: ${res.evaluation.qualityScore}`);
  console.log(`  [OR-Tools very_small 10/5] status=${res.status}, time=${res.elapsedMs}ms, quality=${res.evaluation.qualityScore}/100, gaps=${res.evaluation.validation.metrics.totalTeacherGaps}`);
});

test('OR-Tools CP-SAT: Küçük Okul (25 öğretmen, 12 şube, kapalı günlü) gerçek çözümü', async () => {
  const adapter = new OrToolsAdapter();
  await adapter.healthCheck();

  const proj = generateRealisticSchool('small', { withClosedDays: true });
  const input = buildSolverInput(proj, { timeLimitSeconds: 20, numWorkers: 4 });
  const res = await adapter.solve(input);

  assert.ok([SolverStatus.OPTIMAL, SolverStatus.FEASIBLE].includes(res.status), `Beklenen OPTIMAL/FEASIBLE, gelen: ${res.status}`);
  assert.equal(res.evaluation.validation.isValid, true);
  assert.equal(res.evaluation.validation.metrics.hardViolationCount, 0);
  assert.equal(res.evaluation.validation.metrics.unassignedBlocksCount, 0);
  console.log(`  [OR-Tools small 25/12] status=${res.status}, time=${res.elapsedMs}ms, quality=${res.evaluation.qualityScore}/100, gaps=${res.evaluation.validation.metrics.totalTeacherGaps}`);
});

test('OR-Tools CP-SAT: Çözümsüz (INFEASIBLE) veride gerçek INFEASIBLE durumu dönmeli', async () => {
  const adapter = new OrToolsAdapter();
  const p = createBlankProject({ school: { daysPerWeek: 1, periodsPerDay: 2 } });
  p.teachers.push({ id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Tek Öğr', dmax: 2, wmax: 2, av: {} });
  p.classes.push({ id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '5/A', grade: 5, dmax: 2, closed: [] });
  // 1 günde 2 saat var ama 4 saatlik ders atanmış -> kesinlikle çözümsüz
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'TRK', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' }
  );
  const input = buildSolverInput(p, { timeLimitSeconds: 5 });
  const res = await adapter.solve(input);
  assert.equal(res.status, SolverStatus.INFEASIBLE);
  assert.equal(res.evaluation.validation.isValid, false);
});

test('OR-Tools CP-SAT: Türkçe UTF-8 karakterler ve wantFreeDays ile açık öğretmene otomatik boş gün oluşturmalı', async () => {
  const adapter = new OrToolsAdapter();
  const p = createBlankProject({ school: { name: 'İğdır Şehit Öğretmenler Ortaokulu', daysPerWeek: 5, periodsPerDay: 6 } });
  p.teachers.push(
    { id: 't_tr', revision: 1, updatedAt: '', deletedAt: null, name: 'Şeyma Çeliközoğlu', branch: 'Türkçe', dmax: 6, wmax: 30, wantFreeDays: 1, av: {} }
  );
  p.classes.push(
    { id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '5/Ş', grade: 5, dmax: 6, closed: [] },
    { id: 'c2', revision: 1, updatedAt: '', deletedAt: null, name: '6/Ğ', grade: 6, dmax: 6, closed: [] }
  );
  // 4 blok x 2 saat = 8 saat (5 günde rahatça <=4 güne sığar, en az 1 tam boş gün bırakmalı)
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'TRK', hours: 4, pattern: '2+2', teacherId: 't_tr', kind: 'zorunlu' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c2', subjectKey: 'TRK', hours: 4, pattern: '2+2', teacherId: 't_tr', kind: 'zorunlu' }
  );

  const input = buildSolverInput(p, { timeLimitSeconds: 10, numWorkers: 2 });
  const res = await adapter.solve(input);

  assert.ok([SolverStatus.OPTIMAL, SolverStatus.FEASIBLE].includes(res.status), `Beklenen OPTIMAL/FEASIBLE, gelen: ${res.status}`);
  assert.equal(res.evaluation.validation.isValid, true);
  const usedDays = new Set(Object.values(res.placements).map(pl => pl.day));
  assert.ok(usedDays.size <= 4, `wantFreeDays=1 öğretmenin en fazla 4 gün çalışması beklenir, kullanılan günler: ${[...usedDays]}`);
});

test('OR-Tools CP-SAT: findPartialOnInfeasible=true ile strict INFEASIBLE yanında partialPlacements ve tanı dönmeli', async () => {
  const adapter = new OrToolsAdapter();
  const p = createBlankProject({ school: { daysPerWeek: 1, periodsPerDay: 4 } });
  p.teachers.push({ id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Özgür Yılmaz', dmax: 4, wmax: 4, av: {} });
  p.classes.push({ id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '5/A', grade: 5, dmax: 4, closed: [] });
  // 1 günde 4 saat var ama 3 adet 2 saatlik blok (6 saat) atanmış -> en fazla 2 blok yerleşebilir
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'TRK', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a3', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'FEN', hours: 2, pattern: '2', teacherId: 't1', kind: 'zorunlu' }
  );

  const input = buildSolverInput(p, { timeLimitSeconds: 6, findPartialOnInfeasible: true });
  const res = await adapter.solve(input);
  assert.equal(res.status, SolverStatus.INFEASIBLE);
  assert.equal(Object.keys(res.placements).length, 0, 'Strict INFEASIBLE sözleşmesi gereği placements boş olmalı');
  assert.ok(res.partialPlacements && Object.keys(res.partialPlacements).length === 2, `partialPlacements içinde 2 blok beklenir, gelen: ${JSON.stringify(res.partialPlacements)}`);
  assert.ok(res.infeasibleDiagnostics && res.infeasibleDiagnostics.overloadedTeachers.length === 1, 'Aşırı yüklü öğretmen tanısı bekleniyor');
  assert.equal(res.infeasibleDiagnostics.overloadedTeachers[0].deficit, 2);
});

test('OR-Tools CP-SAT: stopWhenComplete=true tüm bloklar yerleşince süreyi beklemeden otomatik bitirmeli', async () => {
  const proj = generateRealisticSchool('very_small', { withClosedDays: false });
  const input = buildSolverInput(proj, {
    timeLimitSeconds: 45,
    stopWhenComplete: true,
    autoStopGraceSeconds: 0.4
  });
  const adapter = new OrToolsAdapter();
  const t0 = Date.now();
  const res = await adapter.solve(input);
  const wallMs = Date.now() - t0;

  assert.ok([SolverStatus.OPTIMAL, SolverStatus.FEASIBLE].includes(res.status), `Geçerli çözüm beklenir, gelen: ${res.status}`);
  assert.equal(res.evaluation.validation.isValid, true, 'Otomatik bitirilen çözüm tüm zorunlu kurallara uymalı');
  assert.equal(Object.keys(res.placements).length, input.blocks.length);
  assert.ok(wallMs < 15000, `45sn limitli stopWhenComplete çözümü çok erken bitmeliydi, süren: ${wallMs}ms`);
});

test('OR-Tools CP-SAT: gaps_max (0 pencere) öğretmen boşluklarını sıfırlamalı ve autoFreeDayForOpenTeachers açık öğretmene güvenli boş gün vermeli', async () => {
  const adapter = new OrToolsAdapter();
  const p = createBlankProject({ school: { name: 'Penceresiz Örnek Ortaokulu', daysPerWeek: 5, periodsPerDay: 6 } });
  // Öğretmenin hiçbir günü kapalı değil (av boş), wantFreeDays=0; autoFreeDayForOpenTeachers=true ile otomatik boş gün almalı ve 0 boşlukla yerleşmeli
  p.teachers.push(
    { id: 't1', revision: 1, updatedAt: '', deletedAt: null, name: 'Boşluksuz Öğrt', branch: 'Fen Bilimleri', dmax: 6, wmax: 30, wantFreeDays: 0, av: {} }
  );
  p.classes.push(
    { id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '6/A', grade: 6, dmax: 6, closed: [] },
    { id: 'c2', revision: 1, updatedAt: '', deletedAt: null, name: '6/B', grade: 6, dmax: 6, closed: [] }
  );
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'FEN', hours: 4, pattern: '2+2', teacherId: 't1', kind: 'zorunlu' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c2', subjectKey: 'FEN', hours: 4, pattern: '2+2', teacherId: 't1', kind: 'zorunlu' }
  );

  const input = buildSolverInput(p, {
    timeLimitSeconds: 10,
    objectivePriority: 'gaps_max',
    autoFreeDayForOpenTeachers: true,
    numWorkers: 2
  });
  assert.equal(input.options.objectivePriority, 'gaps_max');
  assert.equal(input.options.autoFreeDayForOpenTeachers, true);

  const res = await adapter.solve(input);
  assert.ok([SolverStatus.OPTIMAL, SolverStatus.FEASIBLE].includes(res.status), `Beklenen OPTIMAL/FEASIBLE, gelen: ${res.status}`);
  assert.equal(res.evaluation.validation.isValid, true);
  assert.equal(res.evaluation.validation.metrics.totalTeacherGaps, 0, 'gaps_max ile öğretmen boşluğu 0 olmalı');
  const usedDays = new Set(Object.values(res.placements).map(pl => pl.day));
  assert.ok(usedDays.size <= 4, `autoFreeDayForOpenTeachers=true ile öğretmen en fazla 4 gün çalışmalı, kullanılan: ${[...usedDays]}`);
});

test('OR-Tools CP-SAT: Maksimum Boş Gün modu ve wantFreeDays=3 hafif yüklü öğretmene birden fazla (3+) boş gün oluşturmalı', async () => {
  const adapter = new OrToolsAdapter();
  const p = createBlankProject({ school: { name: 'Maksimum Boş Gün Test Okulu', daysPerWeek: 5, periodsPerDay: 6 } });
  p.teachers.push(
    { id: 't_max', revision: 1, updatedAt: '', deletedAt: null, name: 'Maks Boş Gün Öğrt', branch: 'Görsel Sanatlar', dmax: 6, wmax: 30, wantFreeDays: 3, av: {} }
  );
  p.classes.push(
    { id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '7/A', grade: 7, dmax: 6, closed: [] },
    { id: 'c2', revision: 1, updatedAt: '', deletedAt: null, name: '7/B', grade: 7, dmax: 6, closed: [] },
    { id: 'c3', revision: 1, updatedAt: '', deletedAt: null, name: '7/C', grade: 7, dmax: 6, closed: [] }
  );
  // 3 sınıfta 2şer saat = toplam 6 saat -> 1 güne (6 ders) sığar -> 4 boş gün (ya da <=2 çalışma günü -> >=3 boş gün)!
  p.assignments.push(
    { id: 'a1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'GOR', hours: 2, pattern: '2', teacherId: 't_max', kind: 'zorunlu' },
    { id: 'a2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c2', subjectKey: 'GOR', hours: 2, pattern: '2', teacherId: 't_max', kind: 'zorunlu' },
    { id: 'a3', revision: 1, updatedAt: '', deletedAt: null, classId: 'c3', subjectKey: 'GOR', hours: 2, pattern: '2', teacherId: 't_max', kind: 'zorunlu' }
  );

  const input = buildSolverInput(p, {
    timeLimitSeconds: 10,
    objectivePriority: 'gaps_max',
    autoFreeDayForOpenTeachers: true,
    numWorkers: 2
  });
  const res = await adapter.solve(input);
  assert.ok([SolverStatus.OPTIMAL, SolverStatus.FEASIBLE].includes(res.status));
  assert.equal(res.evaluation.validation.isValid, true);
  assert.equal(res.evaluation.validation.metrics.totalTeacherGaps, 0);
  const usedDays = new Set(Object.values(res.placements).map(pl => pl.day));
  assert.ok(usedDays.size <= 2, `6 saatlik öğretmen Maksimum Boş Gün ile en fazla 2 gün (>=3 boş gün) çalışmalı; kullanılan günler: ${[...usedDays]}`);
});

test('OR-Tools CP-SAT: Bina geçiş süresi (transitionPeriods) zorunlu boşluk bırakarak doğrulanmalı', async () => {
  const adapter = new OrToolsAdapter();
  assert.equal(adapter.getCapabilities().supportsBuildingTransitions, true);

  const p = createBlankProject({ school: { name: 'Çok Binalı Kampüs Lisesi', daysPerWeek: 1, periodsPerDay: 4 } });
  p.buildings.push(
    { id: 'b_ana', revision: 1, updatedAt: '', deletedAt: null, name: 'Ana Bina', transitionPeriods: { b_ek: 1 } },
    { id: 'b_ek', revision: 1, updatedAt: '', deletedAt: null, name: 'Ek Bina', transitionPeriods: { b_ana: 1 } }
  );
  p.rooms.push(
    { id: 'r_ana', revision: 1, updatedAt: '', deletedAt: null, name: 'D-101', type: 'classroom', buildingId: 'b_ana', capacity: 35, closed: [] },
    { id: 'r_ek', revision: 1, updatedAt: '', deletedAt: null, name: 'D-201', type: 'classroom', buildingId: 'b_ek', capacity: 35, closed: [] }
  );
  p.teachers.push(
    { id: 't_kampus', revision: 1, updatedAt: '', deletedAt: null, name: 'Kampüs Öğrt', branch: 'Matematik', dmax: 4, wmax: 20, av: {} }
  );
  p.classes.push(
    { id: 'c_ana', revision: 1, updatedAt: '', deletedAt: null, name: '9/A', grade: 9, studentCount: 30, homeRoomId: 'r_ana', dmax: 4, closed: [] },
    { id: 'c_ek', revision: 1, updatedAt: '', deletedAt: null, name: '9/B', grade: 9, studentCount: 30, homeRoomId: 'r_ek', dmax: 4, closed: [] }
  );
  p.assignments.push(
    { id: 'a_ana', revision: 1, updatedAt: '', deletedAt: null, classId: 'c_ana', subjectKey: 'MAT', hours: 1, pattern: '1', teacherId: 't_kampus', kind: 'zorunlu' },
    { id: 'a_ek', revision: 1, updatedAt: '', deletedAt: null, classId: 'c_ek', subjectKey: 'MAT', hours: 1, pattern: '1', teacherId: 't_kampus', kind: 'zorunlu' }
  );

  const input = buildSolverInput(p, { timeLimitSeconds: 8, numWorkers: 2 });
  const res = await adapter.solve(input);
  assert.ok([SolverStatus.OPTIMAL, SolverStatus.FEASIBLE].includes(res.status), `Beklenen OPTIMAL/FEASIBLE, gelen: ${res.status}`);
  assert.equal(res.evaluation.validation.isValid, true, `Bina geçiş ihlalleri: ${JSON.stringify(res.evaluation.validation.hardViolations)}`);
  const pAna = res.placements['a_ana:0'].period;
  const pEk = res.placements['a_ek:0'].period;
  assert.ok(Math.abs(pAna - pEk) >= 2, `1 derslik geçiş süresi için saat farkı >=2 olmalı, gelen: ${pAna} ve ${pEk}`);
});

test('OR-Tools CP-SAT: HIGH seviye subject_pair_diff_day ve subject_forbid_periods yumuşak kurallarını sıfır ihlalle çözmeli', async () => {
  const adapter = new OrToolsAdapter();
  const p = createBlankProject({ school: { name: 'Esnek Kural Test Lisesi', daysPerWeek: 2, periodsPerDay: 4 } });
  p.teachers.push(
    { id: 't_mat', revision: 1, updatedAt: '', deletedAt: null, name: 'Mat Öğrt', branch: 'Matematik', dmax: 4, wmax: 20, av: {} },
    { id: 't_fiz', revision: 1, updatedAt: '', deletedAt: null, name: 'Fiz Öğrt', branch: 'Fizik', dmax: 4, wmax: 20, av: {} }
  );
  p.classes.push({ id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '10/A', grade: 10, maxDailyGaps: null, dmax: 4, closed: [] });
  p.assignments.push(
    { id: 'a_mat', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'MAT', hours: 1, pattern: '1', teacherId: 't_mat', kind: 'zorunlu' },
    { id: 'a_fiz', revision: 1, updatedAt: '', deletedAt: null, classId: 'c1', subjectKey: 'FIZ', hours: 1, pattern: '1', teacherId: 't_fiz', kind: 'zorunlu' }
  );
  p.constraints = [
    { id: 'r_pair', type: 'subject_pair_diff_day', level: 'HIGH', enabled: true, params: { subjectA: 'MAT', subjectB: 'FIZ' } },
    { id: 'r_forbid', type: 'subject_forbid_periods', level: 'HIGH', enabled: true, params: { subjectKey: 'MAT', periods: [0, 2, 3] } }
  ];

  const input = buildSolverInput(p, { timeLimitSeconds: 8, numWorkers: 2 });
  const res = await adapter.solve(input);
  assert.ok([SolverStatus.OPTIMAL, SolverStatus.FEASIBLE].includes(res.status));
  assert.equal(res.evaluation.validation.isValid, true);
  assert.notEqual(res.placements['a_mat:0'].day, res.placements['a_fiz:0'].day, 'HIGH pair kuralı MAT ve FIZ derslerini farklı günlere yerleştirmeli');
  assert.equal(res.placements['a_mat:0'].period, 1, 'HIGH forbid kuralı MAT dersini tek yasaksız saat olan period=1 konumuna yerleştirmeli');
  assert.equal(res.evaluation.validation.metrics.softViolationCount, 0);
});

test('OR-Tools CP-SAT: Çoklu blok örüntüsü (candidatePatterns) seçimi ve nöbet günü (dutyDay) koruması', async () => {
  const adapter = new OrToolsAdapter();

  // A) 5 günün 3'ü kapalı öğretmende 1+1+1+1 sığmazken candidatePatterns=['1+1+1+1','2+2'] ile otomatik 2+2 seçilmeli
  const p = createBlankProject({ school: { name: 'Çoklu Blok ve Nöbet Okulu', daysPerWeek: 5, periodsPerDay: 4 } });
  const closed3Days = {};
  for (const d of [0, 2, 4]) {
    for (let per = 0; per < 4; per++) closed3Days[`${d}-${per}`] = 1;
  }
  p.teachers.push(
    { id: 't_multi', revision: 1, updatedAt: '', deletedAt: null, name: 'Çoklu Blok Öğrt', branch: 'Türkçe', dmax: 4, wmax: 20, av: closed3Days }
  );
  p.classes.push({ id: 'c1', revision: 1, updatedAt: '', deletedAt: null, name: '5/A', grade: 5, dmax: 4, closed: [] });
  p.assignments.push({
    id: 'a_multi', revision: 1, updatedAt: '', deletedAt: null,
    classId: 'c1', subjectKey: 'TRK', hours: 4,
    pattern: '1+1+1+1', candidatePatterns: ['1+1+1+1', '2+2'],
    teacherId: 't_multi', kind: 'zorunlu'
  });
  p.constraints = [{ id: 'r_diff', type: 'subject_diff_days', level: 'HARD', enabled: true, params: {} }];

  const input = buildSolverInput(p, { timeLimitSeconds: 10, numWorkers: 2 });
  const res = await adapter.solve(input);
  assert.ok([SolverStatus.OPTIMAL, SolverStatus.FEASIBLE].includes(res.status), `Çoklu blok seçimi ile çözülmesi beklenir, gelen: ${res.status}`);
  assert.equal(res.chosenPatterns?.a_multi, '2+2', 'OR-Tools otomatik olarak 2+2 blok örüntüsünü seçmeli');
  assert.equal(res.evaluation.validation.isValid, true, 'Seçilen 2+2 örüntüsü bağımsız doğrulayıcıdan tam geçmeli');
  assert.equal(Object.keys(res.placements).length, 2);

  // B) Nöbet günü (dutyDay=1) olan öğretmende boş gün seçilirken nöbetsiz gün (0) boş bırakılmalı
  const pDuty = createBlankProject({ school: { name: 'Nöbet Koruma Okulu', daysPerWeek: 2, periodsPerDay: 4 } });
  pDuty.teachers.push(
    { id: 't_duty', revision: 1, updatedAt: '', deletedAt: null, name: 'Nöbetçi Öğrt', branch: 'Sosyal Bilgiler', dmax: 4, wmax: 20, wantFreeDays: 1, dutyDay: 1, av: {} }
  );
  pDuty.classes.push({ id: 'c_duty', revision: 1, updatedAt: '', deletedAt: null, name: '6/A', grade: 6, dmax: 4, closed: [] });
  pDuty.assignments.push(
    { id: 'a_duty', revision: 1, updatedAt: '', deletedAt: null, classId: 'c_duty', subjectKey: 'SOS', hours: 2, pattern: '2', teacherId: 't_duty', kind: 'zorunlu' }
  );
  const resDuty = await adapter.solve(buildSolverInput(pDuty, { timeLimitSeconds: 8, numWorkers: 2 }));
  assert.ok([SolverStatus.OPTIMAL, SolverStatus.FEASIBLE].includes(resDuty.status));
  assert.equal(resDuty.placements['a_duty:0'].day, 1, 'Ders öğretmenin nöbet günü olan 1. güne yerleşip 0. günü boş bırakmalı');
});

test('OR-Tools CP-SAT: Anlık yerleşen blok sayacı (PROGRESS_PLACEMENT) monoton akmalı ve improveMode pencereleri sıfırlamalı', async () => {
  const adapter = new OrToolsAdapter();
  const proj = generateRealisticSchool('very_small', { withClosedDays: false });
  const input = buildSolverInput(proj, {
    timeLimitSeconds: 15,
    streamPlacementProgress: true,
    stopWhenComplete: true,
    numWorkers: 2
  });

  const seenCounts = [];
  const res = await adapter.solve(input, {
    onProgress(prog) {
      if (typeof prog.assignedBlocks === 'number') {
        seenCounts.push(prog.assignedBlocks);
      }
    }
  });

  assert.equal(res.evaluation.validation.isValid, true);
  assert.ok(seenCounts.length >= 2, `En az 2 anlık blok ilerleme olayı gelmeliydi, gelen: ${JSON.stringify(seenCounts)}`);
  assert.ok(seenCounts[0] < input.blocks.length, `İlk ara ilerleme tam sayıdan küçük başlamalı (${seenCounts[0]} < ${input.blocks.length})`);
  for (let i = 1; i < seenCounts.length; i++) {
    assert.ok(seenCounts[i] >= seenCounts[i - 1], `Blok sayacı monoton artmalı: ${JSON.stringify(seenCounts)}`);
  }
  assert.equal(seenCounts[seenCounts.length - 1], input.blocks.length, 'Son blok sayacı toplam blok sayısına ulaşmalı');

  // B) improveMode=true: 3 pencereli (saat 0 ve saat 4) başlangıç yerleşimini 0 pencereye iyileştirmeli
  const pImp = createBlankProject({ school: { name: 'İyileştirme Test Okulu', daysPerWeek: 2, periodsPerDay: 5 } });
  pImp.teachers.push(
    { id: 't_imp', revision: 1, updatedAt: '', deletedAt: null, name: 'Pencereli Öğrt', branch: 'Matematik', dmax: 5, wmax: 20, av: {} }
  );
  pImp.classes.push(
    { id: 'c_a', revision: 1, updatedAt: '', deletedAt: null, name: '8/A', grade: 8, dmax: 5, closed: [] },
    { id: 'c_b', revision: 1, updatedAt: '', deletedAt: null, name: '8/B', grade: 8, dmax: 5, closed: [] }
  );
  pImp.assignments.push(
    { id: 'a_1', revision: 1, updatedAt: '', deletedAt: null, classId: 'c_a', subjectKey: 'MAT', hours: 1, pattern: '1', teacherId: 't_imp', kind: 'zorunlu' },
    { id: 'a_2', revision: 1, updatedAt: '', deletedAt: null, classId: 'c_b', subjectKey: 'MAT', hours: 1, pattern: '1', teacherId: 't_imp', kind: 'zorunlu' }
  );
  pImp.schedule = {
    placements: {
      'a_1:0': { day: 0, period: 0 },
      'a_2:0': { day: 0, period: 4 }
    }
  };
  const impInput = buildSolverInput(pImp, {
    timeLimitSeconds: 10,
    useHints: true,
    improveMode: true,
    autoImproveStop: true,
    objectivePriority: 'gaps_max'
  });
  const impRes = await adapter.solve(impInput);
  assert.equal(impRes.evaluation.validation.isValid, true);
  assert.equal(impRes.evaluation.validation.metrics.totalTeacherGaps, 0, 'improveMode 3 pencereli programı 0 pencereye indirmeli');
});
