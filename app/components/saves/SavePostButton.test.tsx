
// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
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

const mocks = vi.hoisted(() => ({
  useAuthSession: vi.fn(),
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
  isPostSaved: mocks.isPostSaved,
  savePost: mocks.savePost,
  unsavePost: mocks.unsavePost,
}));

import { SavePostButton } from "./SavePostButton";

describe("SavePostButton", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    mocks.useAuthSession.mockReturnValue(mockSession);
    mocks.isPostSaved.mockResolvedValue(false);
    mocks.savePost.mockResolvedValue(undefined);
    mocks.unsavePost.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
  });

  it("renders Save when the post is not saved", async () => {
    render(<SavePostButton postId="post-1" />);

    const button = await screen.findByRole("button", {
      name: "Save",
    });

    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("aria-pressed", "false");

    expect(mocks.isPostSaved).toHaveBeenCalledWith(
      "test-user",
      "post-1",
    );
  });

  it("renders Saved when the post is already saved", async () => {
    mocks.isPostSaved.mockResolvedValue(true);

    render(<SavePostButton postId="post-1" />);

    const button = await screen.findByRole("button", {
      name: "Saved",
    });

    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("saves an unsaved post successfully", async () => {
    render(<SavePostButton postId="post-1" />);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Save",
      }),
    );

    const button = await screen.findByRole("button", {
      name: "Saved",
    });

    expect(mocks.savePost).toHaveBeenCalledWith(
      "test-user",
      "post-1",
    );

    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("unsaves a post and invokes the callback", async () => {
    mocks.isPostSaved.mockResolvedValue(true);

    const onUnsave = vi.fn();

    render(
      <SavePostButton
        postId="post-1"
        onUnsave={onUnsave}
      />,
    );

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Saved",
      }),
    );

    const button = await screen.findByRole("button", {
      name: "Save",
    });

    expect(mocks.unsavePost).toHaveBeenCalledWith(
      "test-user",
      "post-1",
    );

    expect(onUnsave).toHaveBeenCalledTimes(1);
    expect(onUnsave).toHaveBeenCalledWith("post-1");

    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("supports unsaving without a callback", async () => {
    mocks.isPostSaved.mockResolvedValue(true);

    render(<SavePostButton postId="post-1" />);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Saved",
      }),
    );

    expect(
      await screen.findByRole("button", {
        name: "Save",
      }),
    ).toBeEnabled();

    expect(mocks.unsavePost).toHaveBeenCalledTimes(1);
  });

  it("does not invoke the callback when unsaving fails", async () => {
    mocks.isPostSaved.mockResolvedValue(true);

    mocks.unsavePost.mockRejectedValue(
      new Error("permission-denied"),
    );

    const onUnsave = vi.fn();

    render(
      <SavePostButton
        postId="post-1"
        onUnsave={onUnsave}
      />,
    );

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Saved",
      }),
    );

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "Unable to remove saved post.",
    );

    expect(onUnsave).not.toHaveBeenCalled();

    expect(
      screen.getByRole("button", {
        name: "Saved",
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("displays an error when saving fails", async () => {
    mocks.savePost.mockRejectedValue(
      new Error("permission-denied"),
    );

    render(<SavePostButton postId="post-1" />);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Save",
      }),
    );

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent("Unable to save post.");

    expect(
      screen.getByRole("button", {
        name: "Save",
      }),
    ).toBeEnabled();
  });

  it("does not render a button for unauthenticated users", () => {
    mocks.useAuthSession.mockReturnValue({
      user: null,
      status: "unauthenticated",
      error: null,
      retry: vi.fn(),
    });

    render(<SavePostButton postId="post-1" />);

    expect(screen.queryByRole("button")).toBeNull();
    expect(mocks.isPostSaved).not.toHaveBeenCalled();
  });

  it("disables the button while checking saved state", async () => {
    let resolveSaved!: (value: boolean) => void;

    mocks.isPostSaved.mockReturnValue(
      new Promise<boolean>((resolve) => {
        resolveSaved = resolve;
      }),
    );

    render(<SavePostButton postId="post-1" />);

    expect(
      screen.getByRole("button", {
        name: "Loading...",
      }),
    ).toBeDisabled();

    await act(async () => {
      resolveSaved(false);
    });

    expect(
      await screen.findByRole("button", {
        name: "Save",
      }),
    ).toBeEnabled();
  });

  it("waits for unsaving to succeed before invoking the callback", async () => {
    mocks.isPostSaved.mockResolvedValue(true);

    let resolveUnsave!: () => void;

    mocks.unsavePost.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveUnsave = resolve;
      }),
    );

    const onUnsave = vi.fn();

    render(
      <SavePostButton
        postId="post-1"
        onUnsave={onUnsave}
      />,
    );

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Saved",
      }),
    );

    expect(
      screen.getByRole("button", {
        name: "Loading...",
      }),
    ).toBeDisabled();

    expect(onUnsave).not.toHaveBeenCalled();

    await act(async () => {
      resolveUnsave();
    });

    await waitFor(() => {
      expect(onUnsave).toHaveBeenCalledTimes(1);
      expect(onUnsave).toHaveBeenCalledWith("post-1");
    });
  });

  it("displays an error when saved state retrieval fails", async () => {
    mocks.isPostSaved.mockRejectedValue(
      new Error("offline"),
    );

    render(<SavePostButton postId="post-1" />);

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "Unable to check saved post.",
    );
  });
});
