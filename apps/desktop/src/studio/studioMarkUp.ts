import type { WebFrameMain } from "electron";

type ViewFrame = Pick<WebFrameMain, "url" | "executeJavaScript">;

/**
 * Presses Draw in a CAD view, for the toolbar's Mark up. A view runs on an origin of its own, out of
 * the page's reach, so its frame is asked from here; the page names only which view, never what to
 * run. Answers whether the tool is in hand; pressing it again leaves it so.
 */
const PRESS_DRAW = `(() => {
  const draw = document.querySelector('button[aria-keyshortcuts="P"]');
  if (draw === null || draw.disabled) return false;
  if (draw.getAttribute("aria-pressed") !== "true") draw.click();
  return true;
})()`;

export async function markUp(frames: ReadonlyArray<ViewFrame>, url: unknown): Promise<boolean> {
  if (typeof url !== "string" || !url.startsWith("mcp-app://")) return false;
  const frame = frames.find((entry) => entry.url === url);
  return frame !== undefined && (await frame.executeJavaScript(PRESS_DRAW)) === true;
}
