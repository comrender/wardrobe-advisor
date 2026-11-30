import { weatherConditionFromCode } from "../weather";
import { jsonResponse } from "../http";

const BUCHAREST = {
  latitude: 44.43,
  longitude: 26.1,
  label: "Bucharest, RO",
};

function validCoordinate(value: string | null, min: number, max: number) {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max
    ? parsed
    : null;
}

const coarseCoordinate = (value: number) => Math.round(value * 100) / 100;

export async function handleWeatherRequest(request: Request) {
  const requestUrl = new URL(request.url);
  const suppliedLatitude = validCoordinate(
    requestUrl.searchParams.get("latitude"),
    -90,
    90,
  );
  const suppliedLongitude = validCoordinate(
    requestUrl.searchParams.get("longitude"),
    -180,
    180,
  );
  const hasDeviceLocation =
    suppliedLatitude !== null && suppliedLongitude !== null;
  const latitude = coarseCoordinate(
    hasDeviceLocation ? suppliedLatitude : BUCHAREST.latitude,
  );
  const longitude = coarseCoordinate(
    hasDeviceLocation ? suppliedLongitude : BUCHAREST.longitude,
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);

  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", String(latitude));
    url.searchParams.set("longitude", String(longitude));
    url.searchParams.set("current", "temperature_2m,weather_code");
    url.searchParams.set("timezone", "auto");

    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("Weather provider rejected the request.");

    const data = (await response.json()) as {
      current?: {
        temperature_2m?: unknown;
        weather_code?: unknown;
        time?: unknown;
      };
    };
    const rawTemperature = data.current?.temperature_2m;
    const rawWeatherCode = data.current?.weather_code;
    if (
      typeof rawTemperature !== "number" ||
      !Number.isFinite(rawTemperature) ||
      typeof rawWeatherCode !== "number" ||
      !Number.isFinite(rawWeatherCode)
    ) {
      throw new Error("Weather provider returned incomplete conditions.");
    }

    return jsonResponse({
      temperatureC: Math.round(rawTemperature),
      condition: weatherConditionFromCode(rawWeatherCode),
      location: hasDeviceLocation ? "Approximate current location" : BUCHAREST.label,
      observedAt:
        typeof data.current?.time === "string" ? data.current.time : undefined,
      fallback: false,
    });
  } catch {
    return jsonResponse({
      temperatureC: 35,
      condition: "Sunny",
      location: BUCHAREST.label,
      fallback: true,
    });
  } finally {
    clearTimeout(timeout);
  }
}
