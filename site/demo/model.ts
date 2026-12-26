export const kinds = ["Rect", "Arc", "Line", "Text"] as const;
export type Kind = typeof kinds[number];
type Props = Record<string, string | number>;
export interface Item { id: number; kind: Kind; props: Props }
export const empty: Item[] = [];
export const orbit: Item[] = [
    {id:1,kind:"Arc",props:{x:140,y:100,radius:72,startAngle:0,endAngle:2*Math.PI,fill:"#6345ff"}},
    {id:2,kind:"Line",props:{x1:22,y1:158,x2:258,y2:42,stroke:"#ff572e",lineWidth:8}},
];
const tau = Math.PI * 2;
export const eclipse: Item[] = [
    {id:1,kind:"Rect",props:{x:0,y:0,width:720,height:480,fill:"#f5f1e8"}},
    {id:2,kind:"Arc",props:{x:342,y:246,radius:175,startAngle:0,endAngle:tau,fill:"#5d3af4"}},
    {id:3,kind:"Arc",props:{x:432,y:191,radius:126,startAngle:0,endAngle:tau,fill:"#ff562e"}},
    {id:4,kind:"Arc",props:{x:364,y:243,radius:199,startAngle:0,endAngle:tau,stroke:"#17151f",lineWidth:2}},
    {id:5,kind:"Line",props:{x1:81,y1:355,x2:643,y2:118,stroke:"#191821",lineWidth:6}},
    {id:6,kind:"Arc",props:{x:264,y:160,radius:20,startAngle:0,endAngle:tau,fill:"#ffec99"}},
    {id:7,kind:"Text",props:{x:35,y:58,text:"Eclipse",font:"bold 28px sans-serif",fill:"#191821"}},
    {id:8,kind:"Text",props:{x:577,y:444,text:"FIG. 01 / 08",font:"14px monospace",fill:"#191821"}},
];
export const presets = {eclipse, orbit, empty};
export type Preset = keyof typeof presets;

export function createItem(kind: Kind, id: number, width:number, height:number): Item {
    const x = width/2, y = height/2;
    const props: Record<Kind,Props> = {
        Rect:{x:x-60,y:y-40,width:120,height:80,fill:"#ff572e"},
        Arc:{x,y,radius:55,startAngle:0,endAngle:tau,fill:"#ffdf64"},
        Line:{x1:x-100,y1:y-40,x2:x+100,y2:y+40,stroke:"#191821",lineWidth:6},
        Text:{x:x-52,y,text:"Hello, JSX",font:"bold 21px sans-serif",fill:"#191821"},
    };
    return {id,kind,props:props[kind]};
}

export function shift(props: Props, dx: number, dy: number): Props {
    const result = {...props};
    for (const key of Object.keys(props)) {
        if (/^[xy][12]?$/.test(key)) result[key] = Math.round(+props[key] + (key[0]==="x" ? dx : dy));
    }
    return result;
}

export function source(items: Item[], width:number, height:number) {
    const names = ["Canvas", ...new Set(items.map(item => item.kind))];
    const lines = items.map(({kind,props}) => {
        const attrs = Object.entries(props).map(([key,value]) => {
            const expression = value === tau && key === "endAngle" ? "2 * Math.PI" : JSON.stringify(value);
            return key + "={" + expression + "}";
        });
        return "        <" + kind + " " + attrs.join(" ") + " />";
    });
    return [
        'import { ' + names.join(", ") + ' } from "react-canva";',
        "",
        "export default function Scene() {",
        "  return (",
        "    <div style={{ width: " + width + ", height: " + height + " }}>",
        "      <Canvas>",
        ...(lines.length ? lines : ["        {null}"]),
        "      </Canvas>",
        "    </div>",
        "  );",
        "}",
    ].join("\n");
}
