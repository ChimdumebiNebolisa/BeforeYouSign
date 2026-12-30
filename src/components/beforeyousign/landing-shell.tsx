import { ReactNode } from "react";
import { LandingNav } from "@/components/beforeyousign/landing-nav";

export function LandingShell({ children, contentClassName, footer }: {
  children: ReactNode;
  contentClassName?: string;
  footer?: ReactNode;
}) {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-background pb-16">
      <div className="pointer-events-none absolute inset-0 bys-hero-gradient" aria-hidden />

      <LandingNav />

      <main className="relative z-0 pt-24">
        {contentClassName ? <div className={contentClassName}>{children}</div> : children}
      </main>
      {footer}
    </div>
  );
}
