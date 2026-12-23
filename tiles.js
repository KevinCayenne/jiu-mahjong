// 牌面全部用 SVG 畫，不用圖檔。每種牌是一個 <symbol id="k編號">。
import { tileName } from './engine.js';
const B = '#1f4a86', G = '#1a7a4c', R = '#c4262a', I = '#fdf6e3', K = '#1d2b3a';

const ring = (x, y, r, c) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${c}"/><circle r="${r * .7}" fill="${I}"/><circle r="${r * .46}" fill="${c}"/><circle r="${r * .16}" fill="${I}"/></g>`;
const rod = (x, y, h, c, a = 0) => `<g transform="translate(${x} ${y}) rotate(${a})" fill="${c}"><rect x="-3.2" y="${-h / 2}" width="6.4" height="${h}" rx="3"/><rect x="-4.6" y="${-h / 2}" width="9.2" height="5" rx="2.5"/><rect x="-4.6" y="-2.5" width="9.2" height="5" rx="2.5"/><rect x="-4.6" y="${h / 2 - 5}" width="9.2" height="5" rx="2.5"/><path d="M0 ${-h / 2 + 6}V-4M0 4V${h / 2 - 6}" stroke="${I}" stroke-width="1.3"/></g>`;
const txt = (s, y, size, c, x = 30) => `<text x="${x}" y="${y}" font-size="${size}" fill="${c}" text-anchor="middle" class="tf">${s}</text>`;

const dots = [
  [[30, 40, 23, B]], [[30, 22, 14, G], [30, 58, 14, B]], [[15, 17, 11, B], [30, 40, 11, R], [45, 63, 11, G]],
  [[17, 22, 11.5, B], [43, 22, 11.5, G], [17, 58, 11.5, G], [43, 58, 11.5, B]],
  [[15, 18, 10, B], [45, 18, 10, G], [30, 40, 10, R], [15, 62, 10, G], [45, 62, 10, B]],
  [[18, 16, 10, G], [42, 16, 10, G], [18, 42, 10, R], [42, 42, 10, R], [18, 65, 10, R], [42, 65, 10, R]],
  [[13, 12, 8, G], [30, 20, 8, G], [47, 28, 8, G], [19, 47, 9, R], [41, 47, 9, R], [19, 67, 9, R], [41, 67, 9, R]],
  [12, 31, 50, 69].flatMap(y => [[19, y, 8.8, B], [41, y, 8.8, B]]),
  [[14, G], [40, R], [66, B]].flatMap(([y, c]) => [11.5, 30, 48.5].map(x => [x, y, 8.6, c])),
].map(a => a.map(p => ring(...p)).join(''));
dots[0] = ring(30, 40, 23, B) + `<g transform="translate(30 40)">${[0, 60, 120, 180, 240, 300].map(a => `<ellipse cy="-6.5" rx="3.4" ry="5" fill="${R}" transform="rotate(${a})"/>`).join('')}<circle r="3" fill="${G}"/></g>`;

const bird = `<g><path d="M22 50C8 56 6 68 10 75c4-8 9-11 16-13zM26 53c-8 8-9 16-6 23 5-7 9-11 13-18zM31 54c-3 9-2 15 2 21 3-7 5-13 4-20z" fill="${G}"/><path d="M24 54C14 44 18 26 32 24c4-10 16-10 17-1l6 3-6 3c1 14-10 27-25 25z" fill="${G}"/><path d="M26 47c-4-8 1-16 11-17-1 9-3 15-11 17z" fill="${B}"/><path d="M39 14c-1-5 1-8 4-10 0 3 1 4 4 4-1 3-2 5-3 8z" fill="${R}"/><circle cx="44" cy="22" r="2" fill="${I}"/><path d="M33 52l3 12M39 49l4 13" stroke="${R}" stroke-width="2.2" stroke-linecap="round"/></g>`;
const row = (y, h, cs) => cs.map((c, i) => rod([13, 30, 47][i], y, h, c)).join('');
const bams = [bird,
  rod(30, 21, 31, G) + rod(30, 59, 31, B), rod(30, 21, 31, G) + rod(17, 59, 31, G) + rod(43, 59, 31, B),
  rod(17, 21, 31, G) + rod(43, 21, 31, B) + rod(17, 59, 31, B) + rod(43, 59, 31, G),
  rod(13, 21, 31, G) + rod(47, 21, 31, B) + rod(30, 40, 31, R) + rod(13, 59, 31, B) + rod(47, 59, 31, G),
  row(21, 31, [G, G, G]) + row(59, 31, [B, B, B]),
  rod(30, 14, 22, R) + row(40, 22, [G, B, G]) + row(66, 22, [G, B, G]),
  rod(9, 21, 31, G) + rod(51, 21, 31, G) + rod(23, 21, 28, G, 28) + rod(37, 21, 28, G, -28) + rod(9, 59, 31, B) + rod(51, 59, 31, B) + rod(23, 59, 28, B, -28) + rod(37, 59, 28, B, 28),
  row(14, 22, [G, R, B]) + row(40, 22, [G, R, B]) + row(66, 22, [G, R, B]),
];
const face = k => {
  if (k < 9) return txt(tileName(k)[0], 35, 33, K) + txt('萬', 72, 35, R);
  if (k < 18) return dots[k - 9];
  if (k < 27) return bams[k - 18];
  if (k === 33) return `<path d="M10 12h40v56H10z" fill="none" stroke="${B}" stroke-width="4"/><path d="M17 19h26v42H17z" fill="none" stroke="${B}" stroke-width="1.6"/>`;
  if (k < 34) return txt(tileName(k), 60, 54, k === 31 ? R : k === 32 ? G : K);
  const c = k < 38 ? R : B, n = (k - 34) % 4 + 1;
  return txt(tileName(k), 38, 36, c) + txt(n, 72, 20, c, 13) + `<g transform="translate(39 59)">${[0, 72, 144, 216, 288].map(a => `<circle cy="-7" r="5.6" fill="${k < 38 ? '#e58a8c' : '#6fae86'}" transform="rotate(${a})"/>`).join('')}<circle r="3.6" fill="${c}"/></g>`;
};
export function installTiles() {
  const s = document.createElement('div');
  s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg>${Array.from({ length: 42 }, (_, k) => `<symbol id="k${k}" viewBox="0 0 60 80">${face(k)}</symbol>`).join('')}</svg>`;
  document.body.prepend(s);
}
export const tile = (k, cls = '', tag = 'i', attr = '') => {
  k |= 0;
  return `<${tag} class="t ${cls}" ${attr} ${tag === 'button' ? `aria-label="${tileName(k)}"` : `role="img" aria-label="${tileName(k)}"`}><svg><use href="#k${k}"/></svg></${tag}>`;
};
export const back = '<i class="t bk"></i>';
