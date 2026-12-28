# Config

```json
{
  "title": "Pricing card",
  "lang": "fr",
  "root": "[data-pricing]",
  "variants": [
    { "name": "Actuelle" },
    { "name": "Compacte", "css": "& { padding: 16px } & > h2 { font-size: 20px }" }
  ],
  "groups": [
    {
      "label": "Titre",
      "selector": "h2",
      "controls": [
        { "label": "Taille", "prop": "font-size", "min": 14, "max": 36, "step": 0.5, "unit": "px" },
        { "label": "Entre lettres", "prop": "letter-spacing", "min": -0.06, "max": 0.02, "step": 0.005, "unit": "em" },
        { "label": "Interligne", "prop": "line-height", "min": 1, "max": 1.6, "step": 0.05 },
        { "label": "Marge côtés", "prop": ["padding-left", "padding-right"], "min": 0, "max": 48, "unit": "px" },
        { "label": "Couleur", "prop": "color", "type": "color" },
        { "label": "Graisse", "prop": "font-weight", "options": ["500", "600", "700"] }
      ]
    }
  ]
}
```

- `root`: the component. In `selector` and in a variant's `css`, `&` stands for it; a selector without `&` is looked up inside it. Must match one element.
- `variants`: optional starting points. The first one is the current state, without `css`. Each keeps its own edits.
- `prop`: a CSS property, several that move together, or a custom property (`--card-gap`) the component reads.
- `unit`: `px`, `em`, or nothing for a plain number. The starting value is read on the page. For any other unit, or a property that computes to `none` or `auto`, give it with `value`.
- `options`: buttons instead of a slider, as strings or `{ "label", "value" }`.
- `lang`: `fr` or English. Defaults to the page's language.

The config is read again on each page load: edit it and refresh. Edits live in the user's browser until **Choose** or a reset.
