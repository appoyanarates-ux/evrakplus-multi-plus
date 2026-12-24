/**
 * Standart SolverInput JSON verisinden otomatik MiniZinc .dzn veri dosyasi uretir.
 */
export function generateDzn(solverInput) {
  const D = solverInput.school.daysPerWeek;
  const P = solverInput.school.periodsPerDay;
  const lunchAfter = solverInput.school.lunchAfterPeriod || 0;
  const blocks = solverInput.blocks || [];
  const B = blocks.length;

  const teacherIdx = new Map();
  const teachers = solverInput.teachers || [];
  teachers.forEach((t, i) => teacherIdx.set(t.id, i + 1));

  const classIdx = new Map();
  const classMap = new Map();
  (solverInput.classes || []).forEach((c, i) => {
    classIdx.set(c.id, i + 1);
    classMap.set(c.id, c);
  });
  const teacherMap = new Map(teachers.map(t => [t.id, t]));

  const sgIdx = new Map();
  let nextSg = 1;
  const assignIdx = new Map();
  let nextAssign = 1;

  const constraints = solverInput.constraints || [];
  const diffDaysHard = constraints.some(c => c.type === 'subject_diff_days' && c.level === 'HARD');
  const lunchHard = constraints.some(c => c.type === 'block_no_across_lunch' && c.level === 'HARD');
  const tcDiffHard = constraints.some(c => c.type === 'teacher_class_diff_days' && c.level === 'HARD');
  const tcGapHard = constraints.some(c => c.type === 'teacher_class_no_adjacent' && c.level === 'HARD');
  let tcMaxHard = 0;
  for (const c of constraints) {
    if (c.type === 'teacher_class_daily_max_hours' && c.level === 'HARD') {
      const mh = Math.max(1, Math.floor(Number(c.params?.maxHours || 2)));
      tcMaxHard = tcMaxHard > 0 ? Math.min(tcMaxHard, mh) : mh;
    }
  }

  const forbidMap = new Map();
  const pairRules = [];
  const heavySet = new Set();
  let heavyHardLateStart = P;
  for (const c of constraints) {
    if (c.type === 'subject_forbid_periods' && c.level === 'HARD') {
      const sk = c.params?.subjectKey;
      if (!forbidMap.has(sk)) forbidMap.set(sk, new Set());
      for (const pp of c.params?.periods || []) forbidMap.get(sk).add(Number(pp));
    } else if (c.type === 'subject_pair_diff_day' && c.level === 'HARD') {
      if (c.params?.subjectA && c.params?.subjectB) pairRules.push([c.params.subjectA, c.params.subjectB]);
    } else if (c.type === 'heavy_subjects_morning' && c.level === 'HARD' && P >= 5) {
      for (const sk of c.params?.subjectKeys || []) heavySet.add(String(sk));
      heavyHardLateStart = Math.min(heavyHardLateStart, Math.max(1, Number(c.params?.lateStartPeriod ?? (P - 2))));
    }
  }
  const classHeavyFitHard = new Set();
  if (heavySet.size > 0 && heavyHardLateStart < P) {
    for (const c of solverInput.classes || []) {
      const cl = new Set(c.closedSlots || []);
      let nonLateCap = 0;
      for (let d = 0; d < D; d++) for (let p = 0; p < heavyHardLateStart; p++) if (!cl.has(`${d}-${p}`)) nonLateCap++;
      const heavyHrs = blocks.filter(b => b.classId === c.id && heavySet.has(b.subjectKey)).reduce((s, b) => s + Number(b.length || 1), 0);
      if (heavyHrs <= nonLateCap) classHeavyFitHard.add(c.id);
    }
  }

  const lengths = [];
  const teacherOf = [];
  const classOf = [];
  const studentGroupOf = [];
  const assignmentOf = [];
  const blockCountOf = [];
  const allowMultiSameDay = [];
  const validSlots = [];

  for (let i = 0; i < B; i++) {
    const b = blocks[i];
    const len = Number(b.length || 1);
    if (tcMaxHard > 0 && (b.teacherId || (b.coTeacherIds && b.coTeacherIds.length)) && len > tcMaxHard) {
      return { infeasible: true, reason: `Blok ${b.blockId} uzunlugu (${len}) gunluk azami siniri (${tcMaxHard}) asiyor.` };
    }
    lengths.push(len);
    teacherOf.push(b.teacherId && teacherIdx.has(b.teacherId) ? teacherIdx.get(b.teacherId) : 0);
    classOf.push(classIdx.get(b.classId) || 1);

    if (b.studentGroupId) {
      if (!sgIdx.has(b.studentGroupId)) sgIdx.set(b.studentGroupId, nextSg++);
      studentGroupOf.push(sgIdx.get(b.studentGroupId));
    } else {
      studentGroupOf.push(0);
    }

    if (!assignIdx.has(b.assignmentId)) assignIdx.set(b.assignmentId, nextAssign++);
    assignmentOf.push(assignIdx.get(b.assignmentId));
    blockCountOf.push(Number(b.blockCount || 1));
    allowMultiSameDay.push(Boolean(b.allowMultipleSameDay));

    const cls = classMap.get(b.classId);
    const closed = new Set(cls?.closedSlots || []);
    const t = b.teacherId ? teacherMap.get(b.teacherId) : null;
    if (t) for (const s of t.closedSlots || []) closed.add(s);
    const forbidP = forbidMap.get(b.subjectKey) || new Set();

    const locked = Boolean(b.locked && b.lockedPlacement);
    const lockD = locked ? b.lockedPlacement.day : -1;
    const lockP = locked ? b.lockedPlacement.period : -1;

    const slots = [];
    for (let d = 0; d < D; d++) {
      for (let p = 0; p + len <= P; p++) {
        if (locked && (d !== lockD || p !== lockP)) continue;
        if (lunchHard && b.forbidAcrossLunch && lunchAfter > 0 && p < lunchAfter && p + len > lunchAfter) continue;
        let ok = true;
        const enforceHeavy = classHeavyFitHard.has(b.classId) && heavySet.has(b.subjectKey);
        for (let k = 0; k < len; k++) {
          if (closed.has(`${d}-${p + k}`) || forbidP.has(p + k) || (enforceHeavy && (p + k) >= heavyHardLateStart)) {
            ok = false;
            break;
          }
        }
        if (ok) slots.push(d * P + p);
      }
    }
    if (slots.length === 0) {
      return { infeasible: true, reason: `Blok ${b.blockId} icin uygun saat yok.` };
    }
    validSlots.push(`{${slots.join(',')}}`);
  }

  // Paralel ciftler
  const parallelPairs = [];
  const byPg = new Map();
  blocks.forEach((b, i) => {
    if (b.parallelGroupId) {
      if (!byPg.has(b.parallelGroupId)) byPg.set(b.parallelGroupId, []);
      byPg.get(b.parallelGroupId).push(i + 1);
    }
  });
  for (const list of byPg.values()) {
    for (let k = 1; k < list.length; k++) parallelPairs.push([list[0], list[k]]);
  }

  // Iki ders ayni gun ciftleri
  const subjectPairs = [];
  for (const [sa, sb] of pairRules) {
    for (let i = 0; i < B; i++) {
      for (let j = i + 1; j < B; j++) {
        if (blocks[i].classId !== blocks[j].classId) continue;
        const si = blocks[i].subjectKey;
        const sj = blocks[j].subjectKey;
        if ((si === sa && sj === sb) || (si === sb && sj === sa)) {
          subjectPairs.push([i + 1, j + 1]);
        }
      }
    }
  }

  // Ogretmen-sinif ayni gun olmama ve art arda gelmeme ciftleri
  const tcGroups = new Map();
  blocks.forEach((b, i) => {
    const tids = [b.teacherId, ...(b.coTeacherIds || [])].filter(Boolean);
    for (const tid of tids) {
      const key = `${tid}|${b.classId}`;
      if (!tcGroups.has(key)) tcGroups.set(key, []);
      tcGroups.get(key).push(i);
    }
  });
  const tcDiffPairs = [];
  const tcGapPairs = [];
  const tcMaxGroups = [];
  for (const list of tcGroups.values()) {
    if (tcMaxHard > 0) {
      const totHrs = list.reduce((s, idx) => s + Number(blocks[idx].length || 1), 0);
      if (totHrs > tcMaxHard) {
        tcMaxGroups.push(`{${list.map(idx => idx + 1).join(',')}}`);
      }
    }
    if (list.length < 2) continue;
    if (tcDiffHard && list.length <= D) {
      for (let a = 0; a < list.length; a++) {
        for (let b = a + 1; b < list.length; b++) tcDiffPairs.push([list[a] + 1, list[b] + 1]);
      }
    }
    if (tcGapHard) {
      for (let a = 0; a < list.length; a++) {
        for (let b = a + 1; b < list.length; b++) tcGapPairs.push([list[a] + 1, list[b] + 1]);
      }
    }
  }

  const numTeachers = Math.max(1, teachers.length);
  const teacherDmax = teachers.length
    ? teachers.map(t => Number(t.dmax || P))
    : [P];

  const formatPairs = pairs =>
    pairs.length === 0
      ? 'array2d(1..0, 1..2, [])'
      : `array2d(1..${pairs.length}, 1..2, [${pairs.flat().join(',')}])`;

  const lines = [
    `D = ${D};`,
    `P = ${P};`,
    `B = ${B};`,
    `numTeachers = ${numTeachers};`,
    `diffDaysHard = ${diffDaysHard ? 'true' : 'false'};`,
    `lengths = [${lengths.join(',')}];`,
    `teacherOf = [${teacherOf.join(',')}];`,
    `classOf = [${classOf.join(',')}];`,
    `studentGroupOf = [${studentGroupOf.join(',')}];`,
    `assignmentOf = [${assignmentOf.join(',')}];`,
    `blockCountOf = [${blockCountOf.join(',')}];`,
    `allowMultiSameDay = [${allowMultiSameDay.map(v => (v ? 'true' : 'false')).join(',')}];`,
    `validSlots = [${validSlots.join(', ')}];`,
    `teacherDmax = [${teacherDmax.join(',')}];`,
    `numParallelPairs = ${parallelPairs.length};`,
    `parallelPairs = ${formatPairs(parallelPairs)};`,
    `numSubjectPairs = ${subjectPairs.length};`,
    `subjectPairs = ${formatPairs(subjectPairs)};`,
    `numTcDiffPairs = ${tcDiffPairs.length};`,
    `tcDiffPairs = ${formatPairs(tcDiffPairs)};`,
    `numTcGapPairs = ${tcGapPairs.length};`,
    `tcGapPairs = ${formatPairs(tcGapPairs)};`,
    `tcMaxHard = ${tcMaxHard};`,
    `numTcMaxGroups = ${tcMaxGroups.length};`,
    `tcMaxGroups = [${tcMaxGroups.join(', ')}];`
  ];

  return { infeasible: false, dzn: lines.join('\n') + '\n' };
}
