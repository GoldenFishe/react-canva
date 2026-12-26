import {spawn} from "node:child_process";
import {setTimeout as sleep} from "node:timers/promises";
import assert from "node:assert/strict";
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
    const check=async expression=>{
        for(let n=0;n<60;n++){
            if(await js("return !!("+expression+")"))return;
            await sleep(100);
        }
        throw Error("Safari did not satisfy "+expression);
    };
    for(const route of ["","demo/","api/"]){
        await command(session+"/url",{url:base+route});
        await check("document.querySelector('canvas')?.width>0");
        await check("Array.from(document.querySelectorAll('canvas')).some(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v>0))");
        if(route==="demo/"){
            await js("document.querySelector('[aria-label=\"Add Text\"]').click()");
            await check("document.querySelector('.fields input[type=text]')");
            await js("document.querySelector('.toolbar .primary').click()");
            await check("document.querySelector('dialog[open] pre').textContent.includes('<Text')");
        }else if(route==="api/"){
            for(const name of ["Path","Group","Image","useDrag"]){
                await js("document.querySelector('[data-name="+name+"]').click()");
                await check("document.querySelector('#example').textContent.includes('"+name+"')");
                await check("document.querySelector('#preview canvas')?.getContext('2d').getImageData(0,0,200,170).data.some(v=>v>0)");
            }
        }else{
            await js("document.querySelector('[aria-label=\"Next artwork\"]').click()");
            await check("document.querySelector('.transport strong').textContent==='Bloom'");
        }
        assert.ok((await js("return navigator.userAgent")).includes("Safari"));
        console.log(route||"/","passed");
    }
} finally {
    try{if(session)await command(session,undefined,"DELETE");}
    finally{driver.kill();await site.close();}
}
