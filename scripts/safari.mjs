import {spawn} from "node:child_process";
import {setTimeout as sleep} from "node:timers/promises";
import assert from "node:assert/strict";
import {PNG} from "pngjs";
import {writeFileSync} from "node:fs";
import {base,startSite} from "./site-server.mjs";

if(process.platform!=="darwin")throw Error("Requires Safari on macOS");
const site=await startSite();
const driver=spawn("/usr/bin/safaridriver",["-p","4445"],{stdio:"inherit"});
async function command(path,body,method=body?"POST":"GET"){
    const res=await fetch("http://127.0.0.1:4445"+path,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const {value}=await res.json();
    if(!res.ok || value?.error)throw Error(JSON.stringify(value));
    return value;
}
let session;
try{
    for(let n=0;n<50;n++){
        try{await command("/status");break;}
        catch(error){if(driver.exitCode!==null || n===49)throw error;await sleep(200);}
    }
    const info=await command("/session",{capabilities:{alwaysMatch:{browserName:"safari"}}});
    session="/session/"+info.sessionId;
    console.log("Native Safari",info.capabilities.browserVersion);
    const js=script=>command(session+"/execute/sync",{script,args:[]});
    await command(session+"/url",{url:base+"robots.txt"});
    const probes = await js(`
        return [false,true].map(willReadFrequently=>{
            const c=document.createElement('canvas');
            c.width=128;c.height=96;
            document.body.append(c);
            const g=c.getContext('2d',{willReadFrequently});
            g.fillStyle='red';g.fillRect(0,0,128,96);
            try{return {willReadFrequently,pixel:Array.from(g.getImageData(5,5,1,1).data)};}
            catch(e){return {willReadFrequently,error:e.name+' '+e.message};}
        });
    `);
    console.log("Native HTML canvas controls", JSON.stringify(probes));
    writeFileSync("safari-control.png",Buffer.from(await command(session+"/screenshot"),"base64"));
    async function verifyCanvas(selector) {
        await check("document.querySelector('"+selector+"')?.height>0");
        const rect = await js(`
            const c=document.querySelector('${selector}');
            c.scrollIntoView({block:'center'});
            const r=c.getBoundingClientRect();
            let readback;
            try {readback=c.getContext('2d').getImageData(0,0,1,1).data.length}
            catch(e){readback=e.name+' '+e.message}
            return {x:r.x,y:r.y,w:r.width,h:r.height,vw:innerWidth,vh:innerHeight,
                width:c.width,height:c.height,readback};
        `);
        console.log(selector,rect);
        // Validate pixels that Safari composited into the viewport, independent
        // of in-page canvas readback permissions in a WebDriver session.
        const bytes=Buffer.from(await command(session+"/screenshot"),"base64");
        const png=PNG.sync.read(bytes);
        console.log("viewport capture",png.width,png.height);
        writeFileSync("safari-"+selector.split(" ")[0].slice(1)+".png",bytes);
        const sx=png.width/rect.vw, sy=png.height/rect.vh;
        let ink=0;
        for(let y=Math.max(0,Math.ceil(rect.y*sy));y<Math.min(png.height,(rect.y+rect.h)*sy);y++){
            for(let x=Math.max(0,Math.ceil(rect.x*sx));x<Math.min(png.width,(rect.x+rect.w)*sx);x++){
                const i=(y*png.width+x)*4;
                const r=png.data[i],g=png.data[i+1],b=png.data[i+2];
                if(Math.max(r,g,b)-Math.min(r,g,b)>60)ink++;
            }
        }
        assert.ok(ink>100,selector+" missing colored content: "+ink+" pixels");
    }
    const check=async expression=>{
        for(let n=0;n<60;n++){
            if(await js("return !!("+expression+")"))return;
            await sleep(100);
        }
        throw Error("Safari did not satisfy "+expression);
    };
    for(const route of ["","demo/","api/"]){
        await command(session+"/url",{url:base+route});
        await verifyCanvas(route==="demo/" ? ".board canvas" : route==="api/" ? "#preview canvas" : "#art canvas");
        if(route==="demo/"){
            await js("document.querySelector('[aria-label=\"Add Text\"]').click()");
            await check("document.querySelector('.fields input[type=text]')");
            await js("document.querySelector('.toolbar .primary').click()");
            await check("document.querySelector('dialog[open] pre').textContent.includes('<Text')");
        }else if(route==="api/"){
            for(const name of ["Path","Group","Image","useDrag"]){
                await js("document.querySelector('[data-name="+name+"]').click()");
                await check("document.querySelector('#example').textContent.includes('"+name+"')");
                if(name==="Image"){
                    await check("document.getElementById('preview').dataset.image!=='loading'");
                    assert.equal(await js("return document.getElementById('preview').dataset.image"),"loaded");
                }
                // Switching tabs updates the code before the next canvas frame.
                await check("document.querySelector('#preview canvas').getContext('2d').getImageData(0,0,240,180).data.some(v=>v>0)");
                await verifyCanvas("#preview canvas");
                console.log(name,"passed");
            }
        }else{
            await js("document.querySelector('[aria-label=\"Next artwork\"]').click()");
            await check("document.querySelector('.transport strong').textContent==='Bloom'");
        }
        assert.ok((await js("return navigator.userAgent")).includes("Safari"));
        console.log(route||"/","passed");
    }
    assert.deepEqual(probes[0].pixel,[255,0,0,255]);
} finally {
    try{if(session)await command(session,undefined,"DELETE");}
    finally{driver.kill();await site.close();}
}
