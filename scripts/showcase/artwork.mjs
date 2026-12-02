/**
 * Deterministic synthetic artwork for the landing-page showcase.
 *
 * The showcase must never show a real artist, so every tile is an abstract,
 * generated SVG keyed by the fictional name: the same name always produces the
 * same picture, different names produce different colours and shapes, and the
 * mosaic cannot repeat a tile because each artist gets its own file.
 *
 * No text is drawn (the SVG must render without fonts) and nothing is random at
 * build time.
 */

const SVG_OPEN = (size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">`;

/** FNV-1a over the name, so every entity has a stable seed. */
export function hashText(text) {
  let hash = 2166136261;
  for (const char of String(text)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Small deterministic PRNG (mulberry32). */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function slug(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function palette(name) {
  const hash = hashText(name);
  const hue = hash % 360;
  const random = createRandom(hash);
  return {
    base: `hsl(${hue} ${48 + Math.round(random() * 18)}% ${26 + Math.round(random() * 12)}%)`,
    deep: `hsl(${(hue + 320) % 360} ${44 + Math.round(random() * 16)}% ${9 + Math.round(random() * 5)}%)`,
    glow: `hsl(${(hue + 28) % 360} ${62 + Math.round(random() * 18)}% ${62 + Math.round(random() * 12)}%)`,
    ink: `hsl(${(hue + 12) % 360} 70% ${86 + Math.round(random() * 8)}%)`,
  };
}

function fill(id, from, to, angle = '0 0 1 1') {
  return `<linearGradient id="${id}" x1="${angle.split(' ')[0]}" y1="${angle.split(' ')[1]}" x2="${angle.split(' ')[2]}" y2="${angle.split(' ')[3]}"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;
}

/** Artist portrait: a soft two-tone field with a few translucent rings. */
export function artistArtwork(name) {
  const size = 600;
  const { base, deep, glow, ink } = palette(name);
  const random = createRandom(hashText(name) + 7);
  const rings = Array.from({ length: 3 }, () => {
    const cx = 120 + Math.round(random() * 360);
    const cy = 120 + Math.round(random() * 360);
    const radius = 90 + Math.round(random() * 150);
    return `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${ink}" stroke-opacity="${(0.08 + random() * 0.12).toFixed(2)}" stroke-width="${8 + Math.round(random() * 18)}"/>`;
  }).join('');
  const orbX = 180 + Math.round(random() * 240);
  const orbY = 160 + Math.round(random() * 240);
  return `${SVG_OPEN(size)}
<defs>
  <radialGradient id="bg" cx="38%" cy="30%" r="78%">
    <stop offset="0" stop-color="${base}"/>
    <stop offset="1" stop-color="${deep}"/>
  </radialGradient>
  <radialGradient id="orb" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="${glow}" stop-opacity="0.85"/>
    <stop offset="1" stop-color="${glow}" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect width="${size}" height="${size}" fill="url(#bg)"/>
<circle cx="${orbX}" cy="${orbY}" r="230" fill="url(#orb)"/>
${rings}
<path d="M0 ${size} L${size * 0.42} ${size * 0.52} L${size * 0.62} ${size} Z" fill="${ink}" fill-opacity="0.06"/>
</svg>
`;
}

/** Album cover: a strong diagonal field with concentric rings and a bar. */
export function albumArtwork(name) {
  const size = 600;
  const { base, deep, glow, ink } = palette(name);
  const random = createRandom(hashText(name) + 31);
  const cx = 300 + Math.round((random() - 0.5) * 120);
  const cy = 300 + Math.round((random() - 0.5) * 120);
  const rings = [210, 158, 106, 58]
    .map(
      (radius, index) =>
        `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${index % 2 ? ink : glow}" stroke-opacity="${index % 2 ? 0.35 : 0.5}" stroke-width="3"/>`
    )
    .join('');
  const barY = 96 + Math.round(random() * 70);
  return `${SVG_OPEN(size)}
<defs>
  ${fill('bg', base, deep)}
</defs>
<rect width="${size}" height="${size}" fill="url(#bg)"/>
<circle cx="${cx}" cy="${cy}" r="228" fill="${glow}" fill-opacity="0.12"/>
${rings}
<rect x="0" y="${barY}" width="${size}" height="18" fill="${ink}" fill-opacity="0.28"/>
</svg>
`;
}

/** Track artwork: the same palette language, three offset diagonal stripes. */
export function trackArtwork(name) {
  const size = 600;
  const { base, deep, glow, ink } = palette(name);
  const random = createRandom(hashText(name) + 61);
  const steps = Array.from({ length: 3 }, (_, index) => {
    const offset = Math.round(random() * 220);
    const width = 26 + Math.round(random() * 46);
    return `<rect x="${-140 + index * 210 + offset}" y="-160" width="${width}" height="${size + 320}" fill="${index % 2 ? ink : glow}" fill-opacity="${(0.12 + random() * 0.18).toFixed(2)}" transform="rotate(24 300 300)"/>`;
  }).join('');
  return `${SVG_OPEN(size)}
<defs>
  ${fill('bg', deep, base, '0 1 1 0')}
</defs>
<rect width="${size}" height="${size}" fill="url(#bg)"/>
${steps}
<circle cx="${300 + Math.round((random() - 0.5) * 120)}" cy="${300 + Math.round((random() - 0.5) * 120)}" r="86" fill="none" stroke="${ink}" stroke-opacity="0.55" stroke-width="6"/>
</svg>
`;
}
