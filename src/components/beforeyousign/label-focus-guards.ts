// Base UI 1.3 uses paired focus guards as buttons for VoiceOver in Safari.
// It has no label prop for them. Keep their built-in keyboard behavior intact.
export function labelFocusGuards(container: HTMLElement | null, modal = false) {
  const labels = modal ? ["Move to last control", "Move to first control"] : ["Move to previous control", "Move to next control"];
  container?.querySelectorAll(":scope > [data-base-ui-focus-guard]").forEach((guard, index) => {
    guard.setAttribute("aria-label", labels[index % 2]);
  });
}

// The trigger and portal mount separate guards as the menu opens.
export function watchMenuGuards(actions: HTMLDivElement | null) {
  if (!actions) return;
  const observer = new MutationObserver(() => labelFocusGuards(actions));
  observer.observe(actions, { childList: true });
  return () => observer.disconnect();
}
