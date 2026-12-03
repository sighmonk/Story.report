import './landing.css';

import ArtworkDemo from '../components/ArtworkDemo';

const FEATURES = [
  {
    n: '01',
    title: 'A story, not a screenshot',
    body: 'Every export is a 1080×1920 PNG that lands in Instagram Stories without cropping, scaling or letterboxing.',
  },
  {
    n: '02',
    title: 'Modules you switch on',
    body: 'Statistics, the top-artists mosaic, top items and the tag cloud are independent toggles — keep only what you post.',
  },
  {
    n: '03',
    title: 'Two typefaces, one report',
    body: 'Pair a display face for the numbers with a quieter face for labels, captions and the footer.',
  },
  {
    n: '04',
    title: 'Color pulled from artwork',
    body: 'A median-cut palette is extracted from your top artist, album or track, then contrast-checked so accent text stays readable.',
  },
  {
    n: '05',
    title: 'Fallbacks that hold up',
    body: 'Missing artwork is resolved through a chain of track, album and artist images instead of empty boxes.',
  },
  {
    n: '06',
    title: 'Copy or download',
    body: 'Send the finished image straight to the clipboard on a secure origin, or save it to your camera roll.',
  },
];

const STEPS = [
  {
    n: '1',
    title: 'Connect ListenBrainz',
    body: 'Type your ListenBrainz username — no API key, nothing stored on the server. Coming from Last.fm? Import your history in ListenBrainz settings first. A Last.fm account with a Pro API key still works as a legacy source.',
  },
  {
    n: '2',
    title: 'Tune the look',
    body: 'Pick fonts, colors and modules, set a custom date range, add a footer. The preview regenerates as you change settings.',
  },
  {
    n: '3',
    title: 'Export the story',
    body: 'Copy the 1080×1920 PNG to your clipboard or download it, then post it as an Instagram Story.',
  },
];

// Absolute URL of the generator when the landing page is hosted separately
// (Cloudflare Pages). A relative path keeps the single-origin deployment working.
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || '').trim() || '/app';

// /stats lives next to the generator on the app origin, so the same base URL is
// reused: "/app" -> "/stats", "https://app.example.com/app" -> ".../stats".
const STATS_URL = `${APP_URL.replace(/\/+$/, '').replace(/\/app$/, '')}/stats`;

// Yearly wrapped lives on the app origin next to /app and /stats.
const WRAPPED_URL = `${APP_URL.replace(/\/+$/, '').replace(/\/app$/, '')}/wrapped`;

export default function Home() {
  return (
    <main className="landing">
      <header className="nav">
        <div className="wrap nav-inner">
          <a href="/" className="brand">
            <img
              src="/brand/wordmark.svg"
              alt="Story.report"
              width="300"
              height="44"
              className="brand-wordmark"
            />
          </a>
          <nav className="nav-links" aria-label="Sections">
            <a href={STATS_URL}>Statistics</a>
            <a href={WRAPPED_URL}>Yearly wrapped</a>
            <a href="https://github.com/sighmonk/Story.report/tree/main/docs">Docs</a>
            <a href="https://github.com/sighmonk/Story.report">GitHub</a>
          </nav>
          <a href={APP_URL} className="btn btn-small">
            Create report
          </a>
        </div>
      </header>

      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">Open source · MIT · Self-hostable</p>
            <h1>
              Your month in music,
              <br />
              ready for your <em>story</em>.
            </h1>
            <p className="lede">
              Story.report turns a month of ListenBrainz listens into a 1080×1920 image — top
              artists, albums, tracks and tags, styled the way you want.
            </p>
            <div className="hero-actions">
              <a href={APP_URL} className="btn">
                Create your report
              </a>
              <a
                className="btn btn-ghost"
                href="https://github.com/sighmonk/Story.report/tree/main/docs"
              >
                Read the docs
              </a>
            </div>
            <p className="hero-note">
              No account needed. ListenBrainz needs only your username — nothing is stored on
              the server.
            </p>
          </div>

          <div className="hero-art">
            <div className="device">
              <div className="device-screen device-screen-shot">
                <img
                  className="hero-shot"
                  src="/showcase/hero-report@1x.webp"
                  srcSet="/showcase/hero-report@1x.webp 540w, /showcase/hero-report@2x.webp 810w"
                  sizes="(max-width: 720px) 70vw, 310px"
                  width="540"
                  height="960"
                  alt="Example report: 758 scrobbles in November 2026 for mixtape.fm, with a mosaic of artist artwork, the top artist, album and track, and a tag cloud."
                  fetchPriority="high"
                />
              </div>
            </div>
            <div className="art-glow" />
          </div>
        </div>
      </section>

      <section id="features" className="section">
        <div className="wrap">
          <div className="section-head">
            <h2>
              Built for one thing: <em>a report worth posting</em>
            </h2>
            <p>No dashboards to learn. Configure, preview, export.</p>
          </div>
          <div className="feature-grid">
            {FEATURES.map((f) => (
              <article key={f.n} className="feature">
                <span className="feature-n">{f.n}</span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-anatomy">
        <div className="wrap">
          <div className="section-head">
            <h2>
              What actually lands <em>in the image</em>
            </h2>
            <p>
              Three building blocks, combined into one story-sized canvas. The same report also
              opens as a{' '}
              <a className="inline-link" href={STATS_URL}>
                full statistics view
              </a>{' '}
              — plays per day, hour and weekday, plus the complete top artists, albums and tracks.
            </p>
          </div>
          <div className="anatomy-grid">
            <figure className="panel">
              <div className="panel-body panel-media">
                <img
                  src="/showcase/mosaic-crop.webp"
                  width="720"
                  height="356"
                  loading="lazy"
                  alt="Crop of a rendered report: a 4×2 mosaic of eight artists, each tile showing the artwork of that artist."
                />
              </div>
              <figcaption>
                <strong>Top artists mosaic</strong>
                <span>Real artwork from your top artists, 2 to 10 of them, laid out to fill the width.</span>
              </figcaption>
            </figure>

            <figure className="panel">
              <div className="panel-body panel-media">
                <img
                  src="/showcase/stats-crop.webp"
                  width="720"
                  height="252"
                  loading="lazy"
                  alt="Crop of a rendered report: 758 scrobbles, 1 day and 20 hours of listening, 327 artists, 466 albums and 609 tracks."
                />
              </div>
              <figcaption>
                <strong>Numbers at a glance</strong>
                <span>Scrobbles, listening time and unique counts, computed from one dataset.</span>
              </figcaption>
            </figure>

            <figure className="panel">
              <div className="panel-body panel-media">
                <img
                  src="/showcase/tag-cloud-crop.webp"
                  width="720"
                  height="194"
                  loading="lazy"
                  alt="Crop of a rendered report: a typographic tag cloud with electronic, hip hop and downtempo in the accent colour."
                />
              </div>
              <figcaption>
                <strong>Tag cloud</strong>
                <span>Tags from your top artists, sized by weight and tinted by the accent.</span>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      <section className="section section-gallery">
        <div className="wrap">
          <div className="section-head">
            <h2>
              Same month, <em>your look</em>
            </h2>
            <p>
              Typefaces, background and accent are yours to pick. These are real renders of the
              same month in three looks.
            </p>
          </div>
          <div className="gallery-grid">
            <figure className="panel">
              <div className="panel-body panel-media">
                <img
                  src="/showcase/hero-report@1x.webp"
                  width="540"
                  height="960"
                  loading="lazy"
                  alt="Rendered report in the default look: Inter on near-black with a cyan accent."
                />
              </div>
              <figcaption>
                <strong>Default</strong>
                <span>Inter, near-black background, cyan accent.</span>
              </figcaption>
            </figure>
            <figure className="panel">
              <div className="panel-body panel-media">
                <img
                  src="/showcase/variant-serif.webp"
                  width="405"
                  height="720"
                  loading="lazy"
                  alt="Rendered report in a serif look: Playfair Display and Lora on warm charcoal with an amber accent."
                />
              </div>
              <figcaption>
                <strong>Display serif · amber</strong>
                <span>Playfair Display and Lora on warm charcoal with an amber accent.</span>
              </figcaption>
            </figure>
            <figure className="panel">
              <div className="panel-body panel-media">
                <img
                  src="/showcase/variant-mono.webp"
                  width="405"
                  height="720"
                  loading="lazy"
                  alt="Rendered report in a monospace look: JetBrains Mono on deep blue with a mint accent."
                />
              </div>
              <figcaption>
                <strong>Monospace · mint accent</strong>
                <span>JetBrains Mono on deep blue with a mint accent.</span>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      <ArtworkDemo />

      <section id="how" className="section">
        <div className="wrap">
          <div className="section-head">
            <h2>
              From scrobbles to story <em>in three steps</em>
            </h2>
            <p>The generator runs on the server; the preview updates as you type.</p>
          </div>
          <ol className="steps">
            {STEPS.map((s) => (
              <li key={s.n}>
                <span className="step-n">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="cta">
            <h2>
              Make this month <em>worth posting</em>.
            </h2>
            <div className="hero-actions">
              <a href={APP_URL} className="btn">
                Create your report
              </a>
              <a className="btn btn-ghost" href="https://github.com/sighmonk/Story.report">
                Star on GitHub
              </a>
            </div>
          </div>
        </div>
      </section>

      <footer className="footer">
        <div className="wrap footer-inner">
          <span className="brand">
            <img
              src="/brand/wordmark.svg"
              alt="Story.report"
              width="300"
              height="44"
              className="brand-wordmark brand-wordmark-small"
            />
          </span>
          <nav aria-label="Footer">
            <a href="https://github.com/sighmonk/Story.report">GitHub</a>
            <a href="https://github.com/sighmonk/Story.report/tree/main/docs">Docs</a>
            <a href="https://github.com/sighmonk/Story.report/blob/main/LICENSE">MIT License</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
            <a href="https://github.com/sighmonk/Story.report/issues/new/choose">
              Report a bug
            </a>
          </nav>
          <p className="footer-note">
            Data comes from ListenBrainz and MusicBrainz, or from the Last.fm API when the
            legacy source is selected. Not affiliated with MetaBrainz, Last.fm or Instagram.
          </p>
        </div>
      </footer>
    </main>
  );
}
