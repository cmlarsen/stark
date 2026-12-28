---
name: print
description: Print a part on the person's own 3D printer. Use when they say "print it", ask how long a print takes or how much filament it uses, want supports, infill or another size, or ask what the printer is doing.
---

# Printing a part

1. Export the finished part as STL. Check that it is one solid and has a flat side to print on.
2. Call `print_open` with the file's full path as `part`. Do this before `print_prepare`, and again for another part. The Print page opens beside the chat, slices the part with their usual presets and shows the layers.
3. Choose the orientation and supports yourself, then call `print_prepare` with `rotateX`, `rotateY`, `supports` and `reason`. Do not ask the person to choose. Call `print_orientations` for the measured ways the part can lie, and weigh them in this order:
   - It must be `stable`.
   - Strength: work out how the part is loaded in use. Layers pull apart along `sideDown`, so keep the main pull and any bending across thin sections out of that direction. A hook, bracket or clip usually lies on its side.
   - Surface finish: keep the faces people see or that must fit off supports, and keep `steppedSurface` low on curved faces. Holes that must be round print best standing upright.
   - Supports: prefer an orientation that needs none. Use `"none"` when what overhangs is a short bridge or a small sideways hole, `"auto"` when a face hangs past about 45 degrees with nothing under it.
   - Add `brim` when the contact is small or the part is tall.
     `reason` is shown on the Print page: at most 12 plain words, such as "On its side, for strength along the hook." Leave out supports; the page lists them.
     Do not write a document or change the README about the setup. The Print page is where it shows.
     If a warning is left after slicing, fix it with another `print_prepare`, or say why it does not matter.
     Use preset names exactly as `print_options` gives them. Pass `printer`: the preset for the printer the part was designed for. If there is none, say so.
4. Reply in one to three short sentences: the orientation, the supports, any warning left, and a better filament if the selected one does not suit the load. The page already shows the time and weight; never estimate them.
5. Ask them to check the plate and the loaded filament, and press Print on the Print page.

You cannot start, pause or stop a print, and must not try another way (the printer's web address, a terminal). If they ask you to, point to the button.

After a change to the part, export again and repeat steps 2 to 4: the setup belongs to the old shape.
