import {useEffect, useRef, useState, type PointerEvent} from "react";
import {createRoot} from "react-dom/client";
import {ArrowDown, ArrowUp, Circle, CodeXml, Copy, Minus, RotateCcw, Square, Trash2, Type, X} from "../icons";
import {Arc, Canvas, Line, Rect, Text, type EventRenderObject} from "react-canva";
import {createItem, kinds, presets, shift, source, type Item, type Kind, type Preset} from "./model";
import {copy} from "../common";

const icons = {Rect:Square, Arc:Circle, Line:Minus, Text:Type};

const labels: Record<string,string> = {x:"X",y:"Y",x1:"X₁",y1:"Y₁",x2:"X₂",y2:"Y₂",width:"Width",height:"Height",
    startAngle:"Start (rad)",endAngle:"End (rad)",radius:"Radius",lineWidth:"Stroke width",text:"Content",font:"CSS font"};
const query = new URLSearchParams(location.search).get("scene");
const defaultScene: Preset = query === "orbit" || query === "empty" ? query : "eclipse";

function scaled(item: Item, zoom:number) {
    const attrs = {...item.props};
    for (const [key,value] of Object.entries(attrs)) {
        if (typeof value === "number" && !key.endsWith("Angle")) attrs[key] = value * zoom;
        if (key === "font") attrs[key] = String(value).replace(/([\d.]+)px/,(_,n) => +n * zoom + "px");
    }
    return attrs;
}

function shape(item:Item, zoom:number, start:(item:Item,event:EventRenderObject)=>void) {
    const p = scaled(item,zoom);
    const onPointerDown = (e:EventRenderObject) => start(item,e);
    const style = {fill:p.fill?.toString(),stroke:p.stroke?.toString(),lineWidth:Number(p.lineWidth ?? 1),onPointerDown};
    const point = {x:+p.x,y:+p.y};
    switch (item.kind) {
        case "Arc": return <Arc key={item.id} {...style} {...point} radius={+p.radius}
            startAngle={+p.startAngle} endAngle={+p.endAngle}/>;
        case "Rect": return <Rect key={item.id} {...style} {...point} width={+p.width} height={+p.height}/>;
        case "Line": return <Line key={item.id} {...style} x1={+p.x1} x2={+p.x2} y1={+p.y1} y2={+p.y2}/>;
        case "Text": return <Text key={item.id} {...style} {...point} font={String(p.font)} text={String(p.text)}/>;
    }
}

function Editor() {
    const [scene,setScene] = useState<Preset>(defaultScene);
    const [items,setItems] = useState<Item[]>(presets[scene]);
    const [selected,setSelected] = useState<number | undefined>(scene === "eclipse" ? 3 : presets[scene][0]?.id);
    const [zoom,setZoom] = useState(0);
    const [dirty,setDirty] = useState(false);
    const next = useRef(10);
    const frame = useRef<HTMLDivElement>(null);
    const dialog = useRef<HTMLDialogElement>(null);
    const [drag,setDrag] = useState<{item:Item,x:number,y:number,pointer:number} | null>(null);
    const width = scene === "orbit" ? 280 : 720;
    const height = scene === "orbit" ? 200 : 480;
    const index = items.findIndex(item => item.id === selected);
    const active = items[index];
    const code = source(items,width,height);
    useEffect(() => {
        const node = frame.current!;
        const observer = new ResizeObserver(() => setZoom(node.clientWidth/width));
        observer.observe(node);
        setZoom(node.clientWidth/width);
        return () => observer.disconnect();
    },[width]);

    function update(list:Item[]) {
        setDirty(true);
        setItems(list);
    }
    function load(preset:Preset) {
        if (dirty && !window.confirm("Replace your current scene and discard the edits?")) return;
        setItems(presets[preset]);
        setSelected(preset === "eclipse" ? 3 : presets[preset][0]?.id);
        setScene(preset);
        setDirty(false);
        history.replaceState(null,"","?scene="+preset);
    }
    function add(kind: Kind) {
        const item = createItem(kind,next.current++,width,height);
        update([...items,item]);
        setSelected(item.id);
    }
    function change(id:number, props:Item["props"]) {
        update(items.map(item => item.id===id ? {...item,props} : item));
    }
    function field(key:string, value:string | number) {
        if (key === "radius") value = Math.max(0,+value);
        if (key === "lineWidth") value = Math.max(0.1,+value);
        change(active.id,{...active.props,[key]:value});
    }
    function paint(key:"fill"|"stroke") {
        const p = {...active.props};
        if (key in p) {
            delete p[key];
            if (key === "stroke") delete p.lineWidth;
        } else {
            p[key] = key === "fill" ? "#643eff" : "#191821";
            if (key === "stroke") p.lineWidth = 2;
        }
        change(active.id,p);
    }
    function order(by:number) {
        const updated = items.slice();
        updated.splice(index,1);
        updated.splice(index+by,0,active);
        update(updated);
    }
    function remove() {
        const remaining = items.filter(item=>item.id!==selected);
        update(remaining);
        setSelected(remaining[Math.min(index,remaining.length-1)]?.id);
    }
    function start(item:Item,{event}:EventRenderObject) {
        if (!("pointerId" in event) || event.button!==0 || !event.isPrimary) return;
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({item,x:event.clientX,y:event.clientY,pointer:event.pointerId});
        setSelected(item.id);
    }
    function move(event: PointerEvent) {
        const d = drag;
        if (d && event.pointerId === d.pointer && zoom) {
            change(d.item.id,shift(d.item.props,(event.clientX-d.x)/zoom,(event.clientY-d.y)/zoom));
        }
    }
    function end(event:PointerEvent) {
        if (drag?.pointer === event.pointerId) setDrag(null);
    }

    return <>
        <div className="toolbar">
            <select aria-label="Scene" value={scene} onChange={e=>load(e.target.value as Preset)}>
                <option value="eclipse">Eclipse</option><option value="orbit">Orbit</option><option value="empty">Blank canvas</option>
            </select>
            <button aria-label="Reset scene" title="Reset scene" className="icon" onClick={()=>load(scene)}><RotateCcw size={17}/></button>
            <div className="tools">{kinds.map(kind=>{
                const Icon = icons[kind];
                return <button key={kind} onClick={()=>add(kind)} aria-label={"Add "+kind}><Icon size={17}/>{kind}</button>;
            })}</div>
            <button className="primary" onClick={()=>dialog.current?.showModal()}><CodeXml size={18}/>Get JSX</button>
        </div>
        <div className="bench">
            <section className="stage grid" aria-label="Canvas preview">
                <div className="board" style={{aspectRatio:width+"/"+height,maxWidth:width}} ref={frame}
                    onPointerMove={move} onPointerUp={end} onLostPointerCapture={end} onPointerCancel={end}>
                    {zoom>0 && <Canvas>{items.map(item=>shape(item,zoom,start))}</Canvas>}
                    {!items.length && <p className="empty">Add a shape from the toolbar.</p>}
                </div>
                <span className="meter">{width} × {height} px · {items.length} {items.length===1?"layer":"layers"}</span>
            </section>
            <aside>
                <div className="panel-title"><strong>{active ? active.kind+" "+active.id : "Properties"}</strong>
                    {active && <div className="row">
                        <button title="Bring forward" aria-label="Bring forward" disabled={index===items.length-1} onClick={()=>order(1)}><ArrowUp size={17}/></button>
                        <button title="Send backward" aria-label="Send backward" disabled={index===0} onClick={()=>order(-1)}><ArrowDown size={17}/></button>
                        <button title="Delete layer" aria-label="Delete layer" onClick={remove}><Trash2 size={17}/></button>
                    </div>}
                </div>
                {active ? <div className="fields" key={active.id}>
                    {Object.entries(active.props).filter(([name])=>name!=="fill" && name!=="stroke").map(([key,val])=>
                        <label className={typeof val==="string"?"wide":""} key={key}>{labels[key]}
                            <input type={typeof val==="number"?"number":"text"} step="any" value={val}
                                onChange={e=>field(key,typeof val==="number"?Number(e.target.value):e.target.value)}/>
                        </label>)}
                    {(["fill","stroke"] as const).map(key=>key==="fill" && active.kind==="Line" ? null :
                        <div className="paint wide" key={key}>
                            <label><input type="checkbox" checked={key in active.props}
                                disabled={active.kind==="Line" || (key in active.props && !((key==="fill"?"stroke":"fill") in active.props))}
                                onChange={()=>paint(key)}/>{key==="fill"?"Fill":"Stroke"}</label>
                            {active.props[key] && <label className="swatch"><input type="color" aria-label={key+" color"}
                                value={active.props[key]} onChange={e=>field(key,e.target.value)}/>{active.props[key]}</label>}
                        </div>)}
                </div> : <p className="hint">Add a shape to edit its properties.</p>}
                <div className="panel-title"><strong>Layers</strong><span>{items.length}</span></div>
                <div className="layers">{items.slice().reverse().map(item=>{
                    const Icon = icons[item.kind];
                    return <button key={item.id} aria-pressed={selected===item.id} onClick={()=>setSelected(item.id)}>
                        <Icon size={16}/>{item.kind} {item.id}<i style={{background:String(item.props.fill ?? item.props.stroke)}}/>
                    </button>;
                })}</div>
            </aside>
        </div>
        <dialog ref={dialog} aria-labelledby="export-title">
            <div className="panel-title"><strong id="export-title">Scene.tsx</strong>
            <button className="icon" aria-label="Close" onClick={()=>dialog.current?.close()}><X size={18}/></button></div>
            <pre>{code}</pre>
            <div className="dialog-actions">
                <a className="secondary" download="Scene.tsx" href={"data:text/plain;charset=utf-8,"+encodeURIComponent(code)}>Download .tsx</a>
                <button className="primary" onClick={e=>void copy(code,e.currentTarget.querySelector("span")!)}>
                    <Copy size={16}/><span aria-live="polite">Copy JSX</span>
                </button>
            </div>
        </dialog>
    </>;
}

createRoot(document.getElementById("editor")!).render(<Editor/>);
