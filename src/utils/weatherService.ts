import {HeatTier, SavedLocation, WeatherCache, WeatherHourPoint} from '../types/wellness';
import {toDateKey} from './wellnessEngine';

export interface GeocodingResult {
  id: number;
  name: string;
  country: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

async function fetchWithTimeout(
  url: string,
  options?: RequestInit,
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {...options, signal: controller.signal});
  } finally {
    clearTimeout(id);
  }
}

export async function searchLocations(query: string): Promise<GeocodingResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const parts = trimmed
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const cityPart = parts[0] ?? trimmed;
  const qualifier = parts.slice(1).join(' ').toLowerCase();

  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    cityPart
  )}&count=12&language=en&format=json`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error('Location search failed');
  const data = (await res.json()) as {results?: GeocodingResult[]};
  const results = data.results ?? [];

  if (!qualifier) return results.slice(0, 8);

  const scored = results
    .map((r) => {
      const hay = `${r.country ?? ''} ${r.admin1 ?? ''}`.toLowerCase();
      const matches = hay.includes(qualifier) ? 1 : 0;
      return {r, matches};
    })
    .sort((a, b) => b.matches - a.matches);

  return scored.map((s) => s.r).slice(0, 8);
}

export async function reverseLookupLocationName(
  lat: number,
  lon: number
): Promise<{name: string; country: string; admin1?: string}> {
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`;
    const res = await fetchWithTimeout(url);
    if (res.ok) {
      const data = (await res.json()) as {
        city?: string;
        locality?: string;
        principalSubdivision?: string;
        countryName?: string;
      };
      const name = data.city || data.locality || data.principalSubdivision;
      if (name) {
        return {
          name,
          country: data.countryName || '',
          admin1: data.principalSubdivision,
        };
      }
    }
  } catch {
    // Try Nominatim fallback below
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}`;
    const res = await fetchWithTimeout(url, {headers: {'Accept-Language': 'en'}});
    if (res.ok) {
      const data = (await res.json()) as {
        address?: {
          city?: string;
          town?: string;
          village?: string;
          state?: string;
          country?: string;
        };
      };
      const addr = data.address ?? {};
      return {
        name: addr.city || addr.town || addr.village || addr.state || 'Current Location',
        country: addr.country || '',
        admin1: addr.state,
      };
    }
  } catch {
    // Fallback below
  }
  return {name: `${lat.toFixed(2)}, ${lon.toFixed(2)}`, country: 'GPS'};
}

function tempToHourlyBoostRateMl(apparentC: number): number {
  if (apparentC >= 35) return 700;
  if (apparentC >= 30) return 500;
  if (apparentC >= 26) return 300;
  if (apparentC >= 21) return 150;
  return 0;
}

function tempToTier(apparentC: number): HeatTier {
  if (apparentC >= 31) return 'hot';
  if (apparentC >= 25) return 'warm';
  if (apparentC >= 18) return 'moderate';
  return 'cool';
}

export function weatherCodeToLabel(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code <= 48) return 'Foggy';
  if (code <= 67) return 'Rainy';
  if (code <= 77) return 'Snowy';
  if (code <= 82) return 'Showers';
  return 'Stormy';
}

/**
 * Solves the cool-then-hot or hot-then-cool daily transition problem:
 * Computes a time-weighted heat boost across today's hourly curve (experienced hours + remaining daytime forecast).
 */
export async function fetchDynamicWeather(
  location: SavedLocation,
  wakeHHmm: string,
  bedHHmm: string
): Promise<WeatherCache> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&current=temperature_2m,apparent_temperature,weather_code&hourly=temperature_2m,apparent_temperature&forecast_days=1&timezone=auto`;

  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error('Unable to fetch local weather');

  const data = (await res.json()) as {
    current?: {
      temperature_2m?: number;
      apparent_temperature?: number;
      weather_code?: number;
    };
    hourly?: {
      time?: string[];
      temperature_2m?: number[];
      apparent_temperature?: number[];
    };
  };

  const now = new Date();
  const currentHour = now.getHours();
  const currentTempC = Math.round(data.current?.temperature_2m ?? 22);
  const apparentTempC = Math.round(data.current?.apparent_temperature ?? currentTempC);
  const weatherCode = data.current?.weather_code ?? 0;

  const times = data.hourly?.time ?? [];
  const temps = data.hourly?.temperature_2m ?? [];
  const apparents = data.hourly?.apparent_temperature ?? temps;

  const hourlyCurve: WeatherHourPoint[] = times.map((t, i) => ({
    hour: new Date(t).getHours(),
    tempC: Math.round(temps[i] ?? currentTempC),
    apparentTempC: Math.round(apparents[i] ?? apparentTempC),
  }));

  const wakeH = parseInt(wakeHHmm.split(':')[0] ?? '7', 10);
  let bedH = parseInt(bedHHmm.split(':')[0] ?? '23', 10);
  if (bedH <= wakeH) bedH = 23;

  const awakePoints = hourlyCurve.filter((p) => p.hour >= wakeH && p.hour <= bedH);
  const evalPoints = awakePoints.length > 0 ? awakePoints : hourlyCurve;

  const peakTempC =
    evalPoints.length > 0
      ? Math.max(...evalPoints.map((p) => p.apparentTempC))
      : apparentTempC;
  const minTempC =
    evalPoints.length > 0
      ? Math.min(...evalPoints.map((p) => p.apparentTempC))
      : apparentTempC;

  // Weight each awake hour equally so cool morning -> hot afternoon scales up proportionally,
  // while hot afternoon -> cool evening preserves only the hot hours already lived through.
  const totalRate = evalPoints.reduce(
    (sum, p) => sum + tempToHourlyBoostRateMl(p.apparentTempC),
    0
  );
  const avgRate = evalPoints.length > 0 ? totalRate / evalPoints.length : tempToHourlyBoostRateMl(apparentTempC);
  const dynamicHeatBoostMl = Math.round(avgRate / 25) * 25;

  const pastPoints = evalPoints.filter((p) => p.hour <= currentHour);
  const futurePoints = evalPoints.filter((p) => p.hour > currentHour);
  const pastMax = pastPoints.length > 0 ? Math.max(...pastPoints.map((p) => p.apparentTempC)) : apparentTempC;
  const futureMax = futurePoints.length > 0 ? Math.max(...futurePoints.map((p) => p.apparentTempC)) : apparentTempC;

  let transitionNote = `Steady ${tempToTier(apparentTempC)} conditions today`;
  if (futureMax - apparentTempC >= 5) {
    transitionNote = `Cooler now (${currentTempC}°C) · Heating to ${futureMax}°C later — goal adjusted`;
  } else if (pastMax - apparentTempC >= 5) {
    transitionNote = `Cooled down to ${currentTempC}°C after ${pastMax}°C peak — keeping earlier heat boost`;
  } else if (peakTempC >= 30) {
    transitionNote = `Warm peak (${peakTempC}°C) factored into today's target`;
  }

  return {
    fetchedAt: now.toISOString(),
    dateKey: toDateKey(now),
    locationName: location.name,
    country: location.country,
    currentTempC,
    apparentTempC,
    peakTempC,
    minTempC,
    weatherCode,
    heatTier: tempToTier(Math.max(apparentTempC, Math.round((apparentTempC + peakTempC) / 2))),
    dynamicHeatBoostMl,
    hourlyCurve,
    transitionNote,
  };
}
