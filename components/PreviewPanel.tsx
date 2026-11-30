"use client";

import { useRef } from "react";
import {
  Camera,
  LoaderCircle,
  ShieldCheck,
  UserRound,
  WandSparkles,
} from "lucide-react";

import type { FalEvidence, Garment, Outfit } from "@/lib/types";

type Props = {
  outfit: Outfit | null;
  garments: Garment[];
  previewGarment: Garment | null;
  imageUrl: string;
  evidence: FalEvidence | null;
  personImageUrl: string;
  personImageName: string;
  loading: boolean;
  onPersonImageSelect: (file: File) => void;
  onPersonImageRemove: () => void;
  onGenerate: () => void;
};

export function PreviewPanel({
  outfit,
  garments,
  previewGarment,
  imageUrl,
  evidence,
  personImageUrl,
  personImageName,
  loading,
  onPersonImageSelect,
  onPersonImageRemove,
  onGenerate,
}: Props) {
  const selfieInputRef = useRef<HTMLInputElement>(null);
  const names = outfit
    ? outfit.garmentIds
        .map((id) => garments.find((garment) => garment.id === id)?.name)
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <section className="preview-panel" id="preview">
      <div className="preview-panel__copy">
        <p className="eyebrow">04 · Preview one item</p>
        <h2>See it before you get dressed.</h2>
        <p>
          Add a selfie to see one selected top or light layer on you. Without
          one, the demo person is used.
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

        <div className={`selfie-upload${personImageUrl ? " has-image" : ""}`}>
          <div className="selfie-upload__thumb">
            {personImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={personImageUrl} alt="Selected selfie" />
            ) : (
              <UserRound size={22} />
            )}
          </div>
          <div className="selfie-upload__copy">
            <strong>{personImageName || "Add your selfie"}</strong>
            <span>
              {personImageUrl
                ? "Ready—uploaded only when you choose Preview."
                : "Front-facing works best. JPG, PNG or WebP."}
            </span>
          </div>
          <button
            className="selfie-upload__button"
            type="button"
            onClick={() => selfieInputRef.current?.click()}
          >
            <Camera size={14} />
            {personImageUrl ? "Replace" : "Upload"}
          </button>
          {personImageUrl && (
            <button
              className="selfie-upload__remove"
              type="button"
              onClick={onPersonImageRemove}
            >
              Remove
            </button>
          )}
          <input
            ref={selfieInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onPersonImageSelect(file);
              event.target.value = "";
            }}
            aria-label="Upload a selfie for the outfit preview"
          />
        </div>
        <p className="preview-privacy">
          Your selfie stays in this browser until you choose Preview. That
          request sends it to fal to generate the image. Remove it here at any
          time.
        </p>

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
              Preview {previewGarment?.name || "selected top"}{" "}
              {personImageUrl ? "on my selfie" : "with fal"}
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
              alt={evidence?.mode === "live" ? `${previewGarment?.name || "Selected garment"} style preview` : "Example outfit on a fictional model"}
            />
            <span className="preview-stage__badge">
              {evidence?.mode === "live" ? "Live fal output" : "Example outfit · fictional model"}
            </span>
          </>
        ) : personImageUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={personImageUrl} alt="Your selfie ready for preview" />
            <span className="preview-stage__badge">Selfie ready</span>
            <span className="preview-stage__prompt">
              Choose Preview to see the selected garment on you
            </span>
          </>
        ) : (
          <div className="preview-empty">
            <WandSparkles size={28} />
            <strong>Your single-garment preview appears here.</strong>
            <span>
              Add a selfie or use the demo person, then create your preview.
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
