import {primitive} from "../RenderContext";
import {RenderObjectTypes} from "../Types";
import type {BaseProps} from "./Canvas";

export interface TextProps extends BaseProps {
    x: number;
    y: number;
    text: string;
    font: string;
}

export default primitive(function Text(props: TextProps) {
    const {x, y, text, font, fill, stroke} = props;
    return {
        type: RenderObjectTypes.TEXT,
        props,
        geometry: [x, y, text, font],
        build(_path, ctx) {
            ctx.save();
            ctx.font = font;
            const metrics = ctx.measureText(text.trimEnd());
            ctx.restore();
            return {
                left: x - metrics.actualBoundingBoxLeft,
                right: x + metrics.actualBoundingBoxRight,
                top: y - metrics.actualBoundingBoxAscent,
                bottom: y + metrics.actualBoundingBoxDescent,
            };
        },
        paint(ctx) {
            ctx.font = font;
            if (fill) ctx.fillText(text, x, y);
            if (stroke) ctx.strokeText(text, x, y);
        },
    };
});
