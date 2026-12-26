import {useRef, useState} from "react";
import type {EventRenderObject, Events} from "./Types";

interface Point {x: number; y: number}

export function useDrag(initial: Point = {x:0,y:0}) {
    const [position, setPosition] = useState(initial);
    const [dragging, setDragging] = useState(false);
    const active = useRef<{id:number, origin:Point, target:HTMLCanvasElement, start:Point} | null>(null);
    function finish({event}:EventRenderObject, cancel=false) {
        const drag = active.current;
        if (!drag || !("pointerId" in event) || event.pointerId !== drag.id) return;
        active.current = null;
        if (cancel) setPosition(drag.origin);
        setDragging(false);
        if (drag.target.hasPointerCapture(drag.id)) drag.target.releasePointerCapture(drag.id);
    }
    const bind: Events = {
        onPointerDown({event}) {
            if (!("pointerId" in event) || !event.isPrimary || event.button !== 0 || active.current) return;
            const target = event.currentTarget;
            event.stopPropagation();
            target.setPointerCapture(event.pointerId);
            active.current = {id:event.pointerId,origin:position,target,start:{x:event.clientX,y:event.clientY}};
            setDragging(true);
        },
        onPointerMove({event}) {
            const drag = active.current;
            if (!drag || !("pointerId" in event) || event.pointerId !== drag.id) return;
            const rect = drag.target.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            event.stopPropagation();
            setPosition({
                x:drag.origin.x + (event.clientX-drag.start.x)*drag.target.clientWidth/rect.width,
                y:drag.origin.y + (event.clientY-drag.start.y)*drag.target.clientHeight/rect.height,
            });
        },
        onPointerUp: e => finish(e),
        onPointerCancel: e => finish(e,true),
        onLostPointerCapture: e => finish(e),
    };
    return {...position, dragging, bind, reset: () => setPosition(initial)};
}
