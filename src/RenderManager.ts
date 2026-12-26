import {SceneEvents} from "./Events";
import {Layers} from "./Layers";
import {intersects, move, updateShape, type Bounds, type Shape, type ShapeSpec} from "./Shape";
import {RenderObjectTypes} from "./Types";
import {isValidElement, type ReactNode} from "react";
import {directShapes, type DirectShape} from "./RenderContext";
import type {RectProps} from "./components/Rect";

type Entry = DirectShape & {id: string};
type Batch = {layout: Entry[], items: DirectShape["element"][]} | DirectShape[] | null;

function plainRect(props: Record<string, unknown>): props is Record<string, unknown> & RectProps {
    if (!Number.isFinite(props.x) || !Number.isFinite(props.y) ||
        !Number.isFinite(props.width) || !Number.isFinite(props.height)) return false;
    for (const key in props) {
        if (key !== "x" && key !== "y" && key !== "width" && key !== "height" && key !== "fill") return false;
    }
    return true;
}

function sameProps(a: Record<string, unknown>, b: Record<string, unknown>) {
    if (a === b) return true;
    for (const key of Object.keys(b)) {
        if (!Object.is(a[key], b[key])) return false;
    }
    return Object.keys(a).length === Object.keys(b).length;
}

export class RenderManager {
    private readonly layers = new Layers();
    private readonly objects = new Map<string, Shape>();
    private readonly markers = new WeakMap<Node, string>();
    private readonly events: SceneEvents;
    private readonly order: MutationObserver;
    private readonly sizes: ResizeObserver;
    private resolution: MediaQueryList;
    private frame: number | null = null;
    private dirty: Bounds | null = null;
    private disposed = false;
    private sequenceEntries: Entry[] = [];
    private orderedShapes?: Shape[];
    private moving = 0;
    private direct = new Map<string, Entry>();
    private sequence = 0;
    private orderPending = false;
    private observingOrder = false;
    private scaleX = 1;
    private scaleY = 1;

    constructor(private readonly ctx: CanvasRenderingContext2D, private readonly prefix: string) {
        const {canvas} = ctx;
        this.events = new SceneEvents(ctx, this.objects, () => this.commitOrder());
        this.order = new MutationObserver(records => this.commitOrder(records));

        this.sizes = new ResizeObserver(() => this.resize(true));
        this.sizes.observe(canvas);
        this.resolution = this.watchResolution();
        document.fonts.addEventListener("loadingdone", this.refreshText);
        canvas.addEventListener("contextrestored", this.repaint);
        this.resize();
    }

    get handlers() {
        return this.events.handlers;
    }

    private watchResolution() {
        const media = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
        media.addEventListener("change", this.changeResolution);
        return media;
    }

    private changeResolution = () => {
        this.resolution.removeEventListener("change", this.changeResolution);
        this.resolution = this.watchResolution();
        this.resize();
    };

    private resize = (beforePaint = false) => {
        if (this.disposed) return;
        const {canvas} = this.ctx;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        const width = Math.round(w * window.devicePixelRatio);
        const height = Math.round(h * window.devicePixelRatio);
        if (width === canvas.width && height === canvas.height &&
            width === w * this.scaleX && height === h * this.scaleY) return;
        if (width !== canvas.width) canvas.width = width;
        if (height !== canvas.height) canvas.height = height;
        this.scaleX = w ? width / w : 1;
        this.scaleY = h ? height / h : 1;
        this.repaint();
        // Resizing clears the bitmap. ResizeObserver runs after RAF, before display.
        if (beforePaint && this.frame !== null) {
            cancelAnimationFrame(this.frame);
            this.flush();
        }
    };

    private repaint = () => {
        this.layers.reset();
        const {canvas} = this.ctx;
        this.invalidate({left: 0, top: 0, right: canvas.width / this.scaleX, bottom: canvas.height / this.scaleY});
    };

    private refreshText = () => {
        for (const [id, shape] of this.objects) {
            if (shape.type !== RenderObjectTypes.TEXT) continue;
            const next = updateShape(this.ctx, id, shape.marker, shape);
            this.orderedShapes = undefined;
            this.objects.set(id, next);
            this.invalidate(shape.area);
            this.invalidate(next.area);
        }
    };

    // Read-only during render. Previously validated keys need no new Set or string keys.
    prepare(children: ReactNode): Batch {
        const layout = this.sequenceEntries;
        if (Array.isArray(children) && children.length === layout.length && layout.length) {
            let i = 0;
            for (; i < layout.length; i++) {
                const item = children[i];
                const previous = layout[i].element;
                if (previous.key == null && layout[i].key !== String(i)) break;
                if (item === previous) continue;
                if (!isValidElement(item) || item.key !== previous.key || item.type !== previous.type) break;
            }
            if (i === layout.length) return {layout, items: children};
        }
        return directShapes(children);
    }

    private updateRect(shape: Shape, p: RectProps, index: number) {
        const previous = shape.props as RectProps;
        if (previous.x === p.x && previous.y === p.y && previous.width === p.width &&
            previous.height === p.height && previous.fill === p.fill) return;
        this.layers.changed(this.objects.size === this.sequenceEntries.length ? index : 0);
        const b = shape.bounds;
        this.invalidate(b);
        b.left = Math.min(p.x, p.x + p.width);
        b.top = Math.min(p.y, p.y + p.height);
        b.right = Math.max(p.x, p.x + p.width);
        b.bottom = Math.max(p.y, p.y + p.height);
        shape.props = p;
        const g = shape.geometry;
        g[0] = p.x;
        g[1] = p.y;
        g[2] = p.width;
        g[3] = p.height;
        this.invalidate(b);
    }

    commit(batch: Batch) {
        if (this.disposed) return;
        // A concurrent render may have committed another layout since prepare().
        if (batch && !Array.isArray(batch) && batch.layout !== this.sequenceEntries) {
            batch = directShapes(batch.items);
        }
        const entries = batch;
        if (entries && this.observingOrder) {
            this.order.disconnect();
            this.observingOrder = false;
            this.orderPending = false;
        } else if (!entries && !this.observingOrder) {
            this.order.observe(this.ctx.canvas.parentNode!, {childList: true, subtree: true});
            this.observingOrder = true;
        }
        // Stable keys keep the same Map order. Reconcile only changed props.
        if (entries && !Array.isArray(entries)) {
            let structural = false;
            const shapes = this.objects.size === entries.items.length ? this.orderedShapes : undefined;
            for (let i = 0; i < entries.items.length; i++) {
                const old = this.sequenceEntries[i];
                const item = entries.items[i];
                if (old.element === item) continue;
                const props = item.props;
                const previous = old.element.props;
                old.element = item;
                const shape = shapes?.[i] ?? this.objects.get(old.id);
                if (shape && !shape.path && !shape.motion && !shape.interactive && plainRect(props)) {
                    this.updateRect(shape, props, i);
                    continue;
                }
                if (sameProps(previous, props)) continue;
                const size = this.objects.size;
                this.set(old.id, old.describe(props));
                structural ||= this.objects.size !== size;
            }
            if (structural) {
                const ordered: Shape[] = [];
                for (const {id} of this.sequenceEntries) {
                    const shape = this.objects.get(id);
                    if (shape) ordered.push(shape);
                }
                this.reorder(ordered);
            }
            return;
        }
        const next = new Map<string, Entry>();
        const ordered: Shape[] = [];
        if (entries) {
            for (const entry of entries) {
                const old = this.direct.get(entry.key);
                const sameType = old && old.describe === entry.describe;
                if (old && !sameType) this.remove(old.id);
                const id = sameType ? old.id : this.prefix + "-" + this.sequence++;
                if (sameType && sameProps(old.element.props, entry.element.props)) {
                    old.element = entry.element;
                    next.set(entry.key, old);
                } else {
                    this.set(id, entry.describe(entry.element.props));
                    next.set(entry.key, {...entry, id});
                }
                const shape = this.objects.get(id);
                if (shape) ordered.push(shape);
            }
        }
        for (const [key, {id}] of this.direct) {
            if (!next.has(key)) this.remove(id);
        }
        this.direct = next;
        this.sequenceEntries = Array.from(next.values());
        if (entries) this.reorder(ordered);
        else this.commitOrder();
    }

    private commitOrder(records = this.order.takeRecords()) {
        if (!this.observingOrder) return;
        if (!this.orderPending && !records.some(record => Array.from(record.addedNodes).some(node =>
            this.markers.has(node) || (node instanceof Element && node.querySelector("[data-react-canva]"))))) return;
        this.orderPending = false;
        const nodes = this.ctx.canvas.parentElement?.querySelectorAll("[data-react-canva]");
        if (!nodes) return;
        const ordered: Shape[] = [];
        for (const node of nodes) {
            const id = this.markers.get(node);
            const shape = id && this.objects.get(id);
            if (shape) ordered.push(shape);
        }
        this.reorder(ordered);
    }

    private reorder(ordered: Shape[]) {
        if (ordered.length !== this.objects.size) return;
        let changed = false;
        const current = this.objects.values();
        for (const shape of ordered) {
            if (shape !== current.next().value) {
                changed = true;
                this.invalidate(shape.area);
            }
        }
        if (!changed) return;
        this.orderedShapes = undefined;
        this.objects.clear();
        for (const shape of ordered) this.objects.set(shape.id, shape);
    }

    set(id: string, spec: ShapeSpec, marker: HTMLElement | null = null) {
        if (this.disposed) return;
        if (spec.geometry.some(value => typeof value === "number" && !Number.isFinite(value))) {
            this.remove(id);
            return;
        }
        const old = this.objects.get(id);
        const props = old?.props;
        const hadListeners = old?.interactive;
        const next = updateShape(this.ctx, id, marker, spec, old);
        if (hadListeners || next.interactive) this.events.update(id, spec.props, props);
        if (old === next) return;
        if (old?.motion) this.moving--;
        if (next.motion) this.moving++;
        if (marker) {
            if (!old) this.orderPending = true;
            this.markers.set(marker, id);
        }
        this.orderedShapes = undefined;
        this.objects.set(id, next);
        if (old) this.invalidate(old.area);
        this.invalidate(next.area);
    }

    remove(id: string) {
        const shape = this.objects.get(id);
        if (!shape) return;
        this.events.remove(shape);
        if (shape.motion) this.moving--;
        if (shape.marker) this.markers.delete(shape.marker);
        this.orderedShapes = undefined;
        this.objects.delete(id);
        this.invalidate(shape.area);
    }

    dispose() {
        this.disposed = true;
        this.order.disconnect();
        this.sizes.disconnect();
        this.resolution.removeEventListener("change", this.changeResolution);
        document.fonts.removeEventListener("loadingdone", this.refreshText);
        this.ctx.canvas.removeEventListener("contextrestored", this.repaint);
        if (this.frame !== null) cancelAnimationFrame(this.frame);
        this.objects.clear();
        this.orderedShapes = undefined;
        this.direct.clear();
        this.sequenceEntries = [];
        this.layers.dispose();
    }

    private invalidate(area: Bounds) {
        if (this.disposed) return;
        const dirty = this.dirty;
        if (!dirty) this.dirty = {...area};
        else {
            dirty.left = Math.min(dirty.left, area.left);
            dirty.top = Math.min(dirty.top, area.top);
            dirty.right = Math.max(dirty.right, area.right);
            dirty.bottom = Math.max(dirty.bottom, area.bottom);
        }
        this.frame ??= requestAnimationFrame(this.flush);
    }

    private flush = (time = performance.now()) => {
        if (this.orderPending) this.commitOrder();
        const shapes = this.orderedShapes ??= Array.from(this.objects.values());
        if (this.moving && this.ctx.canvas.width && this.ctx.canvas.height) {
            for (let i = 0; i < shapes.length; i++) {
                const shape = shapes[i];
                if (!shape.motion) continue;
                const {x, y} = shape.props.offsetAt!(time);
                if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                if (x === shape.motion.x && y === shape.motion.y) continue;
                this.invalidate(shape.area);
                move(shape, x, y);
                this.invalidate(shape.area);
                this.layers.changed(i);
            }
        }
        this.frame = null;
        if (this.moving && !this.disposed && this.ctx.canvas.width && this.ctx.canvas.height) {
            this.frame = requestAnimationFrame(this.flush);
        }
        const {ctx, dirty, scaleX, scaleY} = this;
        this.dirty = null;
        if (!dirty) return;
        // Align the clip to device pixels so translucent edges are never blended twice.
        const left = Math.max(0, Math.floor(dirty.left * scaleX) - 1);
        const top = Math.max(0, Math.floor(dirty.top * scaleY) - 1);
        const right = Math.min(ctx.canvas.width, Math.ceil(dirty.right * scaleX) + 1);
        const bottom = Math.min(ctx.canvas.height, Math.ceil(dirty.bottom * scaleY) + 1);
        if (right <= left || bottom <= top) return;
        const viewport = {left: 0, top: 0, right: ctx.canvas.width / scaleX, bottom: ctx.canvas.height / scaleY};
        let clip = viewport;
        if (left || top || right < ctx.canvas.width || bottom < ctx.canvas.height) {
            clip = {left: left / scaleX, top: top / scaleY, right: right / scaleX, bottom: bottom / scaleY};
            // Clipping a curved or diagonal path can change edge coverage in the browser.
            for (const {area, type, props, matrix} of shapes) {
                if (!matrix && type === RenderObjectTypes.RECT && !props.stroke) continue;
                if (intersects(area, clip) && (area.left < clip.left || area.top < clip.top ||
                    area.right > clip.right || area.bottom > clip.bottom)) {
                    clip = viewport;
                    break;
                }
            }
        }
        ctx.save();
        if (clip === viewport) ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        else {
            ctx.beginPath();
            ctx.rect(left, top, right - left, bottom - top);
            ctx.clip();
            ctx.clearRect(left, top, right - left, bottom - top);
        }
        this.layers.paint(ctx, shapes, clip, viewport, scaleX, scaleY);
        ctx.restore();
    };
}
