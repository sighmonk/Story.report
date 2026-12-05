/**
 * Browser-only palette extraction from artwork.
 *
 * `palette.js` stays pure so `node --test` can cover the maths; this module owns
 * the `Image`/`canvas` part: sample the picture down to a small square, run
 * median-cut quantization and return the background/accent pair both the
 * generator and the wrapped deck use for their image presets.
 */

import { extractBackgroundAndAccent, medianCutQuantize } from './palette.js';

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image for color extraction'));
    img.src = url;
  });
}

export function paletteFromImage(img, { size = 96 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
  const width = img.naturalWidth * scale;
  const height = img.naturalHeight * scale;
  ctx.drawImage(img, (size - width) / 2, (size - height) / 2, width, height);

  const imageData = ctx.getImageData(0, 0, size, size).data;
  const pixels = [];
  for (let index = 0; index < imageData.length; index += 4) {
    if (imageData[index + 3] < 125) continue; // skip transparent pixels
    pixels.push([imageData[index], imageData[index + 1], imageData[index + 2]]);
  }

  return extractBackgroundAndAccent(medianCutQuantize(pixels, 8));
}

export async function paletteFromUrl(url) {
  return paletteFromImage(await loadImage(url));
}

export async function paletteFromBlob(blob) {
  const url = URL.createObjectURL(blob);
  try {
    return await paletteFromUrl(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
