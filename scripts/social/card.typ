// Open Graph card for story.report (1200×630).
//
// Rendered by `node scripts/build-social-assets.mjs` with the bundled Typst
// binary, the same one the report uses, so no image library is needed:
//   typst compile --ppi 72 scripts/social/card.typ web/public/opengraph-image.png
//
// The report crop is the committed fictional showcase render, never a visitor's
// listening history. Keep the card under 300 KB — WhatsApp and some crawlers
// drop heavy previews (the build script enforces it).
#set page(width: 1200pt, height: 630pt, margin: 0pt, fill: rgb("#0f0f0f"))
#set text(font: ("Segoe UI", "Lato"), fill: rgb("#f4f1ea"))

#place(top + left, dx: 812pt, dy: 75pt)[
  #box(width: 310pt, height: 480pt, radius: 20pt, clip: true)[
    #image("../../web/public/showcase/hero-report@2x.webp", width: 310pt)
  ]
]

#place(top + left, dx: 80pt, dy: 110pt)[
  #image("../../web/public/brand/wordmark.svg", width: 360pt)
]

#place(top + left, dx: 80pt, dy: 208pt)[
  #rect(width: 56pt, height: 5pt, fill: rgb("#00d9ff"))
]

#place(top + left, dx: 80pt, dy: 244pt)[
  #block(width: 650pt)[
    #text(size: 42pt, weight: "semibold")[Your month in music, ready for your story.]
  ]
]

#place(top + left, dx: 80pt, dy: 386pt)[
  #block(width: 620pt)[
    #text(size: 22pt, fill: rgb("#bdb7ab"))[
      Top artists, albums, tracks and tags from ListenBrainz or Last.fm,
      composed into one 1080×1920 image you can post in seconds.
    ]
  ]
]

#place(top + left, dx: 80pt, dy: 520pt)[
  #text(size: 19pt, fill: rgb("#8a8a8a"))[story.report · free and open source]
]
