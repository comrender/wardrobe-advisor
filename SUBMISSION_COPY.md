# Submission copy

## One-line pitch

Closet Context turns the clothes you already own into context-aware,
explainable outfits for your actual day—then previews the selected direction
with fal.ai.

## Short description

People do not need another static digital closet or a generic stylist that
recommends products they do not own. Closet Context starts with eight frequently
worn garments, uses fal vision to extract editable wardrobe attributes, converts
weather plus calendar context and user intent into explicit constraints, and
deterministically ranks three complete outfits using only available,
fit-eligible items. Users can swap one garment, mark laundry or fit changes, and
rerank with one-tap feedback. fal virtual try-on provides the visual payoff,
while a clearly labeled prepared result protects the live demo from latency or
missing public image URLs.

## Technical execution

- Server-only fal credentials and public-image upload through `fal.storage`
- Multimodal garment extraction with strict prompting and Zod validation
- Deterministic outfit enumeration, hard eligibility rules, and weighted scores
- Evidence-based reasons and inspectable score breakdowns
- Fit, laundry, inactive, swap, and feedback states that directly affect ranking
- Timeouts, malformed-output recovery, honest live/prepared request evidence,
  retained output links, and bounded successful-result caches
- Responsive Next.js/TypeScript interface with 13 recommendation-engine and
  preview-selection tests

## User value

Closet setup and maintenance are the main reasons digital wardrobes fail. Closet
Context provides value from eight items, grows through normal use, and asks for
only one-tap corrections. It respects body changes by tracking garment-level fit
instead of weight, prevents unavailable clothes from appearing, and helps people
make better use of what they already own.

## fal.ai endpoints

- `openrouter/router/vision`
- `fal-ai/image-apps-v2/virtual-try-on`
- `fal.storage.upload`

## Honest limitations

This prototype is not a sizing predictor, full-body multi-garment compositor, or
production wardrobe database. Calendar and weather are represented by an
editable prepared scenario. Live try-on applies one selected top or light layer
to a configured demo person; otherwise the UI displays a clearly labeled
prepared result.
