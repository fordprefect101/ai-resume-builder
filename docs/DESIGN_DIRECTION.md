# Design direction: "precision instrument" (chosen 2026-12-09)

Parth picked direction B after the first redesign was called AI slop.

## Direction

Resume Builder looks and moves like a well-made instrument: monochrome hardware,
numbered modules, thin line pictograms, keys that press, one signal colour.
Reference: [Teenage Engineering](https://teenage.engineering/) (greyscale chassis,
numbered tiles, line pictograms, tiny labels, objects that feel physical). Our own
judgement where noted: warmth for freshers comes from plain words and motion, not colour.

## Foundations

- **Type:** Instrument Sans (400/500, headings light-ish and large, tight tracking),
  IBM Plex Mono (labels, numbers, counters, keys). Fallbacks: system-ui / ui-monospace.
  Lowercase wordmark: `resume builder`.
- **Colour (light):** canvas `#E4E4E1`, module `#EEEEEB`, raised `#F8F8F6`, ink `#111111`,
  muted `#6B6B67`, line `#CDCDC8`, signal `#FF5A1F` (the only colour: active, checked,
  focus, live). Error `#D92D20` only for errors. No green/blue.
- **Colour (dark):** canvas `#0A0A0A`, module `#141414`, raised `#1D1D1D`, ink `#ECECE8`,
  muted `#8C8C87`, line `#2A2A2A`, signal `#FF6A2B`.
- The resume page itself stays white paper in both modes.
- **Space:** 4px grid (4, 8, 12, 16, 24, 32, 48, 64). Modules sit in a tight grid with
  4-6px gaps, like tiles on a panel.
- **Shape:** 4px radius on modules and keys, 1px lines, no pill shapes.
- **Depth:** physical, not floating: modules have a 1px top highlight and a short
  bottom shadow (embossed); keys go down 1px and lose their shadow when pressed.
  No large soft drop shadows, no glows, no gradients.

## Layout and components

- **Numbered modules:** every panel has a mono number in its corner (01, 02...) and a
  one-word lowercase label. Steps and sections are tiles, not cards.
- **Pictograms:** circle (import), triangle (shape), square (check), half-circle (send),
  drawn as 1.25px line art; the same four marks are the product's identity everywhere.
- **Keys (buttons):** rectangular, mono or sans label; primary = ink key with light
  label; secondary = raised key; signal LED dot for live state (saved, checking).
- **Readouts:** numbers as segmented displays: strength = 10-segment bar meter with a
  rolling digit counter; page count, version, word counts in mono.
- **Landing:** top row of nav modules with pictogram + small sub-links; hero = the
  resume as an object on the panel plus the 4 step tiles; no centred hero, no
  three-card row, no testimonials or invented stats.
- **Sign in:** one module on the panel, keys for Google and email.
- **Editor:** a control surface: top strip of keys (tabs are a 3-way switch with a
  sliding knob), left column of numbered modules (01 strength meter, 02 on this page),
  paper in the middle, a ⌘K command strip like a terminal line, AI keys in the account
  module.

## Motion

Mechanical and precise: snap easing `cubic-bezier(.2,0,0,1)`, 120-260 ms. Digits roll,
segments light one by one, knobs slide, keys press, LEDs blink once on save, tiles
slide in on a stagger. Everything off under `prefers-reduced-motion`.

## Avoid

Glows, gradients, pill badges, blue accents, green success colour, emoji, big rounded
cards with soft shadows, three equal marketing cards, centred hero, stock or cartoon
illustrations, fake numbers or testimonials, more than one accent colour, serif type.
