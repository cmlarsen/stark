import { useEffect } from "react";

/** Less than this is Safari's own bars moving, not a keyboard. */
const LEAST_KEYBOARD_HEIGHT = 120;

/** How much of the page the on-screen keyboard covers: iOS lays it over the page, never resizing it. */
export function keyboardHeight(
  pageHeight: number,
  visible: { readonly height: number; readonly scale: number },
): number {
  // A pinch zoom shrinks the visible part too, with no keyboard up.
  const covered = Math.round(pageHeight - visible.height * visible.scale);
  return covered < LEAST_KEYBOARD_HEIGHT ? 0 : covered;
}

/**
 * iOS zooms the page into any field whose text is under 16px, a plugin view's too, and leaves it
 * zoomed. A maximum scale stops that there and nothing else: iOS lets a person pinch past it.
 */
function holdFocusZoom(): () => void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (meta === null || !CSS.supports("-webkit-touch-callout", "none")) return () => {};
  const before = meta.content;
  meta.content = `${before}, maximum-scale=1`;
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
    const restoreZoom = holdFocusZoom();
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
      restoreZoom();
    };
  }, []);
}
