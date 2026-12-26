import {createContext, useContext, useMemo, type ReactNode} from "react";
import type {Bounds} from "./Shape";

export interface Transform {
    x?: number;
    y?: number;
    rotation?: number;
    scaleX?: number;
    scaleY?: number;
    originX?: number;
    originY?: number;
}

export const ParentTransform = createContext<DOMMatrixReadOnly | undefined>(undefined);

export function compose(parent?: DOMMatrixReadOnly, transform?: Transform) {
    if (!transform) return parent;
    const {x=0, y=0, rotation=0, scaleX=1, scaleY=1, originX=0, originY=0} = transform;
    const m = new DOMMatrix().translateSelf(x + originX, y + originY)
        .rotateSelf(rotation * 180 / Math.PI).scaleSelf(scaleX, scaleY)
        .translateSelf(-originX, -originY);
    return parent ? parent.multiply(m) : m;
}

export function project(m: DOMMatrixReadOnly, b: Bounds): Bounds {
    const x1 = m.a*b.left, x2 = m.a*b.right, x3 = m.c*b.top, x4 = m.c*b.bottom;
    const y1 = m.b*b.left, y2 = m.b*b.right, y3 = m.d*b.top, y4 = m.d*b.bottom;
    return {
        left: Math.min(x1,x2) + Math.min(x3,x4) + m.e,
        right: Math.max(x1,x2) + Math.max(x3,x4) + m.e,
        top: Math.min(y1,y2) + Math.min(y3,y4) + m.f,
        bottom: Math.max(y1,y2) + Math.max(y3,y4) + m.f,
    };
}

export interface GroupProps {
    transform?: Transform;
    children: ReactNode;
}

export function Group({transform, children}: GroupProps) {
    const parent = useContext(ParentTransform);
    const value = useMemo(() => compose(parent, transform), [parent,transform]);
    return <ParentTransform.Provider value={value}>{children}</ParentTransform.Provider>;
}
