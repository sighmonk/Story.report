import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { ensureRunDir, repoRoot, runDir } from './runs.js';
import { STATS_CACHE_VERSION } from './stats-cache.js';

// Access to run artefacts goes through this module only. Today there is exactly
// one driver, `local`, which keeps everything under
// `generated/runs/<runId>/`; the interface exists so an object store (S3/R2)
// can be added without touching the route handlers.

export const STORAGE_DRIVER = 'local';

function createLocalStorage() {
  return {
    driver: STORAGE_DRIVER,

    runsRoot() {
      return path.join(repoRoot(), 'generated', 'runs');
    },

    runDir(runId) {
      return runDir(runId);
    },

    ensureRunDir(runId) {
      return ensureRunDir(runId);
    },

    reportImagePath(runId) {
      return path.join(runDir(runId), 'report.png');
    },

    // The monthly report can need more than one page: `report-<n>.png`. Page 1
    // is also written as `report.png`, which is what older runs and the CLI have.
    reportPagePath(runId, page = 1) {
      const index = Number.parseInt(page, 10);
      const safe = Number.isInteger(index) && index >= 1 ? index : 1;
      return path.join(runDir(runId), `report-${safe}.png`);
    },

    reportPages(runId) {
      try {
        return fs
          .readdirSync(runDir(runId))
          .filter((name) => /^report-\d+\.png$/.test(name))
          .sort((left, right) => Number(left.match(/\d+/)[0]) - Number(right.match(/\d+/)[0]));
      } catch {
        return [];
      }
    },

    reportJsonPath(runId) {
      return path.join(runDir(runId), 'report.json');
    },

    reportJsonExists(runId) {
      return fs.existsSync(this.reportJsonPath(runId));
    },

    // A fresh import invalidates the data the cached report.json was built from,
    // so the next render must fetch again instead of reusing it.
    deleteReportJson(runId) {
      try {
        fs.unlinkSync(this.reportJsonPath(runId));
        return true;
      } catch {
        return false;
      }
    },

    runMetaPath(runId) {
      return path.join(runDir(runId), 'run.json');
    },

    // Range-scoped analytics cache for this browser: the page reads it by the
    // sr_run cookie, so it never needs the account again.
    statsDir(runId) {
      return path.join(runDir(runId), 'stats');
    },

    statsFilePath(runId, from, to) {
      const name = `${from}_${to}`;
      if (!/^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(name)) return null;
      return path.join(this.statsDir(runId), `${name}.json`);
    },

    // A per-run entry left by an older build can carry an older ranking; only
    // the current version is safe to render.
    readStats(runId, from, to) {
      const file = this.statsFilePath(runId, from, to);
      if (!file || !fs.existsSync(file)) return null;
      try {
        const entry = JSON.parse(fs.readFileSync(file, 'utf-8'));
        if (!entry || entry.version !== STATS_CACHE_VERSION) return null;
        return entry;
      } catch {
        return null;
      }
    },

    writeStats(runId, from, to, entry) {
      const file = this.statsFilePath(runId, from, to);
      if (!file) throw new Error('Invalid stats range.');
      fs.mkdirSync(this.statsDir(runId), { recursive: true });
      fs.writeFileSync(file, `${JSON.stringify({ ...entry, version: STATS_CACHE_VERSION }, null, 2)}\n`);
      return file;
    },

    // Global aggregate cache, keyed by a hash of source + account + range.
    statsCacheRoot() {
      return path.join(repoRoot(), 'generated', 'stats');
    },

    // Yearly wrapped deck output: generated/runs/<runId>/wrapped/<year>/.
    wrappedDir(runId, year) {
      return path.join(runDir(runId), 'wrapped', String(Number.parseInt(year, 10) || ''));
    },

    wrappedReportPath(runId, year) {
      return path.join(this.wrappedDir(runId, year), 'report.json');
    },

    wrappedFilePath(runId, year, name) {
      return path.join(this.wrappedDir(runId, year), path.basename(name));
    },

    // Artwork of a deck (artist portraits, covers), only by basename.
    wrappedAssetPath(runId, year, name) {
      return path.join(this.wrappedDir(runId, year), 'assets', path.basename(name));
    },

    wrappedExists(runId, year) {
      return fs.existsSync(path.join(this.wrappedDir(runId, year), 'report.pdf'));
    },

    wrappedSlides(runId, year) {
      const dir = this.wrappedDir(runId, year);
      try {
        return fs
          .readdirSync(dir)
          .filter((name) => /^slide-\d+\.png$/.test(name))
          .sort((left, right) => Number(left.match(/\d+/)[0]) - Number(right.match(/\d+/)[0]));
      } catch {
        return [];
      }
    },

    assetsDir(runId) {
      return path.join(runDir(runId), 'assets');
    },

    // A Spotify export is parsed in the browser and uploaded once; the compact
    // history lives next to the run it belongs to, compressed because a lifetime
    // export is tens of megabytes of JSON.
    importedListensPath(runId) {
      return path.join(runDir(runId), 'listens', 'spotify.json.gz');
    },

    importedListensExists(runId) {
      return fs.existsSync(this.importedListensPath(runId));
    },

    writeImportedListens(runId, payload) {
      const file = this.importedListensPath(runId);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(payload)));
      return file;
    },

    readImportedListens(runId) {
      const file = this.importedListensPath(runId);
      if (!fs.existsSync(file)) return null;
      try {
        return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
      } catch {
        return null;
      }
    },

    // Only the basename is honoured, which keeps `?file=../../etc/passwd` inert.
    assetPath(runId, name) {
      return path.join(this.assetsDir(runId), path.basename(name));
    },

    async readReportImage(runId, page = 1) {
      try {
        return await fs.promises.readFile(this.reportPagePath(runId, page));
      } catch (error) {
        // Runs written before multi-page renders only have report.png.
        if (Number.parseInt(page, 10) === 1) {
          return fs.promises.readFile(this.reportImagePath(runId));
        }
        throw error;
      }
    },

    async readAsset(runId, name) {
      const safeName = path.basename(name);
      const data = await fs.promises.readFile(this.assetPath(runId, safeName));
      return { name: safeName, data };
    },

    // Distinguishes "no report yet" from "report.json is unreadable" because the
    // two cases answer differently today.
    async readReportJson(runId) {
      const file = this.reportJsonPath(runId);
      if (!fs.existsSync(file)) return { exists: false };
      try {
        return { exists: true, report: JSON.parse(await fs.promises.readFile(file, 'utf-8')) };
      } catch {
        return { exists: true, error: 'Could not read report.json' };
      }
    },

    // run.json is only a cache hint: unreadable meta must never fail a request.
    readRunMeta(runId) {
      try {
        return JSON.parse(fs.readFileSync(this.runMetaPath(runId), 'utf-8'));
      } catch {
        return null;
      }
    },

    writeRunMeta(runId, meta) {
      fs.writeFileSync(this.runMetaPath(runId), `${JSON.stringify(meta, null, 2)}\n`);
    },
  };
}

export const storage = createLocalStorage();
