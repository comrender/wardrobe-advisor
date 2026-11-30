"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  CloudUpload,
  LoaderCircle,
  ScanSearch,
  X,
} from "lucide-react";

import type { FalEvidence, Garment } from "@/lib/types";
import { useModalDialog } from "@/components/useModalDialog";
import { storeLocalImage } from "@/lib/local-images";
import { garmentAnalysisSchema } from "@/lib/schemas";

type Analysis = Pick<
  Garment,
  | "category"
  | "subcategory"
  | "colors"
  | "material"
  | "warmth"
  | "breathability"
  | "formality"
  | "seasons"
  | "description"
>;

type Props = {
  open: boolean;
  onClose: () => void;
  onAdd: (garment: Garment) => void;
};

const colorMap: Record<string, [string, string]> = {
  black: ["#303131", "#101111"],
  white: ["#ece9df", "#b8b4aa"],
  ivory: ["#e8e1d1", "#bfb39d"],
  blue: ["#6687a5", "#35536d"],
  navy: ["#2e3d56", "#142034"],
  green: ["#74846a", "#45543d"],
  sage: ["#aab29c", "#727e67"],
  red: ["#a94e48", "#6c2c29"],
  clay: ["#b86f52", "#7f4432"],
};

function palette(color: string): [string, string] {
  const normalized = color.toLowerCase();
  const key = Object.keys(colorMap).find((item) => normalized.includes(item));
  return key ? colorMap[key] : ["#a69482", "#6d5f52"];
}

export function GarmentUpload({ open, onClose, onAdd }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [evidence, setEvidence] = useState<FalEvidence | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const analysisRequestRef = useRef(0);
  useEffect(
    () => () => {
      if (previewUrl.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  const closeAndReset = () => {
    setFile(null);
    setPreviewUrl("");
    analysisRequestRef.current += 1;
    setAnalysis(null);
    setEvidence(null);
    setLoading(false);
    setError("");
    if (inputRef.current) inputRef.current.value = "";
    onClose();
  };
  const { dialogRef, trapFocus } = useModalDialog(open, closeAndReset);

  if (!open) return null;

  const chooseFile = (next: File | undefined) => {
    if (!next) return;
    const supported = ["image/jpeg", "image/png", "image/webp"];
    if (!supported.includes(next.type)) {
      setError("Choose a JPG, PNG or WebP garment photo.");
      return;
    }
    if (next.size > 8 * 1024 * 1024) {
      setError("Choose a garment photo smaller than 8 MB.");
      return;
    }
    analysisRequestRef.current += 1;
    setFile(next);
    setPreviewUrl(URL.createObjectURL(next));
    setAnalysis(null);
    setEvidence(null);
    setError("");
  };

  const analyze = async () => {
    if (!file) return;
    const requestId = ++analysisRequestRef.current;
    setLoading(true);
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/analyze-garment", {
        method: "POST",
        body,
      });
      const data = (await response.json()) as {
        error?: string;
        analysis?: Analysis;
        imageUrl?: string | null;
        evidence?: FalEvidence;
      };
      if (!response.ok || !data.analysis || !data.evidence) {
        throw new Error(data.error || "Could not analyze this image.");
      }
      if (requestId !== analysisRequestRef.current) return;
      setAnalysis(data.analysis);
      setEvidence(data.evidence);
    } catch (cause) {
      if (requestId !== analysisRequestRef.current) return;
      setError(
        cause instanceof Error ? cause.message : "Could not analyze this image.",
      );
    } finally {
      if (requestId === analysisRequestRef.current) setLoading(false);
    }
  };

  const save = async () => {
    if (!analysis || !file) return;
    if (!garmentAnalysisSchema.safeParse(analysis).success) {
      setError("Complete each tag, including a color, season and short description, before saving.");
      return;
    }
    setLoading(true);
    const [colorHex, accentHex] = palette(analysis.colors[0] || "");
    const cleanedName = file.name
      .replace(/\.[^.]+$/, "")
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());

    const id = `upload-${crypto.randomUUID()}`;
    let imageUrl: string;
    let localImageId: string;
    try {
      localImageId = id;
      await storeLocalImage(localImageId, file);
      imageUrl = URL.createObjectURL(file);
    } catch {
      setError("Your browser could not save this photo for future visits. Try freeing storage and add it again.");
      setLoading(false);
      return;
    }

    onAdd({
      id,
      name: cleanedName || analysis.subcategory,
      ...analysis,
      colorHex,
      accentHex,
      imageUrl,
      localImageId,
      availability: "available",
      fitStatus: "unknown",
      source: evidence?.mode === "live" ? "fal" : "demo",
      analysisEvidence: evidence || undefined,
    });
    closeAndReset();
  };

  const update = <K extends keyof Analysis>(key: K, value: Analysis[K]) => {
    if (analysis) setAnalysis({ ...analysis, [key]: value });
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        ref={(element) => {
          dialogRef.current = element;
        }}
        className="modal upload-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-title"
        tabIndex={-1}
        onKeyDown={trapFocus}
      >
        <div className="modal__header">
          <div>
            <p className="eyebrow">Add one useful piece</p>
            <h2 id="upload-title">Let the wardrobe grow gradually.</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={closeAndReset}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {!file ? (
          <button
            className="drop-zone"
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              chooseFile(event.dataTransfer.files[0]);
            }}
          >
            <span className="drop-zone__icon">
              <CloudUpload size={25} />
            </span>
            <strong>Drop a garment photo here</strong>
            <span>or choose a JPG, PNG or WebP · max 8 MB</span>
          </button>
        ) : (
          <div className="upload-workspace">
            <div className="upload-preview">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt="Selected garment preview" />
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="replace-link"
              >
                Replace image
              </button>
            </div>

            {!analysis ? (
              <div className="analysis-prompt">
                <span className="analysis-prompt__icon">
                  <ScanSearch size={23} />
                </span>
                <h3>Turn the image into useful context.</h3>
                <p>
                  fal vision estimates material, warmth, breathability and
                  formality. You stay in control of every field.
                </p>
                <p className="upload-disclosure">
                  In live mode, this photo is uploaded to fal storage and given
                  a public processing URL. Use a non-sensitive garment image.
                </p>
                <button
                  className="button button--dark button--wide"
                  type="button"
                  onClick={analyze}
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <LoaderCircle className="spin" size={16} />
                      Reading garment…
                    </>
                  ) : (
                    <>
                      <ScanSearch size={16} />
                      Analyze with fal
                    </>
                  )}
                </button>
                <button type="button" className="button button--wide" disabled={loading} onClick={() => {
                  setError("");
                  setAnalysis({
                    category: "top", subcategory: "", colors: [""], material: "Unknown",
                    warmth: 3, breathability: 3, formality: 3, seasons: [], description: "",
                  });
                }}>Enter tags manually</button>
              </div>
            ) : (
              <div className="metadata-form">
                <div className="metadata-form__status">
                  <span>
                    <Check size={14} /> Metadata ready to review
                  </span>
                  <b className={evidence?.mode === "live" ? "is-live" : ""}>
                    {evidence?.mode === "live"
                      ? evidence.cached
                        ? "Cached fal"
                        : "Live fal"
                      : evidence ? "Example tags" : "Manual entry"}
                  </b>
                </div>
                {evidence?.mode === "prepared" && <p className="metadata-note">
                  Live analysis is unavailable. Edit these example tags to match your garment.
                </p>}
                <div className="field-grid">
                  <label className="field">
                    <span>Category</span>
                    <select
                      value={analysis.category}
                      onChange={(event) =>
                        update(
                          "category",
                          event.target.value as Analysis["category"],
                        )
                      }
                    >
                      <option value="top">Top</option>
                      <option value="bottom">Bottom</option>
                      <option value="dress">Dress</option>
                      <option value="layer">Layer</option>
                      <option value="shoes">Shoes</option>
                      <option value="accessory">Accessory</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Color</span>
                    <input
                      value={analysis.colors.join(", ")}
                      onChange={(event) =>
                        update(
                          "colors",
                          event.target.value
                            .split(",")
                            .map((item) => item.trim())
                            .filter(Boolean),
                        )
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Material estimate</span>
                    <input
                      value={analysis.material}
                      onChange={(event) =>
                        update("material", event.target.value)
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Subtype</span>
                    <input
                      value={analysis.subcategory}
                      onChange={(event) =>
                        update("subcategory", event.target.value)
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Seasons</span>
                    <input
                      value={analysis.seasons.join(", ")}
                      onChange={(event) =>
                        update(
                          "seasons",
                          event.target.value
                            .split(",")
                            .map((item) => item.trim())
                            .filter(Boolean),
                        )
                      }
                    />
                  </label>
                  <label className="field">
                    <span>Description</span>
                    <textarea
                      value={analysis.description}
                      onChange={(event) =>
                        update("description", event.target.value)
                      }
                      rows={3}
                    />
                  </label>
                </div>
                <div className="score-editors">
                  {(
                    [
                      ["breathability", "Breathable"],
                      ["warmth", "Warmth"],
                      ["formality", "Formality"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      <span>{label}</span>
                      <select
                        value={analysis[key]}
                        onChange={(event) =>
                          update(
                            key,
                            Number(event.target.value) as Analysis[typeof key],
                          )
                        }
                      >
                        {[1, 2, 3, 4, 5].map((value) => (
                          <option value={value} key={value}>
                            {value} / 5
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <p className="metadata-note">
                  Visual estimates are editable and never treated as sizing or
                  fit predictions.
                </p>
              </div>
            )}
          </div>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}
        <input
          ref={inputRef}
          className="visually-hidden"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => chooseFile(event.target.files?.[0])}
        />

        {analysis && (
          <div className="modal__footer">
            <div className="modal-evidence">
              <span>
                Endpoint · <code>{evidence?.endpoint}</code>
              </span>
              <code>{evidence?.requestId}</code>
              {evidence?.durationMs !== undefined && (
                <span>{(evidence.durationMs / 1000).toFixed(1)}s</span>
              )}
              {evidence?.cached && <span>Cached · no new inference</span>}
              {evidence?.outputUrl && (
                <a
                  href={evidence.outputUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open uploaded image
                </a>
              )}
            </div>
            <button
              className="button button--accent"
              type="button"
              onClick={() => void save()}
              disabled={loading}
            >
              {loading ? "Saving…" : "Add to wardrobe"}
              <span aria-hidden="true">↗</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
