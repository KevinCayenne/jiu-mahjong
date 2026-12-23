// 台灣 16 張麻將規則引擎。純邏輯，不碰畫面與網路，Node 可直接匯入測試。
// 牌的編號：0-8 萬、9-17 筒、18-26 條、27-30 東南西北、31-33 中發白、34-41 花（春夏秋冬梅蘭竹菊）
// 面子：{t:'c' 吃 | 'p' 碰 | 'k' 明槓 | 'a' 暗槓, k:起始牌, x:吃/碰進來的牌, f:來源座位}

export const WINDS = ['東', '南', '西', '北'];
const NUM = '一二三四五六七八九';
export const tileName = k => k < 27 ? NUM[k % 9] + '萬筒條'[k / 9 | 0] : '東南西北中發白春夏秋冬梅蘭竹菊'[k - 27];
export const DEAD = 16; // 王牌：牆剩 16 張就流局
export const PRESETS = [[30, 10], [50, 20], [100, 20]];

const count = h => { const c = Array(34).fill(0); for (const k of h) if (k < 34) c[k]++; return c; };
const byKind = (a, b) => a - b;

// ---------- 向聽數 ----------
const memo = new Map();
function best(c, o, n) { // 單一花色能組成的 [面子][搭子]，j=1 表示已留一對將
  const hon = n === 7;
  let key = hon ? 1e3 : 0; // 字牌另闢一段鍵值，避免與數牌相撞
  for (let i = 0; i < n; i++) key = key * 5 + c[o + i];
  let r = memo.get(key);
  if (r) return r;
  const a = c.slice(o, o + n);
  r = [Array(6).fill(-1), Array(6).fill(-1)];
  const go = (i, m, p, j) => {
    while (i < n && !a[i]) i++;
    if (i >= n) { if (r[j][m] < p) r[j][m] = p; return; }
    const take = (x, y, z, f) => { a[x]--; a[y]--; if (z >= 0) a[z]--; f(); a[x]++; a[y]++; if (z >= 0) a[z]++; };
    if (m < 5 && a[i] > 2) take(i, i, i, () => go(i, m + 1, p, j));
    if (m < 5 && !hon && i < n - 2 && a[i + 1] && a[i + 2]) take(i, i + 1, i + 2, () => go(i, m + 1, p, j));
    if (a[i] > 1) {
      if (!j) take(i, i, -1, () => go(i, m, p, 1));
      if (p < 5) take(i, i, -1, () => go(i, m, p + 1, j));
    }
    if (!hon && p < 5) {
      if (i < n - 1 && a[i + 1]) take(i, i + 1, -1, () => go(i, m, p + 1, j));
      if (i < n - 2 && a[i + 2]) take(i, i + 2, -1, () => go(i, m, p + 1, j));
    }
    const t = a[i]; a[i] = 0; go(i + 1, m, p, j); a[i] = t;
  };
  go(0, 0, 0, 0);
  memo.set(key, r);
  return r;
}
export function shanten(c, M) { // M：還要在手裡湊幾組面子；-1 代表胡牌
  let f = [Array(6).fill(-1), Array(6).fill(-1)];
  f[0][0] = 0;
  for (const [o, n] of [[0, 9], [9, 9], [18, 9], [27, 7]]) {
    const g = best(c, o, n), h = [Array(6).fill(-1), Array(6).fill(-1)];
    for (let j = 0; j < 2; j++) for (let m = 0; m < 6; m++) if (f[j][m] >= 0)
      for (let i = 0; i + j < 2; i++) for (let q = 0; q + m < 6; q++) if (g[i][q] >= 0)
        h[i + j][m + q] = Math.max(h[i + j][m + q], f[j][m] + g[i][q]);
    f = h;
  }
  let s = 99;
  for (let j = 0; j < 2; j++) for (let m = 0; m <= M; m++) if (f[j][m] >= 0)
    s = Math.min(s, 2 * (M - m) - Math.min(f[j][m], M - m) - j);
  return s;
}
const need = P => 5 - P.melds.length;
const wins = (c, M) => shanten(c, M) === -1;
export function waits(hand, M) {
  const c = count(hand), r = [];
  if (shanten(c, M) !== 0) return r;
  for (let k = 0; k < 34; k++) if (c[k] < 4) { c[k]++; if (wins(c, M)) r.push(k); c[k]--; }
  return r;
}

// ---------- 算台 ----------
function decompose(c) {
  const out = [];
  const go = (i, sets, pair) => {
    while (i < 34 && !c[i]) i++;
    if (i === 34) { out.push({ pair, sets: sets.slice() }); return; }
    if (c[i] > 2) { c[i] -= 3; sets.push({ t: 'p', k: i }); go(i, sets, pair); sets.pop(); c[i] += 3; }
    if (i < 27 && i % 9 < 7 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--; sets.push({ t: 'c', k: i });
      go(i, sets, pair); sets.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
    }
  };
  for (let k = 0; k < 34; k++) if (c[k] > 1) { c[k] -= 2; go(0, [], k); c[k] += 2; }
  return out;
}
export function score({ hand, melds, flowers, w, self, sw, rw, f = {} }) {
  const open = melds.filter(m => m.t !== 'a').length, closed = !open;
  const before = hand.slice(); before.splice(before.lastIndexOf(w), 1);
  const ws = waits(before, 5 - melds.length);
  let top = null;
  for (const d of decompose(count(hand))) {
    const L = [], add = (name, tai) => L.push([name, tai]);
    const all = [...d.sets, ...melds];
    const trips = all.filter(s => s.t !== 'c').map(s => s.k);
    if (f.tian) add('天胡', 16); else if (f.di) add('地胡', 16);
    if (self && closed) add('門清自摸', 3); else if (self) add('自摸', 1); else if (closed) add('門清', 1);
    if (f.rob) add('搶槓', 1);
    if (f.kan) add('槓上開花', 1);
    if (f.last) add(self ? '海底撈月' : '河底撈魚', 1);
    if (open === 5 && !self) add('全求人', 2);
    else if (ws.length === 1 && !f.tian) add('獨聽', 1);
    const two = d.sets.some(s => s.t === 'c' && (s.k === w && w % 9 !== 6 || s.k + 2 === w && s.k % 9 !== 0));
    if (all.every(s => s.t === 'c') && !self && !flowers.length && d.pair < 27 && two && ws.length > 1) add('平胡', 2);
    // 字牌
    const dr = trips.filter(k => k > 30), wd = trips.filter(k => k > 26 && k < 31);
    if (dr.length === 3) add('大三元', 8);
    else if (dr.length === 2 && d.pair > 30) add('小三元', 4);
    else dr.forEach(k => add(tileName(k) + '刻', 1));
    if (wd.length === 4) add('大四喜', 16);
    else if (wd.length === 3 && d.pair > 26 && d.pair < 31) add('小四喜', 8);
    else {
      if (wd.includes(27 + rw)) add('圈風 ' + WINDS[rw], 1);
      if (wd.includes(27 + sw)) add('門風 ' + WINDS[sw], 1);
    }
    // 暗刻：放槍胡的那張若只能算在刻子裡，該刻不算暗刻
    let an = melds.filter(m => m.t === 'a').length + d.sets.filter(s => s.t === 'p').length;
    if (!self && d.sets.some(s => s.t === 'p' && s.k === w) && d.pair !== w &&
      !d.sets.some(s => s.t === 'c' && w >= s.k && w <= s.k + 2)) an--;
    if (an === 5) add('五暗刻', 8); else if (an === 4) add('四暗刻', 5); else if (an === 3) add('三暗刻', 2);
    if (trips.length === 5) add('碰碰胡', 4);
    const kinds = [d.pair, ...all.map(s => s.k)];
    const suits = new Set(kinds.filter(k => k < 27).map(k => k / 9 | 0)), honor = kinds.some(k => k > 26);
    if (!suits.size) add('字一色', 16);
    else if (suits.size === 1) honor ? add('混一色', 4) : add('清一色', 8);
    // 花牌
    if (flowers.length === 8) add('八仙過海', 8);
    else for (const [o, name] of [[34, '春夏秋冬'], [38, '梅蘭竹菊']]) {
      if ([0, 1, 2, 3].every(i => flowers.includes(o + i))) add('花槓 ' + name, 2);
      else if (flowers.includes(o + sw)) add('正花 ' + tileName(o + sw), 1);
    }
    const tai = L.reduce((s, x) => s + x[1], 0);
    if (!top || tai > top.tai) top = { tai, list: L };
  }
  return top;
}

// ---------- 牌局流程 ----------
const BOTS = ['電腦中', '電腦發', '電腦白', '電腦春'];
export const blankSeat = () => ({ id: null, name: '', bot: true, score: 0, hand: [], melds: [], flowers: [], river: [], auto: false, miss: 0 });
export function newRoom(host, name) {
  const S = { v: 1, epoch: 1, seq: 0, host, phase: 'lobby', cfg: { p: 0, rounds: 1, think: 20 }, P: [0, 1, 2, 3].map(blankSeat), n: 0, ev: { i: 0 } };
  Object.assign(S.P[0], { id: host, name, bot: false });
  return S;
}
export const seatWind = (S, s) => (s - S.dealer + 4) % 4;
const emit = (S, t, s, k) => { S.ev = { i: S.ev.i + 1, t, s, k }; };
function shuffle(a) {
  const r = new Uint32Array(a.length); globalThis.crypto.getRandomValues(r);
  for (let i = a.length - 1; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function startGame(S) {
  S.P.forEach((p, i) => { p.score = 0; p.miss = 0; p.auto = false; if (!p.id) { p.bot = true; p.name = BOTS[i]; } });
  S.dealer = S.first = crypto.getRandomValues(new Uint8Array(1))[0] % 4;
  S.rw = 0; S.streak = 0;
  deal(S);
}
export function deal(S, wall) {
  S.wall = wall || shuffle([...Array(136).keys()].map(i => i >> 2).concat([34, 35, 36, 37, 38, 39, 40, 41]));
  S.res = null; S.rdy = []; S.claim = null; S.last = null; S.ban = []; S.kan = false;
  for (const p of S.P) { p.hand = S.wall.splice(0, 16); p.melds = []; p.flowers = []; p.river = []; }
  for (let i = 0; i < 4; i++) {
    const p = S.P[(S.dealer + i) % 4];
    for (let j = 0; j < p.hand.length; j++) while (p.hand[j] > 33) { p.flowers.push(p.hand[j]); p.hand[j] = S.wall.pop(); }
    p.hand.sort(byKind);
  }
  S.turn = S.dealer;
  emit(S, 'deal', S.dealer);
  draw(S);
}
function draw(S, back) {
  const p = S.P[S.turn];
  S.claim = null; S.ban = []; S.kan = !!back; S.drawn = null;
  if (S.wall.length <= DEAD) return exhaust(S);
  let k = back ? S.wall.pop() : S.wall.shift();
  while (k > 33) {
    p.flowers.push(k); emit(S, 'flower', S.turn, k);
    if (S.wall.length <= DEAD) return exhaust(S);
    k = S.wall.pop();
  }
  p.hand.push(k); S.drawn = k; S.phase = 'turn'; S.n++;
}
function exhaust(S) { S.phase = 'over'; S.n++; S.rdy = []; S.res = { type: 'draw' }; emit(S, 'draw', S.turn); }

export function turnOpts(S, s) {
  const p = S.P[s], o = { hu: false, ankan: [], kakan: [] };
  if (S.phase !== 'turn' || S.turn !== s || S.drawn == null) return o;
  const c = count(p.hand);
  o.hu = wins(c, need(p));
  if (S.wall.length > DEAD) {
    for (let k = 0; k < 34; k++) if (c[k] === 4) o.ankan.push(k);
    for (const m of p.melds) if (m.t === 'p' && c[m.k]) o.kakan.push(m.k);
  }
  return o;
}
function claimOpts(S, q, k, from) {
  const p = S.P[q], c = count(p.hand), o = {};
  if (c[k] === 4) return null;
  const n = c[k]; c[k]++; if (wins(c, need(p))) o.hu = true; c[k]--;
  if (S.wall.length > DEAD) { // 海底牌只能胡，不能吃碰
    if (n === 3) o.kan = true;
    if (n > 1) o.pon = true;
    if (q === (from + 1) % 4 && k < 27) {
      const chi = [];
      for (let b = k - 2; b <= k; b++) if (b >= 0 && b / 9 >= (k / 9 | 0) && b % 9 < 7 && (b / 9 | 0) === (k / 9 | 0) &&
        [b, b + 1, b + 2].every(x => x === k || c[x])) chi.push(b);
      if (chi.length) o.chi = chi;
    }
  }
  return Object.keys(o).length ? o : null;
}
const drop = (h, k, n = 1) => { while (n--) h.splice(h.lastIndexOf(k), 1); };
const rank = (S, q, t) => t === 'hu' ? 100 - (q - S.claim.from + 4) % 4 : t === 'kan' || t === 'pon' ? 10 : t === 'chi' ? 5 : 0;

function openClaim(S, from, tile, rob) {
  const opts = {};
  for (let i = 1; i < 4; i++) {
    const q = (from + i) % 4, o = claimOpts(S, q, tile, from);
    if (o && (!rob || o.hu)) opts[q] = rob ? { hu: true } : o;
  }
  if (!Object.keys(opts).length) return false;
  S.claim = { tile, from, rob: !!rob, opts, res: {} };
  S.phase = 'claim'; S.n++;
  return true;
}
function resolve(S) {
  const C = S.claim;
  let top = null, pend = -1;
  for (const q in C.opts) {
    const r = C.res[q];
    if (r) { const v = rank(S, +q, r.t); if (v && (!top || v > top.v)) top = { v, q: +q, r }; }
    else pend = Math.max(pend, ...Object.keys(C.opts[q]).map(t => rank(S, +q, t)));
  }
  if (pend > (top ? top.v : -1)) return;
  if (!top) {
    if (C.rob) { S.turn = C.from; return draw(S, true); }
    S.turn = (C.from + 1) % 4; return draw(S);
  }
  const { q, r } = top, p = S.P[q], k = C.tile, src = S.P[C.from];
  if (r.t === 'hu') return win(S, q, C.from, k, C.rob);
  src.river.pop(); S.last = null;
  S.turn = q; S.claim = null; S.ban = []; S.drawn = null; S.kan = false;
  if (r.t === 'kan') { drop(p.hand, k, 3); p.melds.push({ t: 'k', k, x: k, f: C.from }); emit(S, 'kan', q, k); return draw(S, true); }
  if (r.t === 'pon') { drop(p.hand, k, 2); p.melds.push({ t: 'p', k, x: k, f: C.from }); emit(S, 'pon', q, k); }
  if (r.t === 'chi') {
    for (const x of [r.k, r.k + 1, r.k + 2]) if (x !== k) drop(p.hand, x);
    p.melds.push({ t: 'c', k: r.k, x: k, f: C.from }); S.ban = [k]; emit(S, 'chi', q, k);
    if (p.hand.every(x => x === k)) S.ban = [];
  }
  S.phase = 'turn'; S.n++;
}
function win(S, q, from, k, rob) {
  const p = S.P[q], self = from === q, still = S.P.every(x => !x.melds.length);
  if (!self) p.hand.push(k);
  if (rob) { const m = S.P[from].melds.find(m => m.t === 'k' && m.k === k); if (m) m.t = 'p'; }
  const r = score({
    hand: p.hand, melds: p.melds, flowers: p.flowers, w: k, self, sw: seatWind(S, q), rw: S.rw,
    f: {
      rob, kan: self && S.kan, last: S.wall.length <= DEAD,
      tian: self && q === S.dealer && still && S.P.every(x => !x.river.length),
      di: self && q !== S.dealer && still && !p.river.length,
    },
  });
  const [base, unit] = PRESETS[S.cfg.p], pay = [0, 0, 0, 0], dealerTai = 1 + 2 * S.streak;
  for (let i = 0; i < 4; i++) if (i !== q && (self || i === from)) {
    const v = base + unit * (r.tai + (i === S.dealer || q === S.dealer ? dealerTai : 0));
    pay[i] -= v; pay[q] += v;
  }
  const inv = q === S.dealer || from === S.dealer || self;
  if (inv) r.list.push([(S.streak ? `莊家連${S.streak}拉${S.streak}` : '莊家') + (self && q !== S.dealer ? '（莊家另付）' : ''), dealerTai]);
  S.P.forEach((x, i) => { x.score += pay[i]; });
  const tai = r.tai + (q === S.dealer || from === S.dealer ? dealerTai : 0);
  S.res = { type: 'hu', q, from, self, k, tai, list: r.list, pay };
  S.phase = 'over'; S.claim = null; S.rdy = []; S.n++;
  emit(S, self ? 'zimo' : 'hu', q, k);
}
export function nextHand(S) {
  if (S.phase !== 'over') return;
  if (S.res.type === 'draw' || S.res.q === S.dealer) S.streak++;
  else {
    S.streak = 0; S.dealer = (S.dealer + 1) % 4;
    if (S.dealer === S.first && ++S.rw >= S.cfg.rounds) { S.rw = S.cfg.rounds - 1; S.phase = 'end'; S.n++; emit(S, 'end', 0); return; }
  }
  deal(S);
}

// 唯一的出手入口；不合法回傳 false，狀態不變
export function act(S, s, a) {
  const p = S.P[s];
  if (!p || !a) return false;
  if (S.phase === 'claim') {
    const o = S.claim.opts[s];
    if (!o || S.claim.res[s]) return false;
    if (a.t !== 'pass' && !(a.t === 'chi' ? o.chi && o.chi.includes(a.k) : ['hu', 'kan', 'pon'].includes(a.t) && o[a.t])) return false;
    S.claim.res[s] = { t: a.t, k: a.k };
    resolve(S);
    return true;
  }
  if (S.phase !== 'turn' || S.turn !== s) return false;
  if (a.t === 'd') {
    if (!p.hand.includes(a.k) || S.ban.includes(a.k)) return false;
    drop(p.hand, a.k); p.hand.sort(byKind); p.river.push(a.k);
    S.last = { s, k: a.k }; S.drawn = null; S.kan = false; S.ban = [];
    emit(S, 'd', s, a.k);
    if (!openClaim(S, s, a.k)) { S.turn = (s + 1) % 4; draw(S); }
    return true;
  }
  const o = turnOpts(S, s);
  if (a.t === 'hu' && o.hu) { win(S, s, s, S.drawn); return true; }
  if (a.t === 'ankan' && o.ankan.includes(a.k)) {
    drop(p.hand, a.k, 4); p.hand.sort(byKind); p.melds.push({ t: 'a', k: a.k });
    emit(S, 'kan', s, a.k); draw(S, true); return true;
  }
  if (a.t === 'kakan' && o.kakan.includes(a.k)) {
    drop(p.hand, a.k); p.hand.sort(byKind); p.melds.find(m => m.t === 'p' && m.k === a.k).t = 'k';
    S.drawn = null; emit(S, 'kan', s, a.k);
    if (!openClaim(S, s, a.k, true)) draw(S, true);
    return true;
  }
  return false;
}

// ---------- 電腦玩家 ----------
function seen(S, s) {
  const c = count(S.P[s].hand);
  for (const p of S.P) {
    for (const k of p.river) c[k]++;
    for (const m of p.melds) m.t === 'c' ? [0, 1, 2].forEach(i => c[m.k + i]++) : c[m.k] += m.t === 'p' ? 3 : 4;
  }
  return c;
}
export const leftOf = (S, s, k) => Math.max(0, 4 - seen(S, s)[k]);
function bestDiscard(S, s, c, M, ban = []) {
  const vis = seen(S, s);
  let top = null;
  for (let k = 0; k < 34; k++) if (c[k] && !ban.includes(k)) {
    c[k]--;
    const sh = shanten(c, M);
    if (!top || sh <= top.sh) {
      let u = 0;
      for (let d = 0; d < 34; d++) if (vis[d] < 4) { c[d]++; if (shanten(c, M) < sh) u += 4 - vis[d]; c[d]--; }
      const edge = k > 26 ? 3 - c[k] : Math.abs(k % 9 - 4) / 2;
      const v = u + edge / 10 + vis[k] / 100;
      if (!top || sh < top.sh || v > top.v) top = { k, sh, v };
    }
    c[k]++;
  }
  return top;
}
export function botAct(S, s) {
  const p = S.P[s], c = count(p.hand), M = need(p);
  if (S.phase === 'claim') {
    const o = S.claim.opts[s], k = S.claim.tile;
    if (o.hu) return { t: 'hu' };
    const cur = shanten(c, M);
    if (o.pon) {
      c[k] -= 2; const a = bestDiscard(S, s, c, M - 1).sh; c[k] += 2;
      const val = k > 30 || k === 27 + S.rw || k === 27 + seatWind(S, s);
      if (a < cur || val && a <= cur) return { t: o.kan && a < cur ? 'kan' : 'pon' };
    }
    if (o.chi && cur < 4) for (const b of o.chi) {
      const use = [b, b + 1, b + 2].filter(x => x !== k);
      use.forEach(x => c[x]--); const r = bestDiscard(S, s, c, M - 1, [k]); use.forEach(x => c[x]++);
      if (r && r.sh < cur) return { t: 'chi', k: b };
    }
    return { t: 'pass' };
  }
  const o = turnOpts(S, s);
  if (o.hu) return { t: 'hu' };
  const b = bestDiscard(S, s, c, M, S.ban) || { k: p.hand[p.hand.length - 1], sh: 9 };
  for (const k of o.ankan) { c[k] -= 4; const r = shanten(c, M - 1); c[k] += 4; if (r <= b.sh) return { t: 'ankan', k }; }
  for (const k of o.kakan) { c[k]--; const r = shanten(c, M); c[k]++; if (r <= b.sh) return { t: 'kakan', k }; }
  return { t: 'd', k: b.k };
}
