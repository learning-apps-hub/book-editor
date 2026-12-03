// Ask to join. Open to everyone, no sign-in: the person gives their name, email and a short note. The owner checks who
// it is, approves, and sends them their own one-time sign-in link (to choose a passcode) through a channel she trusts.
const W = {
  en: { name: 'English', title: 'Ask to join Book Editor', intro: 'Book Editor is private. Tell the owner who you are. If she approves, she will send you your own sign-in link.',
    email: 'Your email', yname: 'Your full name', note: 'A short note (optional)', notePh: 'e.g. how you know the owner',
    send: 'Send my request', sent: 'Thank you. Your request has been sent. When it is approved, the owner will send you a link to choose your passcode.',
    needName: 'Please type your name.', needEmail: 'Please type your email address.', fail: 'That did not work. Please try again.',
    full: 'Too many requests are waiting. Please try again later.', off: 'Asking to join is not open on this copy of Book Editor.', have: 'Already have a passcode?', signin: 'Sign in', privacy: 'Only the owner sees what you send here. Your request is kept until she answers, 30 days at most. If she adds you, your name and email stay on her list until you ask her to remove them. Changes you send back are deleted 90 days after she has dealt with them. If you record your voice reading a book and send it, it is kept until you or she removes it, or the book is removed. Her private nightly backup keeps anything deleted for 30 more days. Anyone who may hear a voice on a book can save that book with the voice as a file for Apple Books; the file stays on their device. Photos you put in a book you make yourself are kept on your device and in your account, where only you can see them, without their place, time and camera details, until you delete the book.' },
  zh: { name: '中文', title: '申请使用 Book Editor', intro: 'Book Editor 是私人的。告诉所有者你是谁。同意后，对方会发给你专属的登录链接。',
    email: '你的邮箱', yname: '你的全名', note: '简短留言（可不填）', notePh: '例如：你和所有者的关系',
    send: '发送申请', sent: '谢谢，申请已发送。同意后，所有者会发给你一个链接，用来设置你的密码。',
    needName: '请输入你的名字。', needEmail: '请输入你的邮箱。', fail: '没有成功，请再试一次。',
    full: '等待中的申请太多了，请稍后再试。', off: '这个 Book Editor 副本不开放申请。', have: '已经有密码了？', signin: '登录', privacy: '只有所有者能看到你在这里填写的内容。申请会保留到对方答复为止，最多 30 天。如果对方添加了你，你的名字和邮箱会留在名单上，直到你请对方删除。你发回的修改在处理完 90 天后删除。如果你录下自己读书的声音并发出，声音会一直保留，直到你或对方删除它，或这本书被删除。对方的私人每晚备份会把删除的内容再保留 30 天。能听到书中声音的人，可以把这本书连同声音存成 Apple Books 文件；文件留在他们自己的设备上。你自己做书时放进去的照片保存在你的设备上和你的账户里，只有你能看到，并且不带拍摄地点、时间和相机信息，直到你删除这本书。' },
  pl: { name: 'Polski', title: 'Poproś o dostęp do Book Editor', intro: 'Book Editor jest prywatny. Napisz właścicielce, kim jesteś. Jeśli się zgodzi, wyśle ci twój własny link do logowania.',
    email: 'Twój e-mail', yname: 'Imię i nazwisko', note: 'Krótka wiadomość (opcjonalnie)', notePh: 'np. skąd znasz właścicielkę',
    send: 'Wyślij prośbę', sent: 'Dziękujemy, prośba wysłana. Po zatwierdzeniu właścicielka wyśle ci link do ustawienia hasła.',
    needName: 'Wpisz swoje imię.', needEmail: 'Wpisz swój adres e-mail.', fail: 'Nie udało się. Spróbuj ponownie.',
    full: 'Czeka zbyt wiele próśb. Spróbuj później.', off: 'Ta kopia Book Editor nie przyjmuje próśb.', have: 'Masz już hasło?', signin: 'Zaloguj się', privacy: 'Tylko właścicielka widzi to, co tu wyślesz. Prośba jest przechowywana do jej odpowiedzi, najwyżej 30 dni. Jeśli cię doda, twoje imię i e-mail zostają na jej liście, dopóki nie poprosisz o ich usunięcie. Poprawki, które odeślesz, są usuwane 90 dni po ich rozpatrzeniu. Jeśli nagrasz swój głos, czytając książkę, i go wyślesz, zostaje on zachowany, dopóki ty lub ona go nie usuniecie albo książka nie zostanie usunięta. Jej prywatna nocna kopia zapasowa przechowuje usunięte dane jeszcze 30 dni. Każdy, kto może słuchać głosu w książce, może zapisać tę książkę z głosem jako plik dla Apple Books; plik zostaje na jego urządzeniu. Zdjęcia, które wstawisz do własnej książki, są przechowywane na twoim urządzeniu i na twoim koncie, gdzie widzisz je tylko ty, bez informacji o miejscu, czasie i aparacie, dopóki nie usuniesz książki.' },
  fr: { name: 'Français', title: 'Demander l’accès à Book Editor', intro: 'Book Editor est privé. Dites à la propriétaire qui vous êtes. Si elle accepte, elle vous enverra votre propre lien de connexion.',
    email: 'Votre e-mail', yname: 'Votre nom complet', note: 'Un petit mot (facultatif)', notePh: 'p. ex. comment vous connaissez la propriétaire',
    send: 'Envoyer ma demande', sent: 'Merci, votre demande est envoyée. Une fois acceptée, la propriétaire vous enverra un lien pour choisir votre code secret.',
    needName: 'Saisissez votre nom.', needEmail: 'Saisissez votre e-mail.', fail: 'Cela n’a pas marché. Réessayez.',
    full: 'Trop de demandes en attente. Réessayez plus tard.', off: 'Les demandes ne sont pas ouvertes sur cette copie de Book Editor.', have: 'Vous avez déjà un code ?', signin: 'Se connecter', privacy: 'Seule la propriétaire voit ce que vous envoyez ici. La demande est gardée jusqu’à sa réponse, 30 jours au plus. Si elle vous ajoute, votre nom et votre e-mail restent sur sa liste jusqu’à ce que vous lui demandiez de les retirer. Les modifications que vous renvoyez sont supprimées 90 jours après qu’elle les a traitées. Si vous enregistrez votre voix en lisant un livre et l’envoyez, elle est gardée jusqu’à ce que vous ou elle la retiriez, ou que le livre soit retiré. Sa sauvegarde privée de chaque nuit garde ce qui est supprimé 30 jours de plus. Toute personne qui peut écouter une voix sur un livre peut enregistrer ce livre avec la voix dans un fichier pour Apple Books ; le fichier reste sur son appareil. Les photos que vous mettez dans un livre que vous créez sont gardées sur votre appareil et dans votre compte, où vous seul les voyez, sans leurs informations de lieu, d’heure et d’appareil photo, jusqu’à ce que vous supprimiez le livre.' },
  de: { name: 'Deutsch', title: 'Zugang zu Book Editor anfragen', intro: 'Book Editor ist privat. Sag der Inhaberin, wer du bist. Wenn sie zustimmt, schickt sie dir deinen eigenen Anmeldelink.',
    email: 'Deine E-Mail', yname: 'Dein vollständiger Name', note: 'Kurze Nachricht (optional)', notePh: 'z. B. woher du die Inhaberin kennst',
    send: 'Anfrage senden', sent: 'Danke, deine Anfrage ist verschickt. Nach der Freigabe schickt dir die Inhaberin einen Link, um dein Passwort zu wählen.',
    needName: 'Bitte gib deinen Namen ein.', needEmail: 'Bitte gib deine E-Mail ein.', fail: 'Das hat nicht geklappt. Bitte noch einmal.',
    full: 'Es warten zu viele Anfragen. Bitte später erneut.', off: 'Anfragen sind bei dieser Kopie von Book Editor nicht offen.', have: 'Schon ein Passwort?', signin: 'Anmelden', privacy: 'Nur die Inhaberin sieht, was du hier schickst. Die Anfrage bleibt bis zu ihrer Antwort gespeichert, höchstens 30 Tage. Wenn sie dich aufnimmt, bleiben dein Name und deine E-Mail auf ihrer Liste, bis du sie bittest, sie zu löschen. Änderungen, die du zurückschickst, werden 90 Tage nach der Bearbeitung gelöscht. Wenn du deine Stimme beim Vorlesen eines Buches aufnimmst und sendest, bleibt sie gespeichert, bis du oder sie sie entfernt oder das Buch entfernt wird. Ihre private nächtliche Sicherung behält Gelöschtes noch 30 Tage. Wer eine Stimme zu einem Buch hören darf, kann das Buch mit der Stimme als Datei für Apple Books sichern; die Datei bleibt auf dem eigenen Gerät. Fotos, die du in ein selbst gestaltetes Buch einfügst, werden auf deinem Gerät und in deinem Konto gespeichert, wo nur du sie siehst, ohne Angaben zu Ort, Zeit und Kamera, bis du das Buch löschst.' },
  es: { name: 'Español', title: 'Pedir acceso a Book Editor', intro: 'Book Editor es privado. Dile a la propietaria quién eres. Si acepta, te enviará tu propio enlace para entrar.',
    email: 'Tu correo', yname: 'Tu nombre completo', note: 'Una nota breve (opcional)', notePh: 'p. ej. de qué conoces a la propietaria',
    send: 'Enviar solicitud', sent: 'Gracias, tu solicitud se ha enviado. Cuando la acepte, la propietaria te enviará un enlace para elegir tu contraseña.',
    needName: 'Escribe tu nombre.', needEmail: 'Escribe tu correo.', fail: 'No funcionó. Inténtalo de nuevo.',
    full: 'Hay demasiadas solicitudes esperando. Inténtalo más tarde.', off: 'Esta copia de Book Editor no acepta solicitudes.', have: '¿Ya tienes contraseña?', signin: 'Entrar', privacy: 'Solo la propietaria ve lo que envías aquí. La solicitud se guarda hasta que responda, 30 días como máximo. Si te añade, tu nombre y tu correo quedan en su lista hasta que le pidas que los borre. Los cambios que devuelvas se borran 90 días después de que los haya revisado. Si grabas tu voz leyendo un libro y la envías, se guarda hasta que la quites tú o ella, o se quite el libro. Su copia de seguridad privada de cada noche guarda lo borrado 30 días más. Quien pueda oír una voz en un libro puede guardar ese libro con la voz como archivo para Apple Books; el archivo se queda en su dispositivo. Las fotos que pongas en un libro que hagas tú se guardan en tu dispositivo y en tu cuenta, donde solo tú las ves, sin los datos de lugar, hora y cámara, hasta que borres el libro.' },
  ja: { name: '日本語', title: 'Book Editor の利用を申し込む', intro: 'Book Editor は非公開です。あなたが誰かをオーナーに伝えてください。承認されると、あなた専用のログインリンクが届きます。',
    email: 'メールアドレス', yname: 'フルネーム', note: 'ひとこと（任意）', notePh: '例：オーナーとの関係',
    send: '申し込む', sent: 'ありがとうございます。申し込みを送りました。承認されると、パスコードを決めるためのリンクがオーナーから届きます。',
    needName: '名前を入力してください。', needEmail: 'メールアドレスを入力してください。', fail: 'うまくいきませんでした。もう一度試してください。',
    full: '待っている申し込みが多すぎます。あとで試してください。', off: 'この Book Editor では申し込みを受け付けていません。', have: 'パスコードをお持ちですか？', signin: 'ログイン', privacy: 'ここで送った内容はオーナーだけが見られます。申し込みは返事があるまで、最長 30 日保管されます。追加されると、名前とメールアドレスは削除を頼むまでオーナーのリストに残ります。送り返した修正は、処理されてから 90 日後に削除されます。本を読む自分の声を録音して送ると、あなたかオーナーが削除するか、その本が削除されるまで保存されます。オーナーの非公開の毎晩のバックアップには、削除したものがさらに 30 日残ります。本の声を聞ける人は、その本を声ごと Apple Books 用のファイルとして保存できます。ファイルはその人の端末に残ります。自分でつくる本に入れた写真は、撮影場所・日時・カメラの情報を除いて、あなたの端末とあなたのアカウントに保存され、あなただけが見られます。本を削除すると消えます。' },
  ko: { name: '한국어', title: 'Book Editor 사용 신청', intro: 'Book Editor는 비공개예요. 누구인지 소유자에게 알려 주세요. 승인되면 나만의 로그인 링크를 보내 줄 거예요.',
    email: '이메일', yname: '이름 (전체)', note: '짧은 메모 (선택)', notePh: '예: 소유자와의 관계',
    send: '신청 보내기', sent: '고마워요. 신청을 보냈어요. 승인되면 소유자가 비밀번호를 정할 수 있는 링크를 보내 줄 거예요.',
    needName: '이름을 입력하세요.', needEmail: '이메일을 입력하세요.', fail: '잘 안 됐어요. 다시 해 보세요.',
    full: '기다리는 신청이 너무 많아요. 나중에 다시 해 보세요.', off: '이 Book Editor에서는 신청을 받지 않아요.', have: '이미 비밀번호가 있나요?', signin: '로그인', privacy: '여기서 보낸 내용은 소유자만 볼 수 있어요. 신청은 답을 받을 때까지, 최대 30일 보관돼요. 추가되면 이름과 이메일은 삭제를 요청할 때까지 소유자의 목록에 남아요. 돌려보낸 수정 사항은 처리된 지 90일 뒤에 삭제돼요. 책을 읽는 내 목소리를 녹음해 보내면, 내가 또는 소유자가 지우거나 그 책이 삭제될 때까지 보관돼요. 소유자의 비공개 야간 백업에는 삭제된 내용이 30일 더 남아요. 책의 목소리를 들을 수 있는 사람은 그 책을 목소리와 함께 Apple Books 파일로 저장할 수 있어요. 파일은 그 사람의 기기에 남아요. 직접 만드는 책에 넣은 사진은 촬영 장소·시간·카메라 정보 없이 내 기기와 내 계정에 보관되고, 나만 볼 수 있어요. 책을 지우면 함께 지워져요.' },
};
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* fine */ } } };
let ui = store.get('be.ui');
if (!W[ui]) ui = [...(navigator.languages || ['en'])].map(l => String(l).slice(0, 2).toLowerCase()).find(l => W[l]) || 'en';
const T = k => W[ui][k] ?? W.en[k];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { sent: false, err: '', busy: false, name: '', email: '', note: '' };
const keep = () => { for (const [k, id] of [['name', 'nm'], ['email', 'em'], ['note', 'nt']]) { const el = document.getElementById(id); if (el) S[k] = el.value; } };

async function send() {
  keep();
  if (S.name.trim().length < 2) { S.err = 'needName'; render(); return document.getElementById('nm').focus(); }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(S.email.trim())) { S.err = 'needEmail'; render(); return document.getElementById('em').focus(); }
  S.busy = true; S.err = ''; render();
  try {
    const r = await fetch('api', { method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: S.name, email: S.email.trim(), note: S.note, website: document.getElementById('ws')?.value || '' }) });
    const isJson = (r.headers.get('content-type') || '').includes('application/json'); const d = isJson ? await r.json().catch(() => ({})) : {};
    if (!r.ok || !isJson) { const e = new Error(d.error || 'http'); e.code = d.error || (isJson ? 'server' : 'off'); throw e; }
    S.sent = true;
  } catch (e) { S.err = { 'too-many': 'full', 'name-needed': 'needName', 'bad-email': 'needEmail', off: 'off', 'not-configured': 'off' }[e.code] || 'fail'; }
  S.busy = false; render();
}
function render() {
  const langs = `<div class="langs" role="group">${Object.keys(W).map(k => `<button lang="${k}" data-ui="${k}" aria-pressed="${k === ui}">${esc(W[k].name)}</button>`).join('')}</div>`;
  document.documentElement.lang = ui; document.title = T('title') + ' · Book Editor';
  const body = S.sent ? `<div class="msg good" role="status">${esc(T('sent'))}</div>` : `<p class="muted">${esc(T('intro'))}</p>
    <form id="f-join" class="stack" novalidate>
      <div><label for="nm">${esc(T('yname'))} <span class="req" aria-hidden="true">*</span></label><input id="nm" required maxlength="80" autocomplete="name" value="${esc(S.name)}"></div>
      <div><label for="em">${esc(T('email'))} <span class="req" aria-hidden="true">*</span></label><input id="em" type="email" inputmode="email" required maxlength="254" autocomplete="email" autocapitalize="off" spellcheck="false" value="${esc(S.email)}"></div>
      <div><label for="nt">${esc(T('note'))}</label><textarea id="nt" maxlength="300" placeholder="${esc(T('notePh'))}">${esc(S.note)}</textarea></div>
      <div class="hp" aria-hidden="true"><label for="ws">Website</label><input id="ws" tabindex="-1" autocomplete="off"></div>
      ${S.err ? `<div class="msg bad" role="alert">${esc(T(S.err))}</div>` : ''}
      <p class="tiny muted" id="privacy">${esc(T('privacy'))}</p>
      <button class="btn" type="submit" ${S.busy ? 'disabled aria-busy="true"' : ''}>${esc(T('send'))}</button>
    </form>`;
  document.getElementById('join').innerHTML = `<div class="brand">📖 Book Editor</div><section class="card"><h1>${esc(T('title'))}</h1>${body}
    <p class="muted">${esc(T('have'))} <a href="/signin/">${esc(T('signin'))}</a></p></section>${langs}`;
}
document.addEventListener('submit', e => { e.preventDefault(); if (!S.busy) send(); });
document.addEventListener('click', e => {
  const l = e.target.closest('[data-ui]');
  if (l) { keep(); ui = l.dataset.ui; store.set('be.ui', ui); render(); }
});
render();
