// What both sides know about trolls: kinds, moods, what they can be doing (component troll.act) and when a blow lands.
export const KINDS = ['forest', 'rock', 'frost'];
// name: [seconds, moment it strikes]. Server and client count the same time from the moment `n` changes.
const LIST = [['none', 0], ['sit', 0], ['sleep', 0], ['stone', 0], ['wake', 2.4], ['scratch', 2.8], ['sniff', 2.2], ['yawn', 2.6], ['pick', 3], ['puzzled', 2.2], ['happy', 2.4], ['roar', 2.2],
  ['stomp', 1.9, 1.05], ['smash', 3.1, 1.0], ['sweep', 1.8, .85], ['shake', 3, .7], ['swat', 1.7, 1.05],
  ['grab', 1.7, .85], ['eat', 3.9, 3.4], ['chew', 3.2, 2.3], ['toss', 1.7, 1.05], ['throw', 2.3, 1.35], ['topple', 6, 1], ['ouch', 1.4], ['dance', 3.6], ['wave', 2.2], ['belly', 2.6]];
export const ACT = Object.fromEntries(LIST.map((l, i) => [l[0], i])), DUR = LIST.map(l => l[1]), HIT = LIST.map(l => l[2] || 0), NAMES = LIST.map(l => l[0]);
// mood: how things stand right now. temper: what kind of day it is having
export const MOOD = { calm: 0, angry: 1, friend: 2 };
export const TEMPER = { neutral: 0, hungry: 1, playful: 2 }, TEMPERS = Object.keys(TEMPER);
// speech bubbles (pictures: client/render/models/bubble.js)
export const TSAY = ['', 'prey', 'meat', 'belly', 'what', 'shoo', 'angry', 'laugh', 'heart', 'apple', 'music', 'star', 'sleep', 'alert', 'tear'], SAY = Object.fromEntries(TSAY.map((n, i) => [n || 'none', i]));
// the glowing places where a blade goes deep (client/model.js knows where they are); troll.spot = the one that shows, 0 none
export const SPOTS = 3;
export const STAB = { least: 5, most: 17, weak: 2.4, raise: .6 };   // damage of a quick and of a full stab, how much more in a glowing place, seconds to raise the sword
export const ROCK = { g: 13, r: 1.2, speed: 15 };                   // a thrown boulder
export const WRIGGLE = 9;                                           // presses to get out of its hand
