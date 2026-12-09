# CNC FANUC Simulator

[繁體中文](README.md) · [Live demo](https://gogo737752-collab.github.io/CNC-FANUC-Simulator/) · [User guide in Traditional Chinese](docs/USER_GUIDE.zh-TW.md) · [Testing](docs/TESTING.md) · [Pre-release audit](docs/PRE_RELEASE_AUDIT.zh-TW.md)

An offline educational tool for inspecting CNC milling toolpaths. Paste FANUC-style G-code and step through motion, coordinates, tool and H/D offsets, and diagnostics. It is designed for milling education and includes no official certification exam questions or answers. This project is independent of FANUC, Autodesk PowerMill, and certification bodies.

![Actual simulator screen](docs/images/simulator-desktop.png)

## Quick start

1. Open `index.html` directly in a modern Chrome, Edge, or Firefox browser. No server, package installation, or network connection is required.
2. Load the teaching example or paste your own G-code. Check stock, origins, tool geometry, and H/D tables.
3. Select **解析程式** (Parse program). Use playback, single step, and the progress slider to inspect the path and diagnostics.
4. You can import `.tap`, `.nc`, `.txt`, and `.cnc` files. If measured tool lengths or H values are unavailable, **程式座標預覽** (program-coordinate preview) shows an axis path without validating actual tool-tip coordinates or material removal.

Programs and tools are stored in this browser's `localStorage`. Programs can be downloaded and tool catalogs imported/exported as JSON. See the [user guide](docs/USER_GUIDE.zh-TW.md) for controls.

## Implemented features

- Explicit subsets of G00/G01, G17/G18/G19 arcs and helices, G90/G91, G20/G21, G28, G53, G54, G81/G83/G80, G98/G99, and common T/S/F/M words.
- G17 G41/G42/G40 cutter radius compensation and G43/G49 tool length state, with physical tool data separate from H and D offset tables.
- XY, XZ, YZ, and isometric path projections; playback, stepping, source-line highlight, M01 optional stop, zoom, and pan.
- Diagnostics for stock intersection, feed, spindle state, tool length, and unsupported instructions; an approximate 2D cutting footprint.
- Import of PowerMill FANUC-style TAP files with UTF-8/Big5/CP950 decoding, tool comments, G05/G05.1 state recording, G53, and arcs in three planes. Imported program text is retained.

## Limits and machine safety

**This educational geometry simulator cannot replace a physical CNC controller, a complete FANUC emulator, or machine safety verification.** Controller models, parameters, and postprocessor settings can change compensation, cycles, G28/G53, and coordinate behavior. G05/G05.1 records state only; acceleration and smoothing are not simulated. The 2D footprint is not a 3D remaining-stock model. Travel limits, holders, fixtures, servo dynamics, and full macros are not modeled. Arc and collision checks use sampled, floating-point approximations. Qualified personnel must verify the actual machine manual, work offsets, tool offsets, workholding, and dry run before machining.

The PowerMill importer retains an existing **project-specific T6 default** (Ø6 drill, 45°, two flutes, H6). This is not a general PowerMill rule. Check and edit imported tool data. A `LENGTH` value in a PowerMill comment is recorded as source information only, not as a measured tool length or H offset.

## Tests and structure

With Node.js 20 or later, run `node --test tests/*.test.js`. Tests use built-in Node modules; there are no npm runtime dependencies. `simulator.js` handles motion, `cutter-comp.js` G17 compensation, `powermill.js` decoding and tool comments, `tool-library.js` catalog data, and `app.js` the offline interface. See [testing](docs/TESTING.md) and the [roadmap](ROADMAP.md).

## License and contributions

Project code and documentation that the maintainer has the right to release are under the [MIT License](LICENSE). FANUC and PowerMill are names of their respective owners, used only to describe compatible formats. Unlicensed exam materials and original PowerMill job files are excluded. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
