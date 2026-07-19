"use client";

import { CalendarDays, LocateFixed, Sparkles, SunMedium } from "lucide-react";

import type { ContextInput, NormalizedContext } from "@/lib/types";

type Props = {
  value: ContextInput;
  normalized: NormalizedContext;
  onChange: (value: ContextInput) => void;
  onPreset: () => void;
  onRecommend: () => void;
  loading: boolean;
};

export function ContextForm({
  value,
  normalized,
  onChange,
  onPreset,
  onRecommend,
  loading,
}: Props) {
  const update = <K extends keyof ContextInput>(
    key: K,
    next: ContextInput[K],
  ) => onChange({ ...value, [key]: next });

  const chips = [
    `${value.temperatureC}°C · heat priority ${normalized.constraints.heatPriority}/5`,
    `Formality ${normalized.constraints.targetFormality}/5`,
    normalized.constraints.walkingComfort ? "Walkable shoes" : null,
    normalized.constraints.indoorLayer ? "Light indoor layer" : null,
    ...normalized.constraints.styleKeywords.slice(0, 2),
  ].filter(Boolean) as string[];

  return (
    <section className="context-panel" id="context">
      <div className="context-panel__intro">
        <p className="eyebrow eyebrow--light">02 · Today&apos;s context</p>
        <h2>Tell us about your day.</h2>
        <p>
          Weather, plans and how you want to feel become simple wardrobe rules.
        </p>
        <button className="preset-button" type="button" onClick={onPreset}>
          <Sparkles size={15} />
          Load example day
        </button>
      </div>

      <div className="context-form">
        <div className="context-form__weather">
          <label className="field field--compact">
            <span>
              <LocateFixed size={14} /> Location
            </span>
            <input value="Bucharest, RO" readOnly aria-label="Location" />
          </label>
          <label className="field field--temperature">
            <span>
              <SunMedium size={14} /> Outside
            </span>
            <span className="temperature-input">
              <input
                type="number"
                min={-20}
                max={55}
                value={value.temperatureC}
                onChange={(event) =>
                  update("temperatureC", Number(event.target.value))
                }
                aria-label="Temperature in Celsius"
              />
              <b>°C</b>
            </span>
          </label>
          <label className="field field--compact">
            <span>Condition</span>
            <select
              value={value.condition}
              onChange={(event) => update("condition", event.target.value)}
            >
              <option>Sunny</option>
              <option>Cloudy</option>
              <option>Rain</option>
              <option>Windy</option>
            </select>
          </label>
        </div>

        <label className="field">
          <span>
            <CalendarDays size={14} /> What is on your calendar?
          </span>
          <input
            value={value.event}
            onChange={(event) => update("event", event.target.value)}
            placeholder="Client review, dinner, studio day…"
          />
        </label>

        <label className="field">
          <span>
            <Sparkles size={14} /> How do you want to feel?
          </span>
          <textarea
            rows={3}
            value={value.intent}
            onChange={(event) => update("intent", event.target.value)}
            placeholder="Comfortable, expressive, professional…"
          />
        </label>

        <div className="constraint-box">
          <span className="constraint-box__label">
            What Wardrobe Advisor understood
          </span>
          <div className="constraint-chips">
            {chips.map((chip) => (
              <span key={chip}>{chip}</span>
            ))}
          </div>
        </div>

        <button
          className="button button--accent button--wide"
          type="button"
          onClick={onRecommend}
          disabled={loading}
        >
          {loading ? "Reading your wardrobe…" : "Find an outfit"}
          <span aria-hidden="true">↗</span>
        </button>
      </div>
    </section>
  );
}
