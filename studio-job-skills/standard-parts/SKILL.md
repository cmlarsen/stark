---
name: standard-parts
description: "Off-the-shelf parts, with the cad skill. Use whenever the person asks for a screw, nut, washer, bearing, retaining ring, O-ring or other third-party part by its standard or name (an ISO 4762 M3 x 8, a 608 bearing), gives a McMaster-Carr part number or link, or a design needs fasteners or third-party parts in its model, and when the person asks for $standard-parts; it says how to do it in Stark."
---

# Off-the-shelf parts

One job, the same one as the "Off-the-shelf parts" tile in a part's Toolbox in Stark. Do it with
the `cad` skill: read that skill first and follow it, then do what the person asks:

> Find the off-the-shelf parts the part needs, such as fasteners and bearings, with $standard-parts: each one's model from its standard or its maker, placed where it goes, and where to buy it.

The part is the one the person names, else the one open beside the chat.
Ask which when neither says.

What they get: Component list with supplier links and manufacturer STEP files when available.

## Where each third-party part comes from

Look first at the parts already in the project, `parts/library/` included, then search the
person's parts library with `library_search`, and use one that fits: `library_insert` puts a
library part in the project. Otherwise take the first of these that has it, and never draw a third-party part from memory:

1. **Standard hardware, by its standard** (ISO 4762 M3 x 8, ISO 4032 M5, a 608 bearing):
   `library_hardware` creates it at the standard's sizes, in the material and grade you give, puts
   it in `parts/library/` and keeps it for other projects. Where it does not offer the part, or
   the person wants modelled threads, write a bd_warehouse script as below.
2. **A named product** (a NEMA 17 motor, a servo, a shielded bearing, a connector): the maker's
   STEP from step.parts, text-to-cad's open catalog of about 17,000 parts.
3. **A McMaster-Carr part** (the person names McMaster-Carr, or gives its part number or page):
   the person downloads its STEP and you take it from there, as "A McMaster-Carr part" below says.
   When they ask for McMaster-Carr, start here, not at 1.
4. **Anything else** (a MISUMI part): give the person the part's page and ask them to download its
   STEP and attach it; it lands in `brief/references/`, and you read it from there.

McMaster-Carr's and MISUMI's terms forbid fetching or passing on their models: never download one
yourself, by a script, a browser or any other tool, whoever asks.

A part number, price or supplier is only one you read on the supplier's page this turn; else say
"look up" beside it.

## Standard hardware that library_hardware does not offer: one script per size

Every third-party part lives in `parts/imported/`, which Stark shows as Third-party parts, apart from
the parts the project designs. Each distinct size is a part of its own,
`parts/imported/<name>.py`, writing its STEP beside it. `<name>` is the standard and size as a
Python name (`iso4762_m3x8`):

```python
# /// script
# dependencies = ["bd_warehouse>=0.4,<0.5"]
# ///
"""ISO 4762 M3 x 8 socket head cap screw, from bd_warehouse's ISO 4762 table (the largest sizes the
standard allows), its thread drawn as a plain cylinder at its minor diameter. Buy as: ISO 4762 M3 x 8,
steel 12.9. Origin: the centre of the head's underside, the shank along -Z."""

from cad import step


@step("iso4762_m3x8.step")
def iso4762_m3x8():
    from bd_warehouse.fastener import SocketHeadCapScrew

    screw = SocketHeadCapScrew("M3-0.5", 8, "iso4762", simple=True)
    screw.label = "iso4762_m3x8"
    return screw


if __name__ == "__main__":
    iso4762_m3x8()
```

- `cad run` makes the header's environment once (a small download, so the first run needs the
  network) and pins build123d to cad's own.
- Import bd_warehouse inside the body, never at the top: that would load the CAD kernel on every run.
- Keep `simple=True` (no modelled thread) unless the person asks for threads: real threads make
  a heavy model and change no fit. The plain shank is at the thread's minor diameter, so a
  clearance check against it is generous by the thread's depth: say so in the docstring.
- The docstring says what to buy (standard, size, grade or material) and where the sizes came from.

What bd_warehouse has, by class and its standards (`<Class>.types()` lists them,
`<Class>.sizes(type)` the sizes, a screw's `.nominal_lengths` its lengths):

- `SocketHeadCapScrew` (fastener): iso4762, asme_b18.3
- `HexHeadScrew`: iso4014, iso4017, din931
- `CounterSunkScrew`: iso10642, iso2009, iso7046, iso14581, iso14582
- `ButtonHeadScrew`: iso7380_1
- `PanHeadScrew`, `CheeseHeadScrew`: iso1580, iso14583; iso1207, iso7048, iso14580
- `SetScrew`, `ShoulderScrew`: iso4026; iso7379
- `HexNut`, `SquareNut`, `DomedCapNut`: iso4032, iso4033, iso4035; din557; din1587
- `HeatSetNut`: McMaster-Carr, ruthex, CNCKitchen, Hilitchi (their inserts' sizes)
- `PlainWasher`, `ChamferedWasher`: iso7089, iso7091, iso7093, iso7094; iso7090
- `SingleRowDeepGrooveBallBearing` (bearing): sizes as bore-OD-width: `"M8-22-7"` is a 608
- `ExternalSnapRing`, `InternalSnapRing` (retaining_ring): DIN 471, DIN 472
- `ORing` (o_rings): iso3601

A size it does not list is not made up: say so and go to step.parts.

## Holes for them

In the part the hardware goes through, the hole is sized from the same table where it can be:
bd_warehouse's `ClearanceHole(screw, fit="Normal")`, `TapHole(screw, material="Soft")` and
`InsertHole(heat_set_nut)` cut a part in a `BuildPart` (the part's script then takes the same
header). Else write the size as a named size with where it comes from (`SCREW_CLEARANCE = 3.4  # M3,
ISO 273 medium`).

## A named product from step.parts

```bash
curl -s "https://api.step.parts/v1/parts?q=608ZZ"          # search; also category=, family=, standard=
curl -s "https://api.step.parts/v1/parts/bearing_608zz"     # one part
```

Each item has `stepUrl`, `sha256`, `pageUrl` and, where known, `stepSource` and `productPage`.
Download the STEP to `parts/imported/<id>.step`, check its sha256 against the item's (stop and say
so if it differs), and write a part script beside it that reads it, as the cad skill's vendor
STEP does (`step.read`). Name it for what it is (`parts/imported/nema17.py`), never the downloaded
file's name, so an export of it cannot overwrite the download. Its docstring names step.parts' id,
the source and its license where the item gives one, and what to check on the third-party part.

## A McMaster-Carr part

1. Get the part number (`91290A115`) from the person or the link they gave. With none, link
   `https://www.mcmaster.com/` and say what to look for there (type, size, material); never
   make up a part number.
2. Link its page, `https://www.mcmaster.com/<part number>/`, and ask the person to download its
   3-D STEP there and tell you when it is done. For several parts, give all the links at once. Go on
   with the work that does not need the model.
3. Once they say it is downloaded, look in their Downloads folder for a `.step` or `.stp` file whose
   name starts with the part number, in capitals or not, and open nothing else there. Take the
   newest when there are several. When there is none, or the folder cannot be read (a project on
   another computer), ask them to attach the file instead.
4. Copy it to `parts/imported/mcmaster_<part number>.step`, never over a file there, and leave the
   download where it is.
5. Write a part script beside it that reads it, named for what it is, as for step.parts. Its
   docstring names McMaster-Carr, the part number, its page, and that the person downloaded it.
6. Measure the model's main sizes (a screw's thread and length, a bearing's bore, outside diameter
   and width) and compare them with what the design needs. Say so when they differ: a wrong part
   number is the usual cause.

Say once that the model is for their own use, so a project holding it is not to be shared publicly
with it inside.

## In the assembly

Place each third-party part from its STEP (`step.read`), mated to its hole (`Concentric` with the hole,
`Coincident` under the head), one copy per hole, each labelled where it is
(`m3x8_screw:front_left`). Reading the STEP keeps the assembly's own environment: it needs no
bd_warehouse header. Place a part in `parts/library/` by its connection points instead: a screw's
`seat` (under its head, or its top when it is countersunk) and `tip`, the rest's `bottom` and `top`.

## What to say

A table, one row per distinct part: how many, what it is to buy (standard and size, or the
maker's name and part number from its page), where its model came from (its standard, step.parts,
or downloaded by you), and its file. Then ask what is open, its answer first: the grade or material,
a length one size off, a part to swap for one they stock.

## Keep it for other projects

When the parts you sourced are in the project, ask once which of them to add to the parts library,
by name (all of them, only the motor, none), unless the person already said. For each yes, call
`library_add` with its script, a name a person would search for, and the maker, part number,
supplier, price and page you read this turn. Leave out what you did not read. Never offer a part
in `parts/library/`: it came from the library.
