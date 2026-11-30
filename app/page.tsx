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
import mayaDemoJson from "@/data/maya-demo.json";
import wardrobeJson from "@/data/wardrobe.json";
import { ContextForm } from "@/components/ContextForm";
import { GarmentDrawer } from "@/components/GarmentDrawer";
import { GarmentUpload } from "@/components/GarmentUpload";
import { OutfitCard } from "@/components/OutfitCard";
import { PreviewPanel } from "@/components/PreviewPanel";
import { WardrobeGrid } from "@/components/WardrobeGrid";
import { contextWithFeedback, normalizeContext } from "@/lib/context";
import { buildScoredDraftOutfit, replaceOutfitGarment } from "@/lib/scoring";
import { selectPreviewOutfitGarments } from "@/lib/preview";
import {
  clearWardrobeState,
  loadWardrobeState,
  saveWardrobeState,
} from "@/lib/browser-state";
import { clearLocalImages, loadLocalImage, loadLocalImageBlob } from "@/lib/local-images";
import type {
  ContextInput,
  FalEvidence,
  Feedback,
  Garment,
  NormalizedContext,
  Outfit,
} from "@/lib/types";

const demoGarmentIds = new Set(mayaDemoJson.wardrobeIds);
const initialWardrobe = (wardrobeJson as unknown as Garment[]).filter((garment) =>
  demoGarmentIds.has(garment.id),
);
const demoContext = demoContextJson as ContextInput;

const feedbackOptions: Array<{ value: Feedback; label: string }> = [
  { value: "too-warm", label: "Too warm" },
  { value: "too-formal", label: "Too formal" },
  { value: "more-creative", label: "More creative" },
];

type UndoSnapshot = {
  wardrobe: Garment[];
  message: string;
  createdAt: number;
};

export default function Home() {
  const [wardrobe, setWardrobe] = useState<Garment[]>(initialWardrobe);
  const [context, setContext] = useState<ContextInput>(demoContext);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [recommendedContext, setRecommendedContext] = useState<ContextInput | null>(null);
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
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const [mayaCorrectionApplied, setMayaCorrectionApplied] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const latestContextRef = useRef(context);
  const recommendationRequestRef = useRef(0);
  const previewRequestRef = useRef(0);
  const storageFailureReportedRef = useRef(false);
  const wardrobeRef = useRef(wardrobe);
  latestContextRef.current = context;
  wardrobeRef.current = wardrobe;
  const normalized = useMemo(() => contextWithFeedback(normalizeContext(context), feedback), [context, feedback]);
  const shownContext = recommendedContext ?? context;
  const mayaStartingOutfit = useMemo(
    () =>
      buildScoredDraftOutfit(
        wardrobe,
        mayaDemoJson.draftGarmentIds,
        context,
      ),
    [context, wardrobe],
  );
  const mayaCorrectedOutfit = useMemo(
    () =>
      mayaCorrectionApplied && mayaStartingOutfit
        ? replaceOutfitGarment(
            mayaStartingOutfit,
            wardrobe,
            context,
            mayaDemoJson.correction.garmentId,
            mayaDemoJson.correction.replacementId,
            [mayaDemoJson.correction.feedback as Feedback],
          )
        : null,
    [context, mayaCorrectionApplied, mayaStartingOutfit, wardrobe],
  );
  const mayaStoryOutfit = mayaCorrectedOutfit ?? mayaStartingOutfit;
  const recommendationsStale = Boolean(
    recommendedContext &&
      (recommendedContext.temperatureC !== context.temperatureC ||
        recommendedContext.condition !== context.condition ||
        recommendedContext.event !== context.event ||
        recommendedContext.intent !== context.intent ||
        JSON.stringify(recommendedContext.overrides ?? {}) !==
          JSON.stringify(context.overrides ?? {})),
  );

  const selectedOutfit = useMemo(
    () =>
      outfits.find((outfit) => outfit.id === selectedOutfitId) ||
      outfits[0] ||
      null,
    [outfits, selectedOutfitId],
  );
  const previewOutfitGarments = useMemo(
    () => selectPreviewOutfitGarments(selectedOutfit, wardrobe),
    [selectedOutfit, wardrobe],
  );
  const selectedOutfitGarments = useMemo(
    () =>
      selectedOutfit?.garmentIds
        .map((id) => wardrobe.find((garment) => garment.id === id))
        .filter((garment): garment is Garment => Boolean(garment)) ?? [],
    [selectedOutfit, wardrobe],
  );

  const runRecommendations = useCallback(
    async (
      nextWardrobe = wardrobe,
      nextContext = context,
      nextFeedback = feedback,
    ) => {
      const requestId = ++recommendationRequestRef.current;
      setLoadingRecommendations(true);
      previewRequestRef.current += 1;
      setPreviewLoading(false);
      setPreviewImageUrl("");
      setPreviewEvidence(null);
      try {
        const scoringWardrobe = nextWardrobe.map((garment) => {
          const record = { ...garment };
          delete record.imageUrl;
          delete record.localImageId;
          delete record.analysisEvidence;
          return record;
        });
        const response = await fetch("/api/recommend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            wardrobe: scoringWardrobe,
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
        if (requestId !== recommendationRequestRef.current) return;
        setOutfits(data.outfits);
        setRecommendedContext(nextContext);
        setSelectedOutfitId(data.outfits[0]?.id || "");
      } catch (error) {
        setToast(
          error instanceof Error
            ? error.message
            : "Could not build recommendations.",
        );
      } finally {
        if (requestId === recommendationRequestRef.current) {
          setLoadingRecommendations(false);
        }
      }
    },
    [context, feedback, wardrobe],
  );
  const runRecommendationsRef = useRef(runRecommendations);
  useEffect(() => {
    runRecommendationsRef.current = runRecommendations;
  }, [runRecommendations]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const stored = loadWardrobeState();
      const initial = stored ?? { wardrobe: initialWardrobe, context: demoContext };
      const restoreImages = async (items: Garment[]) =>
        Promise.all(items.map(async (garment) => {
          if (!garment.localImageId) return garment;
          try {
            const imageUrl = await loadLocalImage(garment.localImageId);
            return imageUrl ? { ...garment, imageUrl } : garment;
          } catch {
            return garment;
          }
        }));
      const restoredWardrobe = await restoreImages(initial.wardrobe);
      const restoredUndo = stored?.undo
        ? { ...stored.undo, wardrobe: await restoreImages(stored.undo.wardrobe) }
        : undefined;
      if (cancelled) return;
      setWardrobe(restoredWardrobe);
      setContext(initial.context);
      latestContextRef.current = initial.context;
      setHydrated(true);
      if (restoredUndo) {
        setUndoSnapshot(restoredUndo);
      }
      void runRecommendationsRef.current(restoredWardrobe, initial.context, []);
    })();
    // Browser storage is intentionally read only once when the app mounts.
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const saved = saveWardrobeState({ wardrobe, context, undo: undoSnapshot ?? undefined });
    if (!saved && !storageFailureReportedRef.current) {
      storageFailureReportedRef.current = true;
      setToast("This browser could not save your wardrobe changes for the next visit.");
    }
  }, [context, hydrated, undoSnapshot, wardrobe]);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => {
      setToast("");
    }, undoSnapshot ? 6500 : 3200);
    return () => clearTimeout(timeout);
  }, [toast, undoSnapshot]);

  useEffect(
    () => () => {
      if (personImageUrl.startsWith("blob:")) {
        URL.revokeObjectURL(personImageUrl);
      }
    },
    [personImageUrl],
  );

  useEffect(
    () => () => {
      wardrobeRef.current.forEach((garment) => {
        if (garment.imageUrl?.startsWith("blob:")) URL.revokeObjectURL(garment.imageUrl);
      });
    },
    [],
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
    if ((undoSnapshot || wardrobe.some(item => item.localImageId)) &&
        !window.confirm("Reset your wardrobe and remove saved photos and corrections from this browser?")) return;
    recommendationRequestRef.current += 1;
    previewRequestRef.current += 1;
    setPreviewLoading(false);
    setWardrobe(initialWardrobe);
    setContext(demoContext);
    setFeedback([]);
    setRecommendedContext(null);
    setPreviewImageUrl("");
    setPreviewEvidence(null);
    setPersonImageFile(null);
    setPersonImageUrl("");
    setSelectedGarment(null);
    setUndoSnapshot(null);
    setMayaCorrectionApplied(false);
    clearWardrobeState();
    void clearLocalImages().catch(() => setToast("Wardrobe reset. Browser storage could not remove saved photos."));
    void runRecommendations(initialWardrobe, demoContext, []);
    setToast("Demo wardrobe and context restored.");
  };

  const saveGarment = (updated: Garment) => {
    const previousWardrobe = wardrobe;
    const nextWardrobe = wardrobe.map((garment) =>
      garment.id === updated.id ? updated : garment,
    );
    setWardrobe(nextWardrobe);
    setSelectedGarment(null);
    void runRecommendations(nextWardrobe, context, feedback);
    setUndoSnapshot({
      wardrobe: previousWardrobe,
      message: `${updated.name} updated.`,
      createdAt: Date.now(),
    });
    setToast(`${updated.name} updated.`);
  };

  const correctSelectedGarment = (
    garmentId: string,
    update: Partial<Pick<Garment, "availability" | "fitStatus">>,
    message: string,
  ) => {
    if (!wardrobe.some((garment) => garment.id === garmentId)) return;
    const previousWardrobe = wardrobe;
    const nextWardrobe = wardrobe.map((garment) =>
      garment.id === garmentId ? { ...garment, ...update } : garment,
    );
    setWardrobe(nextWardrobe);
    previewRequestRef.current += 1;
    setPreviewLoading(false);
    setPreviewImageUrl("");
    setPreviewEvidence(null);
    setUndoSnapshot({ wardrobe: previousWardrobe, message, createdAt: Date.now() });
    setToast(message);
    void runRecommendations(nextWardrobe, context, feedback);
  };

  const addGarment = (garment: Garment) => {
    const previousWardrobe = wardrobe;
    const nextWardrobe = [garment, ...wardrobe];
    setWardrobe(nextWardrobe);
    void runRecommendations(nextWardrobe, context, feedback);
    const message = `${garment.name} added. Your wardrobe learned one new piece.`;
    setUndoSnapshot({ wardrobe: previousWardrobe, message, createdAt: Date.now() });
    setToast(message);
  };

  const undoLatestChange = () => {
    if (!undoSnapshot) return;
    setWardrobe(undoSnapshot.wardrobe);
    void runRecommendations(undoSnapshot.wardrobe, context, feedback);
    setToast("Last wardrobe change undone.");
    setUndoSnapshot(null);
  };

  const swapGarment = (outfitId: string, garmentId: string) => {
    const outfit = outfits.find((item) => item.id === outfitId);
    const current = wardrobe.find((garment) => garment.id === garmentId);
    if (!outfit || !current) return;

    const alternatives = wardrobe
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
      );

    if (!alternatives.length) {
      setToast(`No other available ${current.category} to swap in.`);
      return;
    }

    const replacement = alternatives
      .map((alternative) =>
        replaceOutfitGarment(
          outfit,
          wardrobe,
          context,
          garmentId,
          alternative.id,
          feedback,
        ),
      )
      .find((candidate): candidate is Outfit => candidate !== null);
    if (!replacement) {
      setToast("That replacement would break this look’s context rules.");
      return;
    }
    setOutfits((currentOutfits) =>
      currentOutfits.map((item) => (item.id === outfitId ? replacement : item)),
    );
    setSelectedOutfitId(replacement.id);
    previewRequestRef.current += 1;
    setPreviewLoading(false);
    setPreviewImageUrl("");
    setPreviewEvidence(null);
    setToast(`Swapped only ${current.name}.`);
  };

  const applyFeedback = (value: Feedback) => {
    if (loadingRecommendations) return;
    const nextFeedback = feedback.includes(value)
      ? feedback.filter((item) => item !== value)
      : [...feedback, value];
    setFeedback(nextFeedback);
    void runRecommendations(wardrobe, context, nextFeedback);
  };

  const applyMayaWarmthCorrection = () => {
    if (!mayaStartingOutfit || mayaCorrectionApplied) return;
    const nextFeedback: Feedback[] = feedback.includes("too-warm")
      ? feedback
      : [...feedback, "too-warm"];
    const correction = replaceOutfitGarment(
      mayaStartingOutfit,
      wardrobe,
      context,
      mayaDemoJson.correction.garmentId,
      mayaDemoJson.correction.replacementId,
      nextFeedback,
    );
    if (!correction) {
      setToast("The lighter layer is not available for Maya’s correction right now.");
      return;
    }
    setMayaCorrectionApplied(true);
    setFeedback(nextFeedback);
    setToast("Charcoal blazer replaced with the sage overshirt. Carry it for the cold office.");
    void runRecommendations(wardrobe, context, nextFeedback);
  };

  const generatePreview = async () => {
    if (!selectedOutfit || !previewOutfitGarments) return;
    const requestId = ++previewRequestRef.current;
    setPreviewLoading(true);
    try {
      const body = new FormData();
      for (const [role, garment] of Object.entries(previewOutfitGarments)) {
        if (garment.localImageId) {
          const clothingImage = await loadLocalImageBlob(garment.localImageId);
          if (!clothingImage) {
            throw new Error(
              `The saved photo for ${garment.name} is unavailable. Add it again to preview this outfit.`,
            );
          }
          body.set(
            `${role}Image`,
            new File([clothingImage], `${garment.name}.jpg`, {
              type: clothingImage.type || "image/jpeg",
            }),
          );
        } else {
          body.set(`${role}ImageUrl`, garment.imageUrl || "");
        }
      }
      if (requestId !== previewRequestRef.current) return;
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
      if (requestId !== previewRequestRef.current) return;
      setPreviewImageUrl(data.imageUrl);
      setPreviewEvidence(data.evidence);
    } catch (error) {
      setToast(
        error instanceof Error ? error.message : "Could not create preview.",
      );
    } finally {
      if (requestId === previewRequestRef.current) setPreviewLoading(false);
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
    previewRequestRef.current += 1;
    setPreviewLoading(false);
    setPersonImageFile(file);
    setPersonImageUrl(URL.createObjectURL(file));
    setPreviewImageUrl("");
    setPreviewEvidence(null);
    setToast("Selfie ready. Choose Preview when you are happy with the outfit.");
  };

  const removePersonImage = () => {
    previewRequestRef.current += 1;
    setPreviewLoading(false);
    if (personImageUrl.startsWith("blob:")) URL.revokeObjectURL(personImageUrl);
    setPersonImageFile(null);
    setPersonImageUrl("");
    setPreviewImageUrl("");
    setPreviewEvidence(null);
    setToast("Selfie removed from this browser.");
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

      {undoSnapshot && (
        <div className="wardrobe-undo section-shell">
          <span>{undoSnapshot.message}</span>
          <button className="button" onClick={undoLatestChange}>Undo last wardrobe change</button>
        </div>
      )}
      <ContextForm
        value={context}
        normalized={normalized}
        onChange={setContext}
        onWeatherDetected={applyDetectedWeather}
        onPreset={() => {
          setContext(demoContext);
          latestContextRef.current = demoContext;
          setFeedback([]);
          setMayaCorrectionApplied(false);
          void runRecommendations(wardrobe, demoContext, []);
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
            <b>{shownContext.temperatureC}°C · {shownContext.condition}</b>
            {shownContext.event}
          </span>
          <span className="recommendation-context__rule">
            {normalizeContext(shownContext).constraints.indoorLayer
              ? "Indoor layer preferred"
              : "No layer required"}
          </span>
        </div>

        {recommendationsStale && (
          <p className="recommendations-stale" role="status">
            Your day changed. Find an outfit to refresh these recommendations.
          </p>
        )}

        {mayaStoryOutfit && context.temperatureC === demoContext.temperatureC &&
          context.event === demoContext.event && normalized.constraints.indoorLayer && (
          <section className="maya-correction" aria-labelledby="maya-correction-title">
            <div className="maya-correction__heading">
              <div>
                <p className="eyebrow">Maya’s correction</p>
                <h3 id="maya-correction-title">
                  {mayaCorrectionApplied
                    ? "Lighter look, layer carried indoors"
                    : "Maya’s starting look"}
                </h3>
              </div>
              <span className="maya-correction__score">
                <b>{Math.round(mayaStoryOutfit.totalScore)}</b> match
              </span>
            </div>
            <p className="maya-correction__pieces">
              {mayaStoryOutfit.garmentIds
                .map((id) => wardrobe.find((garment) => garment.id === id)?.name)
                .filter(Boolean)
                .join(" · ")}
            </p>
            {mayaCorrectionApplied && (
              <p className="maya-correction__plan">
                Carry the sage overshirt during the 35°C walk, then use it in the cold office.
              </p>
            )}
            <ul className="maya-correction__reasons">
              {mayaStoryOutfit.reasons.slice(0, 3).map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            <div className="maya-correction__scores" aria-label="Maya outfit score details">
              {Object.entries(mayaStoryOutfit.scoreBreakdown).map(([name, score]) => (
                <span key={name}>
                  {name} <b>{Math.round(score)}</b>
                </span>
              ))}
            </div>
            {!mayaCorrectionApplied && (
              <button
                className="button button--accent"
                type="button"
                onClick={applyMayaWarmthCorrection}
              >
                Too warm: replace Charcoal soft blazer
              </button>
            )}
          </section>
        )}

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
                  previewRequestRef.current += 1;
                  setPreviewLoading(false);
                  setPreviewImageUrl("");
                  setPreviewEvidence(null);
                }}
                onSwap={(garmentId) => swapGarment(outfit.id, garmentId)}
                onEditGarment={setSelectedGarment}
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
              disabled={loadingRecommendations}
            >
              {option.label}
            </button>
          ))}
          <small>One tap reranks the wardrobe.</small>
          {feedback.length > 0 && (
            <span className="feedback-applied" role="status">
              Applied: {feedbackOptions
                .filter((option) => feedback.includes(option.value))
                .map((option) => option.label.toLowerCase())
                .join(", ")}
            </span>
          )}
        </div>
        {selectedOutfitGarments.length > 0 && !recommendationsStale && (
          <section className="selected-garment-corrections" aria-labelledby="garment-corrections-title">
            <div>
              <h3 id="garment-corrections-title">Correct this selected look</h3>
              <p>Apply fit or availability to the exact piece, then rerank using what remains.</p>
            </div>
            <div className="selected-garment-corrections__actions">
              {selectedOutfitGarments.map((garment) => (
                <div className="selected-garment-correction" key={garment.id}>
                  <span>{garment.name}</span>
                  <button
                    type="button"
                    disabled={garment.fitStatus === "snug"}
                    aria-label={`Mark ${garment.name} as doesn't fit`}
                    onClick={() =>
                      correctSelectedGarment(
                        garment.id,
                        { fitStatus: "snug" },
                        `${garment.name} marked as not fitting.`,
                      )
                    }
                  >
                    {garment.fitStatus === "snug" ? "Marked doesn’t fit" : "Doesn’t fit"}
                  </button>
                  <button
                    type="button"
                    disabled={garment.availability === "laundry"}
                    aria-label={`Mark ${garment.name} in laundry`}
                    onClick={() =>
                      correctSelectedGarment(
                        garment.id,
                        { availability: "laundry" },
                        `${garment.name} moved to laundry.`,
                      )
                    }
                  >
                    {garment.availability === "laundry" ? "In laundry" : "In laundry"}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </section>

      <PreviewPanel
        outfit={recommendationsStale ? null : selectedOutfit}
        garments={wardrobe}
        previewReady={Boolean(previewOutfitGarments) && !loadingRecommendations}
        imageUrl={previewImageUrl}
        evidence={previewEvidence}
        personImageUrl={personImageUrl}
        personImageName={personImageFile?.name || ""}
        loading={previewLoading}
        onPersonImageSelect={selectPersonImage}
        onPersonImageRemove={removePersonImage}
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
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span>{toast}</span>
          {undoSnapshot && (
            <button type="button" onClick={undoLatestChange}>
              Undo
            </button>
          )}
        </div>
      )}
    </main>
  );
}
