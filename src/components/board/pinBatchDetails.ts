// A tall sidebar travels with the page between its two sticky positions.
// The grid keeps it inside the batch even when the selected list is short.
export function pinBatchDetails(element: HTMLDivElement | null) {
  if (!element) return;
  const panel = element;
  const gap = 16;
  let maxTop: number;
  let minTop: number;
  let inset = Infinity;
  let lastY: number;

  function clamp(top: number) {
    return Math.max(minTop, Math.min(maxTop, top));
  }

  function move(delta: number) {
    const next = clamp(inset + delta);
    if (next === inset) return;
    inset = next;
    panel.style.top = `${inset}px`;
  }

  function scroll() {
    const y = Math.max(0, window.scrollY);
    move(lastY - y);
    lastY = y;
  }

  function reveal(event: FocusEvent) {
    if (!(event.target instanceof HTMLElement)) return;
    const { top, bottom } = event.target.getBoundingClientRect();
    if (top < maxTop + gap) move(maxTop + gap - top);
    else if (bottom > window.innerHeight - gap) move(window.innerHeight - gap - bottom);
  }

  function reset() {
    window.removeEventListener("scroll", scroll);
    panel.removeEventListener("focusin", reveal);
    panel.style.removeProperty("top");
  }

  function measure() {
    reset();
    const style = getComputedStyle(panel);
    if (style.position !== "sticky") return;

    maxTop = parseFloat(style.top);
    minTop = window.innerHeight - panel.offsetHeight - gap;
    if (minTop >= maxTop) {
      inset = maxTop;
      return;
    }
    inset = clamp(inset);
    panel.style.top = `${inset}px`;
    lastY = window.scrollY;
    window.addEventListener("scroll", scroll, { passive: true });
    panel.addEventListener("focusin", reveal);
  }

  const observer = new ResizeObserver(measure);
  observer.observe(panel, { box: "border-box" });
  window.addEventListener("resize", measure);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", measure);
    reset();
  };
}
