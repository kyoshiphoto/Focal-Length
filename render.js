/* Draws a photo through a Lens frame on the graphics card. */
class Renderer {
  constructor(canvas) {
    this.c = canvas;
    const g = this.g = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!g) throw new Error('webgl');
    const sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o)); return o; };
    const p = this.p = g.createProgram();
    g.attachShader(p, sh(g.VERTEX_SHADER, `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}`));
    g.attachShader(p, sh(g.FRAGMENT_SHADER, `#version 300 es
precision highp float;
uniform sampler2D tex; uniform vec2 full,off,ext,size,ps,rs; uniform float d,scale,shift,shx,f,k1,k2,rmax,lodm; uniform int edge,moved,mark; uniform sampler2D map,tint,h1,h2,h3; uniform vec3 hz[3]; uniform vec4 view; uniform float zoom; uniform vec2 grid;
out vec4 o;
vec2 wrap(vec2 c){vec2 m=mod(c,2.);return mix(m,2.-m,step(1.,m));}
vec4 cubic(vec2 uv){ // Catmull-Rom in 9 taps, for enlargement
  vec2 p=uv*size,c=floor(p-.5)+.5,t=p-c,w0=t*(-.5+t*(1.-.5*t)),w1=1.+t*t*(-2.5+1.5*t),w2=t*(.5+t*(2.-1.5*t)),w3=t*t*(-.5+.5*t),w=w1+w2;
  vec2 a=(c-1.)/size,b=(c+w2/w)/size,e=(c+2.)/size;
  #define T(x,y) textureLod(tex,vec2(x,y),0.)
  vec4 r=(T(a.x,a.y)*w0.x+T(b.x,a.y)*w.x+T(e.x,a.y)*w3.x)*w0.y+(T(a.x,b.y)*w0.x+T(b.x,b.y)*w.x+T(e.x,b.y)*w3.x)*w.y+(T(a.x,e.y)*w0.x+T(b.x,e.y)*w.x+T(e.x,e.y)*w3.x)*w3.y;
  return clamp(r,0.,1.);}
vec2 bend(vec2 m,out bool bad){float l=length(m),lc=min(l,rmax),l2=lc*lc; m*=(1.+k1*l2+k2*l2*l2)*(l>0.?lc/l:1.); bad=l>rmax; return vec2(.5)+vec2(m.x,-m.y)*length(size)*.5/size;}
// Another photo of the room, by number. hz: its zoom against the main photo, its height over width, its level of detail.
vec3 other(int k,vec2 c){float l=max(hz[k].z,0.); return k==0?textureLod(h1,c,l).rgb:k==1?textureLod(h2,c,l).rgb:textureLod(h3,c,l).rgb;}
// Looks the point up in the moved scene. Where neighbours disagree (an outline), their colours are blended instead.
vec4 look(vec2 m){
  vec2 q=vec2(m.x,-m.y)*grid.x,s=vec2(textureSize(map,0)),a=(q-view.xy)/(view.zw-view.xy)*s-.5,b=floor(a),t=a-b; vec3 col=vec3(0); float W=0.,G=0.,B=0.;
  vec2 c[4]; vec4 n[4]; float w[4]; bool same=true; vec2 lo=vec2(99),hi=vec2(-99);
  for(int i=0;i<4;i++){vec2 e=vec2(i&1,i>>1); ivec2 j=ivec2(clamp(b+e,vec2(0),s-1.)); c[i]=texelFetch(map,j,0).xy; n[i]=texelFetch(tint,j,0); w[i]=abs(1.-e.x-t.x)*abs(1.-e.y-t.y); if(c[i].x<-1.)same=false; lo=min(lo,c[i]); hi=max(hi,c[i]);}
  vec2 step1=(view.zw-view.xy)/s*vec2(1.,size.x/size.y)*zoom; if(any(greaterThan(hi-lo,step1*5.)))same=false;
  if(same){vec2 z=vec2(0);for(int i=0;i<4;i++)z+=c[i]*w[i];for(int i=0;i<4;i++)c[i]=z;}
  for(int i=0;i<4;i++){ if(c[i].x<-1.){ if(edge>1)continue; col+=vec3(edge==0?1.:0.)*w[i]; W+=w[i]; continue; }
    vec2 e=vec2(i&1,i>>1),z=c[i]; int who=int(floor(z.x/10.+.05)); if(who>0){z.x-=float(who)*10.; if(!same)z+=(t-e)*step1*hz[who-1].x; col+=(other(who-1,wrap(z))+(n[i].rgb*255.-128.)/255.)*w[i]; W+=w[i]; if(n[i].a>.75)G+=w[i]; else B+=w[i]; continue;}
    if(!same)z+=(t-e)*step1; bool x; vec2 u=bend((z-.5)*vec2(1.,-size.y/size.x)/grid.x*f,x);
    vec3 k=lodm>.05?textureLod(tex,wrap(u),lodm).rgb:cubic(wrap(u)).rgb; col+=(k+(n[i].rgb*255.-128.)/255.)*w[i]; W+=w[i]; G+=w[i]*step(.5,n[i].a);}
  if(W<=0.)return vec4(.46,.46,.46,1); col/=W; if(mark==1){col=mix(col,vec3(.9,.2,.11),.5*G/W);col=mix(col,vec3(.05,.45,1.),.5*B/W);} if(mark==2)col=vec3(G/W); return vec4(clamp(col,0.,1.),1);}
void main(){
  vec2 uv=(gl_FragCoord.xy+off)/full*2.-1.,p=uv*ext*scale; p+=vec2(shx,shift);
  float q=p.x*p.x/((d+1.)*(d+1.)),dis=max(0.,q*q*d*d-(q+1.)*(q*d*d-1.)),c=(-q*d+sqrt(dis))/(q+1.),S=(d+1.)/(d+c);
  vec3 r=vec3(p/S,c); r.yz=vec2(r.y*ps.x-r.z*ps.y,r.y*ps.y+r.z*ps.x); r.xy=vec2(r.x*rs.x-r.y*rs.y,r.x*rs.y+r.y*rs.x);
  bool bad=r.z<.02,fold; if(moved==1){o=look(r.xy/max(r.z,.02));return;}
  if(mark==2){o=vec4(0,0,0,1);return;}
  vec2 t=bend(r.xy/max(r.z,.02)*f,fold);
  vec2 dx=dFdx(t)*size,dy=dFdy(t)*size; float lod=.5*log2(max(max(dot(dx,dx),dot(dy,dy)),1e-8));
  bad=bad||fold||t.x<0.||t.y<0.||t.x>1.||t.y>1.;
  if(bad&&edge<2){o=vec4(vec3(edge==0?1.:0.),1);return;}
  if(bad)t=wrap(t);
  o=vec4((lod>.05?textureGrad(tex,t,dx/size,dy/size):cubic(t)).rgb,1);
}`));
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p));
    g.useProgram(p); this.u = n => g.getUniformLocation(p, n);
    this.max = Math.min(g.getParameter(g.MAX_TEXTURE_SIZE), 16384);
    this.an = g.getExtension('EXT_texture_filter_anisotropic');
  }
  load(img) {
    const g = this.g; let w = img.width, h = img.height, s = img;
    const k = Math.min(1, this.max / Math.max(w, h));
    if (k < 1) { s = document.createElement('canvas'); s.width = w = Math.floor(w * k); s.height = h = Math.floor(h * k); s.getContext('2d').drawImage(img, 0, 0, w, h); }
    if (this.t) g.deleteTexture(this.t);
    this.t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, this.t);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, s); g.generateMipmap(g.TEXTURE_2D);
    for (const [a, b] of [[g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, a, b);
    if (this.an) g.texParameterf(g.TEXTURE_2D, this.an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    this.w = w; this.h = h;
  }
  // Another photo of the room, kept ready by id
  angle(id, img) {
    const g = this.g, main = this.t, size = [this.w, this.h]; this.t = null; const old = this.max; this.max = Math.min(old, 4096);
    this.load(img); this.max = old; (this.more ||= new Map()).set(id, { t: this.t, w: this.w, h: this.h });
    this.t = main; [this.w, this.h] = size; g.bindTexture(g.TEXTURE_2D, main);
  }
  has(id) { return !!this.more?.has(id); }
  keep(ids) { for (const [id, o] of this.more || []) if (!ids.includes(id)) { this.g.deleteTexture(o.t); this.more.delete(id); } }
  // The moved scene from the engine: positions, small colour changes, and which parts are generated.
  scene(m) {
    const g = this.g; this.m = m; if (!m) return;
    this.mt ||= [g.createTexture(), g.createTexture()];
    [[g.RG32F, g.RG, g.FLOAT, m.map], [g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, m.tint]].forEach(([i, f, t, d], n) => {
      g.activeTexture(g.TEXTURE1 + n); g.bindTexture(g.TEXTURE_2D, this.mt[n]); g.texImage2D(g.TEXTURE_2D, 0, i, m.w, m.h, 0, f, t, d);
      for (const p of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, p, g.NEAREST);
      for (const p of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, p, g.CLAMP_TO_EDGE);
    });
    g.activeTexture(g.TEXTURE0);
  }
  pixels() { const g = this.g, c = this.c, b = new Uint8Array(c.width * c.height * 4); g.readPixels(0, 0, c.width, c.height, g.RGBA, g.UNSIGNED_BYTE, b); return b; }
  // m: moved scene to draw, or null for the plain photo. mark: 1 tints generated parts, 2 draws them as a white mask.
  draw(F, edge, W, H, m = null, mark = 0, x = 0, y = 0, w = W, h = H) {
    const g = this.g, u = this.u, c = this.c;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    g.viewport(0, 0, w, h);
    g.uniform2f(u('full'), W, H); g.uniform2f(u('off'), x, y); g.uniform2f(u('ext'), F.ex, F.ey); g.uniform2f(u('size'), this.w, this.h);
    g.uniform2f(u('ps'), F.cp, F.sp); g.uniform2f(u('rs'), F.cr, F.sr);
    g.uniform1i(u('map'), 1); g.uniform1i(u('tint'), 2); g.uniform1i(u('moved'), m ? 1 : 0); g.uniform1i(u('mark'), mark);
    if (m) { if (m !== this.m) this.scene(m); const v = m.view; g.uniform4f(u('view'), v.x0, v.y0, v.x1, v.y1); g.uniform2f(u('grid'), m.f, m.f); g.uniform1f(u('lodm'), Math.log2(2 * F.ex * F.f * Math.hypot(this.w, this.h) / 2 / W * m.zoom)); g.uniform1f(u('zoom'), m.zoom);
      const lod = Math.log2(2 * F.ex * F.f * Math.hypot(this.w, this.h) / 2 / W * m.zoom);
      (m.use || []).forEach(({ id, f }, k) => { const o = this.more?.get(id); if (!o) return; g.activeTexture(g.TEXTURE3 + k); g.bindTexture(g.TEXTURE_2D, o.t); g.uniform3f(u(`hz[${k}]`), f / m.f, o.h / o.w, lod + Math.log2(o.w * f / (this.w * m.f))); g.activeTexture(g.TEXTURE0); }); }
    for (let k = 0; k < 3; k++) g.uniform1i(u('h' + (k + 1)), 3 + k);
    for (const n of ['d', 'scale', 'shift', 'shx', 'f', 'k1', 'k2', 'rmax']) g.uniform1f(u(n), F[n]);
    g.uniform1i(u('edge'), { white: 0, black: 1, mirror: 2, stay: 2, generate: 2 }[edge]);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }
  // Full-size export, drawn in tiles so size is not bound by the graphics card.
  image(F, edge, W, H, m = null, mark = 0) {
    const o = document.createElement('canvas'), T = 2048; o.width = W; o.height = H;
    const x2 = o.getContext('2d');
    for (let y = 0; y < H; y += T) for (let x = 0; x < W; x += T) {
      const w = Math.min(T, W - x), h = Math.min(T, H - y);
      this.draw(F, edge, W, H, m, mark, x, H - y - h, w, h); x2.drawImage(this.c, x, y);
    }
    return o;
  }
}
