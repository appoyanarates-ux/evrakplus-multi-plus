import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { SolverStatus } from '../../core-schema/src/constants.js';

/**
 * Windows'ta Python/Java/MiniZinc alt süreç ağaçlarını sızıntı bırakmadan sonlandırır.
 */
export function killProcessTree(proc) {
  if (!proc) return;
  const pid = proc.pid;
  try {
    if (!proc.killed) proc.kill('SIGTERM');
  } catch {
    // ignore
  }
  if (process.platform === 'win32' && pid) {
    try {
      const killer = spawn('taskkill', ['/F', '/T', '/PID', String(pid)], {
        stdio: 'ignore',
        windowsHide: true
      });
      killer.on('error', () => {});
    } catch {
      // ignore
    }
  }
}

/**
 * UTF-8 çok baytlı Türkçe karakterleri parça sınırlarında bozmadan
 * NDJSON satırlarını ayrıştırır ve süreç kapanırken kalan son satırı da işler.
 */
export function createNdjsonStream(onMessage) {
  const decoder = new StringDecoder('utf8');
  let buffer = '';

  const dispatchLine = rawLine => {
    const line = String(rawLine || '').trim();
    if (!line) return;
    try {
      const msg = JSON.parse(line);
      if (msg && typeof msg === 'object') onMessage(msg);
    } catch {
      // JSON olmayan ham log satırlarını sessizce yoksay
    }
  };

  return {
    push(chunk) {
      buffer += decoder.write(chunk);
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        dispatchLine(line);
      }
    },
    flush() {
      buffer += decoder.end();
      if (buffer.trim()) {
        for (const line of buffer.split(/\r?\n/)) {
          dispatchLine(line);
        }
      }
      buffer = '';
    }
  };
}

/**
 * Windows Türkçe (cp1254) yerel ayarlarında Python süreçlerinin
 * stdin/stdout/stderr kanallarını kesinlikle UTF-8 ve tamponsuz çalıştırır.
 */
export function pythonUtf8Env(extra = {}) {
  return {
    ...process.env,
    PYTHONUTF8: '1',
    PYTHONIOENCODING: 'utf-8',
    PYTHONUNBUFFERED: '1',
    ...extra
  };
}

/**
 * EvrakPlus Multi Solver Optimization Engine — Ortak Motor Arayüzü.
 * Tüm 6 optimizasyon motoru (OR-Tools, Timefold, Choco, MiniZinc, SCIP, HiGHS)
 * bu temel sınıfı genişletir ve tüm 12 metodu gerçek olarak uygular.
 */
export class BaseSolverAdapter {
  constructor(id, displayName) {
    this.id = id;
    this.displayName = displayName;
    this.initialized = false;
    this.version = null;
    this.activeProcess = null;
    this.cancelled = false;
    this.progress = {
      state: 'idle',
      elapsedMs: 0,
      solutionsFound: 0,
      assignedBlocks: 0,
      totalBlocks: 0,
      qualityScore: null,
      objectiveValue: null,
      bestBound: null,
      optimalityGap: null,
      message: ''
    };
    this.bestSolution = null;
    this.statistics = {};
  }

  async initialize() {
    this.initialized = true;
    return true;
  }

  async healthCheck() {
    throw new Error(`${this.id}: healthCheck() uygulanmamış`);
  }

  async getVersion() {
    return this.version || 'unknown';
  }

  getCapabilities() {
    return {
      id: this.id,
      name: this.displayName,
      supportsHints: false,
      supportsMultiCore: false,
      supportsOptimalityProof: false,
      supportsRooms: true,
      supportsBuildingTransitions: false,
      supportsParallelGroups: false,
      supportsCancel: true,
      supportedConstraints: []
    };
  }

  /**
   * Motorun desteklemediği zorunlu kuralları açıkça raporlar.
   * Desteklenmeyen zorunlu kurallar asla yok sayılarak çözüm üretilmez.
   */
  validateInput(solverInput) {
    const errors = [];
    const caps = this.getCapabilities();
    if (!solverInput || !Array.isArray(solverInput.blocks)) {
      errors.push('Geçersiz SolverInput: blocks dizisi eksik.');
    }
    const supported = new Set(caps.supportedConstraints || []);
    for (const c of solverInput?.constraints || []) {
      if (c.level === 'HARD' && supported.size > 0 && !supported.has(c.type)) {
        errors.push(`${this.displayName} motoru '${c.type}' zorunlu kuralını desteklemiyor.`);
      }
    }
    return { valid: errors.length === 0, errors };
  }

  async buildModel(solverInput) {
    return { solverInput };
  }

  async solve(_solverInput, _callbacks = {}) {
    throw new Error(`${this.id}: solve() uygulanmamış`);
  }

  getProgress() {
    return { ...this.progress };
  }

  getBestSolution() {
    return this.bestSolution;
  }

  async cancel() {
    this.cancelled = true;
    if (this.activeProcess) {
      killProcessTree(this.activeProcess);
    }
    this.progress.state = 'cancelled';
    return true;
  }

  getStatistics() {
    return { ...this.statistics };
  }

  async dispose() {
    await this.cancel();
    this.initialized = false;
  }
}

export { SolverStatus };
