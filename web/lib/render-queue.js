import { spawn } from 'child_process';
import path from 'path';

// The generator always writes to the same generated/report.png and
// generated/report.typ. Overlapping runs would race, and the slower (older) one
// could overwrite the output of a newer one, so runs are serialized and only the
// most recent queued request is kept.

let running = false;
let pendingJob = null;

function runGenerator(cwd, env, force) {
  return new Promise((resolve) => {
    const args = [path.join(cwd, 'index.js')];
    if (force) args.push('--force');

    const child = spawn(process.execPath, args, { env, cwd });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('error', (error) => {
      resolve({ status: 500, body: { ok: false, error: error.message } });
    });

    child.on('close', (code) => {
      resolve(
        code === 0
          ? { status: 200, body: { ok: true } }
          : { status: 500, body: { ok: false, error: stderr || stdout || `exit ${code}` } }
      );
    });
  });
}

async function drainQueue() {
  if (running) return;
  running = true;
  try {
    while (pendingJob) {
      const job = pendingJob;
      pendingJob = null;
      const result = await runGenerator(job.cwd, job.env, job.force);
      job.resolve(result);
    }
  } finally {
    running = false;
  }
}

export function enqueueRender(job) {
  return new Promise((resolve) => {
    if (pendingJob) {
      // Superseded before it started — the newer request produces the output.
      pendingJob.resolve({ status: 200, body: { ok: true, superseded: true } });
    }
    pendingJob = { ...job, resolve };
    drainQueue();
  });
}
