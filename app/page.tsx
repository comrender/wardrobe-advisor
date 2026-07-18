"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  Check,
  CloudSun,
  RotateCcw,
  ScanSearch,
  Sparkles,
  WandSparkles,
} from "lucide-react";

import demoContextJson from "@/data/demo-context.json";
import wardrobeJson from "@/data/wardrobe.json";
import { ContextForm } from "@/components/ContextForm";
import { GarmentDrawer } from "@/components/GarmentDrawer";
import { GarmentUpload } from "@/components/GarmentUpload";
import { OutfitCard } from "@/components/OutfitCard";
import { PreviewPanel } from "@/components/PreviewPanel";
import { WardrobeGrid } from "@/components/WardrobeGrid";
import { normalizeContext } from "@/lib/context";
import type {
  ContextInput,
  FalEvidence,
  Feedback,
  Garment,
  NormalizedContext,
  Outfit,
} from "@/lib/types";

const initialWardrobe = wardrobeJson as unknown as Garment[];
const demoContext = demoContextJson as ContextInput;

const feedbackOptions: Array<{ value: Feedback; label: string }> = [
  { value: "too-warm", label: "Too warm" },
  { value: "too-formal", label: "Too formal" },
  { value: "more-creative", label: "More creative" },
  { value: "doesnt-fit", label: "Doesn’t fit" },
];

export default function Home() {
  const [wardrobe, setWardrobe] = useState<Garment[]>(initialWardrobe);
  const [context, setContext] = useState<ContextInput>(demoContext);
  const [normalized, setNormalized] = useState<NormalizedContext>(() =>
    normalizeContext(demoContext),
  );
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [selectedOutfitId, setSelectedOutfitId] = useState("");
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [loadingRecommendations, setLoadingRecommendations] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedGarment, setSelectedGarment] = useState<Garment | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState("");
  const [previewEvidence, setPreviewEvidence] = useState<FalEvidence | null>(
    null,
  );
  const [previewLoading, setPreviewLoading] = useState(false);
  const [toast, setToast] = useState("");

  const selectedOutfit = useMemo(
    () =>
      outfits.find((outfit) => outfit.id === selectedOutfitId) ||
      outfits[0] ||
      null,
    [outfits, selectedOutfitId],
  );

  const runRecommendations = useCallback(
    async (
      nextWardrobe = wardrobe,
      nextContext = context,
      nextFeedback = feedback,
    ) => {
      setLoadingRecommendations(true);
      setPreviewImageUrl("");
      setPreviewEvidence(null);
      try {
        const response = await fetch("/api/recommend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            wardrobe: nextWardrobe,
            context: nextContext,
            feedback: nextFeedback,
          }),
        });
        const data = (await response.json()) as {
          error?: string;
          context?: NormalizedContext;
          outfits?: Outfit[];
        };
        if (!response.ok || !data.context || !data.outfits) {
          throw new Error(data.error || "Could not build outfits.");
        }
        setNormalized(data.context);
        setOutfits(data.outfits);
        setSelectedOutfitId(data.outfits[0]?.id || "");
      } catch (error) {
        setToast(
          error instanceof Error
            ? error.message
            : "Could not build recommendations.",
        );
      } finally {
        setLoadingRecommendations(false);
      }
    },
    [context, feedback, wardrobe],
  );

  useEffect(() => {
    void runRecommendations(initialWardrobe, demoContext, []);
    // The prepared scenario should load once on first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(""), 3200);
    return () => clearTimeout(timeout);
  }, [toast]);

  const resetDemo = () => {
    setWardrobe(initialWardrobe);
    setContext(demoContext);
    setNormalized(normalizeContext(demoContext));
    setFeedback([]);
    setPreviewImageUrl("");
    setPreviewEvidence(null);
    setSelectedGarment(null);
    void runRecommendations(initialWardrobe, demoContext, []);
    setToast("Demo wardrobe and context restored.");
  };

  const saveGarment = (updated: Garment) => {
    const nextWardrobe = wardrobe.map((garment) =>
      garment.id === updated.id ? updated : garment,
    );
    setWardrobe(nextWardrobe);
    setSelectedGarment(null);
    void runRecommendations(nextWardrobe, context, feedback);
    setToast(`${updated.name} updated.`);
  };

  const addGarment = (garment: Garment) => {
    const nextWardrobe = [garment, ...wardrobe];
    setWardrobe(nextWardrobe);
    void runRecommendations(nextWardrobe, context, feedback);
    setToast(`${garment.name} added. Your wardrobe learned one new piece.`);
  };

  const swapGarment = (outfitId: string, garmentId: string) => {
    const outfit = outfits.find((item) => item.id === outfitId);
    const current = wardrobe.find((garment) => garment.id === garmentId);
    if (!outfit || !current) return;

    const alternative = wardrobe
      .filter(
        (garment) =>
          garment.category === current.category &&
          garment.id !== current.id &&
          !outfit.garmentIds.includes(garment.id) &&
          garment.availability === "available" &&
          garment.fitStatus !== "snug",
      )
      .sort(
        (a, b) =>
          Math.abs(a.formality - current.formality) -
            Math.abs(b.formality - current.formality) ||
          b.breathability - a.breathability,
      )[0];

    if (!alternative) {
      setToast(`No other available ${current.category} to swap in.`);
      return;
    }

    setOutfits((currentOutfits) =>
      currentOutfits.map((item) =>
        item.id === outfitId
          ? {
              ...item,
              id: `${item.id}-swap-${alternative.id}`,
              garmentIds: item.garmentIds.map((id) =>
                id === garmentId ? alternative.id : id,
              ),
              reasons: [
                `${alternative.name} replaces ${current.name}; the rest of the look stays intact.`,
                ...item.reasons.slice(0, 2),
              ],
            }
          : item,
      ),
    );
    setSelectedOutfitId(`${outfit.id}-swap-${alternative.id}`);
    setPreviewImageUrl("");
    setPreviewEvidence(null);
    setToast(`Swapped only ${current.name}.`);
  };

  const applyFeedback = (value: Feedback) => {
    const nextFeedback = feedback.includes(value)
      ? feedback.filter((item) => item !== value)
      : [...feedback, value];
    let nextWardrobe = wardrobe;

    if (value === "doesnt-fit" && !feedback.includes(value) && selectedOutfit) {
      const topId = selectedOutfit.garmentIds.find(
        (id) => wardrobe.find((item) => item.id === id)?.category === "top",
      );
      if (topId) {
        nextWardrobe = wardrobe.map((garment) =>
          garment.id === topId ? { ...garment, fitStatus: "snug" } : garment,
        );
        setWardrobe(nextWardrobe);
      }
    }

    setFeedback(nextFeedback);
    void runRecommendations(nextWardrobe, context, nextFeedback);
  };

  const generatePreview = async () => {
    if (!selectedOutfit) return;
    setPreviewLoading(true);
    try {
      const selectedPieces = selectedOutfit.garmentIds
        .map((id) => wardrobe.find((garment) => garment.id === id))
        .filter(Boolean) as Garment[];
      const previewGarment =
        selectedPieces.find(
          (item) =>
            item.source === "fal" &&
            typeof item.imageUrl === "string" &&
            item.imageUrl.startsWith("http"),
        ) ||
        selectedPieces.find(
          (item) => item.category === "layer" && item.imageUrl?.startsWith("http"),
        ) ||
        selectedPieces.find((item) => item.category === "top");

      const response = await fetch("/api/try-on", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clothingImageUrl: previewGarment?.imageUrl,
        }),
      });
      const data = (await response.json()) as {
        imageUrl?: string;
        evidence?: FalEvidence;
      };
      if (!data.imageUrl || !data.evidence) {
        throw new Error("Preview result was unavailable.");
      }
      setPreviewImageUrl(data.imageUrl);
      setPreviewEvidence(data.evidence);
    } catch (error) {
      setToast(
        error instanceof Error ? error.message : "Could not create preview.",
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  return (
    <main>
      <header className="site-header">
        <a className="brand" href="#top" aria-label="Closet Context home">
          <span className="brand-mark">
            <i />
            <i />
          </span>
          <span>
            <b>Closet</b> Context
          </span>
        </a>
        <nav aria-label="Primary navigation">
          <a href="#wardrobe">Wardrobe</a>
          <a href="#context">Today</a>
          <a href="#recommendations">Looks</a>
        </nav>
        <button className="reset-button" type="button" onClick={resetDemo}>
          <RotateCcw size={14} />
          Reset demo
        </button>
      </header>

      <section className="hero" id="top">
        <div className="hero__copy">
          <p className="hero-kicker">
            <span>fal x Sequoia · Developer Track</span>
            <span className="live-dot">Prototype</span>
          </p>
          <h1>
            The answer is already
            <br />
            <em>in your closet.</em>
          </h1>
          <p className="hero-lede">
            A wardrobe that understands what you own, what fits now, and what
            your actual day requires.
          </p>
          <div className="hero__actions">
            <a className="button button--accent" href="#context">
              Dress for today
              <span aria-hidden="true">↗</span>
            </a>
            <a className="text-link" href="#wardrobe">
              Explore demo wardrobe
              <ArrowDown size={14} />
            </a>
          </div>
        </div>

        <div className="hero__story" aria-label="Product story">
          <div className="story-card story-card--failed">
            <span className="story-step">01 · The catalog</span>
            <ScanSearch size={22} />
            <strong>“Everything is organized.”</strong>
            <p>But it still leaves the decision to you.</p>
          </div>
          <div className="story-connector">
            <span>+</span>
          </div>
          <div className="story-card story-card--failed">
            <span className="story-step">02 · Generic stylist</span>
            <WandSparkles size={22} />
            <strong>“Buy a linen blazer.”</strong>
            <p>Good idea. You just do not own it.</p>
          </div>
          <div className="story-connector story-connector--answer">
            <span>→</span>
          </div>
          <div className="story-card story-card--solution">
            <span className="story-step">03 · Closet Context</span>
            <Sparkles size={22} />
            <strong>What I own + what today needs.</strong>
            <p>Three grounded looks, ready to wear.</p>
          </div>
        </div>

        <div className="hero__proof">
          <span>
            <b>8</b>
            pieces to start
          </span>
          <span>
            <b>&lt;10s</b>
            daily decision
          </span>
          <span>
            <b>1 tap</b>
            to teach fit
          </span>
          <span>
            <b>0</b>
            invented items
          </span>
        </div>
      </section>

      <WardrobeGrid
        garments={wardrobe}
        onAdd={() => setUploadOpen(true)}
        onSelect={setSelectedGarment}
      />

      <ContextForm
        value={context}
        normalized={normalizeContext(context)}
        onChange={setContext}
        onPreset={() => {
          setContext(demoContext);
          setNormalized(normalizeContext(demoContext));
        }}
        onRecommend={() => void runRecommendations()}
        loading={loadingRecommendations}
      />

      <section className="recommendations section-shell" id="recommendations">
        <div className="section-heading">
          <div>
            <p className="eyebrow">03 · Recommendations</p>
            <h2>Only outfits you can actually wear.</h2>
            <p>
              Each score traces back to weather, occasion, color, intent and
              completeness.
            </p>
          </div>
          <span className="engine-badge">
            <Check size={14} />
            Deterministic scoring
          </span>
        </div>

        <div className="recommendation-context">
          <CloudSun size={18} />
          <span>
            <b>{context.temperatureC}°C · {context.condition}</b>
            {context.event}
          </span>
          <span className="recommendation-context__rule">
            {normalized.constraints.indoorLayer
              ? "Indoor layer required"
              : "No layer required"}
          </span>
        </div>

        {loadingRecommendations && !outfits.length ? (
          <div className="outfit-grid" aria-label="Loading recommendations">
            {[0, 1, 2].map((item) => (
              <div className="outfit-skeleton" key={item}>
                <i />
                <i />
                <i />
              </div>
            ))}
          </div>
        ) : outfits.length ? (
          <div className="outfit-grid">
            {outfits.map((outfit) => (
              <OutfitCard
                key={outfit.id}
                outfit={outfit}
                garments={wardrobe}
                active={selectedOutfit?.id === outfit.id}
                onSelect={() => {
                  setSelectedOutfitId(outfit.id);
                  setPreviewImageUrl("");
                  setPreviewEvidence(null);
                }}
                onSwap={(garmentId) => swapGarment(outfit.id, garmentId)}
              />
            ))}
          </div>
        ) : (
          <div className="empty-recommendations">
            No valid outfit yet. Mark at least one top, bottom and pair of shoes
            as available.
          </div>
        )}

        <div className="feedback-row">
          <span>Not quite right?</span>
          {feedbackOptions.map((option) => (
            <button
              type="button"
              key={option.value}
              className={
                feedback.includes(option.value)
                  ? "feedback-chip is-active"
                  : "feedback-chip"
              }
              onClick={() => applyFeedback(option.value)}
            >
              {option.label}
            </button>
          ))}
          <small>One tap reranks the wardrobe.</small>
        </div>
      </section>

      <PreviewPanel
        outfit={selectedOutfit}
        garments={wardrobe}
        imageUrl={previewImageUrl}
        evidence={previewEvidence}
        loading={previewLoading}
        onGenerate={() => void generatePreview()}
      />

      <section className="closing-statement">
        <p className="eyebrow eyebrow--light">Closet Context</p>
        <h2>
          Photograph clothes once.
          <br />
          Use them better every day.
        </h2>
        <a className="button button--accent" href="#top">
          Run the demo again <span aria-hidden="true">↑</span>
        </a>
      </section>

      <footer>
        <span>Built with fal vision + virtual try-on</span>
        <span>User-controlled estimates · No body inference</span>
      </footer>

      <GarmentUpload
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onAdd={addGarment}
      />
      <GarmentDrawer
        garment={selectedGarment}
        onClose={() => setSelectedGarment(null)}
        onSave={saveGarment}
      />
      {toast && <div className="toast">{toast}</div>}
    </main>
  );
}
