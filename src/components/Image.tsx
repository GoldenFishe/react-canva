import {useEffect, useRef, useState} from "react";
import {primitive} from "../RenderContext";
import {RenderObjectTypes} from "../Types";
import type {BaseProps} from "./Canvas";

export interface ImageProps extends Omit<BaseProps, "stroke" | "fill" | "lineCap" | "lineWidth" | "lineJoin" | "miterLimit" | "lineDashOffset"> {
    src: string;
    x: number;
    y: number;
    width: number;
    height: number;
    crossOrigin?: "anonymous" | "use-credentials";
    onLoad?: (image: HTMLImageElement) => void;
    onError?: (src: string) => void;
}

type BitmapProps = Omit<ImageProps,"src"|"crossOrigin"|"onLoad"|"onError"> & {image: HTMLImageElement};

const Bitmap = primitive(function Bitmap(props: BitmapProps) {
    const {image,x,y,width,height} = props;
    return {
        type: RenderObjectTypes.IMAGE,
        props,
        geometry: [image,x,y,width,height],
        build(path) {
            path.rect(x,y,width,height);
            return {left:Math.min(x,x+width),top:Math.min(y,y+height),
                right:Math.max(x,x+width),bottom:Math.max(y,y+height)};
        },
        paint(ctx) {ctx.drawImage(image,x,y,width,height);},
    };
});

function Loader({src,crossOrigin,onLoad,onError,...props}: ImageProps) {
    const [image,setImage] = useState<HTMLImageElement>();
    const callbacks = useRef({onLoad,onError});
    useEffect(() => {
        callbacks.current = {onLoad,onError};
    },[callbacks,onLoad,onError]);
    useEffect(() => {
        const img = new window.Image();
        if (crossOrigin) img.crossOrigin = crossOrigin;
        img.onload = () => {setImage(img); callbacks.current.onLoad?.(img);};
        img.onerror = () => callbacks.current.onError?.(src);
        img.src = src;
        return () => {img.onload = img.onerror = null;};
    },[src,crossOrigin,callbacks]);
    return image ? <Bitmap {...props} image={image}/> : null;
}

export default function Image(props: ImageProps) {
    return <Loader key={JSON.stringify([props.src, props.crossOrigin])} {...props}/>;
}
