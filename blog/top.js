import { db, collection, query, where, getDocs, doc, getDoc, h, bg, safeUrl, fmtDate, todayJst, tagColor, renderHeader, CONCERNS } from './common.js';

renderHeader();
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const postUrl = (id) => `post.html?id=${encodeURIComponent(id)}`;

const published = async (name) => (await getDocs(query(collection(db, name), where('status', '==', 'published'))))
  .docs.map((d) => ({ id: d.id, ...d.data() }));
const millis = (p) => p.published_at?.toMillis?.() ?? 0;
const month = (p) => fmtDate(p.published_at).slice(0, 7);

function row(p, rank) {
  return h('a', { class: 'row', href: postUrl(p.id) },
    h('div', { class: 'thumb', style: bg(p.image_url) }, rank ? h('span', { class: 'rank' }, String(rank)) : null),
    h('div', { class: 'text' },
      h('h3', {}, p.title),
      h('div', { class: 'meta' },
        h('span', { class: 'tag', style: `background:${tagColor(p.category)}` }, p.category),
        h('span', {}, `by ${p.author_name} ${fmtDate(p.published_at)}`))));
}

function carousel(posts) {
  const featured = posts.filter((p) => p.featured).slice(0, 3);
  const slides = featured.length ? featured : posts.slice(0, 3);
  if (!slides.length) return;
  let i = 0;
  const draw = () => {
    const at = (n) => slides[(n + slides.length) % slides.length];
    const many = slides.length > 1;
    const peek = (p) => h('div', { class: 'peek', style: bg(p.image_url), 'aria-hidden': 'true' });
    const arrow = (cls, label, mark, step) => h('button', { type: 'button', class: cls, 'aria-label': label, onclick: () => { i += step; draw(); } }, mark);
    $('carousel').replaceChildren(...[
      many && peek(at(i - 1)),
      h('a', { class: 'slide', href: postUrl(at(i).id), style: bg(at(i).image_url) }, h('span', {}, at(i).title)),
      many && peek(at(i + 1)),
      many && arrow('prev', '前の特集', '‹', -1),
      many && arrow('next', '次の特集', '›', 1),
    ].filter(Boolean));
  };
  $('carousel').hidden = false;
  draw();
}

function latest(posts) {
  let shown = 8;
  const draw = () => {
    $('latest').replaceChildren(...posts.slice(0, shown).map((p) => row(p)));
    $('more').hidden = shown >= posts.length;
  };
  $('more').firstElementChild.addEventListener('click', () => { shown += 8; draw(); });
  draw();
}

function popular(posts) {
  // 管理者が順位を指定した記事を先に、残りは閲覧数の多い順
  const list = [...posts].sort((a, b) => (a.popular_order ?? 99) - (b.popular_order ?? 99) || (b.view_count ?? 0) - (a.view_count ?? 0))
    .filter((p) => p.popular_order || p.view_count > 0).slice(0, 4);
  if (!list.length) return;
  $('popular').replaceChildren(...list.map((p, n) => row(p, n + 1)));
  $('popular-block').hidden = false;
}

async function writers() {
  const snap = await getDocs(query(collection(db, 'blog_writers'), where('visible', '==', true)));
  const list = snap.docs.map((d) => d.data()).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (!list.length) return;
  $('writer-list').replaceChildren(...list.map((w) => h('div', { class: 'writer' },
    h('div', { class: 'face', style: bg(w.photo_url) }),
    h('b', {}, w.name), h('small', {}, `管理栄養士 ・ ${w.field}`), h('p', {}, w.intro))));
  $('writers').hidden = false;
  if (location.hash === '#writers') $('writers').scrollIntoView();
}

async function dish() {
  const today = todayJst();
  const d = (await published('blog_dishes')).filter((x) => x.date <= today).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!d) return;
  $('dish').replaceChildren(...[
    h('p', { class: 'en' }, "Today's plate"),
    h('h2', {}, `今日の一皿 ・ ${d.date.replaceAll('-', '.')}`),
    h('div', { class: 'plate', style: bg(d.image_url), role: 'img', 'aria-label': d.name }),
    h('p', { class: 'name' }, d.name),
    h('div', { class: 'chips' }, (d.tags ?? []).map((t) => h('span', {}, t))),
    h('p', { class: 'comment' }, d.comment),
    d.post_id && h('a', { class: 'btn', href: postUrl(d.post_id) }, '作り方を見る'),
  ].filter(Boolean));
  $('dish').hidden = false;
}

async function settings() {
  const data = (await getDoc(doc(db, 'blog_settings', 'site'))).data() ?? {};
  const notices = data.notices ?? [];
  if (notices.length && !filtered) {
    $('notices').replaceChildren(...notices.map((n) => h('li', {}, safeUrl(n.url) ? h('a', { href: n.url }, n.text) : n.text)));
    $('info').hidden = false;
  }
  const phases = (data.phases ?? []).filter((p) => p.message);
  if (!phases.length) return;
  let i = 0;
  const draw = () => {
    const p = phases[i];
    $('phase-buttons').replaceChildren(...phases.map((x, n) => h('button', { type: 'button', 'aria-pressed': String(n === i), onclick: () => { i = n; draw(); } }, x.label)));
    $('phase-body').replaceChildren(...[h('p', { class: 'msg' }, p.message), p.foods && h('p', { class: 'foods' }, `とりたい食材：${p.foods}`)].filter(Boolean));
  };
  draw();
  $('rhythm').hidden = false;
}

const cat = params.get('cat');
const q = params.get('q');
const ym = params.get('month');
const filtered = Boolean(cat || q || ym);
$('concerns').replaceChildren(...CONCERNS.map((c) => h('a', { href: `./?q=${encodeURIComponent(c)}` }, c)));

const fail = (e) => console.error(e);
published('blog_posts').then((all) => {
  all.sort((a, b) => millis(b) - millis(a));
  const months = [...new Set(all.map(month).filter(Boolean))];
  if (months.length) {
    $('archive-list').replaceChildren(...months.map((m) => h('a', { href: `./?month=${m}` }, `${m.slice(0, 4)}年${Number(m.slice(5))}月`)));
    $('archive').hidden = false;
  }
  const posts = all.filter((p) => (!cat || p.category === cat) && (!ym || month(p) === ym)
    && (!q || `${p.title}\n${p.excerpt}\n${p.body}`.includes(q)));
  if (filtered) $('latest-title').textContent = cat || (q ? `「${q}」の記事` : `${ym.replace('.', '年')}月の記事`);
  else { carousel(posts); popular(posts); }
  if (!posts.length) $('latest').replaceChildren(h('p', { class: 'empty' }, filtered ? '該当する記事はまだありません。' : '記事を準備中です。'));
  else latest(posts);
}).catch((e) => {
  fail(e);
  $('latest').replaceChildren(h('p', { class: 'empty' }, '記事を読み込めませんでした。時間をおいて開き直してください。'));
});
if (!filtered) writers().catch(fail);
dish().catch(fail);
settings().catch(fail);
