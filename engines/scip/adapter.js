import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BaseSolverAdapter,
  SolverStatus,
  createNdjsonStream,
  killProcessTree,
  pythonUtf8Env
} from '../../packages/multi-solver/src/base-adapter.js';
import { evaluateSolution } from '../../packages/validator/src/index.js';
import { resolvePythonBinary } from '../ortools/adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGED_SCRIPT = process.resourcesPath ? path.join(process.resourcesPath, 'engines', 'scip', 'solver_scip.py') : '';
const SOLVER_SCRIPT = (PACKAGED_SCRIPT && fs.existsSync(PACKAGED_SCRIPT)) ? PACKAGED_SCRIPT : path.join(__dirname, 'solver_scip.py');

export class ScipAdapter extends BaseSolverAdapter {
  constructor(options = {}) {
    super('scip', 'SCIP (MILP)');
    this.pythonBin = options.pythonBin || resolvePythonBinary();
  }

  getCapabilities() {
    return {
      id: this.id,
      name: this.displayName,
      role: 'Matematiksel ve tamsayılı optimizasyon',
      supportsHints: false,
      supportsMultiCore: false,
      supportsOptimalityProof: true,
      supportsRooms: true,
      supportsBuildingTransitions: false,
      supportsParallelGroups: true,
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
        'parallel_group_sync'
      ]
    };
  }

  async healthCheck() {
    return new Promise(resolve => {
      let settled = false;
      const done = v => { if (settled) return; settled = true; clearTimeout(timer); resolve(v); };

      const proc = spawn(this.pythonBin, [SOLVER_SCRIPT, '--version'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        env: pythonUtf8Env()
      });
      const timer = setTimeout(() => {
        killProcessTree(proc);
        done({ healthy: false, engine: this.id, error: 'Sağlık kontrolü zaman aşımına uğradı' });
      }, 25000);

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
              done({ healthy: true, engine: this.id, version: info.version, pyscipopt: info.pyscipopt, python: info.python, binary: this.pythonBin });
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
      message: 'SCIP MILP başlatıldı'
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
        if (msg.type === 'FINAL_RESULT') finalPayload = msg;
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
          this.progress.state = 'cancelled';
          finish({
            engine: this.id,
            status: SolverStatus.CANCELLED,
            rawStatus: 'CANCELLED',
            elapsedMs,
            placements: {},
            evaluation: evaluateSolution(solverInput, {}, SolverStatus.CANCELLED)
          });
          return;
        }

        if (timedOut && !finalPayload) {
          this.progress.state = 'finished';
          finish({
            engine: this.id,
            version: this.version,
            status: SolverStatus.TIME_LIMIT,
            rawStatus: 'WATCHDOG_TIMEOUT',
            elapsedMs,
            placements: {},
            evaluation: evaluateSolution(solverInput, {}, SolverStatus.TIME_LIMIT)
          });
          return;
        }

        if (!finalPayload) {
          this.progress.state = 'error';
          finish({
            engine: this.id,
            status: SolverStatus.ERROR,
            rawStatus: `EXIT_${code}`,
            elapsedMs,
            error: stderr.trim() || `SCIP beklenmedik şekilde sonlandı (kod ${code})`,
            placements: {},
            evaluation: evaluateSolution(solverInput, {}, SolverStatus.ERROR)
          });
          return;
        }

        const placements = finalPayload.placements || {};
        const evaluation = evaluateSolution(solverInput, placements, finalPayload.status);
        this.statistics = finalPayload.statistics || {};
        this.progress = {
          state: 'finished',
          elapsedMs: finalPayload.elapsedMs ?? elapsedMs,
          solutionsFound: finalPayload.solutionsFound ?? 0,
          assignedBlocks: Object.keys(placements).length,
          totalBlocks,
          qualityScore: evaluation.qualityScore,
          objectiveValue: finalPayload.objectiveValue ?? null,
          bestBound: finalPayload.bestBound ?? null,
          optimalityGap: finalPayload.optimalityGap ?? null,
          message: evaluation.validation.verifiedStatus
        };
        if (evaluation.validation.isHardValid) {
          this.bestSolution = { placements, evaluation };
        }
        if (callbacks.onProgress) callbacks.onProgress(this.getProgress());

        finish({
          engine: this.id,
          version: this.version,
          status: evaluation.validation.verifiedStatus,
          rawStatus: finalPayload.rawStatus,
          elapsedMs: finalPayload.elapsedMs ?? elapsedMs,
          objectiveValue: finalPayload.objectiveValue ?? null,
          bestBound: finalPayload.bestBound ?? null,
          optimalityGap: finalPayload.optimalityGap ?? null,
          statistics: this.statistics,
          placements,
          evaluation
        });
      });

      proc.stdin.on('error', () => {});
      proc.stdin.end(JSON.stringify(solverInput), 'utf8');
    });
  }
}
