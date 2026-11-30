"use client";

import { useMemo, useState } from "react";
import { Plus, SlidersHorizontal } from "lucide-react";

import type { Garment, GarmentCategory } from "@/lib/types";
import { GarmentArtwork } from "@/components/GarmentArtwork";

type Filter = "all" | GarmentCategory;

type Props = {
  garments: Garment[];
  onAdd: () => void;
  onSelect: (garment: Garment) => void;
};

const filters: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "All pieces" },
  { value: "top", label: "Tops" },
  { value: "bottom", label: "Bottoms" },
  { value: "layer", label: "Layers" },
  { value: "shoes", label: "Shoes" },
];

export function WardrobeGrid({ garments, onAdd, onSelect }: Props) {
  const [filter, setFilter] = useState<Filter>("all");
  const visible = useMemo(
    () =>
      filter === "all"
        ? garments
        : garments.filter((garment) => garment.category === filter),
    [filter, garments],
  );
  const availableCount = garments.filter(
    (garment) => garment.availability === "available",
  ).length;

  return (
    <section className="section-shell" id="wardrobe">
      <div className="section-heading">
        <div>
          <p className="eyebrow">01 · Your wardrobe</p>
          <h2>Photograph one item. Start small.</h2>
          <p>
            Take a clear picture of a shirt, dress or pair of shoes. No studio
            or photography skills needed. Add the rest when you have time.
          </p>
        </div>
        <div className="section-heading__actions">
          <span className="availability-summary">
            <i />
            {availableCount} ready to wear
          </span>
          <button className="button button--dark" type="button" onClick={onAdd}>
            <Plus size={16} />
            Add one item
          </button>
        </div>
      </div>

      <div className="filter-row" role="group" aria-label="Filter wardrobe">
        <SlidersHorizontal size={15} aria-hidden="true" />
        {filters.map((item) => (
          <button
            type="button"
            key={item.value}
            className={filter === item.value ? "filter is-active" : "filter"}
            onClick={() => setFilter(item.value)}
            aria-pressed={filter === item.value}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="wardrobe-grid">
        {visible.map((garment, index) => (
          <button
            type="button"
            className="garment-card"
            key={garment.id}
            onClick={() => onSelect(garment)}
            style={{ "--card-index": index } as React.CSSProperties}
          >
            <div className="garment-card__art">
              <GarmentArtwork garment={garment} />
              {garment.availability !== "available" && (
                <span
                  className={`status-pill status-pill--${garment.availability}`}
                >
                  {garment.availability === "laundry"
                    ? "In laundry"
                    : "Inactive"}
                </span>
              )}
              {garment.fitStatus === "snug" && (
                <span className="fit-flag">Fit check</span>
              )}
            </div>
            <span className="garment-card__meta">
              <strong>{garment.name}</strong>
              <small>
                {garment.material} · {garment.breathability}/5 breathable
              </small>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
