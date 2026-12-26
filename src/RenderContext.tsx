import {createContext, isValidElement, memo, useContext, useId, useLayoutEffect, useRef,
    type ReactElement, type ReactNode} from "react";
import type {RenderManager} from "./RenderManager";
import type {ShapeSpec} from "./Shape";
import {ParentTransform} from "./Transform";

export const RenderContext = createContext<RenderManager | null>(null);
const primitives = new Map<unknown, (props: Record<string, unknown>) => ShapeSpec>();

export function primitive<P extends object>(describe: (props: P) => ShapeSpec) {
    const component = memo(function Shape(props: P) {
        const manager = useContext(RenderContext);
        const parent = useContext(ParentTransform);
        const id = useId();
        const marker = useRef<HTMLSpanElement>(null);
        useLayoutEffect(() => () => manager?.remove(id), [manager, id]);
        useLayoutEffect(() => {
            if (marker.current) manager?.set(id, {...describe(props),parent}, marker.current);
        });
        // Inside user components React can move a keyed child without rendering it.
        return manager ? <span hidden ref={marker} data-react-canva=""/> : null;
    });
    component.displayName = describe.name;
    primitives.set(component, props => describe(props as P));
    return component;
}

export interface DirectShape {
    element: ReactElement<Record<string, unknown>>;
    key: string;
    describe: (props: Record<string, unknown>) => ShapeSpec;
}

// A flat list can be reconciled without mounting a component per primitive.
export function directShapes(children: ReactNode): DirectShape[] | null {
    const items = Array.isArray(children) ? children : [children];
    const entries: DirectShape[] = [];
    const keys = new Set<string>();
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item == null || typeof item === "boolean") continue;
        if (!isValidElement<Record<string, unknown>>(item)) return null;
        const describe = primitives.get(item.type);
        if (!describe) return null;
        const key = item.key == null ? String(i) : "$" + item.key;
        if (keys.has(key)) return null;
        keys.add(key);
        entries.push({key, describe, element: item});
    }
    return entries;
}
