# Wardrobe Advisor

[Open the live app](https://wardrobe-advisor.alex-310.workers.dev)

Choose an outfit from clothes you own for the weather, your plans and how you want to feel. The personal demo follows Maya's client meeting, a 20-minute walk in 35°C heat and a cold office.

Built by [Alexander Tujicov](https://alexandertujicov.com/) as a consumer-level experiment. The illustrated [Wardrobe Advisor case study](https://alexandertujicov.com/case-studies/wardrobe-advisor/) follows the experience from a phone photo of a garment and a person through the app's recommendation to an AI-generated outfit preview. A reviewer can check how the suggestion relates to the wardrobe, weather and stated plan. This prototype is a styling and visualization experiment, not a professional sizing or business solution.

## Using the app

Start from the example wardrobe, add a garment photo, or edit a piece's estimated tags. Outfit cards explain weather, occasion and comfort using the selected pieces. Maya's blazer draft lets you correct a particular item and keep the rest of the outfit. The weather control supports a prepared example and live weather. Calendar plans are entered in the app.

The closet is stored in this browser. A new device or browser profile starts with the example. Fit and availability describe individual garments. Context and styling feedback guide a particular day's search.

## Run locally

Use Node 22.13 or later in the 22.x series and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Garment editing, outfit ranking and the prepared visualization work without credentials. For live photo analysis, set a personal FAL_KEY in the ignored .env.local file. On the Worker, live try-on uses an uploaded portrait or the bundled fictional model. A consented DEMO_PERSON_IMAGE_URL overrides the bundled model. Live try-on uses Nano Banana 3 Edit via fal to dress the person in the selected recommendation’s top, bottom, shoes and optional layer. Upload a full-body photo for the clearest head-to-toe comparison. The model returns a 2K JPEG with automatic aspect ratio. The generic prepared illustration is labeled separately.

## Cloudflare Worker

The deployment runs the recommendation, weather, analysis and preview APIs on a Worker. Cloudflare Static Assets serves the pre-rendered Next.js home page, public photos and browser bundle. The Worker uses the same application handlers as local Next.js. Only the generated frontend assets are published as files.

```sh
npm run build:worker
npx wrangler dev
```

For deployment, log into the intended personal Cloudflare account with Wrangler and run `npm run deploy`. The Wrangler configuration provisions the quota Durable Object and a workers.dev address. Configure FAL_KEY as an encrypted Worker secret with `npx wrangler secret put FAL_KEY`. Keep it out of the Wrangler configuration, frontend and Git.

Public live inference requires the opt-in variable FAL_LIVE_ENABLED, the key and the quota binding. The initial shared limits are eight reservations per UTC day and sixty per UTC month. These are limits on reserved operations. Monetary charges follow provider pricing. Successful requests can reuse cached results, and ambiguous failures consume their reservation. Local Next.js development uses a separate local guard. Weather requests send the requested coordinates to Open-Meteo. Live garment and selfie requests upload photos to fal for processing. Use only personal or authorized photos. Resetting a local wardrobe clears browser data and does not delete provider-hosted media.

## Verify

```sh
npm test
npm run typecheck
npm run lint
npm audit
npm run build:worker
npx playwright install chromium
node scripts/check-responsive.mjs https://YOUR-WORKER.workers.dev
```

The responsive smoke test exercises the rendered app, checks for horizontal overflow at four widths and verifies keyboard dismissal, focus restoration, the blazer correction, garment-specific laundry, refresh persistence and undo. The tests directory covers recommendation semantics and server behavior. The July demo recording and LIVE_TEST_EVIDENCE.md document the original hackathon build.
