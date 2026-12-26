import {primitive} from "../RenderContext";
import {RenderObjectTypes} from "../Types";
import type {BaseProps} from "./Canvas";

export interface ArcProps extends BaseProps {
    x: number;
    y: number;
    radius: number;
    startAngle: number;
    endAngle: number;
    anticlockwise?: boolean;
}

export default primitive(function Arc(props: ArcProps) {
    const {x, y, radius, startAngle, endAngle, anticlockwise} = props;
    return {
        type: RenderObjectTypes.ARC,
        props,
        geometry: [x, y, radius, startAngle, endAngle, anticlockwise],
        build(path) {
            if (radius < 0) return {left: x, top: y, right: x, bottom: y};
            path.arc(x, y, radius, startAngle, endAngle, anticlockwise);
            return {left: x - radius, top: y - radius, right: x + radius, bottom: y + radius};
        },
    };
});
