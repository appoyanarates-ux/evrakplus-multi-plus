#!/usr/bin/env python3
"""
EvrakPlus Ders Dagitim Multi Plus - Google OR-Tools CP-SAT Gercek Cozucu
Standart SolverInput JSON alir, gercek CP-SAT optimizasyonu yapar ve NDJSON protokolunde
ilerleme, ara cozum ve nihai sonucu dondurur.
"""
import json
import os
import sys
import threading
import time
import traceback
from collections import defaultdict
import ortools
from ortools.sat.python import cp_model


def _configure_utf8_stdio():
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        try:
            if hasattr(stream, "reconfigure"):
                stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass


_configure_utf8_stdio()


def emit(event_type, payload):
    # ensure_ascii=True -> Windows cp1254/UTF-8 borularinda Turkce karakter bozulmasini tamamen onler
    sys.stdout.write(json.dumps({"type": event_type, **payload}, ensure_ascii=True) + "\n")
    sys.stdout.flush()


def _soft_level_weight(level, high_w=200, norm_w=90, pref_w=45):
    lvl = str(level or "NORMAL").upper()
    if lvl == "HARD":
        return 0
    if lvl == "HIGH":
        return high_w
    if lvl == "PREFERENCE":
        return pref_w
    return norm_w


def _parse_pattern(pat_str, expected_hours, P):
    parts = []
    for tok in str(pat_str or "").split("+"):
        tok = tok.strip()
        if tok.isdigit():
            v = int(tok)
            if v > 0:
                parts.append(v)
    exp = int(expected_hours or 0)
    if parts and (exp <= 0 or sum(parts) == exp):
        return [min(x, P) for x in parts]
    rem = max(1, exp if exp > 0 else (sum(parts) or 1))
    fb = []
    while rem >= 2:
        fb.append(min(2, P))
        rem -= 2
    if rem > 0:
        fb.append(min(rem, P))
    return fb


def _extract_constraint_maps(constraints, lunch_after):
    diff_hard = False
    diff_soft_w = 0
    lunch_hard = False
    lunch_soft_w = 0
    forbid_hard = defaultdict(set)
    forbid_soft = defaultdict(lambda: defaultdict(int))
    pair_hard = []
    pair_soft = []
    tc_diff_hard = False
    tc_diff_soft_w = 0
    tc_gap_hard = False
    tc_gap_soft_w = 0
    tc_max_hard = 0
    tc_max_lim = 0
    tc_max_soft_w = 0
    heavy_set = set()
    heavy_hard = False
    heavy_soft_w = 0
    heavy_late_start = 5

    for c in constraints or []:
        ctype = c.get("type")
        lvl = str(c.get("level") or "HARD").upper()
        params = c.get("params") or {}

        if ctype == "subject_diff_days":
            if lvl == "HARD":
                diff_hard = True
            else:
                diff_soft_w = max(diff_soft_w, _soft_level_weight(lvl, 200, 90, 45))
        elif ctype == "block_no_across_lunch":
            if lvl == "HARD":
                lunch_hard = True
            elif lunch_after > 0:
                lunch_soft_w = max(lunch_soft_w, _soft_level_weight(lvl, 180, 85, 40))
        elif ctype == "subject_forbid_periods":
            sk = params.get("subjectKey")
            if not sk:
                continue
            periods = [int(pp) for pp in (params.get("periods") or [])]
            if lvl == "HARD":
                for pp in periods:
                    forbid_hard[sk].add(pp)
            else:
                w = _soft_level_weight(lvl, 185, 85, 40)
                for pp in periods:
                    forbid_soft[sk][pp] += w
        elif ctype == "subject_pair_diff_day":
            p_a = params.get("subjectA")
            p_b = params.get("subjectB")
            if not p_a or not p_b:
                continue
            if lvl == "HARD":
                pair_hard.append((p_a, p_b))
            else:
                pair_soft.append((p_a, p_b, _soft_level_weight(lvl, 190, 90, 45)))
        elif ctype == "teacher_class_diff_days":
            if lvl == "HARD":
                tc_diff_hard = True
            else:
                tc_diff_soft_w = max(tc_diff_soft_w, _soft_level_weight(lvl, 235, 110, 45))
        elif ctype == "teacher_class_no_adjacent":
            if lvl == "HARD":
                tc_gap_hard = True
            else:
                tc_gap_soft_w = max(tc_gap_soft_w, _soft_level_weight(lvl, 580, 260, 90))
        elif ctype == "teacher_class_daily_max_hours":
            mh = max(1, int(params.get("maxHours") or 2))
            if lvl == "HARD":
                tc_max_hard = mh if tc_max_hard == 0 else min(tc_max_hard, mh)
            else:
                tc_max_lim = mh if tc_max_lim == 0 else min(tc_max_lim, mh)
                tc_max_soft_w = max(tc_max_soft_w, _soft_level_weight(lvl, 250, 115, 50))
        elif ctype == "heavy_subjects_morning":
            for sk in (params.get("subjectKeys") or []):
                if sk:
                    heavy_set.add(str(sk))
            if params.get("lateStartPeriod") is not None:
                heavy_late_start = max(1, int(params.get("lateStartPeriod")))
            if lvl == "HARD":
                heavy_hard = True
            else:
                heavy_soft_w = max(heavy_soft_w, _soft_level_weight(lvl, 72, 34, 14))

    if diff_hard:
        diff_soft_w = 0
    if lunch_hard:
        lunch_soft_w = 0
    if tc_diff_hard:
        tc_diff_soft_w = 0
    if tc_gap_hard:
        tc_gap_soft_w = 0
    if tc_max_hard > 0:
        tc_max_soft_w = 0
    if heavy_hard:
        heavy_soft_w = 0
    return {
        "diff_hard": diff_hard,
        "diff_soft_w": diff_soft_w,
        "lunch_hard": lunch_hard,
        "lunch_soft_w": lunch_soft_w,
        "forbid_hard": forbid_hard,
        "forbid_soft": forbid_soft,
        "pair_hard": pair_hard,
        "pair_soft": pair_soft,
        "tc_diff_hard": tc_diff_hard,
        "tc_diff_soft_w": tc_diff_soft_w,
        "tc_gap_hard": tc_gap_hard,
        "tc_gap_soft_w": tc_gap_soft_w,
        "tc_max_hard": tc_max_hard,
        "tc_max_lim": tc_max_lim,
        "tc_max_soft_w": tc_max_soft_w,
        "heavy_set": heavy_set,
        "heavy_hard": heavy_hard,
        "heavy_soft_w": heavy_soft_w,
        "heavy_late_start": heavy_late_start,
    }


def _add_teacher_class_constraints(model, D, P, blocks_list, x_vars, cmaps, penalties=None, tag="m"):
    """
    Ayni ogretmenin ayni siniftaki farkli derslerini farkli gunlere yayma (teacher_class_diff_days)
    ve ayni gune duserse art arda gelmemesini (en az 1 saat ara - teacher_class_no_adjacent)
    O(D*P) dogrusal sinir gecisi ile modeller.
    """
    tc_diff_hard = bool(cmaps.get("tc_diff_hard"))
    tc_diff_soft_w = int(cmaps.get("tc_diff_soft_w") or 0) if penalties is not None else 0
    tc_gap_hard = bool(cmaps.get("tc_gap_hard"))
    tc_gap_soft_w = int(cmaps.get("tc_gap_soft_w") or 0) if penalties is not None else 0
    tc_max_hard = int(cmaps.get("tc_max_hard") or 0)
    tc_max_lim = int(cmaps.get("tc_max_lim") or 0)
    tc_max_soft_w = int(cmaps.get("tc_max_soft_w") or 0) if penalties is not None else 0

    if not (tc_diff_hard or tc_diff_soft_w > 0 or tc_gap_hard or tc_gap_soft_w > 0 or tc_max_hard > 0 or (tc_max_soft_w > 0 and tc_max_lim > 0)):
        return

    tc_indices = defaultdict(list)
    tc_aid_pat_cnt = defaultdict(lambda: defaultdict(lambda: defaultdict(int)))
    tc_aid_pat_hrs = defaultdict(lambda: defaultdict(lambda: defaultdict(int)))
    for bi, b in enumerate(blocks_list):
        cid = b["classId"]
        aid = b.get("assignmentId", f"b_{bi}")
        pi = b.get("patIndex", 0)
        blen = int(b["length"])
        t_ids = [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]
        for tid in t_ids:
            tc_indices[(tid, cid)].append(bi)
            tc_aid_pat_cnt[(tid, cid)][aid][pi] += 1
            tc_aid_pat_hrs[(tid, cid)][aid][pi] += blen

    pair_seq = 0
    for (tid, cid), bi_list in tc_indices.items():
        max_total_blocks = sum(
            max(pat_map.values()) if pat_map else 0
            for pat_map in tc_aid_pat_cnt[(tid, cid)].values()
        )
        max_total_hours = sum(
            max(pat_map.values()) if pat_map else 0
            for pat_map in tc_aid_pat_hrs[(tid, cid)].values()
        )
        eff_max_lim = tc_max_hard if tc_max_hard > 0 else tc_max_lim
        need_max_h = (tc_max_hard > 0 or (tc_max_soft_w > 0 and tc_max_lim > 0)) and eff_max_lim > 0 and max_total_hours > eff_max_lim
        if max_total_blocks < 2 and not need_max_h:
            continue
        pair_seq += 1

        if need_max_h:
            for d in range(D):
                day_terms = []
                for bi in bi_list:
                    blen = int(blocks_list[bi]["length"])
                    for (dd, _pp), xv in x_vars[bi].items():
                        if dd == d:
                            day_terms.append((blen, xv))
                if not day_terms:
                    continue
                if tc_max_hard > 0:
                    model.Add(sum(blen * xv for blen, xv in day_terms) <= tc_max_hard)
                elif penalties is not None and tc_max_soft_w > 0 and tc_max_lim > 0:
                    ub_h = max(1, max_total_hours - tc_max_lim)
                    ex_h = model.NewIntVar(0, ub_h, f"{tag}_tcm_{pair_seq}_{d}")
                    model.Add(ex_h >= sum(blen * xv for blen, xv in day_terms) - tc_max_lim)
                    penalties.append(ex_h * tc_max_soft_w)

        if max_total_blocks < 2:
            continue

        if tc_diff_hard or tc_diff_soft_w > 0:
            hard_cap = max(1, (max_total_blocks + D - 1) // D)
            for d in range(D):
                day_vars = []
                for bi in bi_list:
                    for (dd, _pp), xv in x_vars[bi].items():
                        if dd == d:
                            day_vars.append(xv)
                if len(day_vars) > (hard_cap if tc_diff_hard else 1):
                    if tc_diff_hard:
                        model.Add(sum(day_vars) <= hard_cap)
                    elif penalties is not None and tc_diff_soft_w > 0:
                        ub = max(1, min(max_total_blocks - 1, len(day_vars) - 1))
                        ex_tc = model.NewIntVar(0, ub, f"{tag}_tcd_{pair_seq}_{d}")
                        model.Add(ex_tc >= sum(day_vars) - 1)
                        penalties.append(ex_tc * tc_diff_soft_w)

        if tc_gap_hard or tc_gap_soft_w > 0:
            for d in range(D):
                ends_at = defaultdict(list)
                starts_at = defaultdict(list)
                for bi in bi_list:
                    blen = int(blocks_list[bi]["length"])
                    for (dd, pp), xv in x_vars[bi].items():
                        if dd != d:
                            continue
                        starts_at[pp].append(xv)
                        ends_at[pp + blen - 1].append(xv)
                for p in range(1, P):
                    prev_ends = ends_at.get(p - 1)
                    curr_starts = starts_at.get(p)
                    if prev_ends and curr_starts:
                        if tc_gap_hard:
                            model.Add(sum(prev_ends) + sum(curr_starts) <= 1)
                        elif penalties is not None and tc_gap_soft_w > 0:
                            adj_v = model.NewBoolVar(f"{tag}_tcg_{pair_seq}_{d}_{p}")
                            model.Add(adj_v >= sum(prev_ends) + sum(curr_starts) - 1)
                            penalties.append(adj_v * tc_gap_soft_w)


def _build_day_envelope(model, tag, occ_list):
    """
    O(P) monoton prefix/suffix merdiven formulasyonu ile gunluk calisma gostergesi (wday)
    ve ic bosluk (gap) degiskenlerini uretir. O(P^2) AddMaxEquality ihtiyacini ortadan kaldirir.
    """
    non_empty = [i for i, v in enumerate(occ_list) if v is not None]
    k_len = len(non_empty)
    if k_len == 0:
        return None, []
    if k_len == 1:
        return occ_list[non_empty[0]], []

    pref = [occ_list[non_empty[0]]]
    for m in range(1, k_len):
        cur_v = occ_list[non_empty[m]]
        pv = model.NewBoolVar(f"pf_{tag}_{m}")
        model.Add(pv >= pref[m - 1])
        model.Add(pv >= cur_v)
        model.Add(pv <= pref[m - 1] + cur_v)
        pref.append(pv)

    suff = [None] * k_len
    suff[k_len - 1] = occ_list[non_empty[k_len - 1]]
    for m in range(k_len - 2, -1, -1):
        cur_v = occ_list[non_empty[m]]
        sv = model.NewBoolVar(f"sf_{tag}_{m}")
        model.Add(sv >= suff[m + 1])
        model.Add(sv >= cur_v)
        model.Add(sv <= suff[m + 1] + cur_v)
        suff[m] = sv

    wday = pref[-1]
    day_gaps = []
    m_left = 0
    m_right = 1
    for p in range(non_empty[0] + 1, non_empty[-1]):
        while m_left + 1 < k_len and non_empty[m_left + 1] < p:
            m_left += 1
        while m_right < k_len and non_empty[m_right] <= p:
            m_right += 1
        has_before = pref[m_left]
        has_after = suff[m_right]
        is_gap = model.NewBoolVar(f"gap_{tag}_{p}")
        model.Add(is_gap <= has_before)
        model.Add(is_gap <= has_after)
        if occ_list[p] is None:
            model.Add(is_gap >= has_before + has_after - 1)
        else:
            model.Add(is_gap + occ_list[p] <= 1)
            model.Add(is_gap >= has_before + has_after - occ_list[p] - 1)
        day_gaps.append(is_gap)

    return wday, day_gaps


def _add_building_constraints(model, D, P, teachers, buildings, teacher_bldg_slot_vars, penalties=None, tag="b"):
    if not buildings or not teacher_bldg_slot_vars:
        return
    bldg_map = {b["id"]: b for b in buildings if b.get("id")}
    if len(bldg_map) < 2:
        return

    b_occ = {}
    for (tid, d, p, bid), vlist in teacher_bldg_slot_vars.items():
        if not vlist or bid not in bldg_map:
            continue
        if len(vlist) == 1:
            b_occ[(tid, d, p, bid)] = vlist[0]
        else:
            bv = model.NewBoolVar(f"bocc_{tag}_{tid}_{d}_{p}_{bid}")
            model.Add(bv == sum(vlist))
            b_occ[(tid, d, p, bid)] = bv

    # 1. ZORUNLU bina gecis suresi (transitionPeriods)
    for b1, bobj in bldg_map.items():
        trans = bobj.get("transitionPeriods") or {}
        for b2, raw_gap in trans.items():
            req_gap = int(raw_gap or 0)
            if b1 == b2 or req_gap <= 0 or b2 not in bldg_map:
                continue
            for tid in teachers.keys():
                for d in range(D):
                    for p1 in range(P):
                        u = b_occ.get((tid, d, p1, b1))
                        if u is None:
                            continue
                        for p2 in range(p1 + 1, min(P, p1 + 1 + req_gap)):
                            v = b_occ.get((tid, d, p2, b2))
                            if v is not None:
                                model.Add(u + v <= 1)

    if penalties is None:
        return

    # 2. Gunluk/haftalik bina degisim sayisi ve yumusak cezalar
    all_bids = sorted(bldg_map.keys())
    for tid, t in teachers.items():
        week_chgs = []
        for d in range(D):
            day_blds = [bid for bid in all_bids if any((tid, d, p, bid) in b_occ for p in range(P))]
            if len(day_blds) < 2:
                continue
            last_is = {}
            for b1 in day_blds:
                last_is[(0, b1)] = b_occ.get((tid, d, 0, b1), 0)
            for p in range(1, P):
                for b1 in day_blds:
                    cur_b1 = b_occ.get((tid, d, p, b1), 0)
                    other_terms = [b_occ[(tid, d, p, b2)] for b2 in day_blds if b2 != b1 and (tid, d, p, b2) in b_occ]
                    prev_b1 = last_is[(p - 1, b1)]
                    if isinstance(prev_b1, int) and prev_b1 == 0 and isinstance(cur_b1, int) and cur_b1 == 0:
                        last_is[(p, b1)] = 0
                    else:
                        lv = model.NewBoolVar(f"lb_{tag}_{tid}_{d}_{p}_{b1}")
                        if not isinstance(cur_b1, int):
                            model.Add(lv >= cur_b1)
                        if other_terms:
                            model.Add(lv <= 1 - sum(other_terms))
                        model.Add(lv >= prev_b1 - (sum(other_terms) if other_terms else 0))
                        model.Add(lv <= prev_b1 + cur_b1)
                        last_is[(p, b1)] = lv

            day_chgs = []
            for p in range(1, P):
                pair_clauses = []
                for b2 in day_blds:
                    cur_b2 = b_occ.get((tid, d, p, b2))
                    if cur_b2 is None:
                        continue
                    for b1 in day_blds:
                        if b1 == b2:
                            continue
                        prev_b1 = last_is[(p - 1, b1)]
                        if isinstance(prev_b1, int) and prev_b1 == 0:
                            continue
                        pair_clauses.append((prev_b1, cur_b2))
                if pair_clauses:
                    chg = model.NewBoolVar(f"bchg_{tag}_{tid}_{d}_{p}")
                    for pb1, cb2 in pair_clauses:
                        model.Add(chg >= pb1 + cb2 - 1)
                    day_chgs.append(chg)
                    week_chgs.append(chg)
                    penalties.append(chg * 12)

            if day_chgs and t.get("maxDailyBuildingChanges") is not None:
                dlim = max(0, int(t["maxDailyBuildingChanges"]))
                ex_d = model.NewIntVar(0, len(day_chgs), f"exdbc_{tag}_{tid}_{d}")
                model.Add(ex_d >= sum(day_chgs) - dlim)
                penalties.append(ex_d * 180)

        if week_chgs and t.get("maxWeeklyBuildingChanges") is not None:
            wlim = max(0, int(t["maxWeeklyBuildingChanges"]))
            ex_w = model.NewIntVar(0, len(week_chgs), f"exwbc_{tag}_{tid}")
            model.Add(ex_w >= sum(week_chgs) - wlim)
            penalties.append(ex_w * 180)


class SolutionStreamer(cp_model.CpSolverSolutionCallback):
    def __init__(self, x_vars, room_vars, blocks, start_time, stop_when_complete=False, grace_seconds=1.2, auto_improve_stop=False, stagnation_seconds=6.5):
        super().__init__()
        self._x_vars = x_vars
        self._room_vars = room_vars
        self._blocks = blocks
        self._start_time = start_time
        self._stop_when_complete = bool(stop_when_complete)
        self._grace_seconds = max(0.2, float(grace_seconds))
        self._auto_improve_stop = bool(auto_improve_stop)
        self._stagnation_seconds = max(2.0, float(stagnation_seconds))
        self._stop_timer = None
        self._timer_lock = threading.Lock()
        self._first_complete_time = None
        self._best_obj = None
        self._smart_polish = self._grace_seconds >= 1.0
        self._max_polish_seconds = min(4.8, max(2.6, len(blocks) * 0.012))
        self.solutions_found = 0
        self.last_placements = {}

    def cancel_timer(self):
        with self._timer_lock:
            if self._stop_timer is not None:
                try:
                    self._stop_timer.cancel()
                except Exception:
                    pass
                self._stop_timer = None

    def _reset_timer(self, delay_sec):
        with self._timer_lock:
            if self._stop_timer is not None:
                try:
                    self._stop_timer.cancel()
                except Exception:
                    pass
            t = threading.Timer(delay_sec, self.StopSearch)
            t.daemon = True
            self._stop_timer = t
            t.start()

    def on_solution_callback(self):
        self.solutions_found += 1
        placements = {}
        for bi, b in enumerate(self._blocks):
            chosen_dp = None
            for (d, p), var in self._x_vars[bi].items():
                if self.Value(var) == 1:
                    chosen_dp = (d, p)
                    break
            if chosen_dp is not None:
                chosen_room = b.get("roomId")
                if bi in self._room_vars:
                    for rid, rvar in self._room_vars[bi].items():
                        rval = rvar if isinstance(rvar, int) else self.Value(rvar)
                        if rval == 1:
                            chosen_room = rid
                            break
                placements[b["blockId"]] = {
                    "day": chosen_dp[0],
                    "period": chosen_dp[1],
                    "roomId": chosen_room
                }
        self.last_placements = placements
        elapsed_ms = int((time.time() - self._start_time) * 1000)
        obj = self.ObjectiveValue()
        bound = self.BestObjectiveBound()
        emit("INTERMEDIATE_SOLUTION", {
            "solutionsFound": self.solutions_found,
            "elapsedMs": elapsed_ms,
            "objectiveValue": obj,
            "bestBound": bound,
            "assignedBlocks": len(placements),
            "totalBlocks": len(self._blocks),
            "placements": placements
        })
        is_proven_opt = obj is None or obj <= 0 or (bound is not None and obj <= bound + 1e-6)
        if self._stop_when_complete and len(placements) == len(self._blocks):
            if is_proven_opt:
                self.cancel_timer()
                self.StopSearch()
            elif not self._smart_polish or (obj is not None and obj <= 45):
                fast_delay = min(self._grace_seconds, 0.85) if self._smart_polish else self._grace_seconds
                with self._timer_lock:
                    if self._stop_timer is None:
                        t = threading.Timer(fast_delay, self.StopSearch)
                        t.daemon = True
                        self._stop_timer = t
                        t.start()
            else:
                now_ts = time.time()
                if self._first_complete_time is None:
                    self._first_complete_time = now_ts
                    self._best_obj = obj
                    self._reset_timer(min(1.5, self._max_polish_seconds))
                else:
                    rem_polish = self._max_polish_seconds - (now_ts - self._first_complete_time)
                    if rem_polish <= 0.15:
                        self.cancel_timer()
                        self.StopSearch()
                    elif self._best_obj is None or (obj is not None and (self._best_obj - obj) >= max(35.0, abs(self._best_obj) * 0.02)):
                        self._best_obj = obj
                        self._reset_timer(min(1.4, rem_polish))
        elif self._auto_improve_stop and len(placements) == len(self._blocks):
            if is_proven_opt:
                self.cancel_timer()
                self.StopSearch()
            else:
                self._reset_timer(self._stagnation_seconds)


class PartialProgressCallback(cp_model.CpSolverSolutionCallback):
    def __init__(self, x_vars, room_vars, blocks, start_time, initial_best=0):
        super().__init__()
        self._x_vars = x_vars
        self._room_vars = room_vars
        self._blocks = blocks
        self._start_time = start_time
        self.best_cnt = int(initial_best or 0)
        self.best_placements = {}

    def on_solution_callback(self):
        placements = {}
        for bi, b in enumerate(self._blocks):
            chosen_dp = None
            for (d, p), var in self._x_vars[bi].items():
                if self.Value(var) == 1:
                    chosen_dp = (d, p)
                    break
            if chosen_dp is not None:
                chosen_room = b.get("roomId")
                if bi in self._room_vars:
                    for rid, rvar in self._room_vars[bi].items():
                        rval = rvar if isinstance(rvar, int) else self.Value(rvar)
                        if rval == 1:
                            chosen_room = rid
                            break
                placements[b["blockId"]] = {
                    "day": chosen_dp[0],
                    "period": chosen_dp[1],
                    "roomId": chosen_room
                }
        cnt = len(placements)
        if cnt > self.best_cnt:
            self.best_cnt = cnt
            self.best_placements = placements
            emit("PROGRESS_PLACEMENT", {
                "assignedBlocks": cnt,
                "totalBlocks": len(self._blocks),
                "elapsedMs": int((time.time() - self._start_time) * 1000),
                "stage": "cpsat_climb",
                "placements": placements
            })
        if cnt >= len(self._blocks):
            self.StopSearch()


def _stream_fast_constructive(data, start_t0, emit_live=True):
    """
    Dagitim basladigi anda tum zorunlu kurallari (kapali saat, ogretmen/sinif/derslik cakismasi,
    bina gecisi, farkli gun, cift ders, dmax, cmax, kilitli ders, paralel grup) koruyarak
    MRV sirasiyla gercek blok yerlesim sayilarini (orn. 0/387 -> 18/387 -> ... -> 387/387)
    anlik olarak arayuze akitir ve CP-SAT icin gecerli baslangic tohumunu uretir.
    """
    school = data["school"]
    D = int(school["daysPerWeek"])
    P = int(school["periodsPerDay"])
    lunch_after = int(school.get("lunchAfterPeriod") or 0)
    teachers = {t["id"]: t for t in data.get("teachers", [])}
    classes = {c["id"]: c for c in data.get("classes", [])}
    rooms = {r["id"]: r for r in data.get("rooms", [])}
    buildings = {b["id"]: b for b in data.get("buildings", []) if b.get("id")}
    blocks = data.get("blocks", [])
    total_b = len(blocks)
    if total_b == 0:
        return {}

    cmaps = _extract_constraint_maps(data.get("constraints", []), lunch_after)
    diff_hard = cmaps["diff_hard"]
    lunch_hard = cmaps["lunch_hard"]
    forbid_hard = cmaps["forbid_hard"]
    forbid_soft = cmaps["forbid_soft"]
    pair_partners = defaultdict(set)
    for sa, sb in cmaps["pair_hard"]:
        pair_partners[sa].add(sb)
        pair_partners[sb].add(sa)
    tc_diff_hard_seed = cmaps["tc_diff_hard"]
    tc_diff_soft_seed = cmaps["tc_diff_soft_w"]
    tc_gap_hard_seed = cmaps["tc_gap_hard"]
    tc_gap_soft_seed = cmaps["tc_gap_soft_w"]
    tc_max_hard_seed = cmaps["tc_max_hard"]
    tc_max_lim_seed = cmaps["tc_max_lim"]
    tc_max_soft_seed = cmaps["tc_max_soft_w"]

    aid_block_cnt = defaultdict(int)
    tc_total_cnt = defaultdict(int)
    for b in blocks:
        aid_block_cnt[b["assignmentId"]] += 1
        for tid in [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]:
            tc_total_cnt[(tid, b["classId"])] += 1

    # Her blok icin uygun derslikler ve statik gecerli (d, p) adaylari
    elig_rooms = []
    static_dps = []
    block_tids = []
    for bi, b in enumerate(blocks):
        cid = b["classId"]
        cls = classes.get(cid, {})
        cls_closed = set(cls.get("closedSlots", []))
        t_ids = [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]
        block_tids.append(t_ids)
        t_closed = set()
        for tid in t_ids:
            t_closed.update(teachers.get(tid, {}).get("closedSlots", []))

        req_type = b.get("requiredRoomType")
        locked = bool(b.get("locked"))
        locked_pl = b.get("lockedPlacement")
        locked_room = (locked_pl or {}).get("roomId") if locked else None
        fixed_room = locked_room or b.get("roomId") or (None if req_type else cls.get("homeRoomId"))
        if rooms and (fixed_room or req_type):
            er = [
                rid for rid, r in rooms.items()
                if (not fixed_room or rid == fixed_room)
                and (not req_type or r.get("type") == req_type)
                and int(cls.get("studentCount") or 0) <= int(r.get("capacity") or 999)
            ]
        else:
            er = []
        elig_rooms.append(er)

        length = int(b["length"])
        sk = b["subjectKey"]
        fp = forbid_hard.get(sk, set())
        dps = []
        for d in range(D):
            for p in range(P - length + 1):
                if locked and locked_pl and (int(locked_pl["day"]) != d or int(locked_pl["period"]) != p):
                    continue
                if lunch_hard and b.get("forbidAcrossLunch", True) and lunch_after > 0 and length > 1 and p < lunch_after and p + length > lunch_after:
                    continue
                if all(f"{d}-{p + k}" not in cls_closed and f"{d}-{p + k}" not in t_closed and (p + k) not in fp for k in range(length)):
                    dps.append((d, p))
        static_dps.append(dps)

    t_busy = set()
    c_busy_full = set()
    c_busy_grp = defaultdict(set)
    r_busy = set()
    t_day_load = defaultdict(int)
    c_day_load = defaultdict(int)
    t_day_bldg = defaultdict(dict)  # (tid, d) -> {p: bid}
    aid_days = defaultdict(set)
    c_subj_days = defaultdict(set)
    pg_fixed_dp = {}

    cls_closed_map = {cid: set(c.get("closedSlots", [])) for cid, c in classes.items()}
    r_closed_map = {rid: set(r.get("closedSlots", [])) for rid, r in rooms.items()}
    t_pref_free = {tid: set(t.get("preferredFreeSlots", [])) for rid_k, (tid, t) in enumerate(teachers.items())}
    t_avoid_days = {tid: set(int(x) for x in (t.get("avoidDays") or [])) for tid, t in teachers.items()}
    t_duty_day = {tid: (int(t["dutyDay"]) if t.get("dutyDay") is not None else -1) for tid, t in teachers.items()}
    auto_free_seed = bool((data.get("options") or {}).get("autoFreeDayForOpenTeachers"))
    t_wants_compact_days = {
        tid: (int(t.get("wantFreeDays") or 0) > 0 or auto_free_seed)
        for tid, t in teachers.items()
    }

    def check_and_pick_room(bi, d, p):
        b = blocks[bi]
        length = int(b["length"])
        cid = b["classId"]
        sg = b.get("studentGroupId")
        t_ids = block_tids[bi]
        aid = b["assignmentId"]
        sk = b["subjectKey"]
        pg = b.get("parallelGroupId")

        if pg and pg in pg_fixed_dp and pg_fixed_dp[pg] != (d, p):
            return False, None
        if diff_hard and not b.get("allowMultipleSameDay") and aid_block_cnt[aid] <= D and d in aid_days[aid]:
            return False, None
        for partner_sk in pair_partners.get(sk, ()):
            if d in c_subj_days[(cid, partner_sk)]:
                return False, None

        cls_dmax = int(classes.get(cid, {}).get("dmax") or P)
        if sg is None and c_day_load[(cid, d)] + length > cls_dmax:
            return False, None

        for k in range(length):
            pk = p + k
            if (cid, d, pk) in c_busy_full:
                return False, None
            if sg is None:
                if c_busy_grp.get((cid, d, pk)):
                    return False, None
            elif sg in c_busy_grp.get((cid, d, pk), ()):
                return False, None
            for tid in t_ids:
                if (tid, d, pk) in t_busy:
                    return False, None

        for tid in t_ids:
            t_obj = teachers.get(tid, {})
            dmax = int(t_obj.get("dmax") or P)
            if t_day_load[(tid, d)] + length > dmax:
                return False, None
            cmax = int(t_obj.get("cmax") or 0)
            if cmax > 0 and cmax < P:
                run = length
                q = p - 1
                while q >= 0 and (tid, d, q) in t_busy:
                    run += 1
                    q -= 1
                q = p + length
                while q < P and (tid, d, q) in t_busy:
                    run += 1
                    q += 1
                if run > cmax:
                    return False, None
            if tc_diff_hard_seed:
                tc_cap = max(1, (tc_total_cnt[(tid, cid)] + D - 1) // D)
                if tc_day_cnt[(tid, cid, d)] >= tc_cap:
                    return False, None
            if tc_gap_hard_seed:
                prev_bi = t_owner.get((tid, d, p - 1))
                if prev_bi is not None and prev_bi != bi and blocks[prev_bi]["classId"] == cid:
                    return False, None
                next_bi = t_owner.get((tid, d, p + length))
                if next_bi is not None and next_bi != bi and blocks[next_bi]["classId"] == cid:
                    return False, None
            if tc_max_hard_seed > 0 and tc_day_hrs[(tid, cid, d)] + length > tc_max_hard_seed:
                return False, None

        er = elig_rooms[bi]
        if rooms and (b.get("roomId") or b.get("requiredRoomType") or classes.get(cid, {}).get("homeRoomId")):
            if not er:
                return False, None
            chosen_rid = None
            for rid in er:
                rc = r_closed_map.get(rid, set())
                if any(f"{d}-{p + k}" in rc or (rid, d, p + k) in r_busy for k in range(length)):
                    continue
                bid = rooms[rid].get("buildingId")
                if bid and len(buildings) >= 2:
                    b_ok = True
                    for tid in t_ids:
                        existing_b = t_day_bldg.get((tid, d), {})
                        for ep, ebid in existing_b.items():
                            if ebid == bid:
                                continue
                            for k in range(length):
                                pk = p + k
                                if ep < pk:
                                    req = int((buildings.get(ebid, {}).get("transitionPeriods") or {}).get(bid) or 0)
                                    if pk - ep - 1 < req:
                                        b_ok = False
                                        break
                                elif pk < ep:
                                    req = int((buildings.get(bid, {}).get("transitionPeriods") or {}).get(ebid) or 0)
                                    if ep - pk - 1 < req:
                                        b_ok = False
                                        break
                            if not b_ok:
                                break
                        if not b_ok:
                            break
                    if not b_ok:
                        continue
                chosen_rid = rid
                break
            if chosen_rid is None:
                return False, None
            return True, chosen_rid

        return True, b.get("roomId")

    def score_slot(bi, d, p):
        b = blocks[bi]
        cid = b["classId"]
        sg = b.get("studentGroupId")
        t_ids = block_tids[bi]
        length = int(b["length"])
        sf_map = forbid_soft.get(b["subjectKey"], {})
        sc = p * 0.55
        if sg is None:
            if p == 0 or (cid, d, p - 1) in c_busy_full or (cid, d, p + length) in c_busy_full:
                sc -= 6.0
            elif c_day_load[(cid, d)] > 0:
                sc += 5.0
            if length == 2:
                c_cl = cls_closed_map.get(cid, ())
                seg_a = p
                while seg_a > 0 and f"{d}-{seg_a - 1}" not in c_cl and (cid, d, seg_a - 1) not in c_busy_full and not (lunch_hard and lunch_after > 0 and seg_a == lunch_after):
                    seg_a -= 1
                seg_b = p + length - 1
                while seg_b + 1 < P and f"{d}-{seg_b + 1}" not in c_cl and (cid, d, seg_b + 1) not in c_busy_full and not (lunch_hard and lunch_after > 0 and seg_b + 1 == lunch_after):
                    seg_b += 1
                tot_free = seg_b - seg_a + 1
                left_free = p - seg_a
                right_free = seg_b - (p + length - 1)
                if 1 + (left_free // 2) + (right_free // 2) < (tot_free // 2):
                    sc += 18.0
                elif (left_free % 2) == 1:
                    sc += 3.5
        for k in range(length):
            if (p + k) in sf_map:
                sc += sf_map[p + k]
            for tid in t_ids:
                if f"{d}-{p + k}" in t_pref_free.get(tid, ()):
                    sc += 20
        for tid in t_ids:
            if d in t_avoid_days.get(tid, ()):
                sc += 12
            if tc_max_soft_seed > 0 and tc_max_lim_seed > 0:
                prev_ch = tc_day_hrs[(tid, cid, d)]
                ex_b = max(0, prev_ch - tc_max_lim_seed)
                ex_a = max(0, prev_ch + length - tc_max_lim_seed)
                if ex_a > ex_b:
                    sc += (ex_a - ex_b) * 32.0
            if t_day_load[(tid, d)] > 0:
                adj = ((tid, d, p - 1) in t_busy) or ((tid, d, p + length) in t_busy)
                sc += -14 if adj else 8
                if t_wants_compact_days.get(tid):
                    sc -= 5
                if tc_diff_soft_seed > 0 and tc_day_cnt[(tid, cid, d)] > 0:
                    sc += 28.0
                if tc_gap_soft_seed > 0:
                    pv_bi = t_owner.get((tid, d, p - 1))
                    nx_bi = t_owner.get((tid, d, p + length))
                    if (pv_bi is not None and blocks[pv_bi]["classId"] == cid) or (nx_bi is not None and blocks[nx_bi]["classId"] == cid):
                        sc += 48.0
            else:
                if t_duty_day.get(tid, -1) == d:
                    sc -= 4
                elif t_wants_compact_days.get(tid):
                    sc += 4
        return sc

    c_owner = {}  # (cid, d, pk) -> bi
    t_owner = {}  # (tid, d, pk) -> bi
    aid_day_cnt = defaultdict(int)
    c_subj_day_cnt = defaultdict(int)
    tc_day_cnt = defaultdict(int)
    tc_day_hrs = defaultdict(int)

    def apply_place(bi, d, p, rid):
        b = blocks[bi]
        cid = b["classId"]
        sg = b.get("studentGroupId")
        t_ids = block_tids[bi]
        length = int(b["length"])
        sk = b["subjectKey"]
        aid = b["assignmentId"]
        placements[b["blockId"]] = {"day": d, "period": p, "roomId": rid}
        if b.get("parallelGroupId"):
            pg_fixed_dp[b["parallelGroupId"]] = (d, p)
        aid_day_cnt[(aid, d)] += 1
        aid_days[aid].add(d)
        c_subj_day_cnt[(cid, sk, d)] += 1
        c_subj_days[(cid, sk)].add(d)
        if sg is None:
            c_day_load[(cid, d)] += length
        bid = rooms[rid].get("buildingId") if (rid and rid in rooms) else None
        for k in range(length):
            pk = p + k
            if sg is None:
                c_busy_full.add((cid, d, pk))
                c_owner[(cid, d, pk)] = bi
            else:
                c_busy_grp[(cid, d, pk)].add(sg)
            for tid in t_ids:
                t_busy.add((tid, d, pk))
                t_owner[(tid, d, pk)] = bi
                if bid:
                    t_day_bldg[(tid, d)][pk] = bid
            if rid:
                r_busy.add((rid, d, pk))
        for tid in t_ids:
            t_day_load[(tid, d)] += length
            tc_day_cnt[(tid, cid, d)] += 1
            tc_day_hrs[(tid, cid, d)] += length

    def remove_place(bi):
        b = blocks[bi]
        old = placements.pop(b["blockId"], None)
        if not old:
            return None
        d, p, rid = old["day"], old["period"], old.get("roomId")
        cid = b["classId"]
        sg = b.get("studentGroupId")
        t_ids = block_tids[bi]
        length = int(b["length"])
        sk = b["subjectKey"]
        aid = b["assignmentId"]
        aid_day_cnt[(aid, d)] -= 1
        if aid_day_cnt[(aid, d)] <= 0:
            aid_days[aid].discard(d)
        c_subj_day_cnt[(cid, sk, d)] -= 1
        if c_subj_day_cnt[(cid, sk, d)] <= 0:
            c_subj_days[(cid, sk)].discard(d)
        if sg is None:
            c_day_load[(cid, d)] -= length
        for k in range(length):
            pk = p + k
            if sg is None:
                c_busy_full.discard((cid, d, pk))
                c_owner.pop((cid, d, pk), None)
            else:
                c_busy_grp[(cid, d, pk)].discard(sg)
            for tid in t_ids:
                t_busy.discard((tid, d, pk))
                t_owner.pop((tid, d, pk), None)
                t_day_bldg[(tid, d)].pop(pk, None)
            if rid:
                r_busy.discard((rid, d, pk))
        for tid in t_ids:
            t_day_load[(tid, d)] -= length
            tc_day_cnt[(tid, cid, d)] -= 1
            tc_day_hrs[(tid, cid, d)] -= length
        return old

    t_total_load = defaultdict(int)
    for bi, b in enumerate(blocks):
        for tid in block_tids[bi]:
            t_total_load[tid] += int(b["length"])

    order = sorted(
        range(total_b),
        key=lambda i: (
            0 if blocks[i].get("locked") else (1 if blocks[i].get("parallelGroupId") else 2),
            len(static_dps[i]),
            -int(blocks[i]["length"]),
            -max((t_total_load[tid] for tid in block_tids[i]), default=0)
        )
    )

    placements = {}
    step = max(1, total_b // 22)
    pace_sec = 0.008 if total_b >= 30 else 0.0
    step_emit_idx = 0

    for bi in order:
        b = blocks[bi]
        best_choice = None
        best_score = 1e12
        for (d, p) in static_dps[bi]:
            ok, rid = check_and_pick_room(bi, d, p)
            if not ok:
                continue
            sc = score_slot(bi, d, p)
            if best_choice is None or sc < best_score:
                best_score = sc
                best_choice = (d, p, rid)

        if best_choice is None and not b.get("locked") and not b.get("parallelGroupId"):
            # 1-adimli hizli Kempe / tahliye onarimi: tek bir kilitsiz engelleyici blogu baska bos yere kaydir
            cid = b["classId"]
            sg = b.get("studentGroupId")
            t_ids = block_tids[bi]
            length = int(b["length"])
            for (d, p) in static_dps[bi]:
                blockers = set()
                if sg is None:
                    for k in range(length):
                        ob = c_owner.get((cid, d, p + k))
                        if ob is not None:
                            blockers.add(ob)
                for tid in t_ids:
                    for k in range(length):
                        ob = t_owner.get((tid, d, p + k))
                        if ob is not None:
                            blockers.add(ob)
                if len(blockers) != 1:
                    continue
                bj = next(iter(blockers))
                if blocks[bj].get("locked") or blocks[bj].get("parallelGroupId"):
                    continue
                saved_bj = remove_place(bj)
                if not saved_bj:
                    continue
                ok_bi, rid_bi = check_and_pick_room(bi, d, p)
                relocated = False
                if ok_bi:
                    apply_place(bi, d, p, rid_bi)
                    best_bj = None
                    best_bj_sc = 1e12
                    for (d2, p2) in static_dps[bj]:
                        if d2 == saved_bj["day"] and p2 == saved_bj["period"]:
                            continue
                        ok2, rid2 = check_and_pick_room(bj, d2, p2)
                        if ok2:
                            sc2 = score_slot(bj, d2, p2)
                            if best_bj is None or sc2 < best_bj_sc:
                                best_bj_sc = sc2
                                best_bj = (d2, p2, rid2)
                    if best_bj is not None:
                        apply_place(bj, best_bj[0], best_bj[1], best_bj[2])
                        relocated = True
                    else:
                        remove_place(bi)
                if relocated:
                    best_choice = ("__already_applied__", 0, None)
                    break
                apply_place(bj, saved_bj["day"], saved_bj["period"], saved_bj.get("roomId"))

        if best_choice is None:
            continue

        if best_choice[0] != "__already_applied__":
            d, p, rid = best_choice
            apply_place(bi, d, p, rid)

        cnt = len(placements)
        if emit_live and (cnt % step == 0 or cnt == total_b):
            step_emit_idx += 1
            inc_pl = (cnt == total_b) or (step_emit_idx % 4 == 0)
            emit("PROGRESS_PLACEMENT", {
                "assignedBlocks": cnt,
                "totalBlocks": total_b,
                "elapsedMs": int((time.time() - start_t0) * 1000),
                "stage": "constructive",
                "placements": dict(placements) if inc_pl else None
            })
            if pace_sec > 0 and cnt < total_b:
                time.sleep(pace_sec)

    if emit_live and placements and (len(placements) % step != 0 and len(placements) != total_b):
        emit("PROGRESS_PLACEMENT", {
            "assignedBlocks": len(placements),
            "totalBlocks": total_b,
            "elapsedMs": int((time.time() - start_t0) * 1000),
            "stage": "constructive",
            "placements": dict(placements)
        })

    return placements


def _detect_block_parity_conflicts(data):
    """
    Sabit uzunluklu bloklarin (orn. 7 saatlik 5 gunde 16x2 saatlik blok) acik bitisik saat
    duzenine matematiksel olarak sigip sigmadigini 1 ms icinde denetler.
    """
    school = data["school"]
    D = int(school["daysPerWeek"])
    P = int(school["periodsPerDay"])
    lunch_after = int(school.get("lunchAfterPeriod") or 0)
    constraints = data.get("constraints", [])
    lunch_hard = any(
        c.get("type") == "block_no_across_lunch" and str(c.get("level") or "HARD").upper() == "HARD"
        for c in constraints
    )
    teachers = {t["id"]: t for t in data.get("teachers", [])}
    classes = {c["id"]: c for c in data.get("classes", [])}
    blocks = data.get("blocks", [])
    raw_pat_cands = data.get("patternCandidates")
    pat_cands = {}
    if isinstance(raw_pat_cands, list):
        for pc in raw_pat_cands:
            if isinstance(pc, dict) and pc.get("assignmentId") and isinstance(pc.get("candidatePatterns"), list):
                pat_cands[pc["assignmentId"]] = pc["candidatePatterns"]
    elif isinstance(raw_pat_cands, dict):
        pat_cands = raw_pat_cands

    def _pat_parts(pat):
        if isinstance(pat, (list, tuple)):
            return [int(x) for x in pat if int(x) > 0]
        return [int(x) for x in str(pat).split("+") if x.strip().isdigit() and int(x) > 0]

    def max_blocks_ge(closed_arr, dmax_val, min_len):
        closed_set = set(closed_arr or [])
        eff_dmax = min(P, int(dmax_val)) if int(dmax_val or 0) > 0 else P
        cap = 0
        for d in range(D):
            run = 0
            day_cap = 0
            for p in range(P):
                if lunch_hard and lunch_after > 0 and p == lunch_after and run > 0:
                    day_cap += run // min_len
                    run = 0
                if f"{d}-{p}" not in closed_set:
                    run += 1
                elif run > 0:
                    day_cap += run // min_len
                    run = 0
            if run > 0:
                day_cap += run // min_len
            cap += min(eff_dmax // min_len, day_cap)
        return cap

    by_cls_aid = defaultdict(lambda: defaultdict(list))
    by_t_aid = defaultdict(lambda: defaultdict(list))
    for b in blocks:
        if not b.get("studentGroupId"):
            by_cls_aid[b["classId"]][b["assignmentId"]].append(b)
        for tid in [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]:
            by_t_aid[tid][b["assignmentId"]].append(b)

    def min_need_ge(aid_map, min_len):
        need = 0
        for aid, blist in aid_map.items():
            cands = pat_cands.get(aid)
            if isinstance(cands, list) and len(cands) > 1:
                best = None
                for ps in cands:
                    parts = _pat_parts(ps)
                    cnt = sum(1 for ln in parts if ln >= min_len)
                    if best is None or cnt < best:
                        best = cnt
                need += int(best or 0)
            else:
                for b in blist:
                    bcands = b.get("patternCandidates")
                    if isinstance(bcands, list) and len(bcands) > 1:
                        need += min(sum(1 for ln in _pat_parts(ps) if ln >= min_len) for ps in bcands)
                    elif int(b["length"]) >= min_len:
                        need += 1
        return need

    conflicts = []
    for cid, cls in classes.items():
        aid_map = by_cls_aid.get(cid)
        if not aid_map:
            continue
        for min_len in range(2, P + 1):
            need = min_need_ge(aid_map, min_len)
            if need <= 0:
                continue
            cap = max_blocks_ge(cls.get("closedSlots", []), P, min_len)
            if need > cap:
                conflicts.append({
                    "kind": "class",
                    "entityId": cid,
                    "name": cls.get("name", cid),
                    "minLength": min_len,
                    "neededBlocks": need,
                    "maxCapacity": cap
                })
                break

    for tid, t in teachers.items():
        aid_map = by_t_aid.get(tid)
        if not aid_map:
            continue
        for min_len in range(2, P + 1):
            need = min_need_ge(aid_map, min_len)
            if need <= 0:
                continue
            cap = max_blocks_ge(t.get("closedSlots", []), t.get("dmax") or P, min_len)
            if need > cap:
                conflicts.append({
                    "kind": "teacher",
                    "entityId": tid,
                    "name": t.get("name", tid),
                    "minLength": min_len,
                    "neededBlocks": need,
                    "maxCapacity": cap
                })
                break
    return conflicts


def build_infeasible_diagnostics(data, zero_candidate_blocks=None):
    school = data["school"]
    D = int(school["daysPerWeek"])
    P = int(school["periodsPerDay"])
    teachers = {t["id"]: t for t in data.get("teachers", [])}
    classes = {c["id"]: c for c in data.get("classes", [])}
    blocks = data.get("blocks", [])
    constraints = data.get("constraints", [])

    t_hours = defaultdict(int)
    c_hours = defaultdict(int)
    for b in blocks:
        length = int(b["length"])
        if not b.get("studentGroupId"):
            c_hours[b["classId"]] += length
        for tid in [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]:
            t_hours[tid] += length

    overloaded_teachers = []
    t_open_days = {}
    t_day_cap = defaultdict(int)
    for tid, t in teachers.items():
        hrs = t_hours.get(tid, 0)
        t_closed = set(t.get("closedSlots", []))
        dmax = int(t.get("dmax") or P)
        wmax = int(t.get("wmax") or (D * P))
        cap = 0
        odays = 0
        for d in range(D):
            day_open = sum(1 for p in range(P) if f"{d}-{p}" not in t_closed)
            if day_open > 0:
                odays += 1
            dcap = min(day_open, dmax)
            cap += dcap
            if hrs > 0:
                t_day_cap[d] += dcap
        eff_cap = min(cap, wmax) if wmax > 0 else cap
        t_open_days[tid] = odays
        if hrs > eff_cap:
            overloaded_teachers.append({
                "teacherId": tid,
                "name": t.get("name", tid),
                "assignedHours": hrs,
                "openCapacity": eff_cap,
                "deficit": hrs - eff_cap
            })

    overloaded_classes = []
    c_open_days = {}
    c_day_open_map = {}
    for cid, cls in classes.items():
        hrs = c_hours.get(cid, 0)
        c_closed = set(cls.get("closedSlots", []))
        dmax = int(cls.get("dmax") or P)
        cap = 0
        odays = 0
        day_caps = []
        for d in range(D):
            day_open = sum(1 for p in range(P) if f"{d}-{p}" not in c_closed)
            if day_open > 0:
                odays += 1
            dcap = min(day_open, dmax)
            cap += dcap
            day_caps.append(dcap)
        c_open_days[cid] = odays
        c_day_open_map[cid] = day_caps
        if hrs > cap:
            overloaded_classes.append({
                "classId": cid,
                "name": cls.get("name", cid),
                "assignedHours": hrs,
                "openCapacity": cap,
                "deficit": hrs - cap
            })

    # Gun bazli darbogaz tespiti (guvercin yuvasi alt siniri)
    day_bottlenecks = []
    for d in range(D):
        min_class_demand = 0
        for cid, day_caps in c_day_open_map.items():
            hrs = c_hours.get(cid, 0)
            if hrs <= 0:
                continue
            other_cap = sum(day_caps[d2] for d2 in range(D) if d2 != d)
            min_class_demand += max(0, hrs - other_cap)
        avail_supply = t_day_cap.get(d, 0)
        if min_class_demand > avail_supply:
            day_bottlenecks.append({
                "day": d,
                "requiredClassHours": min_class_demand,
                "availableTeacherSlots": avail_supply,
                "deficit": min_class_demand - avail_supply
            })

    # Ayni ders farkli gun (HARD) darbogazi tespiti
    diff_hard = any(c.get("type") == "subject_diff_days" and str(c.get("level") or "HARD").upper() == "HARD" for c in constraints)
    diff_day_conflicts = []
    if diff_hard:
        by_aid = defaultdict(list)
        for b in blocks:
            by_aid[b["assignmentId"]].append(b)
        for aid, blist in by_aid.items():
            b0 = blist[0]
            if b0.get("allowMultipleSameDay") or len(blist) > D or len(blist) <= 1:
                continue
            cid = b0["classId"]
            tid = b0.get("teacherId")
            max_days = c_open_days.get(cid, D)
            if tid and tid in t_open_days:
                max_days = min(max_days, t_open_days[tid])
            if len(blist) > max_days:
                diff_day_conflicts.append({
                    "assignmentId": aid,
                    "classId": cid,
                    "teacherId": tid,
                    "subjectKey": b0.get("subjectKey"),
                    "blockCount": len(blist),
                    "openDays": max_days
                })

    # Paralel grup ortak acik saat kontrolu
    parallel_conflicts = []
    pg_blocks = defaultdict(list)
    for b in blocks:
        if b.get("parallelGroupId"):
            pg_blocks[b["parallelGroupId"]].append(b)
    for pg_id, blist in pg_blocks.items():
        if len(blist) < 2:
            continue
        common = None
        for b in blist:
            length = int(b["length"])
            cls_closed = set(classes.get(b["classId"], {}).get("closedSlots", []))
            t_closed = set()
            for tid in [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]:
                t_closed.update(teachers.get(tid, {}).get("closedSlots", []))
            valid_dps = set()
            for d in range(D):
                for p in range(P - length + 1):
                    if all(f"{d}-{p + k}" not in cls_closed and f"{d}-{p + k}" not in t_closed for k in range(length)):
                        valid_dps.add((d, p))
            common = valid_dps if common is None else (common & valid_dps)
        if not common:
            parallel_conflicts.append({
                "parallelGroupId": pg_id,
                "blockIds": [b["blockId"] for b in blist]
            })

    return {
        "zeroCandidateBlocks": list(zero_candidate_blocks or []),
        "overloadedTeachers": overloaded_teachers,
        "overloadedClasses": overloaded_classes,
        "dayBottlenecks": day_bottlenecks,
        "diffDayConflicts": diff_day_conflicts,
        "parallelGroupConflicts": parallel_conflicts,
        "blockParityConflicts": _detect_block_parity_conflicts(data)
    }


def solve_max_partial(data, partial_time_limit=2.5, emit_live=False, seed_placements=None, start_t0=None):
    """
    Model INFEASIBLE oldugunda veya progresif tirmandirma asamasinda zorunlu cakisma/kapali saat
    kurallarini koruyarak yerlestirilebilen maksimum blok alt kumesini bulur.
    """
    school = data["school"]
    D = int(school["daysPerWeek"])
    P = int(school["periodsPerDay"])
    lunch_after = int(school.get("lunchAfterPeriod") or 0)

    teachers = {t["id"]: t for t in data.get("teachers", [])}
    classes = {c["id"]: c for c in data.get("classes", [])}
    rooms = {r["id"]: r for r in data.get("rooms", [])}
    buildings = data.get("buildings", [])
    blocks = data.get("blocks", [])
    constraints = data.get("constraints", [])
    options = data.get("options", {})

    cmaps = _extract_constraint_maps(constraints, lunch_after)
    diff_day_active = cmaps["diff_hard"]
    lunch_hard = cmaps["lunch_hard"]
    forbid_map = cmaps["forbid_hard"]
    pair_rules = cmaps["pair_hard"]

    model = cp_model.CpModel()
    x_vars = []
    placed_vars = []
    teacher_slot_vars = defaultdict(list)
    teacher_bldg_slot_vars = defaultdict(list)
    teacher_placed_terms = defaultdict(list)
    class_slot_vars = defaultdict(list)
    class_all_groups = defaultdict(set)
    assignment_day_vars = defaultdict(lambda: defaultdict(list))
    class_subj_day_vars = defaultdict(lambda: defaultdict(list))
    parallel_groups = defaultdict(list)
    zero_candidates = []

    for bi, b in enumerate(blocks):
        cid = b["classId"]
        cls = classes.get(cid, {})
        cls_closed = set(cls.get("closedSlots", []))
        t_ids = [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]
        t_closed = set()
        for tid in t_ids:
            t_closed.update(teachers.get(tid, {}).get("closedSlots", []))

        length = int(b["length"])
        sk = b["subjectKey"]
        forbid_p = forbid_map.get(sk, set())
        locked = bool(b.get("locked"))
        locked_pl = b.get("lockedPlacement")

        b_vars = {}
        for d in range(D):
            for p in range(P - length + 1):
                if locked and locked_pl:
                    if int(locked_pl["day"]) != d or int(locked_pl["period"]) != p:
                        continue
                if lunch_hard and b.get("forbidAcrossLunch", True) and lunch_after > 0:
                    if p < lunch_after and p + length > lunch_after:
                        continue
                ok = True
                for k in range(length):
                    slot = f"{d}-{p + k}"
                    if slot in cls_closed or slot in t_closed or (p + k) in forbid_p:
                        ok = False
                        break
                if not ok:
                    continue

                var = model.NewBoolVar(f"px_{bi}_{d}_{p}")
                b_vars[(d, p)] = var
                for k in range(length):
                    for tid in t_ids:
                        teacher_slot_vars[(tid, d, p + k)].append(var)
                    sg = b.get("studentGroupId")
                    class_slot_vars[(cid, sg, d, p + k)].append(var)
                    class_all_groups[cid].add(sg)
                assignment_day_vars[b["assignmentId"]][d].append(var)
                class_subj_day_vars[(cid, sk)][d].append(var)

        p_var = model.NewBoolVar(f"pl_{bi}")
        if b_vars:
            model.Add(sum(b_vars.values()) == p_var)
        else:
            model.Add(p_var == 0)
            zero_candidates.append({
                "blockId": b["blockId"],
                "classId": cid,
                "teacherId": b.get("teacherId"),
                "subjectKey": sk,
                "length": length,
                "reason": "NO_CANDIDATE_SLOT"
            })
        for tid in t_ids:
            teacher_placed_terms[tid].append(p_var * length)
        x_vars.append(b_vars)
        placed_vars.append(p_var)
        if b.get("parallelGroupId") and b_vars:
            parallel_groups[b["parallelGroupId"]].append(bi)

    for (tid, d, p), vlist in teacher_slot_vars.items():
        if len(vlist) > 1:
            model.AddAtMostOne(vlist)

    for cid, groups in class_all_groups.items():
        for d in range(D):
            for p in range(P):
                full_vars = class_slot_vars.get((cid, None, d, p), [])
                sub_groups = [g for g in groups if g is not None]
                if not sub_groups:
                    if len(full_vars) > 1:
                        model.AddAtMostOne(full_vars)
                else:
                    for g in sub_groups:
                        combined = full_vars + class_slot_vars.get((cid, g, d, p), [])
                        if len(combined) > 1:
                            model.AddAtMostOne(combined)

    for pg_id, bi_list in parallel_groups.items():
        if len(bi_list) < 2:
            continue
        ref_bi = bi_list[0]
        for other_bi in bi_list[1:]:
            all_dps = set(x_vars[ref_bi].keys()) | set(x_vars[other_bi].keys())
            for dp in all_dps:
                v1 = x_vars[ref_bi].get(dp)
                v2 = x_vars[other_bi].get(dp)
                if v1 is not None and v2 is not None:
                    model.Add(v1 == v2)
                elif v1 is not None:
                    model.Add(v1 == 0)
                elif v2 is not None:
                    model.Add(v2 == 0)

    room_vars = {}
    if rooms:
        room_slot_vars = defaultdict(list)
        for bi, b in enumerate(blocks):
            if not x_vars[bi]:
                continue
            cls = classes.get(b["classId"], {})
            t_ids = [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]
            req_type = b.get("requiredRoomType")
            locked_room = (b.get("lockedPlacement") or {}).get("roomId") if b.get("locked") else None
            fixed_room = locked_room or b.get("roomId") or (None if req_type else cls.get("homeRoomId"))
            if not fixed_room and not req_type:
                continue
            eligible = []
            for rid, r in rooms.items():
                if fixed_room and rid != fixed_room:
                    continue
                if req_type and r.get("type") != req_type:
                    continue
                if int(cls.get("studentCount") or 0) > int(r.get("capacity") or 999):
                    continue
                eligible.append(rid)
            if not eligible:
                model.Add(placed_vars[bi] == 0)
                zero_candidates.append({
                    "blockId": b["blockId"],
                    "classId": b["classId"],
                    "teacherId": b.get("teacherId"),
                    "subjectKey": b["subjectKey"],
                    "length": int(b["length"]),
                    "reason": "NO_ELIGIBLE_ROOM"
                })
                continue
            if len(eligible) == 1:
                rid = eligible[0]
                r_closed = set(rooms[rid].get("closedSlots", []))
                bid = rooms[rid].get("buildingId")
                for (d, p), var in x_vars[bi].items():
                    for k in range(int(b["length"])):
                        if f"{d}-{p + k}" in r_closed:
                            model.Add(var == 0)
                        else:
                            room_slot_vars[(rid, d, p + k)].append(var)
                            if bid:
                                for tid in t_ids:
                                    teacher_bldg_slot_vars[(tid, d, p + k, bid)].append(var)
                room_vars[bi] = {rid: placed_vars[bi]}
            else:
                rv = {rid: model.NewBoolVar(f"pr_{bi}_{rid}") for rid in eligible}
                model.Add(sum(rv.values()) == placed_vars[bi])
                room_vars[bi] = rv
                for rid in eligible:
                    r_closed = set(rooms[rid].get("closedSlots", []))
                    bid = rooms[rid].get("buildingId")
                    for (d, p), xvar in x_vars[bi].items():
                        both = model.NewBoolVar(f"pxr_{bi}_{rid}_{d}_{p}")
                        model.AddBoolAnd([xvar, rv[rid]]).OnlyEnforceIf(both)
                        model.AddBoolOr([xvar.Not(), rv[rid].Not()]).OnlyEnforceIf(both.Not())
                        for k in range(int(b["length"])):
                            if f"{d}-{p + k}" in r_closed:
                                model.Add(both == 0)
                            else:
                                room_slot_vars[(rid, d, p + k)].append(both)
                                if bid:
                                    for tid in t_ids:
                                        teacher_bldg_slot_vars[(tid, d, p + k, bid)].append(both)
        for (rid, d, p), vlist in room_slot_vars.items():
            if len(vlist) > 1:
                model.AddAtMostOne(vlist)

    _add_building_constraints(model, D, P, teachers, buildings, teacher_bldg_slot_vars, penalties=None, tag="p")

    if diff_day_active:
        block_counts = defaultdict(int)
        allow_multi = {}
        for b in blocks:
            block_counts[b["assignmentId"]] += 1
            allow_multi[b["assignmentId"]] = bool(b.get("allowMultipleSameDay"))
        for aid, dmap in assignment_day_vars.items():
            if allow_multi.get(aid) or block_counts[aid] > D:
                continue
            for d, vlist in dmap.items():
                if len(vlist) > 1:
                    model.AddAtMostOne(vlist)

    for ri, (sa, sb) in enumerate(pair_rules):
        for cid in classes.keys():
            for d in range(D):
                va = class_subj_day_vars[(cid, sa)].get(d, [])
                vb = class_subj_day_vars[(cid, sb)].get(d, [])
                if va and vb:
                    ha = va[0] if len(va) == 1 else model.NewBoolVar(f"phas_{ri}_{cid}_{d}")
                    if len(va) > 1:
                        for v in va:
                            model.Add(ha >= v)
                    for v in vb:
                        model.Add(ha + v <= 1)

    _add_teacher_class_constraints(model, D, P, blocks, x_vars, cmaps, penalties=None, tag="p")

    for tid, t in teachers.items():
        wmax = int(t.get("wmax") or 0)
        if wmax > 0 and teacher_placed_terms.get(tid):
            model.Add(sum(teacher_placed_terms[tid]) <= wmax)
        dmax = int(t.get("dmax") or P)
        cmax = int(t.get("cmax") or 0)
        for d in range(D):
            day_occ = []
            for p in range(P):
                vlist = teacher_slot_vars.get((tid, d, p), [])
                if not vlist:
                    day_occ.append(None)
                elif len(vlist) == 1:
                    day_occ.append(vlist[0])
                else:
                    s_var = model.NewBoolVar(f"ptocc_{tid}_{d}_{p}")
                    model.Add(s_var == sum(vlist))
                    day_occ.append(s_var)
            active_occ = [v for v in day_occ if v is not None]
            if active_occ and dmax < P:
                model.Add(sum(active_occ) <= dmax)
            if cmax > 0 and cmax < P:
                for p in range(P - cmax):
                    win = [day_occ[p + k] for k in range(cmax + 1) if day_occ[p + k] is not None]
                    if len(win) > cmax:
                        model.Add(sum(win) <= cmax)

    for cid, cls in classes.items():
        dmax = int(cls.get("dmax") or P)
        if dmax < P:
            for d in range(D):
                day_vars = []
                for p in range(P):
                    day_vars.extend(class_slot_vars.get((cid, None, d, p), []))
                if day_vars:
                    model.Add(sum(day_vars) <= dmax)

    if seed_placements:
        for bi, b in enumerate(blocks):
            sp = seed_placements.get(b["blockId"])
            if sp and x_vars[bi]:
                sdp = (int(sp["day"]), int(sp["period"]))
                if sdp in x_vars[bi]:
                    model.AddHint(placed_vars[bi], 1)
                    for dp_k, xvar in x_vars[bi].items():
                        model.AddHint(xvar, 1 if dp_k == sdp else 0)

    obj_terms = []
    for bi, b in enumerate(blocks):
        w = int(b["length"]) * 100 + (10000 if b.get("locked") else 0)
        obj_terms.append(placed_vars[bi] * w)
    if obj_terms:
        model.Maximize(sum(obj_terms))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(0.5, float(partial_time_limit))
    num_workers = int(options.get("numWorkers") or 0)
    solver.parameters.num_search_workers = num_workers if num_workers > 0 else max(1, min(6, os.cpu_count() or 2))
    solver.parameters.random_seed = int(options.get("seed") or 42)
    cb = None
    if emit_live:
        cb = PartialProgressCallback(
            x_vars,
            room_vars,
            blocks,
            start_t0 if start_t0 is not None else time.time(),
            initial_best=len(seed_placements or {})
        )
        st = solver.Solve(model, cb)
    else:
        st = solver.Solve(model)

    partial_placements = {}
    if cb is not None and cb.best_placements:
        partial_placements = cb.best_placements
    elif st in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        for bi, b in enumerate(blocks):
            for (d, p), var in x_vars[bi].items():
                if solver.Value(var) == 1:
                    chosen_room = b.get("roomId")
                    if bi in room_vars:
                        for rid, rvar in room_vars[bi].items():
                            rval = rvar if isinstance(rvar, int) else solver.Value(rvar)
                            if rval == 1:
                                chosen_room = rid
                                break
                    partial_placements[b["blockId"]] = {
                        "day": d,
                        "period": p,
                        "roomId": chosen_room
                    }
                    break
    if seed_placements and len(seed_placements) > len(partial_placements):
        partial_placements = dict(seed_placements)

    return partial_placements, zero_candidates


def solve_with_pattern_choices(data, t0, time_budget, seed_placements=None):
    """
    Birincil blok oruntuleri INFEASIBLE oldugunda, coklu blok oruntusu (candidatePatterns)
    tanimli dersler icin CP-SAT'in en uygun blok bolunmesini (orn. 1+1+1+1 yerine 2+2 veya
    2+2+1 yerine 3+2) eszamanli secmesini saglar.
    """
    raw_cands = data.get("patternCandidates") or []
    cand_by_aid = {}
    for pc in raw_cands:
        aid = pc.get("assignmentId")
        pats = list(dict.fromkeys(str(x) for x in (pc.get("candidatePatterns") or []) if x))
        if aid and len(pats) > 1 and not pc.get("parallelGroupId"):
            cand_by_aid[aid] = {**pc, "candidatePatterns": pats}

    if not cand_by_aid:
        return None

    school = data["school"]
    D = int(school["daysPerWeek"])
    P = int(school["periodsPerDay"])
    lunch_after = int(school.get("lunchAfterPeriod") or 0)
    teachers = {t["id"]: t for t in data.get("teachers", [])}
    classes = {c["id"]: c for c in data.get("classes", [])}
    rooms = {r["id"]: r for r in data.get("rooms", [])}
    buildings = data.get("buildings", [])
    blocks = data.get("blocks", [])
    constraints = data.get("constraints", [])
    options = data.get("options", {})
    cmaps = _extract_constraint_maps(constraints, lunch_after)

    model = cp_model.CpModel()
    penalties = []

    # Sanal blok kayitlari: her biri active_var (1 veya p_sel BoolVar) ile kontrol edilir
    vblocks = []
    aid_pattern_vars = {}  # aid -> list of (pat_str, p_sel)
    emitted_aids = set()

    for b in blocks:
        aid = b["assignmentId"]
        if aid not in cand_by_aid:
            vblocks.append({
                **b,
                "activeVar": 1,
                "patIndex": 0
            })
            continue
        if aid in emitted_aids:
            continue
        emitted_aids.add(aid)
        pc = cand_by_aid[aid]
        p_choices = []
        for pi, pat_str in enumerate(pc["candidatePatterns"]):
            psel = model.NewBoolVar(f"psel_{aid}_{pi}")
            p_choices.append((pat_str, psel))
            if pi > 0:
                penalties.append(psel * (pi * 6))
            parts = _parse_pattern(pat_str, pc.get("hours"), P)
            for idx, length in enumerate(parts):
                vblocks.append({
                    "blockId": f"{aid}:{idx}",
                    "assignmentId": aid,
                    "blockIndex": idx,
                    "blockCount": len(parts),
                    "classId": pc["classId"],
                    "studentGroupId": pc.get("studentGroupId"),
                    "parallelGroupId": None,
                    "subjectKey": pc["subjectKey"],
                    "teacherId": pc.get("teacherId"),
                    "coTeacherIds": pc.get("coTeacherIds") or [],
                    "length": length,
                    "roomId": pc.get("roomId"),
                    "requiredRoomType": pc.get("requiredRoomType"),
                    "allowMultipleSameDay": bool(pc.get("allowMultipleSameDay")),
                    "forbidAcrossLunch": pc.get("forbidAcrossLunch", True),
                    "locked": False,
                    "lockedPlacement": None,
                    "activeVar": psel,
                    "patIndex": pi
                })
        model.AddExactlyOne([pv for _, pv in p_choices])
        aid_pattern_vars[aid] = p_choices

    x_vars = []
    teacher_slot_vars = defaultdict(list)
    teacher_bldg_slot_vars = defaultdict(list)
    class_slot_vars = defaultdict(list)
    class_all_groups = defaultdict(set)
    aid_pat_day_vars = defaultdict(lambda: defaultdict(list))
    class_subj_day_vars = defaultdict(lambda: defaultdict(list))
    parallel_groups = defaultdict(list)

    for vbi, b in enumerate(vblocks):
        cid = b["classId"]
        cls = classes.get(cid, {})
        cls_closed = set(cls.get("closedSlots", []))
        t_ids = [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]
        t_closed = set()
        for tid in t_ids:
            t_closed.update(teachers.get(tid, {}).get("closedSlots", []))

        length = int(b["length"])
        sk = b["subjectKey"]
        forbid_p = cmaps["forbid_hard"].get(sk, set())
        soft_forbid_p = cmaps["forbid_soft"].get(sk, {})
        is_heavy = P >= 5 and sk in cmaps["heavy_set"]
        heavy_late = max(1, min(P - 1, int(cmaps["heavy_late_start"] or (P - 2))))
        locked = bool(b.get("locked"))
        locked_pl = b.get("lockedPlacement")
        act_var = b["activeVar"]
        seed_pl = (seed_placements or {}).get(b["blockId"]) if b.get("patIndex", 0) == 0 else None

        b_vars = {}
        for d in range(D):
            for p in range(P - length + 1):
                if locked and locked_pl:
                    if int(locked_pl["day"]) != d or int(locked_pl["period"]) != p:
                        continue
                crosses_lunch = bool(b.get("forbidAcrossLunch", True) and lunch_after > 0 and length > 1 and p < lunch_after and p + length > lunch_after)
                if cmaps["lunch_hard"] and crosses_lunch:
                    continue
                ok = True
                soft_f_pen = 0
                for k in range(length):
                    slot = f"{d}-{p + k}"
                    if slot in cls_closed or slot in t_closed or (p + k) in forbid_p:
                        ok = False
                        break
                    if (p + k) in soft_forbid_p:
                        soft_f_pen += soft_forbid_p[p + k]
                    if is_heavy and cmaps["heavy_soft_w"] > 0 and (p + k) >= heavy_late:
                        soft_f_pen += cmaps["heavy_soft_w"] if (p + k) >= P - 1 else max(1, cmaps["heavy_soft_w"] // 2)
                if not ok:
                    continue

                var = model.NewBoolVar(f"cx_{vbi}_{d}_{p}")
                b_vars[(d, p)] = var
                if seed_pl is not None:
                    model.AddHint(var, 1 if (int(seed_pl["day"]) == d and int(seed_pl["period"]) == p) else 0)
                if cmaps["lunch_soft_w"] > 0 and crosses_lunch:
                    penalties.append(var * cmaps["lunch_soft_w"])
                if soft_f_pen > 0:
                    penalties.append(var * soft_f_pen)

                for k in range(length):
                    for tid in t_ids:
                        teacher_slot_vars[(tid, d, p + k)].append(var)
                    sg = b.get("studentGroupId")
                    class_slot_vars[(cid, sg, d, p + k)].append(var)
                    class_all_groups[cid].add(sg)
                aid_pat_day_vars[(b["assignmentId"], b["patIndex"], b["blockCount"], bool(b.get("allowMultipleSameDay")))][d].append(var)
                class_subj_day_vars[(cid, sk)][d].append(var)

        if not b_vars:
            if isinstance(act_var, int):
                return None
            model.Add(act_var == 0)
        else:
            if isinstance(act_var, int):
                model.AddExactlyOne(list(b_vars.values()))
            else:
                model.Add(sum(b_vars.values()) == act_var)

        x_vars.append(b_vars)
        if b.get("parallelGroupId"):
            parallel_groups[b["parallelGroupId"]].append(vbi)

    for (tid, d, p), vlist in teacher_slot_vars.items():
        if len(vlist) > 1:
            model.AddAtMostOne(vlist)

    for cid, groups in class_all_groups.items():
        for d in range(D):
            for p in range(P):
                full_vars = class_slot_vars.get((cid, None, d, p), [])
                sub_groups = [g for g in groups if g is not None]
                if not sub_groups:
                    if len(full_vars) > 1:
                        model.AddAtMostOne(full_vars)
                else:
                    for g in sub_groups:
                        combined = full_vars + class_slot_vars.get((cid, g, d, p), [])
                        if len(combined) > 1:
                            model.AddAtMostOne(combined)

    for pg_id, bi_list in parallel_groups.items():
        if len(bi_list) < 2:
            continue
        ref_bi = bi_list[0]
        for other_bi in bi_list[1:]:
            all_dps = set(x_vars[ref_bi].keys()) | set(x_vars[other_bi].keys())
            for dp in all_dps:
                v1 = x_vars[ref_bi].get(dp)
                v2 = x_vars[other_bi].get(dp)
                if v1 is not None and v2 is not None:
                    model.Add(v1 == v2)
                elif v1 is not None:
                    model.Add(v1 == 0)
                elif v2 is not None:
                    model.Add(v2 == 0)

    room_vars = {}
    if rooms:
        room_slot_vars = defaultdict(list)
        for vbi, b in enumerate(vblocks):
            if not x_vars[vbi]:
                continue
            cls = classes.get(b["classId"], {})
            t_ids = [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]
            req_type = b.get("requiredRoomType")
            locked_room = (b.get("lockedPlacement") or {}).get("roomId") if b.get("locked") else None
            fixed_room = locked_room or b.get("roomId") or (None if req_type else cls.get("homeRoomId"))
            if not fixed_room and not req_type:
                continue
            eligible = [
                rid for rid, r in rooms.items()
                if (not fixed_room or rid == fixed_room)
                and (not req_type or r.get("type") == req_type)
                and int(cls.get("studentCount") or 0) <= int(r.get("capacity") or 999)
            ]
            act_var = b["activeVar"]
            if not eligible:
                if isinstance(act_var, int):
                    return None
                model.Add(act_var == 0)
                continue
            if len(eligible) == 1:
                rid = eligible[0]
                r_closed = set(rooms[rid].get("closedSlots", []))
                bid = rooms[rid].get("buildingId")
                for (d, p), var in x_vars[vbi].items():
                    for k in range(int(b["length"])):
                        if f"{d}-{p + k}" in r_closed:
                            model.Add(var == 0)
                        else:
                            room_slot_vars[(rid, d, p + k)].append(var)
                            if bid:
                                for tid in t_ids:
                                    teacher_bldg_slot_vars[(tid, d, p + k, bid)].append(var)
                room_vars[vbi] = {rid: act_var}
            else:
                rv = {rid: model.NewBoolVar(f"cr_{vbi}_{rid}") for rid in eligible}
                model.Add(sum(rv.values()) == act_var)
                room_vars[vbi] = rv
                for rid in eligible:
                    r_closed = set(rooms[rid].get("closedSlots", []))
                    bid = rooms[rid].get("buildingId")
                    for (d, p), xvar in x_vars[vbi].items():
                        both = model.NewBoolVar(f"cxr_{vbi}_{rid}_{d}_{p}")
                        model.AddBoolAnd([xvar, rv[rid]]).OnlyEnforceIf(both)
                        model.AddBoolOr([xvar.Not(), rv[rid].Not()]).OnlyEnforceIf(both.Not())
                        for k in range(int(b["length"])):
                            if f"{d}-{p + k}" in r_closed:
                                model.Add(both == 0)
                            else:
                                room_slot_vars[(rid, d, p + k)].append(both)
                                if bid:
                                    for tid in t_ids:
                                        teacher_bldg_slot_vars[(tid, d, p + k, bid)].append(both)
        for (rid, d, p), vlist in room_slot_vars.items():
            if len(vlist) > 1:
                model.AddAtMostOne(vlist)

    _add_building_constraints(model, D, P, teachers, buildings, teacher_bldg_slot_vars, penalties=penalties, tag="c")

    if cmaps["diff_hard"] or cmaps["diff_soft_w"] > 0:
        for (aid, pi, bcnt, allow_m), dmap in aid_pat_day_vars.items():
            if allow_m or bcnt > D:
                continue
            for d, vlist in dmap.items():
                if len(vlist) > 1:
                    if cmaps["diff_hard"]:
                        model.AddAtMostOne(vlist)
                    else:
                        ex = model.NewIntVar(0, len(vlist) - 1, f"csdex_{aid}_{pi}_{d}")
                        model.Add(ex >= sum(vlist) - 1)
                        penalties.append(ex * cmaps["diff_soft_w"])

    for ri, (sa, sb) in enumerate(cmaps["pair_hard"]):
        for cid in classes.keys():
            for d in range(D):
                va = class_subj_day_vars[(cid, sa)].get(d, [])
                vb = class_subj_day_vars[(cid, sb)].get(d, [])
                if va and vb:
                    ha = va[0] if len(va) == 1 else model.NewBoolVar(f"chas_{ri}_{cid}_{d}")
                    if len(va) > 1:
                        for v in va:
                            model.Add(ha >= v)
                    for v in vb:
                        model.Add(ha + v <= 1)

    for ri, (sa, sb, w) in enumerate(cmaps["pair_soft"]):
        for cid in classes.keys():
            for d in range(D):
                va = class_subj_day_vars[(cid, sa)].get(d, [])
                vb = class_subj_day_vars[(cid, sb)].get(d, [])
                if va and vb:
                    ha = va[0] if len(va) == 1 else model.NewBoolVar(f"cshasA_{ri}_{cid}_{d}")
                    if len(va) > 1:
                        for v in va:
                            model.Add(ha >= v)
                    hb = vb[0] if len(vb) == 1 else model.NewBoolVar(f"cshasB_{ri}_{cid}_{d}")
                    if len(vb) > 1:
                        for v in vb:
                            model.Add(hb >= v)
                    both_ab = model.NewBoolVar(f"csboth_{ri}_{cid}_{d}")
                    model.Add(both_ab >= ha + hb - 1)
                    penalties.append(both_ab * w)

    _add_teacher_class_constraints(model, D, P, vblocks, x_vars, cmaps, penalties=penalties, tag="c")

    auto_free_pat = bool(options.get("autoFreeDayForOpenTeachers"))
    pat_assigned_h = defaultdict(int)
    for a in data.get("assignments", []):
        ah = int(a.get("hours") or 0)
        for tid_a in [x for x in ([a.get("teacherId")] + list(a.get("coTeacherIds", []))) if x]:
            pat_assigned_h[tid_a] += ah
    for tid, t in teachers.items():
        pref_free_p = set(t.get("preferredFreeSlots", []))
        avoid_days_p = set(int(x) for x in (t.get("avoidDays") or []))
        t_closed_p = set(t.get("closedSlots", []))
        open_days_p = max(1, sum(1 for d_i in range(D) if any(f"{d_i}-{p_i}" not in t_closed_p for p_i in range(P))))
        ah_t = pat_assigned_h.get(tid, 0)
        dmax = int(t.get("dmax") or P)
        cmax = int(t.get("cmax") or 0)
        want_free = max(0, min(D - 1, int(t.get("wantFreeDays") or 0)))
        if want_free == 0 and auto_free_pat and D > 1:
            want_free = 1
        exp_d_p = max(1, min(open_days_p, D - want_free)) if want_free > 0 else open_days_p
        bal_ceil_p = max(1, (ah_t + exp_d_p - 1) // exp_d_p) if ah_t > 0 else P
        wday_list = []
        for d in range(D):
            occ_p = []
            for p in range(P):
                vlist = teacher_slot_vars.get((tid, d, p), [])
                if not vlist:
                    occ_p.append(None)
                elif len(vlist) == 1:
                    occ_p.append(vlist[0])
                else:
                    s_var = model.NewBoolVar(f"ctocc_{tid}_{d}_{p}")
                    model.Add(s_var == sum(vlist))
                    occ_p.append(s_var)
                if occ_p[-1] is not None:
                    if f"{d}-{p}" in pref_free_p:
                        penalties.append(occ_p[-1] * 24)
                    if d in avoid_days_p:
                        penalties.append(occ_p[-1] * 10)
            active_occ = [v for v in occ_p if v is not None]
            if active_occ and dmax < P:
                model.Add(sum(active_occ) <= dmax)
            if cmax > 0 and cmax < P:
                for p in range(P - cmax):
                    win = [occ_p[p + k] for k in range(cmax + 1) if occ_p[p + k] is not None]
                    if len(win) > cmax:
                        model.Add(sum(win) <= cmax)
            wday_v, day_gaps = _build_day_envelope(model, f"ct_{tid}_{d}", occ_p)
            if wday_v is not None:
                wday_list.append(wday_v)
                if ah_t >= 6 and len(active_occ) >= 2:
                    shr_p = model.NewIntVar(0, 2, f"ctshr_{tid}_{d}")
                    model.Add(shr_p >= 2 * wday_v - sum(active_occ))
                    penalties.append(shr_p * 20)
                if ah_t >= 4 and len(active_occ) > bal_ceil_p:
                    obal_p = model.NewIntVar(0, P, f"ctobal_{tid}_{d}")
                    model.Add(obal_p >= sum(active_occ) - bal_ceil_p)
                    penalties.append(obal_p * 14)
            for gvar in day_gaps:
                penalties.append(gvar * 400)
        if want_free > 0 and wday_list and D > 1:
            tmax = max(1, D - want_free)
            ex_d = model.NewIntVar(0, D, f"ctexd_{tid}")
            model.Add(ex_d >= sum(wday_list) - tmax)
            penalties.append(ex_d * 260)

    for cid, cls in classes.items():
        dmax = int(cls.get("dmax") or P)
        for d in range(D):
            occ_c = []
            for p in range(P):
                vlist = class_slot_vars.get((cid, None, d, p), [])
                if not vlist:
                    occ_c.append(None)
                elif len(vlist) == 1:
                    occ_c.append(vlist[0])
                else:
                    s_var = model.NewBoolVar(f"ccocc_{cid}_{d}_{p}")
                    model.Add(s_var == sum(vlist))
                    occ_c.append(s_var)
            active_c = [v for v in occ_c if v is not None]
            if active_c and dmax < P:
                model.Add(sum(active_c) <= dmax)
            _, c_gaps = _build_day_envelope(model, f"cc_{cid}_{d}", occ_c)
            for gvar in c_gaps:
                penalties.append(gvar * 100)

    if penalties:
        model.Minimize(sum(penalties))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(1.5, float(time_budget))
    num_workers = int(options.get("numWorkers") or 0)
    cpu_total = os.cpu_count() or 4
    ui_safe_cpus = max(1, cpu_total - 1) if cpu_total >= 4 else max(1, cpu_total)
    solver.parameters.num_search_workers = num_workers if num_workers > 0 else max(1, min(12, ui_safe_cpus))
    solver.parameters.random_seed = int(options.get("seed") or 42)
    solver.parameters.symmetry_level = 2
    solver.parameters.linearization_level = 1

    st = solver.Solve(model)
    if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None

    chosen_patterns = {}
    for aid, p_choices in aid_pattern_vars.items():
        for pat_str, psel in p_choices:
            if solver.Value(psel) == 1:
                chosen_patterns[aid] = pat_str
                break

    placements = {}
    for vbi, b in enumerate(vblocks):
        act_var = b["activeVar"]
        if not isinstance(act_var, int) and solver.Value(act_var) == 0:
            continue
        for (d, p), var in x_vars[vbi].items():
            if solver.Value(var) == 1:
                chosen_room = b.get("roomId")
                if vbi in room_vars:
                    for rid, rvar in room_vars[vbi].items():
                        rval = rvar if isinstance(rvar, int) else solver.Value(rvar)
                        if rval == 1:
                            chosen_room = rid
                            break
                placements[b["blockId"]] = {
                    "day": d,
                    "period": p,
                    "roomId": chosen_room
                }
                break

    elapsed_ms = int((time.time() - t0) * 1000)
    obj_val = solver.ObjectiveValue()
    best_bound = solver.BestObjectiveBound()
    emit("INTERMEDIATE_SOLUTION", {
        "solutionsFound": 1,
        "elapsedMs": elapsed_ms,
        "objectiveValue": obj_val,
        "bestBound": best_bound,
        "assignedBlocks": len(placements),
        "totalBlocks": len(placements),
        "placements": placements,
        "chosenPatterns": chosen_patterns
    })

    return {
        "status": "OPTIMAL" if st == cp_model.OPTIMAL else "FEASIBLE",
        "rawStatus": solver.StatusName(st),
        "elapsedMs": elapsed_ms,
        "solutionsFound": 1,
        "objectiveValue": obj_val,
        "bestBound": best_bound,
        "chosenPatterns": chosen_patterns,
        "statistics": {
            "branches": solver.NumBranches(),
            "conflicts": solver.NumConflicts(),
            "wallTimeSec": solver.WallTime(),
            "numWorkers": solver.parameters.num_search_workers
        },
        "placements": placements
    }


def solve_instance(data):
    t0 = time.time()
    school = data["school"]
    D = int(school["daysPerWeek"])
    P = int(school["periodsPerDay"])
    lunch_after = int(school.get("lunchAfterPeriod") or 0)

    teachers = {t["id"]: t for t in data.get("teachers", [])}
    classes = {c["id"]: c for c in data.get("classes", [])}
    rooms = {r["id"]: r for r in data.get("rooms", [])}
    buildings = data.get("buildings", [])
    blocks = data.get("blocks", [])
    constraints = data.get("constraints", [])
    options = data.get("options", {})
    want_partial = bool(options.get("findPartialOnInfeasible"))
    improve_mode = bool(options.get("improveMode"))
    auto_improve_stop = bool(options.get("autoImproveStop"))
    stream_progress = bool(options.get("streamPlacementProgress", True))
    time_limit = float(options.get("timeLimitSeconds") or 120)
    num_workers_opt = int(options.get("numWorkers") or 0)
    max_auto_workers = 16 if improve_mode else 12
    cpu_total = os.cpu_count() or 4
    ui_safe_cpus = max(1, cpu_total - 1) if cpu_total >= 4 else max(1, cpu_total)
    resolved_workers = num_workers_opt if num_workers_opt > 0 else max(1, min(max_auto_workers, ui_safe_cpus))

    emit("SOLVER_STARTED", {
        "totalBlocks": len(blocks),
        "numWorkers": resolved_workers,
        "timeLimitSeconds": time_limit,
        "improveMode": improve_mode
    })

    # Canli blok yerlestirme akisi: 0/N -> ... -> N/N anlik sayac degisimi + tam tohum bulunursa CP-SAT warm-start
    seed_placements = {}
    if not improve_mode and len(blocks) > 0:
        seed_placements = _stream_fast_constructive(data, t0, emit_live=stream_progress)

    # Sabit blok paritesi matematiksel olarak sigmiyorsa (ornegin 7 saatlik 5 gunde 16x2 sa) bosa bekleme
    if not improve_mode and not data.get("patternCandidates") and len(blocks) > 0:
        parity_errs = _detect_block_parity_conflicts(data)
        if parity_errs:
            first_p = parity_errs[0]
            diag = build_infeasible_diagnostics(data)
            return {
                "status": "INFEASIBLE",
                "rawStatus": "PRECHECK_BLOCK_PARITY",
                "message": (
                    f"{first_p['name']}: En az {first_p['neededBlocks']} adet {first_p['minLength']}+ saatlik blok "
                    f"acik bitisik saatlere (en fazla {first_p['maxCapacity']}) sigmiyor; bazi bloklari 1+1 bolun."
                ),
                "elapsedMs": int((time.time() - t0) * 1000),
                "solutionsFound": 0,
                "objectiveValue": None,
                "bestBound": None,
                "statistics": {"branches": 0, "conflicts": 0, "wallTimeSec": round(time.time() - t0, 3), "numWorkers": resolved_workers},
                "placements": {},
                "partialPlacements": dict(seed_placements) if seed_placements else None,
                "infeasibleDiagnostics": diag
            }

    # Yalnizca %100 tam ve tutarli baslangic tohumu oldugunda CP-SAT repair_hint'e tam ipucu ver (kismi cikmaz tohumla kilitleme!)
    use_seed_hints = len(blocks) > 0 and len(seed_placements) == len(blocks)
    all_blocks_hinted = len(blocks) > 0 and all(
        bool(
            bb.get("lockedPlacement")
            or (options.get("useHints", True) and bb.get("hintPlacement"))
            or (use_seed_hints and seed_placements.get(bb["blockId"]))
        )
        for bb in blocks
    )

    cmaps = _extract_constraint_maps(constraints, lunch_after)
    diff_day_active = cmaps["diff_hard"]
    diff_soft_weight = cmaps["diff_soft_w"]
    lunch_hard = cmaps["lunch_hard"]
    lunch_soft_weight = cmaps["lunch_soft_w"]
    forbid_map = cmaps["forbid_hard"]
    forbid_soft_map = cmaps["forbid_soft"]
    pair_rules = cmaps["pair_hard"]
    pair_soft_rules = cmaps["pair_soft"]
    heavy_set = cmaps["heavy_set"]
    heavy_hard = cmaps["heavy_hard"] and P >= 5
    heavy_soft_w = cmaps["heavy_soft_w"] if P >= 5 else 0
    heavy_late_start = max(1, min(P - 1, int(cmaps["heavy_late_start"] or (P - 2)))) if P >= 5 else P
    class_heavy_fit = set()
    if heavy_hard and heavy_set:
        for cid_k, c_obj in classes.items():
            cl_s = set(c_obj.get("closedSlots", []))
            cap_h = sum(1 for d_i in range(D) for p_i in range(heavy_late_start) if f"{d_i}-{p_i}" not in cl_s)
            req_h = sum(int(bb["length"]) for bb in blocks if bb["classId"] == cid_k and bb["subjectKey"] in heavy_set)
            if req_h <= cap_h:
                class_heavy_fit.add(cid_k)
    is_dual_shift = str(school.get("educationMode") or "") == "dual_shift"
    teacher_shift_day_vars = defaultdict(lambda: defaultdict(list))

    model = cp_model.CpModel()
    penalties = []

    # 1. Her blok icin gecerli (d, p) aday degiskenleri olustur
    x_vars = []
    block_day_vars = []
    teacher_slot_vars = defaultdict(list)
    teacher_bldg_slot_vars = defaultdict(list)
    class_slot_vars = defaultdict(list)
    class_all_groups = defaultdict(set)
    assignment_day_vars = defaultdict(lambda: defaultdict(list))
    class_subj_day_vars = defaultdict(lambda: defaultdict(list))
    parallel_groups = defaultdict(list)
    teacher_assigned_hours = defaultdict(int)

    for bi, b in enumerate(blocks):
        cid = b["classId"]
        cls = classes.get(cid, {})
        cls_closed = set(cls.get("closedSlots", []))
        t_ids = [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]
        t_closed = set()
        for tid in t_ids:
            t_closed.update(teachers.get(tid, {}).get("closedSlots", []))
            teacher_assigned_hours[tid] += int(b["length"])

        length = int(b["length"])
        sk = b["subjectKey"]
        forbid_p = forbid_map.get(sk, set())
        soft_forbid_p = forbid_soft_map.get(sk, {})
        locked = bool(b.get("locked"))
        locked_pl = b.get("lockedPlacement")
        hint_pl = b.get("hintPlacement") if options.get("useHints", True) else None
        if not hint_pl and use_seed_hints:
            hint_pl = seed_placements.get(b["blockId"])

        b_vars = {}
        b_days = defaultdict(list)

        for d in range(D):
            for p in range(P - length + 1):
                if locked and locked_pl:
                    if int(locked_pl["day"]) != d or int(locked_pl["period"]) != p:
                        continue
                crosses_lunch = bool(b.get("forbidAcrossLunch", True) and lunch_after > 0 and length > 1 and p < lunch_after and p + length > lunch_after)
                if lunch_hard and crosses_lunch:
                    continue
                ok = True
                soft_forbid_pen = 0
                is_heavy = sk in heavy_set
                enforce_heavy_hard = heavy_hard and is_heavy and (cid in class_heavy_fit)
                cls_shift = str(cls.get("shift") or "full")
                for k in range(length):
                    slot = f"{d}-{p + k}"
                    if slot in cls_closed or slot in t_closed or (p + k) in forbid_p or (enforce_heavy_hard and (p + k) >= heavy_late_start):
                        ok = False
                        break
                    if (p + k) in soft_forbid_p:
                        soft_forbid_pen += soft_forbid_p[p + k]
                    if is_heavy and heavy_soft_w > 0 and (p + k) >= heavy_late_start:
                        soft_forbid_pen += heavy_soft_w if (p + k) >= P - 1 else max(1, heavy_soft_w // 2)
                if not ok:
                    continue

                var = model.NewBoolVar(f"x_{bi}_{d}_{p}")
                b_vars[(d, p)] = var
                b_days[d].append(var)

                if lunch_soft_weight > 0 and crosses_lunch:
                    penalties.append(var * lunch_soft_weight)
                if soft_forbid_pen > 0:
                    penalties.append(var * soft_forbid_pen)
                if is_dual_shift and cls_shift in ("morning", "afternoon"):
                    for tid in t_ids:
                        teacher_shift_day_vars[(tid, d)][cls_shift].append((p, length, var))

                for k in range(length):
                    for tid in t_ids:
                        teacher_slot_vars[(tid, d, p + k)].append(var)
                    sg = b.get("studentGroupId")
                    class_slot_vars[(cid, sg, d, p + k)].append(var)
                    class_all_groups[cid].add(sg)

                assignment_day_vars[b["assignmentId"]][d].append(var)
                class_subj_day_vars[(cid, sk)][d].append(var)

        if not b_vars:
            if data.get("patternCandidates"):
                rem_budget = max(2.0, (time_limit - (time.time() - t0)) if time_limit > 0 else 15.0)
                alt_res = solve_with_pattern_choices(data, t0, rem_budget)
                if alt_res is not None:
                    return alt_res
            partial_pl = {}
            diag = None
            if want_partial:
                partial_pl, zc = solve_max_partial(data, partial_time_limit=2.5, seed_placements=seed_placements)
                diag = build_infeasible_diagnostics(data, zc)
            elapsed_ms = int((time.time() - t0) * 1000)
            out = {
                "status": "INFEASIBLE",
                "rawStatus": "NO_CANDIDATE_SLOT",
                "elapsedMs": elapsed_ms,
                "placements": {},
                "message": f"Blok {b['blockId']} icin hic uygun zaman dilimi yok."
            }
            if want_partial:
                out["partialPlacements"] = partial_pl
                out["infeasibleDiagnostics"] = diag
            return out

        # Tam ve tutarli warm-start ipucu: tum bloklarda ipucu varsa rakip degiskenleri 0 ipucuyla kapat; kismi ipucunda yalnizca 1 ipucu ver
        if hint_pl:
            h_dp = (int(hint_pl["day"]), int(hint_pl["period"]))
            if h_dp in b_vars:
                if all_blocks_hinted:
                    for dp_key, var in b_vars.items():
                        model.AddHint(var, 1 if dp_key == h_dp else 0)
                else:
                    model.AddHint(b_vars[h_dp], 1)

        # Her blok tam olarak bir yere yerlesmeli
        model.AddExactlyOne(list(b_vars.values()))
        x_vars.append(b_vars)
        block_day_vars.append(b_days)

        if b.get("parallelGroupId"):
            parallel_groups[b["parallelGroupId"]].append(bi)

    # 2. Ogretmen cakismasizligi
    for (tid, d, p), vlist in teacher_slot_vars.items():
        if len(vlist) > 1:
            model.AddAtMostOne(vlist)

    # 3. Sinif ve ogrenci grubu cakismasizligi
    for cid, groups in class_all_groups.items():
        for d in range(D):
            for p in range(P):
                full_vars = class_slot_vars.get((cid, None, d, p), [])
                sub_groups = [g for g in groups if g is not None]
                if not sub_groups:
                    if len(full_vars) > 1:
                        model.AddAtMostOne(full_vars)
                else:
                    for g in sub_groups:
                        combined = full_vars + class_slot_vars.get((cid, g, d, p), [])
                        if len(combined) > 1:
                            model.AddAtMostOne(combined)

    # 4. Paralel grup senkronizasyonu
    for pg_id, bi_list in parallel_groups.items():
        if len(bi_list) < 2:
            continue
        ref_bi = bi_list[0]
        for other_bi in bi_list[1:]:
            all_dps = set(x_vars[ref_bi].keys()) | set(x_vars[other_bi].keys())
            for dp in all_dps:
                v1 = x_vars[ref_bi].get(dp)
                v2 = x_vars[other_bi].get(dp)
                if v1 is not None and v2 is not None:
                    model.Add(v1 == v2)
                elif v1 is not None:
                    model.Add(v1 == 0)
                elif v2 is not None:
                    model.Add(v2 == 0)

    # 5. Derslik atamasi, kapasite ve bina takibi
    room_vars = {}
    if rooms:
        room_slot_vars = defaultdict(list)
        for bi, b in enumerate(blocks):
            cls = classes.get(b["classId"], {})
            t_ids = [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]
            req_type = b.get("requiredRoomType")
            locked_room = (b.get("lockedPlacement") or {}).get("roomId") if b.get("locked") else None
            fixed_room = locked_room or b.get("roomId") or (None if req_type else cls.get("homeRoomId"))
            if not fixed_room and not req_type:
                continue

            eligible = []
            for rid, r in rooms.items():
                if fixed_room and rid != fixed_room:
                    continue
                if req_type and r.get("type") != req_type:
                    continue
                if int(cls.get("studentCount") or 0) > int(r.get("capacity") or 999):
                    continue
                eligible.append(rid)

            if not eligible:
                partial_pl = {}
                diag = None
                if want_partial:
                    partial_pl, zc = solve_max_partial(data, partial_time_limit=2.5)
                    diag = build_infeasible_diagnostics(data, zc)
                elapsed_ms = int((time.time() - t0) * 1000)
                out = {
                    "status": "INFEASIBLE",
                    "rawStatus": "NO_ELIGIBLE_ROOM",
                    "elapsedMs": elapsed_ms,
                    "placements": {},
                    "message": f"Blok {b['blockId']} icin uygun derslik bulunamadi."
                }
                if want_partial:
                    out["partialPlacements"] = partial_pl
                    out["infeasibleDiagnostics"] = diag
                return out

            if len(eligible) == 1:
                rid = eligible[0]
                r_closed = set(rooms[rid].get("closedSlots", []))
                bid = rooms[rid].get("buildingId")
                for (d, p), var in x_vars[bi].items():
                    for k in range(int(b["length"])):
                        if f"{d}-{p + k}" in r_closed:
                            model.Add(var == 0)
                        else:
                            room_slot_vars[(rid, d, p + k)].append(var)
                            if bid:
                                for tid in t_ids:
                                    teacher_bldg_slot_vars[(tid, d, p + k, bid)].append(var)
                room_vars[bi] = {rid: 1}
            else:
                rv = {rid: model.NewBoolVar(f"r_{bi}_{rid}") for rid in eligible}
                model.AddExactlyOne(list(rv.values()))
                room_vars[bi] = rv
                hint_room = (b.get("hintPlacement") or {}).get("roomId") if options.get("useHints", True) else None
                if hint_room and hint_room in rv:
                    for rid_k, rvar in rv.items():
                        model.AddHint(rvar, 1 if rid_k == hint_room else 0)
                for rid in eligible:
                    r_closed = set(rooms[rid].get("closedSlots", []))
                    bid = rooms[rid].get("buildingId")
                    for (d, p), xvar in x_vars[bi].items():
                        both = model.NewBoolVar(f"xr_{bi}_{rid}_{d}_{p}")
                        model.AddBoolAnd([xvar, rv[rid]]).OnlyEnforceIf(both)
                        model.AddBoolOr([xvar.Not(), rv[rid].Not()]).OnlyEnforceIf(both.Not())
                        for k in range(int(b["length"])):
                            if f"{d}-{p + k}" in r_closed:
                                model.Add(both == 0)
                            else:
                                room_slot_vars[(rid, d, p + k)].append(both)
                                if bid:
                                    for tid in t_ids:
                                        teacher_bldg_slot_vars[(tid, d, p + k, bid)].append(both)

        for (rid, d, p), vlist in room_slot_vars.items():
            if len(vlist) > 1:
                model.AddAtMostOne(vlist)

    # 5b. Bina gecis sureleri (HARD) ve bina degisim limitleri (HIGH/soft)
    _add_building_constraints(model, D, P, teachers, buildings, teacher_bldg_slot_vars, penalties=penalties, tag="m")

    # 6. Ayni dersin bloklari farkli gunlere (HARD veya HIGH/NORMAL/PREFERENCE)
    if diff_day_active or diff_soft_weight > 0:
        block_counts = defaultdict(int)
        allow_multi = {}
        for b in blocks:
            block_counts[b["assignmentId"]] += 1
            allow_multi[b["assignmentId"]] = bool(b.get("allowMultipleSameDay"))
        for aid, dmap in assignment_day_vars.items():
            if allow_multi.get(aid) or block_counts[aid] > D:
                continue
            for d, vlist in dmap.items():
                if len(vlist) > 1:
                    if diff_day_active:
                        model.AddAtMostOne(vlist)
                    else:
                        same_day_ex = model.NewIntVar(0, len(vlist) - 1, f"sdex_{aid}_{d}")
                        model.Add(same_day_ex >= sum(vlist) - 1)
                        penalties.append(same_day_ex * diff_soft_weight)

    # 7. Iki ders ayni gune dusmesin (HARD ve HIGH/NORMAL/PREFERENCE)
    for ri, (sa, sb) in enumerate(pair_rules):
        for cid in classes.keys():
            for d in range(D):
                va = class_subj_day_vars[(cid, sa)].get(d, [])
                vb = class_subj_day_vars[(cid, sb)].get(d, [])
                if va and vb:
                    ha = va[0] if len(va) == 1 else model.NewBoolVar(f"has_{ri}_{cid}_{sa}_{d}")
                    if len(va) > 1:
                        for v in va:
                            model.Add(ha >= v)
                    for v in vb:
                        model.Add(ha + v <= 1)

    for ri, (sa, sb, w) in enumerate(pair_soft_rules):
        for cid in classes.keys():
            for d in range(D):
                va = class_subj_day_vars[(cid, sa)].get(d, [])
                vb = class_subj_day_vars[(cid, sb)].get(d, [])
                if va and vb:
                    ha = va[0] if len(va) == 1 else model.NewBoolVar(f"shasA_{ri}_{cid}_{d}")
                    if len(va) > 1:
                        for v in va:
                            model.Add(ha >= v)
                    hb = vb[0] if len(vb) == 1 else model.NewBoolVar(f"shasB_{ri}_{cid}_{d}")
                    if len(vb) > 1:
                        for v in vb:
                            model.Add(hb >= v)
                    both_ab = model.NewBoolVar(f"sboth_{ri}_{cid}_{d}")
                    model.Add(both_ab >= ha + hb - 1)
                    penalties.append(both_ab * w)

    # 7b. Ayni ogretmen - ayni sinif gun ici tekrar azaltma ve art arda gelmeme (en az 1 saat ara)
    _add_teacher_class_constraints(model, D, P, blocks, x_vars, cmaps, penalties=penalties, tag="m")

    # 7c. Ikili ogretimde (Sabahci + Oglenci) ayni gun cift devreye giren ogretmenlerin devre gecis ucurumunu azaltma
    if is_dual_shift and teacher_shift_day_vars:
        for (tid, d), smap in teacher_shift_day_vars.items():
            m_list = smap.get("morning")
            a_list = smap.get("afternoon")
            if m_list and a_list:
                has_m = model.NewBoolVar(f"dsm_{tid}_{d}")
                has_a = model.NewBoolVar(f"dsa_{tid}_{d}")
                for _, _, mv in m_list:
                    model.Add(has_m >= mv)
                for _, _, av in a_list:
                    model.Add(has_a >= av)
                both_s = model.NewBoolVar(f"dsb_{tid}_{d}")
                model.Add(both_s >= has_m + has_a - 1)
                penalties.append(both_s * 55)
                for mp, mlen, mv in m_list:
                    if mp + mlen <= max(1, P - 3):
                        early_m = model.NewBoolVar(f"dsem_{tid}_{d}_{mp}_{id(mv)}")
                        model.Add(early_m >= mv + has_a - 1)
                        penalties.append(early_m * 14)
                for ap, _alen, av in a_list:
                    if ap >= 3:
                        late_a = model.NewBoolVar(f"dsla_{tid}_{d}_{ap}_{id(av)}")
                        model.Add(late_a >= av + has_m - 1)
                        penalties.append(late_a * 14)

    # 8-10. Ogretmen/Sinif gunluk limitleri, O(P) pencere zarfi, yuk dengesi, nobet gunu ve bos gun optimizasyonu
    prio = str(options.get("objectivePriority") or "gaps_max")
    if prio == "gaps_max":
        gap_weight = 520 if improve_mode else 400
        multi_gap_weight = 180 if improve_mode else 120
        free_day_weight = 310 if improve_mode else 260
        class_gap_weight = 180 if improve_mode else 140
        bal_weight = 24 if improve_mode else 8
    elif prio == "gaps":
        gap_weight = 160 if improve_mode else 90
        multi_gap_weight = 50 if improve_mode else 25
        free_day_weight = 300 if improve_mode else 250
        class_gap_weight = 150 if improve_mode else 110
        bal_weight = 28 if improve_mode else 12
    else:
        gap_weight = 60 if improve_mode else 25
        multi_gap_weight = 15 if improve_mode else 5
        free_day_weight = 300 if improve_mode else 250
        class_gap_weight = 150 if improve_mode else 110
        bal_weight = 75 if improve_mode else 55

    auto_free_open = bool(options.get("autoFreeDayForOpenTeachers"))

    teacher_min_days = defaultdict(int)
    if diff_day_active:
        t_assign_cnt = defaultdict(lambda: defaultdict(int))
        for b in blocks:
            if b.get("allowMultipleSameDay"):
                continue
            aid = b["assignmentId"]
            for tb in [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]:
                t_assign_cnt[tb][aid] += 1
        for tb, amap in t_assign_cnt.items():
            mx = max(amap.values()) if amap else 0
            teacher_min_days[tb] = max(teacher_min_days[tb], min(D, mx))
    if cmaps["tc_diff_hard"]:
        t_cls_cnt = defaultdict(lambda: defaultdict(int))
        for b in blocks:
            for tb in [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]:
                t_cls_cnt[tb][b["classId"]] += 1
        for tb, cmap in t_cls_cnt.items():
            for cnt in cmap.values():
                if cnt <= D:
                    teacher_min_days[tb] = max(teacher_min_days[tb], cnt)
    if cmaps["tc_max_hard"] > 0:
        mh_cap = int(cmaps["tc_max_hard"])
        t_cls_hrs = defaultdict(lambda: defaultdict(int))
        for b in blocks:
            blen_h = int(b["length"])
            for tb in [t for t in ([b.get("teacherId")] + list(b.get("coTeacherIds", []))) if t]:
                t_cls_hrs[tb][b["classId"]] += blen_h
        for tb, hmap in t_cls_hrs.items():
            for hrs in hmap.values():
                req_d = (hrs + mh_cap - 1) // mh_cap
                if req_d <= D:
                    teacher_min_days[tb] = max(teacher_min_days[tb], req_d)

    for tid, t in teachers.items():
        pref_free = set(t.get("preferredFreeSlots", []))
        avoid_days = set(int(x) for x in t.get("avoidDays", []))
        t_closed = set(t.get("closedSlots", []))
        dmin = int(t.get("dmin") or 0)
        dmax = int(t.get("dmax") or P)
        cmax = int(t.get("cmax") or 0)
        eff_dmax = max(1, min(P, dmax))
        assigned_h = teacher_assigned_hours.get(tid, 0)
        min_req_days = teacher_min_days.get(tid, 1 if assigned_h > 0 else 0)

        # Manuel kapatilan tam ve kismi gunlerin gercek acik saat kapasitesini hesapla
        open_day_caps = sorted(
            [
                min(eff_dmax, sum(1 for p in range(P) if f"{d}-{p}" not in t_closed))
                for d in range(D)
                if any(f"{d}-{p}" not in t_closed for p in range(P))
            ],
            reverse=True
        )
        closed_days_cnt = D - len(open_day_caps)
        open_days_cnt = max(1, len(open_day_caps))

        min_days_cap = 0
        if assigned_h > 0:
            acc_cap = 0
            for dc in open_day_caps:
                acc_cap += dc
                min_days_cap += 1
                if acc_cap >= assigned_h:
                    break
            if acc_cap < assigned_h:
                min_days_cap = open_days_cnt

        min_needed_days = max(min_days_cap, min_req_days, 1 if assigned_h > 0 else 0)
        max_feasible_free = max(0, D - min_needed_days) if assigned_h > 0 else max(0, D - 1)
        raw_want_free = max(0, min(D - 1, int(t.get("wantFreeDays") or 0)))
        # Manuel kapatilan gun/saatler nedeniyle hedef asildiysa gercek kapasiteye (max_feasible_free) otomatik uyarla
        want_free = min(raw_want_free, max_feasible_free)
        can_optimize_days = assigned_h > 0 and D > 1 and min_needed_days < D
        if want_free == 0 and closed_days_cnt == 0 and auto_free_open and can_optimize_days:
            want_free = min(1, max_feasible_free)
        compact_days = bool(t.get("compactDays"))

        if auto_free_open and can_optimize_days:
            exp_days = max(1, min(open_days_cnt, min_needed_days))
        elif want_free > 0:
            exp_days = max(1, min(open_days_cnt, D - want_free))
        else:
            exp_days = open_days_cnt
        bal_ceil = max(1, (assigned_h + exp_days - 1) // exp_days) if assigned_h > 0 else P

        working_day_vars = []
        wday_by_d = {}
        week_gaps = []

        for d in range(D):
            occ_p = []
            for p in range(P):
                vlist = teacher_slot_vars.get((tid, d, p), [])
                if not vlist:
                    occ_p.append(None)
                    continue
                if len(vlist) == 1:
                    s_var = vlist[0]
                else:
                    s_var = model.NewBoolVar(f"o_{tid}_{d}_{p}")
                    model.Add(s_var == sum(vlist))
                occ_p.append(s_var)

                if f"{d}-{p}" in pref_free:
                    penalties.append(s_var * (30 if improve_mode else 20))
                if d in avoid_days:
                    penalties.append(s_var * (14 if improve_mode else 8))
                if improve_mode and p == P - 1 and P >= 6:
                    penalties.append(s_var * 2)

            active_day = [v for v in occ_p if v is not None]
            if active_day and dmax < P:
                model.Add(sum(active_day) <= dmax)
            if cmax > 0 and cmax < P:
                for p in range(P - cmax):
                    win = [occ_p[p + k] for k in range(cmax + 1) if occ_p[p + k] is not None]
                    if len(win) > cmax:
                        model.Add(sum(win) <= cmax)

            wday, day_gaps = _build_day_envelope(model, f"t_{tid}_{d}", occ_p)
            if wday is not None:
                working_day_vars.append(wday)
                wday_by_d[d] = wday
                if compact_days:
                    penalties.append(wday * (6 if improve_mode else 2))

                # Gunluk minimum ders (dmin) veya tek saatlik yalniz gun onleme
                if dmin > 0:
                    req_dmin = min(P, dmin)
                    udmin = model.NewIntVar(0, req_dmin, f"udmin_{tid}_{d}")
                    model.Add(udmin >= req_dmin * wday - sum(active_day))
                    penalties.append(udmin * (95 if improve_mode else 75))
                elif assigned_h >= 6 and len(active_day) >= 2:
                    shr = model.NewIntVar(0, 2, f"shr_{tid}_{d}")
                    model.Add(shr >= 2 * wday - sum(active_day))
                    penalties.append(shr * (35 if improve_mode else 18))

                # Gunluk ders yuku dengesi
                if assigned_h >= 4 and bal_weight > 0 and len(active_day) > bal_ceil:
                    obal = model.NewIntVar(0, P, f"obal_{tid}_{d}")
                    model.Add(obal >= sum(active_day) - bal_ceil)
                    penalties.append(obal * bal_weight)

            for gvar in day_gaps:
                penalties.append(gvar * gap_weight)
                week_gaps.append(gvar)

            if multi_gap_weight > 0 and len(day_gaps) >= 2:
                extra_gaps = model.NewIntVar(0, len(day_gaps), f"egap_{tid}_{d}")
                model.Add(extra_gaps >= sum(day_gaps) - 1)
                penalties.append(extra_gaps * multi_gap_weight)

            if day_gaps and t.get("maxDailyGaps") is not None:
                dglim = max(0, int(t["maxDailyGaps"]))
                ex_dg = model.NewIntVar(0, len(day_gaps), f"exdg_{tid}_{d}")
                model.Add(ex_dg >= sum(day_gaps) - dglim)
                penalties.append(ex_dg * 160)

        if week_gaps and t.get("maxWeeklyGaps") is not None:
            wglim = max(0, int(t["maxWeeklyGaps"]))
            ex_wg = model.NewIntVar(0, len(week_gaps), f"exwg_{tid}")
            model.Add(ex_wg >= sum(week_gaps) - wglim)
            penalties.append(ex_wg * 160)

        # Nobet gunu bos kalmasin tercihi (bos gun secilirken nobetsiz gunu tercih eder)
        duty_day = t.get("dutyDay")
        if duty_day is not None and assigned_h > 0 and (want_free > 0 or auto_free_open or improve_mode):
            dd = int(duty_day)
            if dd in wday_by_d:
                empty_duty = model.NewBoolVar(f"eduty_{tid}")
                model.Add(empty_duty + wday_by_d[dd] >= 1)
                penalties.append(empty_duty * (45 if improve_mode else 35))

        # Cift ceza binmesini (double-penalty) onleyerek once birincil want_free hedefini, ardindan (kullanici Maksimum bos gun / compactDays actiysa) ek bos gunleri odullendir
        if want_free > 0 and working_day_vars and D > 1:
            target_max_days = max(1, D - want_free)
            excess_days = model.NewIntVar(0, D, f"exday_{tid}")
            model.Add(excess_days >= sum(working_day_vars) - target_max_days)
            penalties.append(excess_days * free_day_weight)
            if (auto_free_open or compact_days) and can_optimize_days and target_max_days > min_needed_days:
                bonus_w = 55 if auto_free_open else 28
                extra_work_days = model.NewIntVar(0, D, f"mxday_{tid}")
                model.Add(extra_work_days >= sum(working_day_vars) - min_needed_days)
                penalties.append(extra_work_days * bonus_w)
        elif (auto_free_open or compact_days) and can_optimize_days and working_day_vars:
            max_free_weight = (195 if improve_mode else 155) if auto_free_open else 55
            extra_work_days = model.NewIntVar(0, D, f"mxday_{tid}")
            model.Add(extra_work_days >= sum(working_day_vars) - min_needed_days)
            penalties.append(extra_work_days * max_free_weight)

    # Sinif gunluk maks ders (dmax), sabah 1. dersten baslama (kompaktlik) ve gun ici bosluk cezasi
    for cid, cls in classes.items():
        dmax = int(cls.get("dmax") or P)
        cls_gap_lim = cls.get("maxDailyGaps")
        for d in range(D):
            occ_c = []
            for p in range(P):
                vlist = class_slot_vars.get((cid, None, d, p), [])
                if not vlist:
                    occ_c.append(None)
                elif len(vlist) == 1:
                    occ_c.append(vlist[0])
                else:
                    s_var = model.NewBoolVar(f"co_{cid}_{d}_{p}")
                    model.Add(s_var == sum(vlist))
                    occ_c.append(s_var)
            active_c = [v for v in occ_c if v is not None]
            if active_c and dmax < P:
                model.Add(sum(active_c) <= dmax)
            if improve_mode and P >= 6 and occ_c[P - 1] is not None:
                penalties.append(occ_c[P - 1] * 2)

            wday_c, c_gaps = _build_day_envelope(model, f"c_{cid}_{d}", occ_c)
            if wday_c is not None and len(active_c) >= 2:
                first_open_p = next((p for p in range(P) if occ_c[p] is not None), None)
                if first_open_p is not None and occ_c[first_open_p] is not wday_c:
                    cls_late = model.NewBoolVar(f"cls_ls_{cid}_{d}")
                    model.Add(cls_late >= wday_c - occ_c[first_open_p])
                    penalties.append(cls_late * (22 if improve_mode else 12))

            for gvar in c_gaps:
                penalties.append(gvar * class_gap_weight)
            if c_gaps and cls_gap_lim is not None:
                cgl = max(0, int(cls_gap_lim))
                if cgl > 0:
                    ex_cg = model.NewIntVar(0, len(c_gaps), f"excg_{cid}_{d}")
                    model.Add(ex_cg >= sum(c_gaps) - cgl)
                    penalties.append(ex_cg * 140)

    # En kisitli bloklardan (kilitli -> paralel -> dar adayli -> uzun bloklu) baslayan ve 2+ saatlik bloklarda parite koruyan arama stratejisi
    cls_closed_lookup = {cid_k: set(c_obj.get("closedSlots", [])) for cid_k, c_obj in classes.items()}

    def _seg_parity_offset(cid_k, d_k, p_k):
        c_cl = cls_closed_lookup.get(cid_k, ())
        seg_s = p_k
        while seg_s > 0 and f"{d_k}-{seg_s - 1}" not in c_cl and not (lunch_hard and lunch_after > 0 and seg_s == lunch_after):
            seg_s -= 1
        return (p_k - seg_s) % 2

    ordered_bis = sorted(
        range(len(blocks)),
        key=lambda bi: (
            0 if blocks[bi].get("locked") else (1 if blocks[bi].get("parallelGroupId") else 2),
            len(x_vars[bi]),
            -int(blocks[bi]["length"])
        )
    )
    decision_vars = []
    for bi in ordered_bis:
        blen_i = int(blocks[bi]["length"])
        cid_i = blocks[bi]["classId"]
        if blen_i >= 2:
            ordered_dps = sorted(x_vars[bi].keys(), key=lambda dp: (dp[0], _seg_parity_offset(cid_i, dp[0], dp[1]), dp[1]))
        else:
            ordered_dps = sorted(x_vars[bi].keys())
        for dp in ordered_dps:
            decision_vars.append(x_vars[bi][dp])
    if decision_vars:
        model.AddDecisionStrategy(decision_vars, cp_model.CHOOSE_FIRST, cp_model.SELECT_MAX_VALUE)

    if penalties:
        model.Minimize(sum(penalties))

    # 11. Cozucu yapilandirmasi (cok cekirdekli LNS + ipucu onarimi + simetri kirma + guclu kesiler)
    has_pat_cands = bool(data.get("patternCandidates"))
    spent_sec = max(0.0, time.time() - t0)
    rem_total = max(1.5, time_limit - spent_sec) if time_limit > 0 else 0.0
    primary_limit = rem_total
    if has_pat_cands and rem_total >= 6.0:
        primary_limit = max(3.0, rem_total * 0.72)

    solver = cp_model.CpSolver()
    if primary_limit > 0:
        solver.parameters.max_time_in_seconds = primary_limit
    solver.parameters.num_search_workers = resolved_workers
    solver.parameters.random_seed = int(options.get("seed") or 42)
    solver.parameters.symmetry_level = 2
    solver.parameters.linearization_level = 2 if (improve_mode or len(blocks) <= 240) else 1
    if hasattr(solver.parameters, "repair_hint"):
        solver.parameters.repair_hint = True
    if hasattr(solver.parameters, "cp_model_probing_level"):
        solver.parameters.cp_model_probing_level = 2 if (improve_mode or len(blocks) <= 240) else 0

    callback = SolutionStreamer(
        x_vars,
        room_vars,
        blocks,
        t0,
        stop_when_complete=bool(options.get("stopWhenComplete")),
        grace_seconds=float(options.get("autoStopGraceSeconds") or 1.2),
        auto_improve_stop=auto_improve_stop,
        stagnation_seconds=float(options.get("improveStagnationSeconds") or 6.5)
    )
    try:
        status_code = solver.Solve(model, callback)
    finally:
        callback.cancel_timer()

    # Eger birincil blok oruntuleri ile INFEASIBLE donduyse VEYA Iyileştir modunda alternatif blok oruntusu daha yuksek kalite uretebilecekse otomatik dene!
    if status_code == cp_model.INFEASIBLE and has_pat_cands:
        rem_budget = max(2.0, (time_limit - (time.time() - t0)) if time_limit > 0 else 15.0)
        alt_res = solve_with_pattern_choices(data, t0, rem_budget)
        if alt_res is not None:
            return alt_res
    elif (
        has_pat_cands
        and status_code in (cp_model.OPTIMAL, cp_model.FEASIBLE)
        and not bool(options.get("stopWhenComplete"))
        and (improve_mode or solver.ObjectiveValue() >= gap_weight)
    ):
        rem_budget = (time_limit - (time.time() - t0)) if time_limit > 0 else 10.0
        if rem_budget >= 2.2 and solver.ObjectiveValue() > 25:
            prim_pl = callback.last_placements
            alt_res = solve_with_pattern_choices(data, t0, rem_budget, seed_placements=prim_pl)
            if (
                alt_res is not None
                and alt_res.get("objectiveValue") is not None
                and alt_res["objectiveValue"] + 6 < solver.ObjectiveValue()
            ):
                return alt_res

    elapsed_ms = int((time.time() - t0) * 1000)

    status_map = {
        cp_model.OPTIMAL: "OPTIMAL",
        cp_model.FEASIBLE: "FEASIBLE",
        cp_model.INFEASIBLE: "INFEASIBLE",
        cp_model.MODEL_INVALID: "ERROR",
        cp_model.UNKNOWN: "TIME_LIMIT" if (primary_limit > 0 and elapsed_ms >= int(primary_limit * 900)) else "UNKNOWN"
    }
    mapped_status = status_map.get(status_code, "UNKNOWN")
    raw_name = solver.StatusName(status_code)

    placements = {}
    if status_code in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        placements = callback.last_placements
        if not placements:
            for bi, b in enumerate(blocks):
                for (d, p), var in x_vars[bi].items():
                    if solver.Value(var) == 1:
                        chosen_room = b.get("roomId")
                        if bi in room_vars:
                            for rid, rvar in room_vars[bi].items():
                                rval = rvar if isinstance(rvar, int) else solver.Value(rvar)
                                if rval == 1:
                                    chosen_room = rid
                                    break
                        placements[b["blockId"]] = {"day": d, "period": p, "roomId": chosen_room}
                        break

    obj_val = solver.ObjectiveValue() if status_code in (cp_model.OPTIMAL, cp_model.FEASIBLE) else None
    best_bound = solver.BestObjectiveBound() if status_code in (cp_model.OPTIMAL, cp_model.FEASIBLE) else None

    result = {
        "status": mapped_status,
        "rawStatus": raw_name,
        "elapsedMs": elapsed_ms,
        "solutionsFound": callback.solutions_found,
        "objectiveValue": obj_val,
        "bestBound": best_bound,
        "statistics": {
            "branches": solver.NumBranches(),
            "conflicts": solver.NumConflicts(),
            "wallTimeSec": solver.WallTime(),
            "numWorkers": solver.parameters.num_search_workers
        },
        "placements": placements
    }

    if status_code not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        zc_list = None
        if want_partial or seed_placements:
            rem_for_partial = (time_limit - (time.time() - t0)) if time_limit > 0 else 2.0
            if want_partial and len(seed_placements) < len(blocks) and rem_for_partial >= 0.8:
                partial_limit = min(2.0, max(0.8, rem_for_partial))
                climb_pl, zc_list = solve_max_partial(data, partial_time_limit=partial_limit, seed_placements=seed_placements)
                partial_pl = climb_pl if len(climb_pl) >= len(seed_placements) else dict(seed_placements)
            elif seed_placements and len(seed_placements) > 0:
                partial_pl = dict(seed_placements)
            else:
                partial_limit = min(2.0, max(0.8, time_limit * 0.2 if time_limit > 0 else 1.5))
                partial_pl, zc_list = solve_max_partial(data, partial_time_limit=partial_limit, seed_placements=seed_placements)
            if partial_pl:
                result["partialPlacements"] = partial_pl
        result["infeasibleDiagnostics"] = build_infeasible_diagnostics(data, zc_list)
        result["elapsedMs"] = int((time.time() - t0) * 1000)

    return result


def main():
    try:
        if len(sys.argv) > 1 and sys.argv[1] == "--version":
            print(json.dumps({"engine": "ortools", "version": ortools.__version__, "python": sys.version.split()[0]}, ensure_ascii=True))
            return

        raw = sys.stdin.read()
        if not raw.strip():
            emit("FINAL_RESULT", {"status": "ERROR", "rawStatus": "EMPTY_INPUT", "message": "Bos girdi", "placements": {}})
            sys.exit(1)

        data = json.loads(raw)
        result = solve_instance(data)
        emit("FINAL_RESULT", result)
    except Exception as exc:
        emit("FINAL_RESULT", {
            "status": "ERROR",
            "rawStatus": "PYTHON_EXCEPTION",
            "message": f"{type(exc).__name__}: {exc}",
            "traceback": traceback.format_exc()[-1000:],
            "placements": {}
        })
        sys.exit(1)


if __name__ == "__main__":
    main()
