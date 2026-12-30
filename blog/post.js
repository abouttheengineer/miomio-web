import { app, db, doc, getDoc, updateDoc, increment, h, bg, safeUrl, fmtDate, renderHeader } from './common.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js';

renderHeader();
const root = document.getElementById('article');
const id = new URLSearchParams(location.search).get('id');

// 本文の書き方：「## 」見出し、「- 」箇条書き、「> 」ひとことメモ、「![説明](https://…)」写真、空行で段落
function renderBody(text) {
  return String(text ?? '').split(/\n\s*\n/).flatMap((block) => {
    const lines = block.trim().split('\n');
    if (!lines[0]) return [];
    const img = lines.length === 1 && lines[0].match(/^!\[(.*?)\]\((https:\/\/\S+)\)$/);
    if (img) return [h('img', { src: img[2], alt: img[1], loading: 'lazy' })];
    if (lines[0].startsWith('## ')) {
      const rest = lines.slice(1).join('\n');
      return [h('h2', {}, lines[0].slice(3)), ...renderBody(rest)];
    }
    if (lines.every((l) => l.startsWith('- '))) return [h('ul', {}, lines.map((l) => h('li', {}, l.slice(2))))];
    const quote = lines.every((l) => l.startsWith('> '));
    const inner = lines.flatMap((l, n) => [n ? h('br') : null, quote ? l.slice(2) : l]);
    return [h(quote ? 'blockquote' : 'p', {}, inner)];
  });
}

async function main() {
  await getAuth(app).authStateReady(); // スタッフは下書きをプレビューできる
  const snap = id ? await getDoc(doc(db, 'blog_posts', id)) : null;
  if (!snap?.exists()) throw new Error('not found');
  const p = snap.data();
  const writer = p.author_uid ? (await getDoc(doc(db, 'blog_writers', p.author_uid)).catch(() => null))?.data() : null;
  document.title = `${p.title}｜miomio ブログ`;
  if (p.status !== 'published') root.before(h('p', { class: 'preview' }, 'プレビュー：この記事はまだ公開されていません'));

  root.replaceChildren(...[
    h('p', { class: 'crumb' }, h('a', { href: './' }, 'トップ'), ' ／ ', p.category),
    h('h1', {}, p.title),
    h('div', { class: 'byline' },
      h('div', { class: 'face', style: bg(writer?.photo_url) }),
      h('div', {}, h('b', {}, p.author_name), h('br'), fmtDate(p.published_at))),
    safeUrl(p.image_url) && h('div', { class: 'frame' }, h('img', { src: p.image_url, alt: '' })),
    p.excerpt && h('p', { class: 'lead' }, p.excerpt),
    h('div', { class: 'body' }, renderBody(p.body)),
    p.sources && h('p', { class: 'note' }, `参考文献：${p.sources}`),
    h('p', { class: 'note' }, 'この記事は一般的な栄養の情報です。症状が続くときや治療中の方は、医師にご相談ください。'),
    writer && h('div', { class: 'author' },
      h('div', { class: 'face', style: bg(writer.photo_url) }),
      h('div', {}, h('p', {}, 'この記事を書いた人'), h('b', {}, `${writer.name}（管理栄養士）`), h('p', {}, writer.intro))),
  ].filter(Boolean));

  // 閲覧数は、同じ人が開き直しても1回だけ数える
  const key = `viewed:${id}`;
  if (p.status === 'published' && !getAuth(app).currentUser && !sessionStorage.getItem(key)) {
    sessionStorage.setItem(key, '1');
    updateDoc(snap.ref, { view_count: increment(1) }).catch(() => {});
  }
}

main().catch((e) => {
  console.error(e);
  root.replaceChildren(h('p', { class: 'empty' }, '記事が見つかりませんでした。'), h('p', { class: 'empty' }, h('a', { href: './' }, 'ブログのトップへ')));
});
