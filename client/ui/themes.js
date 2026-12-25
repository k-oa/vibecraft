// The looks of the windows (settings > Interface > Theme; option theme). A theme is only colours and one small pattern for the ground of the window. Most colours are from
// Resurrect 64 by Kerrie Lake (lospec.com/palette-list/resurrect-64), which the owner likes; it is a base, not a law: wood brown and paper cream are our own. Shapes, sizes and places are
// the same in all of them (style.css). What stands over the world (buttons, hotbar, messages, menu words) does not change with the theme.
//   panel ground of the window   side parts at its sides   row, slot, field what lies on it   plate a button   pick chosen or touched   fr the frame: body, lit edge, shaded edge
//   ink, dim words on rows   pInk, pDim on the ground   sInk, sDim on the side parts   btn, btnDim on a button   pickInk on what is chosen   acc the switch that is on   accT the word On   cor the four corners
import { PAPERS, STEAM, THINGS, beltCSS, blueprintCSS } from './papers.js';
const V = 'panel side row slot slotL sunk field ink0 fr frL frD plate plateL plateD pick cor ink dim pInk pDim sInk sDim btn btnDim pickInk acc accL accD accT onT'.split(' ');
const base = { ink0: '#2e222f', sunk: '#2e222f', field: '#2e222f', cor: '#f9c22b', ink: '#ffffff', dim: '#c7dcd0', sInk: '#ffffff', sDim: '#c7dcd0', btn: '#ffffff', btnDim: '#c7dcd0', pickInk: '#ffffff', acc: '#f9c22b', accL: '#fbff86', accD: '#f79617', accT: '#f9c22b', onT: '#4c3e24' };
const soft = (o, list) => list.map(r => [...r.slice(0, 5), o]);   // patterns stay quiet: words stand on them
const planks = soft(.5, [['#dca265', 0, 0, 64, 1], ['#9e5f35', 0, 15, 64, 1], ['#9e5f35', 40, 0, 1, 16], ['#dca265', 41, 1, 1, 14], ['#9e5f35', 6, 5, 14, 1], ['#9e5f35', 22, 9, 10, 1], ['#dca265', 46, 6, 9, 1], ['#dca265', 0, 16, 64, 1], ['#9e5f35', 0, 31, 64, 1], ['#9e5f35', 14, 16, 1, 16], ['#dca265', 15, 17, 1, 14], ['#9e5f35', 24, 22, 18, 1], ['#dca265', 2, 25, 8, 1], ['#9e5f35', 48, 26, 11, 1]]);
const grid = (line, n, m) => [[line, 0, 0, n * m, 1, .5], [line, 0, 0, 1, n * m, .5], ...Array.from({ length: m - 1 }, (_, i) => [[line, 0, (i + 1) * n, n * m, 1, .2], [line, (i + 1) * n, 0, 1, n * m, .2]]).flat()];
export const THEMES = {
  paper: { name: 'Paper', panel: '#f1ddb8', side: '#6b3a2c', row: '#fdf4dc', slot: '#fdf4dc', slotL: '#c4a677', sunk: '#c4a677', field: '#3f211c', fr: '#8f4f35', frL: '#c0763f', frD: '#5a2f26', plate: '#0b5e65', plateL: '#0b8a8f', plateD: '#165a4c', pick: '#fbb954', cor: '#9e4539', ink: '#2e222f', dim: '#6d5647', pDim: '#4a3a33', sDim: '#f1ddb8', pickInk: '#2e222f', acc: '#1ebc73', accL: '#91db69', accD: '#239063', accT: '#165a4c', onT: '#165a4c',
    tex: [40, 40, [['#dcc295', 5, 7, 3, 1, .7], ['#dcc295', 27, 3, 2, 1, .7], ['#fdf4dc', 16, 15, 3, 1, .8], ['#dcc295', 33, 21, 2, 1, .7], ['#dcc295', 11, 29, 2, 1, .7], ['#fdf4dc', 25, 35, 2, 1, .8]]] },
  ...PAPERS,
  ...STEAM,
  dusk: { name: 'Dusk', panel: '#2e222f', side: '#3e3546', row: '#3e3546', slot: '#3e3546', slotL: '#625565', fr: '#7f708a', frL: '#9babb2', frD: '#625565', plate: '#625565', plateL: '#7f708a', plateD: '#3e3546', pick: '#484a77' },
  night: { name: 'Night', panel: '#323353', side: '#2e222f', row: '#484a77', slot: '#484a77', slotL: '#4d65b4', fr: '#4d65b4', frL: '#4d9be6', frD: '#484a77', plate: '#4d65b4', plateL: '#4d9be6', plateD: '#323353', pick: '#6b3e75', dim: '#8fd3ff', sDim: '#8fd3ff', btnDim: '#ffffff',
    tex: [48, 48, [['#8fd3ff', 7, 9, 1, 1], ['#4d65b4', 30, 4, 1, 1], ['#4d65b4', 19, 22, 1, 1], ['#ffffff', 41, 27, 1, 1], ['#4d65b4', 40, 28, 3, 1, .6], ['#4d65b4', 12, 38, 1, 1], ['#4d65b4', 34, 43, 1, 1]]] },
  plum: { name: 'Plum', panel: '#45293f', side: '#2e222f', row: '#6b3e75', slot: '#6b3e75', slotL: '#905ea9', fr: '#905ea9', frL: '#eaaded', frD: '#6b3e75', plate: '#753c54', plateL: '#a24b6f', plateD: '#2e222f', pick: '#831c5d', dim: '#eaaded', sDim: '#eaaded', btnDim: '#fdcbb0',
    tex: [16, 16, [['#753c54', 7, 1, 2, 1, .6], ['#753c54', 6, 2, 4, 2, .6], ['#753c54', 7, 4, 2, 1, .6], ['#753c54', 15, 9, 1, 1, .6], ['#753c54', 0, 9, 1, 1, .6], ['#753c54', 14, 10, 2, 2, .6], ['#753c54', 0, 10, 2, 2, .6], ['#753c54', 15, 12, 1, 1, .6], ['#753c54', 0, 12, 1, 1, .6]]] },
  wood: { name: 'Wood', panel: '#c98d52', side: '#5a3527', row: '#ecc68d', slot: '#ecc68d', slotL: '#9e5f35', sunk: '#9e5f35', field: '#3a2019', fr: '#a8612f', frL: '#e3a45f', frD: '#6b3f2a', plate: '#7a4a2e', plateL: '#a8703f', plateD: '#5a3527', pick: '#1f7a55', cor: '#fbff86', ink: '#3a2019', dim: '#6b3f2a', pDim: '#2e1a14', sDim: '#ecc68d', btnDim: '#f7dfb4', pickInk: '#ffffff', accT: '#165a4c', tex: [64, 32, planks] },
  blueprint: { name: 'Blueprint', panel: '#4d65b4', side: '#323353', row: '#323353', slot: '#484a77', slotL: '#8fd3ff', fr: '#c7dcd0', frL: '#ffffff', frD: '#9babb2', plate: '#484a77', plateL: '#8fd3ff', plateD: '#323353', pick: '#0b5e65', dim: '#8fd3ff', pDim: '#ffffff', sDim: '#8fd3ff', btnDim: '#8fd3ff', acc: '#8fd3ff', accL: '#ffffff', accD: '#4d9be6', accT: '#8fd3ff', onT: '#4d65b4', tex: [32, 32, grid('#4d9be6', 8, 4)], css: blueprintCSS },
  mat: { name: 'Cutting mat', panel: '#165a4c', side: '#313638', row: '#313638', slot: '#313638', slotL: '#547e64', fr: '#9e4539', frL: '#e6904e', frD: '#7a3045', plate: '#9e4539', plateL: '#cd683d', plateD: '#7a3045', pick: '#0b5e65', dim: '#b2ba90', pDim: '#cddf6c', sDim: '#b2ba90', btnDim: '#ffffff', tex: [32, 32, grid('#239063', 8, 4)] },
  stone: { name: 'Stone', panel: '#9babb2', side: '#313638', row: '#c7dcd0', slot: '#c7dcd0', slotL: '#7f708a', sunk: '#7f708a', fr: '#625565', frL: '#7f708a', frD: '#3e3546', plate: '#625565', plateL: '#7f708a', plateD: '#3e3546', pick: '#4d65b4', ink: '#2e222f', dim: '#3e3546', pDim: '#2e222f', acc: '#fb6b1d', accL: '#fbb954', accD: '#b33831', accT: '#6e2727',
    tex: [32, 24, soft(.4, [['#7f708a', 0, 11, 32, 1], ['#7f708a', 0, 23, 32, 1], ['#7f708a', 15, 0, 1, 11], ['#7f708a', 31, 12, 1, 11], ['#c7dcd0', 0, 0, 15, 1], ['#c7dcd0', 16, 0, 16, 1], ['#c7dcd0', 0, 12, 31, 1]])] },
};
const full = k => { const t = { ...base, ...(THEMES[k] || THINGS[k]) }; t.pInk ||= t.ink; t.pDim ||= t.dim; return t; };
const picture = ([w, h, parts]) => `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${parts.map(([c, x, y, a, b, o = 1]) => `<rect fill="${c}" x="${x}" y="${y}" width="${a}" height="${b}" opacity="${o}"/>`).join('')}</svg>`)}') 0 0/calc(var(--d)*${w}) calc(var(--d)*${h})`;
let sheet = null, now = null; const made = {};
/** papers named here stand first in the settings */
export const PAPER_NAMES = ['paper', ...Object.keys(PAPERS)];
/** the groups of the bag (Hud.js) and the material each has when every tab has its own (option tabThemes); 'all' keeps the chosen theme */
export const TAB_THEMES = { tools: 'brass', land: 'map', plants: 'herbarium', build: 'wood', machine: 'blueprint', creator: 'wardrobe' };
let belt = null;
/** the hotbar is a belt, or plain glass */
export const setBelt = on => { document.documentElement.dataset.bar = on ? 'belt' : 'glass'; if (on && !belt) { document.head.append(belt = document.createElement('style')); belt.textContent = beltCSS(); } };
/** light pages by night: 0 = day, 1 = night; the page gets the light of a candle (style.css .night) */
export const candle = v => { const r = document.documentElement; r.classList.toggle('night', v > .05); r.style.setProperty('--night', v.toFixed(2)); };
const bright = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return r * .3 + g * .6 + b * .1 > 140; };
/** the windows take this theme's colours at once */
export function setTheme(k) {
  if (!THEMES[k] && !THINGS[k]) k = 'paper'; if (k === now) return; now = k; const t = full(k); if (!sheet) document.head.append(sheet = document.createElement('style'));
  document.documentElement.classList.toggle('lightpage', bright(t.panel));
  sheet.textContent = made[k] ||= `.sheet,.bagbox,.panel,.moods,#creator .cr-panel,#creator .cr-tool{${V.map(v => `--${v}:${t[v]}`).join(';')};--tex:${t.tex ? picture(t.tex) : 'linear-gradient(transparent,transparent)'};color:var(--ink)}.panel{--tex:linear-gradient(transparent,transparent)}` + (t.css ? t.css() + (['black', 'brass', 'blueprint', 'wardrobe'].includes(k) ? '' : '.about li .gl{--t2:var(--ink)}') : '');
}
/** a small picture of the theme for the button that chooses it */
export const themeSample = k => { const t = full(k); return `<i style="background:${t.tex ? picture(t.tex) + ',' : ''}${t.panel};box-shadow:inset 0 0 0 var(--d) ${t.ink0},inset 0 0 0 calc(var(--d)*3) ${t.fr}">${[t.side, t.row, t.plate, t.pick, t.acc].map(c => `<u style="background:${c}"></u>`).join('')}</i>`; };
/** what has to be readable on what (tests) */
export const readable = () => [...Object.keys(THEMES), ...Object.keys(THINGS)].flatMap(k => { const t = full(k); return [['ink', 'row'], ['dim', 'row'], ['pInk', 'panel'], ['pDim', 'panel'], ['sInk', 'side'], ['sDim', 'side'], ['sDim', 'field'], ['btn', 'plate'], ['btnDim', 'plate'], ['pickInk', 'pick'], ['accT', 'row']].map(([a, b]) => [k, a, b, t[a], t[b]]); });
