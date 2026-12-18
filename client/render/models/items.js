// Item models (Project 2, unchanged look): voxel-style boxes with a "bevel" texture (dark edges, lit middle) so every box
// reads as a carved piece. All sizes in model pixels.
//   buildBow()   -> Group, bow-local: y up, +z = belly (towards the target). Tips sit at z=0, grip at z=BOW.grip.
//                   userData.setNock(z): pulls the string's middle to (0,0,z) (z<0 = drawn towards the archer).
//   buildArrow() -> Group, tail (nock) at z=0, head towards +z.
//   buildApple(baked) -> Group centred on the apple; userData.bake() turns it into a baked apple.
import { THREE } from '../../lib/three.js';
function bevelTex(cols){   // cols: dark,mid,light ramp -> 8x8 texture, outlined, lit from the top-left, with a little grain
  const c=document.createElement('canvas');c.width=c.height=8;const g=c.getContext('2d');let s=5;const r=()=>(s=s*16807%2147483647)/2147483647;
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){
    const edge=x==0||y==0||x==7||y==7,lit=x+y<6;
    g.fillStyle=edge?cols[0]:lit?cols[2]:cols[1];if(!edge&&r()<.18)g.fillStyle=cols[lit?1:0];g.fillRect(x,y,1,1);
  }
  const t=new THREE.CanvasTexture(c);t.magFilter=t.minFilter=THREE.NearestFilter;return t;
}
export const texMat=(cols,off=0)=>new THREE.MeshLambertMaterial({map:bevelTex(cols),polygonOffset:!!off,polygonOffsetFactor:off,polygonOffsetUnits:off*2});
export const BOW={u:.028,grip:0};
const MAT={
  wood:texMat(['#5a361a','#9a6634','#c08448']),tip:texMat(['#2e1c0e','#5a3a1e','#7a5030']),grip:texMat(['#24160c','#4a2e1a','#6a4226'],-1),
  string:new THREE.MeshLambertMaterial({color:0xeee6d4}),shaft:texMat(['#7a5a34','#c9a06a','#e0bd88']),
  head:texMat(['#5c6168','#9aa1aa','#c8ced6']),feather:texMat(['#b9b9b9','#ececec','#ffffff']),
  stem:texMat(['#3a2414','#6a4426','#8a5a32']),leaf:texMat(['#1f5a1c','#3f8f30','#6fbf45']),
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
export function buildArrow(){
  const g=new THREE.Group(),u=.0225;                                  // 0.62 m long
  g.add(vbox(.8,.8,24,MAT.shaft,0,0,12.5,u));
  g.add(vbox(2,2,1.6,MAT.head,0,0,25.2,u),vbox(1.2,1.2,1.4,MAT.head,0,0,26.6,u));
  for(const r of [0,Math.PI/2]){const f=vbox(.25,2.6,5,MAT.feather,0,0,3.2,u);f.rotation.z=r;g.add(f)}
  g.add(vbox(1,1,.8,MAT.tip,0,0,.4,u));
  return g;
}
export function buildApple(baked){
  // stepped voxel apple at block-texel scale (1 voxel = 1/16 m, same as block pixels -> no mixels next to blocks):
  // octagonal 5px middle band, 3px caps, highlight voxel, stem and leaf. Boxes never overlap -> no z-fighting.
  const g=new THREE.Group(),u=1/16,L=c=>new THREE.MeshLambertMaterial({color:c});
  const pal=b=>b?[L(0x8a4a1e),L(0xa65c26),L(0x6a3616)]:[L(0xd42a33),L(0xe8484a),L(0xa81f2a)];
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
