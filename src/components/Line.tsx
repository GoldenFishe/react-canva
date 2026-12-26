import {primitive} from "../RenderContext";
import {RenderObjectTypes} from "../Types";
import type {BaseProps} from "./Canvas";

export interface LineProps extends BaseProps {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

export default primitive(function Line(props: LineProps) {
    const {x1, y1, x2, y2} = props;
    return {
        type: RenderObjectTypes.LINE,
        props: {...props, fill: undefined, stroke: props.stroke ?? "black"},
        geometry: [x1, y1, x2, y2],
        build(path) {
            path.moveTo(x1, y1);
            path.lineTo(x2, y2);
            return {
                left: Math.min(x1, x2), top: Math.min(y1, y2),
                right: Math.max(x1, x2), bottom: Math.max(y1, y2),
            };
        },
    };
});
