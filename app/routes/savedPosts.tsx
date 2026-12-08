
import type { Route } from "./+types/savedPosts";

import { RequireAuth } from "../components/auth/RequireAuth";
import { SavedPosts } from "../components/saves/SavedPosts";
import { MainNav } from "../components/navigation/MainNav";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Saved Posts | WeTravel" },
    {
      name: "description",
      content: "Revisit your saved travel posts and destinations.",
    },
  ];
}

export default function SavedPostsPage() {
  return (
    <RequireAuth>
      <MainNav />
      <SavedPosts />
    </RequireAuth>
  );
}
