import {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import {ArrowLeft, ArrowRight, Pause, Play} from "./icons";
import {Canvas, Arc, Line} from "react-canva";

const names = ["Ribbon", "Bloom", "Orbit"];
const colors = [[62,59,239], [115,52,245], [195,39,182], [251,55,97], [255,91,15]];

function ink(p: number) {
    const pos = p * (colors.length - 1);
    const i = Math.min(colors.length - 2, Math.floor(pos));
    const channels = colors[i].map((v,j) => Math.round(v + (colors[i+1][j] - v) * (pos-i)));
    return "rgb(" + channels.join(",") + ")";
}

function Artwork() {
    const area = useRef<HTMLDivElement>(null);
    const [width,setWidth] = useState(0);
    const [scene,setScene] = useState(0);
    const [paused,setPaused] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
    const [visible,setVisible] = useState(true);
    const [still,setStill] = useState(0);
    const clock = useRef({phase:0, previous:0});
    useEffect(() => {
        const node = area.current!;
        const size = new ResizeObserver(() => setWidth(node.clientWidth));
        const view = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
        size.observe(node);
        view.observe(node);
        return () => { size.disconnect(); view.disconnect(); };
    },[]);
    const moving = visible && !paused;
    useEffect(() => { clock.current.previous = 0; },[moving]);
    const scale = width / 600;
    const circles = Array.from({length: 128}, (_,i) => {
        const p = i / 127;
        const theta = p * Math.PI * 2;
        const radius = scene === 0 ? 83 + 31*Math.sin(theta + 1.5) :
            scene === 1 ? 89 + 36*Math.cos(5*theta) : 42 + 83*p;
        const point = {x:0,y:0};
        function at(ms: number) {
            const t = clock.current;
            if (i === 0 && moving) {
                if (t.previous) t.phase += Math.min(ms - t.previous, 50) * 0.0006;
                t.previous = ms;
            }
            return place(t.phase);
        }
        function place(a:number) {
            let x, y;
            if (scene === 0) {
                x = (p-.5)*342 + 14*Math.sin(theta + a);
                y = 74*Math.sin(theta - 0.53 + 0.42*Math.sin(a)) - (p-.5)*65;
            } else if (scene === 1) {
                x = Math.cos(theta + a*0.34)*127;
                y = Math.sin(theta + a*0.34)*112;
            } else {
                x = 149*Math.cos(theta + a);
                y = 92*Math.sin(theta + a) - 0.3*x;
            }
            point.x = x*scale;
            point.y = y*scale;
            return point;
        }
        const position = moving ? {x:0,y:0} : place(still);
        return <Arc key={i} x={width/2 + position.x} y={width*0.41 + position.y}
            radius={radius*scale} startAngle={0} endAngle={Math.PI*2} stroke={ink(p)}
            lineWidth={Math.max(1,1.8*scale)} offsetAt={moving ? at : undefined}/>;
    });
    return <>
        <div className="drawing" ref={area} role="img" aria-label={names[scene] + " made with 128 canvas arcs"}>
            {width > 0 && <Canvas>{circles}</Canvas>}
        </div>
        <div className="transport">
            <button className="icon" aria-label={paused ? "Play animation" : "Pause animation"} onClick={() => {setStill(clock.current.phase); setPaused(!paused);}}>
                {paused ? <Play size={16} fill="currentColor"/> : <Pause size={16} fill="currentColor"/>}
            </button>
            <span aria-live="polite">0{scene+1} / 03 <strong>{names[scene]}</strong></span>
            <button className="icon" aria-label="Previous artwork" onClick={() => setScene((scene+2)%3)}><ArrowLeft size={18}/></button>
            <button className="icon" aria-label="Next artwork" onClick={() => setScene((scene+1)%3)}><ArrowRight size={18}/></button>
        </div>
    </>;
}

createRoot(document.getElementById("art")!).render(<Artwork/>);
createRoot(document.getElementById("orbit")!).render(
    <Canvas>
        <Arc x={140} y={100} radius={72} startAngle={0} endAngle={2*Math.PI} fill="#6345ff"/>
        <Line x1={22} y1={158} x2={258} y2={42} stroke="#ff572e" lineWidth={8}/>
    </Canvas>,
);
