// Agent.Map — 입구(로그인 화면). 앱 본체는 여기에 없고, 로그인한 구성원만 팀 저장소에서 받아 실행합니다.
(() => {
'use strict';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/', PART = 900000;
const $ = (id) => document.getElementById(id), esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };
const b64 = { enc: (s) => btoa(unescape(encodeURIComponent(s))), dec: (s) => decodeURIComponent(escape(atob(s))) };
const ADMIN = /[?&#]admin\b/.test(location.search + location.hash);
let F = null, user = null, me = null, busy = '', note = '', launched = false;
let adminView = ADMIN, A = null, tab = 'mem', pend = null, okNote = '', loadingA = false, mode = 'in', editTeam = '', signing = false, keepWish = null;   // 관리자 화면: A=불러온 자료, pend=올리려고 고른 새 버전

function parseConfig(txt) { txt = (txt || '').trim(); if (!txt) return null;
  if (/^AM1\./.test(txt)) { try { return JSON.parse(b64.dec(txt.slice(4))); } catch (e) { return null; } }
  const o = {}; ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'].forEach((k) => { const m = new RegExp(k + '["\']?\\s*:\\s*["\']([^"\']+)["\']').exec(txt); if (m) o[k] = m[1]; });
  return o.apiKey && o.projectId && o.authDomain ? o : null; }
// 팀 연결 정보: 이 브라우저에 저장된 것이 먼저, 없으면 team.js 에 넣어 둔 기본값(AM1.… 코드나 가입 안내 주소) — 처음 쓰는 PC에서도 바로 로그인 화면이 뜸
const teamDefault = () => { try { let t = String(window.__AM_TEAM || '').trim(); const m = /[#&]join=([^&\s]+)/.exec(t); if (m) t = decodeURIComponent(m[1]); const k = /^AM1\.[A-Za-z0-9+\/=]+/.exec(t); if (k) t = k[0]; return t ? parseConfig(t) : null; } catch (e) { return null; } };
const cfg = () => { try { return JSON.parse(ls.get('am.fb') || 'null') || teamDefault(); } catch (e) { return teamDefault(); } };
const HASH0 = location.hash;   // 아래에서 주소의 꼬리표(#…)를 지우므로, 개인 링크 코드를 읽을 수 있게 먼저 보관
// 초대 링크(…/t/#join=AM1.…)로 들어오면 팀 연결 코드를 붙여 넣는 단계를 건너뜀
(() => { const m = /[#&]join=([^&]+)/.exec(location.hash); if (!m) return; let c = null; try { c = parseConfig(decodeURIComponent(m[1])); } catch (e) {} if (c && !ls.get('am.fb')) ls.set('am.fb', JSON.stringify(c)); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} })();
const IDD = '@id.agentmap.invalid';   // 사번 로그인용 계정 주소(실제 메일 주소가 아님). 예전 이메일 계정(관리자)은 그대로 이메일이 식별자
const midOf = (em) => { em = String(em || '').toLowerCase(); return em.endsWith(IDD) ? em.split('.')[0] : em; };
const myId = () => midOf(user && user.email);
const normNo = (x) => String(x || '').trim().toLowerCase(), okNo = (x) => /^[a-z0-9][a-z0-9_-]{0,29}$/.test(x);
const rnd = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
const whoAmI = () => (me && me.name) || myId();
// 개인 링크(…#i=사번.일회용코드)로 들어온 경우: 새로 고쳐도 남도록 이 탭에만 적어 둠
let inv = (() => { const m = /[#&]i=([A-Za-z0-9_-]+)\.([a-f0-9]{16,})/.exec(HASH0); let v = null; try { if (m) { v = { id: m[1].toLowerCase(), t: m[2] }; sessionStorage.setItem('am.inv', JSON.stringify(v)); } else v = JSON.parse(sessionStorage.getItem('am.inv') || 'null'); } catch (e) {} return v; })();
let preNo = '';   // 이미 쓴 개인 링크로 들어온 사람의 사번(로그인 칸에 미리 적어 줌)
const dropInv = () => { inv = null; try { sessionStorage.removeItem('am.inv'); } catch (e) {} };
// 이미 가입에 쓴 개인 링크인지: 그 사번의 로그인 계정이 이미 있으면(ids/사번) 가입 화면 대신 로그인 화면으로
const usedInv = async () => { if (!inv || !F) return false; let ex = false; try { ex = (await F.fs.getDoc(F.fs.doc(F.db, 'ids', inv.id))).exists(); } catch (e) {} if (!ex) return false; preNo = inv.id; dropInv(); mode = 'in'; note = '이 링크는 이미 가입에 쓰였어요. 사번과 비밀번호로 로그인해 주세요.'; return true; };
const active = () => !!(user && me && me.status === 'active'), admin = () => active() && me.role === 'admin';
const KO = { 'auth/invalid-credential': '사번이나 비밀번호가 맞지 않아요.', 'auth/wrong-password': '사번이나 비밀번호가 맞지 않아요.', 'auth/user-not-found': '사번이나 비밀번호가 맞지 않아요.', 'auth/email-already-in-use': '이미 가입된 사번이에요. 로그인해 주세요.', 'auth/weak-password': '비밀번호는 6자 이상으로 해 주세요.', 'auth/invalid-email': '이메일 형식이 맞지 않아요.', 'auth/missing-password': '비밀번호를 적어 주세요.', 'auth/too-many-requests': '시도가 너무 많았어요. 잠시 뒤에 다시 해 주세요.', 'auth/user-disabled': '사용이 중지된 계정이에요. 관리자에게 문의해 주세요.', 'auth/network-request-failed': '인터넷 연결을 확인해 주세요.', 'permission-denied': '권한이 없어요. 아직 승인되지 않았거나 차단된 계정이에요.' };
const msg = (e) => KO[e && e.code] || (e && e.message) || String(e);

async function fb() { if (F) return F; const c = cfg(); if (!c) return null;
  const [app, auth, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
  const a = app.initializeApp(c), au = auth.getAuth(a), db = fs.getFirestore(a); F = { auth, fs, au, db, ok: false, distribute, teamCode };
  await new Promise((ok) => { let first = true; auth.onAuthStateChanged(au, async (u) => { if (launched) { if (!u) location.reload(); return; } if (signing) { user = u; return; } user = u; me = null; if (u) await loadMe(); if (first) { first = false; ok(); } render(); }); });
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
async function getParts(ref, n, onProg) { let got = 0; const a = await Promise.all(Array.from({ length: n }, (_, i) => F.fs.getDoc(F.fs.doc(ref, 'parts', String(i))).then((d) => { got++; onProg && onProg(got / n); return d; }))); return await unpack(a.map((d) => d.data().d).join('')); }
async function upload(bundle, onStep) { const metaRef = F.fs.doc(F.db, 'admin', 'meta'), old = (await F.fs.getDoc(metaRef)).data() || {};
  const secret = old.secret || Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join(''), vn = old.vn || Array.from(crypto.getRandomValues(new Uint8Array(2)), (b) => b.toString(16).padStart(2, '0')).join('');
  onStep && onStep('원본 저장'); await putParts(F.fs.doc(F.db, 'admin', 'base'), JSON.stringify(bundle), { v: bundle.v });
  await F.fs.setDoc(metaRef, { secret, vn, tks: bundle.tks || old.tks || '', slots: bundle.slots || 0, v: bundle.v, built: bundle.built || '', updated: Date.now(), by: myId() });
  const mem = (await F.fs.getDocs(F.fs.collection(F.db, 'members'))).docs.filter((d) => d.data().status === 'active' || d.data().status === 'invited').map((d) => d.id);
  await distribute(mem, onStep, bundle); return mem.length; }
async function distribute(emails, onStep, bundle) { const meta = (await F.fs.getDoc(F.fs.doc(F.db, 'admin', 'meta'))).data(); if (!meta) return 0;
  if (!bundle) { const b = (await F.fs.getDoc(F.fs.doc(F.db, 'admin', 'base'))).data(); if (!b) return 0; bundle = JSON.parse(await getParts(F.fs.doc(F.db, 'admin', 'base'), b.n)); }
  let k = 0; for (const em of emails) { onStep && onStep(`${em} (${++k}/${emails.length})`); const copy = Object.assign({}, bundle, { js: await stamp(bundle.js, em, meta) }); delete copy.tks; await putParts(F.fs.doc(F.db, 'code', em), JSON.stringify(copy), { v: bundle.v }); }
  return emails.length; }

// ---------- 앱 받기(버전이 같으면 이 브라우저에 받아 둔 것을 씀) → 실행
const idb = (mode, fn) => new Promise((ok) => { try { const r = indexedDB.open('agentmap-shell', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => ok(null); r.onsuccess = () => { const tx = r.result.transaction('k', mode), q = fn(tx.objectStore('k')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => ok(null); }; } catch (e) { ok(null); } });
async function fetchBundle() { const ref = F.fs.doc(F.db, 'code', myId()), head = (await F.fs.getDoc(ref)).data(); if (!head) return null;
  const key = myId() + '|' + head.v + '|' + head.updated, c = await idb('readonly', (s) => s.get('bundle')); if (c && c.key === key) return JSON.parse(c.data);
  const data = await getParts(ref, head.n, (f) => { const b = $('shLdBar'), t = $('shLdPct'); if (b) b.style.width = Math.round(8 + f * 92) + '%'; if (t) t.textContent = Math.round(f * 100) + '%'; }); await idb('readwrite', (s) => s.put({ key, data }, 'bundle')); return JSON.parse(data); }
function launch(b) { launched = true; document.onclick = null; F.ok = true; window.__fbShell = F;
  document.title = 'Agent.Map — site analysis'; document.body.className = ''; document.body.innerHTML = b.html;
  const st = document.createElement('style'); st.textContent = b.css; document.head.appendChild(st); const old = $('shellCss'); if (old) old.remove();
  const sc = document.createElement('script'); sc.textContent = b.js; document.body.appendChild(sc); }
let starting = false;
async function start() { if (starting || launched) return; starting = true; busy = '앱을 받는 중'; render(); try { const b = await fetchBundle(); busy = ''; if (!b) { starting = false; note = admin() ? (adminView = true, tab = 'ver', '아직 올린 앱이 없어요. 앱 버전 탭에서 새 버전 파일을 올려 주세요.') : '아직 앱이 배포되지 않았어요. 관리자에게 문의해 주세요.'; render(true); return; } launch(b); } catch (e) { starting = false; busy = ''; note = '앱을 받지 못했어요: ' + msg(e); render(true); } }

// ---------- 관리자 화면: 구성원 · 앱 버전 · 팀 공용 키 · 유출 추적 · 도움말
const when = (t) => { if (!t) return ''; const d = new Date(t), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}.${z(d.getMonth() + 1)}.${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
const siteUrl = () => location.origin + location.pathname;
const joinUrl = () => `${siteUrl()}#join=${encodeURIComponent(teamCode())}`;
const signupText = () => `[Agent.Map 가입 안내]\n1) 아래 주소로 접속하세요 (PC 크롬 권장)\n${joinUrl()}\n2) '처음이에요'를 눌러 사번·이름·소속·비밀번호를 적고 가입 신청을 하세요.\n3) 관리자가 승인하면 사번과 비밀번호로 로그인해서 바로 쓸 수 있어요.`;
const inviteText = (r) => `[Agent.Map 초대] ${r.name ? r.name + '님' : '사번 ' + r.id} 전용 링크예요. 한 번만 쓸 수 있으니 다른 사람에게 전달하지 마세요.\n${joinUrl()}&i=${r.id}.${r.invite}\n링크로 들어가 비밀번호만 정하면 바로 쓸 수 있어요. 다음부터는 사번(${r.id})과 비밀번호로 로그인하세요.`;
// 인증키: AES-GCM으로 암호화해 team/keys 에 저장(앱이 푸는 방식과 같음). 값은 화면에 다시 보여 주지 않음
const toB = (u) => btoa(String.fromCharCode.apply(null, u)), fromB = (x) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));
async function tkKey() { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(A.meta.tks + '|' + (cfg().projectId || ''))); return crypto.subtle.importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt']); }
async function seal(obj) { const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await tkKey(), new TextEncoder().encode(JSON.stringify(obj)))); return { iv: toB(iv), d: toB(ct) }; }
async function unseal(doc) { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB(doc.iv) }, await tkKey(), fromB(doc.d)))); }
let kcur = null;   // 지금 저장된 키(바꾸지 않는 칸을 그대로 두려고 메모리에만 둠)
const siteDomain = () => location.hostname + '/' + (location.pathname.split('/').filter(Boolean)[0] || '');
// 관리자 화면을 열어 둔 동안 구성원 목록을 지켜봄: 가입 신청이 들어오면 새로 고치지 않아도 바로 보이게
let watching = false, stale = false;
function watchAdmin() { if (watching) return; watching = true; let first = true;
  F.fs.onSnapshot(F.fs.collection(F.db, 'members'), () => { if (first) { first = false; return; } if (launched || !adminView || busy || loadingA) return;
    const typing = [...document.querySelectorAll('#shBox input[type=text], #shBox input[type=email], #shBox input[type=password], #shBox textarea')].some((n) => n.value) || document.querySelector('#shBox details[open]') || pend;
    if (typing) { stale = true; const el = $('adStale'); if (el) el.hidden = false; return; }   // 입력 중이면 지우지 않고 알림만
    loadAdmin().then(() => render(true)).catch(() => {}); }, () => { watching = false; }); }
async function loadAdmin() { stale = false; watchAdmin(); const fs = F.fs, [meta, mem, keys, tm] = await Promise.all([fs.getDoc(fs.doc(F.db, 'admin', 'meta')), fs.getDocs(fs.collection(F.db, 'members')), fs.getDoc(fs.doc(F.db, 'team', 'keys')).catch(() => null), fs.getDocs(fs.collection(F.db, 'teams')).catch(() => ({ docs: [] }))]);
  const rows = mem.docs.map((d) => Object.assign({ id: d.id }, d.data())).sort((a, b) => (a.role === 'admin' ? 0 : 1) - (b.role === 'admin' ? 0 : 1) || a.id.localeCompare(b.id)), codes = {};
  await Promise.all(rows.map(async (r) => { try { const d = await fs.getDoc(fs.doc(F.db, 'code', r.id)); codes[r.id] = d.exists() ? (d.data().v || '?') : ''; } catch (e) { codes[r.id] = ''; } }));
  A = { meta: meta.exists() ? meta.data() : null, rows, codes, keys: keys && keys.exists() ? keys.data() : null, teams: tm.docs.map((d) => Object.assign({ id: d.id }, d.data())).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko')) }; kcur = null;
  if (A.keys && A.meta && A.meta.tks) { try { kcur = await unseal(A.keys); } catch (e) { kcur = null; } } }
// 관리자 동작 하나를 실행하고 화면 자료를 다시 불러옴
const act = (label, fn) => run(label, async () => { okNote = ''; await fn(); await loadAdmin(); }, true);
async function removeMember(em) { try { const ref = F.fs.doc(F.db, 'code', em), head = (await F.fs.getDoc(ref)).data(); if (head && head.n) for (let i = 0; i < head.n; i++) await F.fs.deleteDoc(F.fs.doc(ref, 'parts', String(i))); await F.fs.deleteDoc(ref); } catch (e) {}
  try { await F.fs.deleteDoc(F.fs.doc(F.db, 'ids', em)); } catch (e) {}
  await F.fs.deleteDoc(F.fs.doc(F.db, 'members', em)); }
const cmpV = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
function adminHtml(tail) { const T = [['mem', '구성원'], ['ver', '앱 버전'], ['key', '인증키'], ['trace', '유출 추적'], ['help', '도움말']];
  let h = `<div class="hd xl"><b>ADMIN</b><span>관리자 화면</span></div>`;
  if (!A) return h + `<div class="card"><p class="sh-busy">불러오는 중…</p>${tail}</div>`;
  const m = A.meta, act_ = A.rows.filter((r) => r.status === 'active'), adm = act_.filter((r) => r.role === 'admin').length, blk = A.rows.filter((r) => r.status === 'blocked').length, reqs = A.rows.filter((r) => r.status === 'pending'), lack = m ? act_.filter((r) => A.codes[r.id] !== m.v).length : 0;
  h += `<div class="ad-stat"><div class="card"><span>APP</span><b>${m ? 'v' + esc(m.v) : '없음'}</b><i>${m ? esc(when(m.updated)) + ' 배포' : '아직 올린 앱이 없어요'}</i></div><div class="card"><span>MEMBERS</span><b>${act_.length}명</b><i>${A.teams.length ? '팀 ' + A.teams.length + '개 · ' : ''}관리자 ${adm}명${blk ? ' · 차단 ' + blk : ''}${lack ? ' · 앱 미전달 ' + lack : ''}${reqs.length ? ` · <em>가입 신청 ${reqs.length}건</em>` : ''}</i></div><div class="card"><span>KEYS</span><b>${kcur ? ['key', 'dkey', 'mly'].filter((k) => kcur[k]).length + '개 저장' : A.keys ? '저장됨' : '없음'}</b><i>${A.keys ? esc(when(A.keys.updated)) + ' 저장' : '인증키 탭에서 넣어 주세요'}</i></div></div>`;
  h += `<div class="seg tabs">${T.map(([k, n]) => `<button data-tab="${k}"${tab === k ? ' class="on"' : ''}>${n}${k === 'mem' && reqs.length ? ` <i>${reqs.length}</i>` : ''}</button>`).join('')}</div><p class="ad-stale" id="adStale"${stale ? '' : ' hidden'}>구성원 목록에 새 변경이 있어요. <button class="lnk" id="adRefresh">새로 고침</button></p>${okNote ? `<p class="ad-ok">${esc(okNote)}</p>` : ''}${tail}<section class="card ad-sec${busy ? ' wait' : ''}">`;
  if (tab === 'mem') { const tid = (r) => r.team === 'personal' || A.teams.some((t) => t.id === r.team) ? r.team : '', topt = (sel) => `<option value=""${sel ? '' : ' selected'}>팀 미지정</option><option value="personal"${sel === 'personal' ? ' selected' : ''}>개인 (공유 안 함)</option>` + A.teams.map((t) => `<option value="${esc(t.id)}"${sel === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
    const rowHtml = (r) => { const self = r.id === myId(), on = r.status === 'active', wait = r.status === 'invited', old = r.id.includes('@'), last = r.role === 'admin' && on && adm <= 1, has = m && A.codes[r.id] === m.v, id = esc(r.id);
      return `<div class="ad-row${r.status === 'blocked' ? ' off' : ''}"><div><b>${r.name ? esc(r.name) : (old ? id : '사번 ' + id)}</b><span>${r.name ? (old ? id : '사번 ' + id) + ' · ' : ''}${r.dept ? esc(r.dept) + ' · ' : ''}${r.role === 'admin' ? '관리자' : '구성원'}${r.status === 'blocked' ? ' · 차단됨' : ''}${wait ? ' · <em>가입 전</em>' : ''}${self ? ' · 나' : ''}${(on || wait) && m && !has ? ' · <em>앱 미전달</em>' : ''}</span></div><div class="ad-btns">${(on || wait) && m && !has ? `<button data-give="${id}">앱 보내기</button>` : ''}${wait && r.invite ? `<button data-inv="${id}">개인 링크 복사</button>` : ''}<details class="more"><summary>관리</summary><div>${A.teams.length ? `<label class="mv">팀 옮기기<select data-mteam="${id}">${topt(tid(r))}</select></label>` : ''}${self || last ? '' : `<button data-role="${id}" data-v="${r.role === 'admin' ? 'member' : 'admin'}">${r.role === 'admin' ? '구성원으로 바꾸기' : '관리자로 지정'}</button>`}${on && !old && !self ? `<button data-rst="${id}">비밀번호 초기화</button>` : ''}${self || last || wait ? '' : `<button data-st="${id}" data-v="${on ? 'blocked' : 'active'}">${on ? '차단' : '차단 해제'}</button>`}${self || last ? '' : `<button data-del="${id}">삭제</button>`}${!A.teams.length && (self || last) ? '<span class="hint" style="padding:8px 14px">바꿀 수 있는 항목이 없어요</span>' : ''}</div></details></div></div>`; };
    const grp = (t) => { const rs = A.rows.filter((r) => r.status !== 'pending' && tid(r) === (t ? t.id : '')); if ((!t || t.virtual) && !rs.length) return ''; const tidE = t ? esc(t.id) : '';
      const head = t && editTeam === t.id ? `<div class="ad-grp edit"><input type="text" id="adTeamName" value="${esc(t.name)}" maxlength="30"><button class="pri" id="adTeamSave">저장</button><button id="adTeamCancel">취소</button></div>`
        : `<div class="ad-grp"><b>${t ? esc(t.name) : '팀 미지정'}</b><span>${rs.length}명</span>${t && !t.virtual ? `<details class="more"><summary>팀 관리</summary><div><button data-trn="${tidE}">이름 바꾸기</button><button data-tdel="${tidE}">팀 삭제</button></div></details>` : ''}</div>`;
      return head + (rs.length ? rs.map(rowHtml).join('') : '<p class="hint ad-empty">아직 구성원이 없어요.</p>'); };
    const guess = (r) => { const d = String(r.dept || '').replace(/\s+/g, ''), t = A.teams.find((x) => String(x.name).replace(/\s+/g, '') === d); return t ? t.id : ''; };
    if (reqs.length) h += `<div class="hd"><b>REQUESTS</b><span>가입 신청 ${reqs.length}건</span></div><div class="ad-reqs">${reqs.map((r) => { const id = esc(r.id); return `<div class="ad-req"><div><b>${esc(r.name || '(이름 없음)')}</b><span>사번 ${id} · 소속 ${esc(r.dept || '–')}${r.requested ? ' · ' + esc(when(r.requested)) + ' 신청' : ''}</span></div><div class="ad-btns">${A.teams.length ? `<select data-rteam="${id}">${topt(guess(r))}</select>` : ''}<button class="pri" data-ok="${id}">승인</button><button data-no="${id}">거절</button></div></div>`; }).join('')}</div><p class="hint">사번·이름·소속을 확인하고 승인하세요. 승인하면 그 사람은 사번과 비밀번호로 로그인해서 바로 쓸 수 있어요. 거절하면 신청이 지워져요.</p><div class="hd sep"><b>INVITE</b><span>미리 등록하고 개인 링크 보내기</span></div>`;
    else h += `<div class="hd"><b>INVITE</b><span>미리 등록하고 개인 링크 보내기</span></div>`;
    h += `<div class="ad-add"><input type="text" id="adNew" placeholder="사번" maxlength="30" style="flex:1 1 110px"><input type="text" id="adNm" placeholder="이름" maxlength="40" style="flex:1 1 110px">${A.teams.length ? `<select id="adTeam">${topt('')}</select>` : ''}<select id="adRole"><option value="member">구성원</option><option value="admin">관리자</option></select><button class="pri" id="adAdd">추가</button></div>
      <p class="hint">사번과 이름을 적어 추가하면 그 사람 전용 <b>개인 링크</b>가 만들어져요. 링크로 들어온 사람은 비밀번호만 정하면 승인 없이 바로 써요.</p>
      <div class="ad-line" style="margin-top:6px"><p class="hint">링크 없이 스스로 가입하게 하려면 가입 주소를 알려 주세요. 신청이 오면 이 탭 맨 위에 표시돼요.</p><button id="adUrl">가입 안내 복사</button></div>
      <div class="hd sep"><b>TEAMS</b><span>팀</span></div><div class="ad-add"><input type="text" id="adTeamNew" placeholder="새 팀 이름 (예: 설계1팀)" maxlength="30"><button id="adTeamAdd">팀 추가</button></div>
      <p class="hint">구성원은 <b>자기 팀이 저장한 프로젝트만</b> 볼 수 있어요. <b>팀 미지정</b>과 <b>개인</b>은 팀 공유가 없어 <b>자기 프로젝트만</b> 보여요. 관리자는 모든 프로젝트를 봅니다.</p>
      <div class="ad-list">${A.teams.map(grp).join('')}${grp({ id: 'personal', name: '개인 (공유 안 함)', virtual: true })}${grp(null)}</div>
      ${adm < 2 ? '<p class="hint" style="margin-top:12px">관리자가 한 명뿐이에요. 자리를 비울 때를 대비해 한 명 더 지정해 두기를 권해요.</p>' : ''}`; }
  else if (tab === 'ver') { const c = pend && m ? cmpV(pend.v, m.v) : 1;
    h += `<div class="hd"><b>UPDATE</b><span>새 버전 올리기</span></div>
      ${pend ? `<div class="ad-pend"><p>${m ? `v${esc(m.v)} → ` : ''}<b>v${esc(pend.v)}</b>${pend.built ? ` <span class="hint">${esc(when(Date.parse(pend.built)) || String(pend.built))} 빌드</span>` : ''}</p>${c < 0 ? '<p class="sh-note">지금보다 낮은 버전이에요. 이전 버전으로 되돌릴 때만 진행해 주세요.</p>' : c === 0 ? '<p class="hint">지금과 같은 버전이에요.</p>' : ''}<div class="row"><button class="pri" id="adDeploy">구성원 ${act_.length}명에게 배포</button><button id="adCancel">취소</button></div></div>`
        : `<label class="ad-drop" id="adDrop"><input type="file" id="shFile" accept=".json,.gz,application/json,application/gzip"><span><b>새 버전 파일</b>을 끌어다 놓거나 눌러서 고르세요</span></label>`}
      <p class="hint">개발 담당에게 받은 파일(agentmap-bundle.json.gz)이에요. 배포하면 구성원은 다음 접속 때 자동으로 새 버전을 받아요.</p>
      <div class="hd sep"><b>RESEND</b><span>지금 버전 다시 보내기</span></div><div class="ad-line"><p class="hint">구성원이 앱이 안 열린다고 할 때 눌러 보세요.</p><button id="adRedo"${m ? '' : ' disabled'}>모두에게 다시 보내기</button></div>`; }
  else if (tab === 'key') { const st = (k) => kcur && kcur[k] ? '<em class="on">저장됨</em>' : '<em>없음</em>', ph = (k, t) => kcur && kcur[k] ? '바꿀 때만 새 키 입력' : t;
    h += `<div class="hd"><b>KEYS</b><span>인증키</span></div><p class="hint">여기에 한 번 넣어 두면 모든 구성원이 자동으로 써요. 구성원 화면에는 키도, 키 관리 메뉴도 나오지 않아요.</p>
      ${A.meta && A.meta.tks ? `<div class="ad-keys"><label><span>VWorld 인증키 <i>GitHub Pages(seeunnning.github.io)용</i> ${st('key')}</span><input type="password" id="adK1" autocomplete="off" placeholder="${ph('key', '키 붙여 넣기')}"></label>
        <label><span>위 키에 등록한 서비스 URL <i>VWorld 인증키 관리 화면의 '서비스URL'과 같게</i></span><select id="adKdom">${['seeunnning.github.io/agent-map', 'seeunnning.github.io'].map((d) => `<option value="${d}"${((kcur && kcur.kdom) || 'seeunnning.github.io/agent-map') === d ? ' selected' : ''}>${d}</option>`).join('')}</select></label>
        <label><span>VWorld 인증키 <i>AI Studio(agentmap.ai.studio)용</i> ${st('keyAis')}</span><input type="password" id="adK5" autocomplete="off" placeholder="${ph('keyAis', '키 붙여 넣기')}"></label>
        <label><span>공공데이터포털 인증키 ${st('dkey')}</span><input type="password" id="adK2" autocomplete="off" placeholder="${ph('dkey', '일반 인증키 붙여 넣기 (Encoding·Decoding 아무거나)')}"></label>
        <label><span>Mapillary 토큰 <i>거리 사진 · 선택</i> ${st('mly')}</span><input type="password" id="adK3" autocomplete="off" placeholder="${ph('mly', 'MLY|로 시작')}"></label>
        <label><span>카카오 JavaScript 키 <i>로드뷰 · 선택</i> ${st('kko')}</span><input type="password" id="adK4" autocomplete="off" placeholder="${ph('kko', '카카오디벨로퍼스 앱의 JavaScript 키')}"></label></div>
        <div class="row"><button class="pri" id="adKSave">저장</button>${A.keys ? '<button id="adKDel">모두 지우기</button>' : ''}</div>
        <p class="hint" style="margin-top:16px">비워 둔 칸은 지금 저장된 값을 그대로 둬요. 저장한 키는 암호화되고 이 화면에도 다시 표시되지 않아요.</p>`
        : '<p class="sh-note">앱 버전 탭에서 최신 버전 파일을 한 번 올리면 여기서 키를 넣을 수 있어요.</p>'}`; }
  else if (tab === 'trace') h += `<div class="hd"><b>TRACE</b><span>유출 추적</span></div><p class="hint">밖에서 발견된 앱 코드를 붙여 넣으면 누구에게 배포된 사본인지 찾아요. 일부만 있어도 돼요.</p><textarea id="shTrace" rows="5" placeholder="발견된 코드 붙여 넣기"></textarea><div class="row"><button class="pri" id="shTraceGo">찾기</button></div><div id="shTraceOut"></div>`;
  else h += `<div class="hd"><b>HELP</b><span>이럴 땐 이렇게</span></div><div class="ad-faq">
      <details><summary>새 직원이 들어왔어요</summary><p>방법이 두 가지예요. ① <b>구성원</b> 탭에서 사번을 추가하고 <b>개인 링크 복사</b>로 보내면, 그 사람은 링크에서 비밀번호만 정하고 바로 써요. ② <b>가입 안내 복사</b>로 주소를 알려 주면 스스로 가입 신청을 하고, 탭 맨 위 <b>가입 신청</b>에서 확인 후 <b>승인</b>하면 돼요.</p></details>
      <details><summary>팀을 만들거나 사람을 다른 팀으로 옮기고 싶어요</summary><p><b>구성원</b> 탭의 TEAMS에서 팀을 추가하고, 옮길 사람 줄의 관리 ▾ → <b>팀 옮기기</b>에서 고르면 돼요. 옮기기 전에 저장한 프로젝트는 원래 팀에 남아요.</p></details>
      <details><summary>퇴사자가 생겼어요</summary><p><b>구성원</b> 탭 → 관리 → <b>차단</b>(바로 사용 중지, 되돌릴 수 있음) 또는 <b>삭제</b>. 열어 둔 화면도 몇 분 안에 닫혀요.</p></details>
      <details><summary>“승인 대기”에서 넘어가지 않는대요</summary><p><b>구성원</b> 탭의 <b>가입 신청</b>에서 아직 승인하지 않았는지 확인해 주세요. 승인한 뒤 그 사람이 <b>승인됐는지 확인</b>을 누르면 들어와요.</p></details>
      <details><summary>비밀번호를 잊었대요</summary><p><b>구성원</b> 탭에서 그 사람 줄의 관리 ▾ → <b>비밀번호 초기화</b>를 누른 뒤, <b>개인 링크 복사</b>로 새 링크를 보내 주세요. 그 사람이 링크에서 새 비밀번호를 정하면 돼요. 이름·팀·저장한 프로젝트는 그대로예요.</p></details>
      <details><summary>앱이 안 열린대요</summary><p><b>구성원</b> 탭에서 그 사람 줄에 <b>앱 미전달</b>이 보이면 <b>앱 보내기</b>, 아니면 <b>앱 버전</b> 탭의 <b>모두에게 다시 보내기</b>.</p></details>
      <details><summary>지도나 필지 정보가 안 나온대요</summary><p>여러 사람이 동시에 그렇다면 인증키 문제일 가능성이 커요. <b>인증키</b> 탭에서 키를 다시 저장해 주세요.</p></details>
      <details><summary>관리자를 바꾸거나 늘리고 싶어요</summary><p><b>구성원</b> 탭 → 관리 → <b>관리자로 지정</b>. 마지막 관리자는 내리거나 지울 수 없어요.</p></details>
      <details><summary>기능을 고치거나 추가하고 싶어요</summary><p>앱 자체를 바꾸는 일은 개발 담당이 새 버전 파일을 만들어야 해요. 받은 파일은 <b>앱 버전</b> 탭에서 올려요. (만드는 법: 비공개 저장소 docs/DEPLOY.md)</p></details></div>`;
  return h + '</section>'; }
function wireAdmin() { document.onclick = (e) => document.querySelectorAll('.more[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
  const on = (id, fn) => { const n = $(id); if (n) n.onclick = fn; }, all = (sel, fn) => document.querySelectorAll('#shBox ' + sel).forEach((b) => { b.onclick = () => fn(b); });
  const arm = (b, word, fn) => { if (b.dataset.arm !== '1') { const t = b.textContent; b.dataset.arm = '1'; b.textContent = word; b.classList.add('warn'); setTimeout(() => { if (b.isConnected) { b.dataset.arm = ''; b.textContent = t; b.classList.remove('warn'); } }, 4000); return; } fn(); };
  const copy = async (text, done) => { try { await navigator.clipboard.writeText(text); okNote = done; note = ''; } catch (e) { okNote = ''; note = '복사하지 못했어요. 아래 내용을 직접 복사해 주세요:\n' + text; } render(true); };
  all('[data-tab]', (b) => { tab = b.dataset.tab; note = ''; okNote = ''; render(true); });
  on('adAdd', () => act('추가하는 중', async () => { const no = normNo(val('adNew')), role = val('adRole') === 'admin' ? 'admin' : 'member'; if (!okNo(no)) throw new Error('사번은 영문·숫자로 적어 주세요. (30자 이내, 띄어쓰기 없이)'); if (A.rows.some((r) => r.id === no)) throw new Error('이미 등록된 사번이에요.'); if (!val('adNm')) throw new Error('이름을 적어 주세요.');
    await F.fs.setDoc(F.fs.doc(F.db, 'members', no), { role, team: val('adTeam') || '', name: val('adNm'), status: 'invited', invite: rnd(12), added: Date.now(), by: myId() }); await distribute([no]); okNote = `사번 ${no}을(를) 추가했어요. 그 줄의 '개인 링크 복사'로 링크를 보내 주세요.`; }));
  on('adUrl', () => copy(signupText(), '가입 안내문을 복사했어요. 메신저나 메일에 붙여 넣어 보내 주세요.'));
  all('[data-rst]', (b) => arm(b, '정말 초기화', () => act('초기화하는 중', async () => { const no = b.dataset.rst; await F.fs.updateDoc(F.fs.doc(F.db, 'members', no), { status: 'invited', invite: rnd(12), uid: '', changed: Date.now(), by: myId() }); try { await F.fs.deleteDoc(F.fs.doc(F.db, 'ids', no)); } catch (e) {} okNote = `사번 ${no}의 비밀번호를 초기화했어요. 그 줄의 '개인 링크 복사'로 새 링크를 보내면, 그 사람이 링크에서 새 비밀번호를 정해요.`; })));
  all('[data-inv]', (b) => { const r = A.rows.find((x) => x.id === b.dataset.inv); copy(inviteText(r), `${r.name || '사번 ' + r.id}에게 보낼 개인 링크를 복사했어요. 그 사람에게만 보내 주세요.`); });
  all('[data-give]', (b) => act('앱을 보내는 중', async () => { await distribute([b.dataset.give]); okNote = `${b.dataset.give}에게 앱을 보냈어요.`; }));
  all('[data-role]', (b) => act('바꾸는 중', async () => { await F.fs.updateDoc(F.fs.doc(F.db, 'members', b.dataset.role), { role: b.dataset.v, changed: Date.now(), by: myId() }); okNote = `${b.dataset.role}을(를) ${b.dataset.v === 'admin' ? '관리자로' : '구성원으로'} 바꿨어요.`; }));
  all('[data-st]', (b) => { const go = () => act(b.dataset.v === 'blocked' ? '차단하는 중' : '해제하는 중', async () => { await F.fs.updateDoc(F.fs.doc(F.db, 'members', b.dataset.st), { status: b.dataset.v, changed: Date.now(), by: myId() }); if (b.dataset.v === 'active') await distribute([b.dataset.st]); okNote = `${b.dataset.st}을(를) ${b.dataset.v === 'blocked' ? '차단했어요.' : '다시 쓸 수 있게 했어요.'}`; }); b.dataset.v === 'blocked' ? arm(b, '정말 차단', go) : go(); });
  all('[data-del]', (b) => arm(b, '정말 삭제', () => act('삭제하는 중', async () => { await removeMember(b.dataset.del); okNote = `${b.dataset.del}을(를) 삭제했어요.`; })));
  const take = (f) => { if (!f) return; busy = '파일을 확인하는 중'; note = ''; okNote = ''; render(true); readBundleFile(f).then((t) => { let b; try { b = JSON.parse(t); } catch (e) { b = null; } busy = ''; if (!b || !b.js || !b.html || !b.css || !b.v) note = '새 버전 파일이 아니에요. 개발 담당에게 받은 agentmap-bundle.json.gz(또는 .json) 파일인지 확인해 주세요.'; else pend = b; render(true); }).catch(() => { busy = ''; note = '파일을 읽지 못했어요. 파일이 깨졌을 수 있으니 다시 받아 주세요.'; render(true); }); };
  const fi = $('shFile'), dz = $('adDrop'); if (fi) fi.onchange = () => take(fi.files[0]);
  if (dz) { dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over'); dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); take(e.dataTransfer.files[0]); }; }
  all('[data-ok]', (b) => act('승인하는 중', async () => { const em = b.dataset.ok, sel = document.querySelector(`#shBox [data-rteam="${em}"]`), r = A.rows.find((x) => x.id === em); await F.fs.updateDoc(F.fs.doc(F.db, 'members', em), { status: 'active', team: sel ? sel.value : '', approved: Date.now(), by: myId() }); await distribute([em]); okNote = `${(r && r.name) || em}님을 승인했어요. 이제 사번과 비밀번호로 로그인하면 쓸 수 있어요.`; }));
  all('[data-no]', (b) => arm(b, '정말 거절', () => act('거절하는 중', async () => { await removeMember(b.dataset.no); okNote = `${b.dataset.no}의 가입 신청을 거절했어요.`; })));
  on('adTeamAdd', () => act('팀을 만드는 중', async () => { const nm = val('adTeamNew'); if (!nm) throw new Error('팀 이름을 적어 주세요.'); if (A.teams.some((t) => t.name === nm)) throw new Error('같은 이름의 팀이 이미 있어요.'); await F.fs.addDoc(F.fs.collection(F.db, 'teams'), { name: nm, created: Date.now(), by: myId() }); okNote = `'${nm}' 팀을 만들었어요. 구성원의 관리 ▾ → 팀 옮기기로 배정해 주세요.`; }));
  all('[data-trn]', (b) => { editTeam = b.dataset.trn; note = ''; okNote = ''; render(true); const n = $('adTeamName'); if (n) { n.focus(); n.select(); } });
  on('adTeamCancel', () => { editTeam = ''; render(true); });
  on('adTeamSave', () => { const id = editTeam; act('바꾸는 중', async () => { const nm = val('adTeamName'); if (!nm) throw new Error('팀 이름을 적어 주세요.'); if (A.teams.some((t) => t.name === nm && t.id !== id)) throw new Error('같은 이름의 팀이 이미 있어요.'); await F.fs.updateDoc(F.fs.doc(F.db, 'teams', id), { name: nm, changed: Date.now(), by: myId() }); editTeam = ''; okNote = `팀 이름을 '${nm}'(으)로 바꿨어요.`; }); });
  all('[data-tdel]', (b) => arm(b, '정말 삭제', () => act('팀을 지우는 중', async () => { const id = b.dataset.tdel, t = A.teams.find((x) => x.id === id), n = A.rows.filter((r) => r.team === id).length; if (n) throw new Error(`이 팀에 구성원이 ${n}명 있어요. 먼저 다른 팀으로 옮겨 주세요.`); await F.fs.deleteDoc(F.fs.doc(F.db, 'teams', id)); okNote = `'${t ? t.name : ''}' 팀을 지웠어요. 이 팀이 저장했던 프로젝트는 관리자만 볼 수 있어요.`; })));
  document.querySelectorAll('#shBox [data-mteam]').forEach((n) => { n.onchange = () => { const em = n.dataset.mteam, v = n.value, t = A.teams.find((x) => x.id === v); act('팀을 옮기는 중', async () => { await F.fs.updateDoc(F.fs.doc(F.db, 'members', em), { team: v, changed: Date.now(), by: myId() }); okNote = `${em}을(를) ${t ? "'" + t.name + "' 팀으로" : v === 'personal' ? '개인으로' : '팀 미지정으로'} 옮겼어요.`; }); }; });
  const tn = $('adTeamNew'); if (tn) tn.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('adTeamAdd').click(); } };
  const te = $('adTeamName'); if (te) te.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('adTeamSave').click(); } if (e.key === 'Escape') $('adTeamCancel').click(); };
  const cl = (x) => x.trim().replace(/^["']|["']$/g, '');
  on('adKSave', () => act('저장하는 중', async () => { const cur = kcur || {}; let dk = cl(val('adK2')); if (/%[0-9A-Fa-f]{2}/.test(dk)) { try { dk = decodeURIComponent(dk); } catch (e) {} }
    const kd = val('adKdom') || cur.kdom || 'seeunnning.github.io/agent-map', kdCh = kd !== (cur.kdom || 'seeunnning.github.io/agent-map');
    const k = { key: cl(val('adK1')) || cur.key || '', domain: siteDomain(), kdom: kd, keyAis: cl(val('adK5')) || cur.keyAis || '', dkey: dk || cur.dkey || '', mly: cl(val('adK3')) || cur.mly || '', kko: cl(val('adK4')) || cur.kko || '' }; if (!cl(val('adK1')) && !cl(val('adK5')) && !kdCh && !dk && !cl(val('adK3')) && !cl(val('adK4'))) throw new Error('넣거나 바꿀 키를 하나 이상 적어 주세요.');
    await F.fs.setDoc(F.fs.doc(F.db, 'team', 'keys'), Object.assign(await seal(k), { updated: Date.now(), by: myId() })); okNote = '인증키를 저장했어요. 구성원은 다음에 접속할 때부터 적용돼요.'; }));
  on('adKDel', () => arm($('adKDel'), '정말 모두 지우기', () => act('지우는 중', async () => { await F.fs.deleteDoc(F.fs.doc(F.db, 'team', 'keys')); okNote = '인증키를 모두 지웠어요.'; })));
  on('adCancel', () => { pend = null; render(true); });
  on('adRefresh', () => act('불러오는 중', async () => {}));
  const prog = (s) => { busy = '배포하는 중 · ' + s; const el = document.querySelector('.sh-busy'); if (el) el.textContent = busy + '… (창을 닫지 마세요)'; };
  on('adDeploy', () => { const b = pend; act('배포하는 중', async () => { const n = await upload(b, prog); pend = null; okNote = `v${b.v}을(를) 구성원 ${n}명에게 배포했어요. 구성원은 다음에 접속할 때 새 버전을 받습니다.`; }); });
  on('adRedo', () => arm($('adRedo'), '정말 다시 보내기', () => act('다시 보내는 중', async () => { const em = A.rows.filter((r) => r.status === 'active').map((r) => r.id), n = await distribute(em, prog); if (!n) throw new Error('보낼 앱이 없어요. 먼저 새 버전을 올려 주세요.'); okNote = `v${A.meta.v}을(를) 구성원 ${n}명에게 다시 보냈어요.`; })));
  on('shTraceGo', () => { const o = $('shTraceOut'); if (!val('shTrace')) { o.innerHTML = '<p class="sh-note">찾을 코드를 붙여 넣어 주세요.</p>'; return; } o.textContent = '찾는 중…'; trace(val('shTrace')).then((r) => { o.innerHTML = r.length ? r.map((x) => `<p><b>${esc(x.email)}</b> — 표식 ${x.hit}/${x.of}개 일치</p>`).join('') : '<p>일치하는 표식을 찾지 못했어요. 이 팀에서 배포한 코드가 아니거나, 표식이 없는 부분일 수 있어요.</p>'; }).catch((e) => { o.textContent = msg(e); }); }); }
const readBundleFile = async (f) => { if (/\.gz$/i.test(f.name) || f.type === 'application/gzip') return await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text(); return await f.text(); };   // .json 또는 .json.gz(압축) 모두 받음

// ---------- 화면
const hd = (en, ko) => `<div class="hd"><b>${en}</b><span>${ko}</span></div>`;
function top(showGo) { const r = $('shRight'); if (!r) return; r.innerHTML = user ? `<span class="who">${esc(whoAmI())}${active() ? (admin() ? ' · 관리자' : ' · 구성원') : ''}</span>${showGo ? '<button class="tb pri" id="shGo">앱 열기</button>' : ''}<button class="tb" id="shOut">로그아웃</button>` : ''; }
const person = `<div class="two"><label>이름<input type="text" id="shNm" autocomplete="name" maxlength="40" placeholder="홍길동"></label><label>소속<input type="text" id="shDp" maxlength="40" placeholder="예: 설계1팀"></label></div>`;
function render(stay) { if (launched) return; const box = $('shBox'); if (!box) return; const c = cfg(); let h = '';
  const tail = `${note ? `<p class="sh-note">${esc(note)}</p>` : ''}${busy ? `<p class="sh-busy">${esc(busy)}…</p>` : ''}`;
  box.parentNode.classList.remove('wide');
  if (!c) h = `<div class="card sh-card">${hd('CONNECT', '팀 연결')}<p>관리자에게 받은 <b>링크</b>로 들어오면 이 단계는 건너뛰어요. 코드만 받았다면 아래에 붙여 넣으세요.</p><textarea id="shCfg" rows="4" placeholder="AM1.…"></textarea><button class="pri wide" id="shCfgOk">연결</button>${tail}</div>`;
  else if (!F) h = note ? `<div class="card sh-card">${hd('CONNECT', '연결하지 못했어요')}${tail}</div>` : `<div class="sh-ld"><div class="sh-ld-card" role="status" aria-live="polite"><b class="sh-ld-tt" style="margin-top:0">연결하는 중</b><div class="sh-ld-bar run"><i></i></div><div class="sh-ld-t"><span>잠시만 기다려 주세요</span><span class="sh-pill"><i class="sh-dot"></i>연결</span></div></div></div>`;   // 연결하는 중: 앱을 받는 중 화면과 같은 카드(진행률을 알 수 없어 막대가 오가는 모양)
  else if (!user && inv) h = `<div class="card sh-card">${hd('WELCOME', '초대받은 가입')}<p>사번 <b>${esc(inv.id)}</b> 전용 링크로 들어왔어요. 비밀번호만 정하면 바로 쓸 수 있어요.</p><label>비밀번호<input type="password" id="shPw" autocomplete="new-password" placeholder="6자 이상"></label><button class="pri wide" id="shJoin">가입하고 시작</button>${tail}<p class="links"><button class="lnk" id="shNoInv">이미 가입했어요 (로그인)</button></p></div>`;
  else if (!user) h = `<div class="card sh-card">${hd(mode === 'up' ? 'SIGN UP' : 'LOGIN', mode === 'up' ? '가입 신청' : '로그인')}<div class="seg two"><button data-mode="in"${mode === 'in' ? ' class="on"' : ''}>로그인</button><button data-mode="up"${mode === 'up' ? ' class="on"' : ''}>처음이에요</button></div>
      <label>사번<input type="text" id="shNo" autocomplete="username" maxlength="60" placeholder="사번" value="${mode === 'in' ? esc(preNo || ls.get('am.no')) : ''}"></label>${mode === 'up' ? person : ''}<label>비밀번호<input type="password" id="shPw" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}" placeholder="${mode === 'up' ? '6자 이상' : ''}"></label>
      ${mode === 'up' ? `<button class="pri wide" id="shUp">가입 신청</button><p class="hint" style="margin-top:10px">관리자가 확인하고 승인하면 사번과 비밀번호로 로그인해서 바로 쓸 수 있어요. 관리자에게 개인 링크를 받았다면 그 링크로 들어오세요.</p>` : '<button class="pri wide" id="shIn">로그인</button>'}${tail}
      ${mode === 'in' ? `<div class="opts"><label class="chk"><input type="checkbox" id="shKeep"${(keepWish === null ? !!ls.get('am.no') : keepWish) ? ' checked' : ''}>사번 저장</label><button class="lnk" id="shRs">비밀번호를 잊었어요</button></div>` : ''}</div>`;
  else if (inv && myId() !== inv.id) h = `<div class="card sh-card">${hd('WELCOME', '초대받은 가입')}<p>사번 <b>${esc(inv.id)}</b> 전용 링크로 들어왔는데, 이 브라우저는 지금 <b>${esc(whoAmI())}</b>(으)로 로그인돼 있어요.</p><button class="pri wide" id="shOutInv">로그아웃하고 ${esc(inv.id)}(으)로 가입하기</button>${tail}<p class="links"><button class="lnk" id="shNoInv">지금 계정으로 계속 쓰기</button></p></div>`;
  else if (me && me.status === 'pending') h = `<div class="card sh-card">${hd('PENDING', '승인 대기')}<p><b>${esc(whoAmI())}</b>님, 가입 신청을 보냈어요.</p><p>관리자가 승인하면 이 화면에서 바로 쓸 수 있어요. 따로 알림은 가지 않으니 승인 여부는 관리자에게 확인해 주세요.</p><button class="pri wide" id="shChk">승인됐는지 확인</button>${tail}</div>`;
  else if (me && me.status === 'blocked') h = `<div class="card sh-card">${hd('ACCESS', '사용 권한')}<p><b>${esc(whoAmI())}</b></p><p>관리자가 이 계정의 사용을 중지했어요. 관리자에게 문의해 주세요.</p><button class="pri wide" id="shChk">다시 확인</button>${tail}</div>`;
  else if (!active()) h = `<div class="card sh-card">${hd('ACCESS', '사용 권한')}<p><b>${esc(myId())}</b></p><p>이 계정은 지금 쓸 수 없어요. 가입 신청이 거절됐거나 비밀번호가 초기화됐을 수 있어요. 관리자에게 문의해 주세요.</p>${inv ? '<button class="pri wide" id="shOutInv">받은 개인 링크로 다시 가입하기</button>' : '<button class="pri wide" id="shChk">다시 확인</button>'}${tail}</div>`;
  else if (!busy && !note && !(admin() && adminView)) { top(false); start(); return; }   // 승인된 사람은 중간 화면 없이 바로 앱으로 (관리자 화면을 연 관리자만 예외)
  else if (admin() && adminView) { box.parentNode.classList.add('wide'); if (!A && !busy && !loadingA) (loadingA = true, loadAdmin()).then(() => { loadingA = false; render(true); }).catch((e) => { note = '관리자 자료를 불러오지 못했어요: ' + msg(e); loadingA = false; A = { meta: null, rows: [], codes: {}, keys: null, teams: [] }; render(true); }); box.innerHTML = adminHtml(tail); top(true); wire(); wireAdmin(); return; }
  else if (busy && !note) h = `<div class="sh-ld"><div class="sh-ld-card" role="status" aria-live="polite"><b class="sh-ld-tt" style="margin-top:0">${esc(busy)}</b><p class="sh-ld-sub">새 버전이 있을 때만 받아요. 다음부터는 바로 열려요.</p><div class="sh-ld-bar"><i id="shLdBar"></i></div><div class="sh-ld-t"><span>잠시만 기다려 주세요</span><span class="sh-pill" id="shLdPct">0%</span></div></div></div>`;   // 앱을 받는 중: 앱 안 안내 창(영상 찍는 중)과 같은 카드 모양
  else h = `<div class="card sh-card">${busy ? '' : hd('AGENT.MAP', '앱을 열지 못했어요')}${tail}${busy ? '' : `<button class="pri wide" id="shGo" style="margin-top:14px">다시 시도</button>${admin() ? '<p class="links"><button class="lnk" id="shAdmin">관리자 화면</button></p>' : ''}`}</div>`;   // 앱을 받는 중이거나, 받지 못했을 때만 보임
  box.innerHTML = h; top(false); wire(); }
function wire() { const on = (id, fn) => { const n = $(id); if (n) n.onclick = fn; }, v = (id) => val(id);
  on('shCfgOk', () => { const c = parseConfig(v('shCfg')); if (!c) { note = '연결 정보를 읽지 못했어요. 팀 연결 코드를 그대로 붙여 넣어 주세요.'; render(); return; } ls.set('am.fb', JSON.stringify(c)); note = ''; render(); fb().then(() => render()).catch((e) => { note = '연결하지 못했어요: ' + msg(e); render(); }); });
  const idDoc = (no) => F.fs.doc(F.db, 'ids', no), mDoc = (no) => F.fs.doc(F.db, 'members', no);
  const who = () => { const d = { name: val('shNm'), dept: val('shDp') }; if (!d.name) throw new Error('이름을 적어 주세요.'); if (!d.dept) throw new Error('소속을 적어 주세요.'); return d; };
  const newPw = () => { const p = val('shPw', true); if (p.length < 6) throw new Error('비밀번호는 6자 이상으로 해 주세요.'); return p; };
  // 계정을 만들고 구성원 문서를 씀. 문서 쓰기가 거부되면(이미 있는 사번, 쓸 수 없는 링크) 방금 만든 계정은 지움
  const signUp = async (no, pw, write, deniedMsg) => { const sl = rnd(6); signing = true; try { const c = await F.auth.createUserWithEmailAndPassword(F.au, no + '.' + sl + IDD, pw); user = c.user;
      try { await write(c.user); await F.fs.setDoc(idDoc(no), { s: sl }); } catch (e) { try { await F.auth.deleteUser(c.user); } catch (x) { try { await F.auth.signOut(F.au); } catch (y) {} } user = null; me = null; throw (e && (e.code === 'permission-denied' || e.code === 'not-found')) ? new Error(deniedMsg) : e; }
      await loadMe(); } finally { signing = false; } };
  on('shIn', () => { const keep = keepWish = !!($('shKeep') && $('shKeep').checked); run('로그인하는 중', async () => { const raw = v('shNo'), pw = val('shPw', true); const remember = () => ls.set('am.no', keep ? raw.trim() : ''); if (!raw) throw new Error('사번을 적어 주세요.'); if (!pw) throw new Error('비밀번호를 적어 주세요.'); if (raw.includes('@')) { await F.auth.signInWithEmailAndPassword(F.au, raw, pw); remember(); return; }   // 예전 이메일 계정
    const no = normNo(raw); if (!okNo(no)) throw new Error('사번은 영문·숫자로 적어 주세요.'); const d = await F.fs.getDoc(idDoc(no)); if (!d.exists()) throw new Error("가입되지 않은 사번이에요. '처음이에요'에서 가입 신청을 하거나, 관리자에게 받은 개인 링크로 들어와 주세요."); await F.auth.signInWithEmailAndPassword(F.au, no + '.' + d.data().s + IDD, pw); remember(); }); });
  on('shUp', () => run('가입 신청을 보내는 중', async () => { const no = normNo(v('shNo')); if (!no) throw new Error('사번을 적어 주세요.'); if (!okNo(no)) throw new Error('사번은 영문·숫자로 적어 주세요. (띄어쓰기 없이)'); const d = who(), pw = newPw();
    if ((await F.fs.getDoc(idDoc(no))).exists()) throw new Error('이미 가입했거나 신청한 사번이에요. 로그인해 보세요. 비밀번호를 잊었다면 관리자에게 초기화를 요청해 주세요.');
    await signUp(no, pw, (u) => F.fs.setDoc(mDoc(no), { status: 'pending', role: 'member', team: '', uid: u.uid, name: d.name, dept: d.dept, requested: Date.now() }), '이 사번은 관리자가 이미 등록해 두었어요. 관리자에게 받은 개인 링크로 가입해 주세요.'); }));
  on('shJoin', () => run('가입하는 중', async () => { const pw = newPw(), I = inv; if (await usedInv()) return; await signUp(I.id, pw, (u) => { const d = { uid: u.uid, claim: I.t, invite: '', status: 'active', joined: Date.now() };
      // 관리자가 넣어 둔 문서에 소속(dept) 칸이 없으면 보안 규칙이 거부하므로, 거부되면 빈 소속을 함께 적어 한 번 더 시도 (이미 적힌 소속은 첫 시도에서 그대로 유지됨)
      return F.fs.updateDoc(mDoc(I.id), d).catch((e) => (e && e.code === 'permission-denied') ? F.fs.updateDoc(mDoc(I.id), Object.assign({ dept: '' }, d)) : Promise.reject(e)); }, '이 링크는 이미 사용됐거나 더 이상 쓸 수 없어요. 관리자에게 새 링크를 요청해 주세요.'); dropInv(); }));
  on('shNoInv', () => { if (inv) preNo = inv.id; dropInv(); note = ''; render(); });
  on('shOutInv', () => run('로그아웃하는 중', () => F.auth.signOut(F.au)));
  on('shRs', () => run('확인하는 중', async () => { const raw = v('shNo'); if (raw.includes('@')) { await F.auth.sendPasswordResetEmail(F.au, raw); note = '가입된 이메일이라면 비밀번호 재설정 메일이 갔어요.'; } else note = '관리자에게 비밀번호 초기화를 요청해 주세요. 관리자가 새 개인 링크를 보내 주면, 그 링크에서 새 비밀번호를 정할 수 있어요.'; }));
  on('shChk', () => run('확인하는 중', async () => { await loadMe(); if (me && me.status === 'pending') note = '아직 승인 전이에요. 관리자에게 확인해 주세요.'; }));
  on('shOut', () => run('로그아웃하는 중', () => F.auth.signOut(F.au)));
  on('shGo', () => { note = ''; okNote = ''; adminView = false; start(); });
  on('shAdmin', () => { adminView = true; note = ''; render(true); });
  document.querySelectorAll('#shBox [data-mode]').forEach((b) => { b.onclick = () => { const no = ($('shNo') || {}).value || ''; mode = b.dataset.mode; note = ''; render(); if ($('shNo')) { $('shNo').value = no; ($(no ? (mode === 'up' ? 'shNm' : 'shPw') : 'shNo')).focus(); } }; });
  ['shPw', 'shNm', 'shNo', 'shDp'].forEach((id) => { const n = $(id); if (n) n.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const go = $('shIn') || $('shUp') || $('shJoin'); if (go) go.click(); } }; });
  const cf = $('shCfg'); if (cf) cf.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('shCfgOk').click(); } }; }

window.__shell = { launch, render, loadAdmin, inviteText, get A() { return A; }, stamp, markOf, parseConfig, chunks, pack, unpack, upload, distribute, fetchBundle, trace, set user(v) { user = v; }, set me(v) { me = v; }, set F(v) { F = v; }, get state() { return { cfg: !!cfg(), user: user && user.email, verified: !!(user && user.emailVerified), active: active(), admin: admin(), launched }; } };
if (window.__shellDev) return;
render(); if (cfg()) fb().then(async () => { if (inv && !user) await usedInv(); render(); }).catch((e) => { note = '연결하지 못했어요: ' + msg(e); render(); });
})();
