package com.evrakplus.timefold;

import ai.timefold.solver.core.api.score.buildin.hardmediumsoft.HardMediumSoftScore;
import ai.timefold.solver.core.api.solver.Solver;
import ai.timefold.solver.core.api.solver.SolverFactory;
import ai.timefold.solver.core.config.solver.SolverConfig;
import ai.timefold.solver.core.config.solver.termination.TerminationConfig;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

public class Main {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final String TIMEFOLD_VERSION = "1.17.0";

    private static synchronized void emit(String type, Map<String, Object> payload) {
        try {
            Map<String, Object> msg = new LinkedHashMap<>();
            msg.put("type", type);
            msg.putAll(payload);
            System.out.println(MAPPER.writeValueAsString(msg));
            System.out.flush();
        } catch (Exception ignored) {}
    }

    private static int softWeight(String level, int highW, int normW, int prefW) {
        String lv = level == null ? "NORMAL" : level.toUpperCase(Locale.ROOT);
        if ("HIGH".equals(lv)) return highW;
        if ("PREFERENCE".equals(lv)) return prefW;
        return normW;
    }

    private static Map<String, Object> extractPlacements(ScheduleSolution sol) {
        Map<String, Object> placements = new LinkedHashMap<>();
        if (sol == null || sol.getBlocks() == null) return placements;
        for (LessonBlock b : sol.getBlocks()) {
            if (b.getTimeslot() != null) {
                Map<String, Object> pl = new LinkedHashMap<>();
                pl.put("day", b.getTimeslot().getDay());
                pl.put("period", b.getTimeslot().getPeriod());
                pl.put("roomId", b.getRoomId());
                placements.put(b.getBlockId(), pl);
            }
        }
        return placements;
    }

    public static void main(String[] args) throws Exception {
        if (args.length > 0 && "--version".equals(args[0])) {
            Map<String, Object> info = new LinkedHashMap<>();
            info.put("engine", "timefold");
            info.put("version", TIMEFOLD_VERSION);
            info.put("java", System.getProperty("java.version"));
            System.out.println(MAPPER.writeValueAsString(info));
            return;
        }

        long t0 = System.currentTimeMillis();
        InputStream in = System.in;
        String raw = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        if (raw.isBlank()) {
            emit("FINAL_RESULT", Map.of("status", "ERROR", "rawStatus", "EMPTY_INPUT", "placements", Map.of()));
            System.exit(1);
        }

        JsonNode root = MAPPER.readTree(raw);
        JsonNode school = root.get("school");
        int D = school.get("daysPerWeek").asInt(5);
        int P = school.get("periodsPerDay").asInt(7);
        int lunchAfter = school.path("lunchAfterPeriod").asInt(0);

        Map<String, JsonNode> teacherMap = new HashMap<>();
        for (JsonNode t : root.path("teachers")) teacherMap.put(t.get("id").asText(), t);

        Map<String, JsonNode> classMap = new HashMap<>();
        for (JsonNode c : root.path("classes")) classMap.put(c.get("id").asText(), c);

        boolean diffDaysHard = false;
        int diffDaysSoftWeight = 0;
        boolean lunchHard = false;
        boolean tcDiffHard = false;
        int tcDiffSoftWeight = 0;
        boolean tcGapHard = false;
        int tcGapSoftWeight = 0;
        boolean tcMaxHard = false;
        int tcMaxHours = 0;
        int tcMaxSoftWeight = 0;
        boolean heavyHard = false;
        int heavySoftWeight = 0;
        int heavyLateStart = Math.max(1, P - 2);
        Set<String> heavySubjects = new HashSet<>();
        Map<String, Set<Integer>> forbidMap = new HashMap<>();
        Map<String, Map<Integer, Integer>> softForbidMap = new HashMap<>();
        Map<String, Set<String>> pairMap = new HashMap<>();
        Map<String, Map<String, Integer>> softPairMap = new HashMap<>();

        for (JsonNode c : root.path("constraints")) {
            String type = c.path("type").asText();
            String level = c.path("level").asText("HARD").toUpperCase(Locale.ROOT);
            if ("subject_diff_days".equals(type)) {
                if ("HARD".equals(level)) diffDaysHard = true;
                else diffDaysSoftWeight = Math.max(diffDaysSoftWeight, softWeight(level, 28, 13, 6));
            } else if ("block_no_across_lunch".equals(type)) {
                if ("HARD".equals(level)) lunchHard = true;
            } else if ("subject_forbid_periods".equals(type)) {
                String sk = c.path("params").path("subjectKey").asText();
                if (!sk.isEmpty()) {
                    if ("HARD".equals(level)) {
                        Set<Integer> ps = forbidMap.computeIfAbsent(sk, k -> new HashSet<>());
                        for (JsonNode p : c.path("params").path("periods")) ps.add(p.asInt());
                    } else {
                        int w = softWeight(level, 25, 12, 5);
                        Map<Integer, Integer> pm = softForbidMap.computeIfAbsent(sk, k -> new HashMap<>());
                        for (JsonNode p : c.path("params").path("periods")) pm.merge(p.asInt(), w, Integer::sum);
                    }
                }
            } else if ("subject_pair_diff_day".equals(type)) {
                String sa = c.path("params").path("subjectA").asText();
                String sb = c.path("params").path("subjectB").asText();
                if (!sa.isEmpty() && !sb.isEmpty()) {
                    if ("HARD".equals(level)) {
                        pairMap.computeIfAbsent(sa, k -> new HashSet<>()).add(sb);
                        pairMap.computeIfAbsent(sb, k -> new HashSet<>()).add(sa);
                    } else {
                        int w = softWeight(level, 26, 13, 6);
                        softPairMap.computeIfAbsent(sa, k -> new HashMap<>()).merge(sb, w, Math::max);
                        softPairMap.computeIfAbsent(sb, k -> new HashMap<>()).merge(sa, w, Math::max);
                    }
                }
            } else if ("teacher_class_diff_days".equals(type)) {
                if ("HARD".equals(level)) tcDiffHard = true;
                else tcDiffSoftWeight = Math.max(tcDiffSoftWeight, softWeight(level, 28, 14, 6));
            } else if ("teacher_class_no_adjacent".equals(type)) {
                if ("HARD".equals(level)) tcGapHard = true;
                else tcGapSoftWeight = Math.max(tcGapSoftWeight, softWeight(level, 65, 30, 12));
            } else if ("teacher_class_daily_max_hours".equals(type)) {
                int mh = Math.max(1, c.path("params").path("maxHours").asInt(2));
                if ("HARD".equals(level)) {
                    tcMaxHard = true;
                    tcMaxHours = tcMaxHours > 0 ? Math.min(tcMaxHours, mh) : mh;
                } else {
                    if (!tcMaxHard) tcMaxHours = tcMaxHours > 0 ? Math.min(tcMaxHours, mh) : mh;
                    tcMaxSoftWeight = Math.max(tcMaxSoftWeight, softWeight(level, 32, 15, 6));
                }
            } else if ("heavy_subjects_morning".equals(type) && P >= 5) {
                for (JsonNode sk : c.path("params").path("subjectKeys")) heavySubjects.add(sk.asText());
                int ls = c.path("params").path("lateStartPeriod").asInt(P - 2);
                heavyLateStart = Math.max(1, Math.min(P - 1, ls));
                if ("HARD".equals(level)) heavyHard = true;
                else heavySoftWeight = Math.max(heavySoftWeight, softWeight(level, 14, 7, 3));
            }
        }
        if (diffDaysHard) diffDaysSoftWeight = 0;
        if (tcDiffHard) tcDiffSoftWeight = 0;
        if (tcGapHard) tcGapSoftWeight = 0;
        if (tcMaxHard) tcMaxSoftWeight = 0;

        Map<String, Integer> tcBlockTotals = new HashMap<>();
        Map<String, Integer> tcHourTotals = new HashMap<>();
        Map<String, Integer> classHeavyHours = new HashMap<>();
        for (JsonNode bNode : root.path("blocks")) {
            String tid = bNode.path("teacherId").isNull() ? "" : bNode.path("teacherId").asText("");
            String cid = bNode.get("classId").asText();
            int blen = bNode.path("length").asInt(1);
            if (!tid.isEmpty()) {
                tcBlockTotals.merge(tid + "|" + cid, 1, Integer::sum);
                tcHourTotals.merge(tid + "|" + cid, blen, Integer::sum);
            }
            String sk = bNode.get("subjectKey").asText();
            if (heavySubjects.contains(sk)) classHeavyHours.merge(cid, blen, Integer::sum);
        }
        Set<String> classHeavyFitHard = new HashSet<>();
        if (heavyHard && !heavySubjects.isEmpty()) {
            for (Map.Entry<String, JsonNode> en : classMap.entrySet()) {
                Set<String> cl = new HashSet<>();
                for (JsonNode s : en.getValue().path("closedSlots")) cl.add(s.asText());
                int cap = 0;
                for (int d = 0; d < D; d++) for (int p = 0; p < heavyLateStart; p++) if (!cl.contains(d + "-" + p)) cap++;
                if (classHeavyHours.getOrDefault(en.getKey(), 0) <= cap) classHeavyFitHard.add(en.getKey());
            }
        }

        List<Timeslot> timeslots = new ArrayList<>();
        Map<String, Timeslot> slotMap = new HashMap<>();
        for (int d = 0; d < D; d++) {
            for (int p = 0; p < P; p++) {
                Timeslot ts = new Timeslot(d, p);
                timeslots.add(ts);
                slotMap.put(ts.getId(), ts);
            }
        }

        boolean useHints = root.path("options").path("useHints").asBoolean(true);
        List<LessonBlock> blocks = new ArrayList<>();

        for (JsonNode bNode : root.path("blocks")) {
            LessonBlock lb = new LessonBlock();
            lb.setBlockId(bNode.get("blockId").asText());
            lb.setAssignmentId(bNode.get("assignmentId").asText());
            lb.setBlockCount(bNode.path("blockCount").asInt(1));
            lb.setClassId(bNode.get("classId").asText());
            lb.setStudentGroupId(bNode.path("studentGroupId").isNull() ? null : bNode.path("studentGroupId").asText(null));
            lb.setParallelGroupId(bNode.path("parallelGroupId").isNull() ? null : bNode.path("parallelGroupId").asText(null));
            lb.setSubjectKey(bNode.get("subjectKey").asText());
            lb.setTeacherId(bNode.path("teacherId").isNull() ? null : bNode.path("teacherId").asText(null));
            lb.setLength(bNode.path("length").asInt(1));
            lb.setRoomId(bNode.path("roomId").isNull() ? null : bNode.path("roomId").asText(null));
            lb.setAllowMultipleSameDay(bNode.path("allowMultipleSameDay").asBoolean(false));
            lb.setForbidAcrossLunch(bNode.path("forbidAcrossLunch").asBoolean(true));
            lb.setDaysPerWeek(D);
            lb.setPeriodsPerDay(P);
            lb.setLunchAfterPeriod(lunchAfter);
            lb.setLunchHard(lunchHard);
            lb.setDiffDaysHard(diffDaysHard && lb.getBlockCount() <= D);
            lb.setDiffDaysSoftWeight(lb.getBlockCount() <= D ? diffDaysSoftWeight : 0);
            int tcTot = lb.getTeacherId() != null ? tcBlockTotals.getOrDefault(lb.getTeacherId() + "|" + lb.getClassId(), 0) : 0;
            lb.setTcDiffHard(tcDiffHard && tcTot >= 2);
            lb.setTcDiffSoftWeight(tcTot >= 2 ? tcDiffSoftWeight : 0);
            lb.setTcHardCap(Math.max(1, (tcTot + D - 1) / D));
            lb.setTcGapHard(tcGapHard && tcTot >= 2);
            lb.setTcGapSoftWeight(tcTot >= 2 ? tcGapSoftWeight : 0);
            int tcHrs = lb.getTeacherId() != null ? tcHourTotals.getOrDefault(lb.getTeacherId() + "|" + lb.getClassId(), 0) : 0;
            lb.setTcMaxHard(tcMaxHard && tcMaxHours > 0 && tcHrs > tcMaxHours);
            lb.setTcMaxHours(tcMaxHours);
            lb.setTcMaxSoftWeight(!tcMaxHard && tcMaxHours > 0 && tcHrs > tcMaxHours ? tcMaxSoftWeight : 0);
            boolean isHeavy = heavySubjects.contains(lb.getSubjectKey());
            lb.setHeavySubject(isHeavy);
            lb.setHeavySoftWeight(isHeavy ? heavySoftWeight : 0);
            lb.setHeavyLateStart(heavyLateStart);

            Set<String> forbidden = new HashSet<>();
            JsonNode cls = classMap.get(lb.getClassId());
            if (cls != null) {
                lb.setClassDmax(cls.path("dmax").asInt(P));
                for (JsonNode s : cls.path("closedSlots")) forbidden.add(s.asText());
                if (lb.getRoomId() == null && !cls.path("homeRoomId").isNull()) {
                    lb.setRoomId(cls.path("homeRoomId").asText(null));
                }
            } else {
                lb.setClassDmax(P);
            }

            Set<String> prefFree = new HashSet<>();
            Set<Integer> avoidDays = new HashSet<>();
            JsonNode tch = lb.getTeacherId() != null ? teacherMap.get(lb.getTeacherId()) : null;
            if (tch != null) {
                lb.setTeacherDmax(tch.path("dmax").asInt(P));
                lb.setTeacherCmax(tch.path("cmax").asInt(0));
                lb.setTeacherWantFreeDays(Math.max(0, Math.min(D - 1, tch.path("wantFreeDays").asInt(0))));
                for (JsonNode s : tch.path("closedSlots")) forbidden.add(s.asText());
                for (JsonNode s : tch.path("preferredFreeSlots")) prefFree.add(s.asText());
                for (JsonNode d : tch.path("avoidDays")) avoidDays.add(d.asInt());
            } else {
                lb.setTeacherDmax(P);
                lb.setTeacherCmax(0);
                lb.setTeacherWantFreeDays(0);
            }

            Set<Integer> forbidP = forbidMap.getOrDefault(lb.getSubjectKey(), Collections.emptySet());
            for (int d = 0; d < D; d++) {
                for (int fp : forbidP) forbidden.add(d + "-" + fp);
            }
            if (isHeavy && classHeavyFitHard.contains(lb.getClassId())) {
                for (int d = 0; d < D; d++) {
                    for (int lp = heavyLateStart; lp < P; lp++) forbidden.add(d + "-" + lp);
                }
            }

            lb.setForbiddenSlots(forbidden);
            lb.setPreferredFreeSlots(prefFree);
            lb.setAvoidDays(avoidDays);
            lb.setPairConflictSubjects(pairMap.getOrDefault(lb.getSubjectKey(), Collections.emptySet()));
            lb.setSoftForbiddenPeriods(softForbidMap.getOrDefault(lb.getSubjectKey(), Collections.emptyMap()));
            lb.setSoftPairSubjects(softPairMap.getOrDefault(lb.getSubjectKey(), Collections.emptyMap()));

            // Kilitli dersler (@PlanningPin) veya mevcut gecerli cizelgeden baslangic cozumu (hint)
            if (bNode.path("locked").asBoolean(false) && !bNode.path("lockedPlacement").isNull()) {
                JsonNode lp = bNode.get("lockedPlacement");
                Timeslot ts = slotMap.get(lp.get("day").asInt() + "-" + lp.get("period").asInt());
                if (ts != null) {
                    lb.setTimeslot(ts);
                    lb.setPinned(true);
                }
            } else if (useHints && !bNode.path("hintPlacement").isNull()) {
                JsonNode hp = bNode.get("hintPlacement");
                Timeslot ts = slotMap.get(hp.get("day").asInt() + "-" + hp.get("period").asInt());
                if (ts != null) {
                    lb.setTimeslot(ts);
                }
            }

            blocks.add(lb);
        }

        long timeLimitSec = Math.max(1, root.path("options").path("timeLimitSeconds").asLong(15));
        SolverConfig config = new SolverConfig()
            .withSolutionClass(ScheduleSolution.class)
            .withEntityClasses(LessonBlock.class)
            .withConstraintProviderClass(ScheduleConstraintProvider.class)
            .withTerminationConfig(new TerminationConfig()
                .withSpentLimit(Duration.ofSeconds(timeLimitSec))
                .withUnimprovedSpentLimit(Duration.ofSeconds(Math.max(3, Math.min(8, timeLimitSec / 2)))));

        SolverFactory<ScheduleSolution> factory = SolverFactory.create(config);
        Solver<ScheduleSolution> solver = factory.buildSolver();

        AtomicInteger solCount = new AtomicInteger(0);
        AtomicReference<ScheduleSolution> bestRef = new AtomicReference<>();

        solver.addEventListener(event -> {
            ScheduleSolution best = event.getNewBestSolution();
            bestRef.set(best);
            int n = solCount.incrementAndGet();
            HardMediumSoftScore sc = best.getScore();
            if (sc != null && sc.hardScore() >= 0) {
                Map<String, Object> ev = new LinkedHashMap<>();
                ev.put("solutionsFound", n);
                ev.put("elapsedMs", System.currentTimeMillis() - t0);
                ev.put("hardScore", sc.hardScore());
                ev.put("mediumScore", sc.mediumScore());
                ev.put("softScore", sc.softScore());
                ev.put("placements", extractPlacements(best));
                emit("INTERMEDIATE_SOLUTION", ev);
            }
        });

        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            if (solver.isSolving()) {
                solver.terminateEarly();
            }
        }));

        ScheduleSolution initial = new ScheduleSolution(timeslots, blocks);
        ScheduleSolution solved = solver.solve(initial);
        long elapsedMs = System.currentTimeMillis() - t0;

        HardMediumSoftScore finalScore = solved.getScore();
        boolean feasible = finalScore != null && finalScore.hardScore() >= 0;

        Map<String, Object> res = new LinkedHashMap<>();
        // Timefold metaheuristik oldugu icin OPTIMAL iddia etmez, hardScore >= 0 ise FEASIBLE, degilse INFEASIBLE/PARTIAL
        res.put("status", feasible ? "FEASIBLE" : "INFEASIBLE");
        res.put("rawStatus", finalScore != null ? finalScore.toString() : "UNKNOWN");
        res.put("elapsedMs", elapsedMs);
        res.put("solutionsFound", solCount.get());
        res.put("hardScore", finalScore != null ? finalScore.hardScore() : -1);
        res.put("mediumScore", finalScore != null ? finalScore.mediumScore() : 0);
        res.put("softScore", finalScore != null ? finalScore.softScore() : 0);
        res.put("placements", feasible ? extractPlacements(solved) : Map.of());
        emit("FINAL_RESULT", res);
    }
}
