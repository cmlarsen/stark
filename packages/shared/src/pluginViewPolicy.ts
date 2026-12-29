/** A host source with a real host: `*` only as a leading `*.` label, never alone. */
const DOMAIN =
  /^(?:https?:\/\/|wss?:\/\/)?(?:\*\.)?[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*(?::\d+|:\*)?(?:\/[^\s;,'"]*)?$/;
/** Scheme sources a view may name: pages that build workers and models from `blob:`/`data:` URLs fetch them. */
const SCHEMES = new Set(["data:", "blob:"]);

function domains(list: unknown): string[] {
  return Array.isArray(list)
    ? list
        .filter(
          (entry): entry is string =>
            typeof entry === "string" && (SCHEMES.has(entry) || DOMAIN.test(entry)),
        )
        .slice(0, 32)
    : [];
}

/**
 * The response policy for one view, from its resource's `_meta.ui.csp`: no
 * network unless it names domains, scripts and styles inline or from its
 * `resourceDomains`, and workers from `blob:`.
 */
export function pluginViewContentSecurityPolicy(csp: unknown): string {
  const declared = (csp !== null && typeof csp === "object" ? csp : {}) as Record<string, unknown>;
  const connect = domains(declared.connectDomains);
  const resources = domains(declared.resourceDomains);
  const frames = domains(declared.frameDomains);
  const join = (...parts: string[]) => parts.join(" ");
  return [
    "default-src 'none'",
    `script-src ${join("'unsafe-inline'", "'wasm-unsafe-eval'", "blob:", ...resources)}`,
    `style-src ${join("'unsafe-inline'", ...resources)}`,
    `img-src ${join("data:", "blob:", ...resources)}`,
    `font-src ${join("data:", ...resources)}`,
    `media-src ${join("data:", "blob:", ...resources)}`,
    `connect-src ${connect.length > 0 ? connect.join(" ") : "'none'"}`,
    `frame-src ${frames.length > 0 ? frames.join(" ") : "'none'"}`,
    "worker-src blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

const attribute = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** A view's page with its policy as a meta tag ahead of any script, where no response carries it. */
export function withPluginViewPolicy(html: string, csp: unknown): string {
  const doctype = /^\uFEFF?\s*<!doctype[^>]*>/i.exec(html)?.[0] ?? "";
  const policy = attribute(pluginViewContentSecurityPolicy(csp));
  return `${doctype}<meta http-equiv="Content-Security-Policy" content="${policy}">${html.slice(doctype.length)}`;
}
