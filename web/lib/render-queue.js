import { spawn } from 'child_process';
import path from 'path';

// Every render writes into its own generated/runs/<runId>/ directory, so runs of
// different visitors never share an output. They still compete for the machine
// (Typst is CPU-bound), which is what this queue bounds: a small FIFO queue with
// a concurrency limit and a timeout, so a stuck render cannot block the queue
// forever.
//
// A request for a run that already has a *pending* job replaces that job (the
// same browser changed a setting and only the newest render matters). Another
// visitor's queued render is never cancelled and never reported as done.

const DEFAULT_CONCURRENCY = 1;
const DEFAULT_MAX_QUEUE = 4;
const DEFAULT_TIMEOUT_MS = 120000;
// Clients retry after this many seconds when the queue is full.
const RETRY_AFTER_SECONDS = 5;

function intFromEnv(name, fallback, minimum) {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(parsed) && parsed >= minimum ? parsed : fallback;
}

// Runs `index.js` in the job's output directory. Aborting the signal kills the
// child so a timed-out render stops burning CPU.
export function spawnRenderer(request, { signal } = {}) {
  return new Promise((resolve) => {
    const args = [path.join(request.cwd, 'index.js')];
    if (request.force) args.push('--force');

    const child = spawn(process.execPath, args, { env: request.env, cwd: request.cwd });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve(result);
    };

    const onAbort = () => {
      child.kill('SIGKILL');
      finish({ status: 500, body: { ok: false, error: 'Render timed out' } });
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('error', (error) => {
      finish({ status: 500, body: { ok: false, error: error.message } });
    });

    child.on('close', (code) => {
      finish(
        code === 0
          ? { status: 200, body: { ok: true } }
          : { status: 500, body: { ok: false, error: stderr || stdout || `exit ${code}` } }
      );
    });
  });
}

export class RenderQueue {
  constructor(options = {}) {
    this.maxConcurrency = Math.max(
      1,
      options.maxConcurrency ?? intFromEnv('RENDER_MAX_CONCURRENCY', DEFAULT_CONCURRENCY, 1)
    );
    this.maxQueue = Math.max(
      0,
      options.maxQueue ?? intFromEnv('RENDER_MAX_QUEUE', DEFAULT_MAX_QUEUE, 0)
    );
    this.timeoutMs = Math.max(
      1,
      options.timeoutMs ?? intFromEnv('RENDER_TIMEOUT_MS', DEFAULT_TIMEOUT_MS, 1)
    );
    // Injectable so tests can drive the queue without spawning index.js.
    this.run = options.run || spawnRenderer;
    this.queue = [];
    this.active = new Set();
  }

  stats() {
    return {
      running: this.active.size,
      pending: this.queue.length,
      maxConcurrency: this.maxConcurrency,
    };
  }

  enqueue(request) {
    const id = request.id;
    if (!id) {
      return Promise.resolve({ status: 400, body: { ok: false, error: 'A run id is required.' } });
    }

    // A newer request for the same run replaces that run's pending job.
    const pendingIndex = this.queue.findIndex((job) => job.id === id);
    if (pendingIndex !== -1) {
      const [job] = this.queue.splice(pendingIndex, 1);
      job.status = 'done';
      job.result = { status: 200, body: { ok: true, superseded: true } };
      job.resolve(job.result);
    }

    if (this.queue.length >= this.maxQueue) {
      return Promise.resolve({
        status: 429,
        headers: { 'Retry-After': String(RETRY_AFTER_SECONDS) },
        body: { ok: false, error: 'The render queue is full. Please try again in a moment.' },
      });
    }

    return new Promise((resolve) => {
      const job = {
        id,
        createdAt: Date.now(),
        startedAt: null,
        status: 'queued',
        result: null,
        request,
        resolve,
      };
      this.queue.push(job);
      this.drain();
    });
  }

  drain() {
    while (this.active.size < this.maxConcurrency && this.queue.length > 0) {
      const job = this.queue.shift();
      const running = this.execute(job);
      this.active.add(running);
      running.finally(() => {
        this.active.delete(running);
        this.drain();
      });
    }
  }

  async execute(job) {
    job.status = 'running';
    job.startedAt = Date.now();

    const controller = new AbortController();
    let timer = null;

    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve({
          status: 500,
          body: {
            ok: false,
            error: `Render timed out after ${Math.round(this.timeoutMs / 1000)}s`,
          },
        });
      }, this.timeoutMs);
    });

    const run = Promise.resolve()
      .then(() => this.run(job.request, { signal: controller.signal }))
      // A rejected run must not become an unhandled rejection when it loses the race.
      .catch((error) => ({ status: 500, body: { ok: false, error: error.message } }));

    let result;
    try {
      result = await Promise.race([run, timeout]);
    } finally {
      clearTimeout(timer);
    }

    job.status = result.status === 200 ? 'done' : 'failed';
    job.result = result;
    job.resolve(result);
    return result;
  }
}

let defaultQueue = null;

export function getRenderQueue() {
  if (!defaultQueue) defaultQueue = new RenderQueue();
  return defaultQueue;
}

export function enqueueRender(request) {
  return getRenderQueue().enqueue(request);
}

export function queueStats() {
  if (defaultQueue) return defaultQueue.stats();
  return {
    running: 0,
    pending: 0,
    maxConcurrency: intFromEnv('RENDER_MAX_CONCURRENCY', DEFAULT_CONCURRENCY, 1),
  };
}
