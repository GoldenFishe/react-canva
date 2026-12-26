import {preview} from "vite";
export const base = "http://127.0.0.1:4381/react-canva/";
export function startSite(){
    return preview({configFile:"site/vite.config.ts",preview:{host:"127.0.0.1",port:4381,strictPort:true,open:false}});
}
