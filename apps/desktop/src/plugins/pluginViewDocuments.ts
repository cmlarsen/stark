import { pluginViewContentSecurityPolicy } from "@t3tools/shared/pluginViewPolicy";

/**
 * `mcp-app://`: plugin views on desktop. An opaque-origin srcdoc frame breaks module and `blob:`
 * workers and storage (text-to-cad's CAD viewer needs them), so each staged document is its own
 * origin, `mcp-app://<random id>`, same-origin only with itself: it cannot navigate off it, its
 * storage is cleared on release, and it talks to the host by `postMessage` alone.
 */
export const PLUGIN_VIEW_SCHEME = "mcp-app";

/** The scheme's privileges, in the desktop's one `registerSchemesAsPrivileged` list. */
export const PLUGIN_VIEW_SCHEME_PRIVILEGES = {
  scheme: PLUGIN_VIEW_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true },
};

/** Documents the renderer may hold at once; one that never releases (a reload) cannot grow this. */
export const MAX_STAGED_PLUGIN_VIEWS = 64;

export interface StagedPluginView {
  readonly html: string;
  readonly policy: string;
}

/** The view a staged URL names, its origin, or null for anything that is not one of ours. */
function pluginViewOrigin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === `${PLUGIN_VIEW_SCHEME}:` && parsed.hostname !== ""
      ? `${PLUGIN_VIEW_SCHEME}://${parsed.hostname}`
      : null;
  } catch {
    return null;
  }
}

/** Documents staged for the renderer, keyed by the random host of their URL. */
const randomId = () =>
  Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

export function makePluginViewDocuments(random: () => string = randomId) {
  const staged = new Map<string, StagedPluginView>();
  return {
    /** Stages a document and returns its one-off URL. */
    stage: (html: string, csp: unknown): string => {
      const id = random();
      staged.set(id, { html, policy: pluginViewContentSecurityPolicy(csp) });
      while (staged.size > MAX_STAGED_PLUGIN_VIEWS) {
        const oldest = staged.keys().next().value;
        if (oldest === undefined) break;
        staged.delete(oldest);
      }
      return `${PLUGIN_VIEW_SCHEME}://${id}/index.html`;
    },
    /** Drops a staged document; returns the origin whose storage should be cleared. */
    release: (url: string): string | null => {
      const origin = pluginViewOrigin(url);
      if (origin === null) return null;
      staged.delete(new URL(url).hostname);
      return origin;
    },
    /** The response for a request on the scheme. */
    serve: (url: string): Response => {
      const origin = pluginViewOrigin(url);
      const document = origin === null ? undefined : staged.get(new URL(url).hostname);
      if (document === undefined) {
        return new Response("This view was closed. Reopen it.", {
          status: 404,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      }
      return new Response(document.html, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": document.policy,
          "cache-control": "no-store",
        },
      });
    },
  };
}

/**
 * Whether a frame showing `from` may go to `to`. A view's frame stays on its
 * own origin (its pages, its reloads); it never becomes another view or the
 * web. Frames that are not views are not this rule's business.
 */
export function pluginViewNavigationAllowed(from: string | undefined, to: string): boolean {
  const own = pluginViewOrigin(from);
  if (own === null) return true;
  return pluginViewOrigin(to) === own;
}
