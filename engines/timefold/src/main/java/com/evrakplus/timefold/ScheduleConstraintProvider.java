package com.evrakplus.timefold;

import ai.timefold.solver.core.api.score.buildin.hardmediumsoft.HardMediumSoftScore;
import ai.timefold.solver.core.api.score.stream.Constraint;
import ai.timefold.solver.core.api.score.stream.ConstraintCollectors;
import ai.timefold.solver.core.api.score.stream.ConstraintFactory;
import ai.timefold.solver.core.api.score.stream.ConstraintProvider;
import ai.timefold.solver.core.api.score.stream.Joiners;

import java.util.List;

public class ScheduleConstraintProvider implements ConstraintProvider {

    @Override
    public Constraint[] defineConstraints(ConstraintFactory cf) {
        return new Constraint[] {
            // HARD constraints
            slotUnavailable(cf),
            teacherConflict(cf),
            classConflict(cf),
            roomConflict(cf),
            subjectDiffDays(cf),
            subjectPairDiffDay(cf),
            teacherClassDiffDaysHard(cf),
            teacherClassNoAdjacentHard(cf),
            teacherClassDailyMaxHoursHard(cf),
            parallelGroupSync(cf),
            teacherDailyMax(cf),
            teacherConsecutiveMax(cf),
            classDailyMax(cf),
            // MEDIUM constraints
            lunchAcrossSoft(cf),
            // SOFT constraints
            subjectDiffDaysSoft(cf),
            subjectPairDiffDaySoft(cf),
            teacherClassDiffDaysSoft(cf),
            teacherClassNoAdjacentSoft(cf),
            teacherClassDailyMaxHoursSoft(cf),
            softSlotAndHeavyMorning(cf),
            teacherFreeDaysTarget(cf),
            teacherPreferredFree(cf),
            teacherAvoidDay(cf),
            teacherDailyGaps(cf),
            classDailyGaps(cf)
        };
    }

    private Constraint slotUnavailable(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.countUnavailableViolations() > 0)
            .penalize(HardMediumSoftScore.ONE_HARD, LessonBlock::countUnavailableViolations)
            .asConstraint("slotUnavailable");
    }

    private Constraint teacherConflict(ConstraintFactory cf) {
        return cf.forEachUniquePair(LessonBlock.class,
                Joiners.equal(LessonBlock::getTeacherId),
                Joiners.equal(b -> b.getTimeslot().getDay()))
            .filter((a, b) -> a.getTeacherId() != null && !a.getTeacherId().isEmpty() && a.overlapsWith(b))
            .penalize(HardMediumSoftScore.ONE_HARD)
            .asConstraint("teacherConflict");
    }

    private Constraint classConflict(ConstraintFactory cf) {
        return cf.forEachUniquePair(LessonBlock.class,
                Joiners.equal(LessonBlock::getClassId),
                Joiners.equal(b -> b.getTimeslot().getDay()))
            .filter((a, b) -> a.conflictsClassGroup(b) && a.overlapsWith(b))
            .penalize(HardMediumSoftScore.ONE_HARD)
            .asConstraint("classConflict");
    }

    private Constraint roomConflict(ConstraintFactory cf) {
        return cf.forEachUniquePair(LessonBlock.class,
                Joiners.equal(LessonBlock::getRoomId),
                Joiners.equal(b -> b.getTimeslot().getDay()))
            .filter((a, b) -> a.getRoomId() != null && !a.getRoomId().isEmpty() && a.overlapsWith(b))
            .penalize(HardMediumSoftScore.ONE_HARD)
            .asConstraint("roomConflict");
    }

    private Constraint subjectDiffDays(ConstraintFactory cf) {
        return cf.forEachUniquePair(LessonBlock.class,
                Joiners.equal(LessonBlock::getAssignmentId),
                Joiners.equal(b -> b.getTimeslot().getDay()))
            .filter((a, b) -> a.isDiffDaysHard() && !a.isAllowMultipleSameDay())
            .penalize(HardMediumSoftScore.ONE_HARD)
            .asConstraint("subjectDiffDays");
    }

    private Constraint subjectPairDiffDay(ConstraintFactory cf) {
        return cf.forEachUniquePair(LessonBlock.class,
                Joiners.equal(LessonBlock::getClassId),
                Joiners.equal(b -> b.getTimeslot().getDay()))
            .filter((a, b) -> a.getPairConflictSubjects().contains(b.getSubjectKey()))
            .penalize(HardMediumSoftScore.ONE_HARD)
            .asConstraint("subjectPairDiffDay");
    }

    private Constraint teacherClassDiffDaysHard(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.isTcDiffHard() && b.getTeacherId() != null && !b.getTeacherId().isEmpty())
            .groupBy(b -> b.getTeacherId() + "|" + b.getClassId(),
                     b -> b.getTimeslot().getDay(),
                     ConstraintCollectors.toList())
            .filter((tcKey, day, list) -> list.size() > list.get(0).getTcHardCap())
            .penalize(HardMediumSoftScore.ONE_HARD, (tcKey, day, list) -> list.size() - list.get(0).getTcHardCap())
            .asConstraint("teacherClassDiffDaysHard");
    }

    private Constraint teacherClassNoAdjacentHard(ConstraintFactory cf) {
        return cf.forEachUniquePair(LessonBlock.class,
                Joiners.equal(LessonBlock::getTeacherId),
                Joiners.equal(LessonBlock::getClassId),
                Joiners.equal(b -> b.getTimeslot().getDay()))
            .filter((a, b) -> a.isTcGapHard() && a.getTeacherId() != null && !a.getTeacherId().isEmpty() && a.isAdjacentTo(b))
            .penalize(HardMediumSoftScore.ONE_HARD)
            .asConstraint("teacherClassNoAdjacentHard");
    }

    private Constraint teacherClassDailyMaxHoursHard(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.isTcMaxHard() && b.getTcMaxHours() > 0 && b.getTeacherId() != null && !b.getTeacherId().isEmpty())
            .groupBy(b -> b.getTeacherId() + "|" + b.getClassId(),
                     b -> b.getTimeslot().getDay(),
                     ConstraintCollectors.toList())
            .filter((tcKey, day, list) -> {
                int lim = list.get(0).getTcMaxHours();
                int sum = 0;
                for (LessonBlock b : list) sum += b.getLength();
                return sum > lim;
            })
            .penalize(HardMediumSoftScore.ONE_HARD, (tcKey, day, list) -> {
                int lim = list.get(0).getTcMaxHours();
                int sum = 0;
                for (LessonBlock b : list) sum += b.getLength();
                return sum - lim;
            })
            .asConstraint("teacherClassDailyMaxHoursHard");
    }

    private Constraint parallelGroupSync(ConstraintFactory cf) {
        return cf.forEachUniquePair(LessonBlock.class,
                Joiners.equal(LessonBlock::getParallelGroupId))
            .filter((a, b) -> a.getParallelGroupId() != null && !a.getParallelGroupId().isEmpty()
                && !a.getTimeslot().equals(b.getTimeslot()))
            .penalize(HardMediumSoftScore.ONE_HARD)
            .asConstraint("parallelGroupSync");
    }

    private Constraint teacherDailyMax(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.getTeacherId() != null && !b.getTeacherId().isEmpty())
            .groupBy(LessonBlock::getTeacherId,
                     b -> b.getTimeslot().getDay(),
                     ConstraintCollectors.toList())
            .filter((tid, day, list) -> {
                int dmax = list.get(0).getTeacherDmax();
                int sum = 0;
                for (LessonBlock b : list) sum += b.getLength();
                return sum > dmax;
            })
            .penalize(HardMediumSoftScore.ONE_HARD, (tid, day, list) -> {
                int dmax = list.get(0).getTeacherDmax();
                int sum = 0;
                for (LessonBlock b : list) sum += b.getLength();
                return sum - dmax;
            })
            .asConstraint("teacherDailyMax");
    }

    private Constraint teacherConsecutiveMax(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.getTeacherId() != null && !b.getTeacherId().isEmpty() && b.getTeacherCmax() > 0)
            .groupBy(LessonBlock::getTeacherId,
                     b -> b.getTimeslot().getDay(),
                     ConstraintCollectors.toList())
            .penalize(HardMediumSoftScore.ONE_HARD, (tid, day, list) -> {
                int cmax = list.get(0).getTeacherCmax();
                int P = list.get(0).getPeriodsPerDay();
                boolean[] occ = new boolean[P];
                for (LessonBlock b : list) {
                    int st = b.getTimeslot().getPeriod();
                    for (int k = 0; k < b.getLength() && st + k < P; k++) occ[st + k] = true;
                }
                int run = 0, excess = 0;
                for (int p = 0; p < P; p++) {
                    if (occ[p]) {
                        run++;
                        if (run > cmax) excess++;
                    } else {
                        run = 0;
                    }
                }
                return excess;
            })
            .asConstraint("teacherConsecutiveMax");
    }

    private Constraint classDailyMax(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.getStudentGroupId() == null)
            .groupBy(LessonBlock::getClassId,
                     b -> b.getTimeslot().getDay(),
                     ConstraintCollectors.toList())
            .filter((cid, day, list) -> {
                int dmax = list.get(0).getClassDmax();
                int sum = 0;
                for (LessonBlock b : list) sum += b.getLength();
                return sum > dmax;
            })
            .penalize(HardMediumSoftScore.ONE_HARD, (cid, day, list) -> {
                int dmax = list.get(0).getClassDmax();
                int sum = 0;
                for (LessonBlock b : list) sum += b.getLength();
                return sum - dmax;
            })
            .asConstraint("classDailyMax");
    }

    private Constraint lunchAcrossSoft(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> !b.isLunchHard() && b.isForbidAcrossLunch() && b.getLunchAfterPeriod() > 0
                && b.getTimeslot().getPeriod() < b.getLunchAfterPeriod()
                && b.getTimeslot().getPeriod() + b.getLength() > b.getLunchAfterPeriod())
            .penalize(HardMediumSoftScore.ONE_MEDIUM)
            .asConstraint("lunchAcrossSoft");
    }

    private Constraint subjectDiffDaysSoft(ConstraintFactory cf) {
        return cf.forEachUniquePair(LessonBlock.class,
                Joiners.equal(LessonBlock::getAssignmentId),
                Joiners.equal(b -> b.getTimeslot().getDay()))
            .filter((a, b) -> !a.isDiffDaysHard() && a.getDiffDaysSoftWeight() > 0 && !a.isAllowMultipleSameDay())
            .penalize(HardMediumSoftScore.ONE_SOFT, (a, b) -> a.getDiffDaysSoftWeight())
            .asConstraint("subjectDiffDaysSoft");
    }

    private Constraint subjectPairDiffDaySoft(ConstraintFactory cf) {
        return cf.forEachUniquePair(LessonBlock.class,
                Joiners.equal(LessonBlock::getClassId),
                Joiners.equal(b -> b.getTimeslot().getDay()))
            .filter((a, b) -> a.getSoftPairWeight(b.getSubjectKey()) > 0)
            .penalize(HardMediumSoftScore.ONE_SOFT, (a, b) -> a.getSoftPairWeight(b.getSubjectKey()))
            .asConstraint("subjectPairDiffDaySoft");
    }

    private Constraint teacherClassDiffDaysSoft(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> !b.isTcDiffHard() && b.getTcDiffSoftWeight() > 0 && b.getTeacherId() != null && !b.getTeacherId().isEmpty())
            .groupBy(b -> b.getTeacherId() + "|" + b.getClassId(),
                     b -> b.getTimeslot().getDay(),
                     ConstraintCollectors.toList())
            .filter((tcKey, day, list) -> list.size() > 1)
            .penalize(HardMediumSoftScore.ONE_SOFT, (tcKey, day, list) -> (list.size() - 1) * list.get(0).getTcDiffSoftWeight())
            .asConstraint("teacherClassDiffDaysSoft");
    }

    private Constraint teacherClassNoAdjacentSoft(ConstraintFactory cf) {
        return cf.forEachUniquePair(LessonBlock.class,
                Joiners.equal(LessonBlock::getTeacherId),
                Joiners.equal(LessonBlock::getClassId),
                Joiners.equal(b -> b.getTimeslot().getDay()))
            .filter((a, b) -> !a.isTcGapHard() && a.getTcGapSoftWeight() > 0
                && a.getTeacherId() != null && !a.getTeacherId().isEmpty() && a.isAdjacentTo(b))
            .penalize(HardMediumSoftScore.ONE_SOFT, (a, b) -> a.getTcGapSoftWeight())
            .asConstraint("teacherClassNoAdjacentSoft");
    }

    private Constraint teacherClassDailyMaxHoursSoft(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> !b.isTcMaxHard() && b.getTcMaxSoftWeight() > 0 && b.getTcMaxHours() > 0
                && b.getTeacherId() != null && !b.getTeacherId().isEmpty())
            .groupBy(b -> b.getTeacherId() + "|" + b.getClassId(),
                     b -> b.getTimeslot().getDay(),
                     ConstraintCollectors.toList())
            .filter((tcKey, day, list) -> {
                int lim = list.get(0).getTcMaxHours();
                int sum = 0;
                for (LessonBlock b : list) sum += b.getLength();
                return sum > lim;
            })
            .penalize(HardMediumSoftScore.ONE_SOFT, (tcKey, day, list) -> {
                int lim = list.get(0).getTcMaxHours();
                int w = list.get(0).getTcMaxSoftWeight();
                int sum = 0;
                for (LessonBlock b : list) sum += b.getLength();
                return (sum - lim) * w;
            })
            .asConstraint("teacherClassDailyMaxHoursSoft");
    }

    private Constraint softSlotAndHeavyMorning(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.countSoftForbidAndHeavyPenalty() > 0)
            .penalize(HardMediumSoftScore.ONE_SOFT, LessonBlock::countSoftForbidAndHeavyPenalty)
            .asConstraint("softSlotAndHeavyMorning");
    }

    private Constraint teacherFreeDaysTarget(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.getTeacherId() != null && !b.getTeacherId().isEmpty() && b.getTeacherWantFreeDays() > 0)
            .groupBy(LessonBlock::getTeacherId, ConstraintCollectors.toList())
            .filter((tid, list) -> countExcessWorkingDays(list) > 0)
            .penalize(HardMediumSoftScore.ofSoft(32), (tid, list) -> countExcessWorkingDays(list))
            .asConstraint("teacherFreeDaysTarget");
    }

    private static int countExcessWorkingDays(List<LessonBlock> list) {
        if (list.isEmpty()) return 0;
        int D = Math.max(1, list.get(0).getDaysPerWeek());
        int want = list.get(0).getTeacherWantFreeDays();
        boolean[] seen = new boolean[D];
        int active = 0;
        for (LessonBlock b : list) {
            int d = b.getTimeslot().getDay();
            if (d >= 0 && d < D && !seen[d]) {
                seen[d] = true;
                active++;
            }
        }
        int targetMax = Math.max(1, D - want);
        return Math.max(0, active - targetMax);
    }

    private Constraint teacherPreferredFree(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.countPreferredFreeViolations() > 0)
            .penalize(HardMediumSoftScore.ofSoft(20), LessonBlock::countPreferredFreeViolations)
            .asConstraint("teacherPreferredFree");
    }

    private Constraint teacherAvoidDay(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.getAvoidDays().contains(b.getTimeslot().getDay()))
            .penalize(HardMediumSoftScore.ofSoft(8))
            .asConstraint("teacherAvoidDay");
    }

    private Constraint teacherDailyGaps(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.getTeacherId() != null && !b.getTeacherId().isEmpty())
            .groupBy(LessonBlock::getTeacherId,
                     b -> b.getTimeslot().getDay(),
                     ConstraintCollectors.toList())
            .penalize(HardMediumSoftScore.ofSoft(42), (tid, day, list) -> computeGaps(list))
            .asConstraint("teacherDailyGaps");
    }

    private Constraint classDailyGaps(ConstraintFactory cf) {
        return cf.forEach(LessonBlock.class)
            .filter(b -> b.getStudentGroupId() == null)
            .groupBy(LessonBlock::getClassId,
                     b -> b.getTimeslot().getDay(),
                     ConstraintCollectors.toList())
            .penalize(HardMediumSoftScore.ofSoft(14), (cid, day, list) -> computeGaps(list))
            .asConstraint("classDailyGaps");
    }

    private static int computeGaps(List<LessonBlock> list) {
        if (list.isEmpty()) return 0;
        int P = list.get(0).getPeriodsPerDay();
        boolean[] occ = new boolean[P];
        int first = P, last = -1, cnt = 0;
        for (LessonBlock b : list) {
            int st = b.getTimeslot().getPeriod();
            for (int k = 0; k < b.getLength() && st + k < P; k++) {
                if (!occ[st + k]) {
                    occ[st + k] = true;
                    cnt++;
                    if (st + k < first) first = st + k;
                    if (st + k > last) last = st + k;
                }
            }
        }
        return last < first ? 0 : (last - first + 1) - cnt;
    }
}
