import {primitive} from "../RenderContext";
import {RenderObjectTypes} from "../Types";
import type {BaseProps} from "./Canvas";

export interface PathProps extends BaseProps {
    d: string;
}

export default primitive(function Path(props: PathProps) {
    return {
        type: RenderObjectTypes.PATH,
        props,
        geometry: [props.d],
        build(path) {
            path.addPath(new Path2D(props.d));
            // Path2D exposes no bounds. Keep arbitrary curves in the redraw region.
            return {left:-Infinity, top:-Infinity, right:Infinity, bottom:Infinity};
        },
    };
});
