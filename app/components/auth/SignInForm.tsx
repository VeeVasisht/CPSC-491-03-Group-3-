
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Eye, EyeOff } from "lucide-react";

import { signIn } from "../../firebase/auth";
import "../../css/registration.css";

function getSignInErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;

  switch (code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";

    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password.";

    case "auth/user-disabled":
      return "This account has been disabled.";

    case "auth/too-many-requests":
      return "Too many attempts. Please try again later.";

    case "auth/network-request-failed":
      return "Network error. Please check your connection.";

    default:
      return "Unable to sign in. Please try again.";
  }
}

export function SignInForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;

    setError("");

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    setIsSubmitting(true);

    try {
      await signIn(email.trim(), password);
    } catch (error) {
      setError(getSignInErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="registration-page">
      <section className="registration-card">
        <header className="registration-header">
          <h1>Welcome back to WeTravel</h1>
          <p>Sign in to continue planning your next trip.</p>
        </header>

        <div className="registration-auth">
          <form
            onSubmit={handleSubmit}
            className="space-y-5 text-gray-900 dark:text-gray-100"
          >
            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-400"
              >
                {error}
              </p>
            )}

            <div className="space-y-2">
              <label
                htmlFor="signin-email"
                className="block text-sm font-medium"
              >
                Email Address
              </label>

              <input
                id="signin-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={isSubmitting}
                className="w-full rounded-xl border border-gray-300 bg-transparent px-3 py-2 dark:border-gray-600"
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor="signin-password"
                className="block text-sm font-medium"
              >
                Password
              </label>

              <div className="relative">
                <input
                  id="signin-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={isSubmitting}
                  className="w-full rounded-xl border border-gray-300 bg-transparent px-3 py-2 pr-12 dark:border-gray-600"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={
                    showPassword ? "Hide password" : "Show password"
                  }
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-3 flex items-center"
                >
                  {showPassword ? (
                    <EyeOff size={20} />
                  ) : (
                    <Eye size={20} />
                  )}
                </button>
              </div>
            </div>

            <div className="text-right">
              <Link
                to="/forgotPassword"
                className="text-sm text-blue-600 hover:underline dark:text-blue-400"
              >
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-xl bg-blue-700 px-4 py-3 font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
            >
              {isSubmitting ? "Signing in..." : "Sign In"}
            </button>
          </form>
        </div>

        <footer className="registration-footer">
          <p>
            Don't have an account?{" "}
            <Link to="/registration">Sign up</Link>
          </p>
        </footer>
      </section>
    </main>
  );
}
