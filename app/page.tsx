"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  BrainCircuit,
  Check,
  CloudSun,
  RotateCcw,
  Shirt,
  ShoppingBag,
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
import { selectPreviewGarment } from "@/lib/preview";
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
  const [personImageFile, setPersonImageFile] = useState<File | null>(null);
  const [personImageUrl, setPersonImageUrl] = useState("");
  const [toast, setToast] = useState("");
  const latestContextRef = useRef(context);
  latestContextRef.current = context;

  const selectedOutfit = useMemo(
    () =>
      outfits.find((outfit) => outfit.id === selectedOutfitId) ||
      outfits[0] ||
      null,
    [outfits, selectedOutfitId],
  );
  const previewGarment = useMemo(
    () => selectPreviewGarment(selectedOutfit, wardrobe),
    [selectedOutfit, wardrobe],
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
  const runRecommendationsRef = useRef(runRecommendations);
  useEffect(() => {
    runRecommendationsRef.current = runRecommendations;
  }, [runRecommendations]);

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

  useEffect(
    () => () => {
      if (personImageUrl.startsWith("blob:")) {
        URL.revokeObjectURL(personImageUrl);
      }
    },
    [personImageUrl],
  );

  const applyDetectedWeather = useCallback(
    (weather: Pick<ContextInput, "temperatureC" | "condition">) => {
      const nextContext = { ...latestContextRef.current, ...weather };
      latestContextRef.current = nextContext;
      setContext(nextContext);
      void runRecommendationsRef.current(undefined, nextContext);
    },
    [],
  );

  const resetDemo = () => {
    setWardrobe(initialWardrobe);
    setContext(demoContext);
    setNormalized(normalizeContext(demoContext));
    setFeedback([]);
    setPreviewImageUrl("");
    setPreviewEvidence(null);
    setPersonImageFile(null);
    setPersonImageUrl("");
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
    if (!selectedOutfit || !previewGarment) return;
    setPreviewLoading(true);
    try {
      const body = new FormData();
      body.set("clothingImageUrl", previewGarment.imageUrl || "");
      if (personImageFile) body.set("personImage", personImageFile);
      const response = await fetch("/api/try-on", {
        method: "POST",
        body,
      });
      const data = (await response.json()) as {
        error?: string;
        imageUrl?: string;
        evidence?: FalEvidence;
      };
      if (!response.ok || !data.imageUrl || !data.evidence) {
        throw new Error(data.error || "Preview result was unavailable.");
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

  const selectPersonImage = (file: File) => {
    const supported = ["image/jpeg", "image/png", "image/webp"];
    if (!supported.includes(file.type)) {
      setToast("Choose a JPG, PNG or WebP selfie.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setToast("Choose a selfie smaller than 10 MB.");
      return;
    }
    setPersonImageFile(file);
    setPersonImageUrl(URL.createObjectURL(file));
    setPreviewImageUrl("");
    setPreviewEvidence(null);
    setToast("Selfie ready. Choose Preview when you are happy with the outfit.");
  };

  return (
    <main>
      <header className="site-header">
        <a className="brand" href="#top" aria-label="Wardrobe Advisor home">
          <span className="brand-mark">
            <i />
            <i />
          </span>
          <span>
            <b>Wardrobe</b> Advisor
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
            <span>Your wardrobe, remembered</span>
            <span className="live-dot">Working prototype</span>
          </p>
          <h1>
            “I have nothing
            <br />
            <em>to wear.”</em>
          </h1>
          <p className="hero-lede">
            Sounds familiar? Great clothes disappear into the back of the
            wardrobe. Wardrobe Advisor remembers what you own and helps you
            wear it more.
          </p>
          <div className="hero__actions">
            <a className="button button--accent" href="#context">
              Ask my wardrobe
              <span aria-hidden="true">↗</span>
            </a>
            <a className="text-link" href="#wardrobe">
              See how it works
              <ArrowDown size={14} />
            </a>
          </div>
        </div>

        <div className="hero__story" aria-label="Product story">
          <article className="story-item">
            <span className="story-icon" aria-hidden="true">
              <Shirt size={21} />
            </span>
            <div>
              <span className="story-step">01 · Open your wardrobe</span>
              <strong>“I have nothing to wear.”</strong>
              <p>A full wardrobe can still feel like no choice at all.</p>
            </div>
          </article>
          <article className="story-item">
            <span className="story-icon" aria-hidden="true">
              <ShoppingBag size={21} />
            </span>
            <div>
              <span className="story-step">02 · Buy more</span>
              <strong>You already own something similar.</strong>
              <p>You simply forgot it was there.</p>
            </div>
          </article>
          <article className="story-item story-item--solution">
            <span className="story-icon" aria-hidden="true">
              <BrainCircuit size={21} />
            </span>
            <div>
              <span className="story-step">03 · Wardrobe Advisor</span>
              <strong>Let your wardrobe remember.</strong>
              <p>
                Tracks what you own, suggests what to wear, and flags what may
                be ready to sell.
              </p>
            </div>
          </article>
        </div>

        <div className="hero__proof">
          <span>
            <b>1 photo</b>
            per item
          </span>
          <span>
            <b>0 skills</b>
            needed
          </span>
          <span>
            <b>3 outfits</b>
            for today
          </span>
          <span>
            <b>Only yours</b>
            no invented clothes
          </span>
        </div>
      </section>

      <section
        className="landing-photo"
        aria-label="Photographing a wardrobe item"
      >
        {/* User-supplied workflow photo; its original framing is preserved. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/landing/1_taking_photo.jpg"
          alt="A person photographing a blazer laid on a bed"
          decoding="async"
        />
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
        onWeatherDetected={applyDetectedWeather}
        onPreset={() => {
          setContext(demoContext);
          setNormalized(normalizeContext(demoContext));
        }}
        onRecommend={() => void runRecommendations()}
        onNotice={setToast}
        loading={loadingRecommendations}
      />

      <section className="recommendations section-shell" id="recommendations">
        <div className="section-heading">
          <div>
            <p className="eyebrow">03 · Recommendations</p>
            <h2>Wear what you already own.</h2>
            <p>
              Wardrobe Advisor finds three outfits from clothes that are
              available and right for your day.
            </p>
          </div>
          <span className="engine-badge">
            <Check size={14} />
            Uses only your wardrobe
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
              ? "Indoor layer preferred"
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
        previewGarment={previewGarment}
        imageUrl={previewImageUrl}
        evidence={previewEvidence}
        personImageUrl={personImageUrl}
        personImageName={personImageFile?.name || ""}
        loading={previewLoading}
        onPersonImageSelect={selectPersonImage}
        onGenerate={() => void generatePreview()}
      />

      <section className="future-section section-shell" id="future">
        <div className="section-heading">
          <div>
            <p className="eyebrow">05 · What a full wardrobe unlocks</p>
            <h2>Know what to wear. Know what not to buy.</h2>
            <p>
              Once your wardrobe is in one place, every purchase can start with
              a better question: do I already own something like this?
            </p>
          </div>
        </div>

        <div className="future-grid">
          <article className="future-card">
            <span>01</span>
            <h3>Remember every purchase</h3>
            <p>
              The sale dress from last year is still in your wardrobe—even when
              it is not in your memory.
            </p>
          </article>
          <article className="future-card">
            <span>02</span>
            <h3>Spot repeats before you shop</h3>
            <p>
              See similar colors, cuts and categories before another
              near-duplicate comes home.
            </p>
          </article>
          <article className="future-card">
            <span>03</span>
            <h3>Keep, sell or replace with purpose</h3>
            <p>
              Use wear and fit feedback to decide what earns space and what can
              move on.
            </p>
          </article>
        </div>

        <p className="future-note">
          <b>Today:</b> this prototype catalogs garments and suggests outfits
          for your plans. Duplicate checks, resale advice and shopping guidance
          are the next layer built on the same wardrobe record.
        </p>
      </section>

      <section className="closing-statement">
        <p className="eyebrow eyebrow--light">Wardrobe Advisor</p>
        <h2>
          Remember what you own.
          <br />
          Wear more. Buy less.
        </h2>
        <a className="button button--accent" href="#top">
          Run the demo again <span aria-hidden="true">↑</span>
        </a>
      </section>

      <footer>
        <span>Wardrobe Advisor · Built with fal vision + virtual try-on</span>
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
