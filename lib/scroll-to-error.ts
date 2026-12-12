export function scrollToFieldById(elementId: string) {
  if (typeof document === "undefined") return;
  const el = document.getElementById(elementId);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  if (typeof el.focus === "function") {
    el.focus({ preventScroll: true });
  }
}

export function scrollToFirstError(
  errors: Record<string, string | undefined>,
  idMap: Record<string, string>
) {
  for (const [key, msg] of Object.entries(errors)) {
    if (!msg) continue;
    const targetId = idMap[key];
    if (targetId) {
      // Defer slightly so React commits aria-invalid/error styles before scrolling.
      requestAnimationFrame(() => scrollToFieldById(targetId));
      return;
    }
  }
}
