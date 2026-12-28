/**
 * Printers behind one shape: `status`, `photo`, `send`, `begin`, `control`. Klipper through Moonraker
 * is the first; another kind is another entry in PRINTERS.
 */
const clean = (address) => {
  const url = new URL(/^https?:\/\//i.test(address) ? address : `http://${address}`);
  if (url.username || url.password)
    throw new Error("Leave names and passwords out of the printer's address.");
  return url.origin;
};

class Moonraker {
  constructor(address) {
    this.base = clean(address);
  }
  async ask(path, init = {}, timeout = 8_000) {
    let response;
    try {
      response = await fetch(this.base + path, { ...init, signal: AbortSignal.timeout(timeout) });
    } catch {
      throw new Error(
        `Cannot connect to the printer at ${this.base}. Check that it is on and on this network.`,
      );
    }
    if (response.status === 401)
      throw new Error(
        "The printer requires sign-in. Add this computer to Moonraker's trusted clients.",
      );
    if (!response.ok)
      throw new Error(
        `The printer answered ${response.status}: ${(await response.text()).slice(0, 200)}`,
      );
    return response;
  }
  async json(path, init, timeout) {
    return (await (await this.ask(path, init, timeout)).json()).result;
  }
  async status() {
    const info = await this.json("/server/info");
    if (info.klippy_state !== "ready") {
      return {
        state: "not ready",
        ready: false,
        message: `Klipper says: ${info.klippy_state ?? "not connected"}`,
      };
    }
    const { status } = await this.json(
      "/printer/objects/query?print_stats&virtual_sdcard&heater_bed&extruder&toolhead",
    );
    const print = status.print_stats,
      bed = status.heater_bed,
      nozzle = status.extruder;
    const busy = ["printing", "paused"].includes(print.state);
    const progress = status.virtual_sdcard.progress ?? 0;
    return {
      state: print.state,
      ready: !busy,
      busy,
      message: print.message || null,
      file: print.filename || null,
      progress: busy || print.state === "complete" ? progress : null,
      seconds: Math.round(print.print_duration ?? 0),
      layer: print.info?.current_layer ?? null,
      layers: print.info?.total_layer ?? null,
      nozzle: nozzle && { now: nozzle.temperature, target: nozzle.target },
      bed: bed && { now: bed.temperature, target: bed.target },
      reach: status.toolhead
        ? {
            min: status.toolhead.axis_minimum.slice(0, 3),
            max: status.toolhead.axis_maximum.slice(0, 3),
          }
        : null,
    };
  }
  /** One webcam picture as a data URL, or null with no camera. */
  async photo() {
    const { webcams } = await this.json("/server/webcams/list");
    const camera = webcams.find((each) => each.enabled !== false && each.snapshot_url);
    if (!camera) return null;
    const response = await fetch(new URL(camera.snapshot_url, `${this.base}/`), {
      signal: AbortSignal.timeout(8_000),
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8)
      throw new Error("The webcam did not send a picture.");
    return {
      image: `data:image/jpeg;base64,${bytes.toString("base64")}`,
      flipX: camera.flip_horizontal === true,
      flipY: camera.flip_vertical === true,
      rotation: camera.rotation ?? 0,
    };
  }
  /** Uploads without starting, then checks that the printer holds the same number of bytes. */
  async send(name, bytes) {
    const form = new FormData();
    form.set("root", "gcodes");
    form.set("print", "false");
    form.set("file", new Blob([bytes]), name);
    await this.ask("/server/files/upload", { method: "POST", body: form }, 300_000);
    const there = await this.json(
      `/server/files/metadata?filename=${encodeURIComponent(name)}`,
      {},
      60_000,
    );
    if (there.size !== bytes.length)
      throw new Error("The file on the printer does not match. The print was not started.");
  }
  begin(name) {
    return this.json(
      `/printer/print/start?filename=${encodeURIComponent(name)}`,
      { method: "POST" },
      60_000,
    );
  }
  control(action) {
    if (!["pause", "resume", "cancel"].includes(action))
      throw new Error(`Unknown action ${action}`);
    return this.json(`/printer/print/${action}`, { method: "POST" }, 60_000);
  }
}

export const PRINTERS = {
  moonraker: { name: "Klipper (Moonraker)", connect: (address) => new Moonraker(address) },
};
