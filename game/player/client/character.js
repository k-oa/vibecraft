// Character animation (Project 2): Minecraft "Steve" rig (render/models/character.js) animated in layers every frame:
// locomotion (idle/walk/run/air/land) -> held item -> use swing -> emote or climb override -> registered poses
// (addPose(fn(e, m, t, b, dt)): other systems blend their own pose in, e.g. the paraglider).
// Style follows Actions & Stuff: mostly rigid limbs, legs lift by moving up rather than folding the knee, moderate angles.
// Runs for every entity with a `model` component (local player and remote players).
// Held item: item views build an Object3D for the right hand; item.pose = arm angle (default -.55 when holding).
import { PX, SEG, solveLimb, updateJoint } from '../../../client/render/models/character.js';
import { lerp, smooth, wrapAngle as wrap } from '../../../shared/util/math.js';


// ---- Layer 1: locomotion. One cycle u in [0,1) = two steps; phase advances with distance travelled so feet don't slide.
// Each leg: stance 60% (planted, sweeps front -> back), swing 40% (lifted, eases back -> front). The body is lowest just after a
// foot lands and highest at mid-stance; arms swing opposite to the legs; shoulders twist with the arms; the head counters the twist.
// Walk and run are the same rig with bigger numbers, blended by speed. Idle = slow breathing. Angles in degrees (D).
const D=Math.PI/180;
function legCurve(u,front,back,lift){
  u=((u%1)+1)%1;
  if(u<.6)return [front+(back-front)*u/.6,0];
  const s=(u-.6)/.4,e=s*s*(3-2*s);return [back+(front-back)*e,Math.sin(Math.PI*s)*lift];
}
export function locomotion(m,b,dt){
  const P=m.P,run=smooth(2.6,4.4,m.sp),move=smooth(.1,.9,m.sp),stride=lerp(.72,1.1,run)*(m.strideK||1),G=(w,r)=>lerp(w,r,run);
  m.phase+=m.sp*dt/stride*Math.PI;
  const u=m.phase/(2*Math.PI),c=Math.cos(2*Math.PI*u),s1=Math.sin(2*Math.PI*u),c2=Math.cos(4*Math.PI*(u-.05));
  const ls=m.legSwing??1,front=G(-26,-36)*D*ls,back=G(30,44)*D*ls,lift=G(1.6,3);   // legSwing < 1: small steps (long dresses)
  for(const [leg,o] of [[P.legL,0],[P.legR,.5]]){
    const [a,l]=legCurve(u+o,front,back,lift);
    leg.rotation.x=a*move;leg.position.y=leg.userData.y+l*.6*PX*move;leg.lower.rotation.x=(.03+l*.07)*move;   // lift = raise the leg + a little knee
  }
  m.hips.position.y=-G(1,2)*PX*(.5+.5*c2)*move;                                           // lowest right after each foot lands
  const arm=G(26,40)*D*move,breathe=Math.sin(m.time*4.3)*(1-move);
  P.armR.rotation.x=-arm*c+1.5*D;P.armL.rotation.x=arm*c+1.5*D;                           // right arm forward with the left leg
  P.armL.lower.rotation.x=P.armR.lower.rotation.x=-(.06+G(.06,.35)*move);
  P.armL.rotation.z=(2+2*run*move+1.2*breathe)*D;P.armR.rotation.z=-P.armL.rotation.z;
  m.upper.rotation.set(G(2,7)*D*move,G(7,13)*D*c*move,-2.5*D*s1*move);                      // lean, shoulder twist, sway
  m.hips.position.y+=(Math.cos(m.time*4.3)*.15-.15)*PX*(1-move);                           // breathing
  P.head.rotation.set(-m.upper.rotation.x*.8+(2*Math.cos(4*Math.PI*u)*move-2*breathe)*D,-m.upper.rotation.y*.7,2*D*s1*move);
  // in the air: arms drift out, legs loosely apart (calm, A&S-like)
  const a=m.air;
  if(a>0){
    P.armL.rotation.z=lerp(P.armL.rotation.z,18*D,a);P.armR.rotation.z=lerp(P.armR.rotation.z,-18*D,a);
    P.armL.rotation.x=lerp(P.armL.rotation.x,-12*D,a);P.armR.rotation.x=lerp(P.armR.rotation.x,-12*D,a);
    P.legL.rotation.x=lerp(P.legL.rotation.x,-14*D,a);P.legR.rotation.x=lerp(P.legR.rotation.x,8*D,a);
    P.legL.lower.rotation.x=lerp(P.legL.lower.rotation.x,.25,a);P.legR.lower.rotation.x=lerp(P.legR.lower.rotation.x,.12,a);
    for(const g of [P.legL,P.legR])g.position.y=lerp(g.position.y,g.userData.y,a);
    P.head.rotation.x=lerp(P.head.rotation.x,-6*D,a);m.hips.position.y*=1-a;
  }
  // take-off squash and landing: small knee give, body dips ~1.5px
  const l=m.land;
  if(l>0){m.hips.position.y-=1.6*PX*l;m.upper.rotation.x+=6*D*l;
    for(const g of [P.legL,P.legR]){g.rotation.x-=8*D*l;g.lower.rotation.x+=.22*l}}
  const sq=m.squash;m.root.scale.set(1+.05*sq,1-.05*sq,1+.05*sq);
  m.hips.rotation.z=m.bank;                                                               // lean into turns
}
// ---- Layer 2: held item + use swing on the right arm
function itemLayer(m){
  const P=m.P,hold=m.armPose;
  if(Math.abs(hold)>.01){P.armR.rotation.x=lerp(P.armR.rotation.x,hold,.8);P.armR.lower.rotation.x=lerp(P.armR.lower.rotation.x,-.35,.8)}
  const s=Math.sin(m.swing*Math.PI);
  if(s>0){P.armR.rotation.x-=s*1.35;P.armR.rotation.z-=s*.15;P.armR.lower.rotation.x-=s*.2;m.upper.rotation.y-=s*.12}
}
// Head follows where the camera looks (third person), fading out when looking back at the player.
function headLook(m,t,v){
  const rel=wrap(v.yaw+Math.PI-t.yaw),k=1-smooth(1.2,1.9,Math.abs(rel));
  m.P.head.rotation.y+=Math.max(-1,Math.min(1,rel))*.8*k;m.P.head.rotation.x+=-v.pitch*.5*k;
}
// ---- Layer 3: crouching (double tap on the stick: input.js sets b.crouch). Only a look so far: knees bent, back low, small steps.
function crouchPose(m,k){
  const P=m.P,s=m.dims.size/12,L=(o,a,to)=>{o[a]=lerp(o[a],to,k)};
  for(const [leg,th,kn] of [[P.legL,-1.15,1.75],[P.legR,-.7,1.65]]){leg.rotation.x=lerp(leg.rotation.x,th+leg.rotation.x*.55,k);L(leg.lower.rotation,'x',kn);}
  m.hips.position.y-=.25*s*k;m.hips.position.z-=.05*k;m.upper.rotation.x+=.5*k;P.head.rotation.x-=.42*k;
  P.armL.rotation.x-=.45*k;P.armR.rotation.x-=.3*k;P.armL.lower.rotation.x-=.5*k;P.armR.lower.rotation.x-=.3*k;
}
// ---- Last layer: flow. Every joint follows its target like a weight on a short spring arm, fast ones quicker than the trunk, so changes of
// pose never snap and hands trail a little behind the shoulders. (Not over sword moves: combat sets m.noFlow; whole-body flips stay sharp.)
function flow(m,dt){
  const P=m.P,F=m.fl||(m.fl=new Map()),skip=m.noFlow||dt<=0;let n=0;
  // a pose that is not a number must not stay: the joint keeps its last place instead
  const val=(o,k,p)=>{const v=o[k];return Number.isFinite(v)?v:(o[k]=p??0)};
  const f=(o,k,rate)=>{const id=n++,p=F.get(id),v=val(o,k,p);if(p===undefined||skip){F.set(id,v);return}const r=p+wrap(v-p)*(1-Math.exp(-dt*rate));F.set(id,r);o[k]=r};
  const g=(o,k,rate)=>{const id=n++,p=F.get(id),v=val(o,k,p);if(p===undefined||skip||Math.abs(v-p)>.8){F.set(id,v);return}const r=p+(v-p)*(1-Math.exp(-dt*rate));F.set(id,r);o[k]=r};
  for(const a of [P.armR,P.armL]){f(a.rotation,'x',26);f(a.rotation,'z',24);f(a.lower.rotation,'x',21);f(a.lower.rotation,'z',21)}
  for(const l of [P.legR,P.legL]){f(l.rotation,'x',34);f(l.rotation,'z',28);f(l.lower.rotation,'x',30)}
  const u=m.upper.rotation,h=P.head.rotation,q=m.hips;f(u,'x',22);f(u,'y',20);f(u,'z',20);f(h,'x',16);f(h,'y',14);f(h,'z',14);f(q.rotation,'y',20);f(q.rotation,'z',20);g(q.position,'x',18);g(q.position,'y',30);g(q.position,'z',24);
}
export default {
  name: 'character', order: 70, deps: ['ecs', 'events', 'player', 'hotbar', 'itemViews', 'system:emote', 'system:climb', 'renderer'],
  create({ ecs, events, player, hotbar, itemViews, 'system:emote': emotes, 'system:climb': climb, renderer }) {
    const c = ecs.c, climbPose = climb.climbPose, poses = [];
    events.on('use', () => { const m = c.model.get(player); if (m) m.swing = 1; });
    function equip() {
      const m = c.model.get(player), it = hotbar.current();
      if (m.item) { m.hand.remove(m.item); m.item = null; }
      const held = itemViews.held(it); if (held) { m.item = held; m.hand.add(held); }
      m.pose = it.pose ?? (held ? -.55 : 0);
      if (held && held.userData.setLevel) held.userData.setLevel((c.inventory.get(player).bucket || 0) / 30);   // bucket holds 240 units = 8 eighths
    }
    events.on('tool', equip);
    events.on('atlas', equip);
    events.on('replica:inventory', e => { if (e === player) equip(); });
    return {
      equip,
      addPose(fn) { poses.push(fn); },
      update(dt) {
        for (const [e, m] of c.model) {
    const t=c.transform.get(e),b=c.body.get(e),v=c.view.get(e),sp=Math.hypot(b.vx,b.vz),k=Math.min(1,dt*12);
    const em=c.emote.get(e),cl=c.climb.get(e),turn=(to,r)=>{t.yaw+=wrap(to-t.yaw)*Math.min(1,dt*r)};
    if(cl)turn(cl.yaw,12);else if(b.face!=null&&!em)turn(b.face,26);else if(!em&&sp>.1)turn(Math.atan2(b.vx,b.vz),lerp(14,8,smooth(2,5,sp)));   // emotes keep the facing
    const yawRate=wrap(t.yaw-m.lastYaw)/Math.max(dt,1e-3);m.lastYaw=t.yaw;
    m.time+=dt;m.sp+=(sp-m.sp)*Math.min(1,dt*10);
    const grounded=b.ground||b.wet||!!cl;
    if(grounded&&!m.wasGround&&m.fallV<-5)m.land=Math.min(1,(-m.fallV-4)/8+.35);
    if(!grounded&&m.wasGround&&b.vy>0)m.squash=1;m.squash=Math.max(0,m.squash-dt*7);
    m.wasGround=grounded;m.fallV=b.vy;
    m.air+=((grounded?0:1)-m.air)*Math.min(1,dt*(grounded?16:6));m.land=Math.max(0,m.land-dt*3.2);
    m.bank+=(Math.max(-.12,Math.min(.12,-yawRate*.03*smooth(1,4,m.sp)))-m.bank)*Math.min(1,dt*6);
    m.swing=Math.max(0,m.swing-dt*3.5);m.armPose+=(m.pose-m.armPose)*k;
    for(const a of [m.P.armL,m.P.armR,m.P.armL.lower,m.P.armR.lower,m.P.legL,m.P.legR,m.P.legL.lower,m.P.legR.lower])a.rotation.z=0;
    m.hips.position.set(0,0,0);m.hips.rotation.set(0,0,0);for(const g of [m.P.legL,m.P.legR])g.position.y=g.userData.y;
    locomotion(m,b,dt);itemLayer(m);
    m.crouch=(m.crouch||0)+((b.crouch&&grounded&&!b.wet&&!cl&&!em?1:0)-(m.crouch||0))*Math.min(1,dt*14);if(m.crouch>.01)crouchPose(m,m.crouch);
    if(!em&&!cl&&v)headLook(m,t,v);
    m.hand.visible=!cl;
    if(cl){m.hips.position.y=0;m.hips.rotation.z=0;m.root.scale.set(1,1,1);for(const g of [m.P.legL,m.P.legR])g.position.y=g.userData.y;m.upper.rotation.set(0,0,0);m.P.head.rotation.set(0,0,0);
      for(const a of [m.P.armL,m.P.armR,m.P.legL,m.P.legR])a.rotation.z=0;climbPose(m,cl)}
    else if(em)emotes.list[em.id].pose(m,em.t,em.dur);
    for(const f of poses)f(e,m,t,b,dt);
    flow(m,dt);
    if(m.shiver){const j=Math.sin(m.time*46)*.035;m.upper.rotation.z+=j;m.P.head.rotation.z-=j*1.4;m.P.armL.rotation.x=lerp(m.P.armL.rotation.x,-.7,.7);m.P.armR.rotation.x=lerp(m.P.armR.rotation.x,-.7,.7);m.P.armL.rotation.z=-.25+j;m.P.armR.rotation.z=.25-j}   // cold: hugging itself
    for(const k of ['armL','armR','legL','legR'])updateJoint(m.P[k]);
    m.root.position.copy(t.pos);m.root.position.y+=t.stepOffset||0;m.root.rotation.y=t.yaw+(m.spin||0);m.root.visible=v?v.cur>.8:true;
        }
        renderer.bump();
      },
    };
  },
};
