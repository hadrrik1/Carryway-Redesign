import { PackageListing, TravelTrip } from '../types/models';

const MS_PER_DAY = 86_400_000;

const CITY_ALIASES: Record<string, string> = {
  nyc: 'new york',
  'new york city': 'new york',
  manhattan: 'new york',
  brooklyn: 'new york',
  queens: 'new york',
  bronx: 'new york',
  jfk: 'new york',
  lga: 'new york',
  ewr: 'new york',
  yyz: 'toronto',
  ytz: 'toronto',
  pearson: 'toronto',
  gta: 'toronto',
  yul: 'montreal',
  bos: 'boston',
  logan: 'boston',
  ord: 'chicago',
  mdw: 'chicago',
  chi: 'chicago',
  la: 'los angeles',
  lax: 'los angeles',
  sf: 'san francisco',
  sfo: 'san francisco',
  dc: 'washington',
  'washington dc': 'washington',
  'washington d c': 'washington',
  iad: 'washington',
  dca: 'washington',
  yvr: 'vancouver',
  yow: 'ottawa',
  yyc: 'calgary',
  lhr: 'london',
  lgw: 'london',
  cdg: 'paris',
  ory: 'paris',
  del: 'delhi',
  'new delhi': 'delhi',
  bom: 'mumbai',
  bombay: 'mumbai',
  blr: 'bengaluru',
  bangalore: 'bengaluru',
};

function normalizeToken(raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[()[\].]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';
  return CITY_ALIASES[cleaned] || cleaned;
}

function extractCityCandidates(rawCity: string): string[] {
  const candidates = new Set<string>();
  const trimmed = rawCity.trim();
  if (!trimmed) return [];

  // Split multi-city or slash-delimited labels (e.g. "Newark / NYC")
  const slashParts = trimmed.split(/\s*[/|]\s*/);
  for (const part of slashParts) {
    const fullNorm = normalizeToken(part);
    if (fullNorm) candidates.add(fullNorm);

    // Also take primary city name before comma (e.g. "New York, NY" -> "new york")
    const beforeComma = part.split(',')[0] || '';
    const primaryNorm = normalizeToken(beforeComma);
    if (primaryNorm) candidates.add(primaryNorm);
  }

  return Array.from(candidates);
}

/**
 * Matches two city names flexibly:
 * - Case-insensitive, ignores accents & extra whitespace
 * - Handles "New York, NY" vs "New York" and "Toronto, ON, Canada" vs "Toronto"
 * - Handles common aliases/airport codes ("NYC", "New York City", "JFK" -> "New York"; "YYZ" -> "Toronto")
 * - Handles whole-word metro containment ("Downtown Toronto" <-> "Toronto")
 */
export function citiesMatch(cityA: string, cityB: string): boolean {
  const listA = extractCityCandidates(cityA);
  const listB = extractCityCandidates(cityB);
  if (listA.length === 0 || listB.length === 0) return false;

  for (const a of listA) {
    for (const b of listB) {
      if (a === b) return true;
      // Whole-word containment for metro descriptors (min 3 chars to avoid short false positives)
      if (a.length >= 3 && b.length >= 3) {
        const paddedA = ` ${a} `;
        const paddedB = ` ${b} `;
        if (paddedA.includes(paddedB) || paddedB.includes(paddedA)) {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * Matches a user-typed city search query against a city field.
 * Supports partial prefix/substring typing ("New") as well as aliases ("NYC" -> "New York").
 */
export function cityMatchesQuery(city: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (city.toLowerCase().includes(q)) return true;
  return citiesMatch(city, query);
}

/**
 * Parses a date string into UTC midnight milliseconds.
 * Supports YYYY-MM-DD, YYYY-M-D, YYYY/M/D, MM/DD/YYYY, ISO timestamps, and readable date strings.
 */
export function parseDateToUtcDayMs(dateStr: string): number {
  const trimmed = (dateStr || '').trim();
  if (!trimmed) return NaN;

  // Match YYYY-MM-DD or YYYY/M/D (optionally followed by T...)
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|T|\s)/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return Date.UTC(year, month - 1, day);
    }
  }

  // Match MM/DD/YYYY or MM-DD-YYYY
  const usMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (usMatch) {
    const month = Number(usMatch[1]);
    const day = Number(usMatch[2]);
    const year = Number(usMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return Date.UTC(year, month - 1, day);
    }
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return NaN;
  return Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

export function formatUtcDayMsToIso(ms: number): string {
  if (Number.isNaN(ms)) return '';
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Computes signed day difference between a target date and a [startMs, endMs] range.
 * - Returns 0 if target falls within [startMs, endMs]
 * - Returns negative days if target is before startMs
 * - Returns positive days if target is after endMs
 */
export function computeDayDiffFromRange(
  targetMs: number,
  startMs: number,
  endMs?: number,
): number {
  const effectiveEnd =
    endMs !== undefined && !Number.isNaN(endMs) && endMs >= startMs ? endMs : startMs;

  if (targetMs >= startMs && targetMs <= effectiveEnd) {
    return 0;
  }
  if (targetMs < startMs) {
    return Math.round((targetMs - startMs) / MS_PER_DAY);
  }
  return Math.round((targetMs - effectiveEnd) / MS_PER_DAY);
}

export function getWindowRangeLabel(
  departureDate: string,
  arrivalDate?: string,
  windowDays = 15,
): string {
  const depMs = parseDateToUtcDayMs(departureDate);
  if (Number.isNaN(depMs)) return departureDate;
  const arrMs = arrivalDate ? parseDateToUtcDayMs(arrivalDate) : depMs;
  const endMs = !Number.isNaN(arrMs) && arrMs >= depMs ? arrMs : depMs;
  const minStr = formatUtcDayMsToIso(depMs - windowDays * MS_PER_DAY);
  const maxStr = formatUtcDayMsToIso(endMs + windowDays * MS_PER_DAY);
  return `${minStr} to ${maxStr}`;
}

export function formatDayOffsetShort(dayDiff: number): string {
  if (dayDiff === 0) return 'Same day';
  const abs = Math.abs(dayDiff);
  return dayDiff < 0
    ? `${abs} day${abs === 1 ? '' : 's'} before`
    : `${abs} day${abs === 1 ? '' : 's'} after`;
}

export interface TripPackageMatch {
  trip: TravelTrip;
  dayDiff: number;
}

/**
 * Finds the closest active travel route owned by the traveler that matches
 * a package listing's corridor (origin -> destination) within ±windowDays.
 */
export function findMatchingTripForPackage(
  pkg: PackageListing,
  myTrips: TravelTrip[],
  windowDays = 15,
): TripPackageMatch | null {
  const pkgMs = parseDateToUtcDayMs(pkg.preferredPickupDate);
  if (Number.isNaN(pkgMs)) return null;

  let best: TripPackageMatch | null = null;

  for (const trip of myTrips) {
    if (trip.status !== 'active') continue;
    if (
      !citiesMatch(trip.originCity, pkg.originCity) ||
      !citiesMatch(trip.destinationCity, pkg.destinationCity)
    ) {
      continue;
    }

    const depMs = parseDateToUtcDayMs(trip.departureDate);
    if (Number.isNaN(depMs)) continue;
    const arrMs = parseDateToUtcDayMs(trip.arrivalDate);

    const dayDiff = computeDayDiffFromRange(pkgMs, depMs, arrMs);
    if (Math.abs(dayDiff) <= windowDays) {
      if (!best || Math.abs(dayDiff) < Math.abs(best.dayDiff)) {
        best = { trip, dayDiff };
      }
    }
  }

  return best;
}

export interface PackageTripMatch {
  pkg: PackageListing;
  dayDiff: number;
}

/**
 * Finds the closest open package listing owned by the sender that matches
 * an active traveler's route (origin -> destination) within ±windowDays.
 */
export function findMatchingPackageForTrip(
  trip: TravelTrip,
  myPackages: PackageListing[],
  windowDays = 15,
): PackageTripMatch | null {
  const depMs = parseDateToUtcDayMs(trip.departureDate);
  if (Number.isNaN(depMs)) return null;
  const arrMs = parseDateToUtcDayMs(trip.arrivalDate);

  let best: PackageTripMatch | null = null;

  for (const pkg of myPackages) {
    if (pkg.status !== 'open') continue;
    if (
      !citiesMatch(trip.originCity, pkg.originCity) ||
      !citiesMatch(trip.destinationCity, pkg.destinationCity)
    ) {
      continue;
    }

    const pkgMs = parseDateToUtcDayMs(pkg.preferredPickupDate);
    if (Number.isNaN(pkgMs)) continue;

    // Signed offset of trip relative to the sender's preferred pickup date
    const dayDiff = -computeDayDiffFromRange(pkgMs, depMs, arrMs);
    if (Math.abs(dayDiff) <= windowDays) {
      if (!best || Math.abs(dayDiff) < Math.abs(best.dayDiff)) {
        best = { pkg, dayDiff };
      }
    }
  }

  return best;
}

/**
 * Checks whether a trip's travel dates fall within ±windowDays of a reference date string.
 */
export function isTripWithinDaysOfDate(
  trip: TravelTrip,
  targetDateStr: string,
  windowDays = 15,
): boolean {
  const targetMs = parseDateToUtcDayMs(targetDateStr);
  const depMs = parseDateToUtcDayMs(trip.departureDate);
  if (Number.isNaN(targetMs) || Number.isNaN(depMs)) return true;
  const arrMs = parseDateToUtcDayMs(trip.arrivalDate);
  const dayDiff = computeDayDiffFromRange(targetMs, depMs, arrMs);
  return Math.abs(dayDiff) <= windowDays;
}
