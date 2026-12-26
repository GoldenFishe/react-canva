import assert from "node:assert/strict";
import {chromium, webkit, devices} from "playwright";
import {base,startSite} from "./site-server.mjs";
const server = await startSite();
try {
    for(const [engine,device] of [[chromium,"Pixel 7"],[webkit,"iPhone 15"]]){
        assert.ok(devices[device]?.hasTouch,device);
        const browser = await engine.launch();
        try {
            const page = await browser.newPage({...devices[device],reducedMotion:"reduce"});
            const errors=[];
            page.on("pageerror",e=>errors.push(e.message));
            page.setDefaultTimeout(10000);
            await page.addInitScript(()=>{
                window.touchCount=0;
                document.addEventListener("touchstart",e=>{if(e.isTrusted)window.touchCount++;},{passive:true,capture:true});
            });
            for(const path of ["","demo/","api/"]){
                await page.goto(base+path);
                await page.locator("canvas").first().waitFor();
                await page.evaluate(()=>document.fonts.ready);
                assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),device+path);
                console.log(device,path,await page.evaluate(()=>[devicePixelRatio,navigator.maxTouchPoints]));
                assert.equal(await page.evaluate(()=>devicePixelRatio),devices[device].deviceScaleFactor);
                if(!path){
                    await page.getByLabel("Next artwork").tap();
                    await page.getByText("Bloom",{exact:true}).waitFor();
                    assert.ok(await page.evaluate(()=>window.touchCount>0));
                }else if(path==="demo/"){
                    await page.getByLabel("Add Text").tap();
                    await page.getByLabel("Content",{exact:true}).fill("Touch");
                    await page.getByText("Get JSX").tap();
                    assert.match(await page.locator("dialog pre").textContent(),/Touch/);
                    await page.getByLabel("Close",{exact:true}).tap();
                }else{
                    await page.getByRole("button",{name:"Path",exact:true}).tap();
                    await page.locator("#example").getByText(/<Path/).waitFor();
                    await page.getByRole("button",{name:"useDrag",exact:true}).tap();
                    const canvas=page.locator("#preview canvas");
                    await canvas.scrollIntoViewIfNeeded();
                    const box=await canvas.boundingBox();
                    if(engine===chromium){
                        const client=await page.context().newCDPSession(page);
                        for(const [type,dx] of [["touchStart",0],["touchMove",50],["touchEnd",0]]){
                            await client.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[
                                {x:box.x+box.width/2+dx,y:box.y+box.height/2}]});
                        }
                        await page.waitForFunction(()=>Number(document.querySelector("#preview").dataset.x)>20);
                    }
                    await page.getByRole("button",{name:"Reset",exact:true}).tap();
                }
            }
            assert.deepEqual(errors,[]);
            console.log(device,engine.name(),browser.version(),"passed");
        } finally {await browser.close();}
    }
} finally {await server.close();}
