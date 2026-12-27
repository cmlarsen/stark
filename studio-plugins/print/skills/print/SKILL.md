---
name: print
description: Print a part on the person's own 3D printer. Use when they say "print it", ask how long a print takes or how much filament it uses, want supports, infill or another size, or ask what the printer is doing.
---

# Printing a part

1. Export the finished part as STL, or STEP. Check that it is one solid and has a flat side to print on.
2. Call `print_open` with the file's full path as `part`. Do this before `print_prepare`, and again for another part. The Print page opens beside the chat, slices the part with their usual presets and shows the layers.
3. To change how it prints, call `print_prepare`. Use preset names exactly as `print_options` gives them.
   - Turn the part with `rotateX` and `rotateY` so its largest flat face is down and overhangs are few. Prefer that to supports.
   - Use `supports: "auto"` when faces hang past about 45 degrees with nothing under them.
4. Say the time and filament weight the tool returned, and any warning, in plain words. Never estimate them.
5. Ask them to check the plate and the loaded filament, and press Start on the Print page.

You cannot start, pause or stop a print, and must not try another way (the printer's web address, a terminal). If they ask you to, point to the button.

After a change to the part, export again and call `print_prepare`: a print sliced from the old shape is dropped.
