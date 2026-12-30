const SAMPLE_CLAUSES = [
  {
    label: "Late rent",
    excerpt: "One late payment means you have to pay back every rent discount.",
    continuation: "After six months at $75 off, that’s $450.",
    question: "What if I’m late just once?",
    tone: "yellow",
  },
  {
    label: "Guests",
    excerpt: "Seven nights in one month would cost $100.",
    continuation: "If it’s their first visit that month, three nights are free. The next four cost $25 each.",
    question: "Can my partner stay for a week?",
    tone: "purple",
  },
  {
    label: "Moving out",
    excerpt: "Your lease renews for another year unless you give notice.",
    continuation: "Give written notice at least 60 days before the lease ends.",
    question: "Can I just leave when the lease ends?",
    tone: "blue",
  },
] as const;

export function LandingPreviewSection() {
  return (
    <section className="bys-sample-section" aria-labelledby="sample-preview-heading">
      <div className="bys-landing-container bys-sample-layout">
        <div className="bys-sample-intro">
          <h2 id="sample-preview-heading" className="bys-landing-heading">What can I ask about my lease?</h2>
        </div>

        <article className="bys-sample-sheet" aria-label="Illustrative residential lease with questions">
          <svg className="bys-sample-paperclip" viewBox="0 0 32 76" fill="none" aria-hidden="true">
            <path d="M24 22V12a9 9 0 0 0-18 0v47a8 8 0 0 0 16 0V28a5 5 0 0 0-10 0v29" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <h3 className="bys-sample-title">One sample lease, three questions</h3>
          <div>
            {SAMPLE_CLAUSES.map((clause) => (
              <section key={clause.label} className={`bys-sample-row bys-sample-${clause.tone}`}>
                <aside className="bys-sample-note" aria-label="Renter question"><p>{clause.question}</p></aside>
                <svg className="bys-sample-connector" viewBox="0 0 80 32" fill="none" aria-hidden="true">
                  <path d="M2 24Q37 2 76 20M68 12L76 20L65 22" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <div className="bys-sample-clause">
                  <h4>{clause.label}</h4>
                  <p className="bys-sample-excerpt"><mark>{clause.excerpt}</mark></p>
                  <p className="bys-sample-continuation">{clause.continuation}</p>
                </div>
              </section>
            ))}
          </div>
        </article>
      </div>
    </section>
  );
}
