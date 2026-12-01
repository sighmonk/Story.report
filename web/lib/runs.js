import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// Every report is rendered into generated/runs/<runId>/, and the run id is kept
// only in an httpOnly cookie of the browser that requested it. The directory is
// therefore unguessable and never shared between visitors, which is what makes
// the app safe to expose publicly: nobody can pull somebody else's preview.

export const RUN_COOKIE = 'sr_run';

const RUN_ID_PATTERN = /^[0-9a-f]{32}$/;

export function repoRoot() {
  return path.resolve(process.cwd(), '..');
}

export function getRunId(request) {
  const value = (request && request.cookies && request.cookies.get(RUN_COOKIE)?.value) || '';
  return RUN_ID_PATTERN.test(value) ? value : null;
}

export function newRunId() {
  return crypto.randomBytes(16).toString('hex');
}

export function runDir(runId) {
  return path.join(repoRoot(), 'generated', 'runs', runId);
}

export function ensureRunDir(runId) {
  const dir = runDir(runId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function runCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
    secure: process.env.NODE_ENV === 'production',
  };
}
