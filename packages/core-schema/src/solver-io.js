import { parseBlockPattern, ConstraintLevel } from './constants.js';

/**
 * Görevlendirmeleri (assignments) tekil yerleştirilebilir bloklara (blocks) genişletir.
 * Her blok benzersiz `${assignment.id}:${blockIndex}` kimliğine sahiptir.
 */
export function expandAssignments(project) {
  const blocks = [];
  const P = Number(project.school.periodsPerDay || 7);

  for (const a of project.assignments || []) {
    if (a.deletedAt) continue;
    const parts = parseBlockPattern(a.pattern, a.hours);
    const subj = (project.subjects || {})[a.subjectKey] || {};

    const plMap = (project.placements && Object.keys(project.placements).length > 0)
      ? project.placements
      : (project.schedule?.placements || project.placements || {});

    parts.forEach((len, idx) => {
      const blockId = `${a.id}:${idx}`;
      const existing = plMap[blockId];
      blocks.push({
        blockId,
        assignmentId: a.id,
        blockIndex: idx,
        blockCount: parts.length,
        classId: a.classId,
        studentGroupId: a.studentGroupId || null,
        parallelGroupId: a.parallelGroupId || null,
        subjectKey: a.subjectKey,
        teacherId: a.teacherId || null,
        coTeacherIds: Array.isArray(a.coTeacherIds) ? a.coTeacherIds : [],
        length: Math.min(len, P),
        roomId: a.roomId || null,
        requiredRoomType: a.requiredRoomType || subj.requiredRoomType || null,
        allowMultipleSameDay: Boolean(a.allowMultipleSameDay),
        forbidAcrossLunch: subj.forbidAcrossLunch !== false,
        locked: Boolean(existing && existing.lock),
        lockedPlacement: existing && existing.lock
          ? { day: existing.day, period: existing.period, roomId: existing.roomId || null }
          : null,
        hintPlacement: existing && !existing.lock
          ? { day: existing.day, period: existing.period, roomId: existing.roomId || null }
          : null
      });
    });
  }
  return blocks;
}

/**
 * Tüm 6 optimizasyon motorunun (OR-Tools, Timefold, Choco, MiniZinc, SCIP, HiGHS)
 * ve bağımsız doğrulayıcının kullanacağı standart SolverInput JSON nesnesini üretir.
 */
export function buildSolverInput(project, options = {}) {
  const D = Number(project.school.daysPerWeek || 5);
  const P = Number(project.school.periodsPerDay || 7);
  const lunchAfter = Number(project.school.bellSchedule?.full?.lunchAfterPeriod || 0);
  const blocks = expandAssignments(project);

    const activeTeachers = (project.teachers || []).filter(t => !t.deletedAt);
  const activeClasses = (project.classes || []).filter(c => !c.deletedAt);
  const activeRooms = (project.rooms || []).filter(r => !r.deletedAt);
  const activeBuildings = (project.buildings || []).filter(b => !b.deletedAt);
  const activeConstraints = (project.constraints || []).filter(c => !c.deletedAt && c.enabled);

  const lockedAssignmentIds = new Set(blocks.filter(b => b.locked).map(b => b.assignmentId));
  const patternCandidates = [];
  for (const a of project.assignments || []) {
    if (a.deletedAt || lockedAssignmentIds.has(a.id)) continue;
    if (Array.isArray(a.candidatePatterns) && a.candidatePatterns.length > 1) {
      const subj = (project.subjects || {})[a.subjectKey] || {};
      patternCandidates.push({
        assignmentId: a.id,
        classId: a.classId,
        studentGroupId: a.studentGroupId || null,
        parallelGroupId: a.parallelGroupId || null,
        subjectKey: a.subjectKey,
        teacherId: a.teacherId || null,
        coTeacherIds: Array.isArray(a.coTeacherIds) ? a.coTeacherIds : [],
        hours: Number(a.hours || 1),
        roomId: a.roomId || null,
        requiredRoomType: a.requiredRoomType || subj.requiredRoomType || null,
        allowMultipleSameDay: Boolean(a.allowMultipleSameDay),
        forbidAcrossLunch: subj.forbidAcrossLunch !== false,
        candidatePatterns: a.candidatePatterns.map(String)
      });
    }
  }

  return {
    protocolVersion: '1.0.0',
    projectId: project.id,
    school: {
      name: project.school.name,
      daysPerWeek: D,
      periodsPerDay: P,
      totalSlots: D * P,
      educationMode: project.school.educationMode,
      lunchAfterPeriod: lunchAfter
    },
    buildings: activeBuildings.map(b => ({
      id: b.id,
      name: b.name,
      transitionPeriods: b.transitionPeriods || {}
    })),
    rooms: activeRooms.map(r => ({
      id: r.id,
      name: r.name,
      type: r.type,
      buildingId: r.buildingId || null,
      capacity: Number(r.capacity || 30),
      closedSlots: r.closed || []
    })),
    teachers: activeTeachers.map(t => ({
      id: t.id,
      name: t.name,
      branch: t.branch,
      dmin: Number(t.dmin || 0),
      dmax: Number(t.dmax || P),
      wmin: Number(t.wmin || 0),
      wmax: Number(t.wmax || D * P),
      cmax: Number(t.cmax || 0),
      maxDailyGaps: t.maxDailyGaps ?? null,
      maxWeeklyGaps: t.maxWeeklyGaps ?? null,
      maxDailyBuildingChanges: t.maxDailyBuildingChanges ?? null,
      maxWeeklyBuildingChanges: t.maxWeeklyBuildingChanges ?? null,
      preferredDays: t.preferredDays || [],
      avoidDays: t.avoidDays || [],
      dutyDay: (t.dutyDay != null && t.dutyDay !== '' && Number.isInteger(Number(t.dutyDay)) && Number(t.dutyDay) >= 0) ? Number(t.dutyDay) : null,
      wantFreeDays: Math.max(0, Math.min(D - 1, Number(t.wantFreeDays || 0))),
      compactDays: Boolean(t.compactDays),
      closedSlots: Object.entries(t.av || {}).filter(([, v]) => v === 1).map(([k]) => k),
      preferredFreeSlots: Object.entries(t.av || {}).filter(([, v]) => v === 2).map(([k]) => k)
    })),
    classes: activeClasses.map(c => ({
      id: c.id,
      name: c.name,
      grade: c.grade,
      shift: c.shift || 'full',
      studentCount: Number(c.studentCount || 30),
      homeRoomId: c.homeRoomId || null,
      dmin: Number(c.dmin || 0),
      dmax: Number(c.dmax || P),
      maxDailyGaps: c.maxDailyGaps ?? 0,
      maxWeeklyGaps: c.maxWeeklyGaps ?? 0,
      closedSlots: c.closed || []
    })),
    blocks,
    patternCandidates,
    constraints: activeConstraints.map(c => ({
      id: c.id,
      type: c.type,
      level: c.level || ConstraintLevel.HARD,
      weight: c.weight,
      params: c.params || {}
    })),
    options: {
      timeLimitSeconds: Number(options.timeLimitSeconds ?? project.ui?.timeSeconds ?? 120),
      numWorkers: Number(options.numWorkers || 0), // 0 = auto CPU cores
      seed: Number(options.seed ?? 42),
      useHints: options.useHints !== false,
      objectivePriority: options.objectivePriority || project.ui?.prio || 'gaps_max',
      passLevel: Number(options.passLevel ?? 1),
      autoFreeDayForOpenTeachers: Boolean(options.autoFreeDayForOpenTeachers || project.ui?.autoFreeDays),
      findPartialOnInfeasible: Boolean(options.findPartialOnInfeasible),
      stopWhenComplete: Boolean(options.stopWhenComplete),
      autoStopGraceSeconds: Number(options.autoStopGraceSeconds ?? 1.2),
      improveMode: Boolean(options.improveMode),
      autoImproveStop: Boolean(options.autoImproveStop),
      streamPlacementProgress: options.streamPlacementProgress !== false
    }
  };
}

/**
 * Motor alternatif blok örüntüsü (candidatePatterns) seçtiğinde SolverInput.blocks listesini
 * seçilen örüntülere göre günceller; böylece bağımsız doğrulayıcı tam blok kümesini denetler.
 */
export function applyChosenPatternsToInput(solverInput, chosenPatterns) {
  if (!solverInput || !chosenPatterns || typeof chosenPatterns !== 'object') return solverInput;
  const entries = Object.entries(chosenPatterns);
  if (!entries.length) return solverInput;
  const P = Number(solverInput.school?.periodsPerDay || 7);
  const candMap = new Map((solverInput.patternCandidates || []).map(pc => [pc.assignmentId, pc]));
  const changedIds = new Set(entries.map(([aid]) => aid));
  const nextBlocks = [];
  const emitted = new Set();

  for (const b of solverInput.blocks || []) {
    if (!changedIds.has(b.assignmentId)) {
      nextBlocks.push(b);
      continue;
    }
    if (emitted.has(b.assignmentId)) continue;
    emitted.add(b.assignmentId);
    const chosenStr = chosenPatterns[b.assignmentId];
    const meta = candMap.get(b.assignmentId) || b;
    const totalH = Number(meta.hours || 0) || solverInput.blocks.filter(x => x.assignmentId === b.assignmentId).reduce((s, x) => s + x.length, 0);
    const parts = parseBlockPattern(chosenStr, totalH);
    parts.forEach((len, idx) => {
      nextBlocks.push({
        blockId: `${b.assignmentId}:${idx}`,
        assignmentId: b.assignmentId,
        blockIndex: idx,
        blockCount: parts.length,
        classId: meta.classId,
        studentGroupId: meta.studentGroupId || null,
        parallelGroupId: meta.parallelGroupId || null,
        subjectKey: meta.subjectKey,
        teacherId: meta.teacherId || null,
        coTeacherIds: Array.isArray(meta.coTeacherIds) ? meta.coTeacherIds : [],
        length: Math.min(len, P),
        roomId: meta.roomId || null,
        requiredRoomType: meta.requiredRoomType || null,
        allowMultipleSameDay: Boolean(meta.allowMultipleSameDay),
        forbidAcrossLunch: meta.forbidAcrossLunch !== false,
        locked: false,
        lockedPlacement: null,
        hintPlacement: null
      });
    });
  }
  return { ...solverInput, blocks: nextBlocks };
}
