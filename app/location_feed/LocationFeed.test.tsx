// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";

import type { LocationFeedFilter, LocationFeedPost } from "../models/locationFeed";

const { mockGetLocationFeed } = vi.hoisted(() => ({
  mockGetLocationFeed: vi.fn(),
}));

vi.mock("../services/locationFeedService", () => ({
  getLocationFeed: mockGetLocationFeed,
}));

import { LocationFeed } from "./LocationFeed";

function makePost(
  id: string,
  title: string,
  name: string,
  latitude: number,
  longitude: number,
  createdAt: number,
  imageUrl = `https://example.test/${id}.jpg`,
): LocationFeedPost {
  return {
    id,
    authorId: "author-1",
    title,
    description: `${title} description`,
    imageUrl,
    location: { name, latitude, longitude },
    createdAt,
  };
}

// Mirrors the emulator seed data used in the Sprint 5 demo script.
const SEED: LocationFeedPost[] = [
  makePost("kyoto", "Sunset in Kyoto", "Kyoto, Japan", 35.0116, 135.7681, 300),
  makePost("lisbon", "Lisbon tram ride", "Lisbon, Portugal", 38.7223, -9.1393, 200),
  makePost("moher", "Cliffs of Moher", "County Clare, Ireland", 52.9715, -9.4309, 150, ""),
  makePost("shibuya", "Shibuya crossing", "Tokyo, Japan", 35.6595, 139.7005, 100),
];

/** Applies the real model filter so tests exercise the same matching as the service. */
async function fakeLocationFeed(filter: LocationFeedFilter) {
  const { filterPostsByLocation } = await import("../models/locationFeed");
  return filterPostsByLocation(SEED, filter).sort((a, b) => b.createdAt - a.createdAt);
}

function CurrentUrl() {
  const location = useLocation();
  return <div data-testid="current-url">{location.pathname + location.search}</div>;
}

function renderFeed(url = "/locationFeed") {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/locationFeed"
          element={
            <>
              <LocationFeed />
              <CurrentUrl />
            </>
          }
        />
        <Route path="/map" element={<CurrentUrl />} />
      </Routes>
    </MemoryRouter>,
  );
}

function searchFor(text: string) {
  const input = screen.getByLabelText("City or region");
  fireEvent.change(input, { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Search Region" }));
}

function cardTitles() {
  return screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent);
}

describe("LocationFeed", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetLocationFeed.mockImplementation(fakeLocationFeed);
  });

  afterEach(() => {
    cleanup();
  });

  it("starts with an empty search and does not query", () => {
    renderFeed();

    expect(screen.getByRole("heading", { name: "Location-Based Feed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search Region" })).toBeDisabled();
    expect(mockGetLocationFeed).not.toHaveBeenCalled();
  });

  // Sprint 5 demo script, step 2.
  it("finds both Japan posts, newest first, and records the search in the URL", async () => {
    renderFeed();
    searchFor("Japan");

    await waitFor(() => expect(cardTitles()).toEqual(["Sunset in Kyoto", "Shibuya crossing"]));
    expect(screen.getByText("📍 Kyoto, Japan")).toBeInTheDocument();
    expect(screen.getByTestId("current-url")).toHaveTextContent("/locationFeed?region=Japan");
    expect(mockGetLocationFeed).toHaveBeenCalledWith({ regionName: "Japan" });
  });

  // Sprint 5 demo script, step 3.
  it("finds only the Lisbon post", async () => {
    renderFeed();
    searchFor("Lisbon");

    await waitFor(() => expect(cardTitles()).toEqual(["Lisbon tram ride"]));
  });

  // Sprint 5 demo script, steps 4 and 5.
  it.each(["Nowhere", "Paris"])("shows the empty state for %s", async (region) => {
    renderFeed();
    searchFor(region);

    expect(
      await screen.findByText(`No travel posts found for "${region}".`),
    ).toBeInTheDocument();
    expect(cardTitles()).toEqual([]);
  });

  it("restores a region search from the URL on load", async () => {
    renderFeed("/locationFeed?region=Japan");

    await waitFor(() => expect(cardTitles()).toHaveLength(2));
    expect(screen.getByLabelText("City or region")).toHaveValue("Japan");
    expect(screen.getByRole("status")).toHaveTextContent('Showing posts for "Japan"');
  });

  it("runs a nearby search sent from the map", async () => {
    renderFeed("/locationFeed?lat=35.0116&lng=135.7681&radiusKm=50&name=Kyoto%2C+Japan");

    await waitFor(() => expect(cardTitles()).toEqual(["Sunset in Kyoto"]));
    expect(mockGetLocationFeed).toHaveBeenCalledWith({
      latitude: 35.0116,
      longitude: 135.7681,
      radiusKm: 50,
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing posts within 50 km of Kyoto, Japan",
    );
  });

  it("does not query for invalid coordinates in the URL", () => {
    renderFeed("/locationFeed?lat=123&lng=456");

    expect(mockGetLocationFeed).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("keeps the empty message tied to the submitted search while typing", async () => {
    renderFeed();
    searchFor("Paris");
    await screen.findByText('No travel posts found for "Paris".');

    fireEvent.change(screen.getByLabelText("City or region"), { target: { value: "Rome" } });

    expect(screen.getByText('No travel posts found for "Paris".')).toBeInTheDocument();
  });

  it("shows a placeholder instead of a broken image when a post has no photo", async () => {
    renderFeed();
    searchFor("Ireland");

    await waitFor(() => expect(cardTitles()).toEqual(["Cliffs of Moher"]));
    expect(screen.getByTestId("location-feed-no-photo")).toHaveTextContent("No photo");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("links each post to its location on the map", async () => {
    renderFeed();
    searchFor("Lisbon");

    const link = await screen.findByRole("link", { name: "View on map" });
    expect(link).toHaveAttribute(
      "href",
      "/map?lat=38.7223&lng=-9.1393&name=Lisbon%2C+Portugal",
    );
  });

  it("shows an error with Retry, and Retry re-runs the search", async () => {
    mockGetLocationFeed.mockRejectedValueOnce(new Error("offline"));

    renderFeed();
    searchFor("Japan");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to load location posts. Please try again.",
    );
    expect(screen.queryByText(/No travel posts found/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(cardTitles()).toHaveLength(2));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockGetLocationFeed).toHaveBeenCalledTimes(2);
  });

  it("re-runs the search when the same region is submitted again", async () => {
    renderFeed();
    searchFor("Japan");
    await waitFor(() => expect(mockGetLocationFeed).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(cardTitles()).toHaveLength(2));

    searchFor("Japan");

    await waitFor(() => expect(mockGetLocationFeed).toHaveBeenCalledTimes(2));
  });

  it("clears the search, results, and URL", async () => {
    renderFeed("/locationFeed?region=Japan");
    await waitFor(() => expect(cardTitles()).toHaveLength(2));

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

    await waitFor(() => expect(cardTitles()).toEqual([]));
    expect(screen.getByLabelText("City or region")).toHaveValue("");
    expect(screen.getByTestId("current-url")).toHaveTextContent(/^\/locationFeed$/);
  });

  it("ignores a slow earlier response after a newer search", async () => {
    let resolveSlow: (posts: LocationFeedPost[]) => void = () => {};
    mockGetLocationFeed
      .mockImplementationOnce(
        () => new Promise<LocationFeedPost[]>((resolve) => (resolveSlow = resolve)),
      )
      .mockImplementation(fakeLocationFeed);

    renderFeed();
    searchFor("Japan");
    await waitFor(() => expect(mockGetLocationFeed).toHaveBeenCalledTimes(1));

    // The submit button is disabled while loading, so change the URL via a new search form submit.
    fireEvent.change(screen.getByLabelText("City or region"), { target: { value: "Lisbon" } });
    fireEvent.submit(screen.getByRole("search"));
    await waitFor(() => expect(cardTitles()).toEqual(["Lisbon tram ride"]));

    resolveSlow(SEED.slice(0, 1));

    // The stale Japan response must not replace the Lisbon results.
    await new Promise((r) => setTimeout(r, 0));
    expect(cardTitles()).toEqual(["Lisbon tram ride"]);
  });

  it("links to the map", () => {
    renderFeed();

    expect(screen.getByRole("link", { name: "Explore posts on the map" })).toHaveAttribute(
      "href",
      "/map",
    );
  });
});
