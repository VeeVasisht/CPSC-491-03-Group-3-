
import { useEffect, useState } from "react";
import { Link } from "react-router";

import { useAuthSession } from "../../session/AuthSessionContext";
import { getSavedPosts } from "../../services/savedPostService";
import {
  getAuthorNames,
  UNKNOWN_AUTHOR,
} from "../../services/authorService";

import type { FeedPost } from "../../models/feed";
import { PostCard } from "../feed/PostCard";

type SavedPostsStatus = "loading" | "error" | "ready";

export function SavedPosts() {
  const { user } = useAuthSession();

  if (!user) {
    return null;
  }

  return (
    <SavedPostsCollection
      key={user.uid}
      userId={user.uid}
    />
  );
}

interface SavedPostsCollectionProps {
  userId: string;
}

function SavedPostsCollection({
  userId,
}: SavedPostsCollectionProps) {
  const [posts, setPosts] = useState<FeedPost[]>([]);

  const [authorNames, setAuthorNames] = useState<
    Map<string, string>
  >(new Map());

  const [status, setStatus] =
    useState<SavedPostsStatus>("loading");

  const [requestVersion, setRequestVersion] =
    useState(0);

  useEffect(() => {
    let active = true;

    async function loadSavedPosts() {
      setStatus("loading");
      setPosts([]);
      setAuthorNames(new Map());

      try {
        const savedPosts = await getSavedPosts(userId);

        if (!active) return;

        let names = new Map<string, string>();

        try {
          names = await getAuthorNames(
            savedPosts.map((post) => post.authorId),
          );
        } catch {
          // Author lookup failures should not prevent
          // saved posts from being displayed.
        }

        if (!active) return;

        setPosts(savedPosts);
        setAuthorNames(names);
        setStatus("ready");
      } catch {
        if (active) {
          setStatus("error");
        }
      }
    }

    void loadSavedPosts();

    return () => {
      active = false;
    };
  }, [userId, requestVersion]);

  function reload() {
    setRequestVersion((previous) => previous + 1);
  }

  function handleUnsave(postId: string) {
    setPosts((previousPosts) =>
      previousPosts.filter(
        (post) => post.id !== postId,
      ),
    );
  }

  return (
    <main className="max-w-2xl mx-auto px-4 pt-6 pb-16 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">
          Saved Posts
        </h1>

        <button
          type="button"
          onClick={reload}
          disabled={status === "loading"}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium disabled:opacity-50 dark:border-gray-700"
        >
          Refresh
        </button>
      </div>

      <p className="text-sm text-gray-600 dark:text-gray-300">
        Revisit your favorite destinations and travel
        inspiration.
      </p>

      {status === "loading" && (
        <p
          role="status"
          className="text-sm text-gray-500"
        >
          Loading saved posts...
        </p>
      )}

      {status === "error" && (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-red-600">
            Couldn't load your saved posts. Please try
            again.
          </p>

          <button
            type="button"
            onClick={reload}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium dark:border-gray-700"
          >
            Retry
          </button>
        </div>
      )}

      {status === "ready" && posts.length === 0 && (
        <div className="rounded-xl border border-gray-200 p-6 text-center space-y-3 dark:border-gray-800">
          <h2 className="text-lg font-semibold">
            No saved posts yet
          </h2>

          <p className="text-sm text-gray-500">
            Save posts from the Travel Feed to revisit
            them here.
          </p>

          <Link
            to="/feed"
            className="inline-block text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            Browse Travel Feed
          </Link>
        </div>
      )}

      {status === "ready" && posts.length > 0 && (
        <>
          <p className="text-sm text-gray-500">
            {posts.length} saved{" "}
            {posts.length === 1 ? "post" : "posts"}
          </p>

          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              authorName={
                authorNames.get(post.authorId) ??
                UNKNOWN_AUTHOR
              }
              onUnsave={handleUnsave}
            />
          ))}
        </>
      )}
    </main>
  );
}
