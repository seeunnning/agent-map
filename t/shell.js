// Agent.Map — 입구(로그인 화면). 앱 본체는 여기에 없고, 로그인한 구성원만 팀 저장소에서 받아 실행합니다.
(() => {
'use strict';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/', PART = 900000;
const $ = (id) => document.getElementById(id), esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };
const b64 = { enc: (s) => btoa(unescape(encodeURIComponent(s))), dec: (s) => decodeURIComponent(escape(atob(s))) };
const ADMIN = /[?&#]admin\b/.test(location.search + location.hash);
let F = null, user = null, me = null, busy = '', note = '', launched = false;
let adminView = ADMIN, A = null, tab = 'mem', pend = null, okNote = '', loadingA = false;   // 관리자 화면: A=불러온 자료, pend=올리려고 고른 새 버전

function parseConfig(txt) { txt = (txt || '').trim(); if (!txt) return null;
  if (/^AM1\./.test(txt)) { try { return JSON.parse(b64.dec(txt.slice(4))); } catch (e) { return null; } }
  const o = {}; ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'].forEach((k) => { const m = new RegExp(k + '["\']?\\s*:\\s*["\']([^"\']+)["\']').exec(txt); if (m) o[k] = m[1]; });
  return o.apiKey && o.projectId && o.authDomain ? o : null; }
const cfg = () => { try { return JSON.parse(ls.get('am.fb') || 'null'); } catch (e) { return null; } };
// 초대 링크(…/t/#join=AM1.…)로 들어오면 팀 연결 코드를 붙여 넣는 단계를 건너뜀
(() => { const m = /[#&]join=([^&]+)/.exec(location.hash); if (!m) return; let c = null; try { c = parseConfig(decodeURIComponent(m[1])); } catch (e) {} if (c && !ls.get('am.fb')) ls.set('am.fb', JSON.stringify(c)); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} })();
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
async function start() { if (starting || launched) return; starting = true; busy = '앱을 받는 중'; render(); try { const b = await fetchBundle(); busy = ''; if (!b) { starting = false; note = admin() ? (adminView = true, tab = 'ver', '아직 올린 앱이 없어요. 앱 버전 탭에서 새 버전 파일을 올려 주세요.') : '아직 앱이 배포되지 않았어요. 관리자에게 문의해 주세요.'; render(true); return; } launch(b); } catch (e) { starting = false; busy = ''; note = '앱을 받지 못했어요: ' + msg(e); render(true); } }

// ---------- 관리자 화면: 구성원 · 앱 버전 · 팀 공용 키 · 유출 추적 · 도움말
const when = (t) => { if (!t) return ''; const d = new Date(t), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}.${z(d.getMonth() + 1)}.${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
const siteUrl = () => location.origin + location.pathname;
const inviteText = (em) => `[Agent.Map 초대]\n1) 아래 주소로 접속하세요 (PC 크롬 권장)\n${siteUrl()}#join=${encodeURIComponent(teamCode())}\n2) '처음이에요 (가입)'을 누르고 ${em ? em : '등록된 회사 이메일'}(으)로 가입하세요.\n3) 메일로 온 인증 링크를 누른 뒤 '인증했어요'를 누르면 바로 쓸 수 있어요.\n※ 인증 메일이 안 보이면 스팸함을 확인해 주세요.`;
async function loadAdmin() { const fs = F.fs, [meta, mem, keys] = await Promise.all([fs.getDoc(fs.doc(F.db, 'admin', 'meta')), fs.getDocs(fs.collection(F.db, 'members')), fs.getDoc(fs.doc(F.db, 'team', 'keys')).catch(() => null)]);
  const rows = mem.docs.map((d) => Object.assign({ id: d.id }, d.data())).sort((a, b) => (a.role === 'admin' ? 0 : 1) - (b.role === 'admin' ? 0 : 1) || a.id.localeCompare(b.id)), codes = {};
  await Promise.all(rows.map(async (r) => { try { const d = await fs.getDoc(fs.doc(F.db, 'code', r.id)); codes[r.id] = d.exists() ? (d.data().v || '?') : ''; } catch (e) { codes[r.id] = ''; } }));
  A = { meta: meta.exists() ? meta.data() : null, rows, codes, keys: keys && keys.exists() ? keys.data() : null }; }
// 관리자 동작 하나를 실행하고 화면 자료를 다시 불러옴
const act = (label, fn) => run(label, async () => { okNote = ''; await fn(); await loadAdmin(); }, true);
async function removeMember(em) { try { const ref = F.fs.doc(F.db, 'code', em), head = (await F.fs.getDoc(ref)).data(); if (head && head.n) for (let i = 0; i < head.n; i++) await F.fs.deleteDoc(F.fs.doc(ref, 'parts', String(i))); await F.fs.deleteDoc(ref); } catch (e) {}
  await F.fs.deleteDoc(F.fs.doc(F.db, 'members', em)); }
const cmpV = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
function adminHtml(tail) { const T = [['mem', '구성원'], ['ver', '앱 버전'], ['key', '팀 공용 키'], ['trace', '유출 추적'], ['help', '도움말']];
  let h = `<div class="ad-top"><div><b>관리자 화면</b><span>${esc(user.email)}</span></div><div class="row"><button class="pri" id="shGo">앱 열기</button><button id="shOut">로그아웃</button></div></div>`;
  if (!A) return h + `<p class="sh-busy">불러오는 중…</p>${tail}`;
  const m = A.meta, act_ = A.rows.filter((r) => r.status === 'active'), adm = act_.filter((r) => r.role === 'admin').length, blk = A.rows.length - act_.length, lack = m ? act_.filter((r) => A.codes[r.id] !== m.v).length : 0;
  h += `<div class="ad-stat"><div><span>배포된 앱</span><b>${m ? 'v' + esc(m.v) : '없음'}</b><i>${m ? esc(when(m.updated)) : '앱 버전 탭에서 올려 주세요'}</i></div><div><span>구성원</span><b>${act_.length}명</b><i>관리자 ${adm}${blk ? ' · 차단 ' + blk : ''}${lack ? ' · 앱 미전달 ' + lack : ''}</i></div><div><span>팀 공용 키</span><b>${A.keys ? '저장됨' : '없음'}</b><i>${A.keys ? esc(when(A.keys.updated)) : '팀 공용 키 탭 참고'}</i></div></div>`;
  h += `${okNote ? `<p class="ad-ok">${esc(okNote)}</p>` : ''}${tail}<nav class="ad-tabs">${T.map(([k, n]) => `<button data-tab="${k}"${tab === k ? ' class="on"' : ''}>${n}</button>`).join('')}</nav><section class="ad-sec${busy ? ' wait' : ''}">`;
  if (tab === 'mem') { h += `<p class="hint">여기에 등록한 이메일만 가입하고 쓸 수 있어요. 등록 → 초대 안내 보내기 → 그 사람이 가입, 순서예요.</p>
      <div class="ad-add"><input type="email" id="adNew" placeholder="새 구성원 이메일"><select id="adRole"><option value="member">구성원</option><option value="admin">관리자</option></select><button class="pri" id="adAdd">추가</button></div>
      <div class="ad-list">${A.rows.map((r) => { const self = r.id === myId(), on = r.status === 'active', last = r.role === 'admin' && on && adm <= 1, has = m && A.codes[r.id] === m.v, id = esc(r.id);
        return `<div class="ad-row${on ? '' : ' off'}"><div><b>${id}</b><span>${r.role === 'admin' ? '관리자' : '구성원'} · ${on ? '사용 중' : '차단됨'}${self ? ' · 나' : ''}${on && m && !has ? ' · <em>앱 미전달</em>' : ''}</span></div><div class="ad-btns">${on && m && !has ? `<button data-give="${id}">앱 보내기</button>` : ''}<button data-inv="${id}">초대 안내 복사</button>${self || last ? `<span class="hint">${self ? '' : '마지막 관리자'}</span>` : `<button data-role="${id}" data-v="${r.role === 'admin' ? 'member' : 'admin'}">${r.role === 'admin' ? '구성원으로' : '관리자로'}</button><button data-st="${id}" data-v="${on ? 'blocked' : 'active'}">${on ? '차단' : '차단 해제'}</button><button data-del="${id}">삭제</button>`}</div></div>`; }).join('')}</div>
      <p class="hint"><b>관리자</b>는 이 화면(구성원·키·앱 버전 관리)을 쓸 수 있는 사람이에요. 한 명만 두면 그 사람이 자리를 비울 때 곤란하니 <b>2명 이상</b>을 권해요.<br><b>차단</b>은 즉시 사용을 막되 기록은 남기고(다시 해제 가능), <b>삭제</b>는 목록에서 완전히 지웁니다. 그 사람이 저장한 팀 프로젝트는 남아요.</p>`; }
  else if (tab === 'ver') { const c = pend && m ? cmpV(pend.v, m.v) : 1;
    h += `<p>지금 배포된 앱: <b>${m ? 'v' + esc(m.v) : '없음'}</b>${m ? ` <span class="hint">(${esc(when(m.updated))}${m.by ? ' · ' + esc(m.by) : ''})</span>` : ''}</p>
      <h4>새 버전 올리기</h4><p class="hint">개발 담당에게 받은 새 버전 파일(<code>agentmap-bundle.json.gz</code> 또는 <code>.json</code>)을 넣으면 버전을 확인한 뒤 모든 구성원에게 배포해요. 구성원은 다음에 접속할 때 자동으로 새 버전을 받습니다.</p>
      ${pend ? `<div class="ad-pend"><p><b>v${esc(pend.v)}</b>${pend.built ? ` <span class="hint">(${esc(when(Date.parse(pend.built)) || String(pend.built))} 빌드)</span>` : ''} 파일을 확인했어요. ${m ? `지금 v${esc(m.v)} → <b>v${esc(pend.v)}</b>` : ''}</p>${c < 0 ? '<p class="sh-note">지금 배포된 것보다 낮은 버전이에요. 이전 버전으로 되돌리려는 게 맞을 때만 진행해 주세요.</p>' : c === 0 ? '<p class="hint">지금과 같은 버전이에요. 그대로 다시 배포할 수 있어요.</p>' : ''}<div class="row"><button class="pri" id="adDeploy">구성원 ${act_.length}명에게 배포</button><button id="adCancel">취소</button></div></div>`
        : `<label class="ad-drop" id="adDrop"><input type="file" id="shFile" accept=".json,.gz,application/json,application/gzip"><span>새 버전 파일을 여기에 끌어다 놓거나, 눌러서 고르세요</span></label>`}
      <h4>지금 버전 다시 보내기</h4><p class="hint">구성원이 “앱이 안 열려요”, “아직 앱이 배포되지 않았어요라고 나와요”라고 하면 눌러 보세요. 지금 버전을 구성원 모두에게 다시 만들어 보냅니다.</p><div class="row"><button id="adRedo"${m ? '' : ' disabled'}>모든 구성원에게 다시 보내기</button></div>`; }
  else if (tab === 'key') h += `<p>VWorld·공공데이터포털·Mapillary 인증키는 관리자가 한 번 넣어 두면 모든 구성원이 함께 써요. 구성원은 키를 따로 넣지 않습니다.</p><p>지금 상태: <b>${A.keys ? '저장됨' : '아직 없음'}</b>${A.keys ? ` <span class="hint">(${esc(when(A.keys.updated))}${A.keys.by ? ' · ' + esc(A.keys.by) : ''})</span>` : ''}</p>
      <h4>키를 넣거나 바꾸려면</h4><ol class="ad-steps"><li>위의 <b>앱 열기</b>를 누릅니다.</li><li>앱 오른쪽 위 <b>SAVE ▾ → 팀 계정…</b>을 엽니다.</li><li><b>팀 공용 키</b>에 새 키를 붙여 넣고 <b>저장</b>합니다. 바꿀 키만 적으면 나머지는 그대로 둡니다.</li></ol>
      <p class="hint">키는 암호화해서 저장하고, 이 화면에서는 보이지 않아요. VWorld 키는 브이월드에서 서비스 URL을 <code>${esc(location.hostname + '/' + (location.pathname.split('/').filter(Boolean)[0] || ''))}</code>(으)로 등록한 키여야 지도가 나옵니다.</p>`;
  else if (tab === 'trace') h += `<p>앱 코드가 밖에서 발견됐을 때, 누구에게 배포된 사본인지 찾는 도구예요. 구성원마다 받는 코드에 보이지 않는 표식이 달라요.</p><textarea id="shTrace" rows="5" placeholder="발견된 코드를 여기에 붙여 넣기 (일부만 있어도 됩니다)"></textarea><div class="row"><button id="shTraceGo">누구 것인지 찾기</button></div><div id="shTraceOut"></div>`;
  else h += `<dl class="ad-faq">
      <dt>새 직원이 들어왔어요</dt><dd><b>구성원</b> 탭에서 이메일을 추가 → 그 줄의 <b>초대 안내 복사</b> → 메신저나 메일로 보내 주세요. 안내문의 링크로 들어와 그 이메일로 가입하면 됩니다.</dd>
      <dt>퇴사자가 생겼어요</dt><dd><b>구성원</b> 탭에서 <b>차단</b>(즉시 사용 중지)이나 <b>삭제</b>를 누르세요. 열어 둔 화면도 몇 분 안에 닫힙니다.</dd>
      <dt>“아직 구성원이 아니에요”라고 나온대요</dt><dd>등록한 이메일과 가입한 이메일이 글자 하나까지 같은지 확인해 주세요. 다르면 맞는 이메일을 새로 추가하면 됩니다.</dd>
      <dt>인증 메일이 안 온대요 / 비밀번호를 잊었대요</dt><dd>스팸함을 먼저 확인하고, 로그인 화면의 <b>인증 메일 다시 보내기</b>·<b>비밀번호 재설정 메일</b>을 누르게 해 주세요. 관리자가 대신 해 줄 일은 없어요.</dd>
      <dt>앱이 안 열린대요</dt><dd><b>구성원</b> 탭에서 그 사람 줄에 <b>앱 미전달</b>이 보이면 <b>앱 보내기</b>를, 아니면 <b>앱 버전</b> 탭의 <b>다시 보내기</b>를 눌러 주세요.</dd>
      <dt>지도나 필지 정보가 안 나온대요</dt><dd>여러 사람이 동시에 그렇다면 인증키 문제일 가능성이 커요. <b>팀 공용 키</b> 탭을 따라 키를 다시 저장해 주세요.</dd>
      <dt>관리자를 바꾸거나 늘리고 싶어요</dt><dd><b>구성원</b> 탭에서 <b>관리자로</b>를 누르면 됩니다. 관리자가 한 명뿐일 때는 그 사람을 내리거나 지울 수 없어요.</dd>
      <dt>기능을 고치거나 추가하고 싶어요</dt><dd>앱 자체를 바꾸는 일은 개발 담당이 새 버전 파일을 만들어야 해요. 받은 파일은 <b>앱 버전</b> 탭에서 올리면 됩니다. 만드는 방법은 비공개 저장소의 <code>docs/DEPLOY.md</code>에 적혀 있어요.</dd></dl>`;
  return h + '</section>'; }
function wireAdmin() { const on = (id, fn) => { const n = $(id); if (n) n.onclick = fn; }, all = (sel, fn) => document.querySelectorAll('#shBox ' + sel).forEach((b) => { b.onclick = () => fn(b); });
  const arm = (b, word, fn) => { if (b.dataset.arm !== '1') { const t = b.textContent; b.dataset.arm = '1'; b.textContent = word; b.classList.add('warn'); setTimeout(() => { if (b.isConnected) { b.dataset.arm = ''; b.textContent = t; b.classList.remove('warn'); } }, 4000); return; } fn(); };
  const copy = async (text, done) => { try { await navigator.clipboard.writeText(text); okNote = done; note = ''; } catch (e) { okNote = ''; note = '복사하지 못했어요. 아래 내용을 직접 복사해 주세요:\n' + text; } render(true); };
  all('[data-tab]', (b) => { tab = b.dataset.tab; note = ''; okNote = ''; render(true); });
  on('adAdd', () => act('추가하는 중', async () => { const em = val('adNew').toLowerCase(), role = val('adRole') === 'admin' ? 'admin' : 'member'; if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw new Error('이메일 형식이 맞지 않아요.'); if (A.rows.some((r) => r.id === em)) throw new Error('이미 등록된 이메일이에요.');
    await F.fs.setDoc(F.fs.doc(F.db, 'members', em), { role, status: 'active', added: Date.now(), by: myId() }); await distribute([em]); held = null; okNote = `${em}을(를) 추가했어요. 그 줄의 '초대 안내 복사'를 눌러 안내문을 보내 주세요.`; }));
  all('[data-inv]', (b) => copy(inviteText(b.dataset.inv), `${b.dataset.inv}에게 보낼 초대 안내문을 복사했어요. 메신저나 메일에 붙여 넣어 보내 주세요.`));
  all('[data-give]', (b) => act('앱을 보내는 중', async () => { await distribute([b.dataset.give]); okNote = `${b.dataset.give}에게 앱을 보냈어요.`; }));
  all('[data-role]', (b) => act('바꾸는 중', async () => { await F.fs.updateDoc(F.fs.doc(F.db, 'members', b.dataset.role), { role: b.dataset.v, changed: Date.now(), by: myId() }); okNote = `${b.dataset.role}을(를) ${b.dataset.v === 'admin' ? '관리자' : '구성원'}(으)로 바꿨어요.`; }));
  all('[data-st]', (b) => { const go = () => act(b.dataset.v === 'blocked' ? '차단하는 중' : '해제하는 중', async () => { await F.fs.updateDoc(F.fs.doc(F.db, 'members', b.dataset.st), { status: b.dataset.v, changed: Date.now(), by: myId() }); if (b.dataset.v === 'active') await distribute([b.dataset.st]); okNote = `${b.dataset.st}을(를) ${b.dataset.v === 'blocked' ? '차단했어요.' : '다시 쓸 수 있게 했어요.'}`; }); b.dataset.v === 'blocked' ? arm(b, '정말 차단', go) : go(); });
  all('[data-del]', (b) => arm(b, '정말 삭제', () => act('삭제하는 중', async () => { await removeMember(b.dataset.del); okNote = `${b.dataset.del}을(를) 삭제했어요.`; })));
  const take = (f) => { if (!f) return; busy = '파일을 확인하는 중'; note = ''; okNote = ''; render(true); readBundleFile(f).then((t) => { let b; try { b = JSON.parse(t); } catch (e) { b = null; } busy = ''; if (!b || !b.js || !b.html || !b.css || !b.v) note = '새 버전 파일이 아니에요. 개발 담당에게 받은 agentmap-bundle.json.gz(또는 .json) 파일인지 확인해 주세요.'; else pend = b; render(true); }).catch(() => { busy = ''; note = '파일을 읽지 못했어요. 파일이 깨졌을 수 있으니 다시 받아 주세요.'; render(true); }); };
  const fi = $('shFile'), dz = $('adDrop'); if (fi) fi.onchange = () => take(fi.files[0]);
  if (dz) { dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over'); dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); take(e.dataTransfer.files[0]); }; }
  on('adCancel', () => { pend = null; render(true); });
  const prog = (s) => { busy = '배포하는 중 · ' + s; const el = document.querySelector('.sh-busy'); if (el) el.textContent = busy + '… (창을 닫지 마세요)'; };
  on('adDeploy', () => { const b = pend; act('배포하는 중', async () => { const n = await upload(b, prog); pend = null; okNote = `v${b.v}을(를) 구성원 ${n}명에게 배포했어요. 구성원은 다음에 접속할 때 새 버전을 받습니다.`; }); });
  on('adRedo', () => arm($('adRedo'), '정말 다시 보내기', () => act('다시 보내는 중', async () => { const em = A.rows.filter((r) => r.status === 'active').map((r) => r.id), n = await distribute(em, prog); if (!n) throw new Error('보낼 앱이 없어요. 먼저 새 버전을 올려 주세요.'); okNote = `v${A.meta.v}을(를) 구성원 ${n}명에게 다시 보냈어요.`; })));
  on('shTraceGo', () => { const o = $('shTraceOut'); if (!val('shTrace')) { o.innerHTML = '<p class="sh-note">찾을 코드를 붙여 넣어 주세요.</p>'; return; } o.textContent = '찾는 중…'; trace(val('shTrace')).then((r) => { o.innerHTML = r.length ? r.map((x) => `<p><b>${esc(x.email)}</b> — 표식 ${x.hit}/${x.of}개 일치</p>`).join('') : '<p>일치하는 표식을 찾지 못했어요. 이 팀에서 배포한 코드가 아니거나, 표식이 없는 부분일 수 있어요.</p>'; }).catch((e) => { o.textContent = msg(e); }); }); }
const readBundleFile = async (f) => { if (/\.gz$/i.test(f.name) || f.type === 'application/gzip') return await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text(); return await f.text(); };   // .json 또는 .json.gz(압축) 모두 받음

// ---------- 화면
function render(stay) { if (launched) return; const box = $('shBox'); if (!box) return; const c = cfg(); let h = '';
  const tail = `${note ? `<p class="sh-note">${esc(note)}</p>` : ''}${busy ? `<p class="sh-busy">${esc(busy)}…</p>` : ''}`;
  if (!c) h = `<h2>팀에 연결하기</h2><p>관리자에게 받은 <b>팀 연결 코드</b>(AM1.으로 시작)를 붙여 넣으세요.</p><textarea id="shCfg" rows="5" placeholder="AM1.… (팀을 처음 만드는 관리자는 firebaseConfig = { … } 조각)"></textarea><div class="row"><button class="pri" id="shCfgOk">연결</button></div><p class="hint">이 정보는 이 브라우저에만 저장돼요.</p>${tail}`;
  else if (!F) h = `<p class="sh-busy">연결하는 중…</p>${tail}`;
  else if (!user) h = `<h2>로그인</h2><label>이메일<input type="email" id="shEm" autocomplete="username"></label><label>비밀번호<input type="password" id="shPw" autocomplete="current-password"></label>
      <div class="row"><button class="pri" id="shIn">로그인</button><button id="shUp">처음이에요 (가입)</button><button id="shRs">비밀번호 재설정 메일</button></div><p class="hint">관리자가 구성원으로 등록한 이메일만 쓸 수 있어요. 가입하면 이메일로 인증 링크가 가요.</p>${tail}<p class="foot"><button class="lnk" id="shUnlink">다른 팀에 연결 (연결 정보 지우기)</button></p>`;
  else if (!user.emailVerified) h = `<h2>이메일 인증</h2><p><b>${esc(user.email)}</b>로 인증 메일을 보냈어요. 메일의 링크를 누른 뒤 아래 버튼을 눌러 주세요. 메일이 안 보이면 스팸함도 확인해 주세요.</p><div class="row"><button class="pri" id="shChk">인증했어요</button><button id="shResend">인증 메일 다시 보내기</button><button id="shOut">로그아웃</button></div>${tail}`;
  else if (!active()) h = `<h2>${me && me.status === 'blocked' ? '차단된 계정이에요' : '아직 구성원이 아니에요'}</h2><p><b>${esc(user.email)}</b> ${me && me.status === 'blocked' ? '계정은 관리자가 사용을 중지했어요.' : '은(는) 구성원 목록에 없어요. 관리자에게 이 이메일을 등록해 달라고 요청해 주세요.'}</p><div class="row"><button id="shChk">다시 확인</button><button id="shOut">로그아웃</button></div>${tail}`;
  else if (!stay && !adminView && !busy && !note) { start(); return; }
  else if (admin() && adminView) { box.parentNode.classList.add('wide'); if (!A && !busy && !loadingA) (loadingA = true, loadAdmin()).then(() => { loadingA = false; render(true); }).catch((e) => { note = '관리자 자료를 불러오지 못했어요: ' + msg(e); loadingA = false; A = { meta: null, rows: [], codes: {}, keys: null }; render(true); }); box.innerHTML = adminHtml(tail); wire(); wireAdmin(); return; }
  else h = `<p><b>${esc(user.email)}</b> · ${admin() ? '관리자' : '구성원'}</p>${tail}<div class="row">${busy ? '' : '<button class="pri" id="shGo">앱 열기</button>'}${admin() && !busy ? '<button id="shAdmin">관리자 화면</button>' : ''}<button id="shOut">로그아웃</button></div>`;
  box.parentNode.classList.remove('wide');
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
  on('shGo', () => { note = ''; okNote = ''; adminView = false; start(); });
  on('shAdmin', () => { adminView = true; note = ''; render(true); }); }

window.__shell = { launch, loadAdmin, inviteText, get A() { return A; }, stamp, markOf, parseConfig, chunks, pack, unpack, upload, distribute, fetchBundle, trace, set user(v) { user = v; }, set me(v) { me = v; }, set F(v) { F = v; }, get state() { return { cfg: !!cfg(), user: user && user.email, verified: !!(user && user.emailVerified), active: active(), admin: admin(), launched }; } };
if (window.__shellDev) return;
render(); if (cfg()) fb().then(() => render()).catch((e) => { note = '연결하지 못했어요: ' + msg(e); render(); });
})();
