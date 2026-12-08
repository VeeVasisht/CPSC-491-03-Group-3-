
import type { Route } from "./+types/login";

import { PublicOnly } from "../components/auth/PublicOnly";
import { SignInForm } from "../components/auth/SignInForm";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Sign In | WeTravel" },
    { name: "description", content: "Sign in to your WeTravel account." },
  ];
}

export default function LoginPage() {
  return (
    <PublicOnly>
      <SignInForm />
    </PublicOnly>
  );
}
