"use client";

import { LANDING_HEADLINE } from "@/lib/public-copy";

type LandingHeroProps = {
  onReviewLease: () => void;
  onRunSample?: () => void;
};

export function LandingHero({ onReviewLease, onRunSample }: LandingHeroProps) {
  return (
    <div className="bys-hero-content">
      <h1 className="bys-hero-headline">
        {LANDING_HEADLINE}
      </h1>
      <div className="bys-hero-actions">
        <button
          type="button"
          onClick={onReviewLease}
          className="h-11 rounded-lg bys-primary-action px-8 text-sm font-semibold shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          Review a lease
        </button>
        {onRunSample && <button
          type="button"
          onClick={onRunSample}
          className="h-11 rounded-lg border border-control-border bg-card px-8 text-sm font-semibold text-primary transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          Preview a report
        </button>}
      </div>
    </div>
  );
}
