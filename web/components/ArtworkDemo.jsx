'use client';

import { useState } from 'react';

import { DEMO_LOOKS } from '../lib/showcase-demo';

function DemoCard({ look }) {
  const [active, setActive] = useState(0);

  return (
    <article className="demo-card">
      <div className="demo-frame">
        {look.variants.map((variant, index) => (
          <img
            key={variant.id}
            className={`demo-shot${index === active ? ' is-active' : ''}`}
            src={variant.image}
            alt={index === active ? variant.alt : ''}
            aria-hidden={index === active ? undefined : 'true'}
            width="320"
            height="569"
            loading="lazy"
          />
        ))}
      </div>

      <div>
        <h3>{look.title}</h3>
        <p>{look.description}</p>
      </div>

      <div className="demo-swatches" role="group" aria-label={`Accent variants for ${look.title}`}>
        {look.variants.map((variant, index) => (
          <button
            key={variant.id}
            type="button"
            className={`demo-swatch${index === active ? ' is-active' : ''}`}
            aria-pressed={index === active}
            onClick={() => setActive(index)}
          >
            <img src={variant.swatch} alt="" width="48" height="48" loading="lazy" />
            <span className="sr-only">
              {`${variant.accentLabel} accent from ${variant.artist}’s ${variant.album}`}
            </span>
          </button>
        ))}
      </div>
    </article>
  );
}

/**
 * Interactive landing demo for the "colour pulled from artwork" feature.
 *
 * The renders are pre-generated WebP files (see scripts/showcase/build.mjs), so
 * changing a swatch only cross-fades stacked images: no canvas, no client-side
 * rendering and no extra dependency. Under `prefers-reduced-motion` the swap is
 * instant.
 */
export default function ArtworkDemo() {
  return (
    <section id="colour-demo" className="section">
      <div className="wrap">
        <div className="section-head">
          <h2>
            Pick an album, <em>watch the report re-tint</em>
          </h2>
          <p>
            The accent is pulled from the album you played most. Choose another album and the
            background and accent follow it — the same report, one real month per card below.
          </p>
        </div>
        <div className="demo-grid">
          {DEMO_LOOKS.map((look) => (
            <DemoCard key={look.id} look={look} />
          ))}
        </div>
        <p className="demo-note">
          Real listening data, shown under the neutral <code>mixtape.fm</code> alias; every
          palette on a swatch is extracted from that album’s cover.
        </p>
      </div>
    </section>
  );
}
