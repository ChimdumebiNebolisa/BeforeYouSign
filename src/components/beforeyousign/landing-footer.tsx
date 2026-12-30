import { LANDING_PRIVACY_PROCESSING } from "@/lib/public-copy";

const FOOTER_LINKS = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#faq", label: "FAQ" },
] as const;

export function LandingFooter() {
  return (
    <footer className="relative bys-landing-container bys-landing-footer">
      <div className="bys-footer-main">
        <div className="max-w-[42rem] space-y-2">
          <div>
            <p className="font-[family-name:var(--font-headline)] text-base font-bold text-foreground">BeforeYouSign</p>
            <p className="mt-2 text-xs text-muted-foreground">Residential lease review for students and renters.</p>
          </div>
          <h2 className="pt-3 text-sm font-semibold text-foreground">About this review</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            This review explains your lease and does not provide legal advice. We can’t tell you whether to sign
            or whether a term is legal. We don’t check city rules. For help with your situation, talk to a lawyer,
            a tenant organization or your university’s legal service.
          </p>
          <details className="bys-footer-privacy">
            <summary>Privacy &amp; processing</summary>
            <p>{LANDING_PRIVACY_PROCESSING}</p>
          </details>
        </div>
        <nav className="bys-footer-links" aria-label="Footer">
          {FOOTER_LINKS.map((link) => (
            <a key={link.href} href={link.href} className="text-muted-foreground hover:text-foreground">
              {link.label}
            </a>
          ))}
        </nav>
      </div>
      <p className="mt-6 text-[11px] text-muted-foreground">
        © {new Date().getFullYear()} BeforeYouSign.
      </p>
    </footer>
  );
}
