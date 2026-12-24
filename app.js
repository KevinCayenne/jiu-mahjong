// 畫面與房間流程。房主的瀏覽器跑規則引擎，其他人送出手、收牌局狀態；房主斷線由下一位真人接手。
import * as E from './engine.js';
import { openRoom, newCode, cleanCode, rid } from './net.js';
import { installTiles, tile, back } from './tiles.js';
import { FRIENDS, PRACTICE, fixCfg, stepCfg, canStep, label, limitMs, botMs } from './settings.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = st => ({ get(k) { try { return st().getItem('jiu.' + k); } catch { return null; } }, set(k, v) { try { v == null ? st().removeItem('jiu.' + k) : st().setItem('jiu.' + k, v); } catch { /* 隱私模式 */ } } });
const LS = store(() => localStorage), SS = store(() => sessionStorage);
const PHRASES = ['快一點嘛', '好牌！', '等我一下', '這張也敢打', '承讓承讓', '再來一圈'];
const HB = 2500, LOST = 9000, OFF = 12000, BAD = /[<>"'&`]/g;

let pid, name = LS.get('name') || '', code = '', net = null, S = null;
let dl = 0;                              // 目前這一步的截止時間（本機時鐘），0 為不限時
let H = { n: -1, at: 0, rd: 0, bot: {} }; // 房主計時：這一步何時開始、電腦想多久、電腦想好的吃碰
let seenAt = {}, grace = 0, last = 0, hbAt = 0, hiAt = 0, reAt = 0, kickAt = 0, warnAt = 0, pend = null, sel = -1, evSeen = -1, discSeen = '', sound = LS.get('snd') !== '0';

const seatOf = id => S ? S.P.findIndex(p => p.id === id) : -1;
const mine = () => seatOf(pid);
const isHost = () => !!S && S.host === pid;
const cleanName = s => String(s || '').replace(BAD, '').replace(/\s+/g, ' ').trim().slice(0, 8) || '牌友';

// ---------- 身分：同一個瀏覽器開兩個分頁算兩個人，重新整理則保留座位 ----------
async function getPid() {
  const lock = id => navigator.locks ? new Promise(r => {
    navigator.locks.request('jiu-' + id, { ifAvailable: true }, l => { r(!!l); return l ? new Promise(() => {}) : undefined; }).catch(() => r(true));
  }) : Promise.resolve(true);
  for (const id of [SS.get('pid'), LS.get('pid')]) if (id && await lock(id)) { SS.set('pid', id); return id; }
  const id = rid(); await lock(id); SS.set('pid', id); if (!LS.get('pid')) LS.set('pid', id);
  return id;
}

// ---------- 狀態同步 ----------
const ver = s => [s.phase === 'lobby' ? 0 : 1, s.epoch, s.host, s.seq];
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || (a[2] === b[2] ? a[3] - b[3] : a[2] < b[2] ? 1 : -1);
const save = () => LS.set('room', JSON.stringify({ code, at: Date.now(), S }));
function load(c) { try { const r = JSON.parse(LS.get('room')); return r.code === c && Date.now() - r.at < 432e5 ? r.S : null; } catch { return null; } }

function sendState() { reAt = Date.now(); net.send({ t: 'st', s: { ...S, tl: dl ? Math.max(0, dl - Date.now()) : -1 } }); }
function push() {
  S.seq++;
  if (H.n !== S.n) {
    const now = Date.now(), ms = limitMs(S);
    H = { n: S.n, at: now, rd: botMs(S.cfg), bot: {} };
    dl = ms ? now + ms : 0;
  }
  save(); sendState(); render();
}
const resend = () => { if (Date.now() - reAt > 400) sendState(); };
const hello = () => { const n = Date.now(); if (net && n - hiAt > 900) { hiAt = n; net.send({ t: 'hi', name }); } };

function consider(s) {
  if (!s || !Array.isArray(s.P) || s.P.length !== 4) return;
  if (S) { const c = cmp(ver(s), ver(S)); if (c <= 0) { if (c < 0 && isHost()) resend(); return; } }
  S = JSON.parse(JSON.stringify(s), (_, v) => typeof v === 'string' ? v.replace(BAD, '') : v); // 別人送來的字串一律去掉 HTML 符號
  S.cfg = fixCfg(S.cfg);
  dl = s.tl < 0 ? 0 : Date.now() + s.tl; delete S.tl;
  if (pend && pend.n !== S.n) pend = null;
  save();
  if (mine() < 0) hello();
  render();
}
function recv(m) {
  seenAt[m.f] = Date.now();
  if (m.t === 'st') return consider(m.s);
  if (!S) return;
  if (m.t === 'say') return say(seatOf(m.f), PHRASES[m.x | 0]);
  if (m.t === 'hb' && Array.isArray(m.v)) { const c = cmp(m.v, ver(S)); if (c > 0) hello(); else if (c < 0 && isHost()) resend(); return; }
  if (!isHost()) return;
  if (m.t === 'hi') join(m.f, cleanName(m.name));
  if (m.t === 'bye') unseat(m.f);
  if (m.t === 'act') { const s = seatOf(m.f); if (s >= 0 && m.a && (m.n === S.n || m.a.t === 'auto')) doAct(s, m.a); }
}

// ---------- 房主的工作 ----------
const online = p => p.id === pid || Date.now() - (seenAt[p.id] || 0) < OFF;
function join(id, nm) {
  let s = seatOf(id);
  if (s >= 0 && S.P[s].name === nm) return resend();
  if (s < 0) { // 空位或電腦的位子；換瀏覽器回來的人用同名認回離線的座位
    s = S.P.findIndex(p => p.id && p.name === nm && !online(p));
    if (s < 0) s = S.P.findIndex(p => !p.id);
    if (s < 0) return resend();
    toast(`${nm} 入座`);
  }
  Object.assign(S.P[s], { id, name: nm, bot: false, auto: false, miss: 0, off: false });
  push();
}
function unseat(id) {
  const s = seatOf(id); if (s < 0) return;
  const nm = S.P[s].name;
  if (S.phase === 'lobby') S.P[s] = E.blankSeat();
  else Object.assign(S.P[s], { id: null, bot: true, name: '電腦' + '東南西北'[s], auto: false, off: false });
  toast(`${nm} 離開了`); push();
}
function doAct(s, a) {
  const p = S.P[s];
  if (a.t === 'next') { if (S.phase === 'over' && !S.rdy.includes(s)) { S.rdy.push(s); push(); } return; }
  if (a.t === 'again') { if (S.phase === 'end') { E.startGame(S); push(); } return; }
  if (a.t === 'auto') { p.auto = !!a.v; p.miss = 0; push(); return; }
  if (E.act(S, s, a)) { p.miss = 0; p.auto = false; push(); }
}
function hostTick(now) {
  if (S.phase === 'lobby') {
    const gone = S.P.find(p => p.id && p.id !== pid && now - (seenAt[p.id] || 0) > 25000);
    if (gone) unseat(gone.id);
    return;
  }
  let ch = false;
  for (const p of S.P) { const off = !!p.id && !online(p); if (!!p.off !== off) { p.off = off; ch = true; } }
  if (H.n !== S.n) return push();
  const auto = p => !p.id || p.off || p.auto, ready = now > H.at + H.rd, late = dl && now > dl;
  if (S.phase === 'over') {
    if (late || S.P.every((p, i) => !p.id || p.off || p.auto || S.rdy.includes(i))) { E.nextHand(S); ch = true; }
  } else if (S.phase === 'turn') {
    const s = S.turn, p = S.P[s];
    if (auto(p) ? ready : late) {
      if (!auto(p) && ++p.miss > 1) { p.auto = true; }
      const a = auto(p) ? E.botAct(S, s) : { t: 'd', k: S.drawn ?? p.hand.findLast(k => !S.ban.includes(k)) };
      ch = E.act(S, s, a) || ch;
    }
  } else if (S.phase === 'claim') {
    for (const q of Object.keys(S.claim.opts)) {
      if (S.phase !== 'claim' || S.claim.res[q]) continue;
      const p = S.P[q];
      if (auto(p)) {
        const a = H.bot[q] ||= E.botAct(S, +q);
        if (a.t === 'pass' ? now > H.at + Math.min(H.rd, 600) : ready) ch = E.act(S, +q, a) || ch; // 不吃不碰就別讓大家等
      } else if (late) ch = E.act(S, +q, { t: S.claim.opts[q].hu ? 'hu' : 'pass' }) || ch;
    }
  }
  if (ch) push();
}

function tick() {
  const now = Date.now(), gap = now - last; last = now;
  if (!net) return;
  if (gap > 6000) { // 手機剛從背景醒來：先問問別人進度，別急著當家
    grace = now + 3000; hiAt = 0; hello();
    for (const k in seenAt) seenAt[k] = now;
  }
  if (net.up && net.upSince && now - Math.max(net.echo, net.upSince, kickAt) > 7500) { kickAt = now; net.kick(); } // 連線看似還在、其實已斷
  if (!net.up && now - warnAt > 9000) { if (warnAt) toast('連不上連線主機，重試中…'); warnAt = now; }
  if (now - hbAt > HB) { hbAt = now; net.send({ t: 'hb', v: S && ver(S) }); if (!S || mine() < 0) hello(); }
  if (!S) { if (net.upSince && now - net.upSince > 4500) { S = E.newRoom(pid, name, myCfg()); S.epoch = 0; push(); } return clock(now); } // 沒人在就先開著等；原房主回來時以他的為準
  if (pend && now - pend.at > 1500) { pend.at = now; net.send({ t: 'act', n: pend.n, a: pend.a }); }
  const alone = S.P.every(p => !p.id || p.id === pid);
  if (isHost()) { if (now > grace && (alone || now - net.echo < LOST)) hostTick(now); }
  else if (mine() >= 0 && now > grace && now - (seenAt[S.host] || 0) > (S.phase === 'lobby' ? 45000 : LOST) && now - net.echo < 4000 && net.upSince && now - net.upSince > LOST) {
    const next = S.P.find(p => p.id && p.id !== S.host && (p.id === pid || now - (seenAt[p.id] || 0) < 7000));
    if (next && next.id === pid) { S.epoch++; S.host = pid; H = { n: S.n, at: now, rd: 900, bot: {} }; toast('房主斷線，由你的裝置接手'); push(); }
  }
  clock(now);
}
// 用 Worker 計時，分頁在背景時才不會被瀏覽器放慢
try { new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),250)']))).onmessage = tick; } catch { setInterval(tick, 250); }

// ---------- 進出房間 ----------
const cfgKey = solo => solo ? 'cfgSolo' : 'cfg'; // 練習與朋友桌各記各的設定
function myCfg(solo) {
  let c; try { c = JSON.parse(LS.get(cfgKey(solo))); } catch { /* 壞掉就用預設 */ }
  return fixCfg(c, solo ? PRACTICE : FRIENDS);
}
function setCfg(cfg) {
  if (!isHost()) return;
  S.cfg = cfg; LS.set(cfgKey(S.solo), JSON.stringify(cfg)); push();
}
// 自己練習不必連線：沿用房主流程，只是訊息不送出去
const soloNet = () => ({ up: true, upSince: 0, get echo() { return Date.now(); }, send() {}, close() {}, kick() {} });

async function enter(c, fresh, solo) {
  code = c; name = cleanName($('nick').value || name); LS.set('name', name); SS.set('in', c);
  history.replaceState(null, '', '#' + c);
  const now = Date.now();
  S = fresh ? E.newRoom(pid, name, myCfg(solo)) : load(c);
  if (solo) S.solo = true;
  else if (S?.solo && S.host !== pid) S = null; // 別的分頁的練習局
  if (S) { S.P.forEach(p => { if (p.id) seenAt[p.id] = now; }); S.cfg = fixCfg(S.cfg, S.solo ? PRACTICE : FRIENDS); evSeen = S.ev.i; discSeen = discKey(); H.n = S.n; H.at = now; H.rd = botMs(S.cfg); }
  grace = fresh ? 0 : now + 4500; last = now; dl = 0; hiAt = 0;
  if (S?.solo) { net = soloNet(); grace = 0; if (fresh) { E.startGame(S); push(); } else render(); return; }
  view('lobby'); render();
  try { net = await openRoom(c, pid, recv); } catch { return toast('連線元件載入失敗，請重新整理'); }
  net.onUp = () => { hiAt = 0; fresh ? push() : hello(); fresh = false; };
}
function leave() {
  if (net) {
    if (isHost()) {
      const next = S.P.find(p => p.id && p.id !== pid && online(p));
      if (next) { S.host = next.id; S.epoch++; unseat(pid); }
    } else net.send({ t: 'bye' });
    net.close();
  }
  SS.set('in', null); LS.set('room', null);
  setTimeout(() => { location.href = location.pathname + location.search; }, 350);
}
function send(a) {
  audio();
  const s = mine(); if (s < 0) return;
  sel = -1;
  if (isHost()) return doAct(s, a);
  if (a.t !== 'auto') pend = { n: S.n, a, at: Date.now() };
  net.send({ t: 'act', n: S.n, a }); render();
}

// ---------- 畫面 ----------
const cache = {};
const put = (id, html) => { if (cache[id] !== html) { cache[id] = html; $(id).innerHTML = html; } };
const view = v => { for (const x of ['home', 'lobby', 'game']) $(x).hidden = x !== v; };
let toastT;
function toast(s) { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2200); }
const money = v => (v > 0 ? '+' : '') + (v | 0);
const link = (line) => location.origin + location.pathname + (local() || (line ? '?openExternalBrowser=1' : '')) + '#' + code;
const local = () => location.search.includes('relay=') ? location.search : '';

function render() {
  if (!S) { view('lobby'); put('round', '<div class="felt">找房間中…</div>'); for (const x of ['invite', 'cfg', 'start']) put(x, ''); return; }
  if (S.phase === 'lobby') { view('lobby'); $('over').hidden = true; return renderLobby(); }
  view('game'); renderGame(); renderOver(); effects();
  put('pace', `${paceRows()}<p>${isHost() ? '改了從下一手開始算。' : '只有房主能改。'}</p>`);
}
function paceRows() {
  const h = isHost(), c = S.cfg;
  const step = (k, d, x, t) => `<button data-step="${k}" data-d="${d}" aria-label="${t}${d < 0 ? '減少' : '增加'}" ${canStep(c, k, d) ? '' : 'disabled'}>${x}</button>`;
  return [['think', '每手時間'], ['claim', '吃碰胡'], ['bot', '電腦出手']].map(([k, t]) =>
    `<div class="opt"><span>${t}</span><div class="step">${h ? step(k, -1, '－', t) : ''}<b>${label(c, k)}</b>${h ? step(k, 1, '＋', t) : ''}</div></div>`).join('');
}
function renderLobby() {
  const me = mine(), v = me < 0 ? 0 : me, n = S.P.filter(p => p.id).length;
  put('round', `<div class="felt"><span>${n} / 4 人<br>${n < 4 ? '等牌友' : '到齊了'}</span></div>` + S.P.map((_, i) => {
    const p = S.P[(v + i) % 4];
    return p.id ? `<div class="chair c${i}"><b>${esc(p.name)}</b><small>${p.id === pid ? '你' : p.id === S.host ? '房主' : '已入座'}</small></div>` : `<div class="chair empty c${i}"><b>空位</b><small>電腦可補</small></div>`;
  }).join(''));
  put('invite', `<b>把連結傳給朋友，點開就入座</b><output>${esc(link())}</output><div class="row"><a href="https://line.me/R/share?text=${encodeURIComponent(`${name} 揪你打麻將，點開就入座：\n${link(true)}`)}" target="_blank" rel="noopener">用 LINE 傳</a><button data-do="copy">複製連結</button></div><small>房號 ${esc(code.slice(0, 4))} ${esc(code.slice(4))}　<span id="netok"></span></small>`);
  const h = isHost(), c = S.cfg;
  const opt = (t, k, os) => `<div class="opt"><span>${t}</span><div class="seg">${os.map(([v, l]) => h ? `<button data-cfg="${k}" data-v="${v}" aria-pressed="${c[k] === v}">${l}</button>` : c[k] === v ? `<b>${l}</b>` : '').join('')}</div></div>`;
  put('cfg', opt('底／台', 'p', E.PRESETS.map((x, i) => [i, x.join('／')])) + opt('打多久', 'rounds', [[1, '一圈'], [2, '兩圈'], [4, '一將']]) + paceRows());
  put('start', h ? `<button class="big" data-do="start">${n < 4 ? `開打（${4 - n} 個空位電腦補）` : '開打'}</button><button class="link" style="color:inherit" data-do="leave">離開</button>` : `<b>${me < 0 ? '座位滿了' : '等房主開打'}</b><button class="link" style="color:inherit" data-do="leave">離開</button>`);
}

function plate(s) {
  const p = S.P[s], w = E.seatWind(S, s), on = S.phase === 'turn' && S.turn === s;
  return `<div class="plate ${on ? 'on' : ''}"><span class="k ${w ? '' : 'z'}">${E.WINDS[w]}</span><b>${esc(p.name)}</b>${p.off ? '<u>斷線</u>' : p.auto ? '<u>託管</u>' : ''}<i>${money(p.score)}</i></div>`;
}
function melds(s, own) {
  const p = S.P[s];
  const g = p.melds.map(m => {
    const l = m.t === 'c' ? [0, 1, 2].map(i => tile(m.k + i, m.k + i === m.x ? 'got' : '')) : m.t === 'a' ? [own || S.phase === 'over' ? tile(m.k) : back, back, back, back] : Array(m.t === 'p' ? 3 : 4).fill(tile(m.k));
    return `<span class="m">${l.join('')}</span>`;
  });
  if (p.flowers.length) g.push(`<span class="m fl">${[...p.flowers].sort((a, b) => a - b).map(k => tile(k)).join('')}</span>`);
  return g.length ? `<div class="melds">${g.join('')}</div>` : '';
}
const river = s => S.P[s].river.map((k, i, a) => tile(k, S.last && S.last.s === s && i === a.length - 1 ? 'hot' : '')).join('');

function renderGame() {
  const me = mine(), v = me < 0 ? 0 : me, P = S.P[v];
  put('info', `${E.WINDS[S.rw]}風${E.WINDS[(S.dealer - S.first + 4) % 4]}局${S.streak ? ` 連${S.streak | 0}` : ''}<small>底${E.PRESETS[S.cfg.p].join(' 台')}</small>`);
  $('snd').setAttribute('aria-pressed', sound);
  for (const i of [1, 2, 3]) {
    const s = (v + i) % 4;
    put('s' + i, plate(s) + `<div class="backs" style="--n:${S.P[s].hand.length}"></div>` + (i === 2 ? melds(s) + `<div class="river">${river(s)}</div>` : `<div class="river">${river(s)}</div>` + melds(s)));
  }
  put('r0', river(v));
  const area = ['3/2', '2/3', '1/2', '2/1'];
  put('compass', [0, 1, 2, 3].map(i => { const s = (v + i) % 4; return `<span class="k ${S.phase === 'turn' && S.turn === s ? 'on' : ''}" style="grid-area:${area[i]}">${E.WINDS[E.seatWind(S, s)]}</span>`; }).join('') + `<div><strong>${Math.max(0, S.wall.length - E.DEAD)}</strong> 張<span id="clock"></span></div>`);

  if (me < 0) { put('mine', plate(v) + melds(v)); put('acts', '<span>觀戰中，有空位會自動入座</span>'); $('hand').style.setProperty('--c', 9); put('hand', P.hand.map(() => back).join('')); return; }
  const waiting = pend && pend.n === S.n || S.phase === 'claim' && S.claim.res[me];
  const myTurn = S.phase === 'turn' && S.turn === me && !waiting;
  const M = 5 - P.melds.length, hand = P.hand;
  if (sel >= hand.length) sel = -1;
  // 聽牌提示
  const ting = {};
  if (myTurn) for (const k of new Set(hand)) { const h = hand.slice(); h.splice(h.indexOf(k), 1); const w = E.waits(h, M); if (w.length && !S.ban.includes(k)) ting[k] = w; }
  const now = myTurn ? (sel >= 0 && ting[hand[sel]]) || [] : hand.length % 3 === 1 ? E.waits(hand, M) : [];
  const hint = now.length ? `<div id="hint">${myTurn ? '打這張聽' : '聽'} ${now.map(k => tile(k) + `<small>${E.leftOf(S, me, k)}</small>`).join('')}</div>` : '';
  put('mine', plate(me) + melds(me, true) + hint);
  // 動作鈕
  const b = [], btn = (a, l, c = '') => b.push(`<button class="k ${c}" data-act='${JSON.stringify(a)}'>${l}</button>`);
  if (P.auto) b.push(`<span>電腦代打中</span><button class="k" style="font:700 16px inherit" data-act='{"t":"auto","v":0}'>我回來了</button>`);
  else if (myTurn) {
    const o = E.turnOpts(S, me);
    o.ankan.forEach(k => btn({ t: 'ankan', k }, '槓' + tile(k))); o.kakan.forEach(k => btn({ t: 'kakan', k }, '槓' + tile(k)));
    if (o.hu) btn({ t: 'hu' }, '自摸', 'hu');
    if (!b.length) {
      const x = S.ban.find(k => hand.includes(k)); // 吃什麼不能馬上打什麼：把原因直接寫出來
      if (x != null && (sel < 0 || hand[sel] === x)) b.push(`<span class="note">輪到你，剛吃${E.tileName(x)}，這手不能打${E.tileName(x)}</span>`);
      else b.push(`<span>${sel >= 0 ? '再點一次打出' : '輪到你，點牌選取'}</span>`);
    }
  } else if (S.phase === 'claim' && S.claim.opts[me] && !waiting) {
    const o = S.claim.opts[me], k = S.claim.tile;
    b.push(`<div class="from"><small>${esc(S.P[S.claim.from].name)}<br>${S.claim.rob ? '要加槓' : '打出'}</small>${tile(k)}</div>`);
    btn({ t: 'pass' }, '過', 'pass');
    (o.chi || []).forEach(c => btn({ t: 'chi', k: c }, '吃' + [c, c + 1, c + 2].filter(x => x !== k).map(x => tile(x)).join('')));
    if (o.pon) btn({ t: 'pon' }, '碰'); if (o.kan) btn({ t: 'kan' }, '槓'); if (o.hu) btn({ t: 'hu' }, '胡', 'hu');
  }
  put('acts', b.join(''));
  const isNew = i => S.drawn != null && S.turn === me && i === hand.length - 1 && hand.length % 3 === 2;
  $('hand').style.setProperty('--c', hand.length < 12 ? hand.length : Math.ceil(hand.length / 2));
  put('hand', hand.map((k, i) => tile(k, `${i === sel ? 'sel' : ''} ${isNew(i) ? 'new' : ''} ${myTurn && S.ban.includes(k) ? 'ban' : ''} ${ting[k] ? 'ting' : ''}`, 'button', `data-i="${i}"`)).join(''));
  document.title = myTurn ? '輪到你了｜揪一桌麻將' : '揪一桌麻將';
}

function renderOver() {
  const on = S.phase === 'over' || S.phase === 'end'; $('over').hidden = !on; if (!on) { cache.over = ''; return; }
  const me = mine(), R = S.res;
  if (S.phase === 'end') {
    const r = S.P.map(p => p).sort((a, b) => b.score - a.score);
    return put('over', `<div class="sheet"><h2>${esc(r[0].name)}最會打</h2><div class="pay">${r.map((p, i) => `<div><span>第 ${i + 1} 名　${esc(p.name)}</span><span></span><span class="${p.score < 0 ? 'dn' : 'up'}">${money(p.score)}</span></div>`).join('')}</div>${me < 0 ? '' : '<button class="big" data-act=\'{"t":"again"}\'>原班人馬再來一場</button>'}<button class="link" data-do="leave">離開</button></div>`);
  }
  let top;
  if (R.type === 'draw') top = '<h2>流局</h2><p>牌摸完了，莊家連莊。</p>';
  else {
    const p = S.P[R.q], h = p.hand.slice(); h.splice(h.lastIndexOf(R.k), 1); h.sort((a, b) => a - b);
    top = `<h2>${esc(p.name)}${R.self ? '自摸' : '胡了'}　${R.tai | 0} 台</h2>${R.self ? '' : `<p>${esc(S.P[R.from].name)} 放槍</p>`}<div class="show">${h.map(k => tile(k)).join('')}${tile(R.k, 'g win')}</div>${melds(R.q, true)}<div class="tai">${R.list.map(([n, t]) => `<span>${esc(n)}<b>${t | 0}</b></span>`).join('') || '<span>屁胡，只收底</span>'}</div>`;
  }
  const done = S.rdy.includes(me) || pend && pend.n === S.n, humans = S.P.filter(p => p.id && !p.off).length;
  put('over', `<div class="sheet">${top}<div class="pay">${S.P.map((p, i) => { const v = R.pay ? R.pay[i] : 0; return `<div><span>${esc(p.name)}</span><span class="${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${v ? money(v) : '—'}</span><span>${money(p.score)}</span></div>`; }).join('')}</div>${me < 0 ? '' : `<button class="big" data-act='{"t":"next"}' ${done ? 'disabled' : ''}>${done ? `等其他人（${S.rdy.length}／${humans}）` : '下一局'}</button>`}</div>`);
}

function clock(now) {
  const ok = $('netok'); if (ok) ok.textContent = net && now - net.echo < 8000 ? '● 已連線' : '○ 連線中…';
  const el = $('clock'); if (!el) return;
  const stale = net && !net.up || S && !isHost() && now - (seenAt[S.host] || now) > 6000;
  const s = dl && (S.phase === 'turn' || S.phase === 'claim') ? Math.max(0, Math.ceil((dl - now) / 1000)) : null;
  el.textContent = stale ? '重新連線' : s == null ? '' : `${s} 秒`;
  el.className = s != null && s <= 5 ? 'late' : '';
}

// ---------- 音效與喊牌 ----------
const at = s => { const i = (s - Math.max(0, mine()) + 4) % 4; return ['left:50%;top:84%', 'left:80%;top:48%', 'left:50%;top:20%', 'left:20%;top:48%'][i]; };
function pop(cls, s, text, ms) { const d = document.createElement('div'); d.className = cls; d.style.cssText = at(s); d.textContent = text; $('fx').append(d); setTimeout(() => d.remove(), ms); }
const say = (s, x) => { if (s >= 0 && x) pop('say', s, x, 2600); };
let ac;
function audio() { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { /* 沒有音效也能玩 */ } }
function beep(f, t, type = 'sine', v = .12) {
  if (!ac || !sound) return;
  const o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(f, n); o.frequency.exponentialRampToValueAtTime(f * .6, n + t);
  g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(.001, n + t); o.connect(g).connect(ac.destination); o.start(); o.stop(n + t);
}
function speak(x) {
  if (!sound || !window.speechSynthesis || document.hidden) return;
  const u = new SpeechSynthesisUtterance(x); u.lang = 'zh-TW'; u.rate = 1.35; speechSynthesis.cancel(); speechSynthesis.speak(u);
}
const CALL = { chi: '吃', pon: '碰', kan: '槓', hu: '胡', zimo: '自摸', draw: '流局', flower: '補花' };
const discKey = () => S.last ? [S.rw, S.dealer, S.streak, S.last.s, S.last.k, S.P[S.last.s].river.length].join() : '';
// 別人打的牌：先在他面前放大停一下，再落進牌池
function throwTile(s, k) {
  document.querySelectorAll('.throw').forEach(x => x.remove());
  const d = document.createElement('div'); d.className = 'throw'; d.style.cssText = at(s); d.innerHTML = tile(k); $('fx').append(d);
  const to = $('table').querySelector('.river .hot'), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  if (to && !still) {
    const a = d.getBoundingClientRect(), b = to.getBoundingClientRect(), c = 'translate(-50%,-50%)';
    const go = `translate(${b.x + b.width / 2 - a.x - a.width / 2}px,${b.y + b.height / 2 - a.y - a.height / 2}px) ${c} scale(${b.width / a.width})`;
    d.animate([{ transform: `${c} scale(1.5)`, opacity: 0 }, { transform: `${c} scale(1)`, opacity: 1, offset: .12 }, { transform: `${c} scale(1)`, opacity: 1, offset: .8, easing: 'ease-in' }, { transform: go, opacity: 1 }], { duration: 1200, fill: 'both' });
  }
  setTimeout(() => d.remove(), 1200);
}
function effects() {
  const dk = discKey(); // 看棄牌本身而不看事件：下家馬上補花時，事件會被蓋掉
  if (dk !== discSeen) {
    discSeen = dk;
    if (dk) { beep(1500, .06, 'square', .09); speak(E.tileName(S.last.k)); if (S.last.s !== mine()) throwTile(S.last.s, S.last.k); }
  }
  const e = S.ev; if (!e || e.i === evSeen) return;
  evSeen = e.i;
  if (CALL[e.t]) { pop(`shout k ${e.t === 'flower' ? 'sm' : ''}`, e.s, CALL[e.t], 1100); beep(e.t === 'flower' ? 880 : 420, .25, 'triangle', .16); if (e.t !== 'flower') speak(e.t === 'hu' ? '胡了' : CALL[e.t]); }
  const me = mine();
  if (S.phase === 'turn' && S.turn === me || S.phase === 'claim' && S.claim.opts[me]) { beep(990, .16); navigator.vibrate?.(25); }
}

// ---------- 事件 ----------
async function copy() {
  try { await navigator.clipboard.writeText(link()); toast('連結已複製'); }
  catch { const r = document.createRange(); r.selectNodeContents(document.querySelector('#invite output')); getSelection().removeAllRanges(); getSelection().addRange(r); toast('請長按連結複製'); }
}
document.addEventListener('click', e => {
  const x = e.target.closest('[data-act],[data-do],[data-cfg],[data-step],[data-i],[data-say]');
  if (!x || !x.dataset.say) $('phrases').hidden = true;
  if (!x) { if (sel >= 0 && S) { sel = -1; render(); } return; }
  const d = x.dataset;
  if (d.act) return send(JSON.parse(d.act));
  if (d.cfg) return setCfg({ ...S.cfg, [d.cfg]: +d.v });
  if (d.step) { // 重畫後把焦點放回同一顆鈕，鍵盤才能連按
    const q = `#${x.closest('section,dialog').id} [data-step="${d.step}"]`;
    setCfg(stepCfg(S.cfg, d.step, +d.d));
    return (document.querySelector(`${q}[data-d="${d.d}"]:enabled`) || document.querySelector(`${q}:enabled`))?.focus();
  }
  if (d.say) { net.send({ t: 'say', x: +d.say }); say(mine(), PHRASES[d.say]); $('phrases').hidden = true; return; }
  if (d.i) {
    const i = +d.i, k = S.P[mine()].hand[i], can = S.phase === 'turn' && S.turn === mine() && !(pend && pend.n === S.n);
    if (i === sel && can) { if (S.ban.includes(k)) return toast('剛吃進來的牌不能馬上打出'); return send({ t: 'd', k }); }
    sel = i === sel ? -1 : i; return render();
  }
  ({
    copy, start: () => { audio(); E.startGame(S); push(); }, rules: () => $('rules').showModal(), prefs: () => $('prefs').showModal(),
    snd: () => { sound = !sound; LS.set('snd', sound ? '1' : '0'); $('snd').setAttribute('aria-pressed', sound); if (!sound) window.speechSynthesis?.cancel(); },
    say: () => { $('phrases').innerHTML = PHRASES.map((p, i) => `<button data-say="${i}">${p}</button>`).join(''); $('phrases').hidden = false; },
    leave: () => { if (x.dataset.sure || S?.phase !== 'turn' && S?.phase !== 'claim') return leave(); x.dataset.sure = 1; x.textContent = '確定？'; setTimeout(() => { delete x.dataset.sure; x.textContent = '離開'; }, 3000); },
  })[d.do]?.();
});

(async () => {
  installTiles();
  $('hero').innerHTML = [[31, 50, 47, -4], [32, 74, 34, 9], [33, 27, 36, -13], [18, 86, 74, 17], [0, 13, 72, -19], [9, 38, 82, 7], [27, 63, 80, -9], [37, 9, 18, 14], [38, 93, 14, -12], [26, 50, 5, 5]]
    .map(([k, x, y, r]) => tile(k, '', 'i', `style="--x:${x}%;--y:${y}%;--r:${r}deg"`)).join('');
  pid = await getPid();
  $('nick').value = name;
  let target = cleanCode(location.hash.slice(1));
  const door = () => {
    $('go').textContent = target ? '入座' : '揪朋友開桌'; $('byCode').hidden = $('solo').hidden = !!target; $('notThis').hidden = !target;
    if (target) $('lead').textContent = '朋友揪你打麻將。取個暱稱就能入座，不用註冊。';
  };
  door();
  $('door').addEventListener('submit', e => { e.preventDefault(); audio(); target ? enter(target) : enter(newCode(), true); });
  $('solo').addEventListener('click', () => { audio(); enter(newCode(), true, true); });
  $('codeGo').addEventListener('click', () => { const c = cleanCode($('codeIn').value); if (!c) return toast('房號是 8 碼英數字'); audio(); enter(c); });
  $('codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('codeGo').click(); } });
  $('notThis').addEventListener('click', () => { target = ''; history.replaceState(null, '', location.pathname + location.search); $('lead').textContent = '台灣 16 張。開一桌，把連結傳給朋友，點開就入座；人不夠，電腦補位。'; door(); });
  addEventListener('hashchange', () => { const c = cleanCode(location.hash.slice(1)); if (c && c !== code) location.reload(); });
  if (target && SS.get('in') === target) enter(target); // 重新整理：直接回座
})();
