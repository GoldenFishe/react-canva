import {ReactNode, useId, useLayoutEffect, useRef, useState} from "react";

import {RenderContext} from "../RenderContext";
import {RenderManager} from "../RenderManager";
import {Events} from "../Types";
import {ParentTransform, type Transform} from "../Transform";

export interface BaseProps extends Events {
    transform?: Transform;
    /** Absolute translation from the original geometry, in CSS pixels at the RAF timestamp. */
    offsetAt?: (timeMs: number) => {x: number, y: number};
    stroke?: string;
    fill?: string;
    lineCap?: CanvasLineCap;
    lineDashOffset?: number;
    lineJoin?: CanvasLineJoin;
    lineWidth?: number;
    miterLimit?: number;
}

const Canvas = ({children}: { children: ReactNode }) => {
    const prefix = useId();
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [renderManager, setRenderManager] = useState<RenderManager | null>(null);

    useLayoutEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (!canvas || !ctx) return;
        const manager = new RenderManager(ctx, prefix);
        setRenderManager(manager);
        return () => manager.dispose();
    }, [prefix]);

    const direct = renderManager?.prepare(children) ?? null;
    useLayoutEffect(() => {
        renderManager?.commit(direct);
    });

    return (
        <>
            <canvas ref={canvasRef} style={{display: "block", width: "100%", height: "100%"}}
                    {...renderManager?.handlers}>
                Canvas is unavailable in this browser.
            </canvas>
            {renderManager && !direct && <RenderContext.Provider value={renderManager}>
                <ParentTransform.Provider value={undefined}>{children}</ParentTransform.Provider>
            </RenderContext.Provider>}
        </>
    );
};

export default Canvas;
