// Codec and schema tests (node tools/tests/codec.test.mjs): round trips, sanitising, module declarations.
import { check } from './kit.mjs';
import { compile, Writer, Reader, list, opt } from '../../shared/net/codec.js';
import { GameSchema } from '../../shared/net/Schema.js';
import { loadModules } from '../../vanilla/modules.js';
const { ok, end } = check('codec');
const rt = (schema, v) => {
  const c = compile(schema),
    w = new Writer(4);
  c.write(w, v);
  return c.read(new Reader(w.finish()));
};
const v = rt({
  a: 'u8',
  b: 'i32',
  c: 'f64',
  s: 'str',
  l: list({ x: 'u16' }),
  o: opt('str'),
  n: opt('u8'),
  t: 'f32[]',
  i: 'i32[]',
  ok: 'bool'
}, {
  a: 300,
  b: -5,
  c: 1.25,
  s: 'héllo 🔥',
  l: [{ x: 1 }, { x: 2 }],
  o: 'yes',
  n: null,
  t: new Float32Array([1, NaN, 3]),
  i: [1, -2, 3],
  ok: 1
});
ok(v.a === 255 && v.b === -5 && v.c === 1.25 && v.s === 'héllo 🔥',
  'numbers clamp to their type, strings keep unicode');
ok(v.l.length === 2 && v.l[1].x === 2 && v.o === 'yes' && v.n === null && v.ok === true, 'lists, optionals, bools');
ok(v.t instanceof Float32Array && v.t[1] === 0 && v.i instanceof Int32Array && v.i[1] === -2,
  'typed arrays round trip; NaN decodes as 0');
let threw = false;
try {
  compile({ a: 'u32[]' }).read(new Reader(new Uint8Array([255, 255, 255, 0]).buffer));
} catch (e) {
  threw = true;
}
ok(threw, 'a truncated message throws instead of reading garbage');
threw = false;
try {
  new GameSchema([{
    name: 'x',
    messages: {
      m: {
        dir: 'c2s',
        fields: { $type: 'u8' }
      }
    }
  }]);
} catch (e) {
  threw = true;
}
ok(threw, 'field names starting with $ are refused ($type is the message name)');
threw = false;
try {
  new GameSchema([{
    name: 'a',
    components: {
      pos: {}
    }
  }, {
    name: 'b',
    components: {
      pos: {}
    }
  }]);
} catch (e) {
  threw = /defined twice/.test(e.message);
}
ok(threw, 'two modules declaring the same component is an error naming the module');
const g1 = await loadModules(null),
  g2 = await loadModules(null, [...g1.manifests.map(m => m.name)].reverse());
ok(g1.schema.fingerprint === g2.schema.fingerprint,
  'the module order in vanilla/modules.js does not change the protocol: ' + g1.schema.fingerprint);
const g3 = await loadModules(null, g1.manifests.map(m => m.name).filter(n => n !== 'combat' && n !== 'goblins' &&
  n !== 'trolls' && n !== 'mimes' && n !== 'feel' && n !== 'zoo' && n !== 'buried' && n !== 'succubi' && n !==
  'mermaids'));
ok(g3.schema.fingerprint !== g1.schema.fingerprint,
  'removing a module changes the fingerprint (clients and servers must match)');
threw = false;
try {
  await loadModules(null, ['fire']);
} catch (e) {
  threw = /requires module/.test(e.message);
}
ok(threw, 'a module whose requirements are missing is refused with a clear error');
const s = g1.schema,
  buf = s.encode('blocks', {
    xyz: new Int32Array([1, 2, 3]),
    cells: new Uint32Array([7])
  }),
  m = s.decode(buf, 's2c');
ok(m.$type === 'blocks' && m.xyz[2] === 3 && m.cells[0] === 7, 'messages round trip by name');
threw = false;
try {
  s.decode(buf, 'c2s');
} catch (e) {
  threw = true;
}
ok(threw, 'a server refuses server-to-client messages');
end();
