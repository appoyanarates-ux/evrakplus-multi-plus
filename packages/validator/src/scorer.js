import { ConstraintLevel } from '../../core-schema/src/constants.js';
import { validateSchedule } from './validator.js';

/**
 * Ortak 100 Puan Kalite Puanlama Sistemi.
 * Öncelik sırası:
 * 1. Sıfır zorunlu kural ihlali (geçersiz çizelge ASLA geçerli çizelgenin önüne geçemez)
 * 2. Bütün gerekli derslerin atanması
 * 3. Kullanıcı tercihlerinin karşılanması
 * 4. Öğretmen boşluklarının azaltılması
 * 5. Derslerin dengeli dağıtılması
 * 6. Bina geçişlerinin azaltılması
 * 7. Diğer esnek kuralların optimizasyonu
 */
export function evaluateSolution(solverInput, placements, rawStatus) {
  const validation = validateSchedule(solverInput, placements, rawStatus);
  const m = validation.metrics;

  // Geçersiz (zorunlu kural ihlalli) veya hiç ders atanmamış çözüm asla kalite puanı alamaz
  if (!validation.isHardValid || m.assignedBlocks === 0) {
    return {
      validation,
      qualityScore: 0,
      rankTier: 0, // 0 = geçersiz/boş, 1 = kısmi geçerli, 2 = tam geçerli
      breakdown: {
        completionScore: 0,
        preferenceScore: 0,
        teacherGapScore: 0,
        balanceScore: 0,
        buildingScore: 0,
        softConstraintScore: 0
      }
    };
  }

  // Tamamlanma oranı (40 puan taban; kısmi çözümler tier 1'de kalır)
  const completionRatio = m.totalBlocks > 0 ? m.assignedBlocks / m.totalBlocks : 0;
  const completionScore = completionRatio * 40;

  // Esnek ihlal yükleri (okul büyüklüğüne duyarlı, sıfıra kilitlenmeyen monoton ölçekleme)
  let prefBurden = 0;
  let softBurden = 0;
  for (const v of validation.softViolations) {
    if (v.level === ConstraintLevel.HIGH) {
      softBurden += 3.0;
    } else if (v.level === ConstraintLevel.NORMAL) {
      softBurden += 1.0;
    } else {
      prefBurden += v.code === 'HEAVY_SUBJECT_LATE' ? 0.35 : 2.0;
    }
  }
  const volumeScale = Math.max(1, (m.totalBlocks || 1) / 45);

  // Tercihler: 15 puan (0 ihlalde tam 15; ihlal arttıkça sıfıra yapışmadan kesintisiz azalır)
  const preferenceScore = prefBurden <= 0 ? 15 : (15 / (1 + prefBurden / (7.5 * volumeScale)));

  // Öğretmen boşlukları: 20 puan
  const teacherCount = Math.max(1, solverInput.teachers.length);
  const avgGapsPerTeacher = m.totalTeacherGaps / teacherCount;
  const teacherGapScore = avgGapsPerTeacher <= 0
    ? 20
    : (avgGapsPerTeacher <= 3 ? (20 - avgGapsPerTeacher * 5) : (5 / (1 + (avgGapsPerTeacher - 3) * 0.6)));

  // Günlere dengeli dağılım: 10 puan (öğretmenlerin günlük ders saatlerinin dengesi)
  const balanceScore = computeBalanceScore(solverInput, placements);

  // Bina geçişleri: 5 puan
  const buildingScore = m.totalBuildingChanges <= 0 ? 5 : (5 / (1 + (m.totalBuildingChanges * 0.12) / volumeScale));

  // Diğer esnek kurallar (HIGH/NORMAL): 10 puan (4 ihlal ile 15 ihlali ayırt eden asimptotik eğri)
  const softConstraintScore = softBurden <= 0 ? 10 : (10 / (1 + softBurden / (4.5 * volumeScale)));

  const rawTotal = completionScore + preferenceScore + teacherGapScore + balanceScore + buildingScore + softConstraintScore;
  const qualityScore = Math.round(Math.min(100, Math.max(0, rawTotal)) * 100) / 100;

  return {
    validation,
    qualityScore,
    rankTier: validation.isValid ? 2 : 1,
    breakdown: {
      completionScore: round2(completionScore),
      preferenceScore: round2(preferenceScore),
      teacherGapScore: round2(teacherGapScore),
      balanceScore: round2(balanceScore),
      buildingScore: round2(buildingScore),
      softConstraintScore: round2(softConstraintScore)
    }
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function computeBalanceScore(solverInput, placements) {
  const D = solverInput.school.daysPerWeek;
  if (!solverInput.teachers.length || D <= 1) return 10;

  const perTeacherDay = new Map();
  for (const b of solverInput.blocks) {
    const pl = placements?.[b.blockId];
    if (!pl || !b.teacherId) continue;
    const arr = perTeacherDay.get(b.teacherId) || new Array(D).fill(0);
    if (pl.day >= 0 && pl.day < D) arr[pl.day] += b.length;
    perTeacherDay.set(b.teacherId, arr);
  }

  let sumStd = 0;
  let count = 0;
  for (const arr of perTeacherDay.values()) {
    const active = arr.filter(x => x > 0);
    if (active.length <= 1) continue;
    const mean = active.reduce((a, b) => a + b, 0) / active.length;
    const variance = active.reduce((a, b) => a + (b - mean) ** 2, 0) / active.length;
    sumStd += Math.sqrt(variance);
    count++;
  }
  if (!count) return 10;
  const avgStd = sumStd / count;
  return Math.max(0, 10 - avgStd * 2.5);
}

/**
 * İki değerlendirilmiş çözümü karşılaştırır (>0 ise `a` daha iyi, <0 ise `b` daha iyi).
 * Geçersiz çözüm ASLA geçerli çözümün önüne geçemez.
 */
export function compareEvaluations(a, b) {
  if (a.rankTier !== b.rankTier) return a.rankTier - b.rankTier;
  if (a.validation.metrics.hardViolationCount !== b.validation.metrics.hardViolationCount) {
    return b.validation.metrics.hardViolationCount - a.validation.metrics.hardViolationCount;
  }
  const aComplete = Boolean(a.validation.isComplete);
  const bComplete = Boolean(b.validation.isComplete);
  if (aComplete !== bComplete) return aComplete ? 1 : -1;
  if (!aComplete) {
    const aHoursRatio = a.validation.metrics.totalHours > 0 ? a.validation.metrics.assignedHours / a.validation.metrics.totalHours : 0;
    const bHoursRatio = b.validation.metrics.totalHours > 0 ? b.validation.metrics.assignedHours / b.validation.metrics.totalHours : 0;
    if (Math.abs(aHoursRatio - bHoursRatio) > 1e-9) return aHoursRatio - bHoursRatio;
    const aBlkRatio = a.validation.metrics.totalBlocks > 0 ? a.validation.metrics.assignedBlocks / a.validation.metrics.totalBlocks : 0;
    const bBlkRatio = b.validation.metrics.totalBlocks > 0 ? b.validation.metrics.assignedBlocks / b.validation.metrics.totalBlocks : 0;
    if (Math.abs(aBlkRatio - bBlkRatio) > 1e-9) return aBlkRatio - bBlkRatio;
    if (a.validation.metrics.assignedBlocks !== b.validation.metrics.assignedBlocks) {
      return a.validation.metrics.assignedBlocks - b.validation.metrics.assignedBlocks;
    }
  }
  if (a.qualityScore !== b.qualityScore) {
    return a.qualityScore - b.qualityScore;
  }
  if (a.validation.metrics.totalTeacherGaps !== b.validation.metrics.totalTeacherGaps) {
    return b.validation.metrics.totalTeacherGaps - a.validation.metrics.totalTeacherGaps;
  }
  if ((a.validation.metrics.totalTeacherFreeDays || 0) !== (b.validation.metrics.totalTeacherFreeDays || 0)) {
    return (a.validation.metrics.totalTeacherFreeDays || 0) - (b.validation.metrics.totalTeacherFreeDays || 0);
  }
  if (a.validation.metrics.totalClassGaps !== b.validation.metrics.totalClassGaps) {
    return b.validation.metrics.totalClassGaps - a.validation.metrics.totalClassGaps;
  }
  return b.validation.metrics.softViolationCount - a.validation.metrics.softViolationCount;
}
