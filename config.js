/**
 * Configuration for Story.report
 * Customize these settings to change the appearance of your report
 */

export const config = {
  // Page dimensions (Instagram Story format: 9:16)
  page: {
    width: '1080pt',
    height: '1920pt',
    margin: {
      top: '60pt',
      bottom: '60pt',
      left: '48pt',
      right: '48pt',
    },
  },

  // Colors
  colors: {
    background: '#0f0f0f', // Near-black background (same as the web default)
    accent: '#00d9ff', // Cyan accent (same as the web default)
    // The yearly deck defaults to a more expressive gold; the monthly report
    // keeps the cyan accent above.
    wrappedAccent: '#f2b544',
    text: '#ffffff', // White
    textMuted: '#666666', // Dark gray
  },

  // Typography
  typography: {
    // Font catalog is managed in the web UI (web/components/Generator.jsx). Common options:
    // Sans-serif: Segoe UI, Arial, Calibri, Tahoma, Verdana, Trebuchet MS, Bahnschrift
    // Serif:      Georgia, Times New Roman, Cambria, Garamond, Palatino Linotype
    // Mono:       Consolas, Courier New, Lucida Console, Cascadia Mono
    // Decorative: Segoe Print, Comic Sans MS, Ink Free
    font: 'Segoe UI',          // Change to 'Courier New', 'IBM Plex Mono', 'JetBrains Mono', etc. for monospace
    fontSecondary: '',       // Optional secondary font for labels/captions. Empty = use the primary font.
    monoFont: 'Consolas',   // Monospace alternative that is usually available on Windows
    title: {
      size: '48pt',
      weight: 'bold',
    },
    sectionTitle: {
      size: '36pt',
      weight: 'bold',
    },
    itemTitle: {
      size: '22pt',
    },
    itemSubtitle: {
      size: '20pt',
    },
    caption: {
      size: '18pt',
    },
    footer: {
      size: '16pt',
    },
  },

  // Spacing
  spacing: {
    headerTop: '40pt',
    headerBottom: '32pt',
    sectionGap: '24pt',
    itemGap: '16pt',
    boxPadding: '20pt',
    gridGutter: '20pt',
  },

  // API Settings
  api: {
    topArtistsLimit: 5,
    topTracksLimit: 5,
    period: '1month', // Options: "overall", "7day", "1month", "3month", "6month", "12month"
  },

  // Output
  output: {
    typstFile: 'report.typ',
    imageFile: 'report.png',
  },

  // Emojis and Icons
  emojis: {
    title: '🎵',
    artists: '🎤',
    tracks: '🎶',
  },

  // Statistics icons (Unicode symbols - minimalist monochromatic)
  icons: {
    artists: '★',      // U+2605 BLACK STAR
    albums: '◉',       // U+25C9 FISHEYE (vinyl-like circle)
    tracks: '♪',       // U+266A EIGHTH NOTE
  },
};

export default config;
