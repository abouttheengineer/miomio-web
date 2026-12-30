// ブログ共通。Firebase の接続と、画面を組み立てる小道具
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js';
export * from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js';

export const app = initializeApp({
  apiKey: 'AIzaSyBTl8SvsuDot9SsndZZ9bmiQivLFiFnxsU',
  appId: '1:873331043902:web:ab89208b7e0042fe6cab6f',
  projectId: 'miomio-45692',
  authDomain: 'auth.miomio-life.com',
  storageBucket: 'miomio-45692.firebasestorage.app',
});
export const db = getFirestore(app);

export const CATEGORIES = [
  ['DIET', 'ダイエット', '#D3E8C8'],
  ['BODY', '女性のからだ', '#F4CBD5'],
  ['ALLERGY', '体質・アレルギー', '#C6E3DA'],
  ['SPORTS', 'スポーツ栄養', '#CBDDF0'],
  ['RECIPE', 'レシピ', '#F6E0B8'],
];
export const CONCERNS = ['むくみ', '冷え', '肌あれ', '便秘', '貧血', '間食', 'アレルギー'];
export const PHASES = ['生理中', '生理後', '排卵の頃', '生理前'];

// 要素を作る。文字は必ず textContent として入れる（記事の中身を HTML として解釈しない）
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const safeUrl = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : '');
// 背景画像。URL に含まれる引用符などは符号化しておく
export const bg = (u) => (safeUrl(u) ? `background-image:url("${encodeURI(decodeURI(u)).replace(/"/g, '%22')}")` : null);

export const fmtDate = (ts) => (ts?.toDate ? ts.toDate().toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).replaceAll('/', '.') : '');
export const todayJst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
export const tagColor = (cat) => CATEGORIES.find((c) => c[1] === cat)?.[2] ?? '#F8EBEF';

export function renderHeader() {
  const nav = [...CATEGORIES.map(([en, jp]) => [en, jp, `./?cat=${encodeURIComponent(jp)}`]), ['WRITERS', '書いている人', './#writers']];
  document.body.prepend(
    h('div', { class: 'topbar' }, '女性のための栄養コーチング ｜ ', h('a', { href: '../' }, '24時間無料体験')),
    h('header', {},
      h('a', { class: 'logo', href: './' }, h('img', { src: '../assets/images/logo.svg', alt: 'miomio' })),
      h('nav', {}, nav.map(([en, jp, url]) => h('a', { href: url }, h('b', {}, en), jp)))),
  );
}
