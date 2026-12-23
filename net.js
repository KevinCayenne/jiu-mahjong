// 房間連線：訊息先用房號衍生的金鑰加密，再經公共 MQTT 轉送站廣播給同桌的人。
// 轉送站只看得到亂碼；同時連三站，有一站通就能玩；第三站走 443，給會擋特殊埠的公司網路。要換成自架的 broker 改 RELAYS 即可。
/* global mqtt */
const local = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('relay');
const RELAYS = local ? local.split(',') : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://mqtt.eclipseprojects.io:443/mqtt'];

const enc = new TextEncoder(), dec = new TextDecoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const rid = (n = 16) => hex(crypto.getRandomValues(new Uint8Array(n / 2)));

const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = () => [...crypto.getRandomValues(new Uint32Array(8))].map(x => ABC[x % ABC.length]).join('');
export const cleanCode = s => { const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 8 ? c : ''; };

export async function openRoom(code, pid, onMsg) {
  const topic = 'jiu16/' + hex(await crypto.subtle.digest('SHA-256', enc.encode('topic:' + code))).slice(0, 32);
  const raw = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('jiu16:' + topic), iterations: 150000 },
    raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

  const got = new Set();
  const net = { echo: 0, upSince: 0, get up() { return links.some(c => c.connected); }, send, close, kick: () => links.forEach(l => l.reconnect()) };
  async function receive(buf) {
    try {
      const b = new Uint8Array(buf);
      const m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12))));
      if (m.f === pid) { net.echo = Date.now(); return; }
      if (got.has(m.i)) return;
      got.add(m.i); if (got.size > 400) got.delete(got.values().next().value);
      onMsg(m);
    } catch { /* 不是同一把鑰匙加密的就忽略 */ }
  }
  let chain = Promise.resolve(); // 加密是非同步，排隊送出才不會亂序
  function send(m) {
    chain = chain.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ ...m, f: pid, i: rid() }))));
      const out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12);
      for (const l of links) if (l.connected) l.publish(topic, out, { qos: 0 });
    }).catch(() => {});
    return chain;
  }
  function close() { chain.then(() => links.forEach(l => l.end())); }

  const links = RELAYS.map(url => {
    const l = mqtt.connect(url, { clientId: 'jiu_' + rid(), clean: true, keepalive: 20, reconnectPeriod: 1500, connectTimeout: 8000 });
    l.on('connect', () => l.subscribe(topic, { qos: 0 }, () => { net.upSince ||= Date.now(); net.onUp && net.onUp(); }));
    l.on('close', () => { if (!net.up) net.upSince = 0; });
    l.on('message', (_, buf) => receive(buf));
    l.on('error', () => {});
    return l;
  });
  // 手機切回前景時馬上重連，不等退避時間
  const wake = () => { if (!document.hidden) links.forEach(l => { if (!l.connected && !l.disconnecting) l.reconnect(); }); };
  document.addEventListener('visibilitychange', wake); addEventListener('online', wake);
  return net;
}
