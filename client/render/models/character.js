// Minecraft "Steve" proportions (head 8x8x8, body 8x12x4, limbs 4x12x4 px; 32px = 1.8 m). Every limb is split in two (upper 6px +
// lower 6px) so elbows and knees bend. Component model{root,upper,P,hand,...anim state}.
// P.armL/armR/legL/legR = upper segments (pivot at shoulder/hip); P.xxx.lower = forearm/shin (pivot at elbow/knee).
// The model faces +z; its right side is local -x. Lambert materials so faces get light/shade (lights in core/renderer.js).
//
// Limbs are two equal halves (6px + 6px) that only touch at the joint: no overlapping faces, so nothing can z-fight.
// Sleeves and shoes are painted on the segments (bandTex), not extra boxes.
//
// Animation = layers applied in order every frame: locomotion (idle/walk/run/air/land) -> held item -> use swing -> emote or climb override.
// Style follows Actions & Stuff: mostly rigid limbs, legs lift by moving up rather than folding the knee, moderate angles.
import { THREE } from '../../lib/three.js';
import { wrapAngle as wrap } from '../../../shared/util/math.js';
export const PX=1.8/32,SEG=6*PX;
export const mat=(c,off=0)=>new THREE.MeshLambertMaterial({color:c,polygonOffset:!!off,polygonOffsetFactor:off,polygonOffsetUnits:off*2});
function faceMat(){
  const c=document.createElement('canvas');c.width=c.height=8;const g=c.getContext('2d');
  g.fillStyle='#c68e6b';g.fillRect(0,0,8,8);g.fillStyle='#3b2a1a';g.fillRect(0,0,8,2);g.fillRect(0,2,1,1);g.fillRect(7,2,1,1);
  g.fillStyle='#fff';g.fillRect(1,4,2,1);g.fillRect(5,4,2,1);g.fillStyle='#3a3acf';g.fillRect(2,4,1,1);g.fillRect(5,4,1,1);
  g.fillStyle='#7a4a35';g.fillRect(3,6,2,1);
  const t=new THREE.CanvasTexture(c);t.magFilter=THREE.NearestFilter;return new THREE.MeshLambertMaterial({map:t});
}
function part(w,h,d,mats,x,y,z,hang){
  const g=new THREE.BoxGeometry(w*PX,h*PX,d*PX);if(hang)g.translate(0,-h*PX/2,0);
  const m=new THREE.Mesh(g,mats);m.position.set(x*PX,y*PX,z*PX);return m;
}
// side texture for a 6px segment: top `n` px in colour a, the rest in colour b (sleeve over skin, pants over shoe)
function bandTex(a,b,n){
  const c=document.createElement('canvas');c.width=4;c.height=6;const g=c.getContext('2d');
  g.fillStyle=b;g.fillRect(0,0,4,6);g.fillStyle=a;g.fillRect(0,0,4,n);
  const t=new THREE.CanvasTexture(c);t.magFilter=t.minFilter=THREE.NearestFilter;return new THREE.MeshLambertMaterial({map:t});
}
const faces=(side,top,bottom)=>[side,side,top,bottom,side,side];
// two-segment limb hanging from (x,y) px: upper 4x6x4 and lower 4x6x4, joined at the elbow/knee pivot. When the joint bends,
// a 4px-wide triangular wedge fills the gap that opens on the outer side (between the upper's bottom edge and the lower's top
// edge), so the limb reads as one piece. Only the two side triangles and the outer face are drawn: the inner faces would lie in
// the segments' end planes (z-fighting) and are never visible anyway. updateJoint() reshapes it every frame.
function limb(up,low,x,y,jointMat){
  const u=part(4,6,4,up,x,y,0,1),l=part(4,6,4,low,0,-6,0,1);
  const jg=new THREE.BufferGeometry();jg.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(12*3),3));
  const j=new THREE.Mesh(jg,jointMat);j.frustumCulled=false;u.add(j);
  u.add(l);u.lower=l;u.joint=j;u.userData.y=y*PX;return u;
}
export function updateJoint(limb){
  const th=limb.lower.rotation.x,j=limb.joint;j.visible=Math.abs(th)>.02;if(!j.visible)return;
  const s=Math.sign(th),w=2*PX,y0=-6*PX,O=[y0,0],A=[y0,2*PX*s],Bp=[y0-2*PX*s*Math.sin(th),2*PX*s*Math.cos(th)];
  const v=(x,p)=>[x,p[0],p[1]],tri=(a,b,c)=>[...a,...b,...c];
  const pos=[...tri(v(-w,O),v(-w,A),v(-w,Bp)),...tri(v(w,O),v(w,Bp),v(w,A)),               // side triangles
    ...tri(v(-w,A),v(w,A),v(w,Bp)),...tri(v(-w,A),v(w,Bp),v(-w,Bp))];                     // outer face
  const at=j.geometry.attributes.position;at.array.set(pos);at.needsUpdate=true;j.geometry.computeVertexNormals();
}
export function buildSteve(scene){
  const skin=mat(0xc68e6b),shirt=mat(0x00a8a8),pants=mat(0x3a3a9a),hair=mat(0x3b2a1a),shoe=mat(0x4a4a4a),root=new THREE.Group();
  const jointSkin=new THREE.MeshLambertMaterial({color:0xc68e6b,side:THREE.DoubleSide}),jointPants=new THREE.MeshLambertMaterial({color:0x3a3a9a,side:THREE.DoubleSide});
  const sleeve=faces(bandTex('#00a8a8','#c68e6b',4),shirt,skin),boot=faces(bandTex('#3a3a9a','#4a4a4a',4),pants,shoe);
  const P={head:part(8,8,8,[skin,skin,hair,skin,faceMat(),hair],0,28,0),body:part(8,12,4,shirt,0,18,0),
    armL:limb(sleeve,skin,6,24,jointSkin),armR:limb(sleeve,skin,-6,24,jointSkin),
    legL:limb(pants,boot,2,12,jointPants),legR:limb(pants,boot,-2,12,jointPants)};
  P.head.geometry.translate(0,4*PX,0);P.head.position.y=24*PX;P.head.rotation.order='YXZ';   // head pivots at the neck
  const upper=new THREE.Group();upper.position.y=12*PX;                       // torso pivot (hips): lean/twist/tilt
  for(const k of ['head','body','armL','armR']){P[k].position.y-=12*PX;upper.add(P[k])}
  const hips=new THREE.Group();hips.add(upper,P.legL,P.legR);root.add(hips);scene.add(root);   // hips: vertical bob, bank
  for(const k in P){P[k].name=k;if(P[k].lower)P[k].lower.name=k+'.lower'}
  const hand=new THREE.Group();hand.position.y=-5*PX;P.armR.lower.add(hand);
  return {root,hips,P,upper,hand,item:null,pose:0,armPose:0,phase:0,sp:0,air:0,land:0,squash:0,bank:0,lastYaw:0,wasGround:true,time:0,swing:0};
}
// 2-bone IK in the model's side plane (y up, z forward, model-root space). Sets limb.rotation.x and limb.lower.rotation.x so the
// limb end reaches target. parentAngle = forward tilt of the limb's parent (torso pitch for arms, 0 for legs).
// flex = which way the joint may bend: -1 elbow (forearm folds forward/up), +1 knee (shin folds back). The joint never flips to
// the other side, so arms and legs can't twist or snake. Angle convention: rotation.x=a points the limb along (y,z)=(-cos a,-sin a).
export function solveLimb(limb,parentAngle,ry,rz,ty,tz,flex){
  let dy=ty-ry,dz=tz-rz;const d=Math.max(1e-4,Math.hypot(dy,dz)),ny=dy/d,nz=dz/d,dd=Math.min(d,2*SEG-1e-4);
  const h=Math.sqrt(Math.max(0,SEG*SEG-dd*dd/4)),my=ry+ny*dd/2,mz=rz+nz*dd/2,ey0=ry+ny*dd,ez0=rz+nz*dd;
  const sol=sg=>{const ey=my-nz*h*sg,ez=mz+ny*h*sg,a1=Math.atan2(-(ez-rz),-(ey-ry)),a2=Math.atan2(-(ez0-ez),-(ey0-ey));return [a1,wrap(a2-a1)]};
  let [a1,rel]=sol(1);if(rel*flex<0)[a1,rel]=sol(-1);
  limb.rotation.x=a1-parentAngle;limb.lower.rotation.x=rel;
}
