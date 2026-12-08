import {
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "../css/Map.css";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import L from "leaflet";
import { getLocationFeed } from "../services/locationFeedService";
import {
  buildNearbyLocationFeedUrl,
  DEFAULT_NEARBY_RADIUS_KM,
  type LocationFeedPost,
} from "../models/locationFeed";
import { validateGeotag, type Geotag } from "../models/geotag";

const DEFAULT_CENTER: [number, number] = [34.0522, -118.2437];

type Coordinates = [number, number];

/**
 * Reads the location sent by "View on map" links (?lat=..&lng=..&name=..).
 * Invalid or missing coordinates fall back to the default map view.
 */
export function parseMapTarget(params: URLSearchParams): Geotag | null {
  const lat = params.get("lat")?.trim();
  const lng = params.get("lng")?.trim();
  if (!lat || !lng) return null;
  const target: Geotag = {
    name: params.get("name")?.trim() || "Selected location",
    latitude: Number(lat),
    longitude: Number(lng),
  };
  return validateGeotag(target).valid ? target : null;
}

interface UserLocationProps {
  /** When false, show the user's dot but keep the map on the requested target. */
  followUser: boolean;
}

function UserLocation({ followUser }: UserLocationProps) {
  const map = useMap();

  const [userLocation, setUserLocation] = useState<Coordinates | null>(null);

  useEffect(() => {
    if (!navigator.geolocation) {
      console.warn("Geolocation is not supported by this browser.");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const location: Coordinates = [
          position.coords.latitude,
          position.coords.longitude,
        ];

        setUserLocation(location);
        if (followUser) {
          map.setView(location, 14);
        }
      },
      (error) => {
        console.warn("Unable to get user's location:", error.message);
      },
    );
  }, [map, followUser]);

  useEffect(() => {
    if (!userLocation) {
      return;
    }

    const RecenterControl = L.Control.extend({
      options: {
        position: "bottomright",
      },

      onAdd() {
        const button = L.DomUtil.create("button", "recenter-button");

        button.type = "button";
        button.title = "Recenter on my location";
        button.setAttribute("aria-label", "Recenter map on my location");

        button.innerHTML = "◎";

        L.DomEvent.disableClickPropagation(button);

        L.DomEvent.on(button, "click", () => {
          map.setView(userLocation, 14);
        });

        return button;
      },
    });

    const control = new RecenterControl();
    control.addTo(map);

    return () => {
      control.remove();
    };
  }, [map, userLocation]);

  if (!userLocation) {
    return null;
  }

  return (
    <CircleMarker
      center={userLocation}
      radius={9}
      pathOptions={{
        className: "user-location-marker",
        fillColor: "#4285f4",
        fillOpacity: 1,
        color: "white",
        weight: 3,
      }}
    >
      <Popup>You are here</Popup>
    </CircleMarker>
  );
}

/** Moves an already-open map when the URL target changes (MapContainer's center is initial-only). */
function FollowTarget({ target }: { target: Geotag | null }) {
  const map = useMap();
  const latitude = target?.latitude;
  const longitude = target?.longitude;

  useEffect(() => {
    if (latitude !== undefined && longitude !== undefined) {
      map.setView([latitude, longitude], 12);
    }
  }, [map, latitude, longitude]);

  return null;
}

/** Fits the map to every post marker each time `request` increases. */
function FitToPosts({
  posts,
  request,
}: {
  posts: LocationFeedPost[];
  request: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (request === 0 || posts.length === 0) return;
    map.fitBounds(
      posts.map((post) => [post.location.latitude, post.location.longitude]),
      { padding: [40, 40], maxZoom: 12 },
    );
    // Only react to new requests, not to every posts refresh.
  }, [map, request]);

  return null;
}

function NearbyPostsLink({ location }: { location: Geotag }) {
  return (
    <Link to={buildNearbyLocationFeedUrl(location)}>
      View posts near here
    </Link>
  );
}

type PostLoadState = "loading" | "ready" | "error";

/** Markers for every geotagged post; each links to the Location Feed near it. */
function PostMarkers({
  posts,
}: {
  posts: LocationFeedPost[];
}) {
  return (
    <>
      {posts.map((post) => (
        <CircleMarker
          key={post.id}
          center={[post.location.latitude, post.location.longitude]}
          radius={8}
          pathOptions={{
            className: "post-marker",
            fillColor: "#f97316",
            fillOpacity: 0.9,
            color: "white",
            weight: 2,
          }}
        >
          <Popup>
            <strong>{post.title}</strong>
            <br />
            📍 {post.location.name}
            <br />
            <NearbyPostsLink location={post.location} />
          </Popup>
        </CircleMarker>
      ))}
    </>
  );
}

export function BaseMap() {
  const [searchParams] = useSearchParams();
  const target = parseMapTarget(searchParams);

  const [posts, setPosts] = useState<LocationFeedPost[]>([]);
  const [postState, setPostState] = useState<PostLoadState>("loading");
  const [attempt, setAttempt] = useState(0);
  const [fitRequest, setFitRequest] = useState(0);

  useEffect(() => {
    let active = true;
    setPostState("loading");

    getLocationFeed({})
      .then((results) => {
        if (!active) return;
        setPosts(results);
        setPostState("ready");
      })
      .catch(() => {
        if (active) setPostState("error");
      });

    return () => {
      active = false;
    };
  }, [attempt]);

  return (
    <main className="map-page">
      <div className="map-header">
        <h1>Map</h1>
        <p>
          Explore posts near you. Select a marker to see posts within{" "}
          {DEFAULT_NEARBY_RADIUS_KM} km, or{" "}
          <Link to="/locationFeed">search by city or region</Link>.
        </p>
        {postState === "loading" && <p role="status">Loading posts…</p>}
        {postState === "ready" && (
          <p role="status">
            {posts.length === 1
              ? "1 post on the map"
              : `${posts.length} posts on the map`}
            {posts.length > 0 && (
              <>
                {" "}
                <button
                  type="button"
                  className="map-show-all"
                  onClick={() => setFitRequest((n) => n + 1)}
                >
                  Show all posts
                </button>
              </>
            )}
          </p>
        )}
        {postState === "error" && (
          <p role="alert">
            Unable to load posts on the map.{" "}
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Retry
            </button>
          </p>
        )}
      </div>

      <div className="map-container">
        <MapContainer
          center={target ? [target.latitude, target.longitude] : DEFAULT_CENTER}
          zoom={target ? 12 : 11}
          scrollWheelZoom
          className="leaflet-map"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            eventHandlers={{
              tileerror: (error) => {
                console.error("Map tile failed to load:", error);
              },
            }}
          />

          <FollowTarget target={target} />
          <FitToPosts posts={posts} request={fitRequest} />

          <PostMarkers posts={posts} />

          {target && (
            <CircleMarker
              center={[target.latitude, target.longitude]}
              radius={12}
              pathOptions={{
                className: "target-marker",
                color: "#dc2626",
                weight: 3,
                fillOpacity: 0.15,
              }}
            >
              <Popup>
                <strong>{target.name}</strong>
                <br />
                <NearbyPostsLink location={target} />
              </Popup>
            </CircleMarker>
          )}

          <UserLocation followUser={!target} />
        </MapContainer>
      </div>
    </main>
  );
}
