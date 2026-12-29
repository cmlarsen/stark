import { describe, expect, it } from "vite-plus/test";

import type { RightPanelSurface } from "~/rightPanelStore";
import { keyboardHeight, phoneViewport } from "./phoneKeyboard";
import {
  openedByPerson,
  phoneModel,
  phonePlace,
  showPhoneChat,
  showPhonePanel,
  usePhoneChat,
} from "./phonePlace";

const overview: RightPanelSurface = { id: "files", kind: "files" };
const view = (id: string, pluginId: string) =>
  ({ id, kind: "plugin-app", pluginId }) as RightPanelSurface;
const model = (id: string) => view(id, "text-to-cad");
const print = view("p", "print");

describe("phonePlace", () => {
  it.each([
    ["the model in front", false, true, model("a"), "model"],
    ["the Print page in front", false, true, print, "print"],
    ["the Overview in front", false, true, overview, "overview"],
    ["the chat over an open model", true, true, model("a"), "chat"],
    ["no panel open", false, false, model("a"), "chat"],
  ] as const)("%s", (_name, chatInFront, panelOpen, surface, place) => {
    expect(phonePlace({ chatInFront, panelOpen, surface })).toBe(place);
  });
});

describe("phoneModel", () => {
  it("goes back to the model in front, else the last one opened", () => {
    const surfaces = [model("a"), overview, model("b"), print];
    expect(phoneModel(surfaces, "a")?.id).toBe("a");
    expect(phoneModel(surfaces, "files")?.id).toBe("b");
    expect(phoneModel(surfaces, "p")?.id).toBe("b");
    expect(phoneModel([overview, print], "p")).toBeNull();
  });
});

describe("openedByPerson", () => {
  const panels = (revision: number, activeSurfaceId: string, isOpen = true) => ({
    byThreadKey: { chat: { isOpen, activeSurfaceId, surfaces: [] } },
    userActionRevisionByThreadKey: { chat: revision },
  });
  it.each([
    ["the person opens another surface", panels(2, "b"), panels(1, "a"), true],
    ["the person opens the panel", panels(2, "a"), panels(1, "a", false), true],
    ["the agent opens a surface", panels(1, "b"), panels(1, "a"), false],
    ["the panel only steps back", panels(2, "a"), panels(1, "a"), false],
    ["the person closes the panel", panels(2, "a", false), panels(1, "a"), false],
  ] as const)("%s", (_name, now, before, opened) => {
    expect(openedByPerson("chat", now, before)).toBe(opened);
    expect(openedByPerson("another chat", now, before)).toBe(false);
  });
});

describe("showPhoneChat", () => {
  it("fronts the chat on screen, or one about to open, and no other", () => {
    usePhoneChat.setState({ front: null, onScreen: "a" });
    showPhoneChat();
    expect(usePhoneChat.getState().front).toBe("a");
    showPhoneChat("b");
    expect(usePhoneChat.getState().front).toBe("b");
    showPhonePanel();
    expect(usePhoneChat.getState().front).toBeNull();
  });
});

describe("keyboardHeight", () => {
  it.each([
    ["the keyboard up", { height: 420, scale: 1 }, 380],
    ["Safari's own bar", { height: 740, scale: 1 }, 0],
    ["a pinch zoom", { height: 400, scale: 2 }, 0],
  ])("%s", (_name, visible, height) => {
    expect(keyboardHeight(800, visible)).toBe(height);
  });
});

describe("phoneViewport", () => {
  it("has the keyboard lie over the page, whatever the page asked for", () => {
    const page = "width=device-width, viewport-fit=cover, interactive-widget=resizes-content";
    const phone = "width=device-width, viewport-fit=cover, interactive-widget=resizes-visual";
    expect(phoneViewport(page, false)).toBe(phone);
    expect(phoneViewport(page, true)).toBe(`${phone}, maximum-scale=1`);
  });
});
