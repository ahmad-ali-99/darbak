/** Windows on every building. The map library draws a house as plain walls; here its own shader learns where each wall runs,
 *  so windows cost no extra shapes and no extra data: coloured glass by day, lit rooms by night.
 *  The library is pinned in package-lock, and the build stops if its text ever changes.
 *  From far away single windows are smaller than a dot: by night fewer, larger lights stand for them, each size melting into the next, so nothing twinkles.
 *  How dark it is arrives in "ambient-occlusion-wall-radius", a setting we do not use otherwise: 0 day .. 1 night, +2 keeps a wall's own colour, 9 = no windows. */
import type { Plugin } from 'vite';
const VERT = 'layout(location=2) in vec2 a_centroid;\nout vec4 v_color;out highp vec3 v_wall;flat out highp vec3 v_seed;';
const SET = 'v_wall=vec3(float(a_normal_ed.w)*0.2496,t>0.0?gradient_height:gradient_base,normal.z==0.0?0.0:1.0);v_seed=vec3(a_centroid,gradient_height);';
const HEAD = `in vec4 v_color;in highp vec3 v_wall;flat in highp vec3 v_seed;uniform highp float u_ao_wall_radius;
highp float hsh(highp vec2 p){highp vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
`;
const BODY = `void main() {fragColor=v_color;highp float N=u_ao_wall_radius;
if (N<8.0) {
float own=step(1.9,N);N-=own*2.0;highp float s1=hsh(v_seed.xy),s2=hsh(v_seed.yx+17.3);vec3 c=v_color.rgb/max(v_color.a,0.001);
vec3 tone=s1<0.32?vec3(1.03,0.975,0.87):s1<0.58?vec3(1.04,1.02,0.98):s1<0.8?vec3(0.92,0.95,0.97):vec3(1.05,0.92,0.84);c*=mix(tone,vec3(1.0),max(own,N*0.55));
if (v_wall.z<0.5) {
c*=mix(1.0,0.84+0.16*smoothstep(0.0,3.0,v_wall.y),1.0-N*0.5);
highp float H=v_seed.z,fl=H/max(1.0,floor(H/3.1+0.35)),cw=2.6+1.5*s2;highp vec2 g=vec2(v_wall.x/cw,v_wall.y/fl),id=floor(g+0.0001),q=g-id,w=fwidth(g);
float near=1.0-smoothstep(0.30,0.66,max(w.x,w.y)),hx=s2>0.68?0.37:0.25,hy=0.26;vec2 a=vec2(w)*0.7+0.004;
float m=smoothstep(hx+a.x,hx-a.x,abs(q.x-0.5))*smoothstep(hy+a.y,hy-a.y,abs(q.y-0.53)),edge=smoothstep(hx+0.07+a.x,hx+0.07-a.x,abs(q.x-0.5))*smoothstep(hy+0.06+a.y,hy+0.06-a.y,abs(q.y-0.53));
highp float r=hsh(id+v_seed.xy*0.37),r2=hsh(id.yx*1.7+v_seed.yx*0.53+5.1);float lum=clamp(dot(c,vec3(0.3,0.59,0.11)),0.15,1.0);
vec3 glass=s2<0.24?vec3(0.27,0.50,0.66):s2<0.44?vec3(0.22,0.55,0.55):s2<0.60?vec3(0.46,0.47,0.70):s2<0.76?vec3(0.66,0.47,0.27):s2<0.88?vec3(0.33,0.57,0.42):vec3(0.70,0.38,0.34);
vec3 day=glass*(0.78+0.44*r)*(0.45+0.62*lum)+0.10*(q.y-0.45);day=mix(day,vec3(0.93,0.90,0.82)*lum*1.08,step(0.88,r2)*0.75);
float lit=step(r,0.30+0.26*s1);vec3 lamp=r2<0.46?vec3(1.0,0.79,0.45):r2<0.74?vec3(1.0,0.90,0.68):r2<0.90?vec3(0.80,0.91,1.0):vec3(0.52,0.78,1.0);vec3 room=mix(c*0.55+vec3(0.0,0.012,0.03),lamp*(0.74+0.26*r2),lit);
float shop=step(id.y,0.5)*step(s2,0.20)*step(3.0,H);float sm=smoothstep(0.45+a.x,0.45-a.x,abs(q.x-0.5))*smoothstep(0.33+a.y,0.33-a.y,abs(q.y-0.42));vec3 sign=r<0.3?vec3(1.0,0.96,0.88):r<0.55?vec3(0.36,0.90,0.90):r<0.8?vec3(1.0,0.72,0.32):vec3(1.0,0.52,0.56);
room=mix(room,sign*0.96,shop);m=mix(m,sm,shop*N);
vec3 walls=mix(c*1.07,c*1.12,N);vec3 close=mix(mix(c,walls,edge),mix(day,room,N),m);
vec3 far=mix(mix(c,glass*(0.45+0.62*lum),0.24),c+vec3(1.0,0.80,0.50)*(0.05+0.07*s1),N);
if (N>0.0&&near<1.0) {highp float e=log2(max(w.x,w.y)*9.0),k0=exp2(max(0.0,floor(e)));float f=e>0.0?fract(e):0.0;
for(int i=0;i<2;i++){highp float k=i==0?k0:k0*2.0,row=H/max(1.0,floor(H/(3.1*k)+0.35));highp vec2 u=vec2(v_wall.x/(cw*k),v_wall.y/row),n=floor(u+0.0001);vec2 o=u-n,b=vec2(w.x/k,w.y*fl/row)*0.8;
highp float h=hsh(n+v_seed.xy*0.61+k);float dot_=smoothstep(0.27+b.x,0.27-b.x,abs(o.x-0.5))*smoothstep(0.24+b.y,0.24-b.y,abs(o.y-0.52))*step(h,0.20+0.24*s1);
far=mix(far,h<0.13?vec3(1.0,0.80,0.47):h<0.28?vec3(1.0,0.91,0.70):vec3(0.72,0.88,1.0),dot_*N*(i==0?1.0-f:f));}}
c=mix(far,close,near);
}
fragColor=vec4(clamp(c,0.0,1.0)*v_color.a,v_color.a);}
`;
export function dress(s: string): string {
  const once = (a: string, b: string, from = 0) => { const i = s.indexOf(a, from); if (i < 0) throw new Error('map library changed: ' + a.slice(0, 60)); s = s.slice(0, i) + b + s.slice(i + a.length); return i; };
  const at = s.indexOf('fillExtrusion:', s.indexOf('u_ao_wall_intensity') - 400); if (at < 0) throw new Error('map library changed: no building shader');
  once('in vec4 v_color;\n', HEAD, at); once('void main() {fragColor=v_color;\n', BODY, at);
  once('#ifdef TERRAIN3D\nlayout(location=2) in vec2 a_centroid;\n#endif\nout vec4 v_color;', VERT, at); once('v_color*=opacity;\n', 'v_color*=opacity;' + SET + '\n', at);
  // brackets in a name: the letters' canvas follows the page's direction, and a right-to-left page would turn them round a second time
  const pen = /(\w+)\.textAlign=`left`,/.exec(s); if (!pen) throw new Error('map library changed: letters'); once(pen[0], `${pen[0]}${pen[1]}.direction=\`ltr\`,`);
  const draw = /(\w+)\.terrain&&(\w+)\.centroidVertexBuffer\)/.exec(s); if (!draw) throw new Error('map library changed: building draw call'); once(draw[0], draw[2] + '.centroidVertexBuffer)'); return s;
}
export const facade = (): Plugin => { let done = 0; return { name: 'facade', apply: 'build', transform(code, id) { if (!/maplibre-gl\.mjs$/.test(id.split('?')[0])) return null; done++; return { code: dress(code), map: null }; }, buildEnd(e) { if (!e && !done) this.warn('buildings were not given windows'); } }; };
