import test from 'node:test';
import assert from 'node:assert/strict';
import { FRIENDS, PRACTICE, fixCfg, stepCfg, canStep, label, limitMs, botMs } from '../settings.js';
import * as E from '../engine.js';

const walk = (key, dir) => { let c = { ...FRIENDS }; while (canStep(c, key, dir)) c = stepCfg(c, key, dir); return c[key]; };

test('預設值', () => {
  assert.deepEqual([FRIENDS.think, FRIENDS.claim, FRIENDS.bot], [40, 12, 1]);
  assert.deepEqual([PRACTICE.think, PRACTICE.claim, PRACTICE.bot], [0, 0, 3]);
});
test('調整範圍：時限最上面是不限，電腦出手沒有不限', () => {
  assert.equal(walk('think', -1), 5); assert.equal(walk('think', 1), 0);
  assert.equal(walk('claim', -1), 3); assert.equal(walk('claim', 1), 0);
  assert.equal(walk('bot', -1), 0.5); assert.equal(walk('bot', 1), 10);
  assert.equal(stepCfg({ ...FRIENDS, think: 0 }, 'think', -1).think, 120);
  assert.equal(stepCfg({ ...FRIENDS, claim: 0 }, 'claim', -1).claim, 60);
  assert.equal(stepCfg(FRIENDS, 'think', 1).think > 40, true);
});
test('舊存檔與亂七八糟的設定都補成合法值', () => {
  assert.deepEqual(fixCfg({ p: 1, rounds: 2, think: 20 }), { p: 1, rounds: 2, think: 20, claim: 12, bot: 1 });
  assert.deepEqual(fixCfg(null), FRIENDS);
  assert.deepEqual(fixCfg({ p: 99, rounds: 3, think: -5, claim: 'x', bot: 0 }), FRIENDS);
  assert.deepEqual(fixCfg({ bot: 9999 }, PRACTICE), PRACTICE);
});
test('顯示文字', () => {
  assert.equal(label(FRIENDS, 'think'), '40 秒');
  assert.equal(label(PRACTICE, 'claim'), '不限');
  assert.equal(label({ ...FRIENDS, bot: 0.5 }, 'bot'), '0.5 秒');
});
test('時限：出牌與吃碰胡各算各的', () => {
  const at = (phase, cfg, solo) => limitMs({ phase, cfg: { ...FRIENDS, ...cfg }, solo });
  assert.equal(at('turn', { think: 60, claim: 5 }), 60000);
  assert.equal(at('claim', { think: 60, claim: 30 }), 30000);
  assert.equal(at('claim', { think: 0, claim: 5 }), 5000);
  assert.equal(at('turn', { think: 0 }), 0);
  assert.equal(at('over', { think: 0 }), 40000);
  assert.equal(at('over', { think: 0 }, true), 0);
  assert.equal(at('lobby'), 0); assert.equal(at('end'), 0);
});
test('電腦出手時間在設定值上下浮動', () => {
  for (const bot of [0.5, 3, 10]) {
    assert.ok(botMs({ bot }, 0) >= bot * 800 && botMs({ bot }, 1) <= bot * 1200);
    assert.ok(Math.abs(botMs({ bot }, .5) - bot * 1000) < 1);
  }
});
test('四個電腦能用練習設定打完一場', () => {
  const S = E.newRoom('me', '我', { ...PRACTICE });
  assert.equal(S.cfg.bot, 3);
  E.startGame(S);
  for (let i = 0; S.phase !== 'end'; i++) {
    assert.ok(i < 20000);
    if (S.phase === 'over') E.nextHand(S);
    else if (S.phase === 'turn') assert.ok(E.act(S, S.turn, E.botAct(S, S.turn)));
    else { const q = Object.keys(S.claim.opts).find(q => !S.claim.res[q]); assert.ok(E.act(S, +q, E.botAct(S, +q))); }
  }
  assert.equal(S.P.reduce((a, p) => a + p.score, 0), 0);
});
