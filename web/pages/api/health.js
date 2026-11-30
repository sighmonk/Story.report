import fs from 'fs';
import path from 'path';

function readVersion() {
  try {
    const pkgPath = path.resolve(process.cwd(), '..', 'package.json');
    return JSON.parse(fs.readFileSync(pkgPath, 'utf-8')).version || 'unknown';
  } catch {
    return 'unknown';
  }
}

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.status(200).json({ ok: true, version: readVersion() });
}
