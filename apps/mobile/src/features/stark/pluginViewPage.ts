import { injectMcpAppThemeBootstrap } from "@t3tools/shared/mcpApp";
import { pluginViewContentSecurityPolicy } from "@t3tools/shared/pluginViewPolicy";

const attribute = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const scriptString = (value: string) =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

/**
 * The page a phone's web view loads for a plugin view. The view sits in a frame, as its bridge
 * posts to `window.parent`, and shares this page's throwaway origin (`baseUrl`): the CAD viewer
 * starts `blob:` workers, which an opaque origin refuses.
 */
export function pluginViewPage(
  document: { readonly html: string; readonly csp: unknown },
  secret: string,
): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${attribute(
    pluginViewContentSecurityPolicy(document.csp),
  )}">`;
  const themed = injectMcpAppThemeBootstrap(document.html);
  const doctype = /^\uFEFF?\s*<!doctype[^>]*>/i.exec(themed)?.[0] ?? "";
  const html = `${doctype}${meta}${themed.slice(doctype.length)}`;
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}iframe{border:0;display:block;width:100%;height:100%}</style></head>
<body><iframe id="view" sandbox="allow-scripts allow-same-origin allow-forms"></iframe>
<script>(function(){var frame=document.getElementById("view"),secret=${scriptString(secret)};
window.addEventListener("message",function(e){if(e.source===frame.contentWindow)window.ReactNativeWebView.postMessage(JSON.stringify({secret:secret,message:e.data}));});
window.__starkViewReceive=function(m){frame.contentWindow&&frame.contentWindow.postMessage(m,"*");};
frame.srcdoc=${scriptString(html)};})();</script></body></html>`;
}
