import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { getLocationFeed } from "../services/locationFeedService";
import {
  parseLocationFeedSearch,
  toLocationFeedFilter,
  type LocationFeedPost,
  type LocationFeedSearch,
} from "../models/locationFeed";
import { buildMapUrl } from "../services/feedToMapService";

function describeSearch(search: LocationFeedSearch): string {
  return search.kind === "region"
    ? `for "${search.regionName}"`
    : `within ${search.radiusKm} km of ${search.label}`;
}

/**
 * Location-Based Feed (SCRUM-166 / SCRUM-171).
 *
 * The active search lives in the URL so that refresh, Back, and links from
 * the Map all restore the same results:
 *   /locationFeed?region=Japan
 *   /locationFeed?lat=35.01&lng=135.77&radiusKm=50&name=Kyoto%2C%20Japan
 */
export function LocationFeed() {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramsKey = searchParams.toString();
  const search = parseLocationFeedSearch(new URLSearchParams(paramsKey));

  const [region, setRegion] = useState(
    search?.kind === "region" ? search.regionName : "",
  );
  const [posts, setPosts] = useState<LocationFeedPost[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Keep the search box in sync when the URL changes (Back/Forward, map links).
  useEffect(() => {
    const current = parseLocationFeedSearch(new URLSearchParams(paramsKey));
    setRegion(current?.kind === "region" ? current.regionName : "");
  }, [paramsKey]);

  // Run the search described by the URL. The `active` flag drops responses
  // from searches the user has already replaced, so results never mismatch
  // the search shown on screen.
  useEffect(() => {
    const current = parseLocationFeedSearch(new URLSearchParams(paramsKey));
    if (!current) {
      setPosts([]);
      setError(null);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    getLocationFeed(toLocationFeedFilter(current))
      .then((results) => {
        if (active) setPosts(results);
      })
      .catch(() => {
        if (active) {
          setPosts([]);
          setError("Unable to load location posts. Please try again.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [paramsKey, attempt]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = region.trim();
    if (!trimmed) return;

    if (search?.kind === "region" && search.regionName === trimmed) {
      // Same search again: re-run it instead of leaving the URL unchanged.
      setAttempt((n) => n + 1);
    } else {
      setSearchParams({ region: trimmed });
    }
  }

  const clearSearch = useCallback(() => {
    setRegion("");
    setSearchParams({});
  }, [setSearchParams]);

  return (
    <main className="max-w-4xl mx-auto p-6 space-y-6">
      <header className="border-b pb-4 dark:border-gray-700">
        <h1 className="text-3xl font-bold">Location-Based Feed</h1>
        <p className="text-gray-600 dark:text-gray-300">
          Discover posts and travel memories by map region or city.
        </p>
        <Link
          to="/map"
          className="mt-2 inline-block text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          Explore posts on the map
        </Link>
      </header>

      <form onSubmit={handleSearch} className="flex gap-3" role="search">
        <label htmlFor="location-feed-region" className="sr-only">
          City or region
        </label>
        <input
          id="location-feed-region"
          type="text"
          value={region}
          maxLength={100}
          onChange={(e) => setRegion(e.target.value)}
          placeholder="Enter city or region (e.g. Irvine, CA)..."
          className="flex-1 rounded-xl border border-gray-300 p-3 dark:border-gray-700 dark:bg-gray-800"
        />
        <button
          type="submit"
          disabled={loading || !region.trim()}
          className="rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "Searching..." : "Search Region"}
        </button>
      </form>

      {search && (
        <div className="flex items-center justify-between gap-3 text-sm text-gray-600 dark:text-gray-300">
          <p role="status">Showing posts {describeSearch(search)}</p>
          <button
            type="button"
            onClick={clearSearch}
            className="rounded-lg border border-gray-300 px-3 py-1 font-medium dark:border-gray-700"
          >
            Clear search
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 p-4 rounded-xl bg-red-50 text-red-700 border border-red-200"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="rounded-lg border border-red-300 px-3 py-1 font-medium"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <p className="text-gray-500">Searching location feed...</p>
      ) : search && !error && posts.length === 0 ? (
        <div className="p-6 text-center border rounded-2xl dark:border-gray-800">
          <p className="text-gray-500">
            No travel posts found {describeSearch(search)}.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {posts.map((post) => (
            <article key={post.id} className="border rounded-2xl p-4 dark:border-gray-800 space-y-3">
              {post.imageUrl ? (
                <img
                  src={post.imageUrl}
                  alt={post.title}
                  className="w-full h-48 object-cover rounded-xl"
                />
              ) : (
                <div
                  data-testid="location-feed-no-photo"
                  className="flex h-48 w-full items-center justify-center rounded-xl bg-gray-100 text-sm text-gray-500 dark:bg-gray-800 dark:text-gray-400"
                >
                  No photo
                </div>
              )}
              <h2 className="text-xl font-bold">{post.title}</h2>
              <p className="text-sm text-gray-500">📍 {post.location.name}</p>
              <p className="text-gray-700 dark:text-gray-300">{post.description}</p>
              <Link
                to={buildMapUrl(post.location)}
                className="inline-block text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                View on map
              </Link>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
