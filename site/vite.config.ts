import {defineConfig} from "vite";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import pkg from "../package.json" with {type:"json"};
const {version} = pkg;

const root = import.meta.dirname;
const page = (path: string) => resolve(root, path);
const url = "https://goldenfishe.github.io/react-canva/";

export default defineConfig({
    root,
    base: "/react-canva/",
    resolve: {alias: {"react-canva": page("../src/index.ts")}},
    plugins: [{
        name: "project-pages",
        transformIndexHtml: {
            order: "pre",
            handler(html, {filename}) {
                const api = filename.endsWith("api/index.html");
                const demo = filename.endsWith("demo/index.html");
                const title = api ? "React canvas API reference — Interactive examples | react-canva" : demo ? "React canvas playground — Edit and export JSX | react-canva" : "react-canva — Interactive HTML canvas graphics for React";
                const description = api ? "Try React canvas components, SVG paths, images, transforms, groups and dragging with live TypeScript examples." : demo
                    ? "Build an interactive React canvas scene. Add shapes and text, drag layers, adjust colors and copy the JSX into your app."
                    : "Draw shapes, text and animations on HTML canvas with React and TypeScript. Try the interactive JSX playground and explore the component API.";
                const path = api ? url + "api/" : demo ? url + "demo/" : url;
                const nav = readFileSync(page("header.html"), "utf8");
                return html.replace("<!--head-->", readFileSync(page("head.html"), "utf8"))
                    .replace("<!--navigation-->", nav)
                    .replaceAll("__TITLE__", title).replaceAll("__DESCRIPTION__", description)
                    .replaceAll("__CANONICAL__", path).replaceAll("__VERSION__", version)
                    .replaceAll(api ? "__API__" : demo ? "__DEMO__" : "__HOME__", 'aria-current="page"')
                    .replaceAll(/__DEMO__|__HOME__|__API__/g, "");
            },
        },
        generateBundle() {
            const notices = ["react", "react-dom", "scheduler", "@fontsource-variable/manrope"].map(
                name => name + "\n\n" + readFileSync(page("../node_modules/" + name + "/LICENSE"), "utf8"));
            this.emitFile({type:"asset", fileName:"notices.txt", source:notices.join("\n\n").replace(/[ \t]+$/gm, "")});
        },
    }],
    build: {
        outDir: page("../docs"),
        emptyOutDir: true,
        rolldownOptions: {input: {home: page("index.html"), demo: page("demo/index.html"), api: page("api/index.html")}},
    },
});
