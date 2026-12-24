// 節奏設定：預設值、可調的範圍、時限計算。時間一律以秒存，0 代表不限。
export const FRIENDS = { p: 0, rounds: 1, think: 40, claim: 12, bot: 1 };
export const PRACTICE = { p: 0, rounds: 1, think: 0, claim: 0, bot: 3 };

const STEPS = {
  think: [5, 10, 15, 20, 30, 40, 50, 60, 90, 120, 0],
  claim: [3, 5, 8, 10, 12, 15, 20, 30, 45, 60, 0],
  bot: [0.5, 1, 1.5, 2, 3, 4, 5, 7, 10],
};
const ALLOWED = { p: [0, 1, 2], rounds: [1, 2, 4], ...STEPS };

// 舊存檔缺欄位、別人送來的怪值，都換成合法的設定
export const fixCfg = (cfg, base = FRIENDS) =>
  Object.fromEntries(Object.keys(ALLOWED).map(k => [k, ALLOWED[k].includes(cfg?.[k]) ? cfg[k] : base[k]]));

const next = (cfg, key, dir) => STEPS[key][STEPS[key].indexOf(cfg[key]) + dir];
export const canStep = (cfg, key, dir) => next(cfg, key, dir) !== undefined;
export const stepCfg = (cfg, key, dir) => canStep(cfg, key, dir) ? { ...cfg, [key]: next(cfg, key, dir) } : cfg;
export const label = (cfg, key) => cfg[key] ? `${cfg[key]} 秒` : '不限';

// 目前這一步的時限（毫秒），0 為不限
export function limitMs({ phase, cfg, solo }) {
  if (phase === 'turn') return cfg.think * 1000;
  if (phase === 'claim') return cfg.claim * 1000;
  if (phase === 'over') return solo && !cfg.think ? 0 : 40000; // 自己練習且不限時，結算可以慢慢看
  return 0;
}
export const botMs = (cfg, r = Math.random()) => Math.round(cfg.bot * 1000 * (0.8 + 0.4 * r));
