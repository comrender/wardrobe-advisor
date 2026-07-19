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
  const [weatherAuto, setWeatherAuto] = useState(true);
  const [calendarAuto, setCalendarAuto] = useState(true);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weather, setWeather] = useState<WeatherSnapshot>({
    temperatureC: value.temperatureC,
    condition: value.condition,
    location: "Bucharest, RO",
  });
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const update = <K extends keyof ContextInput>(
    key: K,
    next: ContextInput[K],
  ) => onChange({ ...value, [key]: next });

  const fetchWeather = useCallback(
    async (coordinates?: { latitude: number; longitude: number }) => {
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
        onNotice(
          "Could not refresh the weather. The last detected conditions are still shown.",
        );
      } finally {
        setWeatherLoading(false);
      }
    },
    [onNotice, onWeatherDetected],
  );

  useEffect(() => {
    void fetchWeather();
  }, [fetchWeather]);

  useEffect(() => {
    if (weatherAuto) return;
    setWeather((current) => ({
      ...current,
      temperatureC: value.temperatureC,
      condition: value.condition,
    }));
  }, [value.condition, value.temperatureC, weatherAuto]);

  useEffect(
    () => () => {
      recognitionRef.current?.stop();
    },
    [],
  );

  const toggleWeatherAuto = () => {
    if (weatherAuto) {
      setWeatherAuto(false);
      return;
    }

    setWeatherAuto(true);
    if (!navigator.geolocation) {
      void fetchWeather();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        void fetchWeather({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }),
      () => {
        onNotice(
          "Location access was not granted. Using the saved Bucharest location.",
        );
        void fetchWeather();
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 15 * 60 * 1000 },
    );
  };

  const loadPreset = () => {
    setWeatherAuto(false);
    onPreset();
    onNotice("Example day loaded. Weather Auto is paused for this scenario.");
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
        <h2>Your day, understood automatically.</h2>
        <p>
          Weather and calendar plans are already here. Add a quick direction
          by voice or text.
        </p>
        <button className="preset-button" type="button" onClick={loadPreset}>
          <Sparkles size={15} />
          Load example day
        </button>
      </div>

      <div className="context-form">
        <div
          className="context-auto-row"
          aria-label="Automatic weather context"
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
            Auto
          </button>
        </div>

        <div className="calendar-context">
          <div className="calendar-context__header">
            <span>
              <CalendarDays size={14} /> Today&apos;s calendar
            </span>
            <button
              className={`auto-toggle${calendarAuto ? " is-active" : ""}`}
              type="button"
              role="switch"
              aria-checked={calendarAuto}
              aria-label="Automatically sync calendar"
              onClick={() => setCalendarAuto((current) => !current)}
            >
              <span className="auto-toggle__track" aria-hidden="true">
                <i />
              </span>
              Auto
            </button>
          </div>
          {calendarAuto ? (
            <>
              <strong>{value.event}</strong>
              <small>Demo calendar synced · today</small>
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
