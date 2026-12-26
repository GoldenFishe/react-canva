import {useState} from "react";
import {createRoot} from "react-dom/client";
import {Canvas, Arc, Rect, Line, Text, Image, Path, Group, useDrag} from "react-canva";
import {eventNames} from "../../src/Types";
import {copy} from "../common";

const names = ["Canvas","Rect","Arc","Line","Text","Image","Path","Group","useDrag","offsetAt","Events"] as const;
type Name = typeof names[number];
const logo = new URL("/react-canva/mark.svg",location.origin).href;
const star = "M0 -58 L16 -18 L58 -18 L25 9 L36 52 L0 28 L-36 52 L-25 9 L-58 -18 L-16 -18 Z";

function Lab() {
    const [name,select] = useState<Name>("Group");
    const [value,change] = useState(40);
    const [running,play] = useState(false);
    const [hits,click] = useState(0);
    const [imageState,setImageState] = useState("loading");
    const drag = useDrag();
    function reset(){
        drag.reset();
        change(40);
        click(0);
        play(false);
    }
    const rotation = value / 100;
    const color = "#6345ff";
    const orange = "#ff572e";
    const motion = (ms:number) => ({x: Math.round(value * Math.sin(ms/500)),y:0});
    const examples = {
        Canvas:<Rect x={20} y={50} width={value*2} height={80} fill={color}/>,
        Rect:<Rect x={120-value} y={40} width={2*value} height={100} fill={color}/>,
        Arc:<Arc x={120} y={90} radius={value} startAngle={0} endAngle={2*Math.PI} fill={orange}/>,
        Line:<Line x1={20} y1={135} x2={220} y2={45} stroke={color} lineWidth={value/3}/>,
        Text:<Text x={12} y={100} text="Hello!" font={value+"px sans-serif"} fill={color}/>,
        Image:<Image src={logo} x={120-value} y={90-value} width={2*value} height={2*value}
            onLoad={()=>setImageState("loaded")} onError={()=>setImageState("failed")}/>,
        Path:<Path d={star} transform={{x:120,y:90,rotation}} fill={orange}/>,
        Group:<Group transform={{x:120,y:90,rotation}}>
            <Rect x={-68} y={-40} width={136} height={80} fill={color}/>
            <Arc x={48} y={0} radius={32} startAngle={0} endAngle={2*Math.PI} fill={orange}/>
        </Group>,
        useDrag:<Rect x={80+drag.x} y={50+drag.y} width={80} height={80} fill={color} {...drag.bind}/>,
        offsetAt:<Rect x={100} y={70} width={40} height={40} fill={color} offsetAt={running?motion:undefined}/>,
        Events:<Arc x={120} y={90} radius={62} startAngle={0} endAngle={2*Math.PI}
            fill={hits%2?orange:color} onClick={()=>click(n=>n+1)}/>,
    };
    const snippets = {
        Canvas:'<Rect x={20} y={50} width={'+value*2+'} height={80} fill="#6345ff" />',
        Rect:'<Rect x={'+(120-value)+'} y={40} width={'+2*value+'} height={100} fill="#6345ff" />',
        Arc:'<Arc x={120} y={90} radius={'+value+'} startAngle={0} endAngle={Math.PI * 2} fill="#ff572e" />',
        Line:'<Line x1={20} y1={135} x2={220} y2={45} stroke="#6345ff" lineWidth={'+value+' / 3} />',
        Text:'<Text x={12} y={100} text="Hello!" font="'+value+'px sans-serif" fill="#6345ff" />',
        Image:'<Image src="'+logo+'" x={'+(120-value)+'} y={'+(90-value)+'} width={'+value*2+'} height={'+value*2+'} />',
        Path:'<Path d="'+star+'" transform={{ x: 120, y: 90, rotation: '+rotation+' }} fill="#ff572e" />',
        Group:'<Group transform={{ x: 120, y: 90, rotation: '+rotation+' }}>\n          <Rect x={-68} y={-40} width={136} height={80} fill="#6345ff" />\n          <Arc x={48} y={0} radius={32} startAngle={0} endAngle={2 * Math.PI} fill="#ff572e" />\n        </Group>',
        useDrag:'<Rect {...drag.bind} x={80 + drag.x} y={50 + drag.y} width={80} height={80} fill="#6345ff" />',
        offsetAt:'<Rect x={100} y={70} width={40} height={40} fill="#6345ff" offsetAt={ms => ({ x: Math.round('+value+' * Math.sin(ms / 500)), y: 0 })} />',
        Events:'<Arc x={120} y={90} radius={62} startAngle={0} endAngle={2 * Math.PI} fill={hits % 2 ? "#ff572e" : "#6345ff"} onClick={() => click(n => n + 1)} />',
    };
    const imports = {Group:"Group, Rect, Arc",Events:"Arc",Canvas:"Rect",useDrag:"Rect, useDrag",offsetAt:"Rect"} as Partial<Record<Name,string>>;
    const code = [
        ...(name==="Events"?['import { useState } from "react";']:[]),
        'import { Canvas, '+(imports[name]??name)+' } from "react-canva";',"",
        'export default function Example() {',
        ...(name==="useDrag"?["  const drag = useDrag();"]:[]),
        ...(name==="Events"?["  const [hits, click] = useState(0);"]:[]),
        '  return (','    <div style={{ width: 240, height: 180, touchAction: "none" }}>',
        '      <Canvas>','        '+snippets[name],'      </Canvas>','    </div>','  );','}',
    ].join("\n");
    const label = {Path:"Rotation",Group:"Rotation",Line:"Weight",offsetAt:"Distance",Arc:"Radius"} as Partial<Record<Name,string>>;
    return <>
        <div className="switches">{names.map(item=><button key={item} data-name={item} aria-pressed={name===item}
            onClick={()=>{if(name!==item)setImageState("loading");reset();select(item);}}>{item}</button>)}</div>
        <div className="sample">
            <div className="result grid">
                <div id="preview" data-x={drag.x} data-drag={name==="useDrag"} data-image={name==="Image"?imageState:undefined}>
                    <Canvas>{examples[name]}</Canvas>
                </div>
                {name==="Image" && imageState!=="loaded" && <span role="status">
                    {imageState==="loading"?"Loading image…":"The image could not be loaded."}
                </span>}
                <div className="adjust">
                    {name==="useDrag" ? <span>Drag the square</span> : name==="Events" ?
                        <button onClick={()=>click(n=>n+1)}>Click circle · {hits}</button> :
                        <label>{label[name]??"Size"} <input type="range" min="8" max="76" value={value}
                            onChange={e=>change(+e.target.value)}/></label>}
                    {name==="offsetAt" && <button onClick={()=>play(!running)}>{running?"Pause":"Play"}</button>}
                    <button onClick={reset}>Reset</button>
                </div>
            </div>
            <div className="source">
                <div className="strip">Example.tsx<button onClick={e=>void copy(code,e.currentTarget.querySelector("span")!)}><span aria-live="polite">Copy JSX</span></button></div>
                <pre id="example">{code}</pre>
            </div>
        </div>
    </>;
}

createRoot(document.getElementById("lab")!).render(<Lab/>);
createRoot(document.getElementById("event-list")!).render(<>{eventNames.map(name=><code key={name}>{name}</code>)}</>);
