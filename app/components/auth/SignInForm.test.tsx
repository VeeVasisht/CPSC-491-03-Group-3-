
import "@testing-library/jest-dom/vitest";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import { MemoryRouter } from "react-router";

import { SignInForm } from "./SignInForm";
import { signIn } from "../../firebase/auth";

// Mock the authentication service so these tests do not
// connect to Firebase or require running emulators.
vi.mock("../../firebase/auth", () => ({
  signIn: vi.fn(),
}));

const mockSignIn = vi.mocked(signIn);

function renderSignInForm() {
  return render(
    <MemoryRouter>
      <SignInForm />
    </MemoryRouter>,
  );
}

function enterCredentials(
  email = "localtester@wetravel.test",
  password = "TravelTest123!",
) {
  fireEvent.change(screen.getByLabelText("Email Address"), {
    target: { value: email },
  });

  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: password },
  });
}

describe("SignInForm", () => {
  beforeEach(() => {
    mockSignIn.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders the sign-in form", () => {
    renderSignInForm();

    expect(
      screen.getByRole("heading", {
        name: "Welcome back to WeTravel",
      }),
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText("Email Address"),
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText("Password"),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: "Sign In" }),
    ).toBeEnabled();
  });

  it("submits valid credentials to the authentication service", async () => {
    mockSignIn.mockResolvedValue(
      {} as Awaited<ReturnType<typeof signIn>>,
    );

    renderSignInForm();
    enterCredentials();

    fireEvent.click(
      screen.getByRole("button", { name: "Sign In" }),
    );

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledTimes(1);

      expect(mockSignIn).toHaveBeenCalledWith(
        "localtester@wetravel.test",
        "TravelTest123!",
      );
    });
  });

  it("rejects empty credentials without calling Firebase", () => {
    renderSignInForm();

    const form = screen
      .getByRole("button", { name: "Sign In" })
      .closest("form")!;

    fireEvent.submit(form);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Please enter your email and password.",
    );

    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it.each([
    "auth/invalid-credential",
    "auth/wrong-password",
    "auth/user-not-found",
  ])("handles invalid credentials: %s", async (code) => {
    mockSignIn.mockRejectedValue({ code });

    renderSignInForm();
    enterCredentials(
      "localtester@wetravel.test",
      "incorrect-password",
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Sign In" }),
    );

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent("Incorrect email or password.");
  });

  it("toggles password visibility", () => {
    renderSignInForm();

    const passwordInput = screen.getByLabelText("Password");

    expect(passwordInput).toHaveAttribute("type", "password");

    fireEvent.click(
      screen.getByRole("button", { name: "Show password" }),
    );

    expect(passwordInput).toHaveAttribute("type", "text");

    fireEvent.click(
      screen.getByRole("button", { name: "Hide password" }),
    );

    expect(passwordInput).toHaveAttribute("type", "password");
  });

  it("disables submission while authentication is pending", async () => {
    let resolveSignIn!: (
      value: Awaited<ReturnType<typeof signIn>>,
    ) => void;

    mockSignIn.mockReturnValue(
      new Promise((resolve) => {
        resolveSignIn = resolve;
      }),
    );

    renderSignInForm();
    enterCredentials();

    fireEvent.click(
      screen.getByRole("button", { name: "Sign In" }),
    );

    expect(
      screen.getByRole("button", { name: "Signing in..." }),
    ).toBeDisabled();

    expect(
      screen.getByLabelText("Email Address"),
    ).toBeDisabled();

    expect(
      screen.getByLabelText("Password"),
    ).toBeDisabled();

    expect(mockSignIn).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSignIn(
        {} as Awaited<ReturnType<typeof signIn>>,
      );
    });

    expect(
      screen.getByRole("button", { name: "Sign In" }),
    ).toBeEnabled();
  });

  it("re-enables submission after authentication fails", async () => {
    mockSignIn.mockRejectedValue({
      code: "auth/invalid-credential",
    });

    renderSignInForm();
    enterCredentials();

    fireEvent.click(
      screen.getByRole("button", { name: "Sign In" }),
    );

    await screen.findByRole("alert");

    expect(
      screen.getByRole("button", { name: "Sign In" }),
    ).toBeEnabled();

    expect(
      screen.getByLabelText("Email Address"),
    ).toBeEnabled();

    expect(
      screen.getByLabelText("Password"),
    ).toBeEnabled();
  });

  it("displays a network error message", async () => {
    mockSignIn.mockRejectedValue({
      code: "auth/network-request-failed",
    });

    renderSignInForm();
    enterCredentials();

    fireEvent.click(
      screen.getByRole("button", { name: "Sign In" }),
    );

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "Network error. Please check your connection.",
    );
  });

  it("displays a fallback message for unexpected errors", async () => {
    mockSignIn.mockRejectedValue(
      new Error("Unexpected authentication error"),
    );

    renderSignInForm();
    enterCredentials();

    fireEvent.click(
      screen.getByRole("button", { name: "Sign In" }),
    );

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(
      "Unable to sign in. Please try again.",
    );
  });

  it("links to the password recovery page", () => {
    renderSignInForm();

    expect(
      screen.getByRole("link", { name: "Forgot password?" }),
    ).toHaveAttribute("href", "/forgotPassword");
  });

  it("links to the registration page", () => {
    renderSignInForm();

    expect(
      screen.getByRole("link", { name: "Sign up" }),
    ).toHaveAttribute("href", "/registration");
  });
});
