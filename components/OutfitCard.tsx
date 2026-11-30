"use client";

import { Check, Pencil, RefreshCw, Sparkles } from "lucide-react";

import { GarmentArtwork } from "@/components/GarmentArtwork";
import type { Garment, Outfit } from "@/lib/types";

type Props = {
  outfit: Outfit;
  garments: Garment[];
  active: boolean;
  onSelect: () => void;
  onSwap: (garmentId: string) => void;
  onEditGarment: (garment: Garment) => void;
};

export function OutfitCard({
  outfit,
  garments,
  active,
  onSelect,
  onSwap,
  onEditGarment,
}: Props) {
  const pieces = outfit.garmentIds
    .map((id) => garments.find((garment) => garment.id === id))
    .filter(Boolean) as Garment[];

  return (
    <article className={active ? "outfit-card is-active" : "outfit-card"}>
      <div className="outfit-card__top">
        <span className="outfit-label">
          {outfit.label === "Best match" && <Sparkles size={13} />}
          {outfit.label}
        </span>
        <span className="match-score">
          <b>{Math.round(outfit.totalScore)}</b>
          <small>match</small>
        </span>
      </div>
      <h3>{outfit.title}</h3>

      <div className="outfit-pieces">
        {pieces.map((garment) => (
          <div className="outfit-piece" key={garment.id}>
            <GarmentArtwork garment={garment} compact />
            <div>
              <strong>{garment.name}</strong>
              <span>{garment.category}</span>
            </div>
            <button
              type="button"
              className="swap-button"
              onClick={(event) => {
                event.stopPropagation();
                onSwap(garment.id);
              }}
              aria-label={`Swap ${garment.name}`}
              title={`Swap ${garment.name}`}
            >
              <RefreshCw size={13} />
            </button>
            <button
              type="button"
              className="edit-piece-button"
              onClick={() => onEditGarment(garment)}
              aria-label={`Edit ${garment.name} availability and fit`}
              title={`Edit ${garment.name}`}
            >
              <Pencil size={13} />
            </button>
          </div>
        ))}
      </div>

      <ul className="reason-list">
        {outfit.reasons.slice(0, 3).map((reason) => (
          <li key={reason}>
            <Check size={13} />
            <span>{reason}</span>
          </li>
        ))}
      </ul>

      {outfit.caveat && <p className="outfit-caveat">{outfit.caveat}</p>}
      <div className="score-bars">
        {Object.entries(outfit.scoreBreakdown).map(([name, score]) => (
          <div key={name}>
            <span>
              {name} <b>{Math.round(score)}</b>
            </span>
            <i>
              <em style={{ width: `${Math.max(4, score)}%` }} />
            </i>
          </div>
        ))}
      </div>

      <button
        className={active ? "button button--dark button--wide" : "select-look"}
        type="button"
        onClick={onSelect}
      >
        {active ? "Selected for preview" : "Choose this look"}
      </button>
    </article>
  );
}
