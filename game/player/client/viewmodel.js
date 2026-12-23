// First-person arms ("viewmodel"). Drawn in their own scene after the world with a cleared depth buffer, so they never clip into
// blocks and keep a fixed FOV while the world camera zooms. Shown whenever the third-person model is hidden (first person / aiming).
// Camera space: x right, y up, -z forward. Each arm is a Steve arm hanging from a fixed shoulder point off-screen; the pose only
// says where the HAND is, the arm points from its shoulder to it. Poses blend with damped springs (slight overshoot = feels alive).
// Layers: tool pose (hand / bow / throw) -> one-shot clips (use swing, release, equip) -> walk bob, look sway, breathing, landing.
// Hooks: emit('release',tool,power) from tools.js, 'use' (swing), 'tool' (equip). Add a tool look by extending vmPose().
// The arms scene is drawn after the world through renderer.overlays (client/systems/render.js).
import { THREE } from '../../../client/lib/three.js';
import { addLights } from '../../../client/render/Renderer.js';
import { mat } from '../../../client/render/models/character.js';
import { buildBow, buildArrow, buildApple, BOW } from '../../../client/render/models/items.js';
import { SHAPE } from '../../../shared/registry/BlockRegistry.js';
import { smooth, wrapAngle as wrap } from '../../../shared/util/math.js';
import { count } from '../inventory.js';

export default {
  name: 'viewmodel', order: 87, deps: ['ecs', 'player', 'events', 'hotbar', 'atlas', 'registry', 'renderer', 'itemViews'],
  create({ ecs, player, events, hotbar, atlas, registry, renderer, itemViews }) {
    const c = ecs.c, cam = renderer.cam;
const vmScene=new THREE.Scene(),vmCam=new THREE.PerspectiveCamera(70,1,.01,10);addLights(vmScene);
    // vmRoot holds arms + items. For the bow it is mirrored (scale.x=-1): poses are authored once, and the bow ends up on the right
    // side of the screen in the right hand while the left hand draws (three.js flips face winding for mirrored matrices).
    const vmRoot=new THREE.Group();vmScene.add(vmRoot);
    const V3=(x,y,z)=>new THREE.Vector3(x,y,z),ARM=.46;                // visible arm length (forearm + cuff), metres
    const SH={r:V3(.4,-.5,-.1),l:V3(-.4,-.5,-.1)};                  // shoulders, just below the bottom corners of the view
    const IDLE_R=V3(.27,-.21,-.5),HIDE_L=V3(-.3,-.8,-.45),BOW_S=.85,FRONT=V3(-.026,.062,-.08);   // resting right hand, left hand parked below the view, bow scale
    function vmArm(){
      const g=new THREE.Group(),skin=new THREE.Mesh(new THREE.BoxGeometry(.11,.11,ARM),mat(0xc68e6b));
      skin.position.z=ARM/2;g.add(skin);g.skin=skin;vmRoot.add(g);return g;                // forearm along +z, hand at z=ARM
    }
    // the arms match the character (game/avatar 'avatar:changed'): slim arms are 3/4 as wide; colour = its forearm
    events.on('avatar:changed',(e,m)=>{
      if(e!==player)return;
      const [x,y]=[44,20+m.dims.size-3],d=m.canvas.getContext('2d').getImageData(x,y,1,1).data,col=(d[0]<<16)|(d[1]<<8)|d[2];
      for(const a of [vm.r,vm.l]){const mt=a.skin.material;mt.color.setHex(col);if(mt.userData.base)mt.userData.base.setHex(col);a.skin.scale.x=m.dims.armW/4}   // tintObject keeps the base colour in userData
    });
    const vm={r:vmArm(),l:vmArm(),item:new THREE.Group(),bowHolder:new THREE.Group(),apple:null,block:null,kind:'',
      t:0,swing:0,rel:null,eq:0,lastYaw:0,lastPitch:0};
    vmRoot.add(vm.item,vm.bowHolder);
    // bow + arrow (bow-local: limbs along y, belly +z; rotated so the belly faces forward)
    vm.bow=buildBow();vm.bow.rotation.set(0,Math.PI,0);vm.bowHolder.add(vm.bow);vm.bowHolder.scale.setScalar(BOW_S);
    vm.arrow=buildArrow();vm.bow.add(vm.arrow);
    // springs: x chases target; k = stiffness, z = damping ratio (<1 overshoots a little)
    const spring=(x,y,z)=>({x:V3(x,y,z),v:V3(0,0,0)});
    function springTo(s,target,dt,k=170,z=.72){
      const c=2*Math.sqrt(k)*z,n=Math.max(1,Math.ceil(dt/.008)),h=dt/n,a=V3(0,0,0);
      for(let i=0;i<n;i++){a.copy(target).sub(s.x).multiplyScalar(k).addScaledVector(s.v,-c);s.v.addScaledVector(a,h);s.x.addScaledVector(s.v,h)}
    }
    const S_={rh:spring(.32,-.32,-.5),lh:spring(-.32,-.7,-.4),bowRot:spring(0,0,0),itemRot:spring(0,0,0),sway:spring(0,0,0),eq:spring(0,0,0),turn:spring(0,0,0)};   // eq: where the hand is on its way (taking something out, landing); turn: how the thing in it still swings
    const ease=k=>1-(1-k)*(1-k),hump=(t,a,b,c,d)=>smooth(a,b,t)*(1-smooth(c,d,t)),noise=t=>Math.sin(13.1*t)+.6*Math.sin(17.7*t+1)+.4*Math.sin(23.3*t+2);
    function setHeldItem(){
      const t=hotbar.current();vm.item.clear();vm.kind=t.viewmodel==='bow'?'bow':t.viewmodel==='throw'?'throw':'hand';
      if(t.kind==='liquid'||t.kind==='bucket'){const m=itemViews.held(t);m.position.copy(FRONT);m.rotation.set(.35,.75,.12);m.scale.setScalar(.75);vm.bucket=t.kind==='bucket'?m:null;vm.item.add(m)}
  if(t.kind==='block'){
    if(itemViews.stalk(t)){const c=atlas.blockModel(t.block,.27);c.position.set(-.012,registry.shape[t.block]===SHAPE.TORCH?.1:.125,-.03);c.rotation.set(.12,.5,.1);vm.item.add(c)}   // the stalk in the fist
    else{const s=registry.shape[t.block],c=atlas.blockModel(t.block,.2,registry.shownState(t.block));c.position.copy(FRONT);if(s===SHAPE.SLAB||s===SHAPE.LAYER)c.position.y+=.045;c.rotation.set(.35,.75,.12);vm.item.add(c)}}
  else if(t.kind==='sword'||t.model&&!['bow','apple'].includes(t.model)){const h=itemViews.held(t);if(h){h.position.set(0,0,-.03);h.rotation.set(2.5,.15,.3);vm.item.add(h)}}
  else if(t.kind==='food'){const m=buildApple(t.name==='baked_apple');m.scale.setScalar(.42);m.position.copy(FRONT);m.rotation.y=.6;vm.item.add(m)}
  else{const p=itemViews.pixels(t);if(p){p.position.set(-.012,.05,-.03);p.rotation.set(-.15,.45,.12);vm.item.add(p)}}
      if(vm.kind=='throw'){vm.apple=buildApple();vm.apple.scale.setScalar(.42);vm.apple.rotation.y=.6;vm.apple.position.copy(FRONT);vm.item.add(vm.apple)}
      vm.bowHolder.visible=vm.kind=='bow';vmRoot.scale.x=vm.kind=='bow'?-1:1;
    }
    events.on('tool',()=>{setHeldItem();S_.eq.x.set(.03,-.34,.05);S_.eq.v.set(0,0,0);S_.turn.x.set(.35,-.8,.3);S_.turn.v.set(0,0,0);vm.swing=0});   // equip: comes up from below, turned away, swings in a little too far and settles
    events.on('use',()=>{if(vm.kind=='hand'&&!(vm.put>0))vm.swing=1e-4});
    events.on('placing',(it,at)=>{if(at)vm.put=1e-4});   // placing: a push forward with the open palm; the block leaves, the next one pops into the hand
    events.on('release',(t,power)=>{vm.rel={t:0,power,kind:vm.kind,from:S_.rh.x.clone()}});
    // target pose for the current tool. Returns {rh, lh, lhShow, bowPos, bowRot, nock, arrow}
    function vmPose(d){
      const p=d?Math.min(1,.25+d.t*.75):0,dt0=d?d.t:0;
      if(vm.kind=='bow'){
        if(!d)return {rh:IDLE_R.clone(),lh:V3(-.26,-.23,-.6),bowRot:V3(-.15,1.0,.4),nock:0,arrow:false};
        const pull=ease(Math.max(0,Math.min(1,(dt0-.1)/.9)));
        return {rh:IDLE_R.clone(),lh:V3(-.25,-.19,-.8),bowRot:V3(0,.2,.3),nock:-(.04+.27*pull)*Math.min(1,dt0/.15),arrow:dt0>.12,pull,
          shake:.0015+.006*Math.min(1,Math.max(0,(dt0-1)/1.2))};
      }
      if(vm.kind=='throw'){
        if(!d)return {rh:V3(.27,-.22,-.5),lh:HIDE_L.clone()};
        const w=ease(Math.min(1,dt0/.6));                                      // wind-up: hand back over the shoulder, left arm points at the target
        return {rh:V3(.27+.08*w,-.22+.2*w,-.5+.14*w),lh:HIDE_L.clone().lerp(V3(-.2,-.15,-.58),w),wind:w,
          shake:.001+.005*Math.min(1,Math.max(0,(dt0-.8)/1.2))};
      }
      return {rh:IDLE_R.clone(),lh:HIDE_L.clone()};
    }
    // release clips (one-shot, time in s). Return hand position override or null when done.
    function relClip(r,dt){
      r.t+=dt;const t=r.t,pw=r.power;
      if(r.kind=='bow'){
        const k=Math.min(1,t/.08),out=V3(.21,-.13,-.4);                       // drawing hand flies back and out past the cheek
        if(t<.08)return r.from.clone().lerp(out,ease(k));
        return t<.5?null:(vm.rel=null,null);
      }
      if(r.kind=='throw'){                                                     // whip forward, follow through down and across
        const K=[[0,r.from],[.09,V3(.04,-.1,-.72)],[.24,V3(-.15,-.52,-.46)],[.3,V3(-.15,-.6,-.46)]];
        if(t>=K[K.length-1][0]){vm.rel=null;return null}
        let i=0;while(t>K[i+1][0])i++;const s=(t-K[i][0])/(K[i+1][0]-K[i][0]),e=i==0?s*s:s*(2-s);
        return K[i][1].clone().lerp(K[i+1][1],e);
      }
      vm.rel=null;return null;
    }
    const back=u=>1+2.7*(u-1)**3+1.7*(u-1)**2;   // overshoots, then settles at 1
    const ZAX=V3(0,0,1);   // arm orientation in vmRoot space (lookAt would work in world space and break under the mirror)
    function placeArm(arm,sh,hand){const d=hand.clone().sub(sh).normalize();arm.position.copy(hand).addScaledVector(d,-ARM);arm.quaternion.setFromUnitVectors(ZAX,d)}
    
    events.on('atlas',()=>{if(vm.kind)setHeldItem()});
    function render(R){
      if(!vmScene.visible)return;
      vmCam.aspect=cam.aspect;vmCam.updateProjectionMatrix();
      R.autoClear=false;R.clearDepth();R.render(vmScene,vmCam);R.autoClear=true;
    }
    renderer.overlays.push(render);
    return {
      root:vmRoot, render,
      update(dt){
        const v=c.view.get(player),m=c.model.get(player),d=c.drawing.get(player),show=v.cur<.8&&!v.hands&&!c.climb.has(player)&&!c.emote.has(player);if(show&&!vm.was)S_.eq.x.set(.04,-.34,.06);vm.was=show;   // after free hands (body.js) it comes up from below
        vmScene.visible=show;vm.t+=dt;
        if(!vm.kind)setHeldItem();
        // camera FOV narrows while drawing the bow (and eases back)
        const want=70+(v.fov||0)-(vm.kind=='bow'&&d?10*ease(Math.min(1,Math.max(0,(d.t-.1)/.9))):0);
        if(Math.abs(cam.fov-want)>.01){cam.fov+=(want-cam.fov)*Math.min(1,dt*(want<cam.fov?6:4));cam.updateProjectionMatrix()}
        if(!show)return;
        const holdAim=!d&&vm.rel&&vm.rel.kind=='bow'&&vm.rel.t<.45,P=holdAim?{...vmPose({t:.2}),arrow:false,nock:0}:vmPose(d);   // keep the bow up right after a shot
        // layers: look sway (hands lag behind camera turns), walk bob, breathing, landing, equip
        const dy=wrap(v.yaw-vm.lastYaw),dp=v.pitch-vm.lastPitch;vm.lastYaw=v.yaw;vm.lastPitch=v.pitch;
        const lim=(x,a)=>Math.max(-a,Math.min(a,x)),inv=1/Math.max(dt,1e-3);
        const b=c.body.get(player);springTo(S_.sway,V3(lim(dy*inv*.007,.04),lim(-dp*inv*.007,.035)-lim((b.ground?0:b.vy)*.0022,.022),0),dt,90,.7);   // the hand is late in the air, too
        if(m.tk<=dt*1.5&&vm.tk>m.tk)S_.eq.v.y-=.2;if(m.lt<=dt*1.5&&vm.lt>m.lt){S_.eq.v.y-=.55*(m.ll||0);S_.turn.v.x-=1.6*(m.ll||0)}vm.tk=m.tk;vm.lt=m.lt;   // take-off and landing push it down, it comes up by itself
        springTo(S_.eq,V3(0,0,0),dt,120,.55);springTo(S_.turn,V3(0,0,0),dt,130,.42);
        const move=smooth(.1,.9,m.sp),run=smooth(2.6,4.4,m.sp),f=m.phase,amp=move*(1+.45*run)*(d?.3:1);   // walk/run bob, kept small (nobody gets sick): the hand rises with every step and sways with every other one, the thing in it turns against that
        const off=V3(.0075*Math.sin(f)*amp,(.006*Math.cos(2*f)-.003)*amp+.004*Math.sin(vm.t*2),.004*Math.cos(f)*amp)
          .add(S_.sway.x).add(S_.eq.x);off.x*=vmRoot.scale.x;   // sway/bob keep their screen direction when mirrored
        // right hand
        let rh=vm.rel?relClip(vm.rel,dt):null;
        if(vm.kind=='bow'&&(d||holdAim)){                                                   // fingers on the string: follow the nock
          springTo(S_.lh,P.lh,dt,220,.8);springTo(S_.bowRot,P.bowRot,dt,200,.75);
        }else if(vm.kind=='bow'){springTo(S_.lh,P.lh,dt,120,.75);springTo(S_.bowRot,P.bowRot,dt,120,.75)}
        else springTo(S_.lh,P.lh,dt,120,.75);
        // bow: place so the grip sits in the left hand, add recoil after a shot and tremble at full draw
        let nock=P.nock||0;
        if(vm.kind=='bow'){
          const r=vm.rel&&vm.rel.kind=='bow'?vm.rel:null,rt=r?r.t:9,pw=r?r.power:0;
          const rec=Math.exp(-rt*9)*pw,sh=(P.shake||0)*noise(vm.t);
          vm.bowHolder.rotation.set(S_.bowRot.x.x+.24*rec+sh*2,S_.bowRot.x.y+sh*1.5,S_.bowRot.x.z+.08*rec*Math.sin(rt*40));
          const lh=S_.lh.x.clone().add(off).add(V3(sh,sh*.7,-.05*rec));
          vm.bowHolder.position.copy(lh).sub(V3(0,0,-BOW.grip*BOW_S).applyEuler(vm.bowHolder.rotation));   // grip in the left hand
          if(r&&rt<.5)nock=rt<.03?0:-.025*Math.exp(-rt*16)*Math.sin(rt*75);   // string snaps and vibrates
          vm.bow.userData.setNock(nock);vm.arrow.visible=!!P.arrow;vm.arrow.position.z=nock;
          placeArm(vm.l,SH.l,lh);vm.l.visible=true;
          vm.bowHolder.updateMatrixWorld(true);
          if(d&&!rh){vmRoot.updateMatrixWorld(true);const n=vmRoot.worldToLocal(vm.bow.localToWorld(V3(0,0,nock))),idle=IDLE_R.clone().add(off);
            const reach=Math.min(1,d.t/.14);rh=idle.lerp(n,reach*reach*(3-2*reach));}
        }else{const lh=S_.lh.x.clone().add(off);placeArm(vm.l,SH.l,lh);vm.l.visible=lh.y>-.6}
        // right hand: clip/string override, else spring to the pose; swing on use
        if(rh){S_.rh.x.copy(rh);S_.rh.v.set(0,0,0)}else springTo(S_.rh,P.rh,dt,vm.kind=='throw'&&d?140:170,.7);
        const hand=S_.rh.x.clone();if(!rh)hand.add(off);
        if(P.shake&&vm.kind=='throw')hand.addScaledVector(V3(1,.7,.4),P.shake*noise(vm.t+3));
        let sx=0,sy=0,sz=0;
        // use: pulled back, whipped across the view, held for a blink at the end, home a little too far. The thing in the hand turns more than the hand and comes later
        if(vm.swing>0){vm.swing+=dt;const t=vm.swing,w=hump(t,0,.05,.06,.12),h=hump(t,.05,.12,.2,.38),o=hump(t,.32,.39,.41,.52),h2=hump(t,.07,.15,.23,.42);
          hand.add(V3(.045*w-.13*h+.012*o,.06*w-.035*h+.018*o,.05*w-.17*h+.012*o));sx=.35*w-1.15*h2+.14*o;sy=-.2*w+.35*h2-.06*o;sz=-.15*w+.3*h2-.05*o;if(t>=.52)vm.swing=0}
        let ps=1;
        if(vm.put>0){vm.put+=dt;const t=vm.put,k=t/.36,push=t<.07?t/.07:Math.max(0,1-(t-.07)/.2),e=push*push*(3-2*push);hand.add(V3(-.09*e,.075*e,-.2*e));
          const u=Math.max(0,Math.min(1,(t-.13)/.22));ps=t<.05?1:u<=0?.001:back(u);if(k>=1){vm.put=0;ps=1}}
        vm.item.scale.setScalar(ps);
        placeArm(vm.r,SH.r,hand);
        vm.item.position.copy(hand);{const T=S_.turn.x;vm.item.rotation.set(sx+T.x+.018*Math.cos(2*f)*amp+S_.sway.x.y*1.2,sy+T.y-.035*Math.sin(f)*amp-S_.sway.x.x*1.6,sz+T.z+.02*Math.sin(f)*amp+.008*Math.sin(vm.t*1.3))}
        if(vm.apple)vm.apple.visible=count(c.inventory.get(player),'apple')>0;if(vm.bucket)vm.bucket.userData.setLevel((c.inventory.get(player).bucket||0)/30)&&!(vm.rel&&vm.rel.kind=='throw');
      },
    };
  },
};
