// Item models (Project 2, unchanged look): voxel-style boxes with a "bevel" texture (dark edges, lit middle) so every box
// reads as a carved piece. All sizes in model pixels.
//   buildBow()   -> Group, bow-local: y up, +z = belly (towards the target). Tips sit at z=0, grip at z=BOW.grip.
//                   userData.setNock(z): pulls the string's middle to (0,0,z) (z<0 = drawn towards the archer).
//   buildArrow() -> Group, tail (nock) at z=0, head towards +z.
//   buildApple(baked) -> Group centred on the apple; userData.bake() turns it into a baked apple.
import { THREE } from '../../lib/three.js';
function bevelTex(cols){   // cols: dark,mid,light ramp -> 8x8 texture, outlined, lit from the top-left, smooth
  const c=document.createElement('canvas');c.width=c.height=8;const g=c.getContext('2d');
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){
    const edge=x==0||y==0||x==7||y==7,lit=x+y<6;
    g.fillStyle=edge?cols[0]:lit?cols[2]:cols[1];g.fillRect(x,y,1,1);
  }
  const t=new THREE.CanvasTexture(c);t.magFilter=t.minFilter=THREE.NearestFilter;return t;
}
export const texMat=(cols,off=0)=>new THREE.MeshLambertMaterial({map:bevelTex(cols),polygonOffset:!!off,polygonOffsetFactor:off,polygonOffsetUnits:off*2});
export const BOW={u:.028,grip:0};
const MAT={
  wood:texMat(['#7a3045','#cd683d','#e6904e']),tip:texMat(['#c07a24','#f79617','#f9c22b']),grip:texMat(['#0b5e65','#0b8a8f','#0eaf9b'],-1),
  string:new THREE.MeshLambertMaterial({color:0xeee6d4}),shaft:texMat(['#9e4539','#e0a86c','#f4cc96']),
  head:texMat(['#7f708a','#9babb2','#c7dcd0']),feather:texMat(['#4d9be6','#8fd3ff','#ffffff']),
  stem:texMat(['#3a2414','#6a4426','#8a5a32']),leaf:texMat(['#239063','#1ebc73','#91db69']),
};
export function vbox(w,h,d,m,x=0,y=0,z=0,u=1){const b=new THREE.Mesh(new THREE.BoxGeometry(w*u,h*u,d*u),m);b.position.set(x*u,y*u,z*u);return b}
export function buildBow(){
  const u=BOW.u,g=new THREE.Group(),A=40*Math.PI/180,R=22*Math.PI/180;
  BOW.grip=(7*Math.sin(A)+3.2*Math.sin(A-R))*u;                     // put the tips at z=0
  g.add(vbox(2,7,2,MAT.wood,0,0,0,u));g.children[0].position.z=BOW.grip;
  const wrap=vbox(2.3,3.2,2.3,MAT.grip,0,0,0,u);wrap.position.z=BOW.grip;g.add(wrap);
  const tips=[];
  for(const sgn of [1,-1]){                                          // upper and lower limb: angled back, tips recurve forward
    const limb=new THREE.Group();limb.position.set(0,sgn*3.5*u,BOW.grip);limb.rotation.x=-sgn*A;g.add(limb);
    const lb=vbox(2,7,2,MAT.wood,0,sgn*3.5,0,u);limb.add(lb);
    const tip=new THREE.Group();tip.position.y=sgn*7*u;tip.rotation.x=sgn*R;limb.add(tip);
    tip.add(vbox(1.8,3.2,1.8,MAT.tip,0,sgn*1.6,0,u));
    const end=new THREE.Object3D();end.position.y=sgn*3*u;tip.add(end);tips.push(end);
  }
  g.updateMatrixWorld(true);
  const ends=tips.map(e=>g.worldToLocal(e.getWorldPosition(new THREE.Vector3())));
  const strings=ends.map(()=>{const s=new THREE.Mesh(new THREE.BoxGeometry(.011,.011,1),MAT.string);g.add(s);return s});
  const Z=new THREE.Vector3(0,0,1);
  g.userData.setNock=z=>{const n=new THREE.Vector3(0,0,Math.min(z,ends[0].z));
    strings.forEach((s,i)=>{const d=n.clone().sub(ends[i]),l=d.length();s.position.copy(ends[i]).addScaledVector(d,.5);s.scale.z=l;s.quaternion.setFromUnitVectors(Z,d.normalize())})};
  g.userData.setNock(ends[0].z);
  return g;
}
/** the sword: blade along -y from the grip (the way the arm points); userData.glow(k, violet) lights the edge */
export function buildSword(){
  const w=new THREE.Group(),g=new THREE.Group(),u=.036,L=(c,e)=>new THREE.MeshLambertMaterial({color:c,emissive:e||0});w.userData.sword=true;w.add(g);
  const edge=L(0xffffff,0x223344),mid=L(0x8fb8e8),core=L(0x5f7fc8),gold=texMat(['#c07a24','#f79617','#fbdc6a']),grip=texMat(['#45293f','#7a3045','#b54a5a']),gem=L(0x8ff8e2,0x2f8f8a);
  const b=(a,d,e,m,x,y,z)=>{const q=vbox(a,d,e,m,x,y,z,u);g.add(q);return q};
  b(1.5,5.4,1.5,grip,0,-.4,0);b(2.3,1.6,2.3,gold,0,3,0);b(1.2,1.2,2.6,gem,0,3,0);
  b(1.9,1.8,8.6,gold,0,-3.8,0);b(2.3,2.6,2.6,gold,0,-4.1,0);b(2.7,1.3,1.3,gem,0,-4,0);b(1.6,2.4,1.5,gold,0,-4.7,4);b(1.6,2.4,1.5,gold,0,-4.7,-4);
  b(1,17,1.4,core,0,-13.4,0);b(.8,17.6,3.4,mid,0,-13.6,0);b(.5,18.6,4.6,edge,0,-13.8,0);b(.5,2,3,edge,0,-24,0);b(.5,1.6,1.4,edge,0,-25.6,0);
  w.userData.glow=(k,v)=>{edge.emissive.setRGB(...(v?[.55*k,.35*k,.9*k]:[.25*k,.85*k,.85*k]).map(x=>x+.1));mid.emissive.setRGB(...(v?[.3*k,.15*k,.6*k]:[.1*k,.45*k,.55*k]))};
  w.rotation.x=-1.95;return w;
}
export function buildArrow(){
  const g=new THREE.Group(),u=.0225;                                  // 0.62 m long
  g.add(vbox(.8,.8,24,MAT.shaft,0,0,12.5,u));
  g.add(vbox(2,2,1.6,MAT.head,0,0,25.2,u),vbox(1.2,1.2,1.4,MAT.head,0,0,26.6,u));
  for(const r of [0,Math.PI/2]){const f=vbox(.25,2.6,5,MAT.feather,0,0,3.2,u);f.rotation.z=r;g.add(f)}
  g.add(vbox(1,1,.8,MAT.tip,0,0,.4,u));
  return g;
}
/** an item's icon with real thickness: every pixel a little block. rows: colours or null (ui/icons.js itemPixels); u = size of a pixel, (cx, cy) = the pixel (from the top left)
 *  that sits at the origin; glow = shines by itself */
export function buildPixels(rows,{u=.018,deep=2,cx=8,cy=8,glow=false}={}){
  const pos=[],nor=[],col=[],C=new THREE.Color(),has=(x,y)=>!!(rows[y]&&rows[y][x]),h=u*deep/2;
  const quad=(a,b,c,d,n,k)=>{C.set(k);const s=glow?.72+.28*Math.abs(n[2]):1;for(const p of [a,b,c,a,c,d]){pos.push(...p);nor.push(...n);col.push(C.r*s,C.g*s,C.b*s)}};
  rows.forEach((r,y)=>r.forEach((k,x)=>{ if(!k)return;
    const x0=(x-cx)*u,x1=x0+u,y1=(cy-y)*u,y0=y1-u;
    quad([x0,y0,h],[x1,y0,h],[x1,y1,h],[x0,y1,h],[0,0,1],k);quad([x1,y0,-h],[x0,y0,-h],[x0,y1,-h],[x1,y1,-h],[0,0,-1],k);
    if(!has(x+1,y))quad([x1,y0,h],[x1,y0,-h],[x1,y1,-h],[x1,y1,h],[1,0,0],k);if(!has(x-1,y))quad([x0,y0,-h],[x0,y0,h],[x0,y1,h],[x0,y1,-h],[-1,0,0],k);
    if(!has(x,y-1))quad([x0,y1,h],[x1,y1,h],[x1,y1,-h],[x0,y1,-h],[0,1,0],k);if(!has(x,y+1))quad([x0,y0,-h],[x1,y0,-h],[x1,y0,h],[x0,y0,h],[0,-1,0],k);
  }));
  const g=new THREE.BufferGeometry();for(const [n,a] of [['position',pos],['normal',nor],['color',col]])g.setAttribute(n,new THREE.Float32BufferAttribute(a,3));
  const m=new THREE.Mesh(g,glow?new THREE.MeshBasicMaterial({vertexColors:true}):new THREE.MeshLambertMaterial({vertexColors:true}));if(glow)m.userData.noTint=true;return m;
}
export function buildApple(baked){
  // stepped voxel apple at block-texel scale (1 voxel = 1/16 m, same as block pixels -> no mixels next to blocks):
  // octagonal 5px middle band, 3px caps, highlight voxel, stem and leaf. Boxes never overlap -> no z-fighting.
  const g=new THREE.Group(),u=1/16,L=c=>new THREE.MeshLambertMaterial({color:c});
  const pal=b=>b?[L(0xcd683d),L(0xe6904e),L(0x9e4539)]:[L(0xe83b3b),L(0xf5605a),L(0xb8283e)];
  const [mid,top,bot]=pal(baked),parts=[];
  parts.push([vbox(5,3,3,mid,0,0,0,u),'m'],[vbox(3,3,1,mid,0,0,2,u),'m'],[vbox(3,3,1,mid,0,0,-2,u),'m'],
    [vbox(3,1,3,top,0,2,0,u),'t'],[vbox(3,1,3,bot,0,-2,0,u),'b']);
  parts.forEach(([p])=>g.add(p));
  const hl=vbox(1,1,.15,new THREE.MeshLambertMaterial({color:0xffc8b8,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}),-1,.9,2.58,u);g.add(hl);
  const stem=vbox(.6,1.6,.6,MAT.stem,0,0,0,u);stem.position.set(.15*u,3.1*u,0);stem.rotation.z=-.35;g.add(stem);
  const leaf=vbox(1.8,.35,1,MAT.leaf,0,0,0,u);leaf.position.set(-.9*u,2.85*u,.2*u);leaf.rotation.set(.2,.3,.5);g.add(leaf);
  const bake=()=>{const [m2,t2,b2]=pal(true);parts.forEach(([p,k])=>p.material=k=='m'?m2:k=='t'?t2:b2);hl.visible=leaf.visible=false};
  g.userData.bake=bake;if(baked)hl.visible=leaf.visible=false;
  return g;
}
