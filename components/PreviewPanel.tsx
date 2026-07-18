"use client";

import { LoaderCircle, Play, ShieldCheck, WandSparkles } from "lucide-react";

import type { FalEvidence, Garment, Outfit } from "@/lib/types";

type Props = {
  outfit: Outfit | null;
  garments: Garment[];
  previewGarment: Garment | null;
  imageUrl: string;
  evidence: FalEvidence | null;
  loading: boolean;
  onGenerate: () => void;
};

export function PreviewPanel({
  outfit,
  garments,
  previewGarment,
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
          fal applies one selected top or light layer to the demo person. The
          remaining pieces stay visible as recommendation context.
        </p>

        <div className="preview-selection">
          <span>Selected recommendation</span>
          <strong>{outfit?.title || "Choose a recommendation"}</strong>
          <small>{names || "Your garments will appear here."}</small>
          {previewGarment && (
            <small className="preview-selection__try-on">
              Single-garment try-on: {previewGarment.name}
            </small>
          )}
        </div>

        <button
          className="button button--dark"
          type="button"
          onClick={onGenerate}
          disabled={!outfit || !previewGarment || loading}
        >
          {loading ? (
            <>
              <LoaderCircle className="spin" size={16} />
              Generating preview…
            </>
          ) : (
            <>
              <WandSparkles size={16} />
              Preview {previewGarment?.name || "selected top"} with fal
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
            <img
              src={imageUrl}
              alt={`${previewGarment?.name || "Selected garment"} style preview`}
            />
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
            <strong>Your single-garment preview appears here.</strong>
            <span>
              Choose an outfit, then visualize its selected top or light layer.
            </span>
          </div>
        )}
      </div>

      {evidence && (
        <div className="evidence-strip">
          <span>
            <i className={evidence.mode === "live" ? "is-live" : ""} />
            {evidence.mode === "live"
              ? evidence.cached
                ? "Cached live result"
                : "Live request"
              : "Reliable fallback"}
          </span>
          <code>{evidence.endpoint}</code>
          <code>{evidence.requestId}</code>
          {evidence.durationMs !== undefined && (
            <span>{(evidence.durationMs / 1000).toFixed(1)}s</span>
          )}
          {evidence.note && (
            <span className="evidence-strip__note">{evidence.note}</span>
          )}
          {evidence.outputUrl && (
            <a href={evidence.outputUrl} target="_blank" rel="noreferrer">
              Open output
            </a>
          )}
        </div>
      )}
    </section>
  );
}
