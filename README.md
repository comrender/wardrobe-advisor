# Wardrobe Advisor

> **Remember what you own. Wear more. Buy less.**

Wardrobe Advisor is a context-aware wardrobe agent built for the fal x Sequoia
Developer Track. It starts with a small set of clothes the user already wears,
turns weather plus an event into explicit constraints, ranks complete outfits,
and previews the selected direction with fal.ai.

The core product insight is simple: people buy clothes they love, forget what
they own, and often buy something similar again. Wardrobe Advisor remembers the
wardrobe, answers what works for today, and creates the foundation for smarter
keep, sell, and shopping decisions.

## The demo loop

1. Start with an 8–12 piece wardrobe.
2. Upload one garment and review the AI-estimated metadata.
3. Load or edit today’s weather, event, and intent.
4. Inspect the constraints inferred from that context.
5. Compare three ranked outfits made only from available, fit-eligible items.
6. Swap one item or give one-tap feedback without rebuilding the whole closet.
7. Generate one clearly labeled single-garment fal virtual try-on preview, with
   a reliable prepared fallback.

Prepared scenario:

> “I have a client design review at 2 PM. It is 35°C and sunny, but the office
> has strong air conditioning. I will walk for 20 minutes. Make me look creative
> but professional.”

## Why the recommendation is inspectable

Wardrobe Advisor uses AI for perception and visualization, then deterministic code
for combination and ranking.

```mermaid
flowchart LR
  A["Garment photo"] --> B["fal vision"]
  B --> C["Editable garment record"]
  D["Weather + event + intent"] --> E["Explicit constraints"]
  C --> F["Eligibility + combinations"]
  E --> F
  F --> G["Weighted scoring"]
  G --> H["Three explainable outfits"]
  H --> I["fal virtual try-on"]
  I --> J["Live or prepared preview"]
```

The base score is:

```text
30% weather fit
+ 25% occasion fit
+ 20% color compatibility
+ 15% intent fit
+ 10% completeness
```

Hard eligibility rules remove garments that are in laundry, inactive, or marked
snug. A valid outfit contains one top, one bottom, and shoes, plus an optional
light layer when indoor air conditioning is part of the context.

## Friction controls demonstrated

- **Start small:** the UI asks for one simple garment photo and lets the
  wardrobe grow over time.
- **Editable AI metadata:** material, color, warmth, breathability, and formality
  remain user-controlled estimates.
- **Fit and availability:** each garment can be available, in laundry, inactive,
  fitted, snug, loose, or unknown.
- **Swap one item:** replace a single top, bottom, shoe, or layer while
  preserving the rest of the selected outfit.
- **One-tap learning:** “Too warm,” “Too formal,” “More creative,” and
  “Doesn’t fit” immediately change eligibility or ranking.
- **Reliable demo mode:** a prepared wardrobe, context, and visual result work
  without credentials or third-party availability.

## fal.ai touchpoints

All credentials stay server-side.

| Purpose | Endpoint | Contract used |
|---|---|---|
| Garment understanding | `openrouter/router/vision` | `image_urls`, strict JSON prompt, `google/gemini-2.5-flash` |
| Image upload | `fal.storage.upload` | Public URL reused for vision and try-on |
| Static virtual try-on | `fal-ai/image-apps-v2/virtual-try-on` | `person_image_url`, `clothing_image_url`, `preserve_pose` |

The vision output is treated as untrusted text: code fences are removed, a
bounded JSON object is extracted, and the payload is validated with Zod before
it reaches the UI. Missing credentials, malformed model output, non-public image
URLs, timeouts, and model errors all produce an honest prepared result rather
than a broken judging flow.

The paid routes include a best-effort per-IP demo rate limit, and the try-on
route only accepts garment URLs created on fal media storage. The person image
can come from the server-side `DEMO_PERSON_IMAGE_URL` setting or an authorized
PNG inside `data/`. Successful vision and try-on results are cached for six
hours in the server process, so repeated demo actions reuse the same request ID
and output URL without starting another paid inference. For a public production
deployment, also enforce durable rate limits and caching at the
hosting/firewall layer; in-memory state is not shared across every serverless
instance.

Official references:

- [fal vision router](https://fal.ai/models/openrouter/router/vision/api)
- [fal virtual try-on](https://fal.ai/models/fal-ai/image-apps-v2/virtual-try-on/api)
- [fal JavaScript client](https://docs.fal.ai/model-apis/client)

## Run locally

Requirements:

- Node.js 20.19+ or 22.13+
- npm
- A fal.ai key only if live inference is required

```bash
npm install
copy .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

For live calls, set:

```text
FAL_KEY=your_key_here
DEMO_PERSON_IMAGE_URL=https://public.example/person.png
DEMO_PERSON_IMAGE_PATH=data/DEMO_PERSON_IMAGE.png
```

Use either a public, consented full-body `DEMO_PERSON_IMAGE_URL` or keep an
authorized PNG at `data/DEMO_PERSON_IMAGE.png`. When the URL is empty, the
server uploads the local PNG to fal storage on the first live try-on request and
caches its URL for the server process. The local identity image is ignored by
Git. Prepared wardrobe artwork is intentionally local, so live try-on is most
useful with a newly uploaded garment that fal storage has made public.

## Quality checks

```bash
npm test
npm run typecheck
npm run build
npm audit
```

The 13-test recommendation suite covers context normalization, availability and
fit filters, outfit validity, deterministic ordering, feedback reranking, the
three differentiated recommendation labels, and selection of the exact garment
sent to single-garment try-on.

Live garment analysis and virtual try-on were reverified with fresh paid
requests on 2026-07-19. Request IDs, durations, inputs, cache-hit checks, and
results are documented in
[`LIVE_TEST_EVIDENCE.md`](./LIVE_TEST_EVIDENCE.md).

## Verified demo media

![Live fal garment analysis with editable metadata](./public/demo-results/screenshots/02-live-analysis.png)

![Deterministic recommendations](./public/demo-results/screenshots/03-recommendations.png)

![Single-garment fal virtual try-on](./public/demo-results/screenshots/04-live-try-on.png)

A 90-second captioned walkthrough is available at
[`public/demo-results/closet-context-demo.mp4`](./public/demo-results/closet-context-demo.mp4).

## Project structure

```text
app/
  api/analyze-garment/route.ts
  api/recommend/route.ts
  api/try-on/route.ts
  page.tsx
components/
data/
lib/
public/demo-results/
tests/
```

## Responsible framing

- Uploaded clothing is not used to infer body size, health, gender, religion,
  income, brand, price, or owner identity.
- In live mode, garment photos are sent to fal storage and receive a public
  processing URL. The upload UI discloses this before inference. Use
  non-sensitive images; this prototype does not implement deletion or retention
  controls.
- The configured demo person image is also uploaded to fal storage for live
  try-on. Keep it consented and non-sensitive; the local file is ignored by Git.
- Material and comfort attributes are visual estimates and stay editable.
- Fit is stored as garment-level feedback rather than body or weight tracking.
- The virtual try-on is labeled as style visualization, never sizing or physical
  fit prediction.
- The prototype has no authentication or production persistence. Uploaded demo
  state lives in the current browser session.

## Asset provenance

The prepared catalog uses the user-supplied wardrobe photos under
`data/pdp garment/`, excluding the `old` subfolder. Lightweight WebP copies keep
the original room context and imperfect user-shot framing. Code-native garment
illustrations remain available as a fallback for items without a photo. The
prepared preview is an original AI-generated image created for the project on
2026-07-18 and depicts a fictional person. See
[`ASSET_PROVENANCE.md`](./ASSET_PROVENANCE.md).

## Scope and limitations

This hackathon prototype does not implement accounts, a production database,
calendar OAuth, body measurements, sizing prediction, real laundry automation,
or multi-garment video. It is optimized to demonstrate one credible loop in
under two minutes.

The local submission package is complete. Publishing to a public GitHub
repository and production URL remains an external handoff because the repository
name and hosting destination must be chosen by the owner.
