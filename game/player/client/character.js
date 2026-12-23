// Character animation (Project 2): Minecraft "Steve" rig (render/models/character.js) animated in layers every frame:
// locomotion (idle/walk/run/air/land) -> held item -> use swing -> emote or climb override -> registered poses
// (addPose(fn(e, m, t, b, dt)): other systems blend their own pose in, e.g. the paraglider).
// Runs for every entity with a `model` component (local player and remote players).
// Held item: item views build an Object3D for the right hand; item.pose = arm angle (default -.55 when holding).
import { THREE } from '../../../client/lib/three.js';
import { PX, SEG, solveLimb, updateJoint } from '../../../client/render/models/character.js';
import { lerp, smooth, wrapAngle as wrap } from '../../../shared/util/math.js';


// ---- Layer 1: locomotion. One cycle u in [0,1) = two steps; the phase advances with the distance travelled so that feet do not slide. Thigh and knee
// follow closed soft curves through key poses (contact, down, passing, push-off, the heel swinging up behind, the knee coming through); walking, running
// and sprinting are three sets of keys, blended by speed. The hips then sink exactly so far that the lower foot stands on the ground, and leave it for a
// moment between two running steps. Hips and shoulders turn against each other, elbows bend more in front than behind, the head stays calm. Degrees (D).
const D=Math.PI/180;
/** a closed smooth curve through [time 0..1, value] keys */
export function cyc(K,u){u-=Math.floor(u);const n=K.length;let i=n-1;while(i>0&&K[i][0]>u)i--;const at=j=>{const w=Math.floor(j/n),k=K[j-w*n];return [k[0]+w,k[1]]},[t0,a]=at(i),[t1,b]=at(i+1),[tp,p]=at(i-1),[tn,q]=at(i+2),h=t1-t0,x=(u-t0)/h,ma=(b-p)/(t1-tp)*h,mb=(q-a)/(tn-t0)*h,x2=x*x,x3=x2*x;return a*(2*x3-3*x2+1)+ma*(x3-2*x2+x)+b*(3*x2-2*x3)+mb*(x3-x2)}
const TH={walk:[[0,-25],[.14,-17],[.32,3],[.5,25],[.6,24],[.74,-6],[.88,-31]],run:[[0,-36],[.1,-27],[.24,8],[.37,40],[.47,38],[.62,-8],[.78,-57],[.9,-52]],sprint:[[0,-40],[.09,-30],[.22,10],[.34,50],[.45,52],[.6,-4],[.76,-78],[.89,-66]]};
const KN={walk:[[0,4],[.14,15],[.32,5],[.5,12],[.6,38],[.74,60],[.88,18]],run:[[0,16],[.1,34],[.24,24],[.37,10],[.47,56],[.62,108],[.78,86],[.9,34]],sprint:[[0,20],[.09,38],[.22,26],[.34,8],[.45,62],[.6,124],[.76,104],[.89,44]]};
export function locomotion(m,b,dt){
  const P=m.P,run=smooth(2.6,4.4,m.sp),fast=m.fast=(m.fast||0)+((b.sprinting?1:0)-(m.fast||0))*Math.min(1,dt*7),move=smooth(.1,.9,m.sp),stride=(lerp(.68,1.12,run)+.36*fast)*(m.strideK||1),G=(w,r,s=r)=>lerp(lerp(w,r,run),s,fast*run);
  // going sideways or backwards while the body faces somewhere else (locked on, first person): the hips turn towards the way, the legs may run in reverse
  const rel=m.yawNow!==undefined&&Math.hypot(b.vx,b.vz)>.4?wrap(Math.atan2(b.vx,b.vz)-m.yawNow):0,rev=Math.abs(rel)>1.95,side=Math.max(-1.05,Math.min(1.05,rev?wrap(rel-Math.PI):rel));m.strafe=(m.strafe||0)+(side*move-(m.strafe||0))*Math.min(1,dt*9);
  m.phase+=(rev?-1:1)*m.sp*dt/stride*Math.PI;
  const u=m.phase/(2*Math.PI),c=Math.cos(2*Math.PI*u),s1=Math.sin(2*Math.PI*u),c2=Math.cos(4*Math.PI*(u-.08)),idle=1-move,ls=m.legSwing??1,seg=m.dims.seg||SEG,br=Math.sin(m.time*2.1);
  // idle: the weight rests on one leg, the other knee is loose, feet a little apart
  let low=0;for(const [leg,o,sd] of [[P.legL,0,1],[P.legR,.5,-1]]){
    const th=G(cyc(TH.walk,u+o),cyc(TH.run,u+o),cyc(TH.sprint,u+o))*D*ls,kn=Math.max(.02,G(cyc(KN.walk,u+o),cyc(KN.run,u+o),cyc(KN.sprint,u+o))*D*(.35+.65*ls));
    leg.rotation.x=th*move+(sd>0?-.11:.05)*idle;leg.lower.rotation.x=kn*move+(sd>0?.17:.01)*idle;leg.rotation.z=sd*(.055*idle+.02*move);leg.position.y=leg.userData.y;
    low=Math.max(low,seg*(Math.cos(leg.rotation.x)+Math.cos(leg.rotation.x+leg.lower.rotation.x)))}
  const flight=Math.max(0,-Math.cos(4*Math.PI*(u-.2)))*G(0,.045,.075)*move;
  m.hips.position.set(-s1*G(.022,.012)*move+.02*idle,low-2*seg+flight,0);m.hips.rotation.set(0,-c*G(6,11,14)*D*move+m.strafe*.85,s1*G(2.6,3.4)*D*move-.02*idle);
  // arms: opposite to the legs, a little late; the elbow closes in front
  const lag=2*Math.PI*(u-.05),swing=x=>-Math.cos(x)*move;for(const [arm,sd,x] of [[P.armR,-1,swing(lag)],[P.armL,1,-swing(lag)]]){   // x: -1 in front .. 1 behind
    arm.rotation.x=x*G(23,44,62)*D+G(1,-7,-4)*D*move+.04*idle;arm.lower.rotation.x=-(G(.24,1.32,1.5)-x*G(.16,.3,.34))*move-.14*idle-br*.02*idle;
    arm.rotation.z=sd*(.075*idle+G(.05,.1,.08)*move+br*.014*idle)-sd*Math.max(0,-x)*G(.04,.2,.16)*move;arm.lower.rotation.z=0}
  const push=Math.max(-.16,Math.min(.22,(Math.hypot(b.vx,b.vz)-m.sp)*.055))*(b.ground?1:0);   // leans into a start, back into a stop
  m.upper.rotation.set(G(2.5,9,17)*D*move+c2*G(.8,1.6)*D*move+push+(.015+br*.012)*idle,c*G(8,15,18)*D*move+.05*idle-m.strafe*.75,-s1*G(3,4)*D*move+.03*idle);
  P.head.rotation.set(-m.upper.rotation.x*.75-c2*G(.8,1.4)*D*move-br*.012*idle,-(m.upper.rotation.y+m.hips.rotation.y-m.strafe*.1)*.8,s1*G(1.4,1.8)*D*move-.02*idle);
  // in the air: arms drift out, legs loosely apart (life.js makes jumping and falling of it)
  const a=m.air;
  if(a>0){
    P.armL.rotation.z=lerp(P.armL.rotation.z,18*D,a);P.armR.rotation.z=lerp(P.armR.rotation.z,-18*D,a);
    P.armL.rotation.x=lerp(P.armL.rotation.x,-12*D,a);P.armR.rotation.x=lerp(P.armR.rotation.x,-12*D,a);
    P.armL.lower.rotation.x=lerp(P.armL.lower.rotation.x,-.4,a);P.armR.lower.rotation.x=lerp(P.armR.lower.rotation.x,-.4,a);
    P.legL.rotation.x=lerp(P.legL.rotation.x,-14*D,a);P.legR.rotation.x=lerp(P.legR.rotation.x,8*D,a);
    P.legL.lower.rotation.x=lerp(P.legL.lower.rotation.x,.25,a);P.legR.lower.rotation.x=lerp(P.legR.lower.rotation.x,.12,a);
    P.head.rotation.x=lerp(P.head.rotation.x,-6*D,a);m.hips.position.multiplyScalar(1-a);m.hips.rotation.y*=1-a;m.hips.rotation.z*=1-a;
  }
  // landing: the knees give, feet stay where they are, the arms come down late and the body swings back up a little too far
  const l=m.land;
  if(l>0){const k=Math.sin(Math.min(1,l*1.15)*Math.PI*.5)*(1-.0*l),bend=.95*k*Math.min(1,l+.25),drop=seg*2*(1-Math.cos(bend));m.hips.position.y-=drop;m.upper.rotation.x+=.42*bend;P.head.rotation.x-=.3*bend;
    for(const g of [P.legL,P.legR]){g.rotation.x-=bend;g.lower.rotation.x+=2*bend}
    P.armL.rotation.z+=.5*bend;P.armR.rotation.z-=.5*bend;P.armL.rotation.x+=.35*bend;P.armR.rotation.x+=.35*bend}
  const sq=m.squash,ld=Math.max(0,l-.55);m.root.scale.set(1-.045*sq+.06*ld,1+.07*sq-.08*ld,1-.045*sq+.06*ld);   // stretched at take-off, pressed flat for a moment on landing
  m.hips.rotation.z+=m.bank;m.upper.rotation.z-=m.bank*.35;                                                      // leans into turns
}
// ---- Layer 2: held item + use swing on the right arm
function itemLayer(m){
  const P=m.P,hold=m.armPose;
  if(Math.abs(hold)>.01){const x=P.armR.rotation.x,l=P.armR.lower.rotation.x;P.armR.rotation.x=lerp(x,hold+x*.45,.9);P.armR.lower.rotation.x=lerp(l,-.38+l*.35,.9);P.armR.rotation.z-=.05}   // carried: the arm still swings, only less
  // use: a short pull back, a whip forward, a soft way home; the whole trunk goes with it
  const s=m.swing;
  if(s>0){const t=1-s,w=smooth(0,.16,t)*(1-smooth(.16,.34,t)),h=smooth(.16,.36,t)*(1-smooth(.45,1,t));
    P.armR.rotation.x=lerp(P.armR.rotation.x,-2.35,w)+0;P.armR.rotation.x=lerp(P.armR.rotation.x,-1.12,h);P.armR.lower.rotation.x=lerp(lerp(P.armR.lower.rotation.x,-1.25,w),-.12,h);P.armR.rotation.z+=.16*h-.12*w;
    m.upper.rotation.y+=.34*h-.24*w;m.upper.rotation.x+=.2*h-.08*w;P.head.rotation.y-=.26*h-.18*w;P.head.rotation.x-=.12*h;P.armL.rotation.x+=.35*h;P.armL.lower.rotation.x-=.3*h}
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
const UP=new THREE.Vector3(),QQ=new THREE.Quaternion();
/** the held thing leaves the hand: tossed up (m.toss, blocks) while it turns over, or spun round the finger (m.twirl; the sword's: game/combat/poses.js) */
function play(m){
  const it=m.item;if(!it)return;const u=it.userData,sword=m.heldKind==='sword',on=m.toss>0||!sword&&m.twirl;if(!on&&!u.away)return;
  if(!u.away){u.p0=it.position.clone();u.r0=it.rotation.clone()}it.position.copy(u.p0);it.rotation.copy(u.r0);u.away=on;if(!on)return;
  if(m.toss>0){m.hand.getWorldQuaternion(QQ).invert();UP.set(0,m.toss,0).applyQuaternion(QQ);m.hand.getWorldScale(SCL);it.position.add(UP.divide(SCL));it.rotation.x+=(m.tossT-.35)*7.4;it.rotation.z+=(m.tossT-.35)*3.7}else it.rotation.x+=m.twirl;
}
const SCL=new THREE.Vector3();
export default {
  name: 'character', order: 70, deps: ['ecs', 'events', 'player', 'hotbar', 'itemViews', 'system:emote', 'system:climb', 'renderer', 'carry'],
  create({ ecs, events, player, hotbar, itemViews, 'system:emote': emotes, 'system:climb': climb, renderer, carry }) {
    const band = { x: 0, y: 0, z: 0, top: 0 };   // a belt under the feet: legs move by the speed over the ground they stand on
    const c = ecs.c, climbPose = climb.climbPose, poses = [];
    events.on('use', () => { const m = c.model.get(player); if (m) m.swing = 1; });
    function equip() {
      const m = c.model.get(player), it = hotbar.current();
      if (m.item) { m.hand.remove(m.item); m.item = null; }
      m.heldKind = it.kind === 'block' ? 'block' : it.name; const held = itemViews.held(it); if (held) { m.item = held; m.hand.add(held); }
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
    const t=c.transform.get(e),b=c.body.get(e),v=c.view.get(e),on=b.ground&&!b.wet&&carry.under(t.pos.x,t.pos.y,t.pos.z,band),wx=b.vx-(on?band.x:0),wz=b.vz-(on?band.z:0),sp=Math.hypot(wx,wz)+(m.wx=wx,m.wz=wz,0),k=Math.min(1,dt*12);
    const em=c.emote.get(e),cl=c.climb.get(e),turn=(to,r)=>{t.yaw+=wrap(to-t.yaw)*Math.min(1,dt*r)};
    if(cl)turn(cl.yaw,12);else if(b.face!=null&&!em)turn(b.face,26);else if(!em&&v&&v.first&&v.cur<.8)turn(v.yaw+Math.PI,18);else if(!em&&sp>.1)turn(Math.atan2(wx,wz),lerp(14,8,smooth(2,5,sp)));   // emotes keep the facing
    const yawRate=wrap(t.yaw-m.lastYaw)/Math.max(dt,1e-3);m.lastYaw=t.yaw;
    m.yawNow=t.yaw;if(!m.dead)m.spin=0;m.toss=0;m.time+=dt;m.sp+=(sp-m.sp)*Math.min(1,dt*10);
    const grounded=b.ground||b.wet||!!cl;
    if(grounded&&!m.wasGround&&m.fallV<-5)m.land=Math.min(1,(-m.fallV-4)/8+.35);
    if(!grounded&&m.wasGround&&b.vy>0)m.squash=1;m.squash=Math.max(0,m.squash-dt*7);
    m.wasGround=grounded;m.fallV=b.vy;
    m.air+=((grounded?0:1)-m.air)*Math.min(1,dt*(grounded?16:6));m.land=Math.max(0,m.land-dt*3.2);
    m.bank+=(Math.max(-.24,Math.min(.24,-yawRate*.05*smooth(1,5,m.sp)))-m.bank)*Math.min(1,dt*6);
    m.swing=Math.max(0,m.swing-dt*2.9);m.armPose+=(m.pose-m.armPose)*k;
    for(const a of [m.P.armL,m.P.armR,m.P.armL.lower,m.P.armR.lower,m.P.legL,m.P.legR,m.P.legL.lower,m.P.legR.lower])a.rotation.z=0;
    m.hips.position.set(0,0,0);m.hips.rotation.set(0,0,0);for(const g of [m.P.legL,m.P.legR])g.position.y=g.userData.y;
    locomotion(m,b,dt);itemLayer(m);
    m.crouch=(m.crouch||0)+((b.crouch&&grounded&&!b.wet&&!cl&&!em?1:0)-(m.crouch||0))*Math.min(1,dt*14);if(m.crouch>.01)crouchPose(m,m.crouch);
    if(!em&&!cl&&v)headLook(m,t,v);
    m.hand.visible=!cl&&!(em&&em.id<4);
    if(cl){m.hips.position.y=0;m.hips.rotation.z=0;m.root.scale.set(1,1,1);for(const g of [m.P.legL,m.P.legR])g.position.y=g.userData.y;m.upper.rotation.set(0,0,0);m.P.head.rotation.set(0,0,0);
      for(const a of [m.P.armL,m.P.armR,m.P.legL,m.P.legR])a.rotation.z=0;climbPose(m,cl)}
    else if(em)emotes.list[em.id].pose(m,em.t,em.dur);
    for(const f of poses)f(e,m,t,b,dt);
    flow(m,dt);
    if(m.shiver){const j=Math.sin(m.time*46)*.035;m.upper.rotation.z+=j;m.P.head.rotation.z-=j*1.4;m.P.armL.rotation.x=lerp(m.P.armL.rotation.x,-.7,.7);m.P.armR.rotation.x=lerp(m.P.armR.rotation.x,-.7,.7);m.P.armL.rotation.z=-.25+j;m.P.armR.rotation.z=.25-j}   // cold: hugging itself
    for(const k of ['armL','armR','legL','legR'])updateJoint(m.P[k]);play(m);
    m.root.position.copy(t.pos);m.root.position.y+=t.stepOffset||0;m.root.rotation.y=t.yaw+(m.spin||0);m.root.visible=v?v.cur>.8:true;
        }
        renderer.bump();
      },
    };
  },
};
