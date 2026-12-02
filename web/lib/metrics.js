// Process-local render metrics for /api/health. The instance is a single
// container, so an in-memory ring buffer is enough for an uptime monitor; it
// resets on restart, which the monitor sees as "no data" rather than zeros.

const DEFAULT_WINDOW_MS = 60 * 60 * 1000;
const MAX_SAMPLES = 1000;

export function percentile(values, quantile) {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(quantile * sorted.length) - 1));
  return sorted[index];
}

export class RenderMetrics {
  constructor({ windowMs = DEFAULT_WINDOW_MS, maxSamples = MAX_SAMPLES } = {}) {
    this.windowMs = windowMs;
    this.maxSamples = maxSamples;
    this.samples = [];
  }

  record({ status, durationMs, now = Date.now() }) {
    this.samples.push({ at: now, status, durationMs: Math.max(0, Math.round(durationMs || 0)) });
    if (this.samples.length > this.maxSamples) {
      this.samples.splice(0, this.samples.length - this.maxSamples);
    }
  }

  snapshot(now = Date.now()) {
    const cutoff = now - this.windowMs;
    const recent = this.samples.filter((sample) => sample.at >= cutoff);
    const failures = recent.filter((sample) => sample.status !== 200);
    const durations = recent.map((sample) => sample.durationMs);

    return {
      windowMs: this.windowMs,
      total: this.samples.length,
      lastHour: recent.length,
      failuresLastHour: failures.length,
      failureRateLastHour: recent.length ? failures.length / recent.length : 0,
      p95Ms: percentile(durations, 0.95),
      lastRenderAt: this.samples.length
        ? new Date(Math.max(...this.samples.map((sample) => sample.at))).toISOString()
        : null,
    };
  }

  reset() {
    this.samples = [];
  }
}

export const renderMetrics = new RenderMetrics();

export function recordRender(result) {
  renderMetrics.record(result);
}

export function renderMetricsSnapshot(now = Date.now()) {
  return renderMetrics.snapshot(now);
}
