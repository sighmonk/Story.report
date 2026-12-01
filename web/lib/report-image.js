/**
 * Waits until the browser can actually decode the rendered PNG.
 *
 * A 200 from `/api/generate` only says the process exited successfully; the
 * preview is set to `/api/report-image` afterwards. Loading the image first
 * means a missing or unreachable file surfaces as an error instead of a blank
 * panel. The image factory is injectable so this stays testable under Node.
 */
export function waitForReportImage(url, { createImage, timeoutMs = 20000 } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;

    const finish = (loaded) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(loaded);
    };

    let image;
    try {
      image = createImage ? createImage() : new Image();
    } catch {
      resolve(false);
      return;
    }

    timer = setTimeout(() => finish(false), timeoutMs);
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    image.src = url;
  });
}
