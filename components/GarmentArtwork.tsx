"use client";

import type { CSSProperties } from "react";

import type { Garment } from "@/lib/types";

type Props = {
  garment: Garment;
  compact?: boolean;
};

export function GarmentArtwork({ garment, compact = false }: Props) {
  const style = {
    "--garment": garment.colorHex,
    "--garment-accent": garment.accentHex,
  } as CSSProperties;

  if (garment.imageUrl) {
    return (
      <div
        className={`garment-artwork garment-artwork--image ${
          compact ? "garment-artwork--compact" : ""
        }`}
        style={style}
      >
        {/* User-provided and fal-hosted images keep their original framing. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={garment.imageUrl}
          alt=""
          loading={compact ? "eager" : "lazy"}
          decoding="async"
        />
      </div>
    );
  }

  return (
    <div
      className={`garment-artwork ${
        compact ? "garment-artwork--compact" : ""
      }`}
      style={style}
      aria-hidden="true"
    >
      <svg viewBox="0 0 160 154" role="presentation">
        {garment.category === "top" && (
          <>
            <path
              className="art-main"
              d="M56 25 36 35 16 60l20 16 11-13v66h66V63l11 13 20-16-20-25-20-10-10 14H66L56 25Z"
            />
            <path className="art-detail" d="m66 39 14 16 14-16M80 55v74" />
            <path className="art-detail" d="M68 82h24" />
          </>
        )}
        {garment.category === "bottom" && (
          <>
            <path
              className="art-main"
              d="M45 20h70l-5 43 5 72H87L80 75l-7 60H45l5-72-5-43Z"
            />
            <path className="art-detail" d="M50 35h60M80 23v52" />
            <path className="art-detail" d="M55 49c8 3 13 3 20 1M105 49c-8 3-13 3-20 1" />
          </>
        )}
        {garment.category === "layer" && (
          <>
            <path
              className="art-main"
              d="m55 20-24 15-13 28 21 12 8-14-3 73h72l-3-73 8 14 21-12-13-28-24-15-11 15H66L55 20Z"
            />
            <path className="art-detail" d="m66 35 14 26 14-26M80 61v73" />
            <path className="art-detail" d="M55 86h17v16H55M105 86H88v16h17" />
          </>
        )}
        {garment.category === "shoes" && (
          <>
            <path
              className="art-main"
              d="M23 92c9 1 22-5 29-27l25 17c8 5 9 14 3 20-5 5-17 7-35 7H22c-7 0-10-5-7-10l8-7ZM88 92c9 1 22-5 29-27l25 17c8 5 9 14 3 20-5 5-17 7-35 7H87c-7 0-10-5-7-10l8-7Z"
            />
            <path className="art-detail" d="M19 101h61M84 101h61" />
          </>
        )}
        {garment.category === "dress" && (
          <>
            <path
              className="art-main"
              d="m61 22-10 15 13 30-28 68h88L96 67l13-30-10-15-19 16-19-16Z"
            />
            <path className="art-detail" d="M64 67h32M80 38v29" />
          </>
        )}
        {garment.category === "accessory" && (
          <>
            <path
              className="art-main"
              d="M34 61h92l-8 68H42l-8-68Zm21 0c0-34 50-34 50 0"
            />
            <path className="art-detail" d="M48 78h64" />
          </>
        )}
      </svg>
    </div>
  );
}
