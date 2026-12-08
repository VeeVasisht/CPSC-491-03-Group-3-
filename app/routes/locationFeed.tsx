import type { Route } from "./+types/locationFeed";
import { RequireAuth } from "~/components/auth/RequireAuth";
import { MainNav } from "~/components/navigation/MainNav";
import { LocationFeed } from "~/location_feed/LocationFeed";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Location Feed | WeTravel" },
    { name: "description", content: "Explore posts by region and location." },
  ];
}

export default function LocationFeedPage() {
  return (
    <RequireAuth>
      <MainNav />
      <LocationFeed />
    </RequireAuth>
  );
}
