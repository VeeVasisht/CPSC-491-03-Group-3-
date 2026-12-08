// @vitest-environment jsdom
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PostCard } from "./PostCard";
import type { FeedPost } from "../../models/feed";

const mocks = vi.hoisted(() => ({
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
  useAuthSession: () => mockSession,
}));

vi.mock("../../services/savedPostService", () => ({
  isPostSaved: mocks.isPostSaved,
  savePost: mocks.savePost,
  unsavePost: mocks.unsavePost,
}));

const base: FeedPost = {
  id: "p1",
  authorId: "user-1",
  title: "Sunset in Kyoto",
  description: "Amazing evening light.",
  imageUrl: "https://img/kyoto.png",
  // Built from local time so the expected date doesn't depend on the test machine's timezone.
  createdAt: new Date(2026, 9, 7, 12).getTime(),
  updatedAt: new Date(2026, 9, 7, 12).getTime(),
  location: null,
};

describe("PostCard", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    mocks.isPostSaved.mockResolvedValue(false);
    mocks.savePost.mockResolvedValue(undefined);
    mocks.unsavePost.mockResolvedValue(undefined);
  });

  afterEach(() => cleanup());

  it("renders the post title and description", () => {
    render(<PostCard post={base} authorName="Alice" />);
    expect(screen.getByText("Sunset in Kyoto")).toBeTruthy();
    expect(screen.getByText("Amazing evening light.")).toBeTruthy();
  });

  it("renders the image with the title as alt text", () => {
    render(<PostCard post={base} authorName="Alice" />);
    const img = screen.getByAltText("Sunset in Kyoto") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("https://img/kyoto.png");
  });

  it("does not render an image when imageUrl is empty", () => {
    render(<PostCard post={{ ...base, imageUrl: "" }} authorName="Alice" />);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("renders createdAt as a formatted date", () => {
    render(<PostCard post={base} authorName="Alice" />);
    const time = screen.getByText("Oct 7, 2026");
    expect(time.tagName).toBe("TIME");
    expect(time.getAttribute("dateTime")).toBe(
      new Date(base.createdAt).toISOString(),
    );
  });

  it("renders the location name when the post has a location", () => {
    render(
      <PostCard
        post={{
          ...base,
          location: {
            name: "Kyoto, Japan",
            latitude: 35.0116,
            longitude: 135.7681,
          },
        }}
        authorName="Alice"
      />,
    );

    expect(screen.getByText(/Kyoto, Japan/)).toBeTruthy();
  });

  it("renders without a location line when the post has no location", () => {
    render(<PostCard post={base} authorName="Alice" />);
    expect(screen.queryByText(/📍/)).toBeNull();
    expect(screen.getByText("Sunset in Kyoto")).toBeTruthy();
  });

  it("shows the author's display name, not their id", () => {
    render(<PostCard post={base} authorName="Alice" />);
    expect(screen.getByText(/by Alice/)).toBeTruthy();
    expect(screen.queryByText(/user-1/)).toBeNull();
  });

  it("renders the save button for an authenticated user", async () => {
    render(<PostCard post={base} authorName="Alice" />);

    const button = await screen.findByRole("button", {
      name: "Save",
    });

    expect(button).toBeTruthy();
    expect(button.getAttribute("aria-pressed")).toBe("false");

    expect(mocks.isPostSaved).toHaveBeenCalledWith(
      "test-user",
      base.id,
    );
  });
  it("forwards the unsave callback after a successful operation", async () => {
    mocks.isPostSaved.mockResolvedValue(true);

    const onUnsave = vi.fn();

    render(
      <PostCard
        post={base}
        authorName="Alice"
        onUnsave={onUnsave}
      />,
    );

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Saved",
      }),
    );

    await waitFor(() => {
      expect(mocks.unsavePost).toHaveBeenCalledWith(
        "test-user",
        base.id,
      );

      expect(onUnsave).toHaveBeenCalledTimes(1);
      expect(onUnsave).toHaveBeenCalledWith(base.id);
    });
  });
});
