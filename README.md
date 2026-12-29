# Stark

Stark is a free, open-source Mac app for making 3D-printed parts. You say what you want, an AI agent
designs it in front of you, and you print it from the same window.

- **Talk to it.** The agent writes the part as code and builds a real 3D model you can turn, measure
  and change by hand.
- **Your own AI subscription.** It runs on the Claude or Codex plan you already sign in to, or
  another agent you set up. No API key is needed.
- **Your own slicer.** Stark uses the PrusaSlicer or OrcaSlicer installed on your Mac, with your
  presets. It includes neither.
- **You start every print.** The agent can prepare a print. Only you can press Start, after checking
  the plate and the filament.

Everything runs on your computer. What you type goes to the AI you signed in to, and prints go
straight to your printer.

## Where it stands

Early days. This is for people who are happy to build an app from source.

| Works                                                      | Not yet                                  |
| ---------------------------------------------------------- | ---------------------------------------- |
| Chat to 3D part, with a Simple and an Engineer view        | A level between the two                  |
| Slicing with PrusaSlicer and OrcaSlicer, with a layer view | Painting supports, ironing or fuzzy skin |
| Klipper printers through Moonraker: status and webcam      | Bambu, OctoPrint and PrusaLink printers  |
| Mac, from source                                           | A ready-made download, Windows, Linux    |

Starting, pausing and cancelling a print are tested against a pretend printer only, not yet a real
one. Stay with your printer the first time.

## Run it

You need a Mac, [Node 24](https://nodejs.org), Apple's command line tools
(`xcode-select --install`), about 10 GB of free space, and Claude Code or Codex signed in. To print,
install PrusaSlicer or OrcaSlicer, open it once and choose your printer.

```sh
git clone https://github.com/cmlarsen/stark.git
cd stark
scripts/setup-studio.sh
scripts/run-studio.sh
```

Don't clone with `--recurse-submodules`; the setup fetches the one submodule it needs.

Then ask for something small, such as "a hook for my keys", and say "print it". Paste your
printer's address on the Print page to connect it.

## Use it from your phone

The phone app connects to Stark on your Mac, which must stay awake with Stark open. With
[Tailscale](https://tailscale.com) on both devices:

1. On the Mac, open Settings › Sharing & access. Set up Tailscale HTTPS, then create a pairing link.
2. Install the phone app from this checkout. See [its README](apps/mobile/README.md).
3. In the app, open Settings › Environments, choose Add environment, and scan the code.

A chat's Parts menu opens the 3D views and Print pages its agent made.

## Built on other people's work

Stark is a separate project that started from [Studio](https://github.com/amywork777/studio) by Amy
Zhou. Most of the code here is theirs and the projects' below:

- [T3 Code](https://github.com/pingdotgg/t3code), the agent app underneath.
- [text-to-cad](https://github.com/earthtojake/text-to-cad), the CAD tools and the 3D viewer, used
  through [Studio's fork](https://github.com/amywork777/text-to-cad-upstream) as the `text-to-cad/`
  submodule.

None of them makes or supports Stark, so please bring its problems
[here](https://github.com/cmlarsen/stark/issues). Stark is [MIT licensed](LICENSE), as they are;
other licenses are in `third-party-licenses/` and `studio-licenses/`.

Inside the code, folders, settings and comments still say Studio, which keeps its later fixes easy to
bring over. What Stark adds is mostly in [`studio-plugins/print`](studio-plugins/print) and
`apps/web/src/components/workbench`.

## Usage data

**Stark sends no usage data.** The counting code it inherited is still here but has no address to
send to, and the CAD tools' own counts are switched off. These are the events that code knows; a
build made with a receiver's address (`STUDIO_USAGE_URL`) could send them, and never prompts, file
names or designs:

- `client.connected`, `client.thread.started` (with the kind of AI it starts with: Claude, Codex and
  the rest), `client.turn.requested`
- `provider.turn.completed`
- `provider.turn.failed`: a turn that failed, with the kind of AI and why, as one word from Stark's
  own list (a usage limit, not signed in, the service down, a lost connection and the like), never
  the AI's own message
- `chatgpt.auth.started`, `chatgpt.auth.completed`, `chatgpt.transfer.started`,
  `chatgpt.transfer.completed`
- `claude.signed_in`: Claude went from signed out to signed in (a launch that finds it already
  signed in is not counted)
- `studio.updated`: a launch of another release than the one that ran last, with both versions
- `studio.skill.used`: a skill or job a message asked for, from a Toolbox tile, a job menu or typed
  by name (`$fdm`), named from Stark's own list of jobs and text-to-cad's skills, so a skill you
  added yourself is never named
- `studio.project.created` (by its starter, and whether it was made, imported, restored from a
  backup or copied), `studio.project.trashed`, `studio.project.restored`, `studio.project.deleted`
- `studio.sync.sent` (sent, nothing new to send, or failed), `studio.sync.restored` (a backup
  brought back, or failed), `studio.github.connected`
- `cad.model.opened`, `cad.hand_edit`, `cad.size.changed`, `cad.size.added`,
  `cad.versions.compared`, `cad.version.restored`
- `cad.action.failed`: one of those the CAD tools refused or could not do, named by which it was

At most 30 of any one event are sent in an hour, and a model counts as opened once each launch,
however often its view opens it again, so the counts say how much was used, not how busy a view
was.

The app does make a few plain downloads: a check for a newer Stark and the list of AI models, both
from GitHub, [LiteLLM](https://github.com/BerriAI/litellm)'s price table, and from Google the icon of
a public site an answer links to, which tells Google that site's name. When you ask the agent for a
third-party part, the words it searches go to [step.parts](https://www.step.parts).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Changes to the CAD tools go to
[text-to-cad](https://github.com/earthtojake/text-to-cad); changes to the app come here.
