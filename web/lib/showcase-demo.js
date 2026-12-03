/**
 * Landing-page artwork demo.
 *
 * Three real months of one real account, rendered under the `mixtape.fm` alias.
 * Each look is one month (fonts and mosaic size); its three swatches are the
 * covers of three albums from that month. The background and accent of a
 * variant are the pair `web/lib/palette.js` extracts from that cover — the same
 * median-cut the generator's "use the artwork colours" preset runs — so the
 * swatch row shows the same report in three real tints.
 *
 * `scripts/showcase/build.mjs` imports this module to render exactly these
 * combinations and fails when the palette computed from a cover no longer
 * matches the hex values below, so the page can never point at a file the build
 * does not make and the labels never drift from the renders.
 */

const DEMO_ASSET_PREFIX = '/showcase';

function assetName(lookId, variantId, suffix = '') {
  return `${DEMO_ASSET_PREFIX}/demo-${lookId}-${variantId}${suffix}.webp`;
}

export const DEMO_LOOKS = [
  {
    id: 'september',
    title: 'September 2026',
    month: { year: 2026, month: 9 },
    monthLabel: 'September 2026',
    mosaicArtistCount: 8,
    font: 'Inter',
    fontSecondary: 'Lora',
    description: 'Inter and Lora, an eight-artist mosaic, and the palette of the month’s charts.',
    variants: [
      {
        id: 'yumi',
        artist: 'Hoshii',
        album: 'HER NAME WAS YUMI (DELUXE)',
        background: '#6a2435',
        accent: '#6eb2c4',
        accentLabel: 'cyan',
      },
      {
        id: 'plyta',
        artist: 'Afro Kolektyw',
        album: 'Płyta pilśniowa',
        background: '#000000',
        accent: '#eb2119',
        accentLabel: 'red',
      },
      {
        id: 'atezetcore',
        artist: 'Miły ATZ',
        album: 'ATEZETCORE: OVERDRIVE',
        background: '#00090c',
        accent: '#ecc42d',
        accentLabel: 'yellow',
      },
    ],
  },
  {
    id: 'october',
    title: 'October 2026',
    month: { year: 2026, month: 10 },
    monthLabel: 'October 2026',
    mosaicArtistCount: 5,
    font: 'Playfair Display',
    fontSecondary: 'Lora',
    description: 'Playfair Display and Lora, a five-artist mosaic, tinted from three October albums.',
    variants: [
      {
        id: 'czlowiek',
        artist: 'Fisz Emade Tworzywo',
        album: 'Człowiek nie do końca',
        background: '#d9c8bb',
        accent: '#69432f',
        accentLabel: 'coffee',
      },
      {
        id: 'promise',
        artist: 'Sade',
        album: 'Promise',
        background: '#1f1918',
        accent: '#649ad7',
        accentLabel: 'sky blue',
      },
      {
        id: 'travelling',
        artist: 'Jamiroquai',
        album: 'Travelling Without Moving (Remastered)',
        background: '#060910',
        accent: '#fab529',
        accentLabel: 'amber',
      },
    ],
  },
  {
    id: 'november',
    title: 'November 2026',
    month: { year: 2026, month: 11 },
    monthLabel: 'November 2026',
    mosaicArtistCount: 8,
    font: 'JetBrains Mono',
    fontSecondary: 'Inter',
    description: 'JetBrains Mono and Inter, an eight-artist mosaic, tinted from three November albums.',
    variants: [
      {
        id: 'la-la-land',
        artist: 'Emma Stone',
        album: 'La La Land (Original Motion Picture Soundtrack)',
        background: '#06072a',
        accent: '#9573d6',
        accentLabel: 'violet',
      },
      {
        id: 'music',
        artist: 'Boards of Canada',
        album: 'Music Has the Right to Children',
        background: '#1d4c4b',
        accent: '#29ccd7',
        accentLabel: 'aqua',
      },
      {
        id: 'polot',
        artist: 'Kosma Król',
        album: 'POLOT',
        background: '#423022',
        accent: '#ddc74c',
        accentLabel: 'gold',
      },
    ],
  },
].map((look) => ({
  ...look,
  variants: look.variants.map((variant) => ({
    ...variant,
    image: assetName(look.id, variant.id),
    swatch: assetName(look.id, variant.id, '-swatch'),
    alt: `A Story.report for mixtape.fm in ${look.monthLabel} with a mosaic of ${look.mosaicArtistCount} artists; the ${variant.accentLabel} accent and background come from ${variant.artist}’s ${variant.album}.`,
  })),
}));

export const DEMO_ASSET_COUNT = DEMO_LOOKS.reduce(
  (count, look) => count + look.variants.length * 2,
  0
);
