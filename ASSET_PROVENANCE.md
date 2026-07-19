# Asset provenance

## Prepared visual result

- **File:** `public/demo-results/creative-professional-preview.png`
- **Created:** 2026-07-18
- **Method:** OpenAI built-in image generation
- **Purpose:** Reliable virtual try-on fallback and demo visualization
- **Subject:** Fictional adult model
- **Third-party references:** None

Prompt:

> Create a polished editorial full-body fashion photograph of one fictional
> adult model wearing a breathable ivory camp-collar shirt, wide-leg navy
> tailored trousers, minimalist dark loafers, and carrying a very lightweight
> sage overshirt over one arm. The styling should read creative-professional and
> appropriate for a hot 35°C client meeting with a cold office. Use a warm
> off-white seamless studio, soft directional daylight, realistic anatomy and
> clothing construction. No logos, text, watermark, extra people, or cropped
> head or feet. Do not imply sizing or exact fit prediction.

## Wardrobe photos and fallback artwork

- **Source:** User-supplied files in `data/pdp garment/`
- **Files used:** The 11 top-level garment and shoe photos only
- **Excluded:** Every file under `data/pdp garment/old/`
- **Web copies:** `public/wardrobe-photos/*.webp`
- **Preparation:** WebP compression only; original composition, room context,
  lighting, and imperfect user-shot framing are preserved
- **Purpose:** Prepared wardrobe cards, outfit thumbnails, and garment details

`components/GarmentArtwork.tsx` retains the original code-native SVG artwork as
a fallback for any new garment record that does not have a photo.

## Landing workflow photo

- **Source:** User-supplied
  `data/pdp garment/landing/1_taking_photo.jpg`
- **Web copy:** `public/landing/1_taking_photo.jpg`
- **Preparation:** Direct copy; no crop, retouching, or recomposition
- **Purpose:** Full-width transition from the product story to the prepared
  wardrobe

## Live test garment

- **File:** `data/demo-garments/ivory-linen-camp-shirt.png`
- **Created:** 2026-07-19
- **Method:** OpenAI built-in image generation
- **Purpose:** Live fal garment analysis and virtual try-on testing
- **Third-party references:** None

Prompt:

> Create a photorealistic catalog product image of one ivory linen-blend
> short-sleeve camp-collar shirt, front-facing and fully visible, laid perfectly
> flat on a clean warm-gray studio background. Show realistic linen weave,
> subtle buttons, straight hem, soft even lighting, and generous padding. Exactly
> one garment; no person, mannequin, hanger, accessories, packaging, logo, text,
> label, watermark, or cropping.

## Demo screenshots and walkthrough

The screenshots under `public/demo-results/screenshots/` were captured directly
from this local application after the fresh paid fal verification on
2026-07-19. `public/demo-results/closet-context-demo.mp4` is a 90-second
captioned slideshow assembled from those screenshots. No third-party footage or
audio is included.

## Event reference

`data/Details _ fal x Sequoia 72-Hour Video Hackathon.pdf` is retained locally
only as the supplied event-details reference. It is ignored by Git and is not
served by the application.
