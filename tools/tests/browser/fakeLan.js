// A stand-in for the app's native LAN layer (window.Lan, platform/android/java/app/vibecraft/Lan.java) for browser
// tests: pages of one browser talk over a BroadcastChannel instead of UDP + TCP. Same calls, same poll() events.
(() => {
  const me = Math.random().toString(36).slice(2, 8),
    bc = new BroadcastChannel('fakelan'),
    ev = [],
    found = [];
  let hosting = null,
    nextId = 1,
    hostPeer = null;
  const byPeer = new Map(),
    byId = new Map();
  bc.onmessage = ({ data: d }) => {
    if (d.to && d.to !== me) return;
    if (d.t === 'q' && hosting) bc.postMessage({ t: 'h', to: d.from, from: me, port: 1, fp: hosting, name: 'Host_' + me });
    else if (d.t === 'h') found.push({ ip: d.from, port: d.port, fp: d.fp, name: d.name });
    else if (d.t === 'open' && hosting) {
      const id = nextId++;
      byPeer.set(d.from, id);
      byId.set(id, d.from);
      ev.push('o ' + id + ' ' + d.from);
    } else if (d.t === 'msg') {
      const id = hosting ? byPeer.get(d.from) : 0;
      if (id !== undefined) ev.push('m ' + id + ' ' + d.b);
    } else if (d.t === 'close') {
      globalThis.byes = (globalThis.byes || 0) + 1;
      const id = hosting ? byPeer.get(d.from) : 0;
      if (id !== undefined) ev.push('c ' + id);
    }
  };
  addEventListener('pagehide', () => {
    for (const to of byId.values()) bc.postMessage({ t: 'close', to, from: me });
    if (hostPeer) bc.postMessage({ t: 'close', to: hostPeer, from: me });
  });
  globalThis.Lan = {
    name: () => 'Tester_' + me,
    discover() {
      found.length = 0;
      bc.postMessage({ t: 'q', from: me });
    },
    found: () => JSON.stringify(found),
    host(fp) {
      hosting = fp;
      return 1;
    },
    join(ip) {
      hostPeer = ip;
      bc.postMessage({ t: 'open', to: ip, from: me });
      return true;
    },
    send(id, b) {
      const to = hosting ? byId.get(id) : hostPeer;
      if (to) bc.postMessage({ t: 'msg', to, from: me, b });
    },
    close(id) {
      const to = hosting ? byId.get(id) : hostPeer;
      if (to) bc.postMessage({ t: 'close', to, from: me });
      ev.push('c ' + id);
    },
    poll() {
      const s = ev.join('\n');
      ev.length = 0;
      return s;
    },
    addresses: () => '127.0.0.1',
  };
})();
