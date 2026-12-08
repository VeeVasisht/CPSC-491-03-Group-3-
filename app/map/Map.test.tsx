import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router";

import type { LocationFeedPost } from "../models/locationFeed";

const { mockGetLocationFeed } = vi.hoisted(() => ({
  mockGetLocationFeed: vi.fn(),
}));

vi.mock("../services/locationFeedService", () => ({
  getLocationFeed: mockGetLocationFeed,
}));

import { BaseMap, parseMapTarget } from "./Map";

function renderMap(url = "/map") {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <BaseMap />
    </MemoryRouter>,
  );
}

function makePost(
  id: string,
  name: string,
  latitude: number,
  longitude: number,
): LocationFeedPost {
  return {
    id,
    authorId: "author-1",
    title: `Post ${id}`,
    description: "",
    imageUrl: "",
    location: { name, latitude, longitude },
    createdAt: 1,
  };
}

const { mockSetView, mockFitBounds, mockMap } = vi.hoisted(() => {
  const mockSetView = vi.fn();
  const mockFitBounds = vi.fn();

  return {
    mockSetView,
    mockFitBounds,
    mockMap: {
      setView: mockSetView,
      fitBounds: mockFitBounds,
    },
  };
});

vi.mock("react-leaflet", () => ({
  MapContainer: ({
    children,
    center,
    zoom,
  }: {
    children: React.ReactNode;
    center: [number, number];
    zoom: number;
  }) => (
    <div
      data-testid="map-container"
      data-center={JSON.stringify(center)}
      data-zoom={zoom}
    >
      {children}
    </div>
  ),

  TileLayer: () => <div data-testid="tile-layer" />,

  // Each marker kind sets pathOptions.className, which doubles as its test id.
  CircleMarker: ({
    children,
    center,
    pathOptions,
  }: {
    children: React.ReactNode;
    center: [number, number];
    pathOptions?: { className?: string };
  }) => (
    <div
      data-testid={pathOptions?.className ?? "circle-marker"}
      data-center={JSON.stringify(center)}
    >
      {children}
    </div>
  ),

  Popup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,

  // IMPORTANT: always return the same object
  useMap: () => mockMap,
}));

vi.mock("leaflet", () => {
  const controls: HTMLElement[] = [];

  class MockControl {
    onAdd!: () => HTMLElement;

    addTo() {
      const element = this.onAdd();
      controls.push(element);
      document.body.appendChild(element);

      return this;
    }

    remove() {
      const element = controls.pop();
      element?.remove();
    }
  }

  return {
    default: {
      Control: {
        extend: (definition: Record<string, unknown>) => {
          return class extends MockControl {
            options = definition.options;

            constructor() {
              super();

              if (typeof definition.onAdd === "function") {
                this.onAdd = definition.onAdd as () => HTMLElement;
              }
            }
          };
        },
      },

      DomUtil: {
        create: (_tagName: string, className: string) => {
          const button = document.createElement("button");
          button.className = className;

          return button;
        },
      },

      DomEvent: {
        disableClickPropagation: vi.fn(),

        on: (element: HTMLElement, event: string, handler: EventListener) => {
          element.addEventListener(event, handler);
        },
      },
    },
  };
});

describe("BaseMap", () => {
  let getCurrentPositionMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();

    mockGetLocationFeed.mockResolvedValue([]);

    getCurrentPositionMock = vi.fn();

    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: getCurrentPositionMock,
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders the base map using the default center", () => {
    renderMap();

    const map = screen.getByTestId("map-container");

    expect(map).toBeInTheDocument();
    expect(screen.getByTestId("tile-layer")).toBeInTheDocument();

    expect(map).toHaveAttribute(
      "data-center",
      JSON.stringify([34.0522, -118.2437]),
    );

    expect(map).toHaveAttribute("data-zoom", "11");
  });

  it("requests the user's current location", () => {
    renderMap();

    expect(getCurrentPositionMock).toHaveBeenCalledOnce();
  });

  it("centers the map on the user's location when permission is granted", async () => {
    const getCurrentPosition = vi.fn((success) => {
      success({
        coords: {
          latitude: 33.8883,
          longitude: -118.309,
        },
      });
    });

    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition,
      },
    });

    renderMap();

    await waitFor(() => {
      expect(mockSetView).toHaveBeenCalledWith([33.8883, -118.309], 14);
    });
  });

  it("displays a marker at the user's current location", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success) => {
          success({
            coords: {
              latitude: 33.8883,
              longitude: -118.309,
            },
          });
        }),
      },
    });

    renderMap();

    const marker = await screen.findByTestId("user-location-marker");

    expect(marker).toHaveAttribute(
      "data-center",
      JSON.stringify([33.8883, -118.309]),
    );

    expect(screen.getByText("You are here")).toBeInTheDocument();
  });

  it("keeps the default map state when location permission is denied", async () => {
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});

    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((_success, error) => {
          error({
            code: 1,
            message: "User denied Geolocation",
          });
        }),
      },
    });

    renderMap();

    await waitFor(() => {
      expect(consoleWarn).toHaveBeenCalledWith(
        "Unable to get user's location:",
        "User denied Geolocation",
      );
    });

    expect(mockSetView).not.toHaveBeenCalled();

    consoleWarn.mockRestore();
  });

  it("recenters the map when the recenter button is clicked", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success) => {
          success({
            coords: {
              latitude: 33.8883,
              longitude: -118.309,
            },
          });
        }),
      },
    });

    renderMap();

    const recenterButton = await screen.findByRole("button", {
      name: "Recenter map on my location",
    });

    // Clear the initial setView call caused by obtaining
    // the user's location.
    mockSetView.mockClear();

    fireEvent.click(recenterButton);

    expect(mockSetView).toHaveBeenCalledOnce();

    expect(mockSetView).toHaveBeenCalledWith([33.8883, -118.309], 14);
  });

  it("shows a marker for each geotagged post with a link to nearby posts", async () => {
    mockGetLocationFeed.mockResolvedValue([
      makePost("kyoto", "Kyoto, Japan", 35.0116, 135.7681),
      makePost("lisbon", "Lisbon, Portugal", 38.7223, -9.1393),
    ]);

    renderMap();

    const markers = await screen.findAllByTestId("post-marker");
    expect(markers).toHaveLength(2);
    expect(markers[0]).toHaveAttribute(
      "data-center",
      JSON.stringify([35.0116, 135.7681]),
    );
    expect(mockGetLocationFeed).toHaveBeenCalledWith({});
    expect(screen.getByText("2 posts on the map")).toBeInTheDocument();

    const links = screen.getAllByRole("link", { name: "View posts near here" });
    expect(links[0]).toHaveAttribute(
      "href",
      "/locationFeed?lat=35.0116&lng=135.7681&radiusKm=50&name=Kyoto%2C+Japan",
    );
  });

  it("fits the map to every post when Show all posts is clicked", async () => {
    mockGetLocationFeed.mockResolvedValue([
      makePost("kyoto", "Kyoto, Japan", 35.0116, 135.7681),
      makePost("lisbon", "Lisbon, Portugal", 38.7223, -9.1393),
    ]);

    renderMap();

    const button = await screen.findByRole("button", { name: "Show all posts" });
    expect(mockFitBounds).not.toHaveBeenCalled();

    fireEvent.click(button);

    expect(mockFitBounds).toHaveBeenCalledWith(
      [
        [35.0116, 135.7681],
        [38.7223, -9.1393],
      ],
      { padding: [40, 40], maxZoom: 12 },
    );
  });

  it("hides Show all posts when there are no posts", async () => {
    renderMap();

    expect(await screen.findByText("0 posts on the map")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show all posts" })).not.toBeInTheDocument();
  });

  it("shows an error with Retry when posts cannot be loaded", async () => {
    mockGetLocationFeed
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce([makePost("kyoto", "Kyoto, Japan", 35.0116, 135.7681)]);

    renderMap();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Unable to load posts on the map.");

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("1 post on the map")).toBeInTheDocument();
    expect(mockGetLocationFeed).toHaveBeenCalledTimes(2);
  });

  it("links to the region search on the Location Feed", () => {
    renderMap();

    expect(
      screen.getByRole("link", { name: "search by city or region" }),
    ).toHaveAttribute("href", "/locationFeed");
  });

  it("centers on the location sent by a View on map link and marks it", async () => {
    renderMap("/map?lat=35.0116&lng=135.7681&name=Kyoto%2C+Japan");

    expect(screen.getByTestId("map-container")).toHaveAttribute(
      "data-center",
      JSON.stringify([35.0116, 135.7681]),
    );
    expect(screen.getByTestId("map-container")).toHaveAttribute("data-zoom", "12");

    const target = screen.getByTestId("target-marker");
    expect(target).toHaveTextContent("Kyoto, Japan");
    expect(mockSetView).toHaveBeenCalledWith([35.0116, 135.7681], 12);
  });

  it("keeps the requested location in view when the user's location arrives", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success) => {
          success({ coords: { latitude: 33.8883, longitude: -118.309 } });
        }),
      },
    });

    renderMap("/map?lat=35.0116&lng=135.7681&name=Kyoto");

    await screen.findByTestId("user-location-marker");
    expect(mockSetView).not.toHaveBeenCalledWith([33.8883, -118.309], 14);
  });

  it("ignores invalid coordinates and uses the default view", () => {
    renderMap("/map?lat=123&lng=456&name=Nowhere");

    expect(screen.getByTestId("map-container")).toHaveAttribute(
      "data-center",
      JSON.stringify([34.0522, -118.2437]),
    );
    expect(screen.queryByTestId("target-marker")).not.toBeInTheDocument();
  });
});

describe("parseMapTarget", () => {
  it("returns null without coordinates", () => {
    expect(parseMapTarget(new URLSearchParams(""))).toBeNull();
    expect(parseMapTarget(new URLSearchParams("lat=35"))).toBeNull();
    expect(parseMapTarget(new URLSearchParams("lat=&lng="))).toBeNull();
  });

  it("rejects out-of-range or non-numeric coordinates", () => {
    expect(parseMapTarget(new URLSearchParams("lat=91&lng=0"))).toBeNull();
    expect(parseMapTarget(new URLSearchParams("lat=abc&lng=0"))).toBeNull();
  });

  it("uses a default name when none is given", () => {
    expect(parseMapTarget(new URLSearchParams("lat=10&lng=20"))).toEqual({
      name: "Selected location",
      latitude: 10,
      longitude: 20,
    });
  });
});
