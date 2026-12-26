#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <omp.h>
typedef struct{float x,y,z;}V;
static V v(float x,float y,float z){V a={x,y,z};return a;}
static V add(V a,V b){return v(a.x+b.x,a.y+b.y,a.z+b.z);} static V sub(V a,V b){return v(a.x-b.x,a.y-b.y,a.z-b.z);}
static V mul(V a,float s){return v(a.x*s,a.y*s,a.z*s);} static V had(V a,V b){return v(a.x*b.x,a.y*b.y,a.z*b.z);}
static float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} static V nrm(V a){return mul(a,1/sqrtf(dot(a,a)));}
static unsigned rs(unsigned*s){*s^=*s<<13;*s^=*s>>17;*s^=*s<<5;return *s;} static float R(unsigned*s){return (rs(s)>>8)/16777216.f;}
typedef struct{V a,b,c;int m;}B; typedef struct{V p;float r;V c;int m;}S;
#define W 3.3f
#define D 7.2f
#define H 2.75f
B b[]={
 // window mullions and frame on back wall (window x -1.5..2.1, y .35..2.35)
 {{-1.58,.27,D-.1},{2.18,.35,D},{.93,.93,.91},0},{{-1.58,2.35,D-.1},{2.18,2.43,D},{.93,.93,.91},0},
 {{-1.58,.27,D-.1},{-1.5,2.43,D},{.93,.93,.91},0},{{2.1,.27,D-.1},{2.18,2.43,D},{.93,.93,.91},0},
 {{-.33,.3,D-.07},{-.27,2.4,D},{.93,.93,.91},0},{{.87,.3,D-.07},{.93,2.4,D},{.93,.93,.91},0},
 // baseboards
 {{-W,0,0},{-W+.025,.13,D},{.92,.92,.9},0},{{W-.025,0,0},{W,.13,D},{.92,.92,.9},0},{{-W,0,D-.025},{W,.13,D},{.92,.92,.9},0},
 // rug
 {{-2.1,0,2.6},{1.5,.015,5.6},{.80,.76,.69},2},
 // sofa along left wall
 {{-3.1,.12,2.9},{-2.15,.44,5.3},{.20,.33,.36},0},{{-3.2,.12,2.9},{-2.88,.85,5.3},{.20,.33,.36},0},
 {{-3.15,.12,2.68},{-2.15,.62,2.9},{.20,.33,.36},0},{{-3.15,.12,5.3},{-2.15,.62,5.52},{.20,.33,.36},0},
 {{-2.92,.44,2.95},{-2.72,.82,3.45},{.80,.50,.28},0},{{-2.92,.44,4.75},{-2.72,.82,5.25},{.85,.82,.74},0},
 // coffee table
 {{-1.2,.36,3.4},{-.1,.41,4.8},{.50,.33,.20},1},{{-1.15,0,3.45},{-1.09,.36,3.51},{.12,.12,.12},0},{{-.21,0,3.45},{-.15,.36,3.51},{.12,.12,.12},0},
 {{-1.15,0,4.69},{-1.09,.36,4.75},{.12,.12,.12},0},{{-.21,0,4.69},{-.15,.36,4.75},{.12,.12,.12},0},{{-.85,.41,4.1},{-.45,.45,4.4},{.75,.25,.18},0},
 // right sideboard
 {{2.75,.18,2.1},{W,.78,5.2},{.52,.35,.21},1},{{2.72,.78,2.05},{W,.82,5.25},{.46,.30,.18},1},
 {{2.735,.2,3.1},{2.75,.76,3.115},{.1,.08,.06},0},{{2.735,.2,4.15},{2.75,.76,4.165},{.1,.08,.06},0},{{2.8,0,2.2},{2.86,.18,2.26},{.1,.1,.1},0},{{2.8,0,5.04},{2.86,.18,5.1},{.1,.1,.1},0},
 // pictures right wall
 {{W-.03,1.2,2.5},{W,2.1,3.2},{.1,.1,.1},0},{{W-.034,1.25,2.55},{W-.02,2.05,3.15},{.85,.80,.70},3},
 {{W-.03,1.2,3.9},{W,2.1,4.6},{.1,.1,.1},0},{{W-.034,1.25,3.95},{W-.02,2.05,4.55},{.85,.80,.70},3},
 // door on left wall
 {{-W,0,1.15},{-W+.04,2.12,1.23},{.93,.93,.91},0},{{-W,0,2.05},{-W+.04,2.12,2.13},{.93,.93,.91},0},{{-W,2.04,1.15},{-W+.04,2.12,2.13},{.93,.93,.91},0},
 {{-W,0,1.23},{-W+.015,2.04,2.05},{.80,.82,.80},0},{{-W+.015,.98,1.95},{-W+.07,1.0,2.0},{.15,.14,.12},0},
 // picture left wall
 {{-W,1.25,3.4},{-W+.03,2.05,4.8},{.1,.1,.1},0},{{-W+.02,1.3,3.45},{-W+.034,2.0,4.75},{.85,.80,.70},3},
 // armchair
 {{.75,.15,5.1},{1.6,.43,5.95},{.80,.68,.52},0},{{.75,.15,5.85},{1.6,.92,6.05},{.80,.68,.52},0},{{.65,.15,5.1},{.78,.62,6.05},{.80,.68,.52},0},{{1.57,.15,5.1},{1.7,.62,6.05},{.80,.68,.52},0},
 // curtain slabs
 {{-1.98,.03,D-.16},{-1.6,2.6,D-.08},{.88,.86,.80},4},{{2.2,.03,D-.16},{2.58,2.6,D-.08},{.88,.86,.80},4},
 // pendant rod, floor lamp
 {{-.66,2.05,4.08},{-.64,H,4.1},{.1,.1,.1},0},{{2.35,0,6.3},{2.37,1.5,6.32},{.1,.1,.1},0},
};
S s[]={{{-.65,1.88,4.09},.21,{.96,.94,.9},5},{{2.36,1.6,6.31},.17,{.96,.93,.85},5},{{2.98,1.0,2.45},.18,{.90,.89,.85},0},{{2.98,.94,4.8},.12,{.20,.33,.36},0},
{{-.35,.50,3.7},.09,{.90,.88,.82},0}};
int nb=sizeof b/sizeof*b,ns=sizeof s/sizeof*s;
static int hit(V o,V d,float*t,V*n,V*c,int*m,int any,float tm){
 float best=tm;int h=0;V iv=v(1/d.x,1/d.y,1/d.z);
 for(int i=0;i<nb;i++){float x0=(b[i].a.x-o.x)*iv.x,x1=(b[i].b.x-o.x)*iv.x,y0=(b[i].a.y-o.y)*iv.y,y1=(b[i].b.y-o.y)*iv.y,z0=(b[i].a.z-o.z)*iv.z,z1=(b[i].b.z-o.z)*iv.z;
  float ax=fminf(x0,x1),ay=fminf(y0,y1),az=fminf(z0,z1),e=fmaxf(ax,fmaxf(ay,az)),f=fminf(fmaxf(x0,x1),fminf(fmaxf(y0,y1),fmaxf(z0,z1)));
  if(e<f&&e>1e-4f&&e<best){if(any)return 1;best=e;h=1;*c=b[i].c;*m=b[i].m;*n=e==ax?v(d.x>0?-1:1,0,0):e==ay?v(0,d.y>0?-1:1,0):v(0,0,d.z>0?-1:1);}}
 for(int i=0;i<ns;i++){V q=sub(o,s[i].p);float B=dot(q,d),C=dot(q,q)-s[i].r*s[i].r,k=B*B-C;if(k<0)continue;k=sqrtf(k);float e=-B-k;if(e>1e-4f&&e<best){if(any&&s[i].m!=5)return 1;if(any)continue;best=e;h=1;*c=s[i].c;*m=s[i].m;*n=mul(sub(add(o,mul(d,e)),s[i].p),1/s[i].r);}}
 *t=best;return h;}
static float hs(int a){unsigned x=a*2654435761u;x^=x>>15;x*=2246822519u;x^=x>>13;return (x&65535)/65535.f;}
static V sky(V p,V d){float e=d.y; if(e<-.02f){float k=.5f+.25f*sinf(p.x*3+d.x*20);return v(.75f*k+.4f,1.0f*k+.4f,.5f*k+.3f);} float tr=.08f+.05f*sinf(d.x*14)+.03f*sinf(d.x*37); if(e<tr)return v(.75,1.0,.62); return v(1.7f,2.1f,2.6f);}
static V trace(V o,V d,unsigned*q){V L=v(0,0,0),T=v(1,1,1);
 for(int k=0;k<5;k++){float t;V n,c;int m=0;int h=hit(o,d,&t,&n,&c,&m,0,1e9);
  float tw=1e9;int w=-1;float a;
  a=(d.y<0?-o.y:H-o.y)/d.y;if(a>1e-4f&&a<tw){tw=a;w=d.y<0?0:1;}
  a=(d.x<0?-W-o.x:W-o.x)/d.x;if(a>1e-4f&&a<tw){tw=a;w=2;}
  a=(d.z<0?-1-o.z:D-o.z)/d.z;if(a>1e-4f&&a<tw){tw=a;w=d.z<0?4:3;}
  if(!h||tw<t){t=tw;V p=add(o,mul(d,t));
   if(w==4){L=add(L,had(T,v(.62,.6,.57)));break;}
   if(w==3&&p.x>-1.5f&&p.x<2.1f&&p.y>.35f&&p.y<2.35f){if(k==0)L=add(L,had(T,mul(sky(p,d),.62f)));break;}
   if(w==0){n=v(0,1,0);c=v(.62,.43,.27);m=6;}else if(w==1){n=v(0,-1,0);c=v(.93,.93,.92);}
   else if(w==2){n=v(d.x<0?1:-1,0,0);c=v(.86,.85,.82);}else{n=v(0,0,-1);c=v(.86,.85,.82);}}
  V p=add(o,mul(d,t));
  if(m==5){L=add(L,had(T,v(1.25,1.12,.92)));break;}
  if(m==6){int r=(int)floorf(p.x/.16f);float z=p.z+hs(r+99)*2;int g=(int)floorf(z/1.6f);float f=.82f+.3f*hs(r*57+g+1000);float fx=p.x/.16f-r,fz=z/1.6f-g;f*=1+.05f*sinf(p.x*190+3*sinf(p.z*4+r));if(fx<.02f||fz<.003f)f*=.5f;c=mul(c,f);}
  if(m==1)c=mul(c,.93f+.07f*sinf(p.y*90+p.x*40+2*sinf(p.z*5)));
  if(m==2){float gx=fabsf(fmodf(p.x+10,.6f)-.3f),gz=fabsf(fmodf(p.z,.6f)-.3f);if(fabsf(gx+gz-.3f)<.012f)c=mul(c,.6f);}
  if(m==3){float yy=p.y-1.25f,zz=p.z;if(yy<.25f+.1f*sinf(zz*4))c=v(.20,.33,.36);else if(yy<.42f+.08f*sinf(zz*3+2))c=v(.80,.50,.30);}
  if(m==4)c=mul(c,.86f+.14f*sinf(p.x*95));
  p=add(p,mul(n,1e-3f));
  if((m==6)&&R(q)<.035f+.25f*powf(1-fabsf(dot(n,d)),5)){d=sub(d,mul(n,2*dot(d,n)));d=nrm(add(d,mul(v(R(q)-.5f,R(q)-.5f,R(q)-.5f),.09f)));o=p;continue;}
  T=had(T,c);
  {V l=v(-1.5f+3.6f*R(q),.35f+2*R(q),D-.11f);V e=sub(l,p);float r2=dot(e,e),r=sqrtf(r2);e=mul(e,1/r);float cs=dot(n,e),cl=e.z;if(cs>0&&cl>0&&r>.05f){float tt;V nn,cc;int mm;if(!hit(p,e,&tt,&nn,&cc,&mm,1,r))L=add(L,mul(had(T,v(1.8,2.0,2.25)),cs*cl*7.2f/(3.14159f*fmaxf(r2,.02f))*1.0f));}}
  float u=6.28318f*R(q),z=2*R(q)-1,rr=sqrtf(1-z*z);d=nrm(add(n,v(rr*cosf(u)*.999f,rr*sinf(u)*.999f,z*.999f)));o=p;}
 return L;}
int main(int c,char**a){int w=1800,h=1200,N=atoi(a[1]);float hd=hypotf(w,h)/2,f=17/43.267f*2,k1=-.06,P=-5*.0174533f,Ro=1.2*.0174533f;
 unsigned char*o=malloc(w*h*3);
 #pragma omp parallel for schedule(dynamic,4)
 for(int j=0;j<h;j++){unsigned q=j*7919+12345;for(int i=0;i<20;i++)rs(&q);for(int i=0;i<w;i++){V A=v(0,0,0);for(int n=0;n<N;n++){
  float x=(i+R(&q)-w/2.f)/hd,y=-(j+R(&q)-h/2.f)/hd,rd=hypotf(x,y),r=rd;for(int t=0;t<5;t++)r-=(r*(1+k1*r*r)-rd)/(1+3*k1*r*r);float g=rd>1e-6f?r/rd:1;x*=g/f;y*=g/f;
  float x1=x*cosf(Ro)+y*sinf(Ro),y1=-x*sinf(Ro)+y*cosf(Ro),y2=y1*cosf(P)+sinf(P),z2=-y1*sinf(P)+cosf(P);
  V l=trace(v(.05,1.42,.15),nrm(v(x1,y2,z2)),&q);A=add(A,v(fminf(l.x,4),fminf(l.y,4),fminf(l.z,4)));}
  float C[3]={A.x/N,A.y/N,A.z/N};for(int k=0;k<3;k++){float t=C[k]*1.0f;t=t*(2.51f*t+.03f)/(t*(2.43f*t+.59f)+.14f);t=powf(fminf(fmaxf(t,0),1),1/2.2f);o[(j*w+i)*3+k]=t*255+.5f;}}}
 fwrite(o,1,w*h*3,stdout);}
