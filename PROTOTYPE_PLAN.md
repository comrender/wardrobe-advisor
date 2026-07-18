# Closet Context — fal x Sequoia Hackathon Prototype Plan

> **One-line pitch:** Closet Context turns photos of clothes you already own into a searchable wardrobe, then recommends what to wear for today's weather, event, and intent—and previews the selected look on an avatar.

## 1. Scope lock

**Track:** Developer Track  
**Build window:** 5–8 focused hours  
**Primary user:** A person who owns enough clothing to forget items or struggle with daily outfit decisions.  
**Demo promise:** “Give me one minute and I will catalog a garment, ask what to wear for a hot-weather client meeting, receive three explainable outfits using only owned items, and preview the winner.”

### Required MVP

1. Display a wardrobe catalog containing **8–12 prepared garments** across tops, bottoms, layers, and shoes.
2. Upload **one new garment photo**.
3. Use fal-hosted vision to extract a compact garment record:
   - category and subcategory
   - primary color
   - material guess
   - warmth (1–5)
   - breathability (1–5)
   - formality (1–5)
   - season
   - short visual description
4. Let the user enter:
   - location or a prepared weather scenario
   - calendar/event text
   - natural-language intent
5. Convert context into visible constraints, generate valid outfit combinations, and rank the top three.
6. Explain every recommendation with evidence from the wardrobe and context.
7. Generate **one static avatar try-on preview** for the selected top or outer layer through fal.ai.
8. Preserve a reliable “Demo wardrobe / Demo scenario” reset path.

### Explicitly out of scope

- Google/Outlook Calendar OAuth
- authentication, accounts, payments, or production database
- automatic ingestion of an entire physical closet
- body measurement or fit prediction
- laundry tracking, outfit history, packing, shopping, and social sharing
- multi-garment compositing in one inference call
- training, LoRAs, ComfyUI deployment, or a mobile app
- fully autonomous agent behavior

If only **5 hours** are available, ship through item 6 and use a pre-generated try-on result. If **6–7 hours** are available, add live static try-on. Only attempt video after the core demo, README, and screen recording path are stable.

## 2. User flow

```text
Demo wardrobe / upload one item
          ↓
fal storage upload
          ↓
garment analysis → editable structured record
          ↓
weather + event + user intent
          ↓
context normalized into constraints
          ↓
deterministic outfit generation and scoring
          ↓
top 3 outfits + plain-language reasons
          ↓
selected garment + avatar → fal virtual try-on
          ↓
optional image-to-video preview
```

Recommended demo scenario:

> “I have a client design review at 2 PM. It is 35°C and sunny, but the office has strong air conditioning. I will walk for 20 minutes. Make me look creative but professional.”

## 3. Architecture

### Fastest credible stack

- **Next.js + TypeScript + Tailwind CSS**
- One responsive page with four sections: Wardrobe, Context, Recommendations, Preview
- Next.js route handlers for all fal calls; never call fal with a secret from the browser
- Prepared wardrobe in `data/wardrobe.json`
- Browser state or a small JSON-compatible in-memory store for new items
- `@fal-ai/client` for upload and inference
- Optional Open-Meteo call for current weather; always keep a manual/demo fallback
- Deploy to Vercel only after the local demo is stable

### Core design principle

Use AI for **perception and explanation**, but deterministic code for **combination and ranking**. This makes the demo repeatable and technically defensible.

Suggested score:

```text
outfit_score =
  0.30 × weather_fit
  + 0.25 × occasion_fit
  + 0.20 × color_compatibility
  + 0.15 × user_intent_fit
  + 0.10 × completeness
```

Hard filters:

- exactly one top and one bottom (or one dress)
- no heavy layer when heat is the dominant constraint
- formality must be within ±1 of the event target
- use only catalog items marked available

The API should return a score breakdown so the UI can say, for example: “High breathability for 35°C; formality 4/5 for the client meeting; lightweight layer handles strong indoor AC.”

## 4. Data contracts

```ts
type Garment = {
  id: string;
  name: string;
  imageUrl: string;
  category: "top" | "bottom" | "dress" | "layer" | "shoes" | "accessory";
  subcategory: string;
  colors: string[];
  material: string;
  warmth: 1 | 2 | 3 | 4 | 5;
  breathability: 1 | 2 | 3 | 4 | 5;
  formality: 1 | 2 | 3 | 4 | 5;
  seasons: string[];
  description: string;
  available: boolean;
};

type Context = {
  temperatureC: number;
  condition: string;
  event: string;
  intent: string;
  constraints: {
    targetFormality: number;
    heatPriority: number;
    walkingComfort: boolean;
    indoorLayer: boolean;
    styleKeywords: string[];
  };
};

type Outfit = {
  garmentIds: string[];
  totalScore: number;
  scoreBreakdown: Record<string, number>;
  title: string;
  reasons: string[];
  caveat?: string;
};
```

Validate model output before saving it. If parsing fails, present an editable default record instead of blocking the user.

## 5. fal.ai touchpoints

Use the current endpoint IDs below, but run each once in the fal playground before coding because schemas and model availability can change.

### A. Required: garment understanding

**Endpoint:** `openrouter/router/vision`  
**Suggested model:** `google/gemini-2.5-flash`  
**Input:** uploaded garment image URL plus a strict JSON-only prompt  
**Output:** structured garment attributes

Prompt shape:

```text
Analyze the single visible garment. Return JSON only matching:
{category, subcategory, colors[], material, warmth, breathability,
formality, seasons[], description}.
Use integers 1–5. If uncertain, make the safest visual estimate.
Do not infer brand, price, size, or owner traits.
```

### B. Useful: clean catalog image

**Endpoint:** `fal-ai/birefnet/v2`  
**Input:** `image_url`  
**Settings:** `output_format: "png"`, `refine_foreground: true`  
**Output:** transparent-background garment PNG

This is visually impressive but non-blocking. Skip it if integration takes more than 20 minutes.

### C. Required visual payoff: static try-on

**Endpoint:** `fal-ai/image-apps-v2/virtual-try-on`  
**Inputs:** `person_image_url`, `clothing_image_url`, `preserve_pose: true`  
**Output:** person wearing the selected garment

Use a licensed or newly generated full-body avatar image with a simple pose. Treat this as a **visualization**, not a fit guarantee.

### D. Optional: animate the selected preview

Choose one endpoint that is available in the hackathon account and already tested in the playground:

- safer known option: `fal-ai/bytedance/seedance/v1.5/pro/image-to-video`
- faster/current alternative: select an image-to-video “fast” or “mini” endpoint from the fal model gallery

Submit through the fal queue, show a pending state, and cache the successful result. Generate only one short clip. Never make live video generation necessary for the judging demo.

### fal integration rules

- Keep `FAL_KEY` server-side in `.env.local`.
- Add `.env.example` containing `FAL_KEY=`.
- Upload browser files with `fal.storage.upload`, then pass returned URLs to endpoints.
- Use `fal.subscribe` for short image jobs.
- Use queue submission/status/result for video or any slow job.
- Store `requestId`, endpoint ID, duration, and output URL for demo evidence.
- Add timeouts, friendly errors, and a “Use prepared result” fallback.

Official references:

- [fal vision router](https://fal.ai/models/openrouter/router/vision/api)
- [BiRefNet v2](https://fal.ai/docs/model-api-reference/image-generation-api/birefnet)
- [fal virtual try-on](https://fal.ai/models/fal-ai/image-apps-v2/virtual-try-on/api)
- [fal asynchronous inference](https://fal.ai/docs/documentation/model-apis/inference/queue)

## 6. Repository structure

```text
closet-context/
├─ app/
│  ├─ api/
│  │  ├─ analyze-garment/route.ts
│  │  ├─ recommend/route.ts
│  │  ├─ try-on/route.ts
│  │  └─ animate/route.ts          # stretch
│  ├─ page.tsx
│  └─ layout.tsx
├─ components/
│  ├─ WardrobeGrid.tsx
│  ├─ GarmentUpload.tsx
│  ├─ ContextForm.tsx
│  ├─ ConstraintChips.tsx
│  ├─ OutfitCard.tsx
│  └─ PreviewPanel.tsx
├─ data/
│  ├─ wardrobe.json
│  └─ demo-context.json
├─ lib/
│  ├─ fal.ts
│  ├─ schemas.ts
│  ├─ context.ts
│  ├─ combinations.ts
│  └─ scoring.ts
├─ public/
│  ├─ garments/
│  ├─ avatar/
│  └─ demo-results/
├─ .env.example
├─ .gitignore
├─ README.md
└─ package.json
```

Do not create `animate/route.ts` until the static flow is complete.

## 7. 5–8 hour build schedule

| Time | Work | Definition of done |
|---|---|---|
| 0:00–0:30 | Bootstrap repo, install dependencies, add env handling, prepare 8–12 owned/synthetic garment assets | App starts; no secrets tracked |
| 0:30–1:30 | Build one-page shell and wardrobe grid from JSON | Catalog looks presentable on laptop and mobile |
| 1:30–2:20 | Add upload, fal storage, vision analysis, schema validation, editable metadata | One photo becomes a saved garment card |
| 2:20–3:20 | Implement context form, demo weather, event/intent normalization | Context becomes visible constraint chips |
| 3:20–4:20 | Implement combination rules, scoring, top-three cards, explanations | Same input gives sensible, repeatable results |
| 4:20–5:10 | Integrate static fal virtual try-on and prepared fallback | One selected look produces or loads a preview |
| 5:10–6:00 | Error/loading states, reset demo, mobile polish, cache successful outputs | Complete demo works twice without manual repair |
| 6:00–6:45 | README, architecture diagram, screenshots, license/data disclosure | Public repo is understandable without narration |
| 6:45–7:30 | Record 90–150 second demo and prepare submission copy | Watchable final video exists |
| 7:30–8:00 | Optional animation **or** deployment fixes; never both | Stretch ships only if submission is already safe |

### Kill switches

- At **2:20**, if image analysis is unstable, use editable metadata and continue.
- At **4:20**, if recommendation quality is weak, reduce the wardrobe to 8 curated items.
- At **5:10**, if try-on is unstable, use a recorded/pre-generated result with the live request ID visible.
- At **6:00**, stop feature work. Documentation, recording, and submission take priority.

## 8. Demo script (90–150 seconds)

**0:00–0:12 — Problem**

> “Most wardrobe apps store pictures. They still do not answer the daily question: what should I wear for what is actually happening today?”

**0:12–0:30 — Catalog**

Show the 8–12 item closet. Upload one garment photo. Show the generated structured card, especially breathability, warmth, and formality.

**0:30–0:50 — Context**

Load the prepared scenario: 35°C, sunny, client design review, 20-minute walk, cold office, “creative but professional.” Show the system converting it into constraint chips.

**0:50–1:15 — Recommendations**

Reveal three outfits. Open the highest-ranked option and point to its score breakdown. Emphasize that every item is already owned and every reason maps to a garment attribute or context constraint.

**1:15–1:35 — fal visual payoff**

Select the top/outer layer and generate the avatar try-on—or show the cached successful result while displaying the endpoint and request ID.

**1:35–1:50 — Technical credibility**

Show the small architecture graphic:

> “fal vision structures the wardrobe, deterministic scoring keeps recommendations reliable, and fal try-on turns the decision into a visual preview.”

**1:50–2:00 — Impact**

> “Photograph clothes once; make better use of what you already own every day.”

If animation is ready, finish with 3–5 seconds of the avatar walking. Do not wait for live video generation during the recording.

## 9. Judging alignment

Based on the supplied event details for the Developer Track:

| Criterion | Weight | Evidence in the submission |
|---|---:|---|
| Technical execution | 35% | Multimodal garment extraction, typed schema validation, deterministic outfit generation, score breakdown, server-side fal integration, queue/fallback handling |
| Creativity | 25% | Treating a wardrobe as context-aware decision infrastructure rather than a static catalog or generic chatbot |
| User value | 25% | Reduces wardrobe blindness and decision fatigue while encouraging use of already-owned garments |
| Demo | 15% | Clear upload → context → three recommendations → visual preview transformation in under two minutes |

In the README, explicitly separate **what the model perceives**, **what rules enforce**, and **what the UI explains**. That distinction is the technical story.

## 10. Risk controls

### Build and demo risks

- **Model latency/failure:** Cache one successful output per demo step and include a prepared-result button.
- **Poor garment metadata:** Make fields editable; validate JSON; use low temperature.
- **Nonsensical outfits:** Curate a small wardrobe and use hard compatibility filters before scoring.
- **Weather outage:** Manual temperature/condition inputs plus a “35°C demo” preset.
- **Try-on limitation:** Preview one upper-body garment only; label it as visualization, not fit prediction.
- **Video consumes time/credits:** One clip maximum, generated after the core submission assets.
- **Deployment failure:** Record from localhost; a hosted URL is useful but not worth jeopardizing submission.

### NDA, IP, and hackathon eligibility

- Use only personal/new code, public documentation, personal or synthetic garment assets, and a fictional/licensed avatar.
- Do not use employer repositories, prompts, taxonomies, datasets, customers, briefs, roadmaps, accounts, equipment, or working time.
- Create a new repository during the official hacking period and keep commit timestamps.
- Do not reuse code or assets from the earlier AI Influencer prototype unless organizers explicitly approve it in writing.
- Add an asset provenance note to the README.
- Before publishing, search the repository and Git history for API keys, employer names, internal URLs, and confidential material.
- If employment IP-assignment terms are broad or directly overlap this project, obtain qualified legal review; this plan is not legal advice.

### Privacy and responsible framing

- Do not infer body size, health, religion, income, gender, or sensitive identity from clothing.
- Do not claim physical fit, sizing accuracy, or guaranteed weather safety.
- Explain that material and comfort values are visual estimates the user can edit.
- Delete or avoid retaining uploaded personal images beyond the demo requirement.

## 11. Submission checklist

### Product

- [ ] Fresh project/repository created within the permitted hackathon period
- [ ] Demo wardrobe loads without an API call
- [ ] One real upload-to-analysis path works
- [ ] Context preset works without weather/calendar integrations
- [ ] Three recommendations are valid and explainable
- [ ] Static try-on works or has an honest cached fallback
- [ ] Loading, error, retry, and reset states work
- [ ] `FAL_KEY` is server-side and absent from Git/history

### Public repository

- [ ] Public GitHub repository
- [ ] README: problem, user, solution, setup, architecture, fal endpoints, limitations
- [ ] `.env.example`, `.gitignore`, license, and asset provenance
- [ ] Setup works from a clean clone
- [ ] Screenshots/GIF and example input/output included
- [ ] Repository link tested in an incognito window

### Demo and submission

- [ ] Final 90–150 second demo video with readable UI and voiceover/captions
- [ ] One-sentence pitch and short project description
- [ ] Explicit list of fal endpoints used
- [ ] Technical-execution paragraph and user-value paragraph
- [ ] Public repo URL and, if stable, live app URL
- [ ] fal request/session evidence retained where required
- [ ] Team member names and roles correct
- [ ] Confirm the submission portal deadline and timezone directly before recording
- [ ] Re-read the current official rules for any changed repo, log, asset, or video requirements
- [ ] Submit early enough to reopen and verify every link

## 12. Stretch goals, in order

1. **3–5 second avatar animation** from the successful try-on image.
2. Real weather lookup with manual fallback.
3. “Too warm / too formal / more expressive” feedback that changes weights and reranks.
4. Duplicate-item warning during cataloging.
5. Background removal for cleaner wardrobe cards.
6. Outfit history and underused-item rotation.
7. Calendar OAuth.

Only stretch goal 1 belongs in the 5–8 hour build unless the core finishes early.

## 13. Final build decision

The submission is complete when this sentence is true:

> “From a small catalog of owned garments, the app converts a hot-weather professional event into explicit constraints, ranks three valid outfits with inspectable scores, and produces one fal-powered try-on preview.”

Anything that does not strengthen that sentence should wait until after submission.
