import { app, db, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, query, where, serverTimestamp, h, bg, fmtDate, todayJst, CATEGORIES, PHASES } from './common.js';
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-storage.js';

const auth = getAuth(app);
const storage = getStorage(app);
const panel = document.getElementById('panel');
const tabs = document.getElementById('tabs');
let me = null; // { uid, name, admin }

const STATUS = { draft: '下書き', review: '確認待ち', published: '公開中' };
const show = (...nodes) => { panel.replaceChildren(...nodes.filter(Boolean)); window.scrollTo(0, 0); };
const label = (text, control) => [h('label', { for: control.id }, text), control];
let seq = 0;
const input = (value, attrs = {}) => { const el = h('input', { id: `f${++seq}`, type: 'text', ...attrs }); el.value = value ?? ''; return el; };
const area = (value, rows, attrs = {}) => { const el = h('textarea', { id: `f${++seq}`, rows: String(rows), ...attrs }); el.value = value ?? ''; return el; };
const select = (value, options) => { const el = h('select', { id: `f${++seq}` }, options.map(([v, t]) => h('option', { value: v }, t))); if (value) el.value = value; return el; };
const check = (text, checked) => { const box = h('input', { type: 'checkbox' }); box.checked = Boolean(checked); return { box, el: h('label', { class: 'check' }, box, text) }; };
const button = (text, onclick, cls = 'small') => h('button', { type: 'button', class: cls, onclick }, text);
const errorLine = () => h('p', { class: 'error', role: 'alert' });

// 保存などの操作。二度押しを防ぎ、失敗したら理由を画面に出す
function act(err, fn) {
  return async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    err.textContent = '';
    try { await fn(); } catch (e) {
      console.error(e);
      err.textContent = e.code === 'permission-denied' || e.code === 'storage/unauthorized' ? 'この操作の権限がありません。' : `失敗しました：${e.message}`;
    } finally { b.disabled = false; }
  };
}

// 写真は縮小して JPEG にしてから送る（撮影場所などの情報も消える）
async function upload(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = h('canvas', { width: String(Math.round(img.width * scale)), height: String(Math.round(img.height * scale)) });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  const target = ref(storage, `blog/${me.uid}/${crypto.randomUUID()}.jpg`);
  await uploadBytes(target, blob, { contentType: 'image/jpeg' });
  return getDownloadURL(target);
}

function photoField(url, err) {
  const state = { url: url ?? '', busy: false };
  const preview = h('div', { class: 'thumb-preview', style: bg(state.url) });
  const file = h('input', { id: `f${++seq}`, type: 'file', accept: 'image/jpeg,image/png,image/webp' });
  file.addEventListener('change', async () => {
    if (!file.files[0]) return;
    state.busy = true;
    err.textContent = '写真を送っています…';
    try {
      state.url = await upload(file.files[0]);
      preview.style.cssText = bg(state.url);
      err.textContent = '';
    } catch (e) { console.error(e); err.textContent = `写真を送れませんでした：${e.message}`; }
    state.busy = false;
  });
  return { state, nodes: [h('label', { for: file.id }, '写真（使う権利があるもの）'), preview, file] };
}

const list = async (name) => {
  const col = collection(db, name);
  return (await getDocs(col)).docs.map((d) => ({ id: d.id, ...d.data() }));
};

function itemRow(x, title, sub, onEdit) {
  return h('div', { class: 'item' },
    h('div', {}, h('span', { class: `status ${x.status}` }, STATUS[x.status] ?? x.status), h('b', {}, title), h('br'), h('small', {}, sub)),
    button(me.admin || (x.author_uid === me.uid && x.status !== 'published') ? '編集' : '確認', onEdit));
}

/* ── 記事 ── */
async function postsView() {
  const posts = (await list('blog_posts')).sort((a, b) => (b.updated_at?.toMillis?.() ?? 0) - (a.updated_at?.toMillis?.() ?? 0));
  show(h('div', { class: 'card' },
    h('h2', { class: 'title' }, '記事'),
    button('新しい記事を書く', () => postForm(null), 'btn'),
    posts.map((p) => itemRow(p, p.title, `${p.category} ・ ${p.author_name} ・ 閲覧 ${p.view_count ?? 0}`, () => postForm(p)))));
}

function postForm(p) {
  const x = p ?? { status: 'draft', author_uid: me.uid, author_name: me.name };
  const err = errorLine();
  const editable = me.admin || (x.author_uid === me.uid && x.status !== 'published');
  const title = input(x.title, { maxlength: '80', placeholder: '例：生理前の「食べたい」は、がまんしなくていい' });
  const category = select(x.category, CATEGORIES.map((c) => [c[1], c[1]]));
  const excerpt = area(x.excerpt, 3, { maxlength: '200' });
  const body = area(x.body, 18);
  const sources = area(x.sources, 2);
  const photo = photoField(x.image_url, err);
  const insert = (text) => () => {
    body.setRangeText(text, body.selectionStart, body.selectionEnd, 'end');
    body.focus();
  };
  const bodyPhoto = h('input', { id: `f${++seq}`, type: 'file', accept: 'image/jpeg,image/png,image/webp' });
  bodyPhoto.addEventListener('change', async () => {
    if (!bodyPhoto.files[0]) return;
    err.textContent = '写真を送っています…';
    try { insert(`\n\n![写真の説明](${await upload(bodyPhoto.files[0])})\n\n`)(); err.textContent = ''; }
    catch (e) { console.error(e); err.textContent = `写真を送れませんでした：${e.message}`; }
  });
  const checks = ['「治る」「必ず痩せる」のように断定していない', '出典を書いた（必要な場合）', '写真を使う権利がある', '相談者が特定されない'].map((t) => check(t, x.status === 'published'));
  const featured = check('トップのスライドに出す', x.featured);
  const rank = input(x.popular_order ?? '', { type: 'number', min: '1', max: '4', placeholder: '空欄なら閲覧数の順' });

  const save = (status) => act(err, async () => {
    if (photo.state.busy) throw new Error('写真を送り終わるまでお待ちください');
    if (!title.value.trim()) throw new Error('タイトルを入れてください');
    if (status !== 'draft' && !body.value.trim()) throw new Error('本文を入れてください');
    if (status !== 'draft' && checks.some((c) => !c.box.checked)) throw new Error('公開前チェックをすべて確認してください');
    const data = {
      title: title.value.trim(), category: category.value, excerpt: excerpt.value.trim(), body: body.value,
      sources: sources.value.trim(), image_url: photo.state.url, status, updated_at: serverTimestamp(),
    };
    if (me.admin) {
      data.featured = featured.box.checked;
      data.popular_order = rank.value ? Number(rank.value) : null;
      if (status === 'published' && !x.published_at) data.published_at = serverTimestamp();
    }
    if (p) await updateDoc(doc(db, 'blog_posts', p.id), data);
    else await addDoc(collection(db, 'blog_posts'), {
      featured: false, popular_order: null, ...data, author_uid: me.uid, author_name: me.name, view_count: 0,
    });
    await postsView();
  });

  show(h('div', { class: 'card' },
    h('h2', { class: 'title' }, p ? '記事を編集' : '記事を書く'),
    h('p', {}, h('span', { class: `status ${x.status}` }, STATUS[x.status]), `書いた人：${x.author_name}`, x.published_at ? ` ・ 公開日 ${fmtDate(x.published_at)}` : ''),
    label('タイトル', title), label('カテゴリー', category), photo.nodes,
    label('書き出し（記事の最初に枠で出ます）', excerpt),
    h('div', { class: 'actions' },
      button('見出し', insert('\n\n## 見出し\n\n')), button('箇条書き', insert('\n\n- 項目\n- 項目\n\n')),
      button('ひとことメモ', insert('\n\n> ここに書く\n\n'))),
    label('本文（空行で段落が分かれます）', body), label('本文に写真を入れる', bodyPhoto),
    label('参考文献', sources),
    h('label', {}, '公開前チェック'), checks.map((c) => c.el),
    me.admin && [featured.el, label('人気の記事の順位（1〜4）', rank)].flat(),
    h('div', { class: 'actions' },
      editable && button('下書き保存', save('draft')),
      editable && !me.admin && button('公開の確認を依頼', save('review'), 'btn'),
      me.admin && button(x.status === 'published' ? '公開中の記事を更新' : '公開する', save('published'), 'btn'),
      p && h('a', { class: 'small', href: `post.html?id=${encodeURIComponent(p.id)}`, target: '_blank', rel: 'noopener' }, '保存した内容をプレビュー'),
      p && editable && button('削除', act(err, async () => {
        if (!confirm('この記事を削除します。元に戻せません。')) return;
        await deleteDoc(doc(db, 'blog_posts', p.id));
        await postsView();
      })),
      button('一覧に戻る', () => postsView())),
    err));
}

/* ── 今日の一皿 ── */
async function dishesView() {
  const dishes = (await list('blog_dishes')).sort((a, b) => b.date.localeCompare(a.date));
  show(h('div', { class: 'card' },
    h('h2', { class: 'title' }, '今日の一皿'),
    button('一皿を登録する', () => dishForm(null).catch(console.error), 'btn'),
    dishes.map((d) => itemRow(d, d.name, `表示する日：${d.date}`, () => dishForm(d).catch(console.error)))));
}

async function dishForm(d) {
  const x = d ?? { status: 'draft', author_uid: me.uid, date: todayJst() };
  const err = errorLine();
  const editable = me.admin || (x.author_uid === me.uid && x.status !== 'published');
  const posts = (await list('blog_posts')).filter((p) => p.status === 'published' || p.id === x.post_id);
  const name = input(x.name, { maxlength: '40' });
  const comment = area(x.comment, 2, { maxlength: '100' });
  const tags = input((x.tags ?? []).join('、'), { placeholder: '例：調理15分、たんぱく質、冷え対策' });
  const date = input(x.date, { type: 'date' });
  const post = select(x.post_id, [['', 'なし'], ...posts.map((p) => [p.id, p.title])]);
  const photo = photoField(x.image_url, err);
  const save = (status) => act(err, async () => {
    if (photo.state.busy) throw new Error('写真を送り終わるまでお待ちください');
    if (!name.value.trim() || !date.value) throw new Error('料理名と表示する日を入れてください');
    const data = {
      name: name.value.trim(), comment: comment.value.trim(), date: date.value, post_id: post.value,
      tags: tags.value.split(/[、,]/).map((t) => t.trim()).filter(Boolean).slice(0, 4),
      image_url: photo.state.url, status, author_uid: x.author_uid,
    };
    if (d) await updateDoc(doc(db, 'blog_dishes', d.id), data);
    else await addDoc(collection(db, 'blog_dishes'), data);
    await dishesView();
  });
  show(h('div', { class: 'card' },
    h('h2', { class: 'title' }, '今日の一皿'),
    label('料理名', name), label('ひとこと', comment), label('タグ（4つまで、「、」で区切る）', tags),
    label('表示する日', date), label('作り方の記事', post), photo.nodes,
    h('div', { class: 'actions' },
      editable && button('下書き保存', save('draft')),
      editable && !me.admin && button('公開の確認を依頼', save('review'), 'btn'),
      me.admin && button('公開する', save('published'), 'btn'),
      d && editable && button('削除', act(err, async () => {
        if (!confirm('この一皿を削除します。元に戻せません。')) return;
        await deleteDoc(doc(db, 'blog_dishes', d.id));
        await dishesView();
      })),
      button('一覧に戻る', () => dishesView())),
    err));
}

/* ── 書いている人（管理者） ── */
async function writersView() {
  const [writers, users] = await Promise.all([
    list('blog_writers'),
    getDocs(query(collection(db, 'users'), where('role', 'in', ['staff', 'dietitian', 'admin']))),
  ]);
  show(...users.docs.map((u) => writerCard(u, writers)));
}

function writerCard(u, writers) {
  const w = writers.find((x) => x.id === u.id) ?? {};
  const err = errorLine();
  const name = input(w.name ?? u.data().name);
  const field = input(w.field, { placeholder: '例：ダイエット担当' });
  const intro = area(w.intro, 2, { maxlength: '120' });
  const order = input(w.order ?? '', { type: 'number' });
  const visible = check('ブログに表示する', w.visible);
  const photo = photoField(w.photo_url, err);
  return h('div', { class: 'card' },
    h('h2', { class: 'title' }, u.data().name ?? u.id),
    label('表示する名前', name), label('担当分野', field), label('ひとこと紹介', intro), label('並び順', order), photo.nodes, visible.el,
    h('div', { class: 'actions' }, button('保存', act(err, async () => {
      if (photo.state.busy) throw new Error('写真を送り終わるまでお待ちください');
      await setDoc(doc(db, 'blog_writers', u.id), {
        name: name.value.trim(), field: field.value.trim(), intro: intro.value.trim(),
        order: Number(order.value || 0), visible: visible.box.checked, photo_url: photo.state.url,
      });
      err.textContent = '保存しました。';
    }), 'btn')),
    err);
}

/* ── お知らせ・今日のわたし（管理者） ── */
async function settingsView() {
  const data = (await getDoc(doc(db, 'blog_settings', 'site'))).data() ?? {};
  const err = errorLine();
  const notices = area((data.notices ?? []).map((n) => (n.url ? `${n.text} | ${n.url}` : n.text)).join('\n'), 5);
  const phases = PHASES.map((phase) => {
    const old = (data.phases ?? []).find((p) => p.label === phase) ?? {};
    return { phase, message: input(old.message), foods: input(old.foods) };
  });
  show(h('div', { class: 'card' },
    h('h2', { class: 'title' }, 'お知らせ'),
    label('1行に1件。リンクは「文章 | https://…」', notices),
    h('h2', { class: 'title', style: 'margin-top:28px' }, '今日のわたし'),
    h('p', {}, '管理栄養士が確認した文章を入れてください。すべて空欄なら、ブログには出ません。'),
    phases.map((p) => [label(`${p.phase}：ひとこと`, p.message), label(`${p.phase}：とりたい食材`, p.foods)].flat()),
    h('div', { class: 'actions' }, button('保存', act(err, async () => {
      await setDoc(doc(db, 'blog_settings', 'site'), {
        notices: notices.value.split('\n').map((line) => {
          const [text, url = ''] = line.split('|').map((s) => s.trim());
          return { text, url };
        }).filter((n) => n.text),
        phases: phases.map((p) => ({ label: p.phase, message: p.message.value.trim(), foods: p.foods.value.trim() })),
      });
      err.textContent = '保存しました。';
    }), 'btn')),
    err));
}

/* ── ログイン ── */
function loginView(message = '') {
  tabs.replaceChildren();
  const email = input('', { type: 'email', autocomplete: 'username' });
  const password = input('', { type: 'password', autocomplete: 'current-password' });
  const err = errorLine();
  err.textContent = message;
  const form = h('form', { class: 'card' },
    h('h2', { class: 'title' }, 'スタッフログイン'),
    label('メールアドレス', email), label('パスワード', password),
    h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn' }, 'ログイン')), err);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    err.textContent = '';
    try { await signInWithEmailAndPassword(auth, email.value.trim(), password.value); }
    catch (e) { console.error(e); err.textContent = 'ログインできませんでした。メールアドレスとパスワードを確認してください。'; }
  });
  show(form);
}

const VIEWS = [['記事', postsView, false], ['今日の一皿', dishesView, false], ['書いている人', writersView, true], ['お知らせ・今日のわたし', settingsView, true]];
function open(view, b) {
  [...tabs.children].forEach((c) => c.removeAttribute('aria-current'));
  b?.setAttribute('aria-current', 'true');
  view().catch((e) => { console.error(e); show(h('p', { class: 'error' }, `読み込めませんでした：${e.message}`)); });
}

let rejected = '';
onAuthStateChanged(auth, async (user) => {
  if (!user) { loginView(rejected); rejected = ''; return; }
  const profile = (await getDoc(doc(db, 'users', user.uid))).data();
  if (!['staff', 'dietitian', 'admin'].includes(profile?.role)) {
    rejected = 'このアカウントでは使えません。';
    await signOut(auth);
    return;
  }
  me = { uid: user.uid, name: profile.name || '管理栄養士', admin: profile.role === 'admin' };
  tabs.replaceChildren(...VIEWS.filter((v) => me.admin || !v[2]).map(([t, view]) => h('button', { type: 'button', onclick: (e) => open(view, e.currentTarget) }, t)),
    h('button', { type: 'button', onclick: () => signOut(auth) }, 'ログアウト'));
  open(postsView, tabs.firstElementChild);
});
