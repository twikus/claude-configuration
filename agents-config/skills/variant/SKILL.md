---
name: variant
description: Build several genuinely different versions of one UI piece behind a bar on the real page, or open a live panel to tune its spacing, sizes, radius and colors by hand. Use when the user wants variants, alternatives, to flip between directions, or to adjust one piece themselves.
disable-model-invocation: true
---

Build three versions of one piece of UI that differ on purpose, unless the user wants to adjust it by hand (see the settings panel below). Host them on the real page behind a picker and stop so the user chooses.

Scope one piece. Restate what it is, where it renders, and what it must do. If the brief spans several, name the one the others hang off and offer the rest as later runs.

Read the styling system, tokens, density, voice, and the page the piece lives on. With no project, use neutral grays, one accent, and the system font stack.

Pick one primary axis and put each variant on a different position. Secondary choices follow from it:
- Structure or Density → `better-layout`
- Emphasis → `better-colors`
- Type → `better-typography`
- Voice → `better-writing`

Name each variant by its direction (`Quiet`, `Editorial`, `Dense`). Go to five only when asked or the space is genuinely wide.

Before a variant enters the picker it must clear this floor: accessible name, keyboard parity, visible focus, no clip at 320px, no meaning on color alone. Drop a direction that can only work by breaking it.

Host on the page that will contain the piece, with real chrome, neighbours, and product-shaped content. Select with `?variant=<name>`. Use the ready-made bar and its preview server, described in `picker.md`; never build another picker. Render one variant at a time, full size. If no page can host it, one self-contained HTML file served the same way.

Flip through every variant first. Return a tradeoffs table (axis position, right when, costs). Give the link of the preview, which key flips it, and which width you judged at. Never mark a favourite. If asked directly, answer from usage frequency and product personality. On a choice, read `<config>.choice.json`, ship that variant in place, then delete the others and the harness. Asked for another round, keep the harness and pick new positions. Until promotion, the harness never imports from production and production never imports from the harness.

When the user wants to adjust the piece rather than pick a version, open the settings panel instead. Give the user the controls of one component on its real page, stop while they tune it, then put their values in the code. No versions to build: the current component is enough. Add two or three starting points as `variants` only when they find it weak.

Write one config group per visible part (card, title, text, price, button), with only the settings that visibly change it, named in the user's language with plain words. [config.md](config.md) has the format. Serve the page as in [picker.md](picker.md), then open it yourself: `__variantBar.measure()` must return an empty list, one setting per group must change the page, and nothing may clip at 320px.

Then stop and give the link with three gestures: click a part to open its settings, drag the slider, press **Choose**. Never pick values for them.

When they are done, read `<config>.choice.json` and port each `from → to` into the project's own classes and tokens, never the raw CSS or `!important` of the preview. A value applies at every width, so keep the responsive steps the component had. When a shared constant is behind it, say what else changes first. Report a value that breaks contrast or clips at 320px, with the nearest one that works.

Do not review existing UI; that is `better` or `interface-review`.
