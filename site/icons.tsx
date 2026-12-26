import type {ReactNode} from "react";

function icon(content:ReactNode) {
    return function Icon({size = 20,fill = "none"}:{size?:number;fill?:string}) {
        return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
            fill={fill} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            {content}
        </svg>;
    };
}

export const ArrowLeft = icon(<path d="M20 12H4m7-7-7 7 7 7"/>);
export const ArrowRight = icon(<path d="M4 12h16m-7-7 7 7-7 7"/>);
export const ArrowUp = icon(<path d="M12 20V4m-7 7 7-7 7 7"/>);
export const ArrowDown = icon(<path d="M12 4v16m-7-7 7 7 7-7"/>);
export const Play = icon(<path d="M6 4L20 12 6 20Z"/>);
export const Pause = icon(<path d="M6 4h3v16H6zM15 4h3v16h-3z"/>);
export const RotateCcw = icon(<path d="M4 5v6h6M4 11a8 8 0 1 1 2 6"/>);
export const CodeXml = icon(<path d="M7 7l-5 5 5 5m10-10 5 5-5 5m-3-14-4 18"/>);
export const Copy = icon(<><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1"/></>);
export const Trash2 = icon(<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7"/>);
export const X = icon(<path d="M5 5l14 14M5 19 19 5"/>);
export const Circle = icon(<circle cx="12" cy="12" r="9"/>);
export const Square = icon(<rect x="3" y="3" width="18" height="18" rx="2"/>);
export const Minus = icon(<path d="M4 12h16"/>);
export const Type = icon(<path d="M4 8V4h16v4m-8-4v16m-4 0h8"/>);
