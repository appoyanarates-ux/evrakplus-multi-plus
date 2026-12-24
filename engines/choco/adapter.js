import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BaseSolverAdapter,
  SolverStatus,
  createNdjsonStream,
  killProcessTree
} from '../../packages/multi-solver/src/base-adapter.js';
import { evaluateSolution, compareEvaluations } from '../../packages/validator/src/index.js';
import { resolveJavaBinary } from '../timefold/adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

export function resolveChocoJar() {
  const candidates = [
    process.resourcesPath && path.join(process.resourcesPath, 'engines', 'choco', 'evrakplus-choco.jar'),
    path.join(PROJECT_ROOT, 'resources', 'engines', 'choco', 'evrakplus-choco.jar'),
    path.join(__dirname, 'target', 'evrakplus-choco.jar')
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

export class ChocoAdapter extends BaseSolverAdapter {
  constructor(options = {}) {
    super('choco', 'Choco Solver');
    this.javaBin = options.javaBin || resolveJavaBinary();
    this.jarPath = options.jarPath || resolveChocoJar();
  }

  getCapabilities() {
    return {
      id: this.id,
      name: this.displayName,
      role: 'Karmaşık kısıtların çözülmesi',
      supportsHints: false,
      supportsMultiCore: false,
      supportsOptimalityProof: false,
      supportsRooms: true,
      supportsBuildingTransitions: true,
      supportsParallelGroups: true,
      supportsAlternatives: true,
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
        'teacher_building_transition'
      ]
    };
  }

  async healthCheck() {
    if (!fs.existsSync(this.jarPath)) {
      return { healthy: false, engine: this.id, error: `JAR bulunamadı: ${this.jarPath}` };
    }
    return new Promise(resolve => {
      let settled = false;
      const done = v => { if (settled) return; settled = true; clearTimeout(timer); resolve(v); };

      const proc = spawn(this.javaBin, ['-Dfile.encoding=UTF-8', '-jar', this.jarPath, '--version'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      });
      const timer = setTimeout(() => {
        killProcessTree(proc);
        done({ healthy: false, engine: this.id, error: 'Sağlık kontrolü zaman aşımına uğradı' });
      }, 10000);

      let out = '';
      let err = '';
      proc.stdout.on('data', d => { out += d.toString('utf8'); });
      proc.stderr.on('data', d => { err += d.toString('utf8'); });
      proc.on('error', e => done({ healthy: false, engine: this.id, error: e.message }));
      proc.on('close', code => {
        if (code === 0) {
          const jsonLine = out.split(/\r?\n/).map(l => l.trim()).reverse().find(l => l.startsWith('{'));
          if (jsonLine) {
            try {
              const info = JSON.parse(jsonLine);
              this.version = info.version;
              done({ healthy: true, engine: this.id, version: info.version, java: info.java, binary: this.javaBin, jar: this.jarPath });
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
        alternatives: [],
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
      message: 'Choco Solver başlatıldı'
    };

    const t0 = Date.now();
    const timeLimitSec = Number(solverInput.options?.timeLimitSeconds || 120);
    const watchdogMs = timeLimitSec > 0 ? Math.max(20000, (timeLimitSec + 25) * 1000) : 0;

    return new Promise(resolve => {
      let settled = false;
      let timedOut = false;
      let watchdog = null;
      const finish = v => {
        if (settled) return;
        settled = true;
        if (watchdog) clearTimeout(watchdog);
        this.activeProcess = null;
        resolve(v);
      };

      const proc = spawn(this.javaBin, ['-Xmx1024m', '-Dfile.encoding=UTF-8', '-jar', this.jarPath], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true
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
        if (msg.type === 'INTERMEDIATE_SOLUTION') {
          const ev = evaluateSolution(solverInput, msg.placements, SolverStatus.FEASIBLE);
          const assigned = Object.keys(msg.placements || {}).length;
          this.progress = {
            state: 'running',
            elapsedMs: msg.elapsedMs,
            solutionsFound: msg.solutionsFound,
            assignedBlocks: assigned,
            totalBlocks,
            qualityScore: ev.qualityScore,
            bestPlacements: ev.validation.isHardValid ? msg.placements : undefined,
            objectiveValue: null,
            bestBound: null,
            optimalityGap: null,
            message: `Alternatif çözüm #${msg.solutionsFound} (kalite: ${ev.qualityScore})`
          };
          if (ev.validation.isHardValid && (!this.bestSolution || compareEvaluations(ev, this.bestSolution.evaluation) > 0)) {
            this.bestSolution = { placements: msg.placements, evaluation: ev };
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
          alternatives: [],
          evaluation: evaluateSolution(solverInput, {}, SolverStatus.ERROR)
        });
      });

      proc.on('close', code => {
        stream.flush();
        const elapsedMs = Date.now() - t0;

        if (this.cancelled) {
          const bestPl = this.bestSolution?.placements || {};
          const ev = evaluateSolution(solverInput, bestPl, SolverStatus.CANCELLED);
          this.progress.state = 'cancelled';
          finish({
            engine: this.id,
            status: SolverStatus.CANCELLED,
            rawStatus: 'CANCELLED',
            elapsedMs,
            placements: bestPl,
            alternatives: [],
            evaluation: ev
          });
          return;
        }

        if (timedOut && !finalPayload) {
          const bestPl = this.bestSolution?.placements || {};
          const st = Object.keys(bestPl).length > 0 ? SolverStatus.FEASIBLE : SolverStatus.TIME_LIMIT;
          const ev = evaluateSolution(solverInput, bestPl, st);
          this.progress.state = 'finished';
          finish({
            engine: this.id,
            version: this.version,
            status: ev.validation.verifiedStatus,
            rawStatus: 'WATCHDOG_TIMEOUT',
            elapsedMs,
            placements: bestPl,
            alternatives: [],
            evaluation: ev
          });
          return;
        }

        if (!finalPayload) {
          this.progress.state = 'error';
          const fallbackPl = this.bestSolution?.placements || {};
          finish({
            engine: this.id,
            status: SolverStatus.ERROR,
            rawStatus: `EXIT_${code}`,
            elapsedMs,
            error: stderr.trim() || `Choco beklenmedik şekilde sonlandı (kod ${code})`,
            placements: fallbackPl,
            alternatives: [],
            evaluation: evaluateSolution(solverInput, fallbackPl, SolverStatus.ERROR)
          });
          return;
        }

        // Tüm alternatifleri bağımsız doğrulayıcıdan geçir ve en iyi geçerli olanı seç
        const rawAlts = Array.isArray(finalPayload.alternatives) ? finalPayload.alternatives : [];
        const evaluatedAlts = rawAlts.map(pl => ({
          placements: pl,
          evaluation: evaluateSolution(solverInput, pl, finalPayload.status)
        })).sort((a, b) => compareEvaluations(b.evaluation, a.evaluation));

        const best = evaluatedAlts[0] || {
          placements: finalPayload.placements || {},
          evaluation: evaluateSolution(solverInput, finalPayload.placements || {}, finalPayload.status)
        };

        this.statistics = {
          constraintImpact: finalPayload.constraintImpact || null,
          alternativesCount: evaluatedAlts.length
        };
        this.progress = {
          state: 'finished',
          elapsedMs: finalPayload.elapsedMs ?? elapsedMs,
          solutionsFound: evaluatedAlts.length,
          assignedBlocks: Object.keys(best.placements || {}).length,
          totalBlocks,
          qualityScore: best.evaluation.qualityScore,
          objectiveValue: null,
          bestBound: null,
          optimalityGap: null,
          message: best.evaluation.validation.verifiedStatus
        };
        if (best.evaluation.validation.isHardValid) {
          this.bestSolution = best;
        }
        if (callbacks.onProgress) callbacks.onProgress(this.getProgress());

        finish({
          engine: this.id,
          version: this.version,
          status: best.evaluation.validation.verifiedStatus,
          rawStatus: finalPayload.rawStatus,
          elapsedMs: finalPayload.elapsedMs ?? elapsedMs,
          constraintImpact: finalPayload.constraintImpact || null,
          statistics: this.statistics,
          placements: best.placements,
          alternatives: evaluatedAlts,
          evaluation: best.evaluation
        });
      });

      proc.stdin.on('error', () => {});
      proc.stdin.end(JSON.stringify(solverInput), 'utf8');
    });
  }
}
