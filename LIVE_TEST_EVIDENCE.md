# Live fal test evidence

Verified locally on 2026-07-19 with the server-side key in `.env`. No API key,
public storage URL, or person-image URL is recorded in this file.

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

