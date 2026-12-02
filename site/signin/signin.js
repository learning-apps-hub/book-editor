// Sign in to Book Editor. The usual way: the private link the owner sent (/signin/#i=<token>; the part after # never
// reaches any server log) signs the person in by name, once; then they save a passkey so this device opens next time.
// Signed out later: "Sign in with a passkey". Admins (and older accounts) can still use email + passcode, folded away.
// Google / email code is the other way in (/sso).
import { canPasskey, savePasskey, passkeySignIn, cancelled } from './passkey.js';

const W = {
  en: { name: 'English', title: 'Sign in', welcome: 'Welcome to Book Editor', hello: 'Hello, {name}!', linkHelp: 'This private link opens your books. It works once.',
    open: 'Open my books', pkTitle: 'Save a passkey', pkHelp: 'Then this device opens Book Editor next time, without a link. It asks for your face, fingerprint or screen lock.',
    pkSave: 'Save a passkey', notNow: 'Not now', skipWarn: 'Without a passkey, you will need a new link from the owner when you are signed out or use another device.',
    noPk: 'This browser cannot save a passkey. If you are signed out, ask the owner for a new link.', pkSignin: 'Sign in with a passkey',
    newLink: 'New phone, or no passkey yet? Ask the owner for a new link.', usePass: 'Sign in with a passcode', email: 'Email', pass: 'Passcode',
    signin: 'Sign in', or: 'or', sso: 'Sign in with Google or an email code', newHere: 'New here?', ask: 'Ask to join', show: 'Show',
    wrong: 'The email or passcode is not right.', locked: 'Too many wrong tries. Please wait 15 minutes and try again.',
    badLink: 'This link has already been used or has expired. Ask the owner for a new one.', pkUnknown: 'This passkey is not known here any more. Ask the owner for a new link.',
    pkFail: 'The passkey did not work. Please try again.', notListed: 'That account is not on the list yet. Ask to join.',
    ssoFail: 'That sign-in did not work. Please try again.', out: 'You are signed out on this device.', fail: 'That did not work. Please try again.',
    off: 'Sign-in is not set up on this copy of Book Editor.', loading: 'Loading…' },
  zh: { name: '中文', title: '登录', welcome: '欢迎使用 Book Editor', hello: '{name}，你好！', linkHelp: '这个专属链接会打开你的书。只能用一次。',
    open: '打开我的书', pkTitle: '保存通行密钥', pkHelp: '这样下次这台设备不用链接就能打开 Book Editor。它会用你的面容、指纹或锁屏密码确认。',
    pkSave: '保存通行密钥', notNow: '以后再说', skipWarn: '没有通行密钥的话，退出登录或换设备时，需要所有者再发一个新链接。',
    noPk: '这个浏览器不能保存通行密钥。如果退出了登录，请所有者再发一个新链接。', pkSignin: '用通行密钥登录',
    newLink: '换了手机，或者还没有通行密钥？请所有者发一个新链接。', usePass: '用密码登录', email: '邮箱', pass: '密码',
    signin: '登录', or: '或者', sso: '用 Google 或邮箱验证码登录', newHere: '第一次来？', ask: '申请加入', show: '显示',
    wrong: '邮箱或密码不对。', locked: '错误次数太多。请等 15 分钟再试。',
    badLink: '这个链接已经用过或已过期。请所有者再发一个。', pkUnknown: '这里已经不认识这个通行密钥了。请所有者发一个新链接。',
    pkFail: '通行密钥没有成功。请再试一次。', notListed: '这个账户还不在名单上。请申请加入。',
    ssoFail: '这次登录没有成功。请再试一次。', out: '你已在这台设备上退出登录。', fail: '没有成功，请再试一次。',
    off: '这个 Book Editor 副本没有设置登录。', loading: '正在载入…' },
  pl: { name: 'Polski', title: 'Zaloguj się', welcome: 'Witaj w Book Editor', hello: 'Cześć, {name}!', linkHelp: 'Ten prywatny link otwiera twoje książki. Działa jeden raz.',
    open: 'Otwórz moje książki', pkTitle: 'Zapisz klucz dostępu', pkHelp: 'Wtedy to urządzenie następnym razem otworzy Book Editor bez linku. Poprosi o twarz, odcisk palca lub blokadę ekranu.',
    pkSave: 'Zapisz klucz dostępu', notNow: 'Nie teraz', skipWarn: 'Bez klucza dostępu po wylogowaniu lub na innym urządzeniu potrzebny będzie nowy link od właścicielki.',
    noPk: 'Ta przeglądarka nie zapisze klucza dostępu. Po wylogowaniu poproś właścicielkę o nowy link.', pkSignin: 'Zaloguj się kluczem dostępu',
    newLink: 'Nowy telefon albo brak klucza? Poproś właścicielkę o nowy link.', usePass: 'Zaloguj się hasłem', email: 'E-mail', pass: 'Hasło',
    signin: 'Zaloguj się', or: 'lub', sso: 'Zaloguj przez Google lub kod e-mail', newHere: 'Jesteś tu pierwszy raz?', ask: 'Poproś o dostęp', show: 'Pokaż',
    wrong: 'E-mail lub hasło jest niepoprawne.', locked: 'Za dużo błędnych prób. Odczekaj 15 minut i spróbuj ponownie.',
    badLink: 'Ten link został już użyty albo wygasł. Poproś właścicielkę o nowy.', pkUnknown: 'Ten klucz dostępu nie jest już tu znany. Poproś właścicielkę o nowy link.',
    pkFail: 'Klucz dostępu nie zadziałał. Spróbuj ponownie.', notListed: 'Tego konta nie ma jeszcze na liście. Poproś o dostęp.',
    ssoFail: 'To logowanie się nie udało. Spróbuj ponownie.', out: 'Wylogowano na tym urządzeniu.', fail: 'Nie udało się. Spróbuj ponownie.',
    off: 'Ta kopia Book Editor nie ma logowania.', loading: 'Wczytywanie…' },
  fr: { name: 'Français', title: 'Connexion', welcome: 'Bienvenue dans Book Editor', hello: 'Bonjour {name} !', linkHelp: 'Ce lien privé ouvre vos livres. Il ne sert qu’une fois.',
    open: 'Ouvrir mes livres', pkTitle: 'Enregistrer une clé d’accès', pkHelp: 'Ainsi, cet appareil ouvrira Book Editor la prochaine fois, sans lien. Il demande votre visage, votre empreinte ou le verrouillage de l’écran.',
    pkSave: 'Enregistrer une clé d’accès', notNow: 'Pas maintenant', skipWarn: 'Sans clé d’accès, il vous faudra un nouveau lien de la propriétaire si vous êtes déconnecté ou changez d’appareil.',
    noPk: 'Ce navigateur ne peut pas enregistrer de clé d’accès. Si vous êtes déconnecté, demandez un nouveau lien.', pkSignin: 'Se connecter avec une clé d’accès',
    newLink: 'Nouveau téléphone, ou pas encore de clé ? Demandez un nouveau lien à la propriétaire.', usePass: 'Se connecter avec un code secret', email: 'E-mail', pass: 'Code secret',
    signin: 'Se connecter', or: 'ou', sso: 'Se connecter avec Google ou un code par e-mail', newHere: 'Première visite ?', ask: 'Demander l’accès', show: 'Afficher',
    wrong: 'L’e-mail ou le code n’est pas bon.', locked: 'Trop d’essais. Attendez 15 minutes puis réessayez.',
    badLink: 'Ce lien a déjà servi ou a expiré. Demandez-en un nouveau.', pkUnknown: 'Cette clé d’accès n’est plus reconnue ici. Demandez un nouveau lien.',
    pkFail: 'La clé d’accès n’a pas marché. Réessayez.', notListed: 'Ce compte n’est pas encore sur la liste. Demandez l’accès.',
    ssoFail: 'Cette connexion n’a pas marché. Réessayez.', out: 'Vous êtes déconnecté sur cet appareil.', fail: 'Cela n’a pas marché. Réessayez.',
    off: 'La connexion n’est pas configurée sur cette copie de Book Editor.', loading: 'Chargement…' },
  de: { name: 'Deutsch', title: 'Anmelden', welcome: 'Willkommen bei Book Editor', hello: 'Hallo {name}!', linkHelp: 'Dieser private Link öffnet deine Bücher. Er funktioniert einmal.',
    open: 'Meine Bücher öffnen', pkTitle: 'Passkey sichern', pkHelp: 'Dann öffnet dieses Gerät Book Editor beim nächsten Mal ohne Link. Es fragt nach Gesicht, Fingerabdruck oder Bildschirmsperre.',
    pkSave: 'Passkey sichern', notNow: 'Nicht jetzt', skipWarn: 'Ohne Passkey brauchst du einen neuen Link von der Inhaberin, wenn du abgemeldet bist oder ein anderes Gerät nimmst.',
    noPk: 'Dieser Browser kann keinen Passkey sichern. Wenn du abgemeldet bist, bitte um einen neuen Link.', pkSignin: 'Mit Passkey anmelden',
    newLink: 'Neues Handy oder noch kein Passkey? Bitte die Inhaberin um einen neuen Link.', usePass: 'Mit Passwort anmelden', email: 'E-Mail', pass: 'Passwort',
    signin: 'Anmelden', or: 'oder', sso: 'Mit Google oder E-Mail-Code anmelden', newHere: 'Neu hier?', ask: 'Zugang anfragen', show: 'Zeigen',
    wrong: 'E-Mail oder Passwort stimmt nicht.', locked: 'Zu viele falsche Versuche. Bitte 15 Minuten warten.',
    badLink: 'Dieser Link wurde schon benutzt oder ist abgelaufen. Bitte um einen neuen.', pkUnknown: 'Dieser Passkey ist hier nicht mehr bekannt. Bitte um einen neuen Link.',
    pkFail: 'Der Passkey hat nicht geklappt. Bitte noch einmal.', notListed: 'Dieses Konto ist noch nicht auf der Liste. Frag nach Zugang.',
    ssoFail: 'Diese Anmeldung hat nicht geklappt. Bitte noch einmal.', out: 'Du bist auf diesem Gerät abgemeldet.', fail: 'Das hat nicht geklappt. Bitte noch einmal.',
    off: 'Bei dieser Kopie von Book Editor ist keine Anmeldung eingerichtet.', loading: 'Lädt…' },
  es: { name: 'Español', title: 'Entrar', welcome: 'Bienvenido a Book Editor', hello: '¡Hola, {name}!', linkHelp: 'Este enlace privado abre tus libros. Funciona una sola vez.',
    open: 'Abrir mis libros', pkTitle: 'Guardar una llave de acceso', pkHelp: 'Así este dispositivo abrirá Book Editor la próxima vez, sin enlace. Te pedirá la cara, la huella o el bloqueo de pantalla.',
    pkSave: 'Guardar una llave de acceso', notNow: 'Ahora no', skipWarn: 'Sin llave de acceso, necesitarás un enlace nuevo de la propietaria si se cierra la sesión o usas otro dispositivo.',
    noPk: 'Este navegador no puede guardar llaves de acceso. Si se cierra la sesión, pide un enlace nuevo.', pkSignin: 'Entrar con una llave de acceso',
    newLink: '¿Teléfono nuevo o aún sin llave? Pide a la propietaria un enlace nuevo.', usePass: 'Entrar con contraseña', email: 'Correo', pass: 'Contraseña',
    signin: 'Entrar', or: 'o', sso: 'Entrar con Google o un código por correo', newHere: '¿Eres nuevo?', ask: 'Pedir acceso', show: 'Mostrar',
    wrong: 'El correo o la contraseña no es correcto.', locked: 'Demasiados intentos. Espera 15 minutos y vuelve a probar.',
    badLink: 'Este enlace ya se usó o caducó. Pide uno nuevo.', pkUnknown: 'Esta llave de acceso ya no se reconoce aquí. Pide un enlace nuevo.',
    pkFail: 'La llave de acceso no funcionó. Inténtalo de nuevo.', notListed: 'Esta cuenta aún no está en la lista. Pide acceso.',
    ssoFail: 'Ese acceso no funcionó. Inténtalo de nuevo.', out: 'Has cerrado sesión en este dispositivo.', fail: 'No funcionó. Inténtalo de nuevo.',
    off: 'Esta copia de Book Editor no tiene inicio de sesión.', loading: 'Cargando…' },
  ja: { name: '日本語', title: 'ログイン', welcome: 'Book Editor へようこそ', hello: '{name} さん、こんにちは！', linkHelp: 'この専用リンクであなたの本が開きます。使えるのは 1 回だけです。',
    open: '自分の本を開く', pkTitle: 'パスキーを保存', pkHelp: '次からこの端末はリンクなしで Book Editor を開けます。顔・指紋・画面ロックで確認します。',
    pkSave: 'パスキーを保存', notNow: 'あとで', skipWarn: 'パスキーがないと、ログアウトしたときや別の端末では、オーナーに新しいリンクを頼む必要があります。',
    noPk: 'このブラウザではパスキーを保存できません。ログアウトしたら、新しいリンクを頼んでください。', pkSignin: 'パスキーでログイン',
    newLink: '新しいスマホ、またはパスキーがまだない場合は、オーナーに新しいリンクを頼んでください。', usePass: 'パスコードでログイン', email: 'メール', pass: 'パスコード',
    signin: 'ログイン', or: 'または', sso: 'Google またはメールのコードでログイン', newHere: 'はじめてですか？', ask: '利用を申し込む', show: '表示',
    wrong: 'メールかパスコードが違います。', locked: '間違いが多すぎます。15 分待ってからもう一度試してください。',
    badLink: 'このリンクは使用済みか期限切れです。新しいリンクを頼んでください。', pkUnknown: 'このパスキーはもう使えません。新しいリンクを頼んでください。',
    pkFail: 'パスキーでログインできませんでした。もう一度試してください。', notListed: 'このアカウントはまだリストにありません。利用を申し込んでください。',
    ssoFail: 'ログインできませんでした。もう一度試してください。', out: 'この端末からログアウトしました。', fail: 'うまくいきませんでした。もう一度試してください。',
    off: 'この Book Editor ではログインが設定されていません。', loading: '読み込み中…' },
  ko: { name: '한국어', title: '로그인', welcome: 'Book Editor에 오신 것을 환영해요', hello: '{name}님, 안녕하세요!', linkHelp: '이 전용 링크로 내 책이 열려요. 한 번만 쓸 수 있어요.',
    open: '내 책 열기', pkTitle: '패스키 저장', pkHelp: '그러면 다음에는 이 기기에서 링크 없이 Book Editor가 열려요. 얼굴, 지문 또는 화면 잠금으로 확인해요.',
    pkSave: '패스키 저장', notNow: '나중에', skipWarn: '패스키가 없으면 로그아웃되거나 다른 기기를 쓸 때 소유자에게 새 링크를 받아야 해요.',
    noPk: '이 브라우저는 패스키를 저장할 수 없어요. 로그아웃되면 새 링크를 부탁하세요.', pkSignin: '패스키로 로그인',
    newLink: '새 휴대폰이거나 아직 패스키가 없나요? 소유자에게 새 링크를 부탁하세요.', usePass: '비밀번호로 로그인', email: '이메일', pass: '비밀번호',
    signin: '로그인', or: '또는', sso: 'Google 또는 이메일 코드로 로그인', newHere: '처음인가요?', ask: '사용 신청', show: '보기',
    wrong: '이메일이나 비밀번호가 맞지 않아요.', locked: '틀린 횟수가 너무 많아요. 15분 뒤에 다시 해 보세요.',
    badLink: '이미 사용했거나 만료된 링크예요. 새 링크를 부탁하세요.', pkUnknown: '이 패스키는 이제 쓸 수 없어요. 새 링크를 부탁하세요.',
    pkFail: '패스키로 로그인하지 못했어요. 다시 해 보세요.', notListed: '이 계정은 아직 목록에 없어요. 사용 신청을 하세요.',
    ssoFail: '로그인하지 못했어요. 다시 해 보세요.', out: '이 기기에서 로그아웃했어요.', fail: '잘 안 됐어요. 다시 해 보세요.',
    off: '이 Book Editor에는 로그인이 설정되어 있지 않아요.', loading: '불러오는 중…' },
};
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* fine */ } } };
let ui = store.get('be.ui');
if (!W[ui]) ui = [...(navigator.languages || ['en'])].map(l => String(l).slice(0, 2).toLowerCase()).find(l => W[l]) || 'en';
const T = (k, v = {}) => String(W[ui][k] ?? W.en[k]).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const q = new URLSearchParams(location.search);
const safeNext = x => /^\/(?![\/\\])[^\s]*$/.test(String(x ?? '')) ? x : '/';
const inviteToken = (location.hash.match(/^#i=([A-Za-z0-9_-]{20,64})$/) || [])[1] || null;
const after = () => safeNext(q.get('next')) + (inviteToken ? '' : location.hash);
// mode: loading → invite (the link: Open my books) → passkey (Save a passkey) → skipped (warning) ; or login
const S = { mode: inviteToken ? 'loading' : 'login', inv: null, err: '', note: q.get('e') === 'not-listed' ? 'notListed' : q.get('e') === 'sso' ? 'ssoFail' : q.get('out') ? 'out' : '',
  busy: false, show: false, passOpen: false, email: store.get('be.email') || '' };

async function post(body) {
  const r = await fetch('/signin/api', { method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const isJson = (r.headers.get('content-type') || '').includes('application/json'); const d = isJson ? await r.json().catch(() => ({})) : {};
  if (!r.ok || !isJson) { const e = new Error(d.error || 'http'); e.code = d.error || (isJson ? 'server' : 'off'); throw e; }
  return d;
}
const errKey = c => ({ wrong: 'wrong', locked: 'locked', 'invite-bad': 'badLink', 'bad-email': 'wrong', 'passkey-unknown': 'pkUnknown', 'passkey-bad': 'pkFail',
  'passkey-expired': 'pkFail', 'not-configured': 'off', off: 'off' }[c] || 'fail');
const val = id => document.getElementById(id)?.value ?? '';
const goIn = () => location.replace('/');

async function loadInvite() {
  try { S.inv = await post({ action: 'invite', invite: inviteToken }); S.mode = 'invite'; }
  catch (e) { S.mode = 'login'; S.err = errKey(e.code); }
  render();
}
async function openWithLink() {
  S.busy = true; S.err = ''; render();
  try {
    await post({ action: 'redeem', invite: inviteToken });
    store.set('be.email', S.inv.email);
    history.replaceState(null, '', location.pathname);           // the used link leaves the address bar and history
    S.mode = canPasskey() ? 'passkey' : 'skipped';
  } catch (e) { S.err = errKey(e.code); if (e.code === 'invite-bad') S.mode = 'login'; }
  S.busy = false; render();
}
async function savePk() {
  S.busy = true; S.err = ''; render();
  try { await savePasskey(); return goIn(); }
  catch (e) { if (!cancelled(e)) S.err = errKey(e.code); }
  S.busy = false; render();
}
async function pkSignIn() {
  S.busy = true; S.err = ''; S.note = ''; render();
  try { await passkeySignIn(); location.replace(after()); return; }
  catch (e) { if (!cancelled(e)) S.err = errKey(e.code); }
  S.busy = false; render();
}
async function signIn() {
  S.email = val('em').trim(); const pass = val('pw');
  if (!S.email || !pass) { S.err = 'wrong'; render(); return document.getElementById(S.email ? 'pw' : 'em')?.focus(); }
  S.busy = true; S.err = ''; S.note = ''; render();
  try { await post({ action: 'login', email: S.email, passcode: pass }); store.set('be.email', S.email.toLowerCase()); location.replace(after()); return; }
  catch (e) { S.err = errKey(e.code); }
  S.busy = false; render();
  const pw = document.getElementById('pw'); if (pw && S.err === 'wrong') { pw.value = ''; pw.focus(); }
}

function render() {
  const typed = ['pw'].map(id => [id, val(id)]);         // a redraw (error, language, Show) keeps what was typed
  document.documentElement.lang = ui; document.title = T('title') + ' · Book Editor';
  const langs = `<div class="langs" role="group">${Object.keys(W).map(k => `<button lang="${k}" data-ui="${k}" aria-pressed="${k === ui}">${esc(W[k].name)}</button>`).join('')}</div>`;
  const msg = S.err ? `<div class="msg bad" role="alert">${esc(T(S.err))}</div>` : S.note ? `<div class="msg ${S.note === 'out' ? 'good' : ''}" role="status">${esc(T(S.note))}</div>` : '';
  const busy = S.busy ? 'disabled aria-busy="true"' : '';
  const hi = S.inv?.name ? T('hello', { name: S.inv.name }) : T('welcome');
  let body;
  if (S.mode === 'loading') body = `<h1>${esc(T('welcome'))}</h1><p class="muted">${esc(T('loading'))}</p>`;
  else if (S.mode === 'invite') body = `<h1>${esc(hi)}</h1><p class="muted">${esc(T('linkHelp'))}</p>${msg}
    <button class="btn" data-go="open" ${busy}>${esc(T('open'))}</button>`;
  else if (S.mode === 'passkey') body = `<h1>${esc(hi)}</h1><h2>${esc(T('pkTitle'))}</h2><p>${esc(T('pkHelp'))}</p>${msg}
    <button class="btn" data-go="pk-save" ${busy}>${esc(T('pkSave'))}</button>
    <button class="btn plain" data-go="not-now" ${busy}>${esc(T('notNow'))}</button>`;
  else if (S.mode === 'skipped') body = `<h1>${esc(hi)}</h1><div class="msg" role="status">${esc(T(canPasskey() ? 'skipWarn' : 'noPk'))}</div>
    ${canPasskey() ? `<button class="btn plain" data-go="pk-save" ${busy}>${esc(T('pkSave'))}</button>` : ''}
    <button class="btn" data-go="in">${esc(T('open'))}</button>`;
  else {
    const showBtn = `<button type="button" class="btn plain small" data-show aria-pressed="${S.show}">${esc(T('show'))}</button>`;
    body = `<h1>${esc(T('title'))}</h1>${msg}
    ${canPasskey() ? `<button class="btn" data-go="pk-signin" ${busy}>${esc(T('pkSignin'))}</button>` : ''}
    <p class="muted tiny">${esc(T('newLink'))}</p>
    <details class="passbox"${S.passOpen ? ' open' : ''}><summary>${esc(T('usePass'))}</summary>
    <form id="f-login" class="stack" novalidate>
      <div><label for="em">${esc(T('email'))}</label><input id="em" name="username" type="email" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="254" value="${esc(S.email)}" required></div>
      <div><div class="lrow"><label for="pw">${esc(T('pass'))}</label>${showBtn}</div><input id="pw" name="password" type="${S.show ? 'text' : 'password'}" autocomplete="current-password" maxlength="128" required></div>
      <button class="btn" type="submit" ${busy}>${esc(T('signin'))}</button>
    </form>
    <div class="or"><span>${esc(T('or'))}</span></div>
    <a class="btn plain" href="/sso?next=${encodeURIComponent(safeNext(q.get('next')))}">${esc(T('sso'))}</a></details>
    <p class="muted">${esc(T('newHere'))} <a href="/join/">${esc(T('ask'))}</a></p>`;
  }
  document.getElementById('signin').innerHTML = `<div class="brand">📖 Book Editor</div><section class="card">${body}</section>${langs}`;
  for (const [id, v] of typed) { const el = document.getElementById(id); if (el && v) el.value = v; }
}

document.addEventListener('submit', e => { e.preventDefault(); if (S.busy) return; if (e.target.id === 'f-login') signIn(); });
document.addEventListener('toggle', e => { if (e.target.classList?.contains('passbox')) { S.passOpen = e.target.open; if (S.passOpen) document.getElementById(S.email ? 'pw' : 'em')?.focus({ preventScroll: true }); } }, true);
document.addEventListener('click', e => {
  const l = e.target.closest('[data-ui]');
  if (l) { if (document.getElementById('em')) S.email = val('em'); ui = l.dataset.ui; store.set('be.ui', ui); return render(); }
  if (e.target.closest('[data-show]')) { S.email = val('em'); S.show = !S.show; return render(); }
  const g = e.target.closest('[data-go]')?.dataset.go;
  if (!g || S.busy) return;
  if (g === 'open') return openWithLink();
  if (g === 'pk-save') return savePk();
  if (g === 'not-now') { S.mode = 'skipped'; S.err = ''; return render(); }
  if (g === 'in') return goIn();
  if (g === 'pk-signin') return pkSignIn();
});
// a link opened in a tab already on this page changes only the part after #: read it fresh
window.addEventListener('hashchange', () => { if (/^#i=[A-Za-z0-9_-]{20,64}$/.test(location.hash)) location.reload(); });
render();
if (inviteToken) loadInvite();
