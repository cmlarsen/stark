# brand

Stark's identity, read through `T3CODE_BRAND_DIR` (`scripts/studio.ts` sets it; `apps/web/vite/brand.ts`
applies it):

- `brand.json`: the app's name and the loading splash's colors; `layout: "workbench"`, which makes the
  viewer the main surface with the chat docked beside it; and `starters`, a new thread's hardware jobs,
  each with the plugin skill it needs (`skill`), so it is offered only while an enabled plugin has it;
  and `focus: "hardware"` (STUDIO.md, "Hardware first").
- `theme.css`: text-to-cad's look on T3 Code's color roles: the CAD viewer's neutral surfaces, charcoal in
  dark, blue only for brand emphasis and primary actions. It is scoped to T3's default look, so a theme the
  user picks keeps its own colors.
- `splash.svg`: the loading splash, text-to-cad's animated build of its mark.
- `mark.svg`: the mark beside the app's name, in place of the T3 wordmark.
- `favicon*`, `apple-touch-icon.png`, `icon-*.png`, `app-icon.png`: browser and Home Screen icons, and
  the desktop dock icon.
- `mobile/`: the phone app's icons and splash. `app-icon.icon` is the iOS icon, light and dark;
  `widget-mark.svg` and the Android monochrome and notification icons are the mark in one color.

The mark is Stark's own: a solid built up in printed layers. The PNG and ICO files are drawn from
`mark.svg`. `theme.css` keeps text-to-cad's colors, which match the CAD viewer.
