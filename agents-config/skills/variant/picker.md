# The variant bar

The bar that flips variants is one ready-made file, `assets/variant-bar.js`. It looks and moves like the AI Feedback toolbar, and it is the same on every project. Load it as it is: never rebuild it, restyle it or give it the project's tokens. Fix a flaw in that file, not in a copy.

It gives, without any code: variant names with the active one on white, a grip to dock it on any edge, the original on one key, a violet **Choose** button, a round button once hidden (`⌥⇧V`). Left and right arrows step, number keys jump, `?variant=<id>` in the URL is the source of truth. It speaks the page's language (French or English).

With `groups` in the config it also opens a settings panel that edits each CSS value live. That is the `variant-edit` skill, whose `config.md` holds the full config format.

## Two ways to feed it

**Variants that CSS alone can express**: a config file and the preview server, on top of the real page, with no change to the project.

```json
{ "title": "Pricing card", "root": "[data-pricing]", "variants": [
  { "name": "Current" },
  { "name": "Quiet", "css": "& { padding: 28px } & > h2 { font-size: 20px }" }
] }
```

`&` is the component. Run it with `scripts/serve.mjs`:

```bash
node <skill-dir>/scripts/serve.mjs <config.json> --target <http://localhost:3000 | https://site.com | ./folder> --port <free port>
```

A local target keeps its hot reload and its forms. A live site is served read-only: no form, no tracking.

**Variants with a different structure**: render each one in the page, wrapped by its id, and serve the page with the same command. The bar shows one at a time.

```html
<div data-variant-panel="quiet">…</div>
<div data-variant-panel="dense">…</div>
```

The id is the name in lowercase with hyphens, or `id` in the config. When only one may be mounted, listen to `variantchange` on `window` (`event.detail.id`).

## The choice

**Choose** writes `<config>.choice.json` next to the config: the variant, each changed value with its selector, `from` and `to`, and the full CSS. Read that file when the user says it is done. Without the server, the button copies the same list to paste in the chat.

Move the bar off the piece when it covers it, and say where it is.
