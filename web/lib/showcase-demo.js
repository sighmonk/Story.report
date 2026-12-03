/**
 * Landing-page artwork demo.
 *
 * Three looks from three different synthetic months of the same fictional
 * listener (`mixtape.fm`). Each look carries three accent variants, rendered
 * because its top album changes; the committed WebP files live in
 * `web/public/showcase/`.
 *
 * `scripts/showcase/build.mjs` imports this module to render exactly these
 * combinations, so the page can never point at a file the build does not make.
 * Every string here is fictional; no real username or artwork is referenced.
 */

const DEMO_ASSET_PREFIX = '/showcase';

function assetName(lookId, variantId, suffix = '') {
  return `${DEMO_ASSET_PREFIX}/demo-${lookId}-${variantId}${suffix}.webp`;
}

export const DEMO_LOOKS = [
  {
    id: 'ember',
    title: 'Warm September',
    month: { year: 2026, month: 9 },
    monthLabel: 'September 2026',
    totalListens: 1280,
    rotation: 0,
    mosaicArtistCount: 5,
    font: 'Inter',
    fontSecondary: 'Lora',
    background: '#1a1410',
    description: 'Inter and Lora on warm charcoal, with a five-artist mosaic.',
    variants: [
      {
        id: 'amber',
        accent: '#e8b06a',
        accentLabel: 'amber',
        album: 'Harbour Lights',
        artist: 'Velvet Harbour',
      },
      {
        id: 'rose',
        accent: '#e0708c',
        accentLabel: 'rose',
        album: 'Cartography',
        artist: 'Nocturne Atlas',
      },
      {
        id: 'teal',
        accent: '#48c9b0',
        accentLabel: 'teal',
        album: 'Warm Static',
        artist: 'Mira Sol',
      },
    ],
  },
  {
    id: 'tide',
    title: 'Cool October',
    month: { year: 2026, month: 10 },
    monthLabel: 'October 2026',
    totalListens: 1640,
    rotation: 3,
    mosaicArtistCount: 8,
    font: 'Playfair Display',
    fontSecondary: 'Lora',
    background: '#0c1218',
    description: 'Playfair Display and Lora on deep blue, with the full eight-artist mosaic.',
    variants: [
      {
        id: 'mint',
        accent: '#48f0c0',
        accentLabel: 'mint',
        album: 'Orchard Glass',
        artist: 'Glass Orchard',
      },
      {
        id: 'sky',
        accent: '#6fb8ff',
        accentLabel: 'sky blue',
        album: 'Paper Weather',
        artist: 'Kite Season',
      },
      {
        id: 'coral',
        accent: '#ff8a6a',
        accentLabel: 'coral',
        album: 'Pale Wood',
        artist: 'Palewood',
      },
    ],
  },
  {
    id: 'nocturne',
    title: 'Late November',
    month: { year: 2026, month: 11 },
    monthLabel: 'November 2026',
    totalListens: 1580,
    rotation: 6,
    mosaicArtistCount: 5,
    font: 'JetBrains Mono',
    fontSecondary: 'Inter',
    background: '#0f0f0f',
    description: 'JetBrains Mono and Inter on near-black, with a compact five-artist mosaic.',
    variants: [
      {
        id: 'cyan',
        accent: '#00d9ff',
        accentLabel: 'cyan',
        album: 'Tamarind',
        artist: 'Tamarind Sky',
      },
      {
        id: 'violet',
        accent: '#b58cff',
        accentLabel: 'violet',
        album: 'Meridian Line',
        artist: 'Low Meridian',
      },
      {
        id: 'lime',
        accent: '#c6f06a',
        accentLabel: 'lime',
        album: 'Ember Nova',
        artist: 'Nova Ember',
      },
    ],
  },
].map((look) => ({
  ...look,
  variants: look.variants.map((variant) => ({
    ...variant,
    image: assetName(look.id, variant.id),
    swatch: assetName(look.id, variant.id, '-swatch'),
    alt: `${look.title}: a report for mixtape.fm in ${look.monthLabel} with a ${look.mosaicArtistCount}-artist mosaic; the ${variant.accentLabel} accent comes from ${variant.artist}’s ${variant.album}.`,
  })),
}));

export const DEMO_ASSET_COUNT = DEMO_LOOKS.reduce(
  (count, look) => count + look.variants.length * 2,
  0
);
