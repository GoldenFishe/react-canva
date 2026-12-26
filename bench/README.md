# Moving rectangles in Chrome

This is a comparison of two specific scenes, not a general ranking. The results in [results.csv](results.csv) are from a Windows machine in headed Chrome 159.0.8154.113, React 19.3.1 production, 800 × 480 CSS pixels, DPR 1. The observed display ceiling was around 144 FPS.

| Library | 1,000 · FPS | p95 gap (ms) | 4,000 · FPS | p95 gap (ms) |
| --- | ---: | ---: | ---: | ---: |
| react-canva 0.3.0 candidate | 140.86 | 7.33 | 143.01 | 7.03 |
| React Konva 19.3.2 / Konva 10.14.0 | 142.38 | 7.11 | 78.36 | 20.85 |
| Fabric.js 7.4.0 | 142.19 | 7.21 | 59.01 | 21.24 |
| PixiJS 8.24.0 | 142.76 | 7.17 | 143.00 | 7.07 |

Each cell is the median of four runs, averaging the two middle values. Each round rotates the library order. The measurement window lasts about four seconds after 1.5 seconds of warm-up. Each rectangle follows the same time-based trajectory across libraries. The 1,000-rectangle scene uses 12 × 12 fills. The 4,000-rectangle scene uses 64 × 64 fills with much more overlap. Because two parameters change, do not infer scaling from one column to the next.

- react-canva uses offsetAt and opaque coverage culling. The translucent WebGL batch is not involved.
- React Konva mounts the stage with React and updates retained nodes through refs. Listening and automatic redraw are disabled. Each tick draws the layer once.
- Fabric uses StaticCanvas, no per-object cache and one renderAll per tick.
- PixiJS uses tinted white sprites, WebGL and an explicit render call.

There are no pointer handlers or filters. The test excludes startup time. It measures unique presentation timestamps in Chrome's renderer trace (SwapEndToPresentationCompositorFrame), not just animation callbacks. The CSV includes callback counts, interval counts, late intervals above 1/60 second and p95 gaps. Each run checks its own final screenshot against an independent Canvas 2D reference at that run’s last positions. All 32 screenshots matched exactly. Intermediate frames were not compared.

## Reproduce

With Google Chrome installed, run from the project root on Node 26.

```sh
npm ci --ignore-scripts
npm run build
npm --prefix bench ci --omit=optional --ignore-scripts
npm --prefix bench start
```

Keep the browser visible and avoid competing GPU work. Results go to `bench/.out/results.csv`. npm dependencies for the comparison live in this directory. The browser build does not use Fabric's optional Node canvas or jsdom adapters. The published library does not depend on the comparison packages.
