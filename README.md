# [![react-canva — Interactive 2D graphics for React](https://raw.githubusercontent.com/GoldenFishe/react-canva/main/docs/banner.png)](https://goldenfishe.github.io/react-canva/)

[![Published npm version](https://img.shields.io/npm/v/react-canva?color=5c39e8&label=npm)](https://www.npmjs.com/package/react-canva)
[![Monthly npm downloads](https://img.shields.io/npm/dm/react-canva?color=5c39e8)](https://www.npmjs.com/package/react-canva)
[![Live playground](https://img.shields.io/badge/playground-live-f05230)](https://goldenfishe.github.io/react-canva/demo/)
[![React 18 and 19](https://img.shields.io/badge/React-18%20%7C%2019-242330)](https://react.dev/)
[![TypeScript declarations included](https://img.shields.io/badge/TypeScript-included-3178c6)](#api)
[![MIT license](https://img.shields.io/badge/license-MIT-242330)](#license)

**react-canva** draws interactive 2D graphics on an HTML canvas using React and JSX. Compose rectangles, arcs, lines and text. Attach pointer handlers to individual shapes or animate thousands of positions without rebuilding the React tree on every frame.

**[Open the playground ↗](https://goldenfishe.github.io/react-canva/demo/)** · [Live examples](https://goldenfishe.github.io/react-canva/) · [API](#api) · [Upgrading](#upgrading-from-015) · [Report a bug](https://github.com/GoldenFishe/react-canva/issues)

## Quick start

```sh
npm install react-canva
```

Use React and React DOM 18 or 19. ESM, CommonJS and TypeScript declarations are included. This branch previews **0.3.0**. The install command fetches the published version shown by the npm badge. For the preview, build this branch and run `npm pack`, then install the resulting archive.

```tsx
import { Canvas, Arc, Line } from "react-canva";

export default function Orbit() {
  return (
    <div style={{ width: 280, height: 200 }}>
      <Canvas>
        <Arc x={140} y={100} radius={72}
          startAngle={0} endAngle={2 * Math.PI}
          fill="#6345ff" />
        <Line x1={22} y1={158} x2={258} y2={42}
          stroke="#ff572e" lineWidth={8} />
      </Canvas>
    </div>
  );
}
```

[Edit this example and export the JSX](https://goldenfishe.github.io/react-canva/demo/?scene=orbit)

Give the parent a width and height. The canvas tracks the container and display density. Use CSS pixels for coordinates. In a framework with server components, put interactive scenes in a client component.

## Animate a shape

`offsetAt` receives the animation timestamp in milliseconds. Return a displacement from the original coordinates. Each frame starts from the same origin, so movement does not accumulate. The label and the shape share the same clock.

```tsx
import { Canvas, Rect, Text } from "react-canva";

function drift(ms: number) {
  return { x: Math.round(55 * Math.sin(ms / 600)), y: 0 };
}

export default function MovingLabel() {
  return (
    <div style={{ width: 320, height: 120 }}>
      <Canvas>
        <Rect x={85} y={30} width={150} height={60}
          fill="#5c39e8" offsetAt={drift} />
        <Text x={106} y={66} text="Move with me"
          font="16px sans-serif" fill="#ffffff" offsetAt={drift} />
      </Canvas>
    </div>
  );
}
```

Keep the callback pure. Remove it to restore the original position. For user-facing animations, offer a pause control and respect reduced-motion preferences.

## API

[API reference source](site/api/index.html) · [Preview locally](#development)


| Component | Required props | Behavior |
| --- | --- | --- |
| `Canvas` | `children` | Hosts a responsive canvas. Put ordinary DOM controls alongside it. |
| `Group` | `children` | Nest shapes with an optional transform. |
| `Path` | `d` | Draw SVG path data using Path2D. |
| `Image` | `src`, `x`, `y`, `width`, `height` | Load and draw a bitmap. Optional `crossOrigin`, `onLoad` and `onError`. |
| `Rect` | `x`, `y`, `width`, `height` | Starts at the given corner. Signed dimensions are supported. |
| `Arc` | `x`, `y`, `radius`, `startAngle`, `endAngle` | Angles use radians. Set `anticlockwise` to reverse the sweep. |
| `Line` | `x1`, `y1`, `x2`, `y2` | Draws a stroke between endpoints. Defaults to black. |
| `Text` | `x`, `y`, `text`, `font` | Accepts a CSS font string and uses the alphabetic baseline. |

Give rectangles, arcs and text a `fill` or `stroke` to make them visible. Shapes also accept `lineWidth`, `lineCap`, `lineJoin`, `lineDashOffset`, `miterLimit` and `offsetAt`.

### Groups, transforms and drag-and-drop

```tsx
import { Canvas, Group, Path, useDrag } from "react-canva";

export default function DraggableTriangle() {
  const drag = useDrag({ x: 120, y: 90 });
  return (
    <div>
      <div style={{ width: 240, height: 180, touchAction: "none" }}>
        <Canvas>
          <Group transform={{ x: drag.x, y: drag.y, rotation: 0.3 }}>
            <Path {...drag.bind} d="M0 -40L40 30H-40Z" fill="#6345ff" />
          </Group>
        </Canvas>
      </div>
      <button onClick={drag.reset}>Reset</button>
    </div>
  );
}
```

A transform applies scale, clockwise rotation in radians and translation around an optional pivot. Its fields are `x`, `y`, `scaleX`, `scaleY`, `originX`, `originY` and `rotation`. Parent transforms apply last. The drag hook returns canvas-space coordinates, `bind`, `dragging` and `reset`. Bind to a shape and position its outer group as shown above.

### Pointer and mouse events

```tsx
import { Canvas, Rect, RenderObjectTypes, type EventRenderObject } from "react-canva";

function select({ id, type, event }: EventRenderObject) {
  event.stopPropagation();
  if (type === RenderObjectTypes.RECT) console.log("Selected", id);
}

export default function Tile() {
  return (
    <div style={{ width: 160, height: 100 }}>
      <Canvas>
        <Rect x={15} y={15} width={130} height={70}
          fill="#ff572e" onPointerDown={select} />
      </Canvas>
    </div>
  );
}
```

Handlers receive `id`, `type`, `eventType` and the React `event`. IDs are local to the mounted scene. Use stable React keys for dynamic lists. Fills cover interiors, strokes cover outlines, and text uses measured glyph bounds. Transparent paint still participates in hit testing.

- Clicks support `onClick`, `onDoubleClick`, `onAuxClick` and `onContextMenu`.
- Mouse and pointer events support down, up, move, over, out, enter and leave.
- Pointer events also support cancel, got capture and lost capture.

Use the `Capture` suffix for capture handlers except mouse enter and leave. Capture runs back to front. Regular handlers run front to back until `event.stopPropagation()`. Provide keyboard-accessible DOM controls for actions triggered by canvas shapes.

## Rendering large scenes

- Group changes in React and keep stable keys. The renderer combines pending updates into a single animation frame.
- Put stationary layers first when stacking permits. The renderer can cache a stable background and skip fully covered shapes.
- Use `offsetAt` for translations. Changing only event callbacks does not require painting.
- Large groups of pixel-aligned translucent rectangles with eight-digit hex fills can use WebGL 2 instancing. Fractional edges, strokes, mixed scenes and devices without acceleration retain Canvas 2D rendering.

## Upgrading from 0.1.5

Version 0.2.0 adds React 19 support, `offsetAt`, responsive sizing and expanded pointer handling. Check overlapping shapes if your app depended on registration order. The topmost shape now receives regular events first. A stroke-only shape no longer captures clicks in its unpainted interior.

Import components from `react-canva`. Its package exports resolve JavaScript and TypeScript declarations for ESM and CommonJS.

## Development

Use Node.js 26, npm 12 and Google Chrome. The site uses the local library source.

```sh
npm ci
npm run check
npm run site:dev
```

| Command | Purpose |
| --- | --- |
| `npm test` | Run browser tests with Vitest and Playwright |
| `npm run build` | Build the library and type declarations in `dist/` |
| `npm run build:watch` | Rebuild the library during development |
| `npm run site:build` | Generate the GitHub Pages site in `docs/` from `site/` |
| `npm run check` | Run type checks, lint, browser tests and both builds |

Edit `site/` for website changes. Commit the generated `docs/` files with those changes. Only the library build, package metadata and README ship in the npm package.

### Browser matrix and publishing

Run `node node_modules/playwright/cli.js install chromium firefox webkit` for the additional engines. Set `TEST_BROWSER` to `chromium`, `firefox` or `webkit` for `npm test`. The default is installed Chrome. After building the site, use `npm run test:mobile` for touch emulation. On macOS, enable Safari remote automation and run `npm run test:safari`. See [the comparison harness](bench/README.md) for methodology.

GitHub Actions checks pull requests and pushes to main. The publish job runs only for a published, non-prerelease GitHub Release whose tag matches the package version and whose commit belongs to main. It publishes the verified archive with npm provenance. Before the first release, the npm package owner must configure a GitHub Actions trusted publisher for `GoldenFishe/react-canva` and workflow `release.yml`, with publish permission. No long-lived npm token is used.

## License

[MIT](https://opensource.org/license/mit/) · [Source](https://github.com/GoldenFishe/react-canva) · [npm](https://www.npmjs.com/package/react-canva)
