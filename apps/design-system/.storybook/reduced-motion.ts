/** Animations that may keep running: they are the only sign that something is happening. */
const ALLOWED = new Set(["spin", "motion-highlight"]);
const MOVES = /^(transform|translate|scale|rotate|height|width|top|left)$/;

const seconds = (value: string) => Math.max(...value.split(",").map((part) => Number.parseFloat(part) * (part.trim().endsWith("ms") ? 0.001 : 1)));
const nameOf = (element: Element) => `<${element.tagName.toLowerCase()} class="${element.getAttribute("class") ?? ""}">`;

/**
 * Records everything that moves on the page, whether CSS or Motion moves it.
 * Motion writes one inline `transform` per frame, so a handful of different
 * values on one element is a movement and a single jump is not.
 */
export function watchMovement(): () => string[] {
  const frames = new Map<Element, Set<string>>();
  const found = new Set<string>();

  const observer = new MutationObserver((records) => {
    for (const { target } of records) {
      if (!(target instanceof HTMLElement || target instanceof SVGElement)) continue;
      const { transform, height } = target.style;
      const seen = frames.get(target) ?? new Set();
      frames.set(target, seen.add(`${transform} ${height}`));
      if (seen.size > 3) found.add(`inline style on ${nameOf(target)}`);
    }
  });
  observer.observe(document, { subtree: true, attributes: true, attributeFilter: ["style"] });

  const onAnimation = ({ animationName, target, pseudoElement }: AnimationEvent) => {
    const style = getComputedStyle(target as Element, pseudoElement || null);
    if (!ALLOWED.has(animationName) && seconds(style.animationDuration) > 0.02) found.add(`animation ${animationName} on ${nameOf(target as Element)}`);
  };
  const onTransition = ({ propertyName, target }: TransitionEvent) => {
    if (MOVES.test(propertyName) && seconds(getComputedStyle(target as Element).transitionDuration) > 0.02) found.add(`transition of ${propertyName} on ${nameOf(target as Element)}`);
  };
  document.addEventListener("animationstart", onAnimation);
  document.addEventListener("transitionrun", onTransition);

  return () => {
    observer.disconnect();
    document.removeEventListener("animationstart", onAnimation);
    document.removeEventListener("transitionrun", onTransition);
    return [...found];
  };
}
