import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BaseSolverAdapter,
  SolverStatus,
  createNdjsonStream,
  killProcessTree,
  pythonUtf8Env
} from '../../packages/multi-solver/src/base-adapter.js';
import { evaluateSolution, compareEvaluations } from '../../packages/validator/src/index.js';
import { applyChosenPatternsToInput } from '../../packages/core-schema/src/solver-io.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const EMBEDDED_SCRIPT = path.join(__dirname, 'solver_cpsat.py');
const PACKAGED_SCRIPT = process.resourcesPath ? path.join(process.resourcesPath, 'engines', 'ortools', 'solver_cpsat.py') : '';
if (PACKAGED_SCRIPT && EMBEDDED_SCRIPT !== PACKAGED_SCRIPT) {
  try {
    if (fs.existsSync(EMBEDDED_SCRIPT)) {
      const emb = fs.readFileSync(EMBEDDED_SCRIPT);
      const cur = fs.existsSync(PACKAGED_SCRIPT) ? fs.readFileSync(PACKAGED_SCRIPT) : null;
      if (!cur || !emb.equals(cur)) {
        fs.mkdirSync(path.dirname(PACKAGED_SCRIPT), { recursive: true });
        fs.writeFileSync(PACKAGED_SCRIPT, emb);
      }
    }
  } catch (_) {}
}
const SOLVER_SCRIPT = (PACKAGED_SCRIPT && fs.existsSync(PACKAGED_SCRIPT)) ? PACKAGED_SCRIPT : EMBEDDED_SCRIPT;

/**
 * Gömülü Python çalışma ortamını öncelik sırasına göre bulur:
 * 1) Ortam değişkeni EVRAKPLUS_PYTHON
 * 2) process.resourcesPath/runtime/python (paketli Electron EXE)
 * 3) resources/runtime/python/python.exe (geliştirme / yerel paket)
 * 4) .venv/Scripts/python.exe (geliştirme sanal ortamı)
 * 5) Sistem PATH (python / python3)
 */
export function resolvePythonBinary() {
  const candidates = [
    process.env.EVRAKPLUS_PYTHON,
    process.resourcesPath && path.join(process.resourcesPath, 'runtime', 'python', 'python.exe'),
    process.resourcesPath && path.join(process.resourcesPath, 'runtime', 'python', 'bin', 'python3'),
    path.join(PROJECT_ROOT, 'resources', 'runtime', 'python', 'python.exe'),
    path.join(PROJECT_ROOT, 'resources', 'runtime', 'python', 'bin', 'python3'),
    path.join(PROJECT_ROOT, '.venv', 'Scripts', 'python.exe'),
    path.join(PROJECT_ROOT, '.venv', 'bin', 'python3')
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

export class OrToolsAdapter extends BaseSolverAdapter {
  constructor(options = {}) {
    super('ortools', 'Google OR-Tools CP-SAT');
    this.pythonBin = options.pythonBin || resolvePythonBinary();
  }

  getCapabilities() {
    return {
      id: this.id,
      name: this.displayName,
      role: 'Ana dağıtım motoru',
      supportsHints: true,
      supportsMultiCore: true,
      supportsOptimalityProof: true,
      supportsRooms: true,
      supportsBuildingTransitions: true,
      supportsParallelGroups: true,
      supportsPartialOnInfeasible: true,
      supportsCancel: true,
      supportedConstraints: [
        'subject_diff_days',
        'subject_forbid_periods',
        'subject_pair_diff_day',
        'block_no_across_lunch',
        'teacher_class_limit',
        'teacher_class_diff_days',
        'teacher_class_no_adjacent',
        'teacher_class_daily_max_hours',
        'heavy_subjects_morning',
        'parallel_group_sync',
        'building_transition'
      ]
    };
  }

  async healthCheck() {
    return new Promise(resolve => {
      let settled = false;
      const done = val => { if (settled) return; settled = true; clearTimeout(timer); resolve(val); };

      const proc = spawn(this.pythonBin, [SOLVER_SCRIPT, '--version'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        env: pythonUtf8Env()
      });
      const timer = setTimeout(() => {
        killProcessTree(proc);
        done({ healthy: false, engine: this.id, error: 'Sağlık kontrolü zaman aşımına uğradı' });
      }, 20000);

      let out = '';
      let err = '';
      proc.stdout.on('data', d => { out += d.toString('utf8'); });
      proc.stderr.on('data', d => { err += d.toString('utf8'); });
      proc.on('error', e => {
        done({ healthy: false, engine: this.id, error: e.message });
      });
      proc.on('close', code => {
        if (code === 0) {
          const jsonLine = out.split(/\r?\n/).map(l => l.trim()).reverse().find(l => l.startsWith('{'));
          if (jsonLine) {
            try {
              const info = JSON.parse(jsonLine);
              this.version = info.version;
              done({ healthy: true, engine: this.id, version: info.version, python: info.python, binary: this.pythonBin });
              return;
            } catch {
              // fallthrough
            }
          }
        }
        done({ healthy: false, engine: this.id, error: err.trim() || `Exit code ${code}` });
      });
    });
  }

  async solve(solverInput, callbacks = {}) {
    const check = this.validateInput(solverInput);
    if (!check.valid) {
      return {
        engine: this.id,
        status: SolverStatus.ERROR,
        rawStatus: 'UNSUPPORTED_CONSTRAINT',
        errors: check.errors,
        placements: {},
        evaluation: evaluateSolution(solverInput, {}, SolverStatus.ERROR)
      };
    }

    const totalBlocks = solverInput.blocks.length;
    this.cancelled = false;
    this.bestSolution = null;
    this.progress = {
      state: 'running',
      elapsedMs: 0,
      solutionsFound: 0,
      assignedBlocks: 0,
      totalBlocks,
      qualityScore: null,
      objectiveValue: null,
      bestBound: null,
      optimalityGap: null,
      message: 'OR-Tools CP-SAT modeli hazırlanıyor…'
    };

    const t0 = Date.now();
    const timeLimitSec = Number(solverInput.options?.timeLimitSeconds || 120);
    const watchdogMs = timeLimitSec > 0 ? Math.max(20000, (timeLimitSec + 25) * 1000) : 0;

    return new Promise(resolve => {
      let settled = false;
      let timedOut = false;
      let watchdog = null;
      const finish = value => {
        if (settled) return;
        settled = true;
        if (watchdog) clearTimeout(watchdog);
        this.activeProcess = null;
        resolve(value);
      };

      const proc = spawn(this.pythonBin, [SOLVER_SCRIPT], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        env: pythonUtf8Env()
      });
      this.activeProcess = proc;

      if (watchdogMs > 0) {
        watchdog = setTimeout(() => {
          timedOut = true;
          killProcessTree(proc);
        }, watchdogMs);
      }

      let stderr = '';
      let finalPayload = null;

      const stream = createNdjsonStream(msg => {
        if (msg.type === 'SOLVER_STARTED') {
          this.progress = {
            ...this.progress,
            elapsedMs: Date.now() - t0,
            totalBlocks: msg.totalBlocks ?? totalBlocks,
            message: solverInput.options?.improveMode
              ? `OR-Tools CP-SAT derin kalite iyileştirmesi başladı (${msg.numWorkers || 1} çekirdek)`
              : `OR-Tools CP-SAT dağıtımı başladı (${msg.numWorkers || 1} çekirdek)`
          };
          if (callbacks.onProgress) callbacks.onProgress(this.getProgress());
        } else if (msg.type === 'PROGRESS_PLACEMENT') {
          const totB = msg.totalBlocks ?? totalBlocks;
          const asgB = Math.max(this.progress.assignedBlocks || 0, Number(msg.assignedBlocks || 0));
          const remB = Math.max(0, totB - asgB);
          this.progress = {
            ...this.progress,
            state: 'running',
            elapsedMs: msg.elapsedMs ?? (Date.now() - t0),
            assignedBlocks: asgB,
            totalBlocks: totB,
            bestPlacements: (msg.placements && Object.keys(msg.placements).length > 0) ? msg.placements : this.progress.bestPlacements,
            message: remB > 0
              ? `Ders blokları yerleştiriliyor… (${asgB} / ${totB} yerleşti · ${remB} kalan)`
              : `Tüm bloklar yerleşti (${totB} / ${totB}) · Kalite ve boşluklar optimize ediliyor…`
          };
          if (callbacks.onProgress) callbacks.onProgress(this.getProgress());
        } else if (msg.type === 'INTERMEDIATE_SOLUTION') {
          const effIn = msg.chosenPatterns ? applyChosenPatternsToInput(solverInput, msg.chosenPatterns) : solverInput;
          const ev = evaluateSolution(effIn, msg.placements, SolverStatus.FEASIBLE);
          const effTotal = effIn.blocks.length;
          const assigned = msg.assignedBlocks ?? Object.keys(msg.placements || {}).length;
          this.progress = {
            state: 'running',
            elapsedMs: msg.elapsedMs,
            solutionsFound: msg.solutionsFound,
            assignedBlocks: assigned,
            totalBlocks: msg.totalBlocks ?? effTotal,
            qualityScore: ev.qualityScore,
            bestPlacements: ev.validation.isHardValid ? msg.placements : undefined,
            chosenPatterns: msg.chosenPatterns || undefined,
            objectiveValue: msg.objectiveValue,
            bestBound: msg.bestBound,
            optimalityGap: (msg.objectiveValue != null && msg.bestBound != null && msg.objectiveValue > 0)
              ? Math.round(Math.abs(msg.objectiveValue - msg.bestBound) / msg.objectiveValue * 10000) / 100
              : null,
            message: `Ara çözüm #${msg.solutionsFound} (${assigned}/${effTotal} blok · kalite: ${ev.qualityScore})`
          };
          if (ev.validation.isHardValid) {
            if (!this.bestSolution || compareEvaluations(ev, this.bestSolution.evaluation) >= 0) {
              this.bestSolution = { placements: msg.placements, evaluation: ev, chosenPatterns: msg.chosenPatterns || null, effectiveInput: msg.chosenPatterns ? effIn : undefined };
            }
          }
          if (callbacks.onProgress) callbacks.onProgress(this.getProgress());
          if (callbacks.onIntermediateSolution && this.bestSolution) {
            callbacks.onIntermediateSolution(this.bestSolution);
          }
        } else if (msg.type === 'FINAL_RESULT') {
          finalPayload = msg;
        }
      });

      proc.stdout.on('data', chunk => stream.push(chunk));
      proc.stderr.on('data', d => { stderr += d.toString('utf8'); });

      proc.on('error', err => {
        this.progress.state = 'error';
        finish({
          engine: this.id,
          status: SolverStatus.ERROR,
          rawStatus: 'SPAWN_ERROR',
          elapsedMs: Date.now() - t0,
          error: err.message,
          placements: {},
          evaluation: evaluateSolution(solverInput, {}, SolverStatus.ERROR)
        });
      });

      proc.on('close', code => {
        stream.flush();
        const elapsedMs = Date.now() - t0;

        if (this.cancelled) {
          const bestPl = this.bestSolution?.placements || {};
          const cancelIn = this.bestSolution?.effectiveInput || solverInput;
          const ev = evaluateSolution(cancelIn, bestPl, SolverStatus.CANCELLED);
          const partialPl = Object.keys(bestPl).length > 0 ? bestPl : (this.progress?.bestPlacements || null);
          this.progress.state = 'cancelled';
          finish({
            engine: this.id,
            status: SolverStatus.CANCELLED,
            rawStatus: 'CANCELLED',
            elapsedMs,
            placements: bestPl,
            partialPlacements: partialPl,
            chosenPatterns: this.bestSolution?.chosenPatterns || null,
            evaluation: ev
          });
          return;
        }

        if (timedOut && !finalPayload) {
          const bestPl = this.bestSolution?.placements || {};
          const toIn = this.bestSolution?.effectiveInput || solverInput;
          const st = Object.keys(bestPl).length > 0 ? SolverStatus.FEASIBLE : SolverStatus.TIME_LIMIT;
          const ev = evaluateSolution(toIn, bestPl, st);
          const partialPl = Object.keys(bestPl).length > 0 ? bestPl : (this.progress?.bestPlacements || null);
          this.progress.state = 'finished';
          finish({
            engine: this.id,
            version: this.version,
            status: ev.validation.verifiedStatus,
            rawStatus: 'WATCHDOG_TIMEOUT',
            elapsedMs,
            placements: bestPl,
            partialPlacements: partialPl,
            chosenPatterns: this.bestSolution?.chosenPatterns || null,
            evaluation: ev
          });
          return;
        }

        if (!finalPayload) {
          this.progress.state = 'error';
          const fallbackPl = this.bestSolution?.placements || {};
          const fbIn = this.bestSolution?.effectiveInput || solverInput;
          const partialPl = Object.keys(fallbackPl).length > 0 ? fallbackPl : (this.progress?.bestPlacements || null);
          finish({
            engine: this.id,
            status: SolverStatus.ERROR,
            rawStatus: `EXIT_${code}`,
            elapsedMs,
            error: stderr.trim() || `OR-Tools beklenmedik şekilde sonlandı (kod ${code})`,
            placements: fallbackPl,
            partialPlacements: partialPl,
            chosenPatterns: this.bestSolution?.chosenPatterns || null,
            evaluation: evaluateSolution(fbIn, fallbackPl, SolverStatus.ERROR)
          });
          return;
        }

        let placements = finalPayload.placements || {};
        let chosenPatterns = finalPayload.chosenPatterns || null;
        let effectiveInput = chosenPatterns ? applyChosenPatternsToInput(solverInput, chosenPatterns) : solverInput;
        let evaluation = evaluateSolution(effectiveInput, placements, finalPayload.status);
        if (this.bestSolution?.evaluation?.validation?.isHardValid && compareEvaluations(this.bestSolution.evaluation, evaluation) > 0) {
          placements = this.bestSolution.placements;
          chosenPatterns = this.bestSolution.chosenPatterns || null;
          effectiveInput = this.bestSolution.effectiveInput || (chosenPatterns ? applyChosenPatternsToInput(solverInput, chosenPatterns) : solverInput);
          evaluation = this.bestSolution.evaluation;
        }
        const effTotalBlocks = effectiveInput.blocks.length;
        this.statistics = finalPayload.statistics || {};
        const optGap = (finalPayload.objectiveValue != null && finalPayload.bestBound != null && finalPayload.objectiveValue > 0)
          ? Math.round(Math.abs(finalPayload.objectiveValue - finalPayload.bestBound) / finalPayload.objectiveValue * 10000) / 100
          : 0;
        this.progress = {
          state: 'finished',
          elapsedMs: finalPayload.elapsedMs ?? elapsedMs,
          solutionsFound: finalPayload.solutionsFound ?? 0,
          assignedBlocks: Object.keys(placements).length,
          totalBlocks: effTotalBlocks,
          qualityScore: evaluation.qualityScore,
          objectiveValue: finalPayload.objectiveValue ?? null,
          bestBound: finalPayload.bestBound ?? null,
          optimalityGap: optGap,
          message: evaluation.validation.verifiedStatus
        };
        if (evaluation.validation.isHardValid) {
          if (!this.bestSolution || compareEvaluations(evaluation, this.bestSolution.evaluation) >= 0) {
            this.bestSolution = { placements, evaluation, chosenPatterns, effectiveInput: chosenPatterns ? effectiveInput : undefined };
          }
        }
        if (callbacks.onProgress) callbacks.onProgress(this.getProgress());

        finish({
          engine: this.id,
          version: this.version,
          status: evaluation.validation.verifiedStatus,
          rawStatus: finalPayload.rawStatus,
          message: finalPayload.message || undefined,
          error: finalPayload.status === 'ERROR' ? (finalPayload.message || stderr.trim() || 'OR-Tools hatası') : undefined,
          elapsedMs: finalPayload.elapsedMs ?? elapsedMs,
          objectiveValue: finalPayload.objectiveValue ?? null,
          bestBound: finalPayload.bestBound ?? null,
          optimalityGap: optGap,
          statistics: this.statistics,
          placements,
          chosenPatterns,
          effectiveInput: chosenPatterns ? effectiveInput : undefined,
          partialPlacements: finalPayload.partialPlacements || (Object.keys(placements).length === 0 ? (this.progress?.bestPlacements || null) : null),
          infeasibleDiagnostics: finalPayload.infeasibleDiagnostics || null,
          evaluation
        });
      });

      proc.stdin.on('error', () => {});
      proc.stdin.end(JSON.stringify(solverInput), 'utf8');
    });
  }
}
