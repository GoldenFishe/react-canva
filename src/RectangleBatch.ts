import type {Shape} from "./Shape";

const vertex = `#version 300 es
layout(location=0) in vec4 edges;
layout(location=1) in vec4 rgba;
uniform vec2 size;
flat out vec4 color;
void main() {
    vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    vec2 p = mix(edges.xy, edges.zw, corner) / size;
    gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
    color = vec4(rgba.rgb * rgba.a, rgba.a);
}`;

const fragment = `#version 300 es
precision highp float;
flat in vec4 color;
out vec4 outputColor;
void main() { outputColor = color; }`;

function setup(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
        antialias: false, premultipliedAlpha: true, depth: false,
        failIfMajorPerformanceCaveat: true,
    });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [stage, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
        const shader = gl.createShader(stage);
        if (!shader) return null;
        gl.shaderSource(shader, code);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return null;
    }
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DITHER);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 20, 16);
    for (const index of [0, 1]) {
        gl.enableVertexAttribArray(index);
        gl.vertexAttribDivisor(index, 1);
    }
    const size = gl.getUniformLocation(program, "size");
    if (!size || !matchesCanvas(gl, size)) {
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        return null;
    }
    return {gl, size};
}

// GPU and Canvas 2D backends can round premultiplied colors differently.
// Compare several blend depths once, before enabling the accelerated path.
function matchesCanvas(gl: WebGL2RenderingContext, size: WebGLUniformLocation) {
    const count = 32;
    const probe = document.createElement("canvas");
    probe.width = gl.canvas.width = count;
    probe.height = gl.canvas.height = 2;
    const ctx = probe.getContext("2d");
    if (!ctx) return false;
    const data = new Float32Array(count*5);
    const bytes = new Uint8Array(data.buffer);
    for (let i=0;i<count;i++) {
        const rgba = [(i*73+50)%256,(i*29+75)%256,(i*57+21)%256,40+i%8*11];
        data.set([i,0,count,1],i*5);
        bytes.set(rgba,i*20+16);
        ctx.fillStyle = "#" + rgba.map(v=>v.toString(16).padStart(2,"0")).join("");
        ctx.fillRect(i,1,count-i,1);
    }
    gl.viewport(0,0,count,2);
    gl.uniform2f(size,count,2);
    gl.bufferData(gl.ARRAY_BUFFER,bytes,gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,count);
    ctx.drawImage(gl.canvas,0,0);
    const pixels = ctx.getImageData(0,0,count,2).data;
    return pixels.subarray(0,count*4).every((v,i)=>v===pixels[i+count*4]);
}

// A single ordered instanced draw for pixel-aligned fills. Fractional edges
// must retain Canvas 2D antialiasing. Never flatten a run over an existing layer.
export class RectangleBatch {
    private device?: ReturnType<typeof setup>;
    private coords = new Float32Array(0);
    private bytes = new Uint8Array(0);
    private colors = new Map<string, number>();

    dispose() {
        this.device?.gl.getExtension("WEBGL_lose_context")?.loseContext();
        this.device = undefined;
    }

    paint(ctx: CanvasRenderingContext2D, shapes: Shape[], sx: number, sy: number) {
        // Avoid allocating a second surface for small runs.
        if (shapes.length < 1024 || this.device === null) return false;
        if (this.coords.length < shapes.length * 5) {
            this.coords = new Float32Array(shapes.length * 5);
            this.bytes = new Uint8Array(this.coords.buffer);
        }
        const data = this.coords;
        const bytes = this.bytes;
        this.colors.clear();
        for (let i = 0, k = 0; i < shapes.length; i++, k += 5) {
            const {path, bounds: b, props} = shapes[i];
            const fill = props.fill;
            if (path || !fill) return false;
            const l = b.left * sx, t = b.top * sy, r = b.right * sx, bottom = b.bottom * sy;
            if (!Number.isInteger(l) || !Number.isInteger(t) || !Number.isInteger(r) || !Number.isInteger(bottom)) return false;
            let color = this.colors.get(fill);
            if (color === undefined) {
                if (!/^#[\da-f]{8}$/i.test(fill)) return false;
                color = parseInt(fill.slice(1), 16);
                if ((color & 255) === 255) return false;
                this.colors.set(fill, color);
            }
            data[k] = l;
            data[k + 1] = t;
            data[k + 2] = r;
            data[k + 3] = bottom;
            const offset = k * 4 + 16;
            bytes[offset] = color >>> 24;
            bytes[offset + 1] = color >>> 16;
            bytes[offset + 2] = color >>> 8;
            bytes[offset + 3] = color;
        }
        const {width, height} = ctx.canvas;
        if (this.device === undefined) this.device = setup(document.createElement("canvas"));
        if (!this.device) return false;
        const {gl, size} = this.device;
        if (gl.isContextLost()) return false;
        if (gl.canvas.width !== width || gl.canvas.height !== height) {
            gl.canvas.width = width;
            gl.canvas.height = height;
        }
        if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) return false;
        gl.viewport(0, 0, width, height);
        gl.uniform2f(size, width, height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STREAM_DRAW, 0, shapes.length * 20);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shapes.length);
        if (gl.isContextLost()) return false;
        ctx.drawImage(gl.canvas, 0, 0);
        return true;
    }
}
