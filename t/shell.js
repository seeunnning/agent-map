// Agent.Map — 입구(로그인 화면). 앱 본체는 여기에 없고, 로그인한 구성원만 팀 저장소에서 받아 실행합니다.
(() => {
'use strict';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/', PART = 900000;
const $ = (id) => document.getElementById(id), esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };
const b64 = { enc: (s) => btoa(unescape(encodeURIComponent(s))), dec: (s) => decodeURIComponent(escape(atob(s))) };
const ADMIN = /[?&#]admin\b/.test(location.search + location.hash);
let F = null, user = null, me = null, busy = '', note = '', launched = false;

function parseConfig(txt) { txt = (txt || '').trim(); if (!txt) return null;
  if (/^AM1\./.test(txt)) { try { return JSON.parse(b64.dec(txt.slice(4))); } catch (e) { return null; } }
  const o = {}; ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'].forEach((k) => { const m = new RegExp(k + '["\']?\\s*:\\s*["\']([^"\']+)["\']').exec(txt); if (m) o[k] = m[1]; });
  return o.apiKey && o.projectId && o.authDomain ? o : null; }
const cfg = () => { try { return JSON.parse(ls.get('am.fb') || 'null'); } catch (e) { return null; } };
const myId = () => (user && user.email || '').toLowerCase();
const active = () => !!(user && user.emailVerified && me && me.status === 'active'), admin = () => active() && me.role === 'admin';
const KO = { 'auth/invalid-credential': '이메일이나 비밀번호가 맞지 않아요.', 'auth/wrong-password': '이메일이나 비밀번호가 맞지 않아요.', 'auth/user-not-found': '이메일이나 비밀번호가 맞지 않아요.', 'auth/email-already-in-use': '이미 가입한 이메일이에요. 로그인해 주세요.', 'auth/weak-password': '비밀번호는 6자 이상으로 해 주세요.', 'auth/invalid-email': '이메일 형식이 맞지 않아요.', 'auth/missing-password': '비밀번호를 적어 주세요.', 'auth/too-many-requests': '시도가 너무 많았어요. 잠시 뒤에 다시 해 주세요.', 'auth/user-disabled': '사용이 중지된 계정이에요. 관리자에게 문의해 주세요.', 'auth/network-request-failed': '인터넷 연결을 확인해 주세요.', 'permission-denied': '권한이 없어요. 구성원으로 등록되지 않았거나 차단된 계정이에요.' };
const msg = (e) => KO[e && e.code] || (e && e.message) || String(e);

async function fb() { if (F) return F; const c = cfg(); if (!c) return null;
  const [app, auth, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
  const a = app.initializeApp(c), au = auth.getAuth(a), db = fs.getFirestore(a); F = { auth, fs, au, db, ok: false, distribute, teamCode };
  await new Promise((ok) => { let first = true; auth.onAuthStateChanged(au, async (u) => { if (launched) { if (!u) location.reload(); return; } user = u; me = null; if (u && u.emailVerified) await loadMe(); if (first) { first = false; ok(); } render(); }); });
  return F; }
async function loadMe() { try { const d = await F.fs.getDoc(F.fs.doc(F.db, 'members', myId())); me = d.exists() ? d.data() : { none: true }; } catch (e) { me = { none: true, err: e.code || e.message }; } }
const teamCode = () => 'AM1.' + b64.enc(JSON.stringify(cfg()));
// 누른 순간의 입력값을 잡아 둠: 진행 표시를 그리면서 입력칸이 새로 만들어져도 값이 사라지지 않게. 실패하면 적어 둔 값을 되돌려 놓음
let held = null; const val = (id, raw) => { const x = held && id in held ? held[id] : (($(id) || {}).value || ''); return raw ? x : x.trim(); };
async function run(label, fn, stay) { const snap = {}; document.querySelectorAll('#shBox input:not([type=file]), #shBox textarea, #shBox select').forEach((n) => { if (n.id) snap[n.id] = n.value; });
  held = snap; busy = label; note = ''; render(stay); let failed = false; try { await fn(); } catch (e) { note = msg(e); failed = true; } held = null; busy = ''; if (starting || launched) return; render(stay);
  if (failed) Object.keys(snap).forEach((id) => { const n = $(id); if (n && n.type !== 'password') n.value = snap[id]; }); }

// ---------- 구성원별 표식: 같은 번들이라도 사람마다 받는 코드가 조금씩 다름 (유출되면 누구 것인지 확인)
const hex = (n) => '0x' + n.toString(16);
async function markOf(email, secret, slot) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email + '|' + secret + '|' + slot))); return [0, 2, 4, 6].map((i) => hex((h[i] << 8 | h[i + 1]) | 0x1000)).join(','); }
async function stamp(js, email, meta) { const n = meta.slots || 0; let out = js;
  for (let i = 0; i < n; i++) { const tag = `"@@WM${String(i).padStart(2, '0')}@@";`, m = await markOf(email, meta.secret, i), v = '_0x' + meta.vn + i.toString(16);
    out = out.split(tag).join(`(function(){var ${v}=[${m}];if(typeof ${v}[0x0]==='undefined')return;}());`); }
  return out; }
async function trace(text) { const meta = (await F.fs.getDoc(F.fs.doc(F.db, 'admin', 'meta'))).data(); if (!meta) return []; const t = String(text).replace(/\s+/g, '');
  const mem = (await F.fs.getDocs(F.fs.collection(F.db, 'members'))).docs.map((d) => d.id), res = [];
  for (const em of mem) { let hit = 0; for (let i = 0; i < meta.slots; i++) if (t.includes(await markOf(em, meta.secret, i))) hit++; if (hit) res.push({ email: em, hit, of: meta.slots }); }
  return res.sort((a, b) => b.hit - a.hit); }

// ---------- 관리자: 번들 올리기 → 원본은 admin/ 에, 구성원마다 표식을 넣은 사본은 code/{이메일}/ 에
const chunks = (s) => { const a = []; for (let i = 0; i < s.length; i += PART) a.push(s.slice(i, i + PART)); return a; };
// 저장 전에 gzip으로 줄여 base64 문자열로 나눠 담음 (문서 하나의 크기 제한 때문)
async function pack(s) { const buf = new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); let o = ''; for (let i = 0; i < buf.length; i += 0x8000) o += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(o); }
async function unpack(b) { const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
async function putParts(ref, s, extra) { const p = chunks(await pack(s)); for (let i = 0; i < p.length; i++) await F.fs.setDoc(F.fs.doc(ref, 'parts', String(i)), { d: p[i] }); await F.fs.setDoc(ref, Object.assign({ n: p.length, updated: Date.now() }, extra)); }
async function getParts(ref, n) { const a = await Promise.all(Array.from({ length: n }, (_, i) => F.fs.getDoc(F.fs.doc(ref, 'parts', String(i))))); return await unpack(a.map((d) => d.data().d).join('')); }
async function upload(bundle, onStep) { const metaRef = F.fs.doc(F.db, 'admin', 'meta'), old = (await F.fs.getDoc(metaRef)).data() || {};
  const secret = old.secret || Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join(''), vn = old.vn || Array.from(crypto.getRandomValues(new Uint8Array(2)), (b) => b.toString(16).padStart(2, '0')).join('');
  onStep && onStep('원본 저장'); await putParts(F.fs.doc(F.db, 'admin', 'base'), JSON.stringify(bundle), { v: bundle.v });
  await F.fs.setDoc(metaRef, { secret, vn, slots: bundle.slots || 0, v: bundle.v, built: bundle.built || '', updated: Date.now(), by: myId() });
  const mem = (await F.fs.getDocs(F.fs.collection(F.db, 'members'))).docs.filter((d) => d.data().status === 'active').map((d) => d.id);
  await distribute(mem, onStep, bundle); return mem.length; }
async function distribute(emails, onStep, bundle) { const meta = (await F.fs.getDoc(F.fs.doc(F.db, 'admin', 'meta'))).data(); if (!meta) return 0;
  if (!bundle) { const b = (await F.fs.getDoc(F.fs.doc(F.db, 'admin', 'base'))).data(); if (!b) return 0; bundle = JSON.parse(await getParts(F.fs.doc(F.db, 'admin', 'base'), b.n)); }
  let k = 0; for (const em of emails) { onStep && onStep(`${em} (${++k}/${emails.length})`); const copy = Object.assign({}, bundle, { js: await stamp(bundle.js, em, meta) }); await putParts(F.fs.doc(F.db, 'code', em), JSON.stringify(copy), { v: bundle.v }); }
  return emails.length; }

// ---------- 앱 받기(버전이 같으면 이 브라우저에 받아 둔 것을 씀) → 실행
const idb = (mode, fn) => new Promise((ok) => { try { const r = indexedDB.open('agentmap-shell', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => ok(null); r.onsuccess = () => { const tx = r.result.transaction('k', mode), q = fn(tx.objectStore('k')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => ok(null); }; } catch (e) { ok(null); } });
async function fetchBundle() { const ref = F.fs.doc(F.db, 'code', myId()), head = (await F.fs.getDoc(ref)).data(); if (!head) return null;
  const key = myId() + '|' + head.v + '|' + head.updated, c = await idb('readonly', (s) => s.get('bundle')); if (c && c.key === key) return JSON.parse(c.data);
  const data = await getParts(ref, head.n); await idb('readwrite', (s) => s.put({ key, data }, 'bundle')); return JSON.parse(data); }
function launch(b) { launched = true; F.ok = true; window.__fbShell = F;
  document.title = 'Agent.Map — site analysis'; document.body.className = ''; document.body.innerHTML = b.html;
  const st = document.createElement('style'); st.textContent = b.css; document.head.appendChild(st); const old = $('shellCss'); if (old) old.remove();
  const sc = document.createElement('script'); sc.textContent = b.js; document.body.appendChild(sc); }
let starting = false;
async function start() { if (starting || launched) return; starting = true; busy = '앱을 받는 중'; render(); try { const b = await fetchBundle(); busy = ''; if (!b) { starting = false; note = admin() ? '아직 올린 앱이 없어요. 아래 관리자 도구에서 번들 파일을 올려 주세요.' : '아직 앱이 배포되지 않았어요. 관리자에게 문의해 주세요.'; render(true); return; } launch(b); } catch (e) { starting = false; busy = ''; note = '앱을 받지 못했어요: ' + msg(e); render(true); } }

// ---------- 화면
function render(stay) { if (launched) return; const box = $('shBox'); if (!box) return; const c = cfg(); let h = '';
  const tail = `${note ? `<p class="sh-note">${esc(note)}</p>` : ''}${busy ? `<p class="sh-busy">${esc(busy)}…</p>` : ''}`;
  if (!c) h = `<h2>팀에 연결하기</h2><p>관리자에게 받은 <b>팀 연결 코드</b>(AM1.으로 시작)를 붙여 넣으세요.</p><textarea id="shCfg" rows="5" placeholder="AM1.… (팀을 처음 만드는 관리자는 firebaseConfig = { … } 조각)"></textarea><div class="row"><button class="pri" id="shCfgOk">연결</button></div><p class="hint">이 정보는 이 브라우저에만 저장돼요.</p>${tail}`;
  else if (!F) h = `<p class="sh-busy">연결하는 중…</p>${tail}`;
  else if (!user) h = `<h2>로그인</h2><label>이메일<input type="email" id="shEm" autocomplete="username"></label><label>비밀번호<input type="password" id="shPw" autocomplete="current-password"></label>
      <div class="row"><button class="pri" id="shIn">로그인</button><button id="shUp">처음이에요 (가입)</button><button id="shRs">비밀번호 재설정 메일</button></div><p class="hint">관리자가 구성원으로 등록한 이메일만 쓸 수 있어요. 가입하면 이메일로 인증 링크가 가요.</p>${tail}<p class="foot"><button class="lnk" id="shUnlink">다른 팀에 연결 (연결 정보 지우기)</button></p>`;
  else if (!user.emailVerified) h = `<h2>이메일 인증</h2><p><b>${esc(user.email)}</b>로 인증 메일을 보냈어요. 메일의 링크를 누른 뒤 아래 버튼을 눌러 주세요. 메일이 안 보이면 스팸함도 확인해 주세요.</p><div class="row"><button class="pri" id="shChk">인증했어요</button><button id="shResend">인증 메일 다시 보내기</button><button id="shOut">로그아웃</button></div>${tail}`;
  else if (!active()) h = `<h2>${me && me.status === 'blocked' ? '차단된 계정이에요' : '아직 구성원이 아니에요'}</h2><p><b>${esc(user.email)}</b> ${me && me.status === 'blocked' ? '계정은 관리자가 사용을 중지했어요.' : '은(는) 구성원 목록에 없어요. 관리자에게 이 이메일을 등록해 달라고 요청해 주세요.'}</p><div class="row"><button id="shChk">다시 확인</button><button id="shOut">로그아웃</button></div>${tail}`;
  else if (!stay && !ADMIN && !busy && !note) { start(); return; }
  else h = `<p><b>${esc(user.email)}</b> · ${admin() ? '관리자' : '구성원'}</p>${tail}<div class="row">${busy ? '' : '<button class="pri" id="shGo">앱 열기</button>'}<button id="shOut">로그아웃</button></div>
      ${admin() ? `<h3>관리자 도구</h3><p class="hint">새 버전: 빌드한 <code>agentmap-bundle.json</code>을 고르면 구성원마다 표식을 넣어 배포해요.</p><div class="row"><input type="file" id="shFile" accept=".json,application/json"><button id="shUpload">올리기</button></div>
        <p class="hint">유출 추적: 밖에서 발견된 코드를 붙여 넣으면 누구에게 배포된 사본인지 찾아요.</p><textarea id="shTrace" rows="3" placeholder="발견된 코드 붙여 넣기"></textarea><div class="row"><button id="shTraceGo">찾기</button></div><div id="shTraceOut"></div>` : ''}`;
  box.innerHTML = h; wire(); }
function wire() { const on = (id, fn) => { const n = $(id); if (n) n.onclick = fn; }, v = (id) => val(id);
  on('shCfgOk', () => { const c = parseConfig(v('shCfg')); if (!c) { note = '연결 정보를 읽지 못했어요. 팀 연결 코드를 그대로 붙여 넣어 주세요.'; render(); return; } ls.set('am.fb', JSON.stringify(c)); note = ''; render(); fb().then(() => render()).catch((e) => { note = '연결하지 못했어요: ' + msg(e); render(); }); });
  on('shUnlink', () => { ls.set('am.fb', ''); location.reload(); });
  on('shIn', () => run('로그인하는 중', () => F.auth.signInWithEmailAndPassword(F.au, v('shEm'), val('shPw', true))));
  on('shUp', () => run('가입하는 중', async () => { const c = await F.auth.createUserWithEmailAndPassword(F.au, v('shEm'), val('shPw', true)); await F.auth.sendEmailVerification(c.user); }));
  on('shRs', () => run('메일 보내는 중', async () => { if (!v('shEm')) throw new Error('이메일을 먼저 적어 주세요.'); await F.auth.sendPasswordResetEmail(F.au, v('shEm')); note = '가입된 이메일이라면 비밀번호 재설정 메일이 갔어요.'; }));
  on('shResend', () => run('메일 보내는 중', async () => { await F.auth.sendEmailVerification(user); note = '인증 메일을 다시 보냈어요.'; }));
  on('shChk', () => run('확인하는 중', async () => { await user.reload(); await user.getIdToken(true); user = F.au.currentUser; if (user.emailVerified) { await loadMe(); if (!active()) note = '아직 구성원으로 등록되지 않았어요.'; } else note = '아직 인증되지 않았어요. 메일의 링크를 눌러 주세요.'; }));
  on('shOut', () => run('로그아웃하는 중', () => F.auth.signOut(F.au)));
  on('shGo', () => { note = ''; start(); });
  const readBundleFile = async (f) => { if (/\.gz$/i.test(f.name) || f.type === 'application/gzip') { return await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text(); } return await f.text(); };   // .json 또는 .json.gz(압축) 모두 받음
  on('shUpload', () => { const f = $('shFile').files[0]; if (!f) { note = '번들 파일을 골라 주세요.'; render(true); return; }
    readBundleFile(f).then((t) => { let b; try { b = JSON.parse(t); } catch (e) { b = null; } if (!b || !b.js || !b.html || !b.css || !b.v) { note = '번들 파일 형식이 맞지 않아요.'; render(true); return; }
      busy = '올리는 중'; note = ''; render(true); upload(b, (s) => { busy = '올리는 중 · ' + s; const el = document.querySelector('.sh-busy'); if (el) el.textContent = busy + '…'; }).then((n) => { busy = ''; note = `v${b.v}을(를) 구성원 ${n}명에게 배포했어요.`; render(true); }).catch((e) => { busy = ''; note = '올리지 못했어요: ' + msg(e); render(true); }); }); });
  on('shTraceGo', () => { const o = $('shTraceOut'); o.textContent = '찾는 중…'; trace(v('shTrace')).then((r) => { o.innerHTML = r.length ? r.map((x) => `<p><b>${esc(x.email)}</b> — 표식 ${x.hit}/${x.of}개 일치</p>`).join('') : '<p>일치하는 표식을 찾지 못했어요.</p>'; }).catch((e) => { o.textContent = msg(e); }); }); }

window.__shell = { launch, stamp, markOf, parseConfig, chunks, pack, unpack, upload, distribute, fetchBundle, trace, set user(v) { user = v; }, set me(v) { me = v; }, set F(v) { F = v; }, get state() { return { cfg: !!cfg(), user: user && user.email, verified: !!(user && user.emailVerified), active: active(), admin: admin(), launched }; } };
if (window.__shellDev) return;
render(); if (cfg()) fb().then(() => render()).catch((e) => { note = '연결하지 못했어요: ' + msg(e); render(); });
})();
