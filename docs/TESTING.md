# Testing / 測試

## Automated

Run from the project root with Node.js 20 or newer:

```sh
node --test tests/*.test.js
```

The suite uses `node:test` and `node:assert`; no `npm install` is needed. GitHub Actions runs the same command on Node 20, 22, and 24 for pushes and pull requests. CI status remains unverified until a public repository receives its first run.

Coverage includes G/M parsing, modal and coordinate behavior, cutter radius and length offsets, collision/footprint approximations, diagnostics, tool catalog storage, PowerMill-style text decoding and metadata, G53, three-plane arcs, playback references, and a 12,000-line performance regression. `tests/fixtures/teaching-powermill.tap` is original educational data. The private original PowerMill job and exam PDF are not distributed.

## Offline browser checks

1. Open `index.html` through `file://` and parse the built-in example; confirm path, diagnostics, and no JavaScript exception.
2. Change program or tool values; confirm old path is invalidated until reparse. Check program/tool storage after reload.
3. Import `teaching-powermill.tap`; check source text, tool metadata, coordinate-only preview, and warnings.
4. Check XY/XZ/YZ/isometric projection, zoom/pan, step/play, M01 stop, and original versus compensated path.
5. At a 390 px viewport, confirm there is no document-level horizontal overflow and table content remains scrollable.

Automated Node tests do not prove physical controller equivalence. Browser checks do not prove machine safety.
