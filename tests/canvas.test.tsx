import {eventNames} from "../src/Types";
import {StrictMode, useState, type ReactNode} from "react";
import {flushSync} from "react-dom";
import {createRoot} from "react-dom/client";
import {afterEach, beforeEach, expect, it, vi} from "vitest";
import {Arc, Canvas, type EventRenderObject, Group, Image as CanvasImage, Line, Path, Rect, RenderObjectTypes, Text, useDrag} from "../src";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
    host = document.createElement("div");
    host.style.cssText = "width:200px;height:100px";
    document.body.append(host);
    root = createRoot(host);
});

afterEach(() => {
    root.unmount();
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function render(children: ReactNode) {
    flushSync(() => root.render(<StrictMode><Canvas>{children}</Canvas></StrictMode>));
    return host.querySelector("canvas")!.getContext("2d")!;
}

function frame() {
    return new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
}

function pixel(ctx: CanvasRenderingContext2D, x: number, y: number) {
    return Array.from(ctx.getImageData(x, y, 1, 1).data);
}

function click({canvas}: CanvasRenderingContext2D, x: number, y: number) {
    const {left, top} = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new MouseEvent("click", {
        bubbles: true, clientX: left + x, clientY: top + y,
    }));
}

const box = {x: 0, y: 0, width: 30, height: 30, fill: "red"};

it("batches mounts and updates and skips unchanged shapes", async () => {
    const batch = (y: number) => Array.from({length: 100}, (_, i) =>
        <Rect key={i} {...box} x={i} y={y}/>);
    const ctx = render(batch(0));
    const clear = vi.spyOn(ctx, "clearRect");
    const fill = vi.spyOn(ctx, "fillRect");
    await frame();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(fill).toHaveBeenCalledTimes(100);
    render(batch(10));
    render(batch(20));
    await frame();
    expect(clear).toHaveBeenCalledTimes(2);
    expect(fill).toHaveBeenCalledTimes(200);
    expect(pixel(ctx, 5, 15)[3]).toBe(0);
    render(batch(20));
    await frame();
    expect(clear).toHaveBeenCalledTimes(2);
});

it("removes pixels and handlers on unmount, including the last shape", async () => {
    const handler = vi.fn<(event: EventRenderObject) => void>();
    const ctx = render(<Rect {...box} onClick={handler}/>);
    await frame();
    click(ctx, 10, 10);
    expect(handler).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        type: RenderObjectTypes.RECT, eventType: "onClick",
    }));
    render(null);
    click(ctx, 10, 10);
    await frame();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(pixel(ctx, 10, 10)[3]).toBe(0);
});

it("replaces geometry and callbacks without changing the stacking order", async () => {
    const old = vi.fn<(event: EventRenderObject) => void>();
    const next = vi.fn<(event: EventRenderObject) => void>();
    const top = <Rect {...box} x={60} fill="blue"/>;
    const ctx = render(<><Rect {...box} onClick={old}/>{top}</>);
    await frame();
    render(<><Rect {...box} x={50} onClick={next}/>{top}</>);
    await frame();
    click(ctx, 5, 10);
    click(ctx, 55, 10);
    expect(old).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(pixel(ctx, 65, 10)).toEqual([0, 0, 255, 255]);
});

it("cancels a pending frame when the canvas unmounts", async () => {
    const ctx = render(<Rect {...box}/>);
    const clear = vi.spyOn(ctx, "clearRect");
    flushSync(() => root.render(null));
    await frame();
    expect(clear).not.toHaveBeenCalled();
});

it("reuses paths and isolates line styles in drawing and hit testing", async () => {
    const handler = vi.fn<(event: EventRenderObject) => void>();
    const shapes = <>
        <Arc x={20} y={20} radius={10} startAngle={0} endAngle={2*Math.PI} fill="red"/>
        <Line x1={0} y1={50} x2={100} y2={50} lineWidth={10} stroke="blue" onClick={handler}/>
        <Text x={5} y={90} text="Hello" font="18px sans-serif" fill="black"/>
    </>;
    const ctx = render(<>{shapes}<Rect {...box} x={130}/></>);
    const arc = vi.spyOn(Path2D.prototype, "arc");
    const rect = vi.spyOn(Path2D.prototype, "rect");
    const text = vi.spyOn(ctx, "fillText");
    await frame();
    render(<>{shapes}<Rect {...box} x={140}/></>);
    await frame();
    expect(arc).not.toHaveBeenCalled();
    expect(rect).not.toHaveBeenCalled();
    expect(text).toHaveBeenCalledTimes(1);
    expect(pixel(ctx, 20, 20)).toEqual([255, 0, 0, 255]);
    expect(pixel(ctx, 20, 53)).toEqual([0, 0, 255, 255]);
    click(ctx, 20, 53);
    click(ctx, 20, 57);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(ctx.lineWidth).toBe(1);
});

function send(ctx: CanvasRenderingContext2D, name: string, x: number, y: number) {
    const {canvas} = ctx;
    const {left, top} = canvas.getBoundingClientRect();
    const EventClass = name.includes("pointer") ? PointerEvent : MouseEvent;
    canvas.dispatchEvent(new EventClass(name, {
        bubbles: true, clientX: left + x, clientY: top + y,
    }));
}

it("tracks keyed order including insertion and reordering in a child component", async () => {
    const order: string[] = [];
    const red = <Rect {...box} key="a" onClick={() => order.push("red")}/>;
    const blue = <Rect {...box} key="b" fill="blue" onClick={() => order.push("blue")}/>;
    function Group({items}: {items: ReactNode}) { return <>{items}</>; }
    const ctx = render(<Group items={[blue]}/>);
    await frame();
    render(<Group items={[red, blue]}/>);
    await frame();
    expect(pixel(ctx, 10, 10)).toEqual([0, 0, 255, 255]);
    render(<Group items={[blue, red]}/>);
    click(ctx, 10, 10);
    expect(order).toEqual(["red", "blue"]);
    await frame();
    expect(pixel(ctx, 10, 10)).toEqual([255, 0, 0, 255]);
});

it("skips unpainted interiors and invisible shapes", async () => {
    const events: string[] = [];
    const ctx = render(<>
        <Rect {...box} fill={undefined} stroke="blue" lineWidth={4} onClick={() => events.push("edge")}/>
        <Rect {...box} fill={undefined} onClick={() => events.push("empty")}/>
        <Arc x={60} y={20} radius={15} startAngle={0} endAngle={Math.PI}
             stroke="red" onClick={() => events.push("arc")}/>
    </>);
    await frame();
    click(ctx, 10, 10);
    click(ctx, 60, 25);
    click(ctx, 1, 10);
    expect(events).toEqual(["edge"]);
});

it("delivers capture then topmost first, honoring stopPropagation", async () => {
    const events: string[] = [];
    const ctx = render(<>
        <Rect {...box} onClickCapture={() => events.push("capture")} onClick={() => events.push("bottom")}/>
        <Rect {...box} onClick={({event}) => { events.push("top"); event.stopPropagation(); }}/>
    </>);
    await frame();
    click(ctx, 10, 10);
    expect(events).toEqual(["capture", "top"]);
});

it("tracks pointer and mouse boundaries inside a single canvas", async () => {
    const events: string[] = [];
    const record = ({eventType}: EventRenderObject) => events.push(eventType);
    const ctx = render(<Rect {...box} onPointerEnter={record} onPointerLeave={record}
        onMouseEnter={record} onMouseLeave={record} onPointerMove={record}
        onMouseMove={record} onPointerUp={record} onPointerMoveCapture={record}/>);
    await frame();
    for (const type of ["pointermove", "mousemove", "pointerup", "pointermove", "mousemove"]) {
        send(ctx, type, 10, 10);
    }
    send(ctx, "pointermove", 80, 10);
    send(ctx, "mousemove", 80, 10);
    expect(events).toEqual(["onPointerEnter", "onPointerMoveCapture", "onPointerMove",
        "onMouseEnter", "onMouseMove", "onPointerUp", "onPointerMoveCapture",
        "onPointerMove", "onMouseMove", "onPointerLeave", "onMouseLeave"]);
});

it("resizes an initially hidden canvas and scales event coordinates", async () => {
    host.style.display = "none";
    let clicks = 0;
    const ctx = render(<Rect {...box} x={220} onClick={() => clicks++}/>);
    await frame();
    host.style.display = "block";
    host.style.width = "320px";
    host.style.transformOrigin = "top left";
    host.style.transform = "scale(0.5)";
    await frame();
    await frame();
    expect(ctx.canvas.width).toBe(320);
    expect(pixel(ctx, 225, 10)[3]).toBe(255);
    click(ctx, 115, 5);
    expect(clicks).toBe(1);
});

it("uses physical pixels while preserving CSS coordinates on HiDPI displays", async () => {
    vi.stubGlobal("devicePixelRatio", 2);
    let count = 0;
    const ctx = render(<Rect {...box} x={40} onClick={() => count++}/>);
    await frame();
    expect(ctx.canvas.width).toBe(400);
    expect(pixel(ctx, 100, 10)[3]).toBe(255);
    click(ctx, 50, 10);
    expect(count).toBe(1);
});

it("updates handlers without drawing and reuses geometry for color changes", async () => {
    let result = 0;
    const ctx = render(<Rect {...box} onClick={() => result++}/>);
    await frame();
    const path = vi.spyOn(Path2D.prototype, "rect");
    const clear = vi.spyOn(ctx, "clearRect");
    render(<Rect {...box} onClick={() => result += 2}/>);
    await frame();
    click(ctx, 5, 5);
    expect(result).toBe(2);
    expect(clear).not.toHaveBeenCalled();
    render(<Rect {...box} fill="blue"/>);
    await frame();
    expect(path).not.toHaveBeenCalled();
    expect(pixel(ctx, 5, 5)).toEqual([0, 0, 255, 255]);
});

it("limits redraws and precise hit tests on a 1000-shape grid", async () => {
    host.style.width = "1000px";
    host.style.height = "400px";
    let clicks = 0;
    const handle = () => clicks++;
    const grid = (color: string) => Array.from({length: 1000}, (_, i) =>
        <Rect key={i} x={i % 50 * 20} y={Math.floor(i / 50) * 20} width={10} height={10}
            fill={i === 0 ? color : "blue"} onClick={handle}/>);
    const ctx = render(grid("red"));
    await frame();
    const fill = vi.spyOn(ctx, "fillRect");
    const hit = vi.spyOn(ctx, "isPointInPath");
    render(grid("green"));
    await frame();
    click(ctx, 5, 5);
    expect(clicks).toBe(1);
    expect([fill.mock.calls.length, hit.mock.calls.length]).toEqual([1, 0]);
});

it("restores background and clips translucent layers during a move", async () => {
    const scene = (x: number) => <>
        <Rect {...box} width={150} fill="rgba(255,0,0,0.5)"/>
        <Rect {...box} x={x} fill="blue"/>
    </>;
    const ctx = render(scene(10));
    await frame();
    const background = pixel(ctx, 145, 5);
    render(scene(60));
    await frame();
    expect(pixel(ctx, 15, 5)).toEqual(background);
    expect(pixel(ctx, 65, 5)).toEqual([0, 0, 255, 255]);
    expect(pixel(ctx, 145, 5)).toEqual(background);
});

it("routes all documented mouse and pointer handlers once per transition", async () => {
    const seen: string[] = [];
    const handlers = Object.fromEntries(eventNames.map(name => [name, ({eventType}: EventRenderObject) => {
        expect(eventType).toBe(name);
        seen.push(name);
    }]));
    const ctx = render(<Rect {...box} {...handlers}/>);
    await frame();
    for (const name of ["mouseover", "mousemove", "mousedown", "mouseup", "click", "auxclick",
        "dblclick", "contextmenu", "mouseout", "pointerover", "pointermove", "pointerdown",
        "gotpointercapture", "lostpointercapture", "pointerup", "pointercancel", "pointerout"]) {
        send(ctx, name, 5, 5);
    }
    expect(seen.sort()).toEqual([...eventNames].sort());
    expect(seen).toHaveLength(40);
});

it("keeps pointer cancellation attached to the original target", async () => {
    const events: string[] = [];
    const ctx = render(<>
        <Rect {...box} onPointerCancel={() => events.push("left")}/>
        <Rect {...box} x={40} onPointerCancel={() => events.push("right")}/>
    </>);
    await frame();
    send(ctx, "pointerdown", 10, 10);
    send(ctx, "pointercancel", 45, 10);
    expect(events).toEqual(["left"]);
});

it("tracks keys, types and removal without creating per-item DOM in direct lists", async () => {
    const seen: string[] = [];
    const onClick = ({id, type}: EventRenderObject) => seen.push(type + id);
    const items = [<Rect {...box} key="a" onClick={onClick}/>, <Rect {...box} key="b" fill="blue" onClick={onClick}/>];
    const ctx = render(items);
    await frame();
    expect(host.querySelectorAll("*")).toHaveLength(1);
    click(ctx, 10, 10);
    render([items[1], items[0]]);
    click(ctx, 10, 10);
    await frame();
    expect(seen[0]).not.toEqual(seen[1]);
    expect(seen.slice(2)).toEqual([seen[1], seen[0]]);
    expect(pixel(ctx, 10, 10)).toEqual([255, 0, 0, 255]);
    render([<Line key="a" x1={0} y1={10} x2={40} y2={10} onClick={onClick}/>]);
    await frame();
    click(ctx, 10, 10);
    expect(seen).toHaveLength(5);
    expect(seen[4]).toMatch(/^LINE/);
    expect(pixel(ctx, 10, 20)[3]).toBe(0);
});

it("changes between composed and direct children without stale objects", async () => {
    const ctx = render(<Rect {...box}/>);
    await frame();
    render(<><Rect {...box} x={50}/><button>DOM</button></>);
    await frame();
    expect(host.querySelector("button")?.textContent).toBe("DOM");
    expect(pixel(ctx, 5, 5)[3]).toBe(0);
    expect(pixel(ctx, 55, 5)[3]).toBe(255);
    render(<Rect {...box} x={100}/>);
    await frame();
    expect(pixel(ctx, 55, 5)[3]).toBe(0);
    expect(pixel(ctx, 105, 5)[3]).toBe(255);
});

it("recovers from invalid geometry and supports negative rectangle sizes", async () => {
    const ctx = render(<Rect {...box} x={30} y={30} width={-20} height={-20}/>);
    await frame();
    expect(pixel(ctx, 15, 15)[3]).toBe(255);
    render([<Rect key="r" {...box} x={NaN}/>,
        <Arc key="a" x={10} y={10} radius={-1} startAngle={0} endAngle={1} fill="red"/>]);
    await frame();
    expect(pixel(ctx, 15, 15)[3]).toBe(0);
    render([<Rect key="r" {...box}/>]);
    await frame();
    expect(pixel(ctx, 15, 15)[3]).toBe(255);
});

it("remeasures text on font loading and repaints after context restoration", async () => {
    const ctx = render(<Text x={30} y={40} text="jgy" font="italic 24px serif" fill="red"/>);
    await frame();
    const measure = vi.spyOn(ctx, "measureText");
    const draw = vi.spyOn(ctx, "fillText");
    document.fonts.dispatchEvent(new Event("loadingdone"));
    await frame();
    expect(measure).toHaveBeenCalledTimes(1);
    expect(draw).toHaveBeenCalledTimes(1);
    ctx.canvas.dispatchEvent(new Event("contextrestored"));
    await frame();
    expect(draw).toHaveBeenCalledTimes(2);
    flushSync(() => root.render(null));
    document.fonts.dispatchEvent(new Event("loadingdone"));
    ctx.canvas.dispatchEvent(new Event("contextrestored"));
    await frame();
    expect(draw).toHaveBeenCalledTimes(2);
});

it("preserves fractional scaling, overlapping strokes and offscreen clipping", async () => {
    vi.stubGlobal("devicePixelRatio", 1.25);
    const ctx = render([
        <Rect {...box} key="left" x={-10}/>,
        <Rect {...box} key="off" x={250}/>,
        <Line key="stroke" x1={30} y1={10} x2={60} y2={10} stroke="blue" lineWidth={10} lineCap="square"/>,
    ]);
    const fill = vi.spyOn(ctx, "fillRect");
    await frame();
    expect(fill).toHaveBeenCalledTimes(1);
    expect(pixel(ctx, 33, 12)).toEqual([0, 0, 255, 255]);
    render(<Rect {...box} key="left" x={-10}/>);
    await frame();
    expect(pixel(ctx, 33, 12)[3]).toBe(0);
    expect(pixel(ctx, 10, 12)).toEqual([255, 0, 0, 255]);
});

it("matches a full repaint byte-for-byte with clipping, text, alpha and fractional DPR", async () => {
    vi.stubGlobal("devicePixelRatio", 1.25);
    const scene = (x: number) => [
        <Rect key="bg" {...box} width={200} height={100} fill="#ee880080"/>,
        <Arc key="arc" x={56} y={46} radius={44} startAngle={0.2} endAngle={5.8}
             fill="#55ff5580" stroke="black" lineWidth={2.5}/>,
        <Line key="line" x1={5} y1={3} x2={180} y2={90} stroke="red" lineWidth={3}/>,
        <Text key="label" x={20} y={42} text="gyp A" font="italic 24px serif" fill="blue"/>,
        <Rect key="moving" x={x} y={25.2} width={15.4} height={11.6} fill="#11111180"/>,
    ];
    const ctx = render(scene(15));
    await frame();
    const read = () => ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;
    // Establish the same readback backend for the control and incremental frames.
    read();
    read();
    ctx.canvas.dispatchEvent(new Event("contextrestored"));
    await frame();
    const control = read();
    ctx.canvas.dispatchEvent(new Event("contextrestored"));
    await frame();
    const repeat = read();
    expect(control.findIndex((v, i) => repeat[i] !== v)).toBe(-1);
    for (const x of [22.5, 41, 116.2]) {
        render(scene(x));
        await frame();
        const incremental = read();
        ctx.canvas.dispatchEvent(new Event("contextrestored"));
        await frame();
        const full = read();
        expect(incremental.findIndex((value, i) => full[i] !== value)).toBe(-1);
    }
});

it("keeps canvases independent and unregisters old interactive children", async () => {
    const seen: string[] = [];
    const onClick = ({id}: EventRenderObject) => seen.push(id);
    flushSync(() => root.render(<>
        <Canvas><Rect {...box} onClick={onClick}/></Canvas>
        <Canvas><Rect {...box} onClick={onClick}/></Canvas>
    </>));
    const canvases = host.querySelectorAll("canvas");
    await frame();
    for (const canvas of canvases) click(canvas.getContext("2d")!, 10, 10);
    expect(new Set(seen).size).toBe(2);
    expect(seen).toHaveLength(2);
});

it("respects text glyph bounds rather than advance width", async () => {
    const handle = vi.fn<(event: EventRenderObject) => void>();
    const ctx = render(<Text x={20} y={50} text="A     " font="24px monospace" fill="black" onClick={handle}/>);
    await frame();
    click(ctx, 26, 42);
    click(ctx, 70, 42);
    expect(handle).toHaveBeenCalledTimes(1);
});

it("keeps captured moves and releases on the initiating shape", async () => {
    const seen: string[] = [];
    const ctx = render([
        <Rect key="a" {...box} onPointerMove={() => seen.push("move a")} onPointerUp={() => seen.push("up a")}/>,
        <Rect key="b" {...box} x={50} onPointerMove={() => seen.push("move b")} onPointerUp={() => seen.push("up b")}/>,
    ]);
    await frame();
    send(ctx, "pointerdown", 5, 5);
    send(ctx, "gotpointercapture", 5, 5);
    send(ctx, "pointermove", 60, 5);
    send(ctx, "pointerup", 60, 5);
    send(ctx, "lostpointercapture", 60, 5);
    send(ctx, "pointermove", 60, 5);
    expect(seen).toEqual(["move a", "up a", "move b"]);
});

it("updates order when only a nested group changes", async () => {
    const red = <Rect key="red" {...box}/>;
    const blue = <Rect key="blue" {...box} fill="blue"/>;
    function Group() {
        const [reverse, setReverse] = useState(false);
        return <><button onClick={() => setReverse(true)}>Reverse</button>
            {reverse ? [blue, red] : [red, blue]}</>;
    }
    const ctx = render(<Group/>);
    await frame();
    expect(pixel(ctx, 5, 5)).toEqual([0, 0, 255, 255]);
    flushSync(() => host.querySelector("button")!.click());
    await Promise.resolve();
    await frame();
    expect(pixel(ctx, 5, 5)).toEqual([255, 0, 0, 255]);
});

it("handles a change of display density without a CSS resize", async () => {
    const original = window.matchMedia.bind(window);
    const queries: MediaQueryList[] = [];
    vi.spyOn(window, "matchMedia").mockImplementation(query => {
        const result = original(query);
        queries.push(result);
        return result;
    });
    const ctx = render(<Rect {...box} x={50}/>);
    await frame();
    vi.stubGlobal("devicePixelRatio", 2);
    queries.at(-1)!.dispatchEvent(new Event("change"));
    await frame();
    expect(ctx.canvas.width).toBe(400);
    expect(pixel(ctx, 110, 10)[3]).toBe(255);
    expect(pixel(ctx, 55, 10)[3]).toBe(0);
});

it("culls a stack behind the union of opaque fills but keeps handlers and reveals content", async () => {
    const handler = vi.fn<(event: EventRenderObject) => void>();
    const stack = Array.from({length: 500}, (_, i) =>
        <Rect key={i} {...box} x={70} y={20} width={60} onClick={i === 0 ? handler : undefined}/>);
    const cover = [
        <Rect key="l" x={0} y={0} width={100} height={100} fill="#00f"/>,
        <Rect key="r" x={100} y={0} width={100} height={100} fill="#00ff00"/>,
    ];
    const ctx = render([...stack, ...cover]);
    const calls = vi.spyOn(ctx, "fillRect");
    await frame();
    expect(calls).toHaveBeenCalledTimes(2);
    expect(pixel(ctx, 80, 30)).toEqual([0, 0, 255, 255]);
    expect(pixel(ctx, 110, 30)).toEqual([0, 255, 0, 255]);
    click(ctx, 95, 30);
    expect(handler).toHaveBeenCalledTimes(1);
    render([...stack, cover[0]]);
    await frame();
    expect(pixel(ctx, 110, 30)).toEqual([255, 0, 0, 255]);
});

it("retains partial, translucent, and stroked layers at fractional boundaries", async () => {
    const ctx = render([
        <Rect key="a" {...box} width={200} height={100} fill="#ff0000"/>,
        <Rect key="b" {...box} width={200} height={100} fill="#0000ff80"/>,
        <Rect key="c" {...box} width={99.5} height={100} fill="#fff"/>,
        <Rect key="d" {...box} x={100.5} width={99.5} height={100} fill="#fff"/>,
        <Rect key="e" x={0} y={0} width={200} height={100} stroke="#fff"/>,
    ]);
    const fills = vi.spyOn(ctx, "fillRect");
    await frame();
    expect(fills).toHaveBeenCalledTimes(4);
    const [red, green, blue] = pixel(ctx, 99, 30);
    expect(red).toBeGreaterThan(green);
    expect(blue).toBeGreaterThan(green);
});

it("caches only a stable bottom run and invalidates it on change, reorder and restore", async () => {
    const scene = (x: number, fill = "#f00", flip = false) => {
        const bg = [
            <Rect key="base" {...box} width={200} height={100} fill="#00f"/>,
            <Arc key="a" x={50} y={50} radius={45} startAngle={0} endAngle={Math.PI * 2} fill={fill}/>,
        ];
        return [...(flip ? bg.reverse() : bg), <Line key="l" x1={x} y1={0} x2={190} y2={100} stroke="#fff"/>];
    };
    const ctx = render(scene(0));
    const copy = vi.spyOn(ctx, "drawImage");
    for (const x of [0, 1, 2, 3]) {
        render(scene(x));
        await frame();
    }
    expect(copy.mock.calls.length).toBeGreaterThan(0);
    expect(pixel(ctx, 50, 50)).toEqual([255, 0, 0, 255]);
    render(scene(4, "#0f0"));
    await frame();
    expect(pixel(ctx, 50, 50)).toEqual([0, 255, 0, 255]);
    render(scene(5, "#0f0", true));
    await frame();
    expect(pixel(ctx, 50, 50)).toEqual([0, 0, 255, 255]);
    ctx.canvas.dispatchEvent(new Event("contextrestored"));
    await frame();
    expect(pixel(ctx, 50, 50)).toEqual([0, 0, 255, 255]);
});

it("preserves source-over order for fully animated translucent layers", async () => {
    const reference = document.createElement("canvas").getContext("2d")!;
    const colors = ["#00ffff60", "#f0101050", "#bfff0060"];
    for (let step = 0; step < 4; step++) {
        reference.clearRect(0, 0, 200, 100);
        const scene = Array.from({length: 250}, (_, i) => {
            const x = (i * 19 + step) % 100;
            const y = (i * 5 + step * 7) % 40;
            reference.fillStyle = colors[i % 3];
            reference.fillRect(x, y, 100, 60);
            return <Rect key={i} x={x} y={y} width={100} height={60} fill={colors[i % 3]}/>;
        });
        const ctx = render(scene);
        await frame();
        for (const [x, y] of [[20, 20], [95, 55], [125, 31], [170, 73]]) {
            expect(pixel(ctx, x, y)).toEqual(pixel(reference, x, y));
        }
    }
});

it("handles coincident named colors, alpha changes, and restoring the original stack", async () => {
    const layers = (top: string) => [
        ...Array.from({length: 300}, (_, i) => <Rect key={i} {...box} x={17} y={9} fill="red"/>),
        <Rect key="top" {...box} x={17} y={9} fill={top}/>,
    ];
    const ctx = render(layers("blue"));
    const fill = vi.spyOn(ctx, "fillRect");
    await frame();
    expect(fill).toHaveBeenCalledTimes(1);
    render(layers("rgba(0,0,255,0.5)"));
    await frame();
    expect(fill).toHaveBeenCalledTimes(3);
    const [red, , blue] = pixel(ctx, 23, 12);
    expect(red).toBeGreaterThan(120);
    expect(blue).toBeGreaterThan(120);
    render(layers("#00ff00ff"));
    await frame();
    expect(pixel(ctx, 23, 12)).toEqual([0, 255, 0, 255]);
});

it("keeps order and hit geometry on stroke changes and invalid numeric recovery", async () => {
    const hits: string[] = [];
    const scene = (x: number, stroke?: string) => [
        <Rect key="a" {...box} x={x} stroke={stroke} lineWidth={10} onClick={() => hits.push("a")}/>,
        <Rect key="b" {...box} x={20} fill="#00f" onClick={() => hits.push("b")}/>,
    ];
    const ctx = render(scene(10));
    await frame();
    click(ctx, 7, 10);
    render(scene(10, "green"));
    await frame();
    click(ctx, 7, 10);
    expect(hits).toEqual(["a"]);
    render(scene(NaN));
    await frame();
    click(ctx, 15, 10);
    render(scene(10));
    await frame();
    click(ctx, 7, 10);
    click(ctx, 25, 10);
    expect(hits).toEqual(["a", "b", "a"]);
    expect(pixel(ctx, 25, 10)).toEqual([0, 0, 255, 255]);
});

it("reuses hundreds of translucent arcs while the foreground animates and resizes", async () => {
    const bg = Array.from({length: 600}, (_, i) =>
        <Arc key={i} x={25 + i % 140} y={50} radius={24} startAngle={0}
            endAngle={2 * Math.PI} fill="#f0000033"/>);
    const scene = (x: number) => [...bg, <Line key="motion" x1={x} y1={0}
        x2={200} y2={100} stroke="#fff" lineWidth={3}/>];
    const ctx = render(scene(0));
    const fills = vi.spyOn(ctx, "fill");
    const copy = vi.spyOn(ctx, "drawImage");
    await frame();
    expect(fills).toHaveBeenCalledTimes(600);
    for (let x = 1; x <= 4; x++) {
        render(scene(x));
        await frame();
    }
    fills.mockClear();
    copy.mockClear();
    render(scene(5));
    await frame();
    expect(fills).not.toHaveBeenCalled();
    expect(copy).toHaveBeenCalledTimes(1);
    const source = copy.mock.calls[0][0];
    host.style.width = "240px";
    await frame();
    await frame();
    expect(ctx.canvas.width).toBe(240);
    expect(fills).toHaveBeenCalledTimes(600);
    expect(pixel(ctx, 50, 50)[0]).toBeGreaterThan(200);
    for (let x = 6; x <= 9; x++) {
        render(scene(x));
        await frame();
    }
    const resized = copy.mock.calls.at(-1)?.[0];
    expect(resized).not.toBe(source);
    expect(resized).toBeInstanceOf(HTMLCanvasElement);
    expect(resized).toHaveProperty("width", 240);
});

it("matches native source-over pixels for a moving batch with changing depth and colors", async () => {
    const reference = document.createElement("canvas");
    reference.width = 200;
    reference.height = 100;
    const native = reference.getContext("2d")!;
    const colors = ["#beedff38", "#e9375a38", "#504feb38", "#e3ac4638"];
    const batch = vi.spyOn(WebGL2RenderingContext.prototype, "drawArraysInstanced");
    const frameAt = (tick: number) => Array.from({length: 1600}, (_, i) => {
        const x = (i * 17 + tick * (i % 7)) % 205 - 10;
        const y = (i * 43 + tick * 5) % 103 - 6;
        const fill = colors[(i + tick) % colors.length];
        return <Rect key={i} x={x} y={y} width={35} height={17} fill={fill}/>;
    });
    const ctx = render(frameAt(0));
    const fills = vi.spyOn(ctx, "fillRect");
    await frame();
    const last = frameAt(3).reverse();
    render(last);
    await frame();
    render(frameAt(4));
    await frame();
    for (const {props} of frameAt(4)) {
        native.fillStyle = props.fill;
        native.fillRect(props.x, props.y, props.width, props.height);
    }
    const expected = native.getImageData(0, 0, 200, 100).data;
    const actual = ctx.getImageData(0, 0, 200, 100).data;
    expect(actual.findIndex((v, i) => expected[i] !== v)).toBe(-1);
    const instances = batch.mock.calls.map(call => call[3]).filter(n => n !== 32);
    expect([[1600,1600,1600], []]).toContainEqual(instances);
    expect(fills).toHaveBeenCalledTimes(instances.length ? 0 : 4800);
});

it("routes fractional and stroked rectangles through the antialiased canvas path", async () => {
    const batch = vi.spyOn(WebGL2RenderingContext.prototype, "drawArraysInstanced");
    const rects = Array.from({length: 1100}, (_, i) =>
        <Rect key={i} {...box} x={i % 60 + 0.5} fill="#ff000011"/>);
    const ctx = render(rects);
    const fill = vi.spyOn(ctx, "fillRect");
    await frame();
    expect(fill).toHaveBeenCalledTimes(1100);
    const stroke = vi.spyOn(ctx, "stroke");
    render(rects.map((_, i) => <Rect key={i} {...box} fill="#0000ff12" stroke="#f00"/>));
    await frame();
    expect(stroke).toHaveBeenCalledTimes(1100);
    expect(batch).not.toHaveBeenCalled();
});

it("falls back to Canvas 2D when a GPU context cannot be allocated", async () => {
    const ctx = render(null);
    const getContext = HTMLCanvasElement.prototype.getContext;
    const calls = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
        function(this: HTMLCanvasElement, type: string, options?: unknown) {
            if (type === "webgl2") return null;
            return Reflect.apply(getContext, this, [type, options]);
        });
    const scene = (x: number) => Array.from({length: 1200}, (_, i) =>
        <Rect key={i} {...box} fill="#0000ff88" x={x}/>);
    render(scene(0));
    await frame();
    render(scene(40));
    await frame();
    expect(calls.mock.calls.filter(([type]) => type === "webgl2")).toHaveLength(1);
    expect(pixel(ctx, 10, 10)[3]).toBe(0);
    expect(pixel(ctx, 50, 10)[2]).toBe(255);
});

it("invalidates cached geometry on in-place movement including when a sibling is invalid", async () => {
    const scene = (x: number, y: number) => [
        <Rect key="bad" {...box} x={NaN}/>,
        <Rect key="base" {...box} width={200} height={100} fill="blue"/>,
        <Rect key="moving" {...box} x={x}/>,
        <Line key="line" x1={0} y1={y} x2={200} y2={100} stroke="black"/>,
    ];
    const ctx = render(scene(5, 0));
    const copy = vi.spyOn(ctx, "drawImage");
    for (const y of [0, 1, 2, 3]) {
        render(scene(5, y));
        await frame();
    }
    expect(copy.mock.calls.length).toBeGreaterThan(0);
    render(scene(100, 4));
    await frame();
    expect(pixel(ctx, 10, 20)).toEqual([0, 0, 255, 255]);
    expect(pixel(ctx, 110, 20)).toEqual([255, 0, 0, 255]);
});

it("switches between fast movement, interaction and structural edits without stale props", async () => {
    const hit = vi.fn<(event: EventRenderObject) => void>();
    const item = <Rect {...box} key="item"/>;
    const ctx = render([item]);
    await frame();
    render([<Rect {...box} key="item" x={70} fill="blue"/>]);
    await frame();
    render([<Rect {...box} key="item" x={70} onClick={hit}/>]);
    click(ctx, 75, 15);
    click(ctx, 15, 15);
    expect(hit).toHaveBeenCalledTimes(1);
    render([item]);
    await frame();
    click(ctx, 10, 10);
    expect(hit).toHaveBeenCalledTimes(1);
    expect(pixel(ctx, 75, 15)[3]).toBe(0);
    expect(pixel(ctx, 10, 10)).toEqual([255, 0, 0, 255]);
});

it("animates offsets without React commits, rebuilds or cumulative drift", async () => {
    const delta = {x: 0, y: 0};
    const offsetAt = vi.fn<(time: number) => typeof delta>(() => delta);
    const hit = vi.fn<(event: EventRenderObject) => void>();
    const ctx = render([
        <Rect {...box} key="r" offsetAt={offsetAt} onClick={hit}/>,
        <Arc key="a" x={20} y={60} radius={10} startAngle={0} endAngle={Math.PI * 2}
            offsetAt={offsetAt} fill="blue" onClick={hit}/>,
    ]);
    const path = vi.spyOn(Path2D.prototype, "arc");
    await frame();
    expect(offsetAt.mock.calls[0][0]).toBe(offsetAt.mock.calls[1][0]);
    delta.x = 80;
    await frame();
    expect(pixel(ctx, 10, 10)[3]).toBe(0);
    expect(pixel(ctx, 90, 10)).toEqual([255, 0, 0, 255]);
    expect(pixel(ctx, 100, 60)).toEqual([0, 0, 255, 255]);
    click(ctx, 10, 10);
    click(ctx, 20, 60);
    click(ctx, 90, 10);
    click(ctx, 100, 60);
    expect(hit).toHaveBeenCalledTimes(2);
    const clear = vi.spyOn(ctx, "clearRect");
    await frame();
    expect(clear).not.toHaveBeenCalled();
    expect(path).not.toHaveBeenCalled();
    render([<Rect {...box} key="r"/>]);
    await frame();
    expect(pixel(ctx, 10, 10)).toEqual([255, 0, 0, 255]);
    expect(pixel(ctx, 90, 10)[3]).toBe(0);
    offsetAt.mockClear();
    await frame();
    expect(offsetAt).not.toHaveBeenCalled();
});

it("keeps translation relative to new geometry, cleans up RAF and preserves z order", async () => {
    const offsetAt = vi.fn<(time: number) => {x: number, y: number}>(() => ({x: 60, y: 0}));
    const line = (y: number) => <Line key="l" x1={0} y1={y} x2={40} y2={y} offsetAt={offsetAt}
        stroke="blue" lineWidth={6}/>;
    const rect = <Rect key="r" {...box} x={70}/>;
    const ctx = render([rect, line(10)]);
    await frame();
    expect(pixel(ctx, 75, 10)).toEqual([0, 0, 255, 255]);
    render([line(20), rect]);
    await frame();
    expect(pixel(ctx, 65, 10)[3]).toBe(0);
    expect(pixel(ctx, 65, 20)).toEqual([0, 0, 255, 255]);
    expect(pixel(ctx, 75, 20)).toEqual([255, 0, 0, 255]);
    offsetAt.mockClear();
    flushSync(() => root.render(null));
    await frame();
    expect(offsetAt).not.toHaveBeenCalled();
});

it("composes nested groups, shape transforms and inverse coordinates for hit testing", async () => {
    const hit = vi.fn<(event: EventRenderObject) => void>();
    const scene = (x:number) => <Group transform={{x,y:20}}>
        <Group transform={{rotation:Math.PI/2}}>
            <Rect {...box} width={20} height={10} transform={{scaleX:2}} onClick={hit}/>
        </Group>
    </Group>;
    const ctx = render(scene(70));
    await frame();
    expect(pixel(ctx,65,55)).toEqual([255,0,0,255]);
    click(ctx,65,55);
    click(ctx,75,55);
    expect(hit).toHaveBeenCalledTimes(1);
    render(scene(120));
    await frame();
    expect(pixel(ctx,65,55)[3]).toBe(0);
    expect(pixel(ctx,115,55)[3]).toBe(255);
});

it("preserves underlying layers for rotated bounds and skips singular transforms", async () => {
    const hit = vi.fn<(event:EventRenderObject)=>void>();
    const ctx = render([
        <Rect key="a" {...box} x={60} y={10}/>,
        <Rect key="b" {...box} width={50} height={50} fill="#0000ff"
            transform={{x:50,y:20,originX:25,originY:25,rotation:Math.PI/4}}/>,
        <Rect key="c" {...box} transform={{scaleX:0}} onClick={hit}/>,
    ]);
    await frame();
    expect(pixel(ctx,62,12)).toEqual([255,0,0,255]);
    expect(pixel(ctx,75,35)).toEqual([0,0,255,255]);
    click(ctx,0,10);
    expect(hit).not.toHaveBeenCalled();
});

it("draws SVG path data, handles offset, and clears old curves", async () => {
    const hit = vi.fn<(e:EventRenderObject)=>void>();
    const ctx = render(<Path d="M0 0H40V40Z" transform={{x:20}} offsetAt={()=>({x:10,y:5})} fill="blue" onClick={hit}/>);
    await frame();
    click(ctx,65,10);
    click(ctx,32,40);
    expect(hit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({type:RenderObjectTypes.PATH}));
    expect(pixel(ctx,65,10)).toEqual([0,0,255,255]);
    render(<Path d="M100 10 Q140 60 160 10 Z" fill="red"/>);
    await frame();
    expect(pixel(ctx,65,10)[3]).toBe(0);
    expect(pixel(ctx,130,14)[0]).toBe(255);
});

it("loads, transforms and replaces images without keeping a stale hit target", async () => {
    const src = "data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="red"/></svg>');
    const hit = vi.fn<(e:EventRenderObject)=>void>();
    const loaded = vi.fn<(img:HTMLImageElement)=>void>();
    const error = vi.fn<(s:string)=>void>();
    const ctx = render(<CanvasImage src={src} x={0} y={0} width={24} height={24}
        transform={{x:50}} onLoad={loaded} onClick={hit}/>);
    await vi.waitFor(()=>expect(loaded).toHaveBeenCalledTimes(1));
    await frame();
    expect(pixel(ctx,60,10)).toEqual([255,0,0,255]);
    click(ctx,60,10);
    render(<CanvasImage src="data:image/png,broken" x={0} y={0} width={24} height={24} onError={error}/>);
    await vi.waitFor(()=>expect(error).toHaveBeenCalledTimes(1));
    await frame();
    click(ctx,60,10);
    expect(hit).toHaveBeenCalledTimes(1);
    expect(pixel(ctx,60,10)[3]).toBe(0);
});

it("drags in canvas units and rolls back cancellation", async () => {
    function Tile(){
        const drag = useDrag({x:10,y:10});
        return <Rect {...box} x={drag.x} y={drag.y} {...drag.bind}/>;
    }
    const ctx = render(<Tile/>);
    vi.spyOn(ctx.canvas,"setPointerCapture").mockImplementation(()=>undefined);
    const {left,top} = ctx.canvas.getBoundingClientRect();
    function sendDrag(name:string, x:number) {
        flushSync(()=>ctx.canvas.dispatchEvent(new PointerEvent(name,{
            pointerId:5,isPrimary:true,button:0,bubbles:true,clientX:left+x,clientY:top+15,
        })));
    }
    sendDrag("pointerdown",15);
    sendDrag("gotpointercapture",15);
    sendDrag("pointermove",115);
    await vi.waitFor(()=>expect(pixel(ctx,120,15)[3]).toBe(255));
    sendDrag("pointercancel",115);
    await vi.waitFor(()=>expect(pixel(ctx,120,15)[3]).toBe(0));
    expect(pixel(ctx,15,15)[3]).toBe(255);
});
