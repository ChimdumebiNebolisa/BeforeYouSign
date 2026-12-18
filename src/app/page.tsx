import { connection } from "next/server";

import { aiReviewConfigured } from "@/lib/analysis/shared-admission";
import { LandingClient } from "@/components/beforeyousign/landing-client";

export default async function Home() {
  await connection();
  return <LandingClient aiAvailable={aiReviewConfigured()} />;
}
