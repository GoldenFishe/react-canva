import {createRoot} from "react-dom/client";
import {flushSync} from "react-dom";
import {Canvas,Rect} from "react-canva";
import {Stage,Layer,Rect as KRect} from "react-konva";
import Konva from "konva";
import {StaticCanvas,Rect as FRect} from "fabric";
import {Application,Sprite,Texture} from "pixi.js";

const width = 800, height = 480;
const host = document.querySelector("main");
const colors = ["#6050ff","#ff5533","#126d81","#b63ca4"];
const dimensions = {width,height};

window.runScene = async (engine,n,duration) => {
    const size = n === 1000 ? 12 : 64;
    const boxes = Array.from({length:n},(_,i)=>({
        x: 50+i*137%630, y: 45+i*97%320, color:colors[i%4], dx:0, dy:0,
    }));
    window.reference={boxes,size};
    const update = (t) => {
        for (let i=0;i<n;i++) {
            boxes[i].dx = Math.round(44*Math.sin(t+i*.17));
            boxes[i].dy = Math.round(35*Math.cos(t*1.25+i*.31));
        }
    };
    let draw,frames=0,start,started=false,done;
    const finished = new Promise(resolve=>{done=resolve;});
    function advance(time) {
        if(!done) return;
        const ms=time-start;
        if (!started && ms>=1500) {performance.mark("sampleStart");started=true;}
        if (ms>=duration+1500 && done) {performance.mark("sampleEnd");done();done=null;}
        update(ms*.002);
        if(started && done) frames++;
    }

    if(engine==="react-canva") {
        const root=createRoot(host);
        start=performance.now();
        flushSync(()=>root.render(<Canvas>{boxes.map((box,i)=>{
            const offset={x:0,y:0};
            return <Rect key={i} x={box.x} y={box.y} width={size} height={size} fill={box.color}
                offsetAt={time=>{
                    if(i===0) advance(time);
                    offset.x=box.dx; offset.y=box.dy;
                    return offset;
                }}/>;
        })}</Canvas>));
    } else if(engine==="react-konva") {
        Konva.autoDrawEnabled=false;
        const nodes=[];
        let layer;
        const root=createRoot(host);
        flushSync(()=>root.render(<Stage {...dimensions}><Layer listening={false} ref={el=>{layer=el;}}>
            {boxes.map((box,i)=><KRect key={i} ref={el=>{nodes[i]=el;}} width={size} height={size}
                fill={box.color} perfectDrawEnabled={false}/>)}
        </Layer></Stage>));
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if(!layer || nodes.length!==n)throw Error("Konva did not mount");
        draw=()=>{
            for(let i=0;i<n;i++){
                const b=boxes[i];
                nodes[i].x(b.x+b.dx);
                nodes[i].y(b.y+b.dy);
            }
            layer.draw();
        };
    } else if(engine==="fabric") {
        const canvas=new StaticCanvas(host.appendChild(document.createElement("canvas")),
            {...dimensions,renderOnAddRemove:false,enableRetinaScaling:false,skipOffscreen:false});
        const nodes=boxes.map(b=>new FRect({width:size,height:size,originX:"left",originY:"top",
            fill:b.color,strokeWidth:0,objectCaching:false}));
        canvas.add(...nodes);
        draw=()=>{
            for(let i=0;i<n;i++){
                const b=boxes[i];
                nodes[i].left=b.x+b.dx;
                nodes[i].top=b.y+b.dy;
            }
            canvas.renderAll();
        };
    } else if(engine==="pixi") {
        const app=new Application();
        await app.init({...dimensions,preference:"webgl",resolution:1,autoStart:false,backgroundAlpha:0});
        host.append(app.canvas);
        const nodes=boxes.map(b=>{
            const sprite=new Sprite(Texture.WHITE);
            sprite.tint=b.color;
            sprite.width=sprite.height=size;
            app.stage.addChild(sprite);
            return sprite;
        });
        draw=()=>{
            for(let i=0;i<n;i++){
                const b=boxes[i];
                nodes[i].position.set(b.x+b.dx,b.y+b.dy);
            }
            app.render();
        };
    } else throw Error(engine);
    if(draw){
        start=performance.now();
        function tick(time){
            advance(time);
            draw();
            if(done)requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
    }
    await finished;
    await new Promise(resolve=>setTimeout(resolve,200));
    return frames;
};
