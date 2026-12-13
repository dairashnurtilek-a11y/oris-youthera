// The account screen owns its form events and does not interfere with guest booking.
const copy = {
  kk: {
    account: 'Жеке кабинет', signIn: 'Кіру', register: 'Тіркелу', invite: 'Кодпен тіркелу',
    welcome: 'Өрісте өз жолыңды баста', welcomeBody: 'Өз логиніңмен кіріп, кездесулеріңді бір жерден бақыла.',
    signedTitle: 'Жеке кабинет', signedBody: 'Мамандықтармен танысып, келесі кездесулеріңді жоспарла.',
    guest: 'Каталогқа оралу', loginTitle: 'Қош келдің!', loginBody: 'Өрістегі аккаунтыңа кір.',
    registerTitle: 'Аккаунт ашу', registerBody: 'Тіркелу үшін логин мен құпиясөз жеткілікті.',
    inviteTitle: 'Шақыру коды арқылы', inviteBody: 'Мектеп немесе жоба үйлестірушісі берген бір реттік кодты енгіз.',
    username: 'Логин', usernameHint: '3–32 таңба. Әріптер, сандар, нүкте, сызықша немесе астын сызу.',
    usernamePlaceholder: 'Мысалы, oris_student', password: 'Құпиясөз', passwordHint: 'Кемінде 8, ең көбі 128 таңба.',
    code: 'Шақыру коды', codePlaceholder: '12 таңбалы код', show: 'Көрсету', hide: 'Жасыру',
    signInButton: 'Кіру', registerButton: 'Аккаунт ашу', inviteButton: 'Кодты растау және тіркелу',
    google: 'Google арқылы кіру', googleLink: 'Google аккаунтын байланыстыру', connected: 'Google байланыстырылған',
    googleUnavailable: 'Google арқылы кіру әлі бапталмаған. Логин мен құпиясөзді қолдана аласың.',
    googleProfileUnavailable: 'Google байланысын қосу үшін сервис баптаулары қажет.',
    or: 'немесе', loading: 'Аккаунт тексерілуде…', wait: 'Өңделуде…', logout: 'Аккаунттан шығу',
    infoTitle: 'Аккаунт деректері', method: 'Кіру тәсілі', methodPassword: 'Логин және құпиясөз',
    methodGoogle: 'Google аккаунты', bookings: 'Жазбаларым', emailFree: 'Тіркелу үшін телефон, мекенжай немесе электрондық пошта сұралмайды.',
    privacy: 'Жеке деректер', noPersonal: 'Лақап ат қолдануға болады. Құпиясөзіңді ешкіммен бөліспе.',
    offline: 'Аккаунтқа кіру үшін интернет байланысы қажет.', retry: 'Қайта көру',
    invalid: 'Енгізілген деректерді тексер.', invalid_username: 'Логин 3–32 таңбадан тұруы тиіс.',
    invalid_password: 'Құпиясөз 8–128 таңбадан тұруы тиіс.',
    username_taken: 'Бұл логин бос емес. Басқа логинді таңда.',
    invalid_credentials: 'Логин немесе құпиясөз қате.',
    invalid_code: 'Шақыру коды қате, қолданылған немесе мерзімі аяқталған.',
    rate_limit: 'Тым көп әрекет жасалды. Біраз уақыттан соң қайталап көр.',
    forbidden: 'Бұл әрекетке рұқсат жоқ. Бетті жаңартып, қайталап көр.',
    server: 'Сервермен байланысу мүмкін болмады. Қайта көр.',
    google_linked: 'Google аккаунтың байланыстырылды.',
    google_signed_in: 'Google арқылы сәтті кірдің.',
    google_unavailable: 'Google арқылы кіру әлі бапталмаған.',
    google_failed: 'Google арқылы кіру аяқталмады. Қайта көр.',
    google_conflict: 'Бұл Google аккаунты басқа Өріс аккаунтына байланыстырылған.',
    google_expired: 'Google сұрауының мерзімі аяқталды. Қайта кір.',
  },
  ru: {
    account: 'Личный кабинет', signIn: 'Вход', register: 'Регистрация', invite: 'По коду',
    welcome: 'Начни свой путь в Өріс', welcomeBody: 'Войди под своим логином и следи за встречами в одном месте.',
    signedTitle: 'Личный кабинет', signedBody: 'Знакомься с профессиями и планируй следующие встречи.',
    guest: 'К каталогу', loginTitle: 'С возвращением!', loginBody: 'Войди в свой аккаунт Өріс.',
    registerTitle: 'Создать аккаунт', registerBody: 'Для регистрации достаточно логина и пароля.',
    inviteTitle: 'Регистрация по коду', inviteBody: 'Введи одноразовый код, выданный школой или координатором проекта.',
    username: 'Логин', usernameHint: '3–32 символа. Буквы, цифры, точка, дефис или подчёркивание.',
    usernamePlaceholder: 'Например, oris_student', password: 'Пароль', passwordHint: 'От 8 до 128 символов.',
    code: 'Код приглашения', codePlaceholder: '12-значный код', show: 'Показать', hide: 'Скрыть',
    signInButton: 'Войти', registerButton: 'Создать аккаунт', inviteButton: 'Подтвердить код и зарегистрироваться',
    google: 'Войти через Google', googleLink: 'Привязать аккаунт Google', connected: 'Google привязан',
    googleUnavailable: 'Вход через Google ещё не настроен. Можно войти по логину и паролю.',
    googleProfileUnavailable: 'Для подключения Google требуется настройка сервиса.',
    or: 'или', loading: 'Проверяем аккаунт…', wait: 'Обработка…', logout: 'Выйти из аккаунта',
    infoTitle: 'Данные аккаунта', method: 'Способ входа', methodPassword: 'Логин и пароль',
    methodGoogle: 'Аккаунт Google', bookings: 'Мои заявки', emailFree: 'Для регистрации не нужны номер телефона, адрес или электронная почта.',
    privacy: 'Личные данные', noPersonal: 'Можно использовать псевдоним. Никому не сообщай пароль.',
    offline: 'Для входа в аккаунт нужно подключение к интернету.', retry: 'Повторить',
    invalid: 'Проверь введённые данные.', invalid_username: 'В логине должно быть от 3 до 32 символов.',
    invalid_password: 'В пароле должно быть от 8 до 128 символов.',
    username_taken: 'Этот логин уже занят. Выбери другой.',
    invalid_credentials: 'Неверный логин или пароль.',
    invalid_code: 'Код приглашения неверен, уже использован или истёк.',
    rate_limit: 'Слишком много попыток. Попробуй позже.',
    forbidden: 'Действие недоступно. Обнови страницу и попробуй ещё раз.',
    server: 'Не удалось связаться с сервером. Попробуй ещё раз.',
    google_linked: 'Аккаунт Google успешно привязан.',
    google_signed_in: 'Вход через Google выполнен.',
    google_unavailable: 'Вход через Google ещё не настроен.',
    google_failed: 'Не удалось завершить вход через Google. Попробуй ещё раз.',
    google_conflict: 'Этот аккаунт Google уже привязан к другому аккаунту Өріс.',
    google_expired: 'Время запроса Google истекло. Попробуй войти снова.',
  }
};

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[c]));

export const authLabel = lang => (copy[lang] || copy.kk).account;

async function authRequest(path, body) {
  let response;
  try {
    response = await fetch('/api/auth/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      ...(body === undefined ? {} : {headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)})
    });
  } catch {
    throw Error(navigator.onLine ? 'server' : 'offline');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.error) throw Error(data?.error || 'server');
  return data;
}

export async function mountAuth(container, {lang='kk', active=()=>true, route='account'} = {}) {
  const t = key => (copy[lang] || copy.kk)[key] || copy[lang]?.server || copy.kk.server;
  const modes = {login:'signIn', register:'register', code:'invite'};
  let view;
  let mode = 'login';
  let session;
  let working = false;
  let oauthNotice = new URLSearchParams(route.split('?')[1] || '').get('google');
  const knownGoogleResults = ['linked','signed_in','unavailable','failed','conflict','expired'];
  const validView = () => active() && view?.isConnected;
  const shell = document.createElement('div');
  shell.className = 'auth-view';
  container.replaceChildren(shell);
  view = shell;

  function setError(key) {
    const element = view.querySelector('.auth-error');
    if (element) element.textContent = key ? t(key) : '';
  }
  function renderFrame(body, account = null) {
    if (!validView()) return;
    const title = account ? t('signedTitle') : t('welcome');
    const description = account ? t('signedBody') : t('welcomeBody');
    view.innerHTML = `<a class="auth-back" href="#catalog">${t('guest')}</a>
      <div class="auth-layout">
        <aside class="auth-aside">
          <div class="auth-aside-copy"><h1>${title}</h1><p>${description}</p></div>
          <div class="auth-privacy"><span class="auth-lock" aria-hidden="true"></span><div><strong>${t('privacy')}</strong><p>${t('noPersonal')}</p></div></div>
        </aside>
        <section class="auth-main">${body}</section>
      </div>`;
  }
  function statusNotice() {
    if (!knownGoogleResults.includes(oauthNotice)) return '';
    const good = ['linked','signed_in'].includes(oauthNotice);
    return '<p class="auth-notice '+(good ? 'success' : '')+'" role="status">'+esc(t('google_'+oauthNotice))+'</p>';
  }
  function googleButton(account) {
    if (account?.googleLinked) return '<p class="auth-connected"><span aria-hidden="true">✓</span> '+t('connected')+'</p>';
    const label = t(account ? 'googleLink' : 'google');
    if (session.googleEnabled) {
      return '<a class="auth-google" href="/api/auth/google/start'+(account?'?link=1':'')+'"><b aria-hidden="true">G</b>'+label+'</a>';
    }
    return '<button type="button" class="auth-google" disabled><b aria-hidden="true">G</b>'+label+'</button><p class="auth-help">'+t(account ? 'googleProfileUnavailable' : 'googleUnavailable')+'</p>';
  }
  function renderGuest() {
    const tabs = Object.entries(modes).map(([id,label]) =>
      '<button type="button" data-auth-mode="'+id+'" aria-pressed="'+String(mode===id)+'">'+esc(t(label))+'</button>').join('');
    const title = mode==='login'?'loginTitle':mode==='register'?'registerTitle':'inviteTitle';
    const body = mode==='login'?'loginBody':mode==='register'?'registerBody':'inviteBody';
    const action = mode==='login'?'signInButton':mode==='register'?'registerButton':'inviteButton';
    const signup = mode!=='login';
    const username = '<label class="auth-field" for="auth-username"><span>'+t('username')+'</span><input name="username" id="auth-username" required autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" placeholder="'+esc(t('usernamePlaceholder'))+'" '+(signup?'aria-describedby="auth-user-hint"':'')+'></label>';
    const password = '<div class="auth-field"><label for="auth-password">'+t('password')+'</label><div class="auth-password"><input required id="auth-password" name="password" type="password" autocomplete="'+(signup?'new-password':'current-password')+'" maxlength="128" '+(signup?'aria-describedby="auth-pass-hint"':'')+'><button type="button" data-auth-toggle aria-controls="auth-password">'+t('show')+'</button></div></div>';
    const invite = mode==='code' ? '<label class="auth-field" for="auth-code"><span>'+t('code')+'</span><input required name="code" id="auth-code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="32" placeholder="'+esc(t('codePlaceholder'))+'"></label>' : '';
    renderFrame('<div class="auth-tabs" role="group" aria-label="'+t('account')+'">'+tabs+'</div><h2>'+t(title)+'</h2><p class="auth-intro">'+t(body)+'</p>'+statusNotice()+
      '<form class="auth-form" novalidate>'+username+(signup?'<p class="auth-help" id="auth-user-hint">'+t('usernameHint')+'</p>':'')+
      password+(signup?'<p class="auth-help" id="auth-pass-hint">'+t('passwordHint')+'</p>':'')+invite+
      '<p class="auth-error" role="alert"></p><button class="auth-primary" type="submit">'+t(action)+'</button></form>'+
      '<div class="auth-divider"><span>'+t('or')+'</span></div>'+googleButton(null)+
      (signup?'<p class="auth-help auth-data-note">'+t('emailFree')+'</p>':''));
  }
  function renderProfile() {
    const account = session.user;
    if (!account) return renderGuest();
    const initial = Array.from(String(account.username || '?'))[0];
    renderFrame(
      '<div class="auth-profile"><div class="auth-avatar" aria-hidden="true">'+esc(initial.toUpperCase())+'</div><div><h2 tabindex="-1">'+esc(account.username)+'</h2><p class="auth-help">'+t('account')+'</p></div></div>'+
      statusNotice()+'<div class="auth-account-block"><h3>'+t('infoTitle')+'</h3><dl><dt>'+t('username')+'</dt><dd>'+esc(account.username)+'</dd></dl>'+googleButton(account)+'</div>'+
      '<div class="auth-profile-actions"><a class="auth-primary" href="#mine">'+t('bookings')+'</a><button type="button" class="auth-logout" data-auth-logout>'+t('logout')+'</button></div><p class="auth-error" role="alert"></p>', account);
  }
  function render() {
    if (!validView()) return;
    if (session?.user) renderProfile();
    else renderGuest();
  }
  async function load() {
    renderFrame('<h2 role="status">'+t('loading')+'</h2>');
    try {
      const result = await authRequest('me');
      if (!validView()) return;
      session = result;
      render();
    } catch (error) {
      if (!validView()) return;
      renderFrame('<h2>'+t('account')+'</h2><p class="auth-error" role="alert">'+esc(t(error.message))+'</p><button type="button" class="auth-primary" data-auth-retry>'+t('retry')+'</button>');
    }
  }

  view.addEventListener('click', async event => {
    const target = event.target.closest('button');
    if (!target || target.disabled || working) return;
    if (target.dataset.authMode && Object.hasOwn(modes,target.dataset.authMode)) {
      const next = target.dataset.authMode;
      if (next === mode) return;
      const priorUsername = view.querySelector('#auth-username')?.value || '';
      mode = next;
      oauthNotice = null;
      renderGuest();
      view.querySelector('#auth-username').value = priorUsername;
      view.querySelector('[data-auth-mode="'+mode+'"]').focus();
    } else if ('authToggle' in target.dataset) {
      const input = view.querySelector('#auth-password');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      target.textContent = t(show?'hide':'show');
      target.setAttribute('aria-pressed',String(show));
    } else if ('authRetry' in target.dataset) {
      await load();
    } else if ('authLogout' in target.dataset) {
      working = true;
      target.disabled = true;
      setError('');
      try {
        await authRequest('logout',{});
        if (!validView()) return;
        session.user = null;
        mode = 'login';
        oauthNotice = null;
        renderGuest();
        view.querySelector('#auth-username')?.focus();
      } catch (error) { if (validView()) setError(error.message); }
      finally { working = false; target.disabled = false; }
    }
  });

  view.addEventListener('submit', async event => {
    if (!event.target.matches('.auth-form')) return;
    event.preventDefault();
    event.stopPropagation();
    if (working) return;
    const form = event.target;
    const values = Object.fromEntries(new FormData(form));
    values.username = values.username.normalize('NFKC').trim();
    setError('');
    if (!/^[\p{L}\p{N}_.-]{3,32}$/u.test(values.username)) {
      setError('invalid_username');
      form.elements.username.focus();
      return;
    }
    const passwordLength = values.password.length;
    if (passwordLength < 8 || passwordLength > 128) {
      setError('invalid_password');
      form.elements.password.focus();
      return;
    }
    if (mode==='code' && !/^[a-fA-F0-9]{12}$/.test(values.code.replace(/[\s-]+/g,''))) {
      setError('invalid_code');
      form.elements.code.focus();
      return;
    }
    working = true;
    const submit = form.querySelector('button[type="submit"]');
    const oldLabel = submit.textContent;
    submit.disabled = true;
    submit.textContent = t('wait');
    form.setAttribute('aria-busy','true');
    try {
      const result = await authRequest(mode==='code'?'register-code':mode,values);
      if (!validView()) return;
      session = {...session,user:result.user};
      oauthNotice = null;
      render();
      view.querySelector('.auth-profile h2')?.focus();
    } catch (error) {
      if (validView()) setError(error.message);
    } finally {
      working = false;
      submit.disabled = false;
      submit.textContent = oldLabel;
      form.removeAttribute('aria-busy');
    }
  });
  await load();
}
