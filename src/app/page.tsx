import { connection } from "next/server";

import { aiReviewConfigured } from "@/lib/analysis/shared-admission";
import { LandingShell } from "@/components/beforeyousign/landing-shell";
import { LandingClient } from "@/components/beforeyousign/landing-client";

export default async function Home() {
  await connection();
  return (
    <LandingShell>
      <LandingClient aiAvailable={aiReviewConfigured()} />
    </LandingShell>
  );
}
