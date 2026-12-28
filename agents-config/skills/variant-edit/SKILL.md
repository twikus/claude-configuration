---
name: variant-edit
description: Open a live settings panel on the real page to tune one component by hand (spacing, sizes, radius, colors, type), then ship the values the user chose. Use for /variant-edit, "let me tweak it", "je veux régler les espacements", or adjusting values rather than picking a version.
argument-hint: "[component and page]"
---

Give the user the controls of one component on its real page, stop while they tune it, then put their values in the code.

Scope one component. Read its source, its tokens and the page it lives on. Name where it renders, and every other place that shares the same constants.

Write a config with one group per visible part (card, title, text, price, button) and only the settings that change how that part looks: size, weight, line height, letter spacing, margins, padding, gap, radius, height, colors. Name them in the user's language with words a non-developer understands, shortest range that stays usable, steps that match the project's scale. `config.md` has the format. Skip a setting that has no visible effect on the component. Offer two or three starting points as `variants` when the user finds the piece weak, with the current one first.

Keep the config in the workspace's scratch folder. Serve the real page with the shared bar, never a copy of the component:

```bash
node <skill-dir>/../variant/scripts/serve.mjs <config.json> --target <running app or live site> --port <free port>
```

Start it with the machine's own server tool when it has one, and give a link the user can open from their device.

Before handing it over, open it yourself: `__variantBar.measure()` returns the groups that match nothing on the page, and it must be empty. Move one setting per group and check the page changes, flip every starting point, look at it at desktop width, 390 and 320.

Then stop. Give the link and three gestures: click a part to open its settings, drag the slider, press **Choose**. Never pick values for them.

When the user says it is done, read `<config>.choice.json`. Port each `from → to` into the component's own idiom: the project's classes and tokens, not the raw CSS, `!important` or selectors of the harness. A value applies at every width, so keep the responsive steps the component had and say which ones you kept. When a shared constant is behind the value, say what else it changes before touching it. Report any value that breaks contrast or clips at 320 px and propose the nearest one that works.

Check the shipped component against the preview, then stop the server and remove the config.
