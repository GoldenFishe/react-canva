import type {BaseProps} from "./components/Canvas";
import {RenderObjectTypes} from "./Types";
import {compose, project} from "./Transform";

export interface Bounds {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

export interface ShapeSpec {
    parent?: DOMMatrixReadOnly;
    type: RenderObjectTypes;
    props: BaseProps;
    geometry: unknown[];
    build: (path: Path2D, ctx: CanvasRenderingContext2D) => Bounds;
    paint?: (ctx: CanvasRenderingContext2D) => void;
}

export interface Shape extends ShapeSpec {
    matrix?: DOMMatrixReadOnly;
    inverse?: DOMMatrixReadOnly;
    id: string;
    marker: HTMLElement | null;
    path: Path2D | null;
    interactive: boolean;
    bounds: Bounds;
    area: Bounds;
    motion?: {bounds: Bounds; area: Bounds; x: number; y: number};
}

function withMotion(shape: Shape): Shape {
    if (shape.props.offsetAt) {
        shape.motion = {bounds: {...shape.bounds}, area: {...shape.area}, x: 0, y: 0};
    } else {
        shape.motion = undefined;
    }
    return shape;
}

function translate(target: Bounds, base: Bounds, x: number, y: number) {
    target.left = base.left + x;
    target.right = base.right + x;
    target.top = base.top + y;
    target.bottom = base.bottom + y;
}

export function move(shape: Shape, x: number, y: number) {
    const motion = shape.motion!;
    motion.x = x;
    motion.y = y;
    if (!shape.matrix) translate(shape.bounds, motion.bounds, x, y);
    if (shape.area !== shape.bounds) translate(shape.area, motion.area, x, y);
}

const styles = ["fill", "stroke", "lineWidth", "lineJoin", "lineCap", "lineDashOffset", "miterLimit"] as const;

export function updateShape(ctx: CanvasRenderingContext2D, id: string, marker: HTMLElement | null,
                            spec: ShapeSpec, previous?: Shape): Shape {
    const {props, geometry, type} = spec;
    const interactive = Object.keys(props).some(key => key.startsWith("on"));
    const reuse = previous && previous.type === type &&
        geometry.every((value, i) => Object.is(value, previous.geometry[i]));
    if (reuse && previous.parent === spec.parent && previous.props.transform === props.transform &&
        !!props.offsetAt === !!previous.motion && styles.every(key => props[key] === previous.props[key])) {
        previous.props = props;
        previous.interactive = interactive;
        return previous;
    }
    const matrix = compose(spec.parent,props.transform);
    if (type === RenderObjectTypes.RECT && !props.stroke && !matrix) {
        const [x, y, w, h] = geometry as number[];
        const bounds = reuse && !previous.motion && !props.offsetAt ? previous.bounds : {
            left: Math.min(x, x + w), top: Math.min(y, y + h),
            right: Math.max(x, x + w), bottom: Math.max(y, y + h),
        };
        return withMotion({...spec, id, marker, path: null, bounds, area: bounds, interactive});
    }
    const path = (reuse && previous.path) || new Path2D();
    const bounds = reuse && previous.path ? {...(previous.motion?.bounds ?? previous.bounds)} : spec.build(path, ctx);
    const width = props.lineWidth ?? 1;
    const half = Number.isFinite(width) && width > 0 ? width / 2 : 0.5;
    const miter = props.miterLimit ?? 10;
    const extent = type === RenderObjectTypes.TEXT && (props.lineJoin ?? "miter") === "miter"
        ? (Number.isFinite(miter) && miter > 0 ? miter : 10) : Math.SQRT2;
    const pad = props.stroke ? half * Math.max(extent, 1) : 0;
    const local = {
        left: bounds.left - pad, top: bounds.top - pad,
        right: bounds.right + pad, bottom: bounds.bottom + pad,
    };
    const area = matrix && type !== RenderObjectTypes.PATH ? project(matrix,local) : local;
    return withMotion({...spec, id, marker, path, bounds, area, interactive, matrix, inverse:matrix?.inverse()});
}

export function intersects(a: Bounds, b: Bounds) {
    return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
}

function setStroke(ctx: CanvasRenderingContext2D, props: BaseProps) {
    if (props.lineWidth !== undefined) ctx.lineWidth = props.lineWidth;
    if (props.lineJoin) ctx.lineJoin = props.lineJoin;
    if (props.lineCap) ctx.lineCap = props.lineCap;
    if (props.lineDashOffset !== undefined) ctx.lineDashOffset = props.lineDashOffset;
    if (props.miterLimit !== undefined) ctx.miterLimit = props.miterLimit;
}

export function draw(ctx: CanvasRenderingContext2D, {props, paint, path, bounds, motion, matrix, inverse, type}: Shape) {
    if (!props.fill && !props.stroke && type !== RenderObjectTypes.IMAGE) return;
    if (inverse && !Number.isFinite(inverse.a)) return;
    ctx.save();
    if (path && motion) ctx.translate(motion.x, motion.y);
    if (matrix) ctx.transform(matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f);
    if (props.stroke) {
        setStroke(ctx, props);
        ctx.strokeStyle = props.stroke;
    }
    if (props.fill) ctx.fillStyle = props.fill;
    if (!path) ctx.fillRect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
    else if (paint) paint(ctx);
    else {
        if (props.fill) ctx.fill(path);
        if (props.stroke) ctx.stroke(path);
    }
    ctx.restore();
}

export function hit(ctx: CanvasRenderingContext2D, shape: Shape, x: number, y: number) {
    const {area, props, path, type} = shape;
    if (x < area.left || x > area.right || y < area.top || y > area.bottom) return false;
    if (!path) return !!props.fill && area.left < area.right && area.top < area.bottom;
    if (shape.inverse) {
        if (!Number.isFinite(shape.inverse.a)) return false;
        const point = shape.inverse.transformPoint({x:x-(shape.motion?.x ?? 0),y:y-(shape.motion?.y ?? 0)});
        x = point.x;
        y = point.y;
    }
    if (type === RenderObjectTypes.TEXT) {
        const {bounds} = shape;
        return !!(props.fill || props.stroke) && x >= bounds.left && x <= bounds.right &&
            y >= bounds.top && y <= bounds.bottom;
    }
    if (shape.motion && !shape.inverse) {
        x -= shape.motion.x;
        y -= shape.motion.y;
    }
    if ((props.fill || type === RenderObjectTypes.IMAGE) && ctx.isPointInPath(path, x, y)) return true;
    if (!props.stroke) return false;
    ctx.save();
    setStroke(ctx, props);
    const result = ctx.isPointInStroke(path, x, y);
    ctx.restore();
    return result;
}
