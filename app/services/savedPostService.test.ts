import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  doc: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDoc: vi.fn(),
  serverTimestamp: vi.fn(),

  collection: vi.fn(),
  getDocFromServer: vi.fn(),
  getDocsFromServer: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),

  db: {
    name: "mock-db",
  },
}));

vi.mock("firebase/firestore", () => ({
  doc: mocks.doc,
  setDoc: mocks.setDoc,
  deleteDoc: mocks.deleteDoc,
  getDoc: mocks.getDoc,
  serverTimestamp: mocks.serverTimestamp,

  collection: mocks.collection,
  getDocFromServer: mocks.getDocFromServer,
  getDocsFromServer: mocks.getDocsFromServer,
  orderBy: mocks.orderBy,
  query: mocks.query,
}));

vi.mock("../firebase/firebase", () => ({
  db: mocks.db,
}));

import {
  getSavedPosts,
  isPostSaved,
  savePost,
  unsavePost,
} from "./savedPostService";

describe("savedPostService", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.doc.mockReturnValue({
      path: "mock-reference",
    });

    mocks.serverTimestamp.mockReturnValue(
      "mock-timestamp",
    );
  });

  it("saves a post for a user", async () => {
    mocks.setDoc.mockResolvedValue(undefined);

    await savePost(
      "user-123",
      "post-456",
    );

    expect(mocks.doc).toHaveBeenCalledWith(
      mocks.db,
      "users",
      "user-123",
      "savedPosts",
      "post-456",
    );

    expect(mocks.setDoc).toHaveBeenCalledWith(
      {
        path: "mock-reference",
      },
      {
        postId: "post-456",
        savedAt: "mock-timestamp",
      },
    );
  });

  it("unsaves a post", async () => {
    mocks.deleteDoc.mockResolvedValue(
      undefined,
    );

    await unsavePost(
      "user-123",
      "post-456",
    );

    expect(
      mocks.deleteDoc,
    ).toHaveBeenCalledTimes(1);
  });

  it("returns true when a post is saved", async () => {
    mocks.getDoc.mockResolvedValue({
      exists: () => true,
    });

    await expect(
      isPostSaved(
        "user-123",
        "post-456",
      ),
    ).resolves.toBe(true);
  });

  it("returns false when a post is not saved", async () => {
    mocks.getDoc.mockResolvedValue({
      exists: () => false,
    });

    await expect(
      isPostSaved(
        "user-123",
        "post-456",
      ),
    ).resolves.toBe(false);
  });

  it("rejects an empty user id", async () => {
    await expect(
      savePost("", "post-456"),
    ).rejects.toThrow(
      "User ID is required.",
    );
  });

  it("rejects an empty post id", async () => {
    await expect(
      savePost("user-123", ""),
    ).rejects.toThrow(
      "Post ID is required.",
    );
  });

  it("returns false when ids are missing", async () => {
    await expect(
      isPostSaved("", ""),
    ).resolves.toBe(false);
  });
});


function makePostSnapshot(
  id: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    exists: () => true,
    data: () => ({
      authorId: "author-123",
      title: "Sunset in Kyoto",
      description: "Amazing evening light.",
      imageUrl: "https://example.com/kyoto.png",
      createdAt: {
        toMillis: () => 1000,
      },
      updatedAt: {
        toMillis: () => 2000,
      },
      location: {
        name: "Kyoto, Japan",
        latitude: 35.0116,
        longitude: 135.7681,
      },
      ...overrides,
    }),
  };
}


describe("getSavedPosts", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    mocks.collection.mockReturnValue({
      path: "mock-saved-collection",
    });

    mocks.orderBy.mockReturnValue({
      field: "savedAt",
      direction: "desc",
    });

    mocks.query.mockReturnValue({
      path: "mock-saved-query",
    });

    mocks.doc.mockImplementation(
      (_db: unknown, ...segments: string[]) => ({
        path: segments.join("/"),
      }),
    );

    mocks.getDocsFromServer.mockResolvedValue({
      docs: [],
    });
  });

  it("retrieves and normalizes saved posts", async () => {
    mocks.getDocsFromServer.mockResolvedValue({
      docs: [{ id: "post-1" }],
    });

    mocks.getDocFromServer.mockResolvedValue(
      makePostSnapshot("post-1"),
    );

    const posts = await getSavedPosts("user-123");

    expect(posts).toEqual([
      {
        id: "post-1",
        authorId: "author-123",
        title: "Sunset in Kyoto",
        description: "Amazing evening light.",
        imageUrl: "https://example.com/kyoto.png",
        createdAt: 1000,
        updatedAt: 2000,
        location: {
          name: "Kyoto, Japan",
          latitude: 35.0116,
          longitude: 135.7681,
        },
      },
    ]);

    expect(mocks.collection).toHaveBeenCalledWith(
      mocks.db,
      "users",
      "user-123",
      "savedPosts",
    );

    expect(mocks.doc).toHaveBeenCalledWith(
      mocks.db,
      "posts",
      "post-1",
    );
  });

  it("returns an empty array when no posts are saved", async () => {
    await expect(
      getSavedPosts("user-123"),
    ).resolves.toEqual([]);

    expect(
      mocks.getDocFromServer,
    ).not.toHaveBeenCalled();
  });

  it("requests and preserves most recently saved ordering", async () => {
    mocks.getDocsFromServer.mockResolvedValue({
      docs: [
        { id: "post-2" },
        { id: "post-1" },
      ],
    });

    mocks.getDocFromServer
      .mockResolvedValueOnce(
        makePostSnapshot("post-2", {
          createdAt: {
            toMillis: () => 500,
          },
        }),
      )
      .mockResolvedValueOnce(
        makePostSnapshot("post-1", {
          createdAt: {
            toMillis: () => 3000,
          },
        }),
      );

    const posts = await getSavedPosts("user-123");

    expect(mocks.orderBy).toHaveBeenCalledWith(
      "savedAt",
      "desc",
    );

    expect(mocks.query).toHaveBeenCalledWith(
      { path: "mock-saved-collection" },
      {
        field: "savedAt",
        direction: "desc",
      },
    );

    expect(mocks.getDocsFromServer).toHaveBeenCalledWith(
      { path: "mock-saved-query" },
    );

    expect(posts.map((post) => post.id)).toEqual([
      "post-2",
      "post-1",
    ]);
  });

  it("skips saved references whose original posts no longer exist", async () => {
    mocks.getDocsFromServer.mockResolvedValue({
      docs: [
        { id: "deleted-post" },
        { id: "post-1" },
      ],
    });

    mocks.getDocFromServer
      .mockResolvedValueOnce({
        id: "deleted-post",
        exists: () => false,
      })
      .mockResolvedValueOnce(
        makePostSnapshot("post-1"),
      );

    const posts = await getSavedPosts("user-123");

    expect(posts.map((post) => post.id)).toEqual([
      "post-1",
    ]);

    expect(mocks.deleteDoc).not.toHaveBeenCalled();
  });

  it("rejects an empty user ID", async () => {
    await expect(
      getSavedPosts(""),
    ).rejects.toThrow("User ID is required.");

    expect(mocks.collection).not.toHaveBeenCalled();
    expect(
      mocks.getDocsFromServer,
    ).not.toHaveBeenCalled();
  });

  it("trims whitespace from the user ID", async () => {
    await getSavedPosts("  user-123  ");

    expect(mocks.collection).toHaveBeenCalledWith(
      mocks.db,
      "users",
      "user-123",
      "savedPosts",
    );
  });

  it("propagates saved collection retrieval errors", async () => {
    mocks.getDocsFromServer.mockRejectedValue(
      new Error("permission-denied"),
    );

    await expect(
      getSavedPosts("user-123"),
    ).rejects.toThrow("permission-denied");
  });

  it("propagates original post retrieval errors", async () => {
    mocks.getDocsFromServer.mockResolvedValue({
      docs: [{ id: "post-1" }],
    });

    mocks.getDocFromServer.mockRejectedValue(
      new Error("offline"),
    );

    await expect(
      getSavedPosts("user-123"),
    ).rejects.toThrow("offline");
  });

  it("normalizes invalid location information to null", async () => {
    mocks.getDocsFromServer.mockResolvedValue({
      docs: [{ id: "post-1" }],
    });

    mocks.getDocFromServer.mockResolvedValue(
      makePostSnapshot("post-1", {
        location: {
          name: "Invalid location",
          latitude: 123,
          longitude: 456,
        },
      }),
    );

    const posts = await getSavedPosts("user-123");

    expect(posts).toHaveLength(1);
    expect(posts[0].location).toBeNull();
  });
});
