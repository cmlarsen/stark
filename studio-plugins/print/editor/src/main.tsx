import { createRoot } from "react-dom/client";

import { App } from "./App";
import { createBridge, type HostContext } from "./bridge";

const bridge = createBridge();
const root = document.getElementById("root")!;

/** The app's theme and colours, now and whenever they change. */
function dress(context: HostContext) {
  const page = document.documentElement;
  page.dataset.theme = context.theme ?? "dark";
  for (const [name, value] of Object.entries(context.styles?.variables ?? {})) {
    page.style.setProperty(name, value);
  }
}

void bridge
  .initialize()
  .then((context) => {
    dress(context);
    bridge.onContext((next) => {
      dress(next);
      window.dispatchEvent(new Event("themechange"));
    });
    createRoot(root).render(<App bridge={bridge} context={context} />);
  })
  .catch((error: unknown) => {
    root.textContent = `Cannot open the Print page. ${error instanceof Error ? error.message : String(error)}`;
  });
