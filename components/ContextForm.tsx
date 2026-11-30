"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  LocateFixed,
  Mic,
  MicOff,
  Sparkles,
  SunMedium,
} from "lucide-react";

import type { ContextInput, NormalizedContext } from "@/lib/types";
import { ConstraintOverrides } from "@/components/ConstraintOverrides";

type WeatherSnapshot = {
  temperatureC: number;
  condition: string;
  location: string;
  fallback?: boolean;
};

type SpeechResultEvent = {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      [index: number]: { transcript: string };
    };
  };
};

type SpeechRecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

type Props = {
  value: ContextInput;
  normalized: NormalizedContext;
  onChange: (value: ContextInput) => void;
  onWeatherDetected: (
    weather: Pick<ContextInput, "temperatureC" | "condition">,
  ) => void;
  onPreset: () => void;
  onRecommend: () => void;
  onNotice: (message: string) => void;
  loading: boolean;
};

export function ContextForm({
  value,
  normalized,
  onChange,
  onWeatherDetected,
  onPreset,
  onRecommend,
  onNotice,
  loading,
}: Props) {
  const [weatherAuto, setWeatherAuto] = useState(false);
  const weatherSequence = useRef(0);
  const [calendarEditing, setCalendarEditing] = useState(false);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weather, setWeather] = useState<WeatherSnapshot>({
    temperatureC: value.temperatureC,
    condition: value.condition,
    location: "Example weather",
  });
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const update = <K extends keyof ContextInput>(
    key: K,
    next: ContextInput[K],
  ) => onChange({ ...value, [key]: next });

  const fetchWeather = useCallback(
    async (sequence: number, coordinates: { latitude: number; longitude: number }) => {
      setWeatherLoading(true);
      try {
        const params = new URLSearchParams();
        if (coordinates) {
          params.set("latitude", String(coordinates.latitude));
          params.set("longitude", String(coordinates.longitude));
        }
        const response = await fetch(
          `/api/weather${params.size ? `?${params.toString()}` : ""}`,
        );
        const next = (await response.json()) as WeatherSnapshot;
        if (sequence !== weatherSequence.current) return;
        if (
          !response.ok ||
          !Number.isFinite(next.temperatureC) ||
          !next.condition
        ) {
          throw new Error("Automatic weather was unavailable.");
        }
        setWeather(next);
        onWeatherDetected({
          temperatureC: next.temperatureC,
          condition: next.condition,
        });
        if (next.fallback) {
          onNotice(
            "Live weather was unavailable, so the saved Bucharest context is shown.",
          );
        }
      } catch {
        if (sequence !== weatherSequence.current) return;
        onNotice(
          "Could not refresh the weather. The last detected conditions are still shown.",
        );
      } finally {
        if (sequence === weatherSequence.current) setWeatherLoading(false);
      }
    },
    [onNotice, onWeatherDetected],
  );

  useEffect(() => {
    if (weatherAuto) return;
    setWeather((current) => ({
      ...current,
      temperatureC: value.temperatureC,
      condition: value.condition,
      location: current.location === "Current location" ? "Manual weather" : current.location,
    }));
  }, [value.condition, value.temperatureC, weatherAuto]);

  useEffect(
    () => () => {
      recognitionRef.current?.stop();
      weatherSequence.current += 1;
    },
    [],
  );

  const toggleWeatherAuto = () => {
    const sequence = ++weatherSequence.current;
    if (weatherAuto) {
      setWeatherLoading(false);
      setWeatherAuto(false);
      return;
    }

    if (!navigator.geolocation) {
      onNotice("Device location is not available in this browser. Enter weather manually.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (sequence !== weatherSequence.current) return;
        setWeatherAuto(true);
        void fetchWeather(sequence, {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      () => {
        if (sequence !== weatherSequence.current) return;
        setWeatherAuto(false);
        onNotice(
          "Location access was not granted. Enter weather manually or load the example day.",
        );
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 15 * 60 * 1000 },
    );
  };

  const loadPreset = () => {
    weatherSequence.current += 1;
    setWeatherLoading(false);
    setWeatherAuto(false);
    setWeather({
      temperatureC: 35,
      condition: "Sunny",
      location: "Example scenario",
    });
    onPreset();
    onNotice("Example day loaded. Weather can be adjusted below.");
  };

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }

    const recognitionConstructor = (
      window as typeof window & {
        SpeechRecognition?: SpeechRecognitionConstructor;
        webkitSpeechRecognition?: SpeechRecognitionConstructor;
      }
    ).SpeechRecognition ??
      (
        window as typeof window & {
          webkitSpeechRecognition?: SpeechRecognitionConstructor;
        }
      ).webkitSpeechRecognition;

    if (!recognitionConstructor) {
      onNotice(
        "Voice input is not available in this browser. You can still type your direction.",
      );
      return;
    }

    const recognition = new recognitionConstructor();
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      let transcript = "";
      for (
        let index = event.resultIndex;
        index < event.results.length;
        index += 1
      ) {
        transcript += event.results[index][0]?.transcript || "";
      }
      const direction = transcript.trim();
      if (direction) {
        update(
          "intent",
          [value.intent.trim(), direction].filter(Boolean).join(" "),
        );
      }
    };
    recognition.onerror = () => {
      onNotice(
        "I could not hear that direction. Please try again or type it.",
      );
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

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
        <h2>Your day, made explicit.</h2>
        <p>
          Start with an example day or add your weather and plans. Add a quick
          direction by voice or text.
        </p>
        <button className="preset-button" type="button" onClick={loadPreset}>
          <Sparkles size={15} />
          Load example day
        </button>
      </div>

      <div className="context-form">
        <div
          className="context-auto-row"
          aria-label="Weather context"
        >
          <div className="context-source-card">
            <span className="context-source-card__label">
              <LocateFixed size={14} /> Location
            </span>
            <strong>{weather.location}</strong>
          </div>
          <div className="context-source-card">
            <span className="context-source-card__label">
              <SunMedium size={14} /> Outside
            </span>
            <strong>{weatherLoading ? "…" : `${weather.temperatureC}°C`}</strong>
          </div>
          <div className="context-source-card">
            <span className="context-source-card__label">Condition</span>
            <strong>{weatherLoading ? "Detecting" : weather.condition}</strong>
          </div>
          <button
            className={`auto-toggle${weatherAuto ? " is-active" : ""}`}
            type="button"
            role="switch"
            aria-checked={weatherAuto}
            aria-label="Automatically detect weather"
            onClick={toggleWeatherAuto}
          >
            <span className="auto-toggle__track" aria-hidden="true">
              <i />
            </span>
            Use my location
          </button>
        </div>

        {!weatherAuto && (
          <div className="manual-weather" aria-label="Manual weather context">
            <label className="field">
              <span>Temperature °C</span>
              <input
                type="number"
                min="-50"
                max="60"
                value={value.temperatureC}
                onChange={(event) =>
                  update("temperatureC", Number(event.target.value) || 0)
                }
              />
            </label>
            <label className="field">
              <span>Conditions</span>
              <input
                value={value.condition}
                onChange={(event) => update("condition", event.target.value)}
                placeholder="Sunny, rain, windy…"
              />
            </label>
          </div>
        )}

        <div className="calendar-context">
          <div className="calendar-context__header">
            <span>
              <CalendarDays size={14} /> Today&apos;s calendar
            </span>
            <button
              className={`auto-toggle${calendarEditing ? " is-active" : ""}`}
              type="button"
              aria-pressed={calendarEditing}
              aria-label="Edit today’s plans"
              onClick={() => setCalendarEditing((current) => !current)}
            >
              <span className="auto-toggle__track" aria-hidden="true">
                <i />
              </span>
              {calendarEditing ? "Done" : "Edit"}
            </button>
          </div>
          {!calendarEditing ? (
            <>
              <strong>{value.event}</strong>
              <small>Saved in this browser · edit any time</small>
            </>
          ) : (
            <input
              value={value.event}
              onChange={(event) => update("event", event.target.value)}
              placeholder="Client review, dinner, studio day…"
              aria-label="Today's calendar plans"
            />
          )}
        </div>

        <div className="field voice-context">
          <span className="voice-context__header">
            <span>
              <Sparkles size={14} /> Give Wardrobe Advisor a direction
            </span>
            <button
              className={`voice-button${listening ? " is-listening" : ""}`}
              type="button"
              onClick={toggleVoice}
              aria-pressed={listening}
            >
              {listening ? <MicOff size={14} /> : <Mic size={14} />}
              {listening ? "Listening…" : "Talk"}
            </button>
          </span>
          <textarea
            rows={3}
            value={value.intent}
            onChange={(event) => update("intent", event.target.value)}
            placeholder="Try: I will walk a lot and want to feel creative but professional."
            aria-label="Direction for Wardrobe Advisor"
          />
        </div>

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

        <ConstraintOverrides value={value} onChange={onChange} />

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
