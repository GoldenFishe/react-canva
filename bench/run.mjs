import {build,preview} from "vite";
import {chromium} from "playwright";
import {writeFileSync} from "node:fs";
import {resolve} from "node:path";
import assert from "node:assert/strict";

const root=import.meta.dirname;
const config={configFile:false,root,base:"/",resolve:{
    alias:{"react-canva":resolve(root,"../dist/index.js")},dedupe:["react","react-dom"]
},build:{outDir:".out",emptyOutDir:true},logLevel:"error"};
await build(config);
const server=await preview({...config,preview:{host:"127.0.0.1",port:4386,strictPort:true}});
const browser=await chromium.launch({channel:"chrome",headless:false});
const rows=[];
const engines=["react-canva","react-konva","fabric","pixi"];
const rounds=Number(process.env.ROUNDS ?? 4);
const duration=Number(process.env.DURATION ?? 4000);
try {
    const page=await browser.newPage({viewport:{width:900,height:580},deviceScaleFactor:1});
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
    page.setDefaultTimeout(15000);
    for(let round=0;round<rounds;round++)for(const count of [1000,4000]){
        for(let i=0;i<engines.length;i++){
            const engine=engines[(i+round)%engines.length];
            await page.goto("http://127.0.0.1:4386/");
            await page.waitForFunction(()=>typeof window.runScene==="function");
            const client=await page.context().newCDPSession(page);
            const complete=new Promise(done=>client.once("Tracing.tracingComplete",done));
            await client.send("Tracing.start",{categories:"benchmark,blink.user_timing",transferMode:"ReturnAsStream"});
            const frames=await page.evaluate(([e,n,d])=>window.runScene(e,n,d),[engine,count,duration]);
            await client.send("Tracing.end");
            const {stream:handle,dataLossOccurred}=await complete;
            assert.ok(!dataLossOccurred);
            let body="";
            for(;;){
                const {data,eof}=await client.send("IO.read",{handle});
                body+=data;
                if(eof)break;
            }
            await client.send("IO.close",{handle});
            await client.detach();
            const events=JSON.parse(body).traceEvents;
            const a=events.find(e=>e.name==="sampleStart");
            const b=events.find(e=>e.name==="sampleEnd");
            const times=[...new Set(events.filter(e=>e.pid===a.pid && e.name==="SwapEndToPresentationCompositorFrame" &&
                e.ph==="e" && e.ts>=a.ts && e.ts<b.ts).map(e=>e.ts))].sort((x,y)=>x-y);
            assert.ok(times.length>1 && frames>1);
            const diffs=times.slice(1).map((t,j)=>(t-times[j])/1000).sort((x,y)=>x-y);
            const image=await page.screenshot({clip:{x:0,y:0,width:800,height:480}});
            const mismatch=await page.evaluate(async png=>{
                const img=new Image();
                img.src="data:image/png;base64,"+png;
                await img.decode();
                const ctx=document.createElement("canvas").getContext("2d");
                ctx.canvas.width=800;ctx.canvas.height=480;
                ctx.drawImage(img,0,0);
                const actual=ctx.getImageData(0,0,800,480).data;
                ctx.fillStyle="white";ctx.fillRect(0,0,800,480);
                for (const b of window.reference.boxes) {
                    ctx.fillStyle=b.color;
                    ctx.fillRect(b.x+b.dx,b.y+b.dy,window.reference.size,window.reference.size);
                }
                const expected=ctx.getImageData(0,0,800,480).data;
                let count=0;
                for(let i=0;i<actual.length;i+=4) {
                    if(actual[i]!==expected[i]||actual[i+1]!==expected[i+1]||actual[i+2]!==expected[i+2])count++;
                }
                return count;
            },image.toString("base64"));
            assert.deepEqual(errors,[]);
            assert.equal(mismatch,0,engine+" reference mismatch");
            const seconds=(b.ts-a.ts)/1e6;
            rows.push({engine,count,round:round+1,seconds,frames,presented:times.length,
                fps:+(times.length/seconds).toFixed(2),p95:diffs[Math.ceil(diffs.length*.95)-1],
                late:diffs.filter(v=>v>1000/60).length,intervals:diffs.length,mismatch,chrome:browser.version()});
            console.log(engine,count,round+1,rows.at(-1).fps);
            writeFileSync(resolve(root,".out/results.csv"),[Object.keys(rows[0]),...rows.map(r=>Object.values(r))].join("\n")+"\n");
        }
    }
} finally {await browser.close();await server.close()}
