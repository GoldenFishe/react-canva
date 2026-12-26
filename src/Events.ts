import type {DOMAttributes} from "react";
import {eventNames, type Event, type EventName} from "./Types";
import {hit, type Shape} from "./Shape";

type Family = "Mouse" | "Pointer";
const boundaries = new Set<EventName>([
    "onMouseEnter", "onMouseLeave", "onPointerEnter", "onPointerLeave",
    "onPointerEnterCapture", "onPointerLeaveCapture",
]);

export class SceneEvents {
    readonly handlers: DOMAttributes<HTMLCanvasElement> = {};
    private listeners = new Map<EventName, Set<string>>();
    private hovered = new Map<number, Set<string>>();
    private targets = new Map<number, Set<string>>();
    private captured = new Set<number>();

    constructor(private ctx: CanvasRenderingContext2D, private objects: Map<string, Shape>, private commitOrder: () => void) {
        for (const name of eventNames) {
            if (boundaries.has(name)) continue;
            Object.assign(this.handlers, {[name]: (event: Event) => this.handle(name, event)});
        }
    }

    update(id: string, props: Shape["props"], previous?: Shape["props"]) {
        if (previous) {
            for (const key of Object.keys(previous) as EventName[]) {
                if (!props[key]) this.listeners.get(key)?.delete(id);
            }
        }
        for (const key of Object.keys(props) as EventName[]) {
            if (!key.startsWith("on") || !props[key]) continue;
            let ids = this.listeners.get(key);
            if (!ids) this.listeners.set(key, ids = new Set());
            ids.add(id);
        }
    }

    remove(shape: Shape) {
        this.update(shape.id, {}, shape.props);
        for (const group of [this.hovered, this.targets]) {
            for (const [pointer, ids] of group) {
                ids.delete(shape.id);
                if (!ids.size) group.delete(pointer);
            }
        }
    }

    private hits(event: Event, names: EventName[]) {
        const results = new Set<string>();
        if (!names.some(name => this.listeners.get(name)?.size)) return results;
        this.commitOrder();
        const {canvas} = this.ctx;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return results;
        const x = (event.clientX - rect.left) * canvas.clientWidth / rect.width;
        const y = (event.clientY - rect.top) * canvas.clientHeight / rect.height;
        for (const shape of this.objects.values()) {
            if (names.some(name => shape.props[name]) && hit(this.ctx, shape, x, y)) results.add(shape.id);
        }
        return results;
    }

    private dispatch(name: EventName, event: Event, ids: Set<string>) {
        if (!this.listeners.get(name)?.size) return;
        const order = Array.from(ids);
        if (!name.endsWith("Capture") || name === "onGotPointerCapture" || name === "onLostPointerCapture") {
            order.reverse();
        }
        for (const id of order) {
            const shape = this.objects.get(id);
            if (!shape || event.isPropagationStopped()) continue;
            shape.props[name]?.({id, type: shape.type, eventType: name, event});
        }
    }

    private transition(family: Family, event: Event, pointer: number, outside: boolean) {
        const enter: EventName[] = [`on${family}OverCapture`, `on${family}Over`];
        const leave: EventName[] = [`on${family}OutCapture`, `on${family}Out`];
        if (family === "Pointer") {
            enter.push("onPointerEnterCapture");
            leave.push("onPointerLeaveCapture");
        }
        enter.push(`on${family}Enter`);
        leave.push(`on${family}Leave`);
        const old = this.hovered.get(pointer);
        const next = outside ? new Set<string>() : this.hits(event, [...enter, ...leave]);
        if (next.size) this.hovered.set(pointer, next);
        else this.hovered.delete(pointer);
        if (old) {
            const left = new Set([...old].filter(id => !next.has(id)));
            for (const name of leave) this.dispatch(name, event, left);
        }
        if (next.size) {
            const entered = new Set([...next].filter(id => !old?.has(id)));
            for (const name of enter) this.dispatch(name, event, entered);
        }
    }

    private handle(name: EventName, event: Event) {
        const pointer = "pointerId" in event ? event.pointerId : -1;
        if (name === "onMouseOverCapture" || name === "onMouseOutCapture" || name === "onMouseMoveCapture") {
            this.transition("Mouse", event, -1, name === "onMouseOutCapture");
        }
        if (name === "onPointerOverCapture" || name === "onPointerOutCapture" || name === "onPointerMoveCapture") {
            this.transition("Pointer", event, pointer, name === "onPointerOutCapture");
        }
        if (/^(onMouse|onPointer)(Over|Out)/.test(name)) return;
        if (name === "onPointerDownCapture") {
            this.captured.delete(pointer);
            const ids = this.hits(event, ["onPointerCancel", "onPointerCancelCapture",
                "onPointerMove", "onPointerMoveCapture", "onPointerUp", "onPointerUpCapture",
                "onGotPointerCapture", "onLostPointerCapture", "onGotPointerCaptureCapture", "onLostPointerCaptureCapture"]);
            if (ids.size) this.targets.set(pointer, ids);
            else this.targets.delete(pointer);
        }
        if (name === "onGotPointerCaptureCapture") this.captured.add(pointer);
        const tracked = name.startsWith("onPointerCancel") || name.startsWith("onGotPointer") ||
            name.startsWith("onLostPointer") || (this.captured.has(pointer) &&
                (name.startsWith("onPointerMove") || name.startsWith("onPointerUp")));
        const ids = tracked ? this.targets.get(pointer) : undefined;
        if (name === "onPointerCancel" || name === "onLostPointerCapture" ||
            (name === "onPointerUp" && !this.captured.has(pointer))) {
            this.captured.delete(pointer);
            this.targets.delete(pointer);
        }
        if (name === "onPointerCancel") this.transition("Pointer", event, pointer, true);
        if (this.listeners.get(name)?.size) this.dispatch(name, event, ids ?? this.hits(event, [name]));
    }
}
