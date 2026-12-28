/**
 * The Python the parts library runs through `cad run`: it builds one model of a script and writes
 * what the library keeps of it. Its imports choose the CAD environment, with the script's own header.
 */
export interface DriverJob {
  readonly script: string;
  readonly model: string;
  /** The folder the script's project starts at, which it runs in. */
  readonly root: string;
  /** Written into the script first, so only ever given for a throwaway copy. */
  readonly sizes: Readonly<Record<string, number>>;
  /** Where the part's STEP goes; null writes none. */
  readonly step: string | null;
  readonly facts: string;
}

/** The script's own `# /// script` header, which names the packages it needs. */
const headerOf = (source: string) =>
  /^# \/\/\/ script\r?\n(?:#.*\r?\n)*?# \/\/\/\r?$/m.exec(source)?.[0] ?? "";

export const driverScript = (source: string, job: DriverJob) =>
  `${headerOf(source)}\nimport build123d as bd\nfrom cad import model\nimport json\n\nJOB = json.loads(${JSON.stringify(JSON.stringify(job))})\n${DRIVER}`;

const DRIVER = String.raw`
import importlib.util, os, sys
from pathlib import Path

# A size changed within a second leaves a file of the same length and time, which cached bytecode misses.
sys.dont_write_bytecode = True
script = Path(JOB["script"])
os.chdir(JOB["root"])
sys.path.insert(0, str(script.parent))


def load():
    spec = importlib.util.spec_from_file_location(script.stem, script)
    module = importlib.util.module_from_spec(spec)
    sys.modules[script.stem] = module
    spec.loader.exec_module(module)
    return module


if JOB["sizes"]:
    from cad.engine import parameters

    with parameters.recording() as declared:
        load()
    listed = parameters.rows(declared, os.path.realpath(script))
    edits = [(*row["span"], parameters.spelled(value, row["kind"]))
             for row, value in parameters.changes(listed, JOB["sizes"])]
    script.write_bytes(parameters.splice(script.read_bytes(), edits))
    del sys.modules[script.stem]

handle = getattr(load(), JOB["model"])()
shape = handle.shape
summary = model.inspect(handle, query="summary")["summary"]


def numbers(values):
    return [round(float(value), 4) + 0.0 for value in values]


def leaves(part):
    children = list(part.children)
    return [leaf for child in children for leaf in leaves(child)] if children else [part]


# Every named frame in the whole part's coordinates; one name on two bodies takes each body's name too.
found = []
for leaf in leaves(shape):
    for name, location in (leaf.__dict__.get("_frames") or {}).items():
        found.append((name, leaf.label, leaf.global_location * location))
names = [name for name, _, _ in found]
connections, taken = [], set()
for name, label, location in found:
    said = name if names.count(name) == 1 else f"{label or 'part'}_{name}"
    unique, count = said, 2
    while unique in taken:
        unique, count = f"{said}_{count}", count + 1
    taken.add(unique)
    connections.append({"name": unique, "position": numbers(location.position), "rotation": numbers(location.orientation)})

# A hole is an inside cylinder: its surface faces its own axis. The two halves of one are one hole.
holes = {}
for face in shape.faces().filter_by(bd.GeomType.CYLINDER):
    axis, center = face.axis_of_rotation, face.center()
    on_axis = axis.position + axis.direction * (center - axis.position).dot(axis.direction)
    at = face.position_at(0.5, 0.5)
    inward = axis.position + axis.direction * (at - axis.position).dot(axis.direction) - at
    if face.normal_at(at).dot(inward) > 0:
        hole = {"diameter": round(face.radius * 2, 3), "position": numbers(on_axis)}
        holes[json.dumps(hole)] = hole

# A weight that leaves a body out is not the part's weight.
weight = None
if summary["mass"] is not None and not summary["unweighed"]:
    declared = summary.get("declared")
    weight = {"grams": round(summary["mass"] * 1000, 4),
              "source": "declared" if declared and not declared.get("computed") else "calculated"}

if JOB["step"]:
    model.export(handle, JOB["step"])
closure = handle.report["closure"]

# Python and the packages the script's header names come with the CAD environment, not the project.
RUNTIME = {os.path.realpath(prefix) for prefix in (sys.prefix, sys.base_prefix)}


def is_runtime(path):
    return "site-packages" in Path(path).parts or any(
        path.startswith(prefix.rstrip(os.sep) + os.sep) for prefix in RUNTIME)


read = ({os.path.realpath(row[0]) for row in closure["modules"]}
        | {os.path.realpath(row[1]) for row in closure["inputs"]})
Path(JOB["facts"]).write_text(json.dumps({
    "reads": sorted(path for path in read if not is_runtime(path)),
    "facts": {
        "bounds": numbers(summary["bounds"]["size"]),
        "volume": round(summary["volume"], 3),
        "weight": weight,
        "materials": [row["name"] for row in summary["materials"]],
        "sizes": [{"name": row["name"], "value": row["value"], "whole": row["kind"] == "int",
                   "min": row["min"], "max": row["max"], "unit": row["unit"]}
                  for row in summary["parameters"] if row["reason"] not in ("shared", "expression")],
        "connections": connections,
        "holes": list(holes.values())[:500],
    },
}))
`;
