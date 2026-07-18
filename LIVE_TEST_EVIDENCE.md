# Live fal test evidence

Verified locally on 2026-07-19 with the server-side key in `.env`. No API key,
public storage URL, or person-image URL is recorded in this file.

## Fresh paid reverification after product-gap fixes

The development server was fully restarted after the production build so both
in-memory result caches were empty.

### Garment understanding

- **Endpoint:** `openrouter/router/vision`
- **Model:** `google/gemini-2.5-flash`
- **Input:** `data/demo-garments/ivory-linen-camp-shirt.png`
- **Request ID:** `019f7740-d17c-75b0-a4ba-2898abdc0eea`
- **Observed duration:** 6.5 seconds
- **Result:** Passed, fresh paid inference

Returned attributes:

- category: top
- subtype: short sleeve button-up shirt
- color: cream
- material estimate: linen blend
- seasons: spring, summer
- description: cream short-sleeve camp-collar shirt with visible texture
- breathability: 4/5
- warmth: 2/5
- formality: 2/5

Every returned field was visible and editable in the upload dialog. Repeating
the same upload returned the same request ID in 0.0 seconds with the
`Cached fal` label and did not start another paid inference.

### Virtual try-on

- **Endpoint:** `fal-ai/image-apps-v2/virtual-try-on`
- **Request ID:** `019f7741-a786-7952-9ddf-82d71f8bfd30`
- **Observed duration:** 39.5 seconds
- **Result:** Passed, fresh paid inference

The output preserved the supplied person and front-facing pose, retained the
original jeans, and applied a coherent cream camp-collar shirt with short
sleeves and a button front. The shirt length changed slightly, which is an
expected visualization limitation and is not presented as fit accuracy.

Repeating Generate returned the same request ID and image in 0.0 seconds with a
`Cached live result` label, retained output link, and explicit note that no new
paid inference started.

### Gap-fix checks

- Air-conditioning context is shown as `Indoor layer preferred`, matching the
  optional-layer scoring behavior.
- The preview names the exact garment being sent to fal.
- The UI explicitly says that only one top or light layer is applied.
- Seasons and description are editable during upload and after saving.
- Output URLs are retained in live evidence without being committed here.
- Four verified screenshots and a 90-second captioned walkthrough were created
  under `public/demo-results/`.

## Earlier integration run

## Garment understanding

- **Endpoint:** `openrouter/router/vision`
- **Model:** `google/gemini-2.5-flash`
- **Input:** `data/demo-garments/ivory-linen-camp-shirt.png`
- **Request ID:** `019f7721-51ed-7a42-9d43-7133780e2420`
- **Observed duration:** 7.1 seconds
- **Result:** Passed

Returned editable attributes:

- category: top
- subtype: short sleeve button-up shirt
- color: cream
- material estimate: linen blend
- breathability: 4/5
- warmth: 2/5
- formality: 2/5

The garment was saved to the browser wardrobe with its fal-hosted image URL and
used by the deterministic recommendation engine.

## Virtual try-on

- **Endpoint:** `fal-ai/image-apps-v2/virtual-try-on`
- **Person input:** local, Git-ignored `data/DEMO_PERSON_IMAGE.png`, uploaded
  server-side to fal storage on first use
- **Garment input:** the fal-hosted garment URL returned by the live analysis
  upload
- **Request ID:** `019f7724-d860-7f23-b86c-eb4b107bc413`
- **Observed duration:** 31.3 seconds
- **Result:** Passed

The returned preview was a remote fal media image and visibly preserved the
front-facing pose while replacing the original top with the generated ivory
camp-collar shirt. The UI displayed the endpoint, request ID, duration, and
“style visualization—not sizing prediction” disclaimer.

## Recovery-path check

Before the live-garment selection fix, the preview correctly returned the
prepared fallback because the selected local layer had no public image URL. The
UI labeled that output as a reliable fallback. The selector now prioritizes a
fal-hosted garment within the chosen outfit, which made the next live request
succeed.
