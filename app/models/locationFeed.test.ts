import { describe, expect, it } from "vitest";

import {
  buildNearbyLocationFeedUrl,
  DEFAULT_NEARBY_RADIUS_KM,
  filterPostsByLocation,
  parseLocationFeedSearch,
  toLocationFeedFilter,
  type LocationFeedPost,
} from "./locationFeed";

const params = (query: string) => new URLSearchParams(query);

function post(id: string, name: string, latitude: number, longitude: number): LocationFeedPost {
  return {
    id,
    authorId: "a",
    title: id,
    description: "",
    imageUrl: "",
    location: { name, latitude, longitude },
    createdAt: 1,
  };
}

describe("parseLocationFeedSearch", () => {
  it("returns null when there is no search", () => {
    expect(parseLocationFeedSearch(params(""))).toBeNull();
    expect(parseLocationFeedSearch(params("region=%20%20"))).toBeNull();
  });

  it("reads a trimmed region search", () => {
    expect(parseLocationFeedSearch(params("region=%20Japan%20"))).toEqual({
      kind: "region",
      regionName: "Japan",
    });
  });

  it("caps region length at 100 characters", () => {
    const search = parseLocationFeedSearch(params(`region=${"a".repeat(150)}`));
    expect(search).toEqual({ kind: "region", regionName: "a".repeat(100) });
  });

  it("reads a nearby search sent from the map", () => {
    expect(
      parseLocationFeedSearch(params("lat=35.0116&lng=135.7681&radiusKm=25&name=Kyoto")),
    ).toEqual({
      kind: "nearby",
      latitude: 35.0116,
      longitude: 135.7681,
      radiusKm: 25,
      label: "Kyoto",
    });
  });

  it("prefers coordinates over a region when both are present", () => {
    expect(parseLocationFeedSearch(params("region=Paris&lat=1&lng=2"))?.kind).toBe("nearby");
  });

  it("uses the default radius when it is missing, zero, negative, too large, or not a number", () => {
    for (const radius of ["", "0", "-5", "100000", "abc"]) {
      const search = parseLocationFeedSearch(params(`lat=1&lng=2&radiusKm=${radius}`));
      expect(search).toMatchObject({ kind: "nearby", radiusKm: DEFAULT_NEARBY_RADIUS_KM });
    }
  });

  it("labels a nameless point with its coordinates", () => {
    expect(parseLocationFeedSearch(params("lat=1.5&lng=-2.25"))).toMatchObject({
      label: "1.5000, -2.2500",
    });
  });

  it.each([
    ["lat=123&lng=456"],
    ["lat=91&lng=0"],
    ["lat=0&lng=-181"],
    ["lat=abc&lng=0"],
    ["lat=&lng="],
    ["lat=10"],
    ["lng=10&region=Japan"],
  ])("rejects invalid coordinates (%s)", (query) => {
    expect(parseLocationFeedSearch(params(query))).toBeNull();
  });
});

describe("toLocationFeedFilter", () => {
  it("maps region and nearby searches to service filters", () => {
    expect(toLocationFeedFilter({ kind: "region", regionName: "Japan" })).toEqual({
      regionName: "Japan",
    });
    expect(
      toLocationFeedFilter({ kind: "nearby", latitude: 1, longitude: 2, radiusKm: 50, label: "x" }),
    ).toEqual({ latitude: 1, longitude: 2, radiusKm: 50 });
  });
});

describe("buildNearbyLocationFeedUrl", () => {
  it("round-trips through parseLocationFeedSearch", () => {
    const url = buildNearbyLocationFeedUrl({
      name: "Kyoto, Japan",
      latitude: 35.0116,
      longitude: 135.7681,
    });

    expect(url).toBe("/locationFeed?lat=35.0116&lng=135.7681&radiusKm=50&name=Kyoto%2C+Japan");
    expect(parseLocationFeedSearch(new URL(url, "http://x").searchParams)).toEqual({
      kind: "nearby",
      latitude: 35.0116,
      longitude: 135.7681,
      radiusKm: 50,
      label: "Kyoto, Japan",
    });
  });
});

describe("filterPostsByLocation with a nearby search", () => {
  const kyoto = post("kyoto", "Kyoto, Japan", 35.0116, 135.7681);
  const tokyo = post("tokyo", "Tokyo, Japan", 35.6595, 139.7005); // ~370 km from Kyoto
  const lisbon = post("lisbon", "Lisbon, Portugal", 38.7223, -9.1393);

  it("keeps only posts inside the radius", () => {
    const filter = toLocationFeedFilter(
      parseLocationFeedSearch(params("lat=35.0116&lng=135.7681&radiusKm=50"))!,
    );
    expect(filterPostsByLocation([kyoto, tokyo, lisbon], filter).map((p) => p.id)).toEqual([
      "kyoto",
    ]);
  });

  it("widens to include Tokyo with a 500 km radius", () => {
    const filter = toLocationFeedFilter(
      parseLocationFeedSearch(params("lat=35.0116&lng=135.7681&radiusKm=500"))!,
    );
    expect(filterPostsByLocation([kyoto, tokyo, lisbon], filter).map((p) => p.id)).toEqual([
      "kyoto",
      "tokyo",
    ]);
  });
});
