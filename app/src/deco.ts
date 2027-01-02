/** Trees, palms and lamps on the map: three small shapes, each drawn many times in one call. Lamps are lit when the city's are. */
import type { CustomLayerInterface, Map as GL, CustomRenderMethodInput } from 'maplibre-gl';
import type { Planted } from './green';
type V = [number, number, number]; const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** position, normal, and which colour: 0 leaf, 1 trunk, 2 metal. Metres; z is up */
class Shape { d: number[] = []; tri(a: V, b: V, c: V, k: number, n?: [V, V, V]) { const f = cross(sub(b, a), sub(c, a)), l = Math.hypot(...f) || 1; [a, b, c].forEach((p, i) => { const q = n ? n[i] : f.map(v => v / l) as V; this.d.push(...p, ...q, k); }); } quad(a: V, b: V, c: V, e: V, k: number) { this.tri(a, b, c, k); this.tri(a, c, e, k); }
  post(r0: number, r1: number, z0: number, z1: number, k: number, x0 = 0, x1 = 0, n = 4) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI; this.quad([x0 + Math.cos(a) * r0, Math.sin(a) * r0, z0], [x0 + Math.cos(b) * r0, Math.sin(b) * r0, z0], [x1 + Math.cos(b) * r1, Math.sin(b) * r1, z1], [x1 + Math.cos(a) * r1, Math.sin(a) * r1, z1], k); } }
  blob(r: number, h: number, z: number, n = 7) { const P = (i: number, j: number): V => { const a = j / n * 2 * Math.PI + i * .4, e = [-.95, -.2, .55, 1][i] * Math.PI / 2; return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]; }, at = (p: V): V => [p[0] * r, p[1] * r, z + p[2] * h]; for (let i = 0; i < 3; i++) for (let j = 0; j < n; j++) { const a = P(i, j), b = P(i, j + 1), c = P(i + 1, j + 1), e = P(i + 1, j); this.tri(at(a), at(b), at(c), 0, [a, b, c]); if (i < 2) this.tri(at(a), at(c), at(e), 0, [a, c, e]); } } }
function tree() { const s = new Shape(); s.post(.32, .24, 0, 2.6, 1); s.blob(2.9, 2.7, 4.6); return s; }
function palm() { const s = new Shape(); s.post(.34, .24, 0, 7.4, 1, 0, .35, 5); for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * Math.PI + .2, up = i % 2 ? .9 : .35, c = Math.cos(a), q = Math.sin(a), P = (r: number, w: number, z: number): V => [.35 + c * r - q * w, q * r + c * w, 7.3 + z]; for (const v of [1, -1]) { const A = P(.1, 0, 0), B = P(1.7, .42 * v, up), C = P(1.7, 0, up + .2), D = P(3.3, 0, up - 1.5); if (v > 0) { s.tri(A, B, C, 0); s.tri(C, B, D, 0); } else { s.tri(A, C, B, 0); s.tri(C, D, B, 0); } } } return s; }
function pole() { const s = new Shape(); s.post(.13, .09, 0, 7.6, 2); s.quad([0, -.09, 7.5], [1.5, -.09, 7.75], [1.5, .09, 7.75], [0, .09, 7.5], 2); s.quad([1, -.22, 7.7], [1.9, -.22, 7.8], [1.9, .22, 7.8], [1, .22, 7.7], 3); return s; }
const VS = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in float k;layout(location=3) in vec4 i;uniform mat4 m;uniform float u,g;uniform vec3 sun;uniform vec3 C[6];uniform vec2 N;out vec3 c;
void main(){float a=i.w*6.2832,s=sin(a),q=cos(a);mat2 r=mat2(q,s,-s,q);float z=i.z*g;vec3 w=vec3(r*p.xy,p.z)*z;vec3 o=vec3(r*n.xy,n.z);gl_Position=m*vec4(i.xy+w.xy*u,w.z,1.0);
vec3 b=k<0.5?mix(C[0],C[1],fract(i.w*7.13)):k<1.5?C[2]:k<2.5?C[3]:mix(C[3],C[4],N.x);float l=0.62+0.38*clamp(dot(normalize(o),sun)*1.15+0.1,-1.0,1.0);if(k<0.5)l*=0.80+0.20*clamp(p.z/6.0,0.0,1.0);if(k>2.5&&N.x>0.0)l=1.0;c=b*l+C[5]*N.x*(k<1.5?0.34*fract(i.w*3.7)*(1.0-clamp(w.z/9.0,0.0,1.0)):0.0);}`;
const FS = `#version 300 es
precision mediump float;in vec3 c;out vec4 f;void main(){f=vec4(c,1.0);}`;
/** light: a pool on the ground, and a small bright head that always faces us */
const VL = `#version 300 es
layout(location=0) in vec2 q;layout(location=3) in vec4 i;uniform mat4 m;uniform float u,g,head;uniform vec2 px;out vec2 v;out float e;void main(){v=q;e=0.72+0.28*fract(i.w*9.7);float a=i.w*6.2832;
if(head<0.5)gl_Position=m*vec4(i.xy+q*u*(15.0*i.z),0.12,1.0);else{vec2 o=vec2(cos(a),sin(a))*1.45*i.z*g;gl_Position=m*vec4(i.xy+o*u,7.7*i.z*g,1.0);float w=gl_Position.w;gl_Position.xy+=q*max(px*head,px*0.10*head)*w;}}`;
const FL = `#version 300 es
precision highp float;in vec2 v;in float e;uniform vec3 col;uniform float a,head;out vec4 f;void main(){float d=dot(v,v);if(d>=1.0)discard;float s=1.0-sqrt(d);float l=head<0.5?s*s*(3.0-2.0*s)*0.55:pow(s,3.2)*0.95+smoothstep(0.80,0.93,s);f=vec4(col*l*a*e,0.0);}`;
interface Tile { x: number; y: number; n: [number, number, number]; vao: WebGLVertexArrayObject[]; buf: WebGLBuffer[]; near: number }
export class Deco implements CustomLayerInterface {
  id = 'deco'; type = 'custom' as const; renderingMode = '3d' as const;
  /** 0 day .. 1 night */ lamp = 0; colors = new Float32Array(18);
  private map!: GL; private gl!: WebGL2RenderingContext; private tiles = new Map<string, Tile>(); private mesh: { b: WebGLBuffer; n: number }[] = []; private quad!: WebGLBuffer; private ps!: WebGLProgram; private pl!: WebGLProgram; private L: Record<string, WebGLUniformLocation | null> = {}; private asked = new Set<string>(); private last = 0; private t = 0; private at = [0, 0, 0];
  constructor(private ask: (x: number, y: number) => Promise<Planted | null>) {}
  onAdd(map: GL, gl: WebGL2RenderingContext) {
    this.map = map; this.gl = gl; const prog = (v: string, f: string) => { const p = gl.createProgram()!; for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const h = gl.createShader(t)!; gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) console.warn('deco', gl.getProgramInfoLog(p)); return p; };
    this.ps = prog(VS, FS); this.pl = prog(VL, FL); this.L = {}; for (const [p, k, l] of [[this.ps, 's', ['m', 'u', 'g', 'sun', 'C', 'N']], [this.pl, 'l', ['m', 'u', 'g', 'head', 'px', 'col', 'a']]] as const) for (const n of l) this.L[k + n] = gl.getUniformLocation(p, n);
    const buf = (a: Float32Array) => { const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a as any, gl.STATIC_DRAW); return b; };
    this.mesh = [tree(), palm(), pole()].map(s => ({ b: buf(new Float32Array(s.d)), n: s.d.length / 7 })); this.quad = buf(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1])); gl.bindBuffer(gl.ARRAY_BUFFER, null); this.tiles.clear(); this.asked.clear(); map.on('move', this.soon); this.soon();
  }
  onRemove() { this.map?.off('move', this.soon); clearTimeout(this.t); for (const k of [...this.tiles.keys()]) this.free(k); this.asked.clear(); }
  private free(k: string) { const t = this.tiles.get(k); if (!t) return; t.vao.forEach(v => this.gl.deleteVertexArray(v)); t.buf.forEach(b => this.gl.deleteBuffer(b)); this.tiles.delete(k); }
  /** at most once a second, and only after we have really moved */
  private soon = () => { if (!this.t) this.t = window.setTimeout(() => { this.t = 0; this.fetch(); }, Math.max(60, 900 - (performance.now() - this.last))); };
  private fetch() {
    this.last = performance.now(); const z = this.map.getZoom(); if (z < 14.7) return; const c = this.map.getCenter(), n = 16384, b = this.map.getBearing() * Math.PI / 180, ahead = Math.sin(this.map.getPitch() * Math.PI / 180) * 700 / 2 ** (z - 15.5), k = 1 / (40075016.7 * Math.cos(c.lat * Math.PI / 180)) * n;
    const x = (c.lng + 180) / 360 * n + Math.sin(b) * ahead * k, y = (1 - Math.asinh(Math.tan(c.lat * Math.PI / 180)) / Math.PI) / 2 * n - Math.cos(b) * ahead * k; if (Math.hypot(x - this.at[0], y - this.at[1]) < .05 && Math.abs(z - this.at[2]) < .4) return; this.at = [x, y, z];
    const R = Math.min(.85, .55 * 2 ** (16 - z)), want = new Map<string, [number, number, number]>(); for (let i = Math.floor(x - R); i <= Math.floor(x + R); i++) for (let j = Math.floor(y - R); j <= Math.floor(y + R); j++) want.set(i + ',' + j, [i, j, Math.hypot(Math.max(i - x, 0, x - i - 1), Math.max(j - y, 0, y - j - 1))]);
    for (const [q, [i, j, d]] of [...want].sort((a, e) => a[1][2] - e[1][2])) { const h = this.tiles.get(q); if (h) { h.near = d; continue; } if (this.asked.has(q)) continue; this.asked.add(q); this.ask(i, j).then(p => { if (p && this.gl && !this.gl.isContextLost()) { this.add(q, i, j, p, d); this.map.triggerRepaint(); } else setTimeout(() => this.asked.delete(q), 20000); }).catch(() => { setTimeout(() => this.asked.delete(q), 20000); }); }
    if (this.tiles.size > 12) for (const [q, t] of [...this.tiles].filter(e => !want.has(e[0])).sort((a, e) => Math.hypot(e[1].x - x, e[1].y - y) - Math.hypot(a[1].x - x, a[1].y - y)).slice(0, this.tiles.size - 12)) { void t; this.free(q); this.asked.delete(q); }
  }
  private add(k: string, x: number, y: number, p: Planted, near: number) {
    const gl = this.gl, vao: WebGLVertexArrayObject[] = [], buf: WebGLBuffer[] = [], inst = [p.trees, p.palms, p.lamps].map(a => { const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a as any, gl.STATIC_DRAW); buf.push(b); return b; });
    for (let i = 0; i < 4; i++) { const v = gl.createVertexArray()!; gl.bindVertexArray(v); if (i < 3) { gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh[i].b); for (const [l, n, o] of [[0, 3, 0], [1, 3, 12], [2, 1, 24]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, o); } } else { gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0); } gl.bindBuffer(gl.ARRAY_BUFFER, inst[Math.min(i, 2)]); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(3, 1); vao.push(v); }
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); this.free(k); this.tiles.set(k, { x, y, n: [p.trees.length / 4, p.palms.length / 4, p.lamps.length / 4], vao, buf, near });
  }
  render(_: WebGLRenderingContext | WebGL2RenderingContext, o: CustomRenderMethodInput) {
    const gl = this.gl, z = this.map.getZoom(); if (z < 14.8 || !this.tiles.size) return; const M = o.defaultProjectionData.mainMatrix as unknown as ArrayLike<number>, g = Math.min(1, Math.max(.02, (z - 14.8) / .7)), c = gl.canvas as HTMLCanvasElement, sun = [-.45, -.35, .82], mats: [Tile, Float32Array, number][] = [];
    for (const t of this.tiles.values()) { const s = 1 / 16384, k = s / 4096, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (t.y + .5) * s))), mz = 1 / (40075016.7 * Math.cos(lat)), X = t.x * s, Y = t.y * s, m = new Float32Array(16); for (let r = 0; r < 4; r++) { m[r] = M[r] * k; m[4 + r] = M[4 + r] * k; m[8 + r] = M[8 + r] * mz; m[12 + r] = M[r] * X + M[4 + r] * Y + M[12 + r]; }
      // outside the picture? the tile's corners tell
      let out = [0, 0, 0, 0]; for (let q = 0; q < 8; q++) { const a = q & 1 ? 4096 : 0, b = q & 2 ? 4096 : 0, h = q & 4 ? 12 : 0, w = m[3] * a + m[7] * b + m[11] * h + m[15], x = m[0] * a + m[4] * b + m[8] * h + m[12], y = m[1] * a + m[5] * b + m[9] * h + m[13]; if (x < -w) out[0]++; if (x > w) out[1]++; if (y < -w) out[2]++; if (y > w) out[3]++; } if (out.some(v => v === 8)) continue; mats.push([t, m, 1 / (k / mz)]); }
    if (!mats.length) return; gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
    if (this.lamp > 0) { // pools of light lie under everything that stands
      gl.useProgram(this.pl); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(this.L.lg, g); gl.uniform3f(this.L.lcol, 1, .76, .44); gl.uniform1f(this.L.la, this.lamp * .8 * Math.min(1, (z - 14.8) / .8)); gl.uniform1f(this.L.lhead, 0); gl.uniform2f(this.L.lpx, 0, 0);
      for (const [t, m, u] of mats) if (t.n[2]) { gl.uniformMatrix4fv(this.L.lm, false, m); gl.uniform1f(this.L.lu, u); gl.bindVertexArray(t.vao[3]); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, t.n[2]); }
    }
    gl.useProgram(this.ps); gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1f(this.L.sg, g); gl.uniform3fv(this.L.ssun, sun); gl.uniform3fv(this.L.sC, this.colors); gl.uniform2f(this.L.sN, this.lamp, 0);
    for (const [t, m, u] of mats) { gl.uniformMatrix4fv(this.L.sm, false, m); gl.uniform1f(this.L.su, u); for (let i = 0; i < 3; i++) if (t.n[i] && (i < 2 || z > 16.2)) { gl.bindVertexArray(t.vao[i]); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.mesh[i].n, t.n[i]); } }
    if (this.lamp > 0) { const d = window.devicePixelRatio || 1, s = Math.min(24, Math.max(5, 5.5 * 2 ** (z - 15.6))) * (c.width / Math.max(1, c.clientWidth)) / d * d; gl.useProgram(this.pl); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(this.L.lg, g); gl.uniform3f(this.L.lcol, 1, .86, .62); gl.uniform1f(this.L.la, this.lamp); gl.uniform1f(this.L.lhead, s); gl.uniform2f(this.L.lpx, 1 / c.width, 1 / c.height); for (const [t, m, u] of mats) if (t.n[2]) { gl.uniformMatrix4fv(this.L.lm, false, m); gl.uniform1f(this.L.lu, u); gl.bindVertexArray(t.vao[3]); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, t.n[2]); } }
    gl.bindVertexArray(null); gl.depthMask(true);
  }
  /** what is really drawn, for tests */
  get count() { const n = [0, 0, 0]; for (const t of this.tiles.values()) t.n.forEach((v, i) => n[i] += v); return { tiles: this.tiles.size, trees: n[0], palms: n[1], lamps: n[2] }; }
}
