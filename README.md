# TheoryTab

A browser-only harmonic analysis tool for Guitar Pro files, inspired by Hooktheory's TheoryTab. Upload a Guitar Pro file and the page shows:

- **Chords** as Roman numerals, colored by harmonic function (tonic, predominant, dominant, secondary dominant, borrowed, chromatic).
- **Melody notes** on a piano-roll grid, colored by scale degree and labeled as chord tones (root/3rd/5th/7th) or non-chord tones.
- **Key** detected automatically (Krumhansl–Schmuckler), with a manual override.
- **Sections** from the file's markers, or 8-bar chunks if there are none.

Everything runs in the browser; files are never uploaded anywhere. Parsing is done by [alphaTab](https://www.alphatab.net/) and styling by [Tailwind CSS](https://tailwindcss.com/).

## Running

Requires [Node.js](https://nodejs.org/), [pnpm](https://pnpm.io/) and Python 3.

```sh
pnpm install
pnpm start
```

Then open http://localhost:5173. There is no build step: the page loads alphaTab and Tailwind straight from `node_modules`. It must be served over HTTP, since ES modules don't load from `file://`.

## Testing

```sh
pnpm test
```

`test.mjs` is a plain assert-based self-check of `theory.js`. It prints `ok` on success and stops at the first failing assertion. Test scores are written inline in alphaTex (`fret.string`, standard tuning, string 1 = high E).

## Project layout

| File | Purpose |
|------|---------|
| `theory.js` | All music-theory logic as pure functions (no DOM). `analyze(score, { key?, melodyIndex? })` is the entry point. Runs unchanged in Node and the browser. |
| `app.js` | UI: file upload, key/melody-track overrides, zoom, rendering. |
| `index.html` | Page shell and Tailwind `@theme` design tokens. |
| `test.mjs` | Self-check for `theory.js`. |

## Contributing

1. Fork the repo and create a branch from `main`.
2. Make your change. Keep these conventions:
   - Music-theory logic goes in `theory.js` and stays DOM-free; UI goes in `app.js`.
   - Styling is Tailwind classes only, no custom CSS. Add new colors as tokens in the `@theme` block in `index.html`.
   - New chord qualities are added once, in the `QUALITIES` table.
   - Roman numerals keep the `[b#]?ROMAN` + suffix format, which `app.js` parses.
3. Add an assertion to `test.mjs` for any analysis change, and make sure `pnpm test` prints `ok`.
4. Check the change in the browser with a real Guitar Pro file.
5. Open a pull request describing what changed and why.

Bug reports are welcome as GitHub issues. Including the Guitar Pro file (or a short alphaTex snippet) that reproduces the problem helps a lot.

## License

Licensed under the [GNU General Public License v3.0](LICENSE). By contributing, you agree that your contributions are licensed under the same terms.
