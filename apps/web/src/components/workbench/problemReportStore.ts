import { create } from "zustand";

import { isElectron } from "~/env";
import type { ProblemScreen } from "../settings/reportProblem";
import { useOpenWorkspaceStore } from "./openWorkspace";
import { readStudioInterface } from "./studioInterface";

/** What the app showed when the report was opened; null with none open. */
export const useProblemReportStore = create<{ readonly screen: ProblemScreen | null }>()(() => ({
  screen: null,
}));

function readScreen(): ProblemScreen {
  const workspace = useOpenWorkspaceStore.getState().workspace;
  return {
    // The desktop app keeps its place in the hash.
    route: isElectron ? window.location.hash.slice(1) || "/" : window.location.pathname,
    folder: workspace?.folder ?? null,
    part: workspace?.part?.path ?? null,
    level: readStudioInterface(),
    theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
    window: `${window.innerWidth} × ${window.innerHeight} at ${window.devicePixelRatio}x`,
    runsIn: isElectron ? "Desktop app" : "Browser",
  };
}

/** Report a problem, from every place that offers it; one already open stays as it is. */
export function openProblemReport(): void {
  if (useProblemReportStore.getState().screen !== null) return;
  useProblemReportStore.setState({ screen: readScreen() });
}

export const closeProblemReport = () => useProblemReportStore.setState({ screen: null });
