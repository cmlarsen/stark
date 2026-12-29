# /// script
# requires-python = ">=3.12"
# dependencies = ["bd_warehouse==0.4.0"]
# ///
"""Writes packages/shared/src/studioHardwareTables.ts, the sizes Insert hardware offers, from
bd_warehouse's own tables (Apache-2.0, studio-licenses/bd_warehouse):

    uv run scripts/studio-hardware-tables.py && npx vp fmt packages/shared/src/studioHardwareTables.ts

Run it when the bd_warehouse version changes. The rows are joined with "|" and their fields with ":".
"""

import json
from pathlib import Path

from bd_warehouse import bearing, fastener, o_rings, retaining_ring

INCH = 25.4

# bd_warehouse 0.4's ISO 4762 row of M20 has M10's lengths; the standard's are these.
LENGTHS = {("iso4762", "M20-2.5"): (30, 200)}
# Sizes bd_warehouse 0.4 lists and cannot build.
UNBUILDABLE = {
    ("asme_b18.3", "#0-80"), ("asme_b18.3", "#1-64"), ("asme_b18.3", "#1-72"),
    ("asme_b18.3", "#2-56"), ("asme_b18.3", "#2-64"),
    ("CNCKitchen", "M8-1.25-12.7"), ("CNCKitchen", "M10-1.5-12.7"),
}
# ASME's tables give the length a screw stops being threaded to its head, not its shortest. Shorter
# ones are listed too, from about one diameter up.
SHORT_INCHES = [1 / 8, 3 / 16, 1 / 4, 5 / 16, 3 / 8, 7 / 16, 1 / 2, 5 / 8, 3 / 4, 7 / 8, 1, 1.25]


def number(value):
    return f"{round(float(value), 4):g}"


def rows(table, kind):
    return fastener.isolate_fastener_type(kind, table)


def screws(cls, kind):
    inch = kind.startswith("asme")
    unit = INCH if inch else 1
    lengths = [length / unit for length in fastener.Screw.nominal_length_range[kind]]
    if inch:
        # Its 0.88 is 7/8 rounded.
        lengths = sorted({round(length, 4) for length in [*lengths, *SHORT_INCHES]} - {0.88})
    found = []
    for size, row in rows(cls.fastener_data, kind).items():
        if (kind, size) in UNBUILDABLE:
            continue
        data = fastener.evaluate_parameter_dict(row, is_metric=not inch)
        low, high = LENGTHS.get((kind, size), (data["short"] / unit, data["long"] / unit))
        if inch:
            low = fastener.decode_imperial_size(size)[0] / INCH
        taken = [length for length in lengths if low - 1e-6 <= length <= high + 1e-6]
        found.append(f"{size}:{number(taken[0])}:{number(taken[-1])}")
    return {"lengths": " ".join(map(number, lengths)), "sizes": "|".join(found)}


def plain(cls, kind):
    return {"sizes": "|".join(size for size in cls.sizes(kind) if (kind, size) not in UNBUILDABLE)}


def bearings(cls):
    """Bore, outside diameter and width, the designation, and the maker's weight in grams."""
    found = []
    for size, row in rows(cls.bearing_data, "SKT").items():
        name = row["Designation"].replace("*", "").replace("E2.", "").strip()
        found.append(f"{size}:{name}:{number(float(row['mass']) * 1000)}")
    return {"sizes": "|".join(found)}


def rings(cls):
    """The shaft or bore, and the standard's weight in grams (its W, kg for a thousand)."""
    return {"sizes": "|".join(f"{size}:{number(cls.parameters(size)['W'])}" for size in cls.sizes())}


def seals():
    table = o_rings.ORing.o_ring_parameters["iso3601"]
    return {"sizes": "|".join(f"{size}:{number(row['id'])}:{number(row['w'])}" for size, row in table.items())}


SCREWS = {
    "SocketHeadCapScrew": ["iso4762", "asme_b18.3"],
    "HexHeadScrew": ["iso4014", "iso4017", "din931"],
    "HexHeadWithFlangeScrew": ["din1662", "din1665"],
    "ButtonHeadScrew": ["iso7380_1"],
    "ButtonHeadWithCollarScrew": ["iso7380_2"],
    "CounterSunkScrew": ["iso10642", "iso14581", "iso14582", "iso2009", "iso7046"],
    "RaisedCounterSunkOvalHeadScrew": ["iso14584", "iso2010", "iso7047"],
    "PanHeadScrew": ["iso14583", "iso1580", "asme_b_18.6.3"],
    "PanHeadWithCollarScrew": ["din967"],
    "RaisedCheeseHeadScrew": ["iso7045"],
    "CheeseHeadScrew": ["iso14580", "iso1207", "iso7048"],
    "SetScrew": ["iso4026"],
    "ShoulderScrew": ["iso7379"],
}
PLAIN = {
    "HexNut": ["iso4032", "iso4033", "iso4035"],
    "HexNutWithFlange": ["din1665"],
    "UnchamferedHexagonNut": ["iso4036"],
    "SquareNut": ["din557"],
    "DomedCapNut": ["din1587"],
    "HeatSetNut": ["McMaster-Carr", "ruthex", "CNCKitchen", "Hilitchi"],
    "PlainWasher": ["iso7089", "iso7091", "iso7093", "iso7094"],
    "ChamferedWasher": ["iso7090"],
    "CheeseHeadWasher": ["iso7092"],
    "InternalToothLockWasher": ["din6797", "asme_b18.21.1"],
}

tables = {f"{name}/{kind}": screws(getattr(fastener, name), kind) for name, kinds in SCREWS.items() for kind in kinds}
tables |= {f"{name}/{kind}": plain(getattr(fastener, name), kind) for name, kinds in PLAIN.items() for kind in kinds}
tables |= {f"{name}/SKT": bearings(getattr(bearing, name))
           for name in ("SingleRowDeepGrooveBallBearing", "SingleRowCappedDeepGrooveBallBearing")}
tables |= {f"{name}/": rings(getattr(retaining_ring, name)) for name in ("ExternalSnapRing", "InternalSnapRing")}
tables["ORing/iso3601"] = seals()

out = Path(__file__).resolve().parent.parent / "packages/shared/src/studioHardwareTables.ts"
out.write_text(
    "// Written by scripts/studio-hardware-tables.py from bd_warehouse 0.4.0 (Apache-2.0). Do not edit.\n"
    "export const HARDWARE_TABLES: Readonly<\n"
    "  Record<string, { readonly sizes: string; readonly lengths?: string }>\n"
    f"> = {json.dumps(tables, indent=2, ensure_ascii=False)};\n"
)
print(out, len(out.read_text()))
