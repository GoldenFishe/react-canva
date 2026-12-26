import {primitive} from "../RenderContext";
import {RenderObjectTypes} from "../Types";
import type {BaseProps} from "./Canvas";

export interface RectProps extends BaseProps {
    x: number;
    y: number;
    width: number;
    height: number;
}

export default primitive(function Rect(props: RectProps) {
    const {x, y, width, height} = props;
    return {
        type: RenderObjectTypes.RECT,
        props,
        geometry: [x, y, width, height],
        build(path) {
            path.rect(x, y, width, height);
            return {
                left: Math.min(x, x + width), top: Math.min(y, y + height),
                right: Math.max(x, x + width), bottom: Math.max(y, y + height),
            };
        },
    };
});
