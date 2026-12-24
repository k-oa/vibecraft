// Short made-up sounds of effort, joy and pain (Sound.js 'voice'). How high: the character's build. Everybody on screen has a voice; the others' is worked out from what
// their bodies do. Option: voice.
import { MOVES, M } from '../../combat/shared.js';
export default {
  name: 'voice', order: 88.5, deps: ['ecs', 'player', 'events', 'sound', 'options', 'net', 'resources', 'system:combat', 'system:life'],
  create({ ecs, player, events, sound, options, net, resources, 'system:combat': combat, 'system:life': life }) {
    const c = ecs.c, A = resources.appearance, S = new WeakMap(); let quiet = 0;
    const tone = e => { const a = c.appearance.get(e); if (!a) return 220; const size = A.sizes[a.size] || 12, female = A.genders[a.gender]?.id === 'female'; return (female ? 330 : 205) * (12 / (typeof size === 'number' ? size : size.size || 12)) ** .8 * (.95 + (a.hair * 7 % 10) / 100); };
    /** say(e, 'ha' | 'heavy' | 'hup' | 'oof' | 'ugh' | 'yay' | 'hm' | 'aah', volume) */
    function say(e, v, vol = 1, rest = .12) { if (!options.values.voice) return; if (e === player) { if (quiet > 0) return; quiet = rest; } const p = c.transform.get(e)?.pos; if (p) sound.play('voice', { v, f: tone(e), x: p.x, y: p.y + 1.5, z: p.z, vol: (e === player ? .5 : .7) * vol, gap: 30, far: 26 }); }
    net.on('faint', () => { quiet = 0; say(player, 'aah', 1, 2); });
    return {
      say,
      update(dt) {
        quiet -= dt;
        for (const [e, m] of c.model) {
          if (m.goblin || m.mime || !(e === player || c.player?.has(e)) || c.studio?.has(e)) continue; const b = c.body.get(e); if (!b) continue; let s = S.get(m); if (!s) S.set(m, s = { act: null, ground: true, vy: 0, hp: 10, em: -1, leap: null, g: null }); const a = combat.acts.get(e), me = e === player, L = life.of(m);
          if (a && a !== s.act && a.mv) { const big = a.mv.dmg >= 9, i = MOVES.indexOf(a.mv); if (i === M.whirlwind || i === M.slam || i === M.finish || big) say(e, 'heavy', 1, .5); else if (i !== M.flurry && Math.random() < .62) say(e, 'ha', .9); else if (i === M.flurry && Math.random() < .3) say(e, 'ha', .6); } s.act = a || null;
          if (s.ground && !b.ground && b.vy > 4 && !b.wet && !a && Math.random() < .5) say(e, 'hup', .55, .3); if (!s.ground && b.ground && s.vy < -13) say(e, 'oof', .9, .4); s.ground = !!b.ground; s.vy = b.vy;
          const em = c.emote.get(e)?.id ?? -1; if (em !== s.em) { s.em = em; if (em === 0) say(e, 'hm', .8); if (em === 1) say(e, 'yay', 1, 1); } if (L.g !== s.g) { s.g = L.g; if (['laugh', 'joy'].includes(L.g)) say(e, 'yay', .6); else if (['yawn', 'stretch'].includes(L.g)) say(e, 'aah', .35); else if (L.g === 'hum') say(e, 'hm', .5); }
          if (me) { const hp = c.vitals.get(e)?.hp ?? 10; if (hp < s.hp && hp > 0) { quiet = 0; say(e, 'ugh', 1, .5); } s.hp = hp; const l = b.ride?.leap || null; if (l && l !== s.leap) say(e, 'hup', .8); s.leap = l; }
        }
      },
    };
  },
};
