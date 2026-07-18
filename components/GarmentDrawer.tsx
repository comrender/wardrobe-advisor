"use client";

import { useEffect, useState } from "react";
import { Archive, CircleCheck, Shirt, WashingMachine, X } from "lucide-react";

import { GarmentArtwork } from "@/components/GarmentArtwork";
import type { Availability, FitStatus, Garment } from "@/lib/types";

type Props = {
  garment: Garment | null;
  onClose: () => void;
  onSave: (garment: Garment) => void;
};

const availabilityOptions: Array<{
  value: Availability;
  label: string;
  icon: typeof CircleCheck;
}> = [
  { value: "available", label: "Available", icon: CircleCheck },
  { value: "laundry", label: "In laundry", icon: WashingMachine },
  { value: "inactive", label: "Inactive", icon: Archive },
];

const fitOptions: Array<{ value: FitStatus; label: string }> = [
  { value: "fits", label: "Fits well" },
  { value: "snug", label: "Slightly snug" },
  { value: "loose", label: "Slightly loose" },
  { value: "unknown", label: "I’m not sure" },
];

export function GarmentDrawer({ garment, onClose, onSave }: Props) {
  const [draft, setDraft] = useState<Garment | null>(garment);

  useEffect(() => setDraft(garment), [garment]);
  if (!garment || !draft) return null;

  const update = <K extends keyof Garment>(key: K, value: Garment[K]) =>
    setDraft({ ...draft, [key]: value });

  return (
    <div className="drawer-backdrop" role="presentation">
      <aside
        className="garment-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${garment.name}`}
      >
        <div className="drawer__top">
          <p className="eyebrow">Garment details</p>
          <button
            className="icon-button"
            type="button"
            onClick={onClose}
            aria-label="Close garment details"
          >
            <X size={18} />
          </button>
        </div>
        <div className="drawer-art">
          <GarmentArtwork garment={draft} />
        </div>
        <label className="field">
          <span>Name</span>
          <input
            value={draft.name}
            onChange={(event) => update("name", event.target.value)}
          />
        </label>
        <div className="field-grid">
          <label className="field">
            <span>Material</span>
            <input
              value={draft.material}
              onChange={(event) => update("material", event.target.value)}
            />
          </label>
          <label className="field">
            <span>Color</span>
            <input
              value={draft.colors.join(", ")}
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
        </div>

        <fieldset className="option-group">
          <legend>Is it ready to wear?</legend>
          <div className="segmented">
            {availabilityOptions.map((option) => {
              const Icon = option.icon;
              return (
                <label
                  key={option.value}
                  className={
                    draft.availability === option.value ? "is-selected" : ""
                  }
                >
                  <input
                    type="radio"
                    name="availability"
                    checked={draft.availability === option.value}
                    onChange={() => update("availability", option.value)}
                  />
                  <Icon size={14} />
                  {option.label}
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="option-group">
          <legend>How does this fit currently?</legend>
          <div className="fit-options">
            {fitOptions.map((option) => (
              <label
                key={option.value}
                className={draft.fitStatus === option.value ? "is-selected" : ""}
              >
                <input
                  type="radio"
                  name="fit"
                  checked={draft.fitStatus === option.value}
                  onChange={() => update("fitStatus", option.value)}
                />
                <span />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="attribute-meter-grid">
          {(
            [
              ["breathability", "Breathability"],
              ["warmth", "Warmth"],
              ["formality", "Formality"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              <span>
                {label} <b>{draft[key]}/5</b>
              </span>
              <input
                type="range"
                min="1"
                max="5"
                value={draft[key]}
                onChange={(event) =>
                  update(
                    key,
                    Number(event.target.value) as Garment[typeof key],
                  )
                }
              />
            </label>
          ))}
        </div>

        <p className="drawer-note">
          <Shirt size={15} />
          Fit belongs to the garment, not a body measurement. Change it any
          time.
        </p>
        {draft.analysisEvidence && (
          <div className="drawer-evidence">
            <span>
              {draft.analysisEvidence.mode === "live"
                ? "Live fal analysis"
                : "Prepared analysis"}
            </span>
            <code>{draft.analysisEvidence.requestId}</code>
            <small>{draft.analysisEvidence.endpoint}</small>
          </div>
        )}
        <button
          className="button button--dark button--wide drawer-save"
          type="button"
          onClick={() => onSave(draft)}
        >
          Save changes
        </button>
      </aside>
    </div>
  );
}
