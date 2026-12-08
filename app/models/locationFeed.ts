import type { Geotag } from "./geotag";

export interface LocationFeedPost {
  id: string;
  authorId: string;
  title: string;
  description: string;
  imageUrl: string;
  location: Geotag;
  createdAt: number;
}

export interface LocationFeedFilter {
  regionName?: string;
  latitude?: number;
  longitude?: number;
  radiusKm?: number;
}

/**
 * Calculates distance between 2 latitude/longitude pairs using Haversine formula (in kilometers).
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371; // Earth's radius in kilometers
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Filters feed posts based on geographic region name or lat/lon radius proximity.
 */
export function filterPostsByLocation(
  posts: LocationFeedPost[],
  filter: LocationFeedFilter,
): LocationFeedPost[] {
  return posts.filter((post) => {
    if (!post.location) return false;

    // Filter by Region Name query
    if (filter.regionName && filter.regionName.trim() !== "") {
      const query = filter.regionName.trim().toLowerCase();
      const locationName =
        typeof post.location.name === "string"
        ? post.location.name.trim().toLowerCase()
        : "";

      if (!locationName || !locationName.includes(query)) {
        return false;
      }
    }

    // Filter by Latitude/Longitude radius with Number.isFinite & non-negative radius checks
    if (
      typeof filter.latitude === "number" &&
      Number.isFinite(filter.latitude) &&
      typeof filter.longitude === "number" &&
      Number.isFinite(filter.longitude) &&
      typeof filter.radiusKm === "number" &&
      Number.isFinite(filter.radiusKm) &&
      filter.radiusKm >= 0 &&
      typeof post.location.latitude === "number" &&
      Number.isFinite(post.location.latitude) &&
      typeof post.location.longitude === "number" &&
      Number.isFinite(post.location.longitude)
    ) {
      const distance = calculateHaversineDistanceKm(
        filter.latitude,
        filter.longitude,
        post.location.latitude,
        post.location.longitude,
      );
      if (distance > filter.radiusKm) return false;
    }

    return true;
  });
}
/** Default search radius used when the Map hands a point to the Location Feed. */
export const DEFAULT_NEARBY_RADIUS_KM = 50;
export const MAX_NEARBY_RADIUS_KM = 500;
const MAX_REGION_LENGTH = 100;

/** A Location Feed search, as carried in the page URL. */
export type LocationFeedSearch =
  | { kind: "region"; regionName: string }
  | {
      kind: "nearby";
      latitude: number;
      longitude: number;
      radiusKm: number;
      label: string;
    };

function parseNumber(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Reads a Location Feed search from URL parameters.
 * - `?region=Japan` searches by region name.
 * - `?lat=..&lng=..[&radiusKm=..][&name=..]` searches near a point (from the Map).
 * Returns null when there is no search or the parameters are invalid, so a
 * malformed link shows the empty search page instead of wrong results.
 */
export function parseLocationFeedSearch(
  params: URLSearchParams,
): LocationFeedSearch | null {
  const latitude = parseNumber(params.get("lat"));
  const longitude = parseNumber(params.get("lng"));

  if (params.has("lat") || params.has("lng")) {
    if (
      latitude === null ||
      longitude === null ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return null;
    }

    const radiusParam = parseNumber(params.get("radiusKm"));
    const radiusKm =
      radiusParam !== null && radiusParam > 0 && radiusParam <= MAX_NEARBY_RADIUS_KM
        ? radiusParam
        : DEFAULT_NEARBY_RADIUS_KM;

    const label =
      params.get("name")?.trim().slice(0, MAX_REGION_LENGTH) ||
      `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;

    return { kind: "nearby", latitude, longitude, radiusKm, label };
  }

  const regionName = params.get("region")?.trim().slice(0, MAX_REGION_LENGTH) ?? "";
  return regionName ? { kind: "region", regionName } : null;
}

/** Converts a URL search into the filter understood by filterPostsByLocation. */
export function toLocationFeedFilter(search: LocationFeedSearch): LocationFeedFilter {
  return search.kind === "region"
    ? { regionName: search.regionName }
    : {
        latitude: search.latitude,
        longitude: search.longitude,
        radiusKm: search.radiusKm,
      };
}

/** Builds the Location Feed link for posts near a point, used by Map markers. */
export function buildNearbyLocationFeedUrl(
  location: Geotag,
  radiusKm: number = DEFAULT_NEARBY_RADIUS_KM,
): string {
  const params = new URLSearchParams({
    lat: String(location.latitude),
    lng: String(location.longitude),
    radiusKm: String(radiusKm),
    name: location.name,
  });
  return `/locationFeed?${params.toString()}`;
}
