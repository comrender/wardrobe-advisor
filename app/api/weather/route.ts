import { NextRequest, NextResponse } from "next/server";

import { weatherConditionFromCode } from "@/lib/weather";

export const runtime = "nodejs";

const BUCHAREST = {
  latitude: 44.4268,
  longitude: 26.1025,
  label: "Bucharest, RO",
};

function coordinate(
  value: string | null,
  fallback: number,
  min: number,
  max: number,
) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max
    ? parsed
    : fallback;
}

export async function GET(request: NextRequest) {
  const latitude = coordinate(
    request.nextUrl.searchParams.get("latitude"),
    BUCHAREST.latitude,
    -90,
    90,
  );
  const longitude = coordinate(
    request.nextUrl.searchParams.get("longitude"),
    BUCHAREST.longitude,
    -180,
    180,
  );
  const usingDeviceLocation =
    request.nextUrl.searchParams.has("latitude") &&
    request.nextUrl.searchParams.has("longitude");

  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", String(latitude));
    url.searchParams.set("longitude", String(longitude));
    url.searchParams.set("current", "temperature_2m,weather_code");
    url.searchParams.set("timezone", "auto");

    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      next: { revalidate: 900 },
    });
    if (!response.ok) {
      throw new Error(`Weather service returned ${response.status}.`);
    }

    const data = (await response.json()) as {
      current?: {
        temperature_2m?: unknown;
        weather_code?: unknown;
        time?: unknown;
      };
    };
    const temperature = Number(data.current?.temperature_2m);
    const weatherCode = Number(data.current?.weather_code);
    if (!Number.isFinite(temperature) || !Number.isFinite(weatherCode)) {
      throw new Error("Weather service returned incomplete conditions.");
    }

    return NextResponse.json({
      temperatureC: Math.round(temperature),
      condition: weatherConditionFromCode(weatherCode),
      location: usingDeviceLocation ? "Current location" : BUCHAREST.label,
      observedAt:
        typeof data.current?.time === "string" ? data.current.time : undefined,
      fallback: false,
    });
  } catch (error) {
    console.error("Automatic weather lookup failed", error);
    return NextResponse.json({
      temperatureC: 35,
      condition: "Sunny",
      location: BUCHAREST.label,
      fallback: true,
    });
  }
}
