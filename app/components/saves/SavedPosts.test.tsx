// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
  within,
  act,
} from "@testing-library/react";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { MemoryRouter } from "react-router";
import type { FeedPost } from "../../models/feed";

const mocks = vi.hoisted(() => ({
  useAuthSession: vi.fn(),
  getSavedPosts: vi.fn(),
  getAuthorNames: vi.fn(),
  isPostSaved: vi.fn(),
  savePost: vi.fn(),
  unsavePost: vi.fn(),
}));

const mockSession = vi.hoisted(() => ({
  user: { uid: "test-user" },
  status: "authenticated",
  error: null,
  retry: vi.fn(),
}));

vi.mock("../../session/AuthSessionContext", () => ({
  useAuthSession: mocks.useAuthSession,
}));

vi.mock("../../services/savedPostService", () => ({
  getSavedPosts: mocks.getSavedPosts,
  isPostSaved: mocks.isPostSaved,
  savePost: mocks.savePost,
  unsavePost: mocks.unsavePost,
}));

vi.mock("../../services/authorService", () => ({
  getAuthorNames: mocks.getAuthorNames,
  UNKNOWN_AUTHOR: "Unknown traveler",
}));

import { SavedPosts } from "./SavedPosts";

function makePost(
  id: string,
  title: string,
  authorId = "author-1",
): FeedPost {
  return {
    id,
    authorId,
    title,
    description: `Description for ${title}`,
    imageUrl: "",
    createdAt: 1000,
    updatedAt: 2000,
    location: null,
  };
}

const firstPost = makePost(
  "post-1",
  "Sunset in Kyoto",
);

const secondPost = makePost(
  "post-2",
  "Lisbon tram ride",
  "author-2",
);

function renderPage() {
  return render(
    <MemoryRouter>
      <SavedPosts />
    </MemoryRouter>,
  );
}

describe("SavedPosts", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    mocks.useAuthSession.mockReturnValue(mockSession);

    mocks.getSavedPosts.mockResolvedValue([
      firstPost,
      secondPost,
    ]);

    mocks.getAuthorNames.mockResolvedValue(
      new Map([
        ["author-1", "Alice"],
        ["author-2", "Bob"],
      ]),
    );

    mocks.isPostSaved.mockResolvedValue(true);
    mocks.savePost.mockResolvedValue(undefined);
    mocks.unsavePost.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
  });

  it("displays a loading state while retrieving saved posts", async () => {
    let resolvePosts!: (posts: FeedPost[]) => void;

    mocks.getSavedPosts.mockReturnValue(
      new Promise<FeedPost[]>((resolve) => {
        resolvePosts = resolve;
      }),
    );

    renderPage();

    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading saved posts...",
    );

    expect(
      screen.getByRole("button", { name: "Refresh" }),
    ).toBeDisabled();

    await act(async () => {
      resolvePosts([]);
    });

    expect(
      await screen.findByText("No saved posts yet"),
    ).toBeInTheDocument();
  });

  it("retrieves and displays saved posts in service order", async () => {
    renderPage();

    expect(
      await screen.findByText("Sunset in Kyoto"),
    ).toBeInTheDocument();

    expect(
      screen.getByText("Lisbon tram ride"),
    ).toBeInTheDocument();

    expect(
      screen.getByText("2 saved posts"),
    ).toBeInTheDocument();

    expect(mocks.getSavedPosts).toHaveBeenCalledWith(
      "test-user",
    );

    const cards = screen.getAllByRole("article");

    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent("Sunset in Kyoto");
    expect(cards[1]).toHaveTextContent("Lisbon tram ride");
  });

  it("resolves and displays post author names", async () => {
    renderPage();

    expect(
      await screen.findByText(/by Alice/),
    ).toBeInTheDocument();

    expect(
      screen.getByText(/by Bob/),
    ).toBeInTheDocument();

    expect(mocks.getAuthorNames).toHaveBeenCalledWith([
      "author-1",
      "author-2",
    ]);
  });

  it("displays fallback author names when author lookup fails", async () => {
    mocks.getAuthorNames.mockRejectedValue(
      new Error("offline"),
    );

    renderPage();

    expect(
      await screen.findByText("Sunset in Kyoto"),
    ).toBeInTheDocument();

    expect(
      screen.getAllByText(/by Unknown traveler/),
    ).toHaveLength(2);
  });

  it("displays an empty state and Travel Feed link", async () => {
    mocks.getSavedPosts.mockResolvedValue([]);

    renderPage();

    expect(
      await screen.findByText("No saved posts yet"),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("link", {
        name: "Browse Travel Feed",
      }),
    ).toHaveAttribute("href", "/feed");

    expect(
      screen.queryByRole("article"),
    ).not.toBeInTheDocument();
  });

  it("displays an error when saved post retrieval fails", async () => {
    mocks.getSavedPosts.mockRejectedValue(
      new Error("permission-denied"),
    );

    renderPage();

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "Couldn't load your saved posts. Please try again.",
    );

    expect(
      screen.getByRole("button", { name: "Retry" }),
    ).toBeEnabled();
  });

  it("retries retrieval after a failure", async () => {
    mocks.getSavedPosts
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce([firstPost]);

    renderPage();

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Retry",
      }),
    );

    expect(
      await screen.findByText("Sunset in Kyoto"),
    ).toBeInTheDocument();

    expect(
      screen.getByText("1 saved post"),
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("alert"),
    ).not.toBeInTheDocument();

    expect(mocks.getSavedPosts).toHaveBeenCalledTimes(2);
  });

  it("refreshes the saved collection", async () => {
    mocks.getSavedPosts
      .mockResolvedValueOnce([firstPost])
      .mockResolvedValueOnce([secondPost]);

    renderPage();

    await screen.findByText("Sunset in Kyoto");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Refresh",
      }),
    );

    expect(
      await screen.findByText("Lisbon tram ride"),
    ).toBeInTheDocument();

    expect(
      screen.queryByText("Sunset in Kyoto"),
    ).not.toBeInTheDocument();

    expect(mocks.getSavedPosts).toHaveBeenCalledTimes(2);
  });

  it("removes a post after successful unsaving", async () => {
    renderPage();

    await screen.findByText("Sunset in Kyoto");

    const cards = screen.getAllByRole("article");

    fireEvent.click(
      await within(cards[0]).findByRole("button", {
        name: "Saved",
      }),
    );

    await waitFor(() => {
      expect(
        screen.queryByText("Sunset in Kyoto"),
      ).not.toBeInTheDocument();
    });

    expect(
      screen.getByText("Lisbon tram ride"),
    ).toBeInTheDocument();

    expect(
      screen.getByText("1 saved post"),
    ).toBeInTheDocument();

    expect(mocks.unsavePost).toHaveBeenCalledWith(
      "test-user",
      "post-1",
    );

    expect(mocks.getSavedPosts).toHaveBeenCalledTimes(1);
  });

  it("retains the post when unsaving fails", async () => {
    mocks.unsavePost.mockRejectedValue(
      new Error("permission-denied"),
    );

    renderPage();

    await screen.findByText("Sunset in Kyoto");

    const cards = screen.getAllByRole("article");

    fireEvent.click(
      await within(cards[0]).findByRole("button", {
        name: "Saved",
      }),
    );

    expect(
      await within(cards[0]).findByRole("alert"),
    ).toHaveTextContent(
      "Unable to remove saved post.",
    );

    expect(
      screen.getByText("Sunset in Kyoto"),
    ).toBeInTheDocument();

    expect(
      screen.getByText("2 saved posts"),
    ).toBeInTheDocument();
  });

  it("displays the empty state after removing the last saved post", async () => {
    mocks.getSavedPosts.mockResolvedValue([firstPost]);

    renderPage();

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Saved",
      }),
    );

    expect(
      await screen.findByText("No saved posts yet"),
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("article"),
    ).not.toBeInTheDocument();
  });

  it("isolates saved collections when the authenticated user changes", async () => {
    mocks.getSavedPosts
      .mockResolvedValueOnce([firstPost])
      .mockResolvedValueOnce([secondPost]);

    const { rerender } = renderPage();

    await screen.findByText("Sunset in Kyoto");

    mocks.useAuthSession.mockReturnValue({
      ...mockSession,
      user: { uid: "another-user" },
    });

    rerender(
      <MemoryRouter>
        <SavedPosts />
      </MemoryRouter>,
    );

    expect(
      screen.queryByText("Sunset in Kyoto"),
    ).not.toBeInTheDocument();

    expect(
      await screen.findByText("Lisbon tram ride"),
    ).toBeInTheDocument();

    expect(mocks.getSavedPosts).toHaveBeenCalledWith(
      "another-user",
    );
  });

  it("does not retrieve saved posts for unauthenticated users", () => {
    mocks.useAuthSession.mockReturnValue({
      user: null,
      status: "unauthenticated",
      error: null,
      retry: vi.fn(),
    });

    renderPage();

    expect(mocks.getSavedPosts).not.toHaveBeenCalled();

    expect(
      screen.queryByRole("article"),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole("heading", {
        name: "Saved Posts",
      }),
    ).not.toBeInTheDocument();
  });
});
