import { DAYS_TR } from '../../core-schema/src/constants.js';

/**
 * PASS 0: Veri ve Model Ön Kontrolü.
 * Eski Çarşaf'taki Hall koşulu gün grubu kapasite kontrolü dahil tüm ön kontrolleri çalıştırır.
 */
export function runPrecheck(solverInput) {
  const issues = [];
  const D = solverInput.school.daysPerWeek;
  const P = solverInput.school.periodsPerDay;

  const teacherLoad = new Map();
  const classLoad = new Map();

  for (const b of solverInput.blocks) {
    if (b.teacherId) teacherLoad.set(b.teacherId, (teacherLoad.get(b.teacherId) || 0) + b.length);
    else {
      issues.push({
        level: 'error',
        code: 'NO_TEACHER',
        message: `Öğretmen atanmamış ders bloğu var (${b.blockId}).`,
        blockId: b.blockId
      });
    }
    if (!b.studentGroupId) {
      classLoad.set(b.classId, (classLoad.get(b.classId) || 0) + b.length);
    }
  }

  // Öğretmen kapasite kontrolü
  const teacherOpenPerDay = new Map();
  for (const t of solverInput.teachers) {
    const load = teacherLoad.get(t.id) || 0;
    const closed = new Set(t.closedSlots || []);
    const per = [];
    let openTot = 0;
    for (let d = 0; d < D; d++) {
      let o = 0;
      for (let p = 0; p < P; p++) if (!closed.has(`${d}-${p}`)) o++;
      const eff = Math.min(o, t.dmax || P);
      per.push(eff);
      openTot += eff;
    }
    teacherOpenPerDay.set(t.id, per);

    if (load > openTot) {
      issues.push({
        level: 'error',
        code: 'TEACHER_OVERLOAD',
        message: `${t.name}: ${load} saat dersi var ancak açık kapasitesi ${openTot} saat.`,
        teacherId: t.id
      });
    } else if (load > 0 && load === openTot) {
      issues.push({
        level: 'warning',
        code: 'TEACHER_TIGHT',
        message: `${t.name}: ${load}/${openTot} saat — hiç boşluk esnekliği yok.`,
        teacherId: t.id
      });
    }
  }

  // Sınıf kapasite kontrolü
  const classOpenPerDay = new Map();
  for (const c of solverInput.classes) {
    const load = classLoad.get(c.id) || 0;
    const closed = new Set(c.closedSlots || []);
    const per = [];
    let openTot = 0;
    for (let d = 0; d < D; d++) {
      let o = 0;
      for (let p = 0; p < P; p++) if (!closed.has(`${d}-${p}`)) o++;
      const eff = Math.min(o, c.dmax || P);
      per.push(eff);
      openTot += eff;
    }
    classOpenPerDay.set(c.id, per);

    if (load > openTot) {
      issues.push({
        level: 'error',
        code: 'CLASS_OVERLOAD',
        message: `${c.name}: ${load} saat dersi var ancak sınıfın açık saati ${openTot}.`,
        classId: c.id
      });
    }
  }

  // Hall Koşulu: Gün grubu toplam arz-talep kontrolü (D <= 6 için 2^D - 1 alt küme)
  if (D <= 6 && solverInput.classes.length > 0 && solverInput.teachers.length > 0) {
    const foundMasks = [];
    for (let mask = 1; mask < (1 << D); mask++) {
      if (foundMasks.some(f => (f & mask) === f)) continue;

      let demand = 0;
      let room = 0;
      for (const c of solverInput.classes) {
        const per = classOpenPerDay.get(c.id) || [];
        let inD = 0, outD = 0;
        for (let d = 0; d < D; d++) {
          if ((mask >> d) & 1) inD += per[d];
          else outD += per[d];
        }
        room += inD;
        demand += Math.max(0, (classLoad.get(c.id) || 0) - outD);
      }

      let supply = 0;
      let teacherNeed = 0;
      for (const t of solverInput.teachers) {
        const load = teacherLoad.get(t.id) || 0;
        if (!load) continue;
        const per = teacherOpenPerDay.get(t.id) || [];
        let inD = 0, outD = 0;
        for (let d = 0; d < D; d++) {
          if ((mask >> d) & 1) inD += per[d];
          else outD += per[d];
        }
        supply += Math.min(load, inD);
        teacherNeed += Math.max(0, load - outD);
      }

      const dayNames = [];
      for (let d = 0; d < D; d++) if ((mask >> d) & 1) dayNames.push(DAYS_TR[d] || `Gün ${d + 1}`);

      if (demand > supply) {
        foundMasks.push(mask);
        issues.push({
          level: 'error',
          code: 'HALL_DAY_GROUP_SHORTAGE',
          message: `${dayNames.join(', ')}: Sınıfların en az ${demand} saat derse ihtiyacı var, ancak açık öğretmen kapasitesi ${supply} saat (${demand - supply} saat eksik).`
        });
      } else if (teacherNeed > room) {
        foundMasks.push(mask);
        issues.push({
          level: 'error',
          code: 'HALL_TEACHER_OVERFLOW',
          message: `${dayNames.join(', ')}: Öğretmenler bu günlere en az ${teacherNeed} saat koymak zorunda, ancak sınıfların toplam açık saati ${room}.`
        });
      }
    }
  }

  // Blok Paritesi / Bitişik Paketleme Kapasite Kontrolü (sabit uzun blokların açık bitişik aralıklara sığıp sığmadığı)
  const lunchAfter = Number(solverInput.school.lunchAfterPeriod || 0);
  const lunchHard = (solverInput.constraints || []).some(
    c => c.type === 'block_no_across_lunch' && String(c.level || 'HARD').toUpperCase() === 'HARD'
  );
  const patCandMap = new Map();
  if (Array.isArray(solverInput.patternCandidates)) {
    for (const pc of solverInput.patternCandidates) {
      if (pc?.assignmentId && Array.isArray(pc.candidatePatterns)) {
        patCandMap.set(pc.assignmentId, pc.candidatePatterns);
      }
    }
  } else if (solverInput.patternCandidates && typeof solverInput.patternCandidates === 'object') {
    for (const [aid, cands] of Object.entries(solverInput.patternCandidates)) {
      if (Array.isArray(cands)) patCandMap.set(aid, cands);
    }
  }

  function parsePatternParts(pat) {
    if (Array.isArray(pat)) return pat.map(Number).filter(n => n > 0);
    return String(pat).split('+').map(Number).filter(n => n > 0);
  }

  function openSegmentsForDay(closedSet, d, splitLunch) {
    const segs = [];
    let run = 0;
    for (let p = 0; p < P; p++) {
      if (splitLunch && lunchAfter > 0 && p === lunchAfter && run > 0) {
        segs.push(run);
        run = 0;
      }
      if (!closedSet.has(`${d}-${p}`)) {
        run++;
      } else if (run > 0) {
        segs.push(run);
        run = 0;
      }
    }
    if (run > 0) segs.push(run);
    return segs;
  }

  function maxBlocksOfMinLen(closedArr, dmaxVal, minLen, splitLunch) {
    const closedSet = new Set(closedArr || []);
    const effDmax = Number(dmaxVal) > 0 ? Math.min(P, Number(dmaxVal)) : P;
    let total = 0;
    for (let d = 0; d < D; d++) {
      const segs = openSegmentsForDay(closedSet, d, splitLunch);
      let dayCap = 0;
      for (const s of segs) dayCap += Math.floor(s / minLen);
      total += Math.min(Math.floor(effDmax / minLen), dayCap);
    }
    return total;
  }

  // Atamaya göre minimum L+ blok ihtiyacı (auto blok adayları varsa en esnek adayın minimumu)
  const blocksByClassAid = new Map();
  const blocksByTeacherAid = new Map();
  for (const b of solverInput.blocks) {
    if (!b.studentGroupId) {
      if (!blocksByClassAid.has(b.classId)) blocksByClassAid.set(b.classId, new Map());
      const cm = blocksByClassAid.get(b.classId);
      if (!cm.has(b.assignmentId)) cm.set(b.assignmentId, []);
      cm.get(b.assignmentId).push(b);
    }
    const tids = [b.teacherId, ...(b.coTeacherIds || [])].filter(Boolean);
    for (const tid of tids) {
      if (!blocksByTeacherAid.has(tid)) blocksByTeacherAid.set(tid, new Map());
      const tm = blocksByTeacherAid.get(tid);
      if (!tm.has(b.assignmentId)) tm.set(b.assignmentId, []);
      tm.get(b.assignmentId).push(b);
    }
  }

  function minBlocksNeedGe(aidMap, minLen) {
    let need = 0;
    for (const [aid, blist] of aidMap.entries()) {
      const cands = patCandMap.get(aid);
      if (Array.isArray(cands) && cands.length > 1) {
        let bestMin = Infinity;
        for (const pat of cands) {
          const cnt = parsePatternParts(pat).filter(len => len >= minLen).length;
          if (cnt < bestMin) bestMin = cnt;
        }
        need += Number.isFinite(bestMin) ? bestMin : 0;
      } else {
        for (const b of blist) {
          if (Array.isArray(b.patternCandidates) && b.patternCandidates.length > 1) {
            const minBlk = Math.min(...b.patternCandidates.map(pat => parsePatternParts(pat).filter(len => len >= minLen).length));
            need += Number.isFinite(minBlk) ? minBlk : 0;
          } else if (Number(b.length) >= minLen) {
            need++;
          }
        }
      }
    }
    return need;
  }

  for (const c of solverInput.classes) {
    const aidMap = blocksByClassAid.get(c.id);
    if (!aidMap) continue;
    for (let minLen = 2; minLen <= P; minLen++) {
      const need = minBlocksNeedGe(aidMap, minLen);
      if (need <= 0) continue;
      const cap = maxBlocksOfMinLen(c.closedSlots, c.dmax, minLen, lunchHard);
      if (need > cap) {
        issues.push({
          level: 'error',
          code: 'CLASS_BLOCK_PARITY_OVERFLOW',
          message: `${c.name}: En az ${need} adet ${minLen}+ saatlik blok var, ancak açık bitişik saatlere en fazla ${cap} adet sığabilir (${need - cap} fazla). Bazı blokları 1+1'e bölün.`,
          classId: c.id
        });
        break;
      }
    }
  }

  for (const t of solverInput.teachers) {
    const aidMap = blocksByTeacherAid.get(t.id);
    if (!aidMap) continue;
    for (let minLen = 2; minLen <= P; minLen++) {
      const need = minBlocksNeedGe(aidMap, minLen);
      if (need <= 0) continue;
      const cap = maxBlocksOfMinLen(t.closedSlots, t.dmax, minLen, lunchHard);
      if (need > cap) {
        issues.push({
          level: 'error',
          code: 'TEACHER_BLOCK_PARITY_OVERFLOW',
          message: `${t.name}: En az ${need} adet ${minLen}+ saatlik blok atanmış, ancak öğretmenin açık bitişik saatlerine en fazla ${cap} adet sığabilir (${need - cap} fazla).`,
          teacherId: t.id
        });
        break;
      }
    }
  }

  // Zorunlu (HARD) teacher_class_diff_days ve teacher_class_daily_max_hours için öğretmen-sınıf kontrolü
  const tcDiffHard = (solverInput.constraints || []).some(
    c => c.type === 'teacher_class_diff_days' && String(c.level || 'HIGH').toUpperCase() === 'HARD'
  );
  const tcMaxHardRule = (solverInput.constraints || []).find(
    c => c.type === 'teacher_class_daily_max_hours' && String(c.level || 'HIGH').toUpperCase() === 'HARD'
  );
  const tcMaxHours = tcMaxHardRule ? Math.max(1, Math.floor(Number(tcMaxHardRule.params?.maxHours || 2))) : 0;
  if (tcDiffHard || tcMaxHours > 0) {
    const tcAidMap = new Map();
    for (const b of solverInput.blocks) {
      for (const tid of [b.teacherId, ...(b.coTeacherIds || [])].filter(Boolean)) {
        const k = `${tid}|${b.classId}`;
        if (!tcAidMap.has(k)) tcAidMap.set(k, new Map());
        const am = tcAidMap.get(k);
        if (!am.has(b.assignmentId)) am.set(b.assignmentId, []);
        am.get(b.assignmentId).push(b);
      }
    }
    const tById = new Map(solverInput.teachers.map(t => [t.id, t]));
    const cById = new Map(solverInput.classes.map(c => [c.id, c]));
    for (const [k, am] of tcAidMap.entries()) {
      const [tid, cid] = k.split('|');
      const tPer = teacherOpenPerDay.get(tid) || [];
      const cPer = classOpenPerDay.get(cid) || [];
      let jointOpenDays = 0;
      for (let d = 0; d < D; d++) {
        if ((tPer[d] || 0) > 0 && (cPer[d] || 0) > 0) jointOpenDays++;
      }

      if (tcMaxHours > 0) {
        const overBlocks = minBlocksNeedGe(am, tcMaxHours + 1);
        let pairHours = 0;
        for (const blist of am.values()) {
          for (const b of blist) pairHours += Number(b.length || 0);
        }
        if (overBlocks > 0) {
          issues.push({
            level: 'error',
            code: 'TEACHER_CLASS_DAILY_HOURS_BLOCK_OVERFLOW',
            message: `${tById.get(tid)?.name || tid} öğretmeninin ${cById.get(cid)?.name || cid} sınıfında ${tcMaxHours} saatten uzun ders bloğu var; Zorunlu günlük azami ${tcMaxHours} saat kuralıyla yerleşemez.`,
            teacherId: tid,
            classId: cid
          });
        } else if (pairHours > jointOpenDays * tcMaxHours) {
          issues.push({
            level: 'error',
            code: 'TEACHER_CLASS_DAILY_HOURS_OVERFLOW',
            message: `${tById.get(tid)?.name || tid} öğretmeninin ${cById.get(cid)?.name || cid} sınıfında toplam ${pairHours} saat dersi var, ancak ortak açık gün sayısı ${jointOpenDays} ve Zorunlu günlük azami sınır ${tcMaxHours} saat (en fazla ${jointOpenDays * tcMaxHours} saat sığabilir).`,
            teacherId: tid,
            classId: cid
          });
        }
      }

      if (tcDiffHard) {
        const minBlocks = minBlocksNeedGe(am, 1);
        if (minBlocks < 2 || minBlocks > D) continue;
        if (minBlocks > jointOpenDays) {
          issues.push({
            level: 'error',
            code: 'TEACHER_CLASS_DIFF_DAY_OVERFLOW',
            message: `${tById.get(tid)?.name || tid} öğretmeninin ${cById.get(cid)?.name || cid} sınıfında en az ${minBlocks} ayrı ders bloğu var, ancak ortak açık gün sayısı yalnızca ${jointOpenDays}. Zorunlu tek-giriş kuralı ile çözülemez.`,
            teacherId: tid,
            classId: cid
          });
        }
      }
    }
  }

  return {
    passed: !issues.some(i => i.level === 'error'),
    errorCount: issues.filter(i => i.level === 'error').length,
    warningCount: issues.filter(i => i.level === 'warning').length,
    issues
  };
}
