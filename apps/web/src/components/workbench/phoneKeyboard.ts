import { useEffect } from "react";

/** Less than this is Safari's own bars moving, not a keyboard. */
const LEAST_KEYBOARD_HEIGHT = 120;

/** How much of the page the on-screen keyboard covers: it lies over the page (`phoneViewport`). */
export function keyboardHeight(
  pageHeight: number,
  visible: { readonly height: number; readonly scale: number },
): number {
  // A pinch zoom shrinks the visible part too, with no keyboard up.
  const covered = Math.round(pageHeight - visible.height * visible.scale);
  return covered < LEAST_KEYBOARD_HEIGHT ? 0 : covered;
}

/**
 * The page's viewport on a phone. The keyboard lies over the page, never shrinking it: Android and
 * Safari 27.4 would do that, and `phone.css` then took the short page for a phone on its side.
 * iOS also zooms into any field whose text is under 16px, a plugin view's too, and stays zoomed: a
 * maximum scale stops that there and nothing else, as iOS lets a person pinch past it.
 */
export function phoneViewport(content: string, ios: boolean): string {
  const kept = content
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "" && !part.startsWith("interactive-widget"));
  return [...kept, "interactive-widget=resizes-visual", ...(ios ? ["maximum-scale=1"] : [])].join(
    ", ",
  );
}

function holdPhoneViewport(): () => void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (meta === null) return () => {};
  const before = meta.content;
  meta.content = phoneViewport(before, CSS.supports("-webkit-touch-callout", "none"));
  return () => {
    meta.content = before;
  };
}

/** While mounted, keeps the page's foot above the keyboard (`phone.css`). */
export function usePhoneKeyboard(): void {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the browser's visual viewport, the one report of the on-screen keyboard
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const restoreViewport = holdPhoneViewport();
    const clear = () => {
      root.style.removeProperty("--studio-phone-foot");
      delete root.dataset.studioPhoneKeyboard;
    };
    // iOS slides the page up to the field it focused, before and after the resize. The page already
    // fits above the keyboard, so the slide would only take the field off the top.
    const hold = () => {
      if (root.dataset.studioPhoneKeyboard === undefined) return;
      if (viewport.offsetTop > 0 || window.scrollY > 0) window.scrollTo(0, 0);
    };
    const follow = () => {
      const height = keyboardHeight(root.clientHeight, viewport);
      if (height === 0) return clear();
      root.style.setProperty("--studio-phone-foot", `${height}px`);
      root.dataset.studioPhoneKeyboard = "";
      hold();
    };
    follow();
    viewport.addEventListener("resize", follow);
    viewport.addEventListener("scroll", hold);
    return () => {
      viewport.removeEventListener("resize", follow);
      viewport.removeEventListener("scroll", hold);
      clear();
      restoreViewport();
    };
  }, []);
}
