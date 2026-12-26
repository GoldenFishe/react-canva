import {draw, intersects, type Bounds, type Shape} from "./Shape";
import {RectangleBatch} from "./RectangleBatch";
import {RenderObjectTypes} from "./Types";

// One 32-bit mask per row. Mark only cells entirely inside an opaque fill,
// and reject a layer only when every cell it touches is already covered.
class Coverage {
    private rows = new Uint32Array(32);
    private x = 0;
    private y = 0;
    private active = false;
    private last: Bounds | null = null;

    reset(width: number, height: number) {
        this.rows.fill(0);
        this.x = 32 / width;
        this.y = 32 / height;
        this.active = false;
        this.last = null;
    }

    hidden(area: Bounds) {
        const last = this.last;
        if (last && last.left <= area.left && last.right >= area.right &&
            last.top <= area.top && last.bottom >= area.bottom) return true;
        if (!this.active) return false;
        const left = Math.max(0, Math.floor(area.left * this.x));
        const right = Math.min(32, Math.ceil(area.right * this.x));
        const bottom = Math.min(32, Math.ceil(area.bottom * this.y));
        if (left >= right) return false;
        const mask = (-1 << left) & (0xffffffff >>> (32 - right));
        for (let row = Math.max(0, Math.floor(area.top * this.y)); row < bottom; row++) {
            if ((this.rows[row] & mask) !== mask) return false;
        }
        return true;
    }

    cover(bounds: Bounds) {
        this.last = bounds;
        const left = Math.max(0, Math.ceil(bounds.left * this.x));
        const right = Math.min(32, Math.floor(bounds.right * this.x));
        const top = Math.max(0, Math.ceil(bounds.top * this.y));
        const bottom = Math.min(32, Math.floor(bounds.bottom * this.y));
        if (left >= right || top >= bottom) return;
        const mask = (-1 << left) & (0xffffffff >>> (32 - right));
        for (let row = top; row < bottom; row++) this.rows[row] |= mask;
        this.active = true;
    }
}

export class Layers {
    private previous: Shape[] = [];
    private stable = 0;
    private batch = new RectangleBatch();

    dispose() {
        this.reset();
        this.batch.dispose();
    }
    private firstChange = Infinity;

    changed(index: number) {
        this.firstChange = Math.min(this.firstChange, index);
    }
    private cached = 0;
    private background: CanvasRenderingContext2D | null = null;
    private coverage = new Coverage();
    private visible: Shape[] = [];
    private colors = new Map<string, boolean>();

    private opaque(ctx: CanvasRenderingContext2D, color: string) {
        if (color.startsWith("#")) return /^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{3}f|[\da-f]{6}ff)$/i.test(color);
        const known = this.colors.get(color);
        if (known !== undefined) return known;
        // Use the browser parser for named and functional colors. An invalid
        // assignment retains the transparent sentinel and cannot occlude anything.
        if (/currentcolor|var\(|light-dark\(/i.test(color)) return false;
        ctx.save();
        ctx.fillStyle = "transparent";
        ctx.fillStyle = color;
        const opaque = /^#[\da-f]{6}$/i.test(ctx.fillStyle);
        ctx.restore();
        this.colors.set(color, opaque);
        return opaque;
    }

    reset() {
        this.previous = [];
        this.stable = this.cached = 0;
        this.background = null;
    }

    paint(ctx: CanvasRenderingContext2D, shapes: Shape[], clip: Bounds,
          viewport: Bounds, sx: number, sy: number) {
        let common = 0;
        while (common < this.firstChange && common < shapes.length && shapes[common] === this.previous[common]) common++;
        this.firstChange = Infinity;
        this.previous = shapes;
        if (common < this.cached) this.cached = 0;

        // Only flatten a stable bottom run after two consecutive full repaints.
        // A single prefix preserves source-over rounding and arbitrary interleaving above it.
        const count = Math.min(common, this.stable);
        this.stable = clip === viewport ? common : 0;
        if (!this.cached && clip === viewport && count > 1) {
            if (!this.background) {
                const canvas = document.createElement("canvas");
                canvas.width = ctx.canvas.width;
                canvas.height = ctx.canvas.height;
                this.background = canvas.getContext("2d");
            }
            const bg = this.background;
            if (bg) {
                bg.clearRect(0, 0, bg.canvas.width, bg.canvas.height);
                bg.save();
                bg.scale(sx, sy);
                for (let i = 0; i < count; i++) {
                    if (intersects(shapes[i].area, viewport)) draw(bg, shapes[i]);
                }
                bg.restore();
                this.cached = count;
            }
        }
        if (this.cached && this.background) ctx.drawImage(this.background.canvas, 0, 0);

        // For translucent rectangles there is no opaque coverage to compute.
        if (!this.cached && this.batch.paint(ctx, shapes, sx, sy)) return;
        this.colors.clear();
        this.coverage.reset(ctx.canvas.width, ctx.canvas.height);
        const visible = this.visible;
        for (let i = shapes.length - 1; i >= this.cached; i--) {
            const shape = shapes[i];
            if (!intersects(shape.area, clip)) continue;
            const {left, top, right, bottom} = shape.area;
            if (this.coverage.hidden({left: left * sx, top: top * sy, right: right * sx, bottom: bottom * sy})) continue;
            visible.push(shape);
            // Do not infer opacity from arbitrary CSS colors, gradients or alpha.
            if (!shape.matrix && shape.type === RenderObjectTypes.RECT && shape.props.fill &&
                this.opaque(ctx, shape.props.fill)) {
                const b = shape.bounds;
                this.coverage.cover({left: Math.ceil(b.left * sx), top: Math.ceil(b.top * sy),
                    right: Math.floor(b.right * sx), bottom: Math.floor(b.bottom * sy)});
            }
        }
        ctx.scale(sx, sy);
        // Consecutive plain fills share state. Keep one draw per rectangle:
        // compound paths would change blending wherever translucent fills overlap.
        let filling = false;
        for (let i = visible.length - 1; i >= 0; i--) {
            const shape = visible[i];
            const color = shape.props.fill;
            if (!shape.path && color && /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(color)) {
                if (!filling) ctx.save();
                filling = true;
                ctx.fillStyle = color;
                const b = shape.bounds;
                ctx.fillRect(b.left, b.top, b.right - b.left, b.bottom - b.top);
            } else {
                if (filling) ctx.restore();
                filling = false;
                draw(ctx, shape);
            }
        }
        if (filling) ctx.restore();
        visible.length = 0;
    }
}
