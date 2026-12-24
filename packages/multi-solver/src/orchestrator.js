import os from 'node:os';
import { buildSolverInput, SolverStatus } from '../../core-schema/src/index.js';
import { runPrecheck, evaluateSolution, compareEvaluations } from '../../validator/src/index.js';
import { OrToolsAdapter } from '../../../engines/ortools/adapter.js';
import { TimefoldAdapter } from '../../../engines/timefold/adapter.js';
import { ChocoAdapter } from '../../../engines/choco/adapter.js';
import { MiniZincAdapter } from '../../../engines/minizinc/adapter.js';
import { ScipAdapter } from '../../../engines/scip/adapter.js';
import { HighsAdapter } from '../../../engines/highs/adapter.js';

export const SOLVER_ORDER = ['ortools', 'timefold', 'choco', 'minizinc', 'scip', 'highs'];

export const SolverMode = Object.freeze({
  SMART: 'smart',
  SINGLE: 'single',
  SEQUENTIAL: 'sequential',
  PARALLEL: 'parallel',
  HYBRID: 'hybrid',
  IMPROVE: 'improve',
  ULTIMATE: 'ultimate'
});

/**
 * EvrakPlus Multi Solver Optimization Engine
 * 6 gerçek optimizasyon motorunu merkezi süre bütçesi, CPU/RAM koruması,
 * PASS 0-7 aşamalı çözüm hattı ve bağımsız doğrulayıcı ile yönetir.
 */
export class MultiSolverEngine {
  constructor(options = {}) {
    this.adapters = new Map([
      ['ortools', new OrToolsAdapter(options.ortools)],
      ['timefold', new TimefoldAdapter(options.timefold)],
      ['choco', new ChocoAdapter(options.choco)],
      ['minizinc', new MiniZincAdapter(options.minizinc || { backendSolver: 'gecode' })],
      ['scip', new ScipAdapter(options.scip)],
      ['highs', new HighsAdapter(options.highs)]
    ]);
    this.cancelled = false;
    this.bestValid = null;
    this.runningAdapters = new Set();
  }

  getAdapter(id) {
    return this.adapters.get(id) || null;
  }

  listEngines() {
    return [...this.adapters.values()].map(a => a.getCapabilities());
  }

  async healthCheckAll() {
    const entries = [...this.adapters.entries()];
    const results = [];
    const queue = [...entries];
    const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length > 0) {
        const [id, adapter] = queue.shift();
        const hc = await adapter.healthCheck();
        results.push([id, { ...hc, capabilities: adapter.getCapabilities() }]);
      }
    });
    await Promise.all(workers);
    const ordered = entries.map(([id]) => results.find(r => r[0] === id));
    return Object.fromEntries(ordered);
  }

  /**
   * Bilgisayarın CPU ve boş RAM kapasitesine göre paralel çalışabilecek
   * güvenli maksimum motor sayısını hesaplar (6 motoru kontrolsüz başlatmaz).
   */
  computeSafeConcurrency(requestedMax = 3) {
    const cpus = os.cpus().length || 2;
    const freeMemGB = os.freemem() / (1024 ** 3);
    const byCpu = Math.max(1, Math.floor(cpus / 2));
    const byRam = Math.max(1, Math.floor(freeMemGB / 1.1));
    return Math.max(1, Math.min(requestedMax, byCpu, byRam, 4));
  }

  /**
   * Akıllı otomatik mod: okul büyüklüğüne ve kısıt yoğunluğuna göre motor stratejisi seçer.
   */
  chooseSmartStrategy(solverInput) {
    const tCount = solverInput.teachers.length;
    const bCount = solverInput.blocks.length;
    const hasBuildingTransitions = (solverInput.buildings || []).some(
      b => Object.values(b.transitionPeriods || {}).some(v => Number(v) > 0)
    );

    if (hasBuildingTransitions) {
      return {
        mode: SolverMode.SEQUENTIAL,
        engines: ['ortools', 'choco'],
        reason: 'Bina geçiş süresi kısıtı tespit edildi; çok çekirdekli OR-Tools CP-SAT önceliklendirildi (Choco yedeğiyle).'
      };
    }
    if (tCount <= 35 && bCount <= 250) {
      return {
        mode: SolverMode.HYBRID,
        engines: ['ortools', 'timefold'],
        reason: 'Küçük/orta ölçekli okul: OR-Tools CP-SAT + Timefold kalite iyileştirme hibriti.'
      };
    }
    return {
      mode: SolverMode.SINGLE,
      engines: ['ortools'],
      reason: 'Büyük/çok büyük okul: Çok çekirdekli Google OR-Tools CP-SAT ana motoru.'
    };
  }

  async cancelAll() {
    this.cancelled = true;
    const kills = [...this.runningAdapters].map(a => a.cancel().catch(() => {}));
    await Promise.all(kills);
    this.runningAdapters.clear();
    return this.bestValid;
  }

  _updateBest(result) {
    if (!result || !result.evaluation) return;
    if (!result.evaluation.validation.isHardValid) return;
    if (!this.bestValid || compareEvaluations(result.evaluation, this.bestValid.evaluation) > 0) {
      this.bestValid = result;
    }
  }

  async _runEngine(engineId, solverInput, timeBudgetSec, callbacks = {}) {
    if (this.cancelled) return null;
    const adapter = this.adapters.get(engineId);
    if (!adapter) return null;

    const inputCopy = {
      ...solverInput,
      options: {
        ...(solverInput.options || {}),
        timeLimitSeconds: Math.max(2, Math.floor(timeBudgetSec))
      }
    };

    this.runningAdapters.add(adapter);
    try {
      const res = await adapter.solve(inputCopy, {
        onProgress: p => callbacks.onEngineProgress?.(engineId, p),
        onIntermediateSolution: sol => {
          if (sol?.evaluation?.validation?.isHardValid) {
            const candidate = {
              engine: engineId,
              status: sol.evaluation.validation.verifiedStatus,
              placements: sol.placements,
              chosenPatterns: sol.chosenPatterns || null,
              effectiveInput: sol.effectiveInput,
              evaluation: sol.evaluation
            };
            this._updateBest(candidate);
            callbacks.onBestUpdated?.(this.bestValid);
          }
        }
      });
      this._updateBest(res);
      callbacks.onEngineFinished?.(engineId, res);
      return res;
    } finally {
      this.runningAdapters.delete(adapter);
    }
  }

  /**
   * Seçilen çalışma moduna göre optimizasyonu yürütür.
   */
  async solve(projectOrInput, options = {}, callbacks = {}) {
    const t0 = Date.now();
    this.cancelled = false;
    this.bestValid = null;

    const isProject = Boolean(projectOrInput?.assignments && projectOrInput?.school?.daysPerWeek);
    const solverInput = isProject ? buildSolverInput(projectOrInput, options) : projectOrInput;
    const totalBudgetSec = Math.max(5, Number(options.timeLimitSeconds ?? solverInput.options?.timeLimitSeconds ?? 60));
    const deadline = t0 + totalBudgetSec * 1000;
    const remainingSec = () => Math.max(0, (deadline - Date.now()) / 1000);

    // PASS 0: Ön kontrol
    const precheck = runPrecheck(solverInput);
    const passLog = [{ pass: 0, name: 'Veri ve model ön kontrolü', passed: precheck.passed, errorCount: precheck.errorCount, warningCount: precheck.warningCount }];

    let mode = options.mode || SolverMode.SMART;
    let selectedEngines = options.engines || null;
    let strategyNote = '';

    const isImprove = Boolean(options.improveMode || solverInput.options?.improveMode || mode === SolverMode.IMPROVE);
    let baselineEval = null;
    if (isImprove) {
      const baselinePl = {};
      for (const b of solverInput.blocks) {
        const src = b.lockedPlacement || b.hintPlacement;
        if (src && Number.isInteger(src.day) && Number.isInteger(src.period)) {
          baselinePl[b.blockId] = { day: src.day, period: src.period, roomId: src.roomId || null };
        }
      }
      if (Object.keys(baselinePl).length > 0) {
        baselineEval = evaluateSolution(solverInput, baselinePl, SolverStatus.FEASIBLE);
        if (baselineEval.validation.isHardValid) {
          this.bestValid = {
            engine: 'mevcut',
            status: baselineEval.validation.verifiedStatus,
            placements: baselinePl,
            evaluation: baselineEval,
            isBaseline: true
          };
        }
      }
    }

    if (mode === SolverMode.SMART) {
      const smart = this.chooseSmartStrategy(solverInput);
      mode = smart.mode;
      selectedEngines = selectedEngines || smart.engines;
      strategyNote = smart.reason;
    }

    const stopWhenComplete = Boolean(options.stopWhenComplete || solverInput.options?.stopWhenComplete);
    const allResults = [];

    if (mode === SolverMode.IMPROVE) {
      const hasBuildingTransitions = (solverInput.buildings || []).some(
        b => Object.values(b.transitionPeriods || {}).some(v => Number(v) > 0)
      );
      const impInput = {
        ...solverInput,
        options: {
          ...(solverInput.options || {}),
          useHints: true,
          improveMode: true,
          streamPlacementProgress: false
        }
      };
      const rem0 = remainingSec();
      const wave1Budget = hasBuildingTransitions ? rem0 : Math.max(5, Math.min(Math.max(5, rem0 - 5), rem0 * 0.72));
      const r1 = await this._runEngine('ortools', impInput, wave1Budget, callbacks);
      if (r1) allResults.push(r1);
      passLog.push({ pass: 6, name: 'Derin İyileştirme Faz 1 (OR-Tools CP-SAT Çok Çekirdekli LNS)', status: r1?.status, quality: r1?.evaluation?.qualityScore });

      const provenPerfect = r1?.status === SolverStatus.OPTIMAL && (r1?.evaluation?.qualityScore ?? 0) >= 99.2;
      const improver = this.adapters.get('timefold');
      if (!hasBuildingTransitions && !provenPerfect && improver && improver.getCapabilities().supportsHints && !this.cancelled && remainingSec() >= 4) {
        const seedSource = this.bestValid?.placements || r1?.placements || {};
        const baseForWave2 = r1?.effectiveInput || impInput;
        const hintedWave2 = {
          ...baseForWave2,
          blocks: baseForWave2.blocks.map(b => ({
            ...b,
            hintPlacement: seedSource[b.blockId] || b.hintPlacement
          })),
          options: { ...(baseForWave2.options || {}), useHints: true, autoImproveStop: false }
        };
        const r2 = await this._runEngine('timefold', hintedWave2, Math.max(4, remainingSec()), callbacks);
        if (r2) {
          if (r1?.chosenPatterns && !r2.chosenPatterns) r2.chosenPatterns = r1.chosenPatterns;
          allResults.push(r2);
        }
        passLog.push({ pass: 6, name: 'Derin İyileştirme Faz 2 (Timefold Metaheuristik)', status: r2?.status, quality: r2?.evaluation?.qualityScore });
      }
      strategyNote = 'Maksimum kalite iyileştirme: OR-Tools CP-SAT 16-çekirdek LNS + Timefold yerel arama.';
    } else if (mode === SolverMode.SINGLE) {
      const eid = (selectedEngines && selectedEngines[0]) || options.engine || 'ortools';
      const r = await this._runEngine(eid, solverInput, remainingSec(), callbacks);
      if (r) allResults.push(r);
      passLog.push({ pass: 1, name: `Tek motor (${eid})`, status: r?.status, quality: r?.evaluation?.qualityScore });
    } else if (mode === SolverMode.SEQUENTIAL) {
      const order = selectedEngines || SOLVER_ORDER;
      for (let i = 0; i < order.length && !this.cancelled && remainingSec() >= 2; i++) {
        const eid = order[i];
        const share = Math.max(3, remainingSec() / (order.length - i));
        const r = await this._runEngine(eid, solverInput, share, callbacks);
        if (r) allResults.push(r);
        passLog.push({ pass: i === 0 ? 1 : 5, name: `Sıralı (${eid})`, status: r?.status, quality: r?.evaluation?.qualityScore });
        if (r?.evaluation?.validation?.isValid && (stopWhenComplete || options.stopOnFirstValid !== false)) break;
      }
    } else if (mode === SolverMode.PARALLEL) {
      const pool = selectedEngines || ['ortools', 'choco', 'minizinc', 'highs'];
      const concurrency = this.computeSafeConcurrency(options.maxConcurrency || 3);
      const queue = [...pool];
      let autoStopped = false;
      const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
        while (queue.length > 0 && !this.cancelled && !autoStopped && remainingSec() >= 2) {
          const eid = queue.shift();
          const fairShare = Math.max(3, Math.ceil((remainingSec() * concurrency) / Math.max(1, queue.length + 1)));
          const r = await this._runEngine(eid, solverInput, Math.min(remainingSec(), options.perEngineSeconds || remainingSec(), fairShare), callbacks);
          if (r) allResults.push(r);
          if (stopWhenComplete && r?.evaluation?.validation?.isValid) {
            autoStopped = true;
            break;
          }
        }
      });
      await Promise.all(workers);
      passLog.push({ pass: 5, name: `Paralel (${pool.join(', ')}, concurrency=${concurrency})`, completed: allResults.length });
    } else if (mode === SolverMode.HYBRID) {
      // Faz 1: Başlangıç geçerli çözümü (OR-Tools; hata/süre aşımı durumunda Choco yedeği)
      const primaryId = (selectedEngines && selectedEngines[0]) || 'ortools';
      const improverId = (selectedEngines && selectedEngines[1]) || 'timefold';
      const rem0 = remainingSec();
      const phase1Budget = stopWhenComplete ? rem0 : Math.max(4, Math.min(Math.max(4, rem0 - 4), rem0 * 0.6));
      let phase1 = await this._runEngine(primaryId, solverInput, phase1Budget, callbacks);
      if (phase1) allResults.push(phase1);
      passLog.push({ pass: 1, name: `Hibrit Faz 1 (${primaryId})`, status: phase1?.status, quality: phase1?.evaluation?.qualityScore });

      if (
        !phase1?.evaluation?.validation?.isValid &&
        phase1?.status !== SolverStatus.INFEASIBLE &&
        primaryId !== 'choco' &&
        this.adapters.has('choco') &&
        !this.cancelled &&
        remainingSec() >= 3
      ) {
        const fb = await this._runEngine('choco', solverInput, Math.max(4, remainingSec() * 0.5), callbacks);
        if (fb) {
          allResults.push(fb);
          if (fb.evaluation?.validation?.isValid) phase1 = fb;
        }
        passLog.push({ pass: 2, name: 'Hibrit Faz 1 Yedeği (choco)', status: fb?.status, quality: fb?.evaluation?.qualityScore });
      }

      // Otomatik süre modunda tam dağıtım sağlandığında Faz 2'ye geçmeden anında bitir
      if (stopWhenComplete && phase1?.evaluation?.validation?.isValid) {
        passLog.push({ pass: 6, name: 'Otomatik süre: dağıtım tamamlandığı için çalışma bitirildi', status: phase1.status, quality: phase1.evaluation.qualityScore });
      } else {
        // Faz 2: Yalnızca supportsHints === true olan iyileştirici motorla warm-start
        const improver = this.adapters.get(improverId);
        if (phase1?.evaluation?.validation?.isValid && improver && improver.getCapabilities().supportsHints && !this.cancelled && remainingSec() >= 3) {
          const baseForPhase2 = phase1.effectiveInput || solverInput;
          const hintedInput = {
            ...baseForPhase2,
            blocks: baseForPhase2.blocks.map(b => ({
              ...b,
              hintPlacement: phase1.placements[b.blockId] || b.hintPlacement
            })),
            options: { ...(baseForPhase2.options || {}), useHints: true }
          };
          const r2 = await this._runEngine(improverId, hintedInput, Math.max(4, remainingSec()), callbacks);
          if (r2) {
            if (phase1.chosenPatterns && !r2.chosenPatterns) r2.chosenPatterns = phase1.chosenPatterns;
            allResults.push(r2);
          }
          passLog.push({ pass: 6, name: `Hibrit Faz 2 İyileştirme (${improverId})`, status: r2?.status, quality: r2?.evaluation?.qualityScore });
        }
      }
    } else if (mode === SolverMode.ULTIMATE) {
      const hasBuildingTransitions = (solverInput.buildings || []).some(
        b => Object.values(b.transitionPeriods || {}).some(v => Number(v) > 0)
      );
      const rawOrder = (selectedEngines && selectedEngines.length ? selectedEngines : SOLVER_ORDER).filter(eid => {
        const ad = this.adapters.get(eid);
        if (!ad) return false;
        if (hasBuildingTransitions && ad.getCapabilities().supportsBuildingTransitions === false) return false;
        return true;
      });
      const order = rawOrder.length ? rawOrder : ['ortools'];
      const hasTimefold = order.includes('timefold');
      const racers = order.filter(id => id !== 'timefold');
      // Büyük okullarda (350+ blok) MIP/FD motorlarının RAM şişirmesini önlemek için uygun ölçekli motorları yarıştır, küçük/orta okulda 6 motorun tamamını koş
      const bCount = (solverInput.blocks || []).length;
      const activeRacers = bCount > 420
        ? racers.filter(id => id === 'ortools' || id === 'choco' || id === 'highs')
        : racers;
      const concurrency = this.computeSafeConcurrency(options.maxConcurrency || 3);
      let autoStopped = false;
      let provenInfeasible = false;
      const wave1Share = hasTimefold && !stopWhenComplete ? Math.max(4, totalBudgetSec * 0.78) : totalBudgetSec;

      // Faz 1A: Ana çok çekirdekli OR-Tools CP-SAT motoruna diğer JVM/MIP süreçleriyle CPU çekişmesi olmadan tam öncelik ver
      if (activeRacers.includes('ortools') && !this.cancelled && remainingSec() >= 2) {
        const ortBudget = stopWhenComplete
          ? remainingSec()
          : Math.min(remainingSec(), Math.max(5, wave1Share * 0.68));
        const rOrt = await this._runEngine('ortools', solverInput, ortBudget, callbacks);
        if (rOrt) allResults.push(rOrt);
        if (stopWhenComplete && rOrt?.evaluation?.validation?.isValid) {
          autoStopped = true;
        } else if (rOrt?.status === SolverStatus.INFEASIBLE) {
          provenInfeasible = true;
        }
      }

      // Faz 1B: Otomatik bitmediyse ve kesin çözümsüzlük kanıtlanmadıysa diğer portföy motorlarını çalıştır
      const otherRacers = activeRacers.filter(id => id !== 'ortools');
      if (!autoStopped && !provenInfeasible && otherRacers.length > 0 && !this.cancelled && remainingSec() >= 2) {
        const queue = [...otherRacers];
        const remWave1 = Math.max(2, Math.min(remainingSec(), hasTimefold && !stopWhenComplete ? Math.max(3, remainingSec() - 4) : remainingSec()));
        const perRacerSec = stopWhenComplete
          ? remainingSec()
          : Math.max(3, Math.min(remWave1, (remWave1 * concurrency) / Math.max(1, queue.length)));

        const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
          while (queue.length > 0 && !this.cancelled && !autoStopped && remainingSec() >= 2) {
            const eid = queue.shift();
            const adapter = this.adapters.get(eid);
            let runInput = solverInput;
            if (this.bestValid?.evaluation?.validation?.isValid && adapter?.getCapabilities().supportsHints) {
              const baseForHint = this.bestValid.effectiveInput || solverInput;
              runInput = {
                ...baseForHint,
                blocks: baseForHint.blocks.map(b => ({
                  ...b,
                  hintPlacement: this.bestValid.placements[b.blockId] || b.hintPlacement
                })),
                options: { ...(baseForHint.options || {}), useHints: true }
              };
            }
            const budget = Math.min(remainingSec(), perRacerSec);
            const r = await this._runEngine(eid, runInput, budget, callbacks);
            if (r) allResults.push(r);
            if (stopWhenComplete && r?.evaluation?.validation?.isValid) {
              autoStopped = true;
              for (const runningAd of [...this.runningAdapters]) {
                runningAd.cancel().catch(() => {});
              }
              break;
            }
          }
        });
        await Promise.all(workers);
      }

      // Faz 2: Timefold metaheuristik kalite cilası (sabit süreli modda veya henüz tam çözüm bulunamadıysa)
      const provenOptimal = this.bestValid?.status === SolverStatus.OPTIMAL && (this.bestValid?.evaluation?.qualityScore ?? 0) >= 99.2;
      if (hasTimefold && !this.cancelled && !autoStopped && !provenInfeasible && !provenOptimal && remainingSec() >= 3) {
        const tfAdapter = this.adapters.get('timefold');
        let tfInput = solverInput;
        if (this.bestValid?.placements && tfAdapter?.getCapabilities().supportsHints) {
          const baseForTf = this.bestValid.effectiveInput || solverInput;
          tfInput = {
            ...baseForTf,
            blocks: baseForTf.blocks.map(b => ({
              ...b,
              hintPlacement: this.bestValid.placements[b.blockId] || b.hintPlacement
            })),
            options: { ...(baseForTf.options || {}), useHints: true }
          };
        }
        const rTf = await this._runEngine('timefold', tfInput, Math.max(3, remainingSec()), callbacks);
        if (rTf) {
          if (this.bestValid?.chosenPatterns && !rTf.chosenPatterns) rTf.chosenPatterns = this.bestValid.chosenPatterns;
          allResults.push(rTf);
        }
      }
      strategyNote = `Tam otomatik çoklu motor portföyü (${order.join(' + ')})`;
      passLog.push({ pass: 7, name: `Otomatik Tüm Motorlar (${order.join(' + ')})`, resultsCount: allResults.length });
    }

    // PASS 7: Tüm sonuçları bağımsız doğrulayıcı ve 100 puan kalite sistemiyle sırala
    const ranked = [...allResults].sort((a, b) => compareEvaluations(b.evaluation, a.evaluation));
    let best = this.bestValid || ranked[0] || null;
    // İyileştirme modunda mevcut tam ve geçerli programın kalite puanı ASLA düşürülemez (kesin monoton kalite koruması)
    if (
      isImprove &&
      baselineEval &&
      baselineEval.validation.isValid &&
      best &&
      !best.isBaseline &&
      best.evaluation.qualityScore < baselineEval.qualityScore
    ) {
      best = {
        engine: 'mevcut',
        status: baselineEval.validation.verifiedStatus,
        placements: (() => {
          const bp = {};
          for (const b of solverInput.blocks) {
            const src = b.lockedPlacement || b.hintPlacement;
            if (src && Number.isInteger(src.day) && Number.isInteger(src.period)) {
              bp[b.blockId] = { day: src.day, period: src.period, roomId: src.roomId || null };
            }
          }
          return bp;
        })(),
        evaluation: baselineEval,
        isBaseline: true
      };
      this.bestValid = best;
    }
    const improved = Boolean(
      isImprove &&
      best &&
      !best.isBaseline &&
      (!baselineEval || (
        best.evaluation.qualityScore >= baselineEval.qualityScore &&
        compareEvaluations(best.evaluation, baselineEval) > 0
      ))
    );

    // Süre dolduysa ve çözüm yoksa kesinlikle çözümsüz iddia etme -> TIME_LIMIT
    let finalStatus = best?.status || SolverStatus.UNKNOWN;
    if (!best?.evaluation?.validation?.isValid && remainingSec() <= 0.1 && finalStatus !== SolverStatus.INFEASIBLE) {
      finalStatus = SolverStatus.TIME_LIMIT;
    }
    if (this.cancelled && !best?.evaluation?.validation?.isValid) {
      finalStatus = SolverStatus.CANCELLED;
    }

    let bestPartial = null;
    let bestPartialCount = 0;
    for (const r of allResults) {
      const cnt = r?.partialPlacements ? Object.keys(r.partialPlacements).length : 0;
      if (cnt > bestPartialCount) {
        bestPartial = r.partialPlacements;
        bestPartialCount = cnt;
      }
    }
    const diagHolder = allResults.find(r => r?.infeasibleDiagnostics) || null;

    return {
      mode,
      strategyNote,
      status: finalStatus,
      elapsedMs: Date.now() - t0,
      precheck,
      passLog,
      bestResult: best,
      improved,
      baselineQualityScore: baselineEval?.qualityScore ?? null,
      baselineTeacherGaps: baselineEval?.validation?.metrics?.totalTeacherGaps ?? null,
      partialPlacements: bestPartial,
      infeasibleDiagnostics: diagHolder?.infeasibleDiagnostics || null,
      comparison: ranked.map(r => ({
        engine: r.engine,
        version: r.version || null,
        backendDisclosure: r.backendDisclosure || null,
        status: r.status,
        rawStatus: r.rawStatus,
        isValid: r.evaluation.validation.isValid,
        qualityScore: r.evaluation.qualityScore,
        assignedBlocks: r.evaluation.validation.metrics.assignedBlocks,
        unassignedBlocks: r.evaluation.validation.metrics.unassignedBlocksCount,
        hardViolations: r.evaluation.validation.metrics.hardViolationCount,
        softViolations: r.evaluation.validation.metrics.softViolationCount,
        teacherGaps: r.evaluation.validation.metrics.totalTeacherGaps,
        elapsedMs: r.elapsedMs,
        optimalityGap: r.optimalityGap ?? null
      })),
      results: ranked
    };
  }

  /**
   * PASS 0–7 Aşamalı Çözüm Hattı.
   * Zorunlu güvenlik kuralları (çakışma, kapalı saat, kilitli ders) hiçbir aşamada esnetilmez.
   */
  async solveMultiPass(project, options = {}, callbacks = {}) {
    const relaxedLog = [];
    const baseInput = buildSolverInput(project, options);

    // PASS 1: Tüm zorunlu ve tercih kurallarıyla OR-Tools
    const pass1 = await this.solve(baseInput, { ...options, mode: SolverMode.SINGLE, engine: 'ortools', timeLimitSeconds: Math.min(15, options.timeLimitSeconds || 30) }, callbacks);
    if (pass1.bestResult?.evaluation?.validation?.isValid) {
      // PASS 6: Timefold iyileştirme (isteğe bağlı)
      if (options.enablePass6Improve !== false) {
        const improved = await this.solve(baseInput, { ...options, mode: SolverMode.HYBRID, engines: ['ortools', 'timefold'], timeLimitSeconds: Math.min(20, options.timeLimitSeconds || 30) }, callbacks);
        return { ...improved, relaxedLog };
      }
      return { ...pass1, relaxedLog };
    }

    // PASS 3: Esnek (non-HARD) kuralları geçici olarak devre dışı bırak ve raporla
    const nonHardRemoved = baseInput.constraints.filter(c => c.level !== 'HARD');
    if (nonHardRemoved.length > 0) {
      relaxedLog.push({
        pass: 3,
        relaxedConstraints: nonHardRemoved.map(c => ({ id: c.id, type: c.type, level: c.level }))
      });
      const pass3Input = {
        ...baseInput,
        constraints: baseInput.constraints.filter(c => c.level === 'HARD')
      };
      const pass3 = await this.solve(pass3Input, { ...options, mode: SolverMode.SEQUENTIAL, engines: ['ortools', 'choco', 'minizinc', 'highs'], timeLimitSeconds: options.timeLimitSeconds || 30 }, callbacks);
      return { ...pass3, relaxedLog };
    }

    // PASS 5: Alternatif motorlarla arama
    const pass5 = await this.solve(baseInput, { ...options, mode: SolverMode.SEQUENTIAL, engines: ['choco', 'minizinc', 'highs', 'scip', 'timefold'], timeLimitSeconds: options.timeLimitSeconds || 30 }, callbacks);
    return { ...pass5, relaxedLog };
  }
}
