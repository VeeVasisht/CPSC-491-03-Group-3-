import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocsFromServer,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

import { db } from "../firebase/firebase";

import {
  normalizePost,
  type FeedPost,
} from "../models/feed";

function validateIds(
  userId: string,
  postId: string,
): void {
  if (!userId.trim()) {
    throw new Error("User ID is required.");
  }

  if (!postId.trim()) {
    throw new Error("Post ID is required.");
  }
}

export async function savePost(
  userId: string,
  postId: string,
): Promise<void> {
  validateIds(userId, postId);

  const savedPostRef = doc(
    db,
    "users",
    userId.trim(),
    "savedPosts",
    postId.trim(),
  );

  await setDoc(savedPostRef, {
    postId: postId.trim(),
    savedAt: serverTimestamp(),
  });
}

export async function unsavePost(
  userId: string,
  postId: string,
): Promise<void> {
  validateIds(userId, postId);

  await deleteDoc(
    doc(
      db,
      "users",
      userId.trim(),
      "savedPosts",
      postId.trim(),
    ),
  );
}

export async function isPostSaved(
  userId: string,
  postId: string,
): Promise<boolean> {
  if (!userId.trim() || !postId.trim()) {
    return false;
  }

  const snapshot = await getDoc(
    doc(
      db,
      "users",
      userId.trim(),
      "savedPosts",
      postId.trim(),
    ),
  );

  return snapshot.exists();
}


/**
 * Retrieves a user's saved posts, most recently saved first.
 *
 * Saved documents contain references to the original posts.
 * Missing original posts are skipped without modifying the
 * user's saved collection.
 *
 * Server reads are used so connection failures are reported
 * instead of silently returning cached data.
 */
export async function getSavedPosts(
  userId: string,
): Promise<FeedPost[]> {
  const normalizedUserId = userId.trim();

  if (!normalizedUserId) {
    throw new Error("User ID is required.");
  }

  const savedPostsRef = collection(
    db,
    "users",
    normalizedUserId,
    "savedPosts",
  );

  const savedPostsQuery = query(
    savedPostsRef,
    orderBy("savedAt", "desc"),
  );

  const savedSnapshot = await getDocsFromServer(
    savedPostsQuery,
  );

  const posts = await Promise.all(
    savedSnapshot.docs.map(
      async (savedDoc): Promise<FeedPost | null> => {
        const postId = savedDoc.id;

        const postSnapshot = await getDocFromServer(
          doc(db, "posts", postId),
        );

        if (!postSnapshot.exists()) {
          return null;
        }

        const data = postSnapshot.data();

        return normalizePost({
          id: postSnapshot.id,
          authorId: data.authorId,
          title: data.title,
          description: data.description,
          imageUrl: data.imageUrl,
          createdAt:
            data.createdAt?.toMillis?.() ?? Date.now(),
          updatedAt:
            data.updatedAt?.toMillis?.() ?? undefined,
          location: data.location,
        });
      },
    ),
  );

  return posts.filter(
    (post): post is FeedPost => post !== null,
  );
}
