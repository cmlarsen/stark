import { createFileRoute } from "@tanstack/react-router";

import { PartsLibraryPage } from "../components/workbench/partsLibrary/PartsLibraryPage";

/** Stark's parts library (`components/workbench/partsLibrary/`). */
export const Route = createFileRoute("/_chat/parts")({
  component: PartsLibraryPage,
});
