import './landing.css';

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

const TAGS = [
  ['hip hop', 1],
  ['k-pop', 2],
  ['r&b', 3],
  ['dream pop', 4],
  ['shoegaze', 5],
  ['art pop', 6],
  ['jazz', 7],
  ['ambient', 8],
  ['soul', 9],
  ['indie', 10],
];

// Absolute URL of the generator when the landing page is hosted separately
// (Cloudflare Pages). A relative path keeps the single-origin deployment working.
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || '').trim() || '/app';

// /stats lives next to the generator on the app origin, so the same base URL is
// reused: "/app" -> "/stats", "https://app.example.com/app" -> ".../stats".
const STATS_URL = `${APP_URL.replace(/\/+$/, '').replace(/\/app$/, '')}/stats`;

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
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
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

          <div className="hero-art" aria-hidden="true">
            <div className="device">
              <div className="device-screen">
                <div className="mini-head">
                  <span>01 Nov – 30 Nov</span>
                  <span className="mini-user">@yourname</span>
                </div>
                <div className="mini-number">1 595 <span>scrobbles</span></div>
                <div className="mini-stats">
                  <span>343 artists</span>
                  <span>661 albums</span>
                  <span>1025 tracks</span>
                </div>
                <div className="mini-mosaic">
                  {['NW', 'MS', 'G8', 'DJ', 'KM', 'SL', 'AO', 'JR'].map((label, i) => (
                    <span key={label} className={`tile tile-${i + 1}`}>
                      {label}
                    </span>
                  ))}
                </div>
                <div className="mini-item">
                  <span className="mini-label">Top artist</span>
                  <span className="mini-value">NCT WISH</span>
                </div>
                <div className="mini-item">
                  <span className="mini-label">Top album</span>
                  <span className="mini-value">Modal Soul</span>
                </div>
                <div className="mini-item">
                  <span className="mini-label">Top track</span>
                  <span className="mini-value">STORM I</span>
                </div>
                <div className="mini-tags">
                  <span style={{ fontSize: '13px' }}>k-pop</span>
                  <span style={{ fontSize: '17px' }}>hip hop</span>
                  <span style={{ fontSize: '11px' }}>r&amp;b</span>
                  <span style={{ fontSize: '15px' }}>dream pop</span>
                  <span style={{ fontSize: '10px' }}>shoegaze</span>
                  <span style={{ fontSize: '12px' }}>jazz</span>
                </div>
                <div className="mini-foot">Generated by Story.report</div>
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
              <div className="panel-body demo-mosaic">
                {['NW', 'MS', 'G8', 'DJ', 'KM', 'SL', 'AO', 'JR'].map((label, i) => (
                  <span key={label} className={`tile tile-${i + 1}`}>
                    {label}
                  </span>
                ))}
              </div>
              <figcaption>
                <strong>Top artists mosaic</strong>
                <span>A grid of artwork, 2 to 10 artists, laid out to fill the width.</span>
              </figcaption>
            </figure>

            <figure className="panel">
              <div className="panel-body demo-numbers">
                <div>
                  <b>1 595</b>
                  <span>scrobbles</span>
                </div>
                <div>
                  <b>3d 21h</b>
                  <span>listening time</span>
                </div>
                <div>
                  <b>343</b>
                  <span>artists</span>
                </div>
              </div>
              <figcaption>
                <strong>Numbers at a glance</strong>
                <span>Totals, listening time and unique counts, computed from one dataset.</span>
              </figcaption>
            </figure>

            <figure className="panel">
              <div className="panel-body demo-cloud">
                {TAGS.map(([word, level]) => (
                  <span key={word} style={{ fontSize: `${13 + (11 - level) * 2}px` }}>
                    {word}
                  </span>
                ))}
              </div>
              <figcaption>
                <strong>Tag cloud</strong>
                <span>Tags from your top artists, sized by weight and tinted by the accent.</span>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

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
