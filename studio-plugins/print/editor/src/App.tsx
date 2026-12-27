/** The Print page: the layers on the plate at the left, and beside them the few choices, then Start. */
import { useCallback, useEffect, useRef, useState } from "react";

import type { Bridge } from "./bridge";
import { type Preview, PrintView } from "./view";

interface Job {
  readonly id: string;
  readonly part: string;
  readonly material: string;
  readonly quality: string;
  readonly printer: string;
  readonly changes: Changes;
  readonly time: string | null;
  readonly grams: number | null;
  readonly layers: number;
  readonly size: ReadonlyArray<number> | null;
  readonly warnings: ReadonlyArray<string>;
}
interface Changes {
  readonly supports?: string;
  readonly infill?: number;
  readonly brim?: number;
  readonly scale?: number;
}
interface State {
  readonly unchanged: false;
  readonly revision: number;
  readonly model: string | null;
  readonly slicing: boolean;
  readonly problem: string | null;
  readonly choices: {
    readonly slicer: string;
    readonly slicers: ReadonlyArray<{ readonly id: string; readonly name: string }>;
    readonly printers: ReadonlyArray<string>;
    readonly printer: string;
    readonly qualities: ReadonlyArray<string>;
    readonly materials: Readonly<Record<string, ReadonlyArray<string>>>;
  } | null;
  readonly printer: { readonly address: string; readonly kindName: string } | null;
  readonly job: Job | null;
}
interface Machine {
  readonly connected: boolean;
  readonly message: string | null;
  readonly state?: string;
  readonly busy?: boolean;
  readonly file?: string | null;
  readonly progress?: number | null;
  readonly layer?: number | null;
  readonly layers?: number | null;
  readonly nozzle?: { readonly now: number; readonly target: number };
  readonly bed?: { readonly now: number; readonly target: number };
  readonly reach?: { readonly max: ReadonlyArray<number> } | null;
  readonly refusal?: string | null;
}
interface Photo {
  readonly image: string;
  readonly flipX: boolean;
  readonly flipY: boolean;
  readonly rotation: number;
}

const words = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Asks again and again while shown, never two at once. */
function useRepeat(work: () => Promise<void>, wait: number, on: boolean) {
  const latest = useRef(work);
  useEffect(() => {
    latest.current = work;
  });
  useEffect(() => {
    if (!on) return;
    let timer = 0;
    let stopped = false;
    const loop = async () => {
      if (!document.hidden) await latest.current();
      if (!stopped) timer = window.setTimeout(loop, wait);
    };
    void loop();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [wait, on]);
}

export function App({ bridge }: { readonly bridge: Bridge }) {
  const [state, setState] = useState<State | null>(null);
  const [machine, setMachine] = useState<Machine | null>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<Preview | null>(null);
  const [layer, setLayer] = useState(0);
  // Each check holds the print it was made for, so a new print starts with neither.
  const [plateFor, setPlateFor] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const view = useRef<PrintView | null>(null);
  const revision = useRef(-1);

  const refresh = useCallback(async () => {
    try {
      const next = await bridge.call<State | { unchanged: true }>("panel_state", {
        revision: revision.current,
      });
      if (next.unchanged) return;
      revision.current = next.revision;
      setState(next);
    } catch (error) {
      setNotice(words(error));
    }
  }, [bridge]);
  const look = useCallback(async () => {
    try {
      setMachine(await bridge.call<Machine>("panel_printer"));
    } catch (error) {
      setMachine({ connected: false, message: words(error) });
    }
  }, [bridge]);

  // The part this page was opened on could not be: say why, where the part would be.
  useEffect(
    () =>
      bridge.onOpened((result) => {
        if (result.isError)
          setNotice(result.content?.map((item) => item.text ?? "").join(" ") ?? null);
      }),
    [bridge],
  );

  const job = state?.job ?? null;
  const jobId = job?.id ?? null;
  const preview = drawn !== null && drawn.job === jobId ? drawn : null;
  const plateClear = jobId !== null && plateFor === jobId;
  const loaded = jobId !== null && loadedFor === jobId;
  const connected = machine?.connected === true;
  useRepeat(refresh, 1000, true);
  useRepeat(look, 3000, state?.printer != null);
  useRepeat(
    async () => {
      try {
        setPhoto((await bridge.call<{ photo: Photo | null }>("panel_photo")).photo);
        setPhotoProblem(null);
      } catch (error) {
        setPhotoProblem(words(error));
      }
    },
    machine?.busy ? 1500 : 5000,
    connected,
  );

  useEffect(() => {
    view.current = new PrintView(holder.current!);
    return () => view.current?.dispose();
  }, []);
  const [width, depth] = machine?.reach?.max ?? [];
  useEffect(() => {
    if (width && depth) view.current?.setPlate(width, depth);
  }, [width, depth]);

  // A part with no print yet is sliced with the usual presets, so there is something to look at.
  const asked = useRef<string | null>(null);
  const slice = useCallback(
    async (choices: Record<string, unknown>) => {
      setNotice(null);
      try {
        await bridge.call("panel_slice", choices);
      } catch {
        // The page's state carries the reason.
      }
      await refresh();
    },
    [bridge, refresh],
  );
  useEffect(() => {
    if (!state?.model || state.job || state.slicing || state.problem) return;
    const key = `${state.model}/${state.revision}`;
    if (asked.current === key) return;
    asked.current = key;
    void slice({});
  }, [state, slice]);

  useEffect(() => {
    if (jobId === null) return;
    let current = true;
    bridge
      .call<Preview>("panel_preview", { job: jobId })
      .then((next) => {
        if (!current) return;
        setDrawn(next);
        setLayer(next.layers.length - 1);
      })
      .catch((error: unknown) => current && setNotice(words(error)));
    return () => {
      current = false;
    };
  }, [bridge, jobId]);
  useEffect(() => view.current?.setPrint(preview), [preview]);
  useEffect(() => {
    if (preview !== null) view.current?.showLayer(layer);
  }, [layer, preview]);

  const change = (next: Record<string, unknown>) => {
    if (!job) return void slice(next);
    const { printer, quality, material, changes } = job;
    // A choice that no longer fits goes back to a preset that does.
    const base =
      next.printer || next.slicer
        ? {}
        : next.quality
          ? { printer, quality }
          : { printer, quality, material };
    void slice({ ...base, ...changes, ...next });
  };
  const start = async () => {
    if (!job) return;
    setSending(true);
    setNotice(null);
    try {
      await bridge.call("panel_start", { job: job.id, material: job.material, plateClear });
      setPlateFor(null);
      setLoadedFor(null);
      await look();
    } catch (error) {
      setNotice(words(error));
    }
    setSending(false);
  };
  const control = async (action: "pause" | "resume" | "cancel") => {
    setStopping(false);
    try {
      await bridge.call("panel_control", { action });
      await look();
    } catch (error) {
      setNotice(words(error));
    }
  };

  const choices = state?.choices ?? null;
  const materials = (choices && job && choices.materials[job.quality]) ?? [];
  const top = preview?.layers[layer]?.[0];

  return (
    <main className="page">
      <section className="stage">
        <div className="canvas" ref={holder} />
        {!state?.model && (
          <p className="empty">
            Ask for a part in the chat, then say “print it”. It shows up here.
          </p>
        )}
        {state?.slicing && (
          <p className="working" role="status">
            Working out the layers…
          </p>
        )}
        {preview && (
          <label className="layers">
            <span>
              Layer {layer + 1} of {preview.layers.length}
              {top === undefined ? "" : `, ${top.toFixed(2)} mm`}
            </span>
            <input
              type="range"
              min={0}
              max={preview.layers.length - 1}
              value={layer}
              onChange={(event) => setLayer(Number(event.target.value))}
            />
            {preview.simplified && (
              <small>Large print: only outlines and supports are drawn.</small>
            )}
          </label>
        )}
      </section>

      <aside className="side">
        <header>
          <h1>{state?.model ?? "Print"}</h1>
          {job?.size && <p className="muted">{job.size.join(" × ")} mm</p>}
        </header>

        {machine?.busy ? (
          <section>
            <h2>{machine.state === "paused" ? "Paused" : "Printing"}</h2>
            <p className="muted file">{machine.file}</p>
            <progress max={1} value={machine.progress ?? 0} aria-label="Print progress" />
            <p>
              {Math.round((machine.progress ?? 0) * 100)}%
              {machine.layer != null &&
                machine.layers != null &&
                `, layer ${machine.layer} of ${machine.layers}`}
            </p>
            {stopping ? (
              <div className="row">
                <button type="button" className="danger" onClick={() => void control("cancel")}>
                  Yes, stop it for good
                </button>
                <button type="button" onClick={() => setStopping(false)}>
                  Keep printing
                </button>
              </div>
            ) : (
              <div className="row">
                <button
                  type="button"
                  onClick={() => void control(machine.state === "paused" ? "resume" : "pause")}
                >
                  {machine.state === "paused" ? "Resume" : "Pause"}
                </button>
                <button type="button" onClick={() => setStopping(true)}>
                  Stop
                </button>
              </div>
            )}
          </section>
        ) : (
          job &&
          choices && (
            <section aria-busy={state?.slicing}>
              <dl className="facts">
                <div>
                  <dt>Time</dt>
                  <dd>{job.time ?? "not given"}</dd>
                </div>
                <div>
                  <dt>Filament</dt>
                  <dd>{job.grams === null ? "not given" : `${job.grams} g`}</dd>
                </div>
              </dl>
              {job.warnings.length > 0 && (
                <div className="warning">
                  <strong>The slicer warns</strong>
                  <ul>
                    {job.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                  {job.changes.supports !== "auto" &&
                    job.warnings.some((each) => /support|overhang|floating|bridg/i.test(each)) && (
                      <button type="button" onClick={() => change({ supports: "auto" })}>
                        Add supports
                      </button>
                    )}
                </div>
              )}
              <Pick
                label="Filament"
                value={job.material}
                from={materials}
                onPick={(material) => change({ material })}
              />
              <Pick
                label="Quality"
                value={job.quality}
                from={choices.qualities}
                onPick={(quality) => change({ quality })}
              />
              <details>
                <summary>More options</summary>
                {choices.slicers.length > 1 && (
                  <label className="field">
                    <span>Slicer</span>
                    <select
                      value={choices.slicer}
                      onChange={(event) => change({ slicer: event.target.value })}
                    >
                      {choices.slicers.map(({ id, name }) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <Pick
                  label="Printer preset"
                  value={job.printer}
                  from={choices.printers}
                  onPick={(printer) => change({ printer })}
                />
                <label className="field">
                  <span>Supports</span>
                  <select
                    value={job.changes.supports ?? "preset"}
                    onChange={(event) => change({ supports: event.target.value })}
                  >
                    <option value="preset">As the preset has it</option>
                    <option value="auto">Add where needed</option>
                    <option value="none">None</option>
                  </select>
                </label>
                <Amount
                  label="Infill, %"
                  value={job.changes.infill}
                  max={100}
                  onSet={(infill) => change({ infill })}
                />
                <Amount
                  label="Brim, mm"
                  value={job.changes.brim}
                  max={20}
                  onSet={(brim) => change({ brim })}
                />
                <Amount
                  label="Size, %"
                  value={job.changes.scale}
                  min={1}
                  max={1000}
                  onSet={(scale) => change({ scale })}
                />
                <p className="muted">
                  Empty means as the preset has it. Sliced with{" "}
                  {choices.slicers.find(({ id }) => id === choices.slicer)?.name}.
                </p>
              </details>
            </section>
          )
        )}

        {state && !state.printer && <Connect bridge={bridge} onDone={refresh} />}
        {state?.printer && (
          <section>
            <h2>Printer</h2>
            {photo && connected && (
              <img
                className="photo"
                src={photo.image}
                alt="The printer now, from its webcam"
                style={{
                  transform: `rotate(${photo.rotation}deg) scale(${photo.flipX ? -1 : 1}, ${photo.flipY ? -1 : 1})`,
                }}
              />
            )}
            {photoProblem && connected && (
              <p className="muted">No webcam picture: {photoProblem}</p>
            )}
            <p className="muted">
              {!machine
                ? "Looking for it…"
                : connected
                  ? `Nozzle ${Math.round(machine.nozzle?.now ?? 0)}°, bed ${Math.round(machine.bed?.now ?? 0)}°`
                  : (machine.message ?? "Not reachable")}
            </p>
          </section>
        )}

        {state?.problem && (
          <p className="problem" role="alert">
            {state.problem}
            {state.model && !state.job && !state.slicing && (
              <button type="button" onClick={() => void slice({})}>
                Try again with my usual settings
              </button>
            )}
          </p>
        )}
        {notice && (
          <p className="problem" role="alert">
            {notice}
          </p>
        )}

        {job && connected && !machine?.busy && (
          <section className="go">
            {machine?.refusal ? (
              <p className="problem">{machine.refusal}</p>
            ) : (
              <>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={plateClear}
                    onChange={(event) => setPlateFor(event.target.checked ? jobId : null)}
                  />
                  The plate is empty and clean
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={loaded}
                    onChange={(event) => setLoadedFor(event.target.checked ? jobId : null)}
                  />
                  {job.material} is loaded
                </label>
                <button
                  type="button"
                  className="start"
                  disabled={!plateClear || !loaded || sending || state?.slicing}
                  onClick={() => void start()}
                >
                  {sending ? "Sending…" : "Start printing"}
                </button>
              </>
            )}
          </section>
        )}
      </aside>
    </main>
  );
}

function Pick(props: {
  readonly label: string;
  readonly value: string;
  readonly from: ReadonlyArray<string>;
  readonly onPick: (value: string) => void;
}) {
  return (
    <label className="field">
      <span>{props.label}</span>
      <select value={props.value} onChange={(event) => props.onPick(event.target.value)}>
        {props.from.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    </label>
  );
}

function Amount(props: {
  readonly label: string;
  readonly value: number | undefined;
  readonly min?: number;
  readonly max: number;
  readonly onSet: (value: number | undefined) => void;
}) {
  const set = (text: string) => {
    const value = text.trim() === "" ? undefined : Number(text);
    if (value !== props.value && !Number.isNaN(value)) props.onSet(value);
  };
  return (
    <label className="field">
      <span>{props.label}</span>
      <input
        key={props.value ?? ""}
        type="number"
        min={props.min ?? 0}
        max={props.max}
        defaultValue={props.value ?? ""}
        onBlur={(event) => set(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      />
    </label>
  );
}

function Connect({
  bridge,
  onDone,
}: {
  readonly bridge: Bridge;
  readonly onDone: () => Promise<void>;
}) {
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [trying, setTrying] = useState(false);
  const connect = async () => {
    setTrying(true);
    setProblem(null);
    try {
      await bridge.call("panel_connect", { address });
      await onDone();
    } catch (error) {
      setProblem(words(error));
    }
    setTrying(false);
  };
  return (
    <section>
      <h2>Connect your printer</h2>
      <p className="muted">For Klipper printers. Use the address you open Mainsail or Fluidd at.</p>
      <div className="row">
        <input
          aria-label="Printer address"
          placeholder="printer.local"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && address && void connect()}
        />
        <button type="button" disabled={!address || trying} onClick={() => void connect()}>
          {trying ? "Trying…" : "Connect"}
        </button>
      </div>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
