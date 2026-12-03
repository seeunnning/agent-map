// Agent.Map — 입구(로그인 화면). 앱 본체는 여기에 없고, 로그인한 구성원만 팀 저장소에서 받아 실행합니다.
(() => {
'use strict';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/', PART = 900000;
const $ = (id) => document.getElementById(id), esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };
const b64 = { enc: (s) => btoa(unescape(encodeURIComponent(s))), dec: (s) => decodeURIComponent(escape(atob(s))) };
const ADMIN = /[?&#]admin\b/.test(location.search + location.hash);
let F = null, user = null, me = null, busy = '', note = '', launched = false;
let adminView = ADMIN, A = null, tab = 'mem', pend = null, okNote = '', loadingA = false, mode = 'in', editTeam = '';   // 관리자 화면: A=불러온 자료, pend=올리려고 고른 새 버전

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
  await F.fs.setDoc(metaRef, { secret, vn, tks: bundle.tks || old.tks || '', slots: bundle.slots || 0, v: bundle.v, built: bundle.built || '', updated: Date.now(), by: myId() });
  const mem = (await F.fs.getDocs(F.fs.collection(F.db, 'members'))).docs.filter((d) => d.data().status === 'active').map((d) => d.id);
  await distribute(mem, onStep, bundle); return mem.length; }
async function distribute(emails, onStep, bundle) { const meta = (await F.fs.getDoc(F.fs.doc(F.db, 'admin', 'meta'))).data(); if (!meta) return 0;
  if (!bundle) { const b = (await F.fs.getDoc(F.fs.doc(F.db, 'admin', 'base'))).data(); if (!b) return 0; bundle = JSON.parse(await getParts(F.fs.doc(F.db, 'admin', 'base'), b.n)); }
  let k = 0; for (const em of emails) { onStep && onStep(`${em} (${++k}/${emails.length})`); const copy = Object.assign({}, bundle, { js: await stamp(bundle.js, em, meta) }); delete copy.tks; await putParts(F.fs.doc(F.db, 'code', em), JSON.stringify(copy), { v: bundle.v }); }
  return emails.length; }

// ---------- 앱 받기(버전이 같으면 이 브라우저에 받아 둔 것을 씀) → 실행
const idb = (mode, fn) => new Promise((ok) => { try { const r = indexedDB.open('agentmap-shell', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onerror = () => ok(null); r.onsuccess = () => { const tx = r.result.transaction('k', mode), q = fn(tx.objectStore('k')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => ok(null); }; } catch (e) { ok(null); } });
async function fetchBundle() { const ref = F.fs.doc(F.db, 'code', myId()), head = (await F.fs.getDoc(ref)).data(); if (!head) return null;
  const key = myId() + '|' + head.v + '|' + head.updated, c = await idb('readonly', (s) => s.get('bundle')); if (c && c.key === key) return JSON.parse(c.data);
  const data = await getParts(ref, head.n); await idb('readwrite', (s) => s.put({ key, data }, 'bundle')); return JSON.parse(data); }
function launch(b) { launched = true; document.onclick = null; F.ok = true; window.__fbShell = F;
  document.title = 'Agent.Map — site analysis'; document.body.className = ''; document.body.innerHTML = b.html;
  const st = document.createElement('style'); st.textContent = b.css; document.head.appendChild(st); const old = $('shellCss'); if (old) old.remove();
  const sc = document.createElement('script'); sc.textContent = b.js; document.body.appendChild(sc); }
let starting = false;
async function start() { if (starting || launched) return; starting = true; busy = '앱을 받는 중'; render(); try { const b = await fetchBundle(); busy = ''; if (!b) { starting = false; note = admin() ? (adminView = true, tab = 'ver', '아직 올린 앱이 없어요. 앱 버전 탭에서 새 버전 파일을 올려 주세요.') : '아직 앱이 배포되지 않았어요. 관리자에게 문의해 주세요.'; render(true); return; } launch(b); } catch (e) { starting = false; busy = ''; note = '앱을 받지 못했어요: ' + msg(e); render(true); } }

// ---------- 관리자 화면: 구성원 · 앱 버전 · 팀 공용 키 · 유출 추적 · 도움말
const when = (t) => { if (!t) return ''; const d = new Date(t), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}.${z(d.getMonth() + 1)}.${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
const siteUrl = () => location.origin + location.pathname;
const inviteText = (em) => `[Agent.Map 초대]\n1) 아래 주소로 접속하세요 (PC 크롬 권장)\n${siteUrl()}#join=${encodeURIComponent(teamCode())}\n2) '처음이에요 (가입)'을 누르고 ${em ? em : '등록된 회사 이메일'}(으)로 가입하세요.\n3) 메일로 온 인증 링크를 누른 뒤 '인증했어요'를 누르면 바로 쓸 수 있어요.\n※ 인증 메일이 안 보이면 스팸함을 확인해 주세요.`;
// 인증키: AES-GCM으로 암호화해 team/keys 에 저장(앱이 푸는 방식과 같음). 값은 화면에 다시 보여 주지 않음
const toB = (u) => btoa(String.fromCharCode.apply(null, u)), fromB = (x) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));
async function tkKey() { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(A.meta.tks + '|' + (cfg().projectId || ''))); return crypto.subtle.importKey('raw', h, 'AES-GCM', false, ['encrypt', 'decrypt']); }
async function seal(obj) { const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await tkKey(), new TextEncoder().encode(JSON.stringify(obj)))); return { iv: toB(iv), d: toB(ct) }; }
async function unseal(doc) { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB(doc.iv) }, await tkKey(), fromB(doc.d)))); }
let kcur = null;   // 지금 저장된 키(바꾸지 않는 칸을 그대로 두려고 메모리에만 둠)
const siteDomain = () => location.hostname + '/' + (location.pathname.split('/').filter(Boolean)[0] || '');
async function loadAdmin() { const fs = F.fs, [meta, mem, keys, tm] = await Promise.all([fs.getDoc(fs.doc(F.db, 'admin', 'meta')), fs.getDocs(fs.collection(F.db, 'members')), fs.getDoc(fs.doc(F.db, 'team', 'keys')).catch(() => null), fs.getDocs(fs.collection(F.db, 'teams')).catch(() => ({ docs: [] }))]);
  const rows = mem.docs.map((d) => Object.assign({ id: d.id }, d.data())).sort((a, b) => (a.role === 'admin' ? 0 : 1) - (b.role === 'admin' ? 0 : 1) || a.id.localeCompare(b.id)), codes = {};
  await Promise.all(rows.map(async (r) => { try { const d = await fs.getDoc(fs.doc(F.db, 'code', r.id)); codes[r.id] = d.exists() ? (d.data().v || '?') : ''; } catch (e) { codes[r.id] = ''; } }));
  A = { meta: meta.exists() ? meta.data() : null, rows, codes, keys: keys && keys.exists() ? keys.data() : null, teams: tm.docs.map((d) => Object.assign({ id: d.id }, d.data())).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko')) }; kcur = null;
  if (A.keys && A.meta && A.meta.tks) { try { kcur = await unseal(A.keys); } catch (e) { kcur = null; } } }
// 관리자 동작 하나를 실행하고 화면 자료를 다시 불러옴
const act = (label, fn) => run(label, async () => { okNote = ''; await fn(); await loadAdmin(); }, true);
async function removeMember(em) { try { const ref = F.fs.doc(F.db, 'code', em), head = (await F.fs.getDoc(ref)).data(); if (head && head.n) for (let i = 0; i < head.n; i++) await F.fs.deleteDoc(F.fs.doc(ref, 'parts', String(i))); await F.fs.deleteDoc(ref); } catch (e) {}
  await F.fs.deleteDoc(F.fs.doc(F.db, 'members', em)); }
const cmpV = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
function adminHtml(tail) { const T = [['mem', '구성원'], ['ver', '앱 버전'], ['key', '인증키'], ['trace', '유출 추적'], ['help', '도움말']];
  let h = `<div class="hd xl"><b>ADMIN</b><span>관리자 화면</span></div>`;
  if (!A) return h + `<div class="card"><p class="sh-busy">불러오는 중…</p>${tail}</div>`;
  const m = A.meta, act_ = A.rows.filter((r) => r.status === 'active'), adm = act_.filter((r) => r.role === 'admin').length, blk = A.rows.length - act_.length, lack = m ? act_.filter((r) => A.codes[r.id] !== m.v).length : 0;
  h += `<div class="ad-stat"><div class="card"><span>APP</span><b>${m ? 'v' + esc(m.v) : '없음'}</b><i>${m ? esc(when(m.updated)) + ' 배포' : '아직 올린 앱이 없어요'}</i></div><div class="card"><span>MEMBERS</span><b>${act_.length}명</b><i>${A.teams.length ? '팀 ' + A.teams.length + '개 · ' : ''}관리자 ${adm}명${blk ? ' · 차단 ' + blk : ''}${lack ? ' · 앱 미전달 ' + lack : ''}</i></div><div class="card"><span>KEYS</span><b>${kcur ? ['key', 'dkey', 'mly'].filter((k) => kcur[k]).length + '개 저장' : A.keys ? '저장됨' : '없음'}</b><i>${A.keys ? esc(when(A.keys.updated)) + ' 저장' : '인증키 탭에서 넣어 주세요'}</i></div></div>`;
  h += `<div class="seg tabs">${T.map(([k, n]) => `<button data-tab="${k}"${tab === k ? ' class="on"' : ''}>${n}</button>`).join('')}</div>${okNote ? `<p class="ad-ok">${esc(okNote)}</p>` : ''}${tail}<section class="card ad-sec${busy ? ' wait' : ''}">`;
  if (tab === 'mem') { const tid = (r) => A.teams.some((t) => t.id === r.team) ? r.team : '', topt = (sel) => `<option value=""${sel ? '' : ' selected'}>팀 미지정</option>` + A.teams.map((t) => `<option value="${esc(t.id)}"${sel === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
    const rowHtml = (r) => { const self = r.id === myId(), on = r.status === 'active', last = r.role === 'admin' && on && adm <= 1, has = m && A.codes[r.id] === m.v, id = esc(r.id);
      return `<div class="ad-row${on ? '' : ' off'}"><div><b>${id}</b><span>${r.role === 'admin' ? '관리자' : '구성원'}${on ? '' : ' · 차단됨'}${self ? ' · 나' : ''}${on && m && !has ? ' · <em>앱 미전달</em>' : ''}</span></div><div class="ad-btns">${on && m && !has ? `<button data-give="${id}">앱 보내기</button>` : ''}${self ? '' : `<button data-inv="${id}">초대 복사</button>`}<details class="more"><summary>관리</summary><div>${A.teams.length ? `<label class="mv">팀 옮기기<select data-mteam="${id}">${topt(tid(r))}</select></label>` : ''}${self || last ? '' : `<button data-role="${id}" data-v="${r.role === 'admin' ? 'member' : 'admin'}">${r.role === 'admin' ? '구성원으로 바꾸기' : '관리자로 지정'}</button><button data-st="${id}" data-v="${on ? 'blocked' : 'active'}">${on ? '차단' : '차단 해제'}</button><button data-del="${id}">삭제</button>`}${!A.teams.length && (self || last) ? '<span class="hint" style="padding:8px 14px">바꿀 수 있는 항목이 없어요</span>' : ''}</div></details></div></div>`; };
    const grp = (t) => { const rs = A.rows.filter((r) => tid(r) === (t ? t.id : '')); if (!t && !rs.length) return ''; const tidE = t ? esc(t.id) : '';
      const head = t && editTeam === t.id ? `<div class="ad-grp edit"><input type="text" id="adTeamName" value="${esc(t.name)}" maxlength="30"><button class="pri" id="adTeamSave">저장</button><button id="adTeamCancel">취소</button></div>`
        : `<div class="ad-grp"><b>${t ? esc(t.name) : '팀 미지정'}</b><span>${rs.length}명</span>${t ? `<details class="more"><summary>팀 관리</summary><div><button data-trn="${tidE}">이름 바꾸기</button><button data-tdel="${tidE}">팀 삭제</button></div></details>` : ''}</div>`;
      return head + (rs.length ? rs.map(rowHtml).join('') : '<p class="hint ad-empty">아직 구성원이 없어요.</p>'); };
    h += `<div class="hd"><b>MEMBERS</b><span>구성원 추가</span></div><div class="ad-add"><input type="email" id="adNew" placeholder="새 구성원의 이메일">${A.teams.length ? `<select id="adTeam">${topt('')}</select>` : ''}<select id="adRole"><option value="member">구성원</option><option value="admin">관리자</option></select><button class="pri" id="adAdd">추가</button></div>
      <p class="hint">등록한 이메일만 가입할 수 있어요. 추가한 뒤 <b>초대 복사</b>로 안내문을 보내 주세요.</p>
      <div class="hd sep"><b>TEAMS</b><span>팀</span></div><div class="ad-add"><input type="text" id="adTeamNew" placeholder="새 팀 이름 (예: 설계1팀)" maxlength="30"><button id="adTeamAdd">팀 추가</button></div>
      <p class="hint">구성원은 <b>자기 팀이 저장한 프로젝트만</b> 볼 수 있어요. 관리자는 모든 팀의 프로젝트를 봅니다.</p>
      <div class="ad-list">${A.teams.map(grp).join('')}${grp(null)}</div>
      ${adm < 2 ? '<p class="hint" style="margin-top:12px">관리자가 한 명뿐이에요. 자리를 비울 때를 대비해 한 명 더 지정해 두기를 권해요.</p>' : ''}`; }
  else if (tab === 'ver') { const c = pend && m ? cmpV(pend.v, m.v) : 1;
    h += `<div class="hd"><b>UPDATE</b><span>새 버전 올리기</span></div>
      ${pend ? `<div class="ad-pend"><p>${m ? `v${esc(m.v)} → ` : ''}<b>v${esc(pend.v)}</b>${pend.built ? ` <span class="hint">${esc(when(Date.parse(pend.built)) || String(pend.built))} 빌드</span>` : ''}</p>${c < 0 ? '<p class="sh-note">지금보다 낮은 버전이에요. 이전 버전으로 되돌릴 때만 진행해 주세요.</p>' : c === 0 ? '<p class="hint">지금과 같은 버전이에요.</p>' : ''}<div class="row"><button class="pri" id="adDeploy">구성원 ${act_.length}명에게 배포</button><button id="adCancel">취소</button></div></div>`
        : `<label class="ad-drop" id="adDrop"><input type="file" id="shFile" accept=".json,.gz,application/json,application/gzip"><span><b>새 버전 파일</b>을 끌어다 놓거나 눌러서 고르세요</span></label>`}
      <p class="hint">개발 담당에게 받은 파일(agentmap-bundle.json.gz)이에요. 배포하면 구성원은 다음 접속 때 자동으로 새 버전을 받아요.</p>
      <div class="hd sep"><b>RESEND</b><span>지금 버전 다시 보내기</span></div><div class="ad-line"><p class="hint">구성원이 앱이 안 열린다고 할 때 눌러 보세요.</p><button id="adRedo"${m ? '' : ' disabled'}>모두에게 다시 보내기</button></div>`; }
  else if (tab === 'key') { const st = (k) => kcur && kcur[k] ? '<em class="on">저장됨</em>' : '<em>없음</em>', ph = (k, t) => kcur && kcur[k] ? '바꿀 때만 새 키 입력' : t;
    h += `<div class="hd"><b>KEYS</b><span>인증키</span></div><p class="hint">여기에 한 번 넣어 두면 모든 구성원이 자동으로 써요. 구성원 화면에는 키도, 키 관리 메뉴도 나오지 않아요.</p>
      ${A.meta && A.meta.tks ? `<div class="ad-keys"><label><span>VWorld 인증키 ${st('key')}</span><input type="password" id="adK1" autocomplete="off" placeholder="${ph('key', '키 붙여 넣기')}"></label>
        <label><span>공공데이터포털 인증키 ${st('dkey')}</span><input type="password" id="adK2" autocomplete="off" placeholder="${ph('dkey', '일반 인증키 붙여 넣기 (Encoding·Decoding 아무거나)')}"></label>
        <label><span>Mapillary 토큰 <i>거리 사진 · 선택</i> ${st('mly')}</span><input type="password" id="adK3" autocomplete="off" placeholder="${ph('mly', 'MLY|로 시작')}"></label></div>
        <div class="row"><button class="pri" id="adKSave">저장</button>${A.keys ? '<button id="adKDel">모두 지우기</button>' : ''}</div>
        <p class="hint">비워 둔 칸은 지금 저장된 값을 그대로 둬요. 저장한 키는 암호화되고 이 화면에도 다시 표시되지 않아요.<br>VWorld 키는 브이월드에 서비스 URL을 <code>${esc(siteDomain())}</code>(으)로 등록한 것이어야 해요.</p>`
        : '<p class="sh-note">앱 버전 탭에서 최신 버전 파일을 한 번 올리면 여기서 키를 넣을 수 있어요.</p>'}`; }
  else if (tab === 'trace') h += `<div class="hd"><b>TRACE</b><span>유출 추적</span></div><p class="hint">밖에서 발견된 앱 코드를 붙여 넣으면 누구에게 배포된 사본인지 찾아요. 일부만 있어도 돼요.</p><textarea id="shTrace" rows="5" placeholder="발견된 코드 붙여 넣기"></textarea><div class="row"><button class="pri" id="shTraceGo">찾기</button></div><div id="shTraceOut"></div>`;
  else h += `<div class="hd"><b>HELP</b><span>이럴 땐 이렇게</span></div><div class="ad-faq">
      <details><summary>새 직원이 들어왔어요</summary><p><b>구성원</b> 탭에서 이메일 추가 → <b>초대 복사</b> → 메신저나 메일로 보내기. 받은 사람은 링크로 들어와 그 이메일로 가입하면 돼요.</p></details>
      <details><summary>팀을 만들거나 사람을 다른 팀으로 옮기고 싶어요</summary><p><b>구성원</b> 탭의 TEAMS에서 팀을 추가하고, 옮길 사람 줄의 관리 ▾ → <b>팀 옮기기</b>에서 고르면 돼요. 옮기기 전에 저장한 프로젝트는 원래 팀에 남아요.</p></details>
      <details><summary>퇴사자가 생겼어요</summary><p><b>구성원</b> 탭 → 관리 → <b>차단</b>(바로 사용 중지, 되돌릴 수 있음) 또는 <b>삭제</b>. 열어 둔 화면도 몇 분 안에 닫혀요.</p></details>
      <details><summary>“아직 구성원이 아니에요”라고 나온대요</summary><p>등록한 이메일과 가입한 이메일이 글자 하나까지 같은지 확인해 주세요. 다르면 맞는 이메일을 새로 추가하면 돼요.</p></details>
      <details><summary>인증 메일이 안 온대요 · 비밀번호를 잊었대요</summary><p>스팸함을 먼저 확인하고, 로그인 화면의 <b>메일 다시 받기</b>·<b>비밀번호를 잊었어요</b>를 누르게 해 주세요. 관리자가 대신 할 일은 없어요.</p></details>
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
  on('adAdd', () => act('추가하는 중', async () => { const em = val('adNew').toLowerCase(), role = val('adRole') === 'admin' ? 'admin' : 'member'; if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw new Error('이메일 형식이 맞지 않아요.'); if (A.rows.some((r) => r.id === em)) throw new Error('이미 등록된 이메일이에요.');
    await F.fs.setDoc(F.fs.doc(F.db, 'members', em), { role, team: val('adTeam') || '', status: 'active', added: Date.now(), by: myId() }); await distribute([em]); held = null; okNote = `${em}을(를) 추가했어요. 그 줄의 '초대 복사'를 눌러 안내문을 보내 주세요.`; }));
  all('[data-inv]', (b) => copy(inviteText(b.dataset.inv), `${b.dataset.inv}에게 보낼 초대 안내문을 복사했어요. 메신저나 메일에 붙여 넣어 보내 주세요.`));
  all('[data-give]', (b) => act('앱을 보내는 중', async () => { await distribute([b.dataset.give]); okNote = `${b.dataset.give}에게 앱을 보냈어요.`; }));
  all('[data-role]', (b) => act('바꾸는 중', async () => { await F.fs.updateDoc(F.fs.doc(F.db, 'members', b.dataset.role), { role: b.dataset.v, changed: Date.now(), by: myId() }); okNote = `${b.dataset.role}을(를) ${b.dataset.v === 'admin' ? '관리자로' : '구성원으로'} 바꿨어요.`; }));
  all('[data-st]', (b) => { const go = () => act(b.dataset.v === 'blocked' ? '차단하는 중' : '해제하는 중', async () => { await F.fs.updateDoc(F.fs.doc(F.db, 'members', b.dataset.st), { status: b.dataset.v, changed: Date.now(), by: myId() }); if (b.dataset.v === 'active') await distribute([b.dataset.st]); okNote = `${b.dataset.st}을(를) ${b.dataset.v === 'blocked' ? '차단했어요.' : '다시 쓸 수 있게 했어요.'}`; }); b.dataset.v === 'blocked' ? arm(b, '정말 차단', go) : go(); });
  all('[data-del]', (b) => arm(b, '정말 삭제', () => act('삭제하는 중', async () => { await removeMember(b.dataset.del); okNote = `${b.dataset.del}을(를) 삭제했어요.`; })));
  const take = (f) => { if (!f) return; busy = '파일을 확인하는 중'; note = ''; okNote = ''; render(true); readBundleFile(f).then((t) => { let b; try { b = JSON.parse(t); } catch (e) { b = null; } busy = ''; if (!b || !b.js || !b.html || !b.css || !b.v) note = '새 버전 파일이 아니에요. 개발 담당에게 받은 agentmap-bundle.json.gz(또는 .json) 파일인지 확인해 주세요.'; else pend = b; render(true); }).catch(() => { busy = ''; note = '파일을 읽지 못했어요. 파일이 깨졌을 수 있으니 다시 받아 주세요.'; render(true); }); };
  const fi = $('shFile'), dz = $('adDrop'); if (fi) fi.onchange = () => take(fi.files[0]);
  if (dz) { dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over'); dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); take(e.dataTransfer.files[0]); }; }
  on('adTeamAdd', () => act('팀을 만드는 중', async () => { const nm = val('adTeamNew'); if (!nm) throw new Error('팀 이름을 적어 주세요.'); if (A.teams.some((t) => t.name === nm)) throw new Error('같은 이름의 팀이 이미 있어요.'); await F.fs.addDoc(F.fs.collection(F.db, 'teams'), { name: nm, created: Date.now(), by: myId() }); okNote = `'${nm}' 팀을 만들었어요. 구성원의 관리 ▾ → 팀 옮기기로 배정해 주세요.`; }));
  all('[data-trn]', (b) => { editTeam = b.dataset.trn; note = ''; okNote = ''; render(true); const n = $('adTeamName'); if (n) { n.focus(); n.select(); } });
  on('adTeamCancel', () => { editTeam = ''; render(true); });
  on('adTeamSave', () => { const id = editTeam; act('바꾸는 중', async () => { const nm = val('adTeamName'); if (!nm) throw new Error('팀 이름을 적어 주세요.'); if (A.teams.some((t) => t.name === nm && t.id !== id)) throw new Error('같은 이름의 팀이 이미 있어요.'); await F.fs.updateDoc(F.fs.doc(F.db, 'teams', id), { name: nm, changed: Date.now(), by: myId() }); editTeam = ''; okNote = `팀 이름을 '${nm}'(으)로 바꿨어요.`; }); });
  all('[data-tdel]', (b) => arm(b, '정말 삭제', () => act('팀을 지우는 중', async () => { const id = b.dataset.tdel, t = A.teams.find((x) => x.id === id), n = A.rows.filter((r) => r.team === id).length; if (n) throw new Error(`이 팀에 구성원이 ${n}명 있어요. 먼저 다른 팀으로 옮겨 주세요.`); await F.fs.deleteDoc(F.fs.doc(F.db, 'teams', id)); okNote = `'${t ? t.name : ''}' 팀을 지웠어요. 이 팀이 저장했던 프로젝트는 관리자만 볼 수 있어요.`; })));
  document.querySelectorAll('#shBox [data-mteam]').forEach((n) => { n.onchange = () => { const em = n.dataset.mteam, v = n.value, t = A.teams.find((x) => x.id === v); act('팀을 옮기는 중', async () => { await F.fs.updateDoc(F.fs.doc(F.db, 'members', em), { team: v, changed: Date.now(), by: myId() }); okNote = `${em}을(를) ${t ? "'" + t.name + "' 팀으로" : '팀 미지정으로'} 옮겼어요.`; }); }; });
  const tn = $('adTeamNew'); if (tn) tn.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('adTeamAdd').click(); } };
  const te = $('adTeamName'); if (te) te.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('adTeamSave').click(); } if (e.key === 'Escape') $('adTeamCancel').click(); };
  const cl = (x) => x.trim().replace(/^["']|["']$/g, '');
  on('adKSave', () => act('저장하는 중', async () => { const cur = kcur || {}; let dk = cl(val('adK2')); if (/%[0-9A-Fa-f]{2}/.test(dk)) { try { dk = decodeURIComponent(dk); } catch (e) {} }
    const k = { key: cl(val('adK1')) || cur.key || '', domain: siteDomain(), dkey: dk || cur.dkey || '', mly: cl(val('adK3')) || cur.mly || '' }; if (!cl(val('adK1')) && !dk && !cl(val('adK3'))) throw new Error('넣거나 바꿀 키를 하나 이상 적어 주세요.');
    await F.fs.setDoc(F.fs.doc(F.db, 'team', 'keys'), Object.assign(await seal(k), { updated: Date.now(), by: myId() })); okNote = '인증키를 저장했어요. 구성원은 다음에 접속할 때부터 적용돼요.'; }));
  on('adKDel', () => arm($('adKDel'), '정말 모두 지우기', () => act('지우는 중', async () => { await F.fs.deleteDoc(F.fs.doc(F.db, 'team', 'keys')); okNote = '인증키를 모두 지웠어요.'; })));
  on('adCancel', () => { pend = null; render(true); });
  const prog = (s) => { busy = '배포하는 중 · ' + s; const el = document.querySelector('.sh-busy'); if (el) el.textContent = busy + '… (창을 닫지 마세요)'; };
  on('adDeploy', () => { const b = pend; act('배포하는 중', async () => { const n = await upload(b, prog); pend = null; okNote = `v${b.v}을(를) 구성원 ${n}명에게 배포했어요. 구성원은 다음에 접속할 때 새 버전을 받습니다.`; }); });
  on('adRedo', () => arm($('adRedo'), '정말 다시 보내기', () => act('다시 보내는 중', async () => { const em = A.rows.filter((r) => r.status === 'active').map((r) => r.id), n = await distribute(em, prog); if (!n) throw new Error('보낼 앱이 없어요. 먼저 새 버전을 올려 주세요.'); okNote = `v${A.meta.v}을(를) 구성원 ${n}명에게 다시 보냈어요.`; })));
  on('shTraceGo', () => { const o = $('shTraceOut'); if (!val('shTrace')) { o.innerHTML = '<p class="sh-note">찾을 코드를 붙여 넣어 주세요.</p>'; return; } o.textContent = '찾는 중…'; trace(val('shTrace')).then((r) => { o.innerHTML = r.length ? r.map((x) => `<p><b>${esc(x.email)}</b> — 표식 ${x.hit}/${x.of}개 일치</p>`).join('') : '<p>일치하는 표식을 찾지 못했어요. 이 팀에서 배포한 코드가 아니거나, 표식이 없는 부분일 수 있어요.</p>'; }).catch((e) => { o.textContent = msg(e); }); }); }
const readBundleFile = async (f) => { if (/\.gz$/i.test(f.name) || f.type === 'application/gzip') return await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text(); return await f.text(); };   // .json 또는 .json.gz(압축) 모두 받음

// ---------- 화면
const hd = (en, ko) => `<div class="hd"><b>${en}</b><span>${ko}</span></div>`;
function top(showGo) { const r = $('shRight'); if (!r) return; r.innerHTML = user ? `<span class="who">${esc(user.email)}${active() ? (admin() ? ' · 관리자' : ' · 구성원') : ''}</span>${showGo ? '<button class="tb pri" id="shGo">앱 열기</button>' : ''}<button class="tb" id="shOut">로그아웃</button>` : ''; }
function render(stay) { if (launched) return; const box = $('shBox'); if (!box) return; const c = cfg(); let h = '';
  const tail = `${note ? `<p class="sh-note">${esc(note)}</p>` : ''}${busy ? `<p class="sh-busy">${esc(busy)}…</p>` : ''}`;
  box.parentNode.classList.remove('wide');
  if (!c) h = `<div class="card sh-card">${hd('CONNECT', '팀 연결')}<p>관리자에게 받은 <b>초대 링크</b>로 들어오면 이 단계는 건너뛰어요. 코드만 받았다면 아래에 붙여 넣으세요.</p><textarea id="shCfg" rows="4" placeholder="AM1.…"></textarea><button class="pri wide" id="shCfgOk">연결</button>${tail}</div>`;
  else if (!F) h = `<div class="card sh-card"><p class="sh-busy">연결하는 중…</p>${tail}</div>`;
  else if (!user) h = `<div class="card sh-card">${hd(mode === 'up' ? 'SIGN UP' : 'LOGIN', mode === 'up' ? '처음 가입' : '로그인')}<div class="seg two"><button data-mode="in"${mode === 'in' ? ' class="on"' : ''}>로그인</button><button data-mode="up"${mode === 'up' ? ' class="on"' : ''}>처음이에요</button></div>
      <label>이메일<input type="email" id="shEm" autocomplete="username" placeholder="name@company.com"></label><label>비밀번호<input type="password" id="shPw" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}" placeholder="${mode === 'up' ? '6자 이상' : ''}"></label>
      ${mode === 'up' ? '<p class="hint">관리자가 등록해 준 이메일로 가입하세요. 가입하면 그 주소로 인증 메일이 가요.</p><button class="pri wide" id="shUp">가입하고 인증 메일 받기</button>' : '<button class="pri wide" id="shIn">로그인</button>'}${tail}
      ${mode === 'in' ? '<p class="links"><button class="lnk" id="shRs">비밀번호를 잊었어요</button></p>' : ''}</div>`;
  else if (!user.emailVerified) h = `<div class="card sh-card">${hd('VERIFY', '이메일 인증')}<p><b>${esc(user.email)}</b>(으)로 인증 메일을 보냈어요.</p><ol class="ad-steps"><li>메일함에서 인증 메일 열기 <span class="hint">(안 보이면 스팸함)</span></li><li>메일 안의 링크 누르기</li><li>여기로 돌아와 아래 버튼 누르기</li></ol><button class="pri wide" id="shChk">인증을 마쳤어요</button>${tail}<p class="links"><button class="lnk" id="shResend">메일 다시 받기</button></p></div>`;
  else if (!active()) h = `<div class="card sh-card">${hd('ACCESS', '사용 권한')}<p><b>${esc(user.email)}</b></p><p>${me && me.status === 'blocked' ? '관리자가 이 계정의 사용을 중지했어요. 관리자에게 문의해 주세요.' : '아직 구성원으로 등록되지 않은 이메일이에요. 관리자에게 이 이메일을 등록해 달라고 요청해 주세요.'}</p><button class="pri wide" id="shChk">다시 확인</button>${tail}</div>`;
  else if (!stay && !adminView && !busy && !note) { top(false); start(); return; }
  else if (admin() && adminView) { box.parentNode.classList.add('wide'); if (!A && !busy && !loadingA) (loadingA = true, loadAdmin()).then(() => { loadingA = false; render(true); }).catch((e) => { note = '관리자 자료를 불러오지 못했어요: ' + msg(e); loadingA = false; A = { meta: null, rows: [], codes: {}, keys: null, teams: [] }; render(true); }); box.innerHTML = adminHtml(tail); top(true); wire(); wireAdmin(); return; }
  else h = `<div class="card sh-card">${hd('AGENT.MAP', admin() ? '관리자' : '구성원')}${tail}${busy ? '' : `<button class="pri wide" id="shGo">앱 열기</button>${admin() ? '<p class="links"><button class="lnk" id="shAdmin">관리자 화면</button></p>' : ''}`}</div>`;
  box.innerHTML = h; top(false); wire(); }
function wire() { const on = (id, fn) => { const n = $(id); if (n) n.onclick = fn; }, v = (id) => val(id);
  on('shCfgOk', () => { const c = parseConfig(v('shCfg')); if (!c) { note = '연결 정보를 읽지 못했어요. 팀 연결 코드를 그대로 붙여 넣어 주세요.'; render(); return; } ls.set('am.fb', JSON.stringify(c)); note = ''; render(); fb().then(() => render()).catch((e) => { note = '연결하지 못했어요: ' + msg(e); render(); }); });
  on('shIn', () => run('로그인하는 중', () => F.auth.signInWithEmailAndPassword(F.au, v('shEm'), val('shPw', true))));
  on('shUp', () => run('가입하는 중', async () => { const c = await F.auth.createUserWithEmailAndPassword(F.au, v('shEm'), val('shPw', true)); await F.auth.sendEmailVerification(c.user); }));
  on('shRs', () => run('메일 보내는 중', async () => { if (!v('shEm')) throw new Error('이메일을 먼저 적어 주세요.'); await F.auth.sendPasswordResetEmail(F.au, v('shEm')); note = '가입된 이메일이라면 비밀번호 재설정 메일이 갔어요.'; }));
  on('shResend', () => run('메일 보내는 중', async () => { await F.auth.sendEmailVerification(user); note = '인증 메일을 다시 보냈어요.'; }));
  on('shChk', () => run('확인하는 중', async () => { await user.reload(); await user.getIdToken(true); user = F.au.currentUser; if (user.emailVerified) { await loadMe(); if (!active()) note = '아직 구성원으로 등록되지 않았어요.'; } else note = '아직 인증이 확인되지 않았어요. 메일의 링크를 누른 뒤 다시 눌러 주세요.'; }));
  on('shOut', () => run('로그아웃하는 중', () => F.auth.signOut(F.au)));
  on('shGo', () => { note = ''; okNote = ''; adminView = false; start(); });
  on('shAdmin', () => { adminView = true; note = ''; render(true); });
  document.querySelectorAll('#shBox [data-mode]').forEach((b) => { b.onclick = () => { const em = ($('shEm') || {}).value || ''; mode = b.dataset.mode; note = ''; render(); if ($('shEm')) { $('shEm').value = em; ($(em ? 'shPw' : 'shEm')).focus(); } }; });
  ['shEm', 'shPw'].forEach((id) => { const n = $(id); if (n) n.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const go = $('shIn') || $('shUp'); if (go) go.click(); } }; });
  const cf = $('shCfg'); if (cf) cf.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('shCfgOk').click(); } }; }

window.__shell = { launch, render, loadAdmin, inviteText, get A() { return A; }, stamp, markOf, parseConfig, chunks, pack, unpack, upload, distribute, fetchBundle, trace, set user(v) { user = v; }, set me(v) { me = v; }, set F(v) { F = v; }, get state() { return { cfg: !!cfg(), user: user && user.email, verified: !!(user && user.emailVerified), active: active(), admin: admin(), launched }; } };
if (window.__shellDev) return;
render(); if (cfg()) fb().then(() => render()).catch((e) => { note = '연결하지 못했어요: ' + msg(e); render(); });
})();
