"use client";

import { LoaderCircle, Play, ShieldCheck, WandSparkles } from "lucide-react";

import type { FalEvidence, Garment, Outfit } from "@/lib/types";

type Props = {
  outfit: Outfit | null;
  garments: Garment[];
  imageUrl: string;
  evidence: FalEvidence | null;
  loading: boolean;
  onGenerate: () => void;
};

export function PreviewPanel({
  outfit,
  garments,
  imageUrl,
  evidence,
  loading,
  onGenerate,
}: Props) {
  const names = outfit
    ? outfit.garmentIds
        .map((id) => garments.find((garment) => garment.id === id)?.name)
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <section className="preview-panel" id="preview">
      <div className="preview-panel__copy">
        <p className="eyebrow">04 · Visual payoff</p>
        <h2>See the idea—not a sizing promise.</h2>
        <p>
          A fal-powered preview helps you read the complete look before you get
          dressed. It is explicitly a style visualization.
        </p>

        <div className="preview-selection">
          <span>Selected look</span>
          <strong>{outfit?.title || "Choose a recommendation"}</strong>
          <small>{names || "Your garments will appear here."}</small>
        </div>

        <button
          className="button button--dark"
          type="button"
          onClick={onGenerate}
          disabled={!outfit || loading}
        >
          {loading ? (
            <>
              <LoaderCircle className="spin" size={16} />
              Generating preview…
            </>
          ) : (
            <>
              <WandSparkles size={16} />
              Generate with fal
            </>
          )}
        </button>
        <p className="responsible-note">
          <ShieldCheck size={15} />
          Style visualization only—never a fit or sizing prediction.
        </p>
      </div>

      <div className="preview-stage">
        {imageUrl ? (
          <>
            {/* Prepared and fal-hosted output can both be rendered here. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl} alt="Creative professional outfit preview" />
            <span className="preview-stage__badge">
              {evidence?.mode === "live" ? "Live fal output" : "Prepared result"}
            </span>
            <span className="preview-stage__play" aria-hidden="true">
              <Play size={15} fill="currentColor" />
              Video-ready
            </span>
          </>
        ) : (
          <div className="preview-empty">
            <WandSparkles size={28} />
            <strong>Your selected look appears here.</strong>
            <span>Pick an outfit, then generate one preview.</span>
          </div>
        )}
      </div>

      {evidence && (
        <div className="evidence-strip">
          <span>
            <i className={evidence.mode === "live" ? "is-live" : ""} />
            {evidence.mode === "live" ? "Live request" : "Reliable fallback"}
          </span>
          <code>{evidence.endpoint}</code>
          <code>{evidence.requestId}</code>
          {evidence.durationMs !== undefined && (
            <span>{(evidence.durationMs / 1000).toFixed(1)}s</span>
          )}
          {evidence.note && (
            <span className="evidence-strip__note">{evidence.note}</span>
          )}
        </div>
      )}
    </section>
  );
}
