const STEPS = [
  {
    step: "1",
    title: "Add your lease",
    description: "Upload a PDF or paste the text. You can also try a sample lease.",
  },
  {
    step: "2",
    title: "See what could cost you",
    description: "Open the page next to a fee or deadline to read the exact wording.",
  },
  {
    step: "3",
    title: "Ask about your lease",
    description: "Try a real situation, like a friend staying over for a week. See which part of the lease applies.",
  },
] as const;

export function LandingHowItWorks() {
  return (
    <section id="how-it-works" className="bys-landing-container bys-process" aria-labelledby="process-heading">
      <h2 id="process-heading" className="bys-landing-heading">How it works</h2>
      <ol className="bys-process-list">
        {STEPS.map((item) => (
          <li key={item.step} className="bys-process-step">
            <span className="bys-process-node" aria-hidden="true">
              {item.step}
            </span>
            <div>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
