// What the page does for the game on a phone: full screen whenever it is in landscape, and the help
// for the iPhone, which only allows it from an icon of its home screen. It is done here and not in Godot because
// the browser only grants it within the touch or the turn itself. Tests:
// tools/godot/tests/page.test.mjs.
window.carlPage = (function () {
  'use strict';
  const HINT = 'carl-iphone-hint', doc = window.document, root = doc.documentElement, turn = window.screen.orientation;
  const request = root.requestFullscreen || root.webkitRequestFullscreen, exit = doc.exitFullscreen || doc.webkitExitFullscreen;
  const matches = (query) => window.matchMedia(query).matches;
  const SETTLED = 900, LOST = 20; // ms until iOS stops changing the size; px of the short side that are too many to lose
  let isAsking = false, isHintSeen = false, isGapClosed = false, gapTimer = 0;

  /** Phone or tablet: driven with the finger. A touch laptop has a mouse. */
  const isHandheld = () => window.navigator.maxTouchPoints > 0 && matches('(pointer: coarse)');
  const isLandscape = () => (turn && turn.type ? turn.type.startsWith('landscape') : matches('(orientation: landscape)'));
  const isInstalled = () => window.navigator.standalone === true || matches('(display-mode: standalone)') || matches('(display-mode: fullscreen)');
  const element = () => doc.fullscreenElement || doc.webkitFullscreenElement;

  /** The old names return no promise, and a refusal can be an error. */
  function attempt(action) {
    try { return Promise.resolve(action()).then(() => true, () => false); } catch { return Promise.resolve(false); }
  }

  function enter() {
    if (isAsking || !request || !isHandheld() || !isLandscape() || element() || isInstalled()) return;
    isAsking = true;
    attempt(() => request.call(root, { navigationUI: 'hide' })).then((entered) => {
      isAsking = false;
      if (!entered) return; // it will be asked for again at the next touch
      // Locked in landscape, turning the phone no longer turns the game. If it cannot be locked, in
      // portrait it leaves.
      attempt(() => { if (!turn || !turn.lock) throw new Error('no lock'); return turn.lock('landscape'); }).then(leaveIfPortrait);
    });
  }

  function leaveIfPortrait() {
    if (isHandheld() && element() && !isLandscape()) attempt(() => exit.call(doc));
  }

  // When the last finger is lifted: changing size with another one down would move the joystick.
  // The event is not stopped: the touch reaches the game too.
  window.addEventListener('touchend', (event) => { if (event.touches.length === 0) enter(); }, { capture: true, passive: true });
  const onTurn = () => { if (isLandscape()) enter(); else leaveIfPortrait(); };
  if (turn && turn.addEventListener) turn.addEventListener('change', onTurn);
  else window.addEventListener('orientationchange', onTurn);

  const isIphone = () => /iPhone|iPod/.test(window.navigator.userAgent);
  /** An iPhone in the browser: Apple only gives the whole screen to what is opened from an icon. */
  const needsIcon = () => isIphone() && !isInstalled() && (!request || doc.fullscreenEnabled === false);

  /** Has it not been told yet, stopping before the game? */
  function needsHint() {
    if (!needsIcon() || isHintSeen) return false;
    try { return window.localStorage.getItem(HINT) === null; } catch { return true; }
  }
  function hintSeen() {
    isHintSeen = true;
    try { window.localStorage.setItem(HINT, '1'); } catch { /* with the storage blocked, until the next visit */ }
  }

  /** Opened from its icon in landscape, iOS may lay the page out as if the status bar of portrait were
      there (WebKit bugs 336512 and 298405). The page cannot paint that band: turning the phone gives it back. */
  const hasGap = () => isIphone() && isInstalled() && isLandscape() && Math.min(window.screen.width, window.screen.height) - window.innerHeight > LOST;

  /** `show`: called with whether the band is there, once the size has settled. Closed, it does not come back. */
  function watchGap(show) {
    const look = () => {
      window.clearTimeout(gapTimer);
      if (!hasGap()) show(false);
      gapTimer = window.setTimeout(() => show(hasGap() && !isGapClosed), SETTLED);
    };
    for (const type of ['resize', 'orientationchange', 'pageshow']) window.addEventListener(type, look);
    doc.addEventListener('visibilitychange', look);
    look();
  }
  function closeGap() { isGapClosed = true; }

  /** What the notch and the system bar cover, in pixels of the page: "left top right bottom". */
  function insets() {
    const style = window.getComputedStyle(doc.getElementById('safe-area'));
    return ['Left', 'Top', 'Right', 'Bottom'].map((side) => parseFloat(style['padding' + side]) || 0).join(' ');
  }
  /** The texts of the page, with the Spanish one as the key, like those of the game (godot/i18n). */
  const WORDS = {
    en: {
      'Carl el Mazmorrero': 'Dungeon Crawler Carl',
      'Juego de fans no oficial': 'Unofficial fan game',
      'Tu navegador no admite el elemento canvas.': 'Your browser does not support the canvas element.',
      'Carga del juego': 'Loading progress',
      'Cargando la mazmorra…': 'Loading the dungeon…',
      'Preparando la mazmorra…': 'Preparing the dungeon…',
      'Para jugar a pantalla completa en el iPhone, toca Compartir (puede estar en el menú ···), elige «Añadir a pantalla de inicio» y abre el juego desde su icono. Lo tienes también en Opciones.':
        'To play in full screen on the iPhone, tap Share (it may be in the ··· menu), choose “Add to Home Screen” and open the game from its icon. This is also in Options.',
      'Jugar': 'Play',
      'Créditos': 'Credits',
      'iOS ha dejado una franja sin usar. Pon el iPhone en vertical y vuelve a girarlo.': 'iOS has left a strip unused. Hold the iPhone upright and turn it again.',
      'Cerrar': 'Close',
      'Este navegador no puede con el juego. Le falta: ': 'This browser cannot run the game. It is missing: ',
      'No se ha podido cargar el juego. Recarga la página para volver a intentarlo.': 'The game could not be loaded. Reload the page to try again.',
    },
  };
  /** The one chosen in the options of the game or, if none, that of the browser; Spanish, if there is no other. */
  function language() {
    let chosen = '';
    try { chosen = JSON.parse(window.localStorage.getItem('dcc-godot-options-v1')).language; } catch { /* nothing kept, or not readable */ }
    const known = (code) => code === 'es' || Object.hasOwn(WORDS, code);
    return [chosen, String(window.navigator.language || '').slice(0, 2).toLowerCase()].find(known) || 'es';
  }
  const words = (text) => (WORDS[language()] || {})[text] || text;
  /** Writes the page in that language: what carries `data-words`, the title, and the manifest of the icon. */
  function translate() {
    root.lang = language();
    showCredits(true);
    if (root.lang === 'es') return;
    doc.title = words(doc.title);
    for (const part of doc.querySelectorAll('[data-words]')) {
      part.textContent = words(part.textContent);
      if (part.ariaLabel) part.ariaLabel = words(part.ariaLabel);
    }
    doc.querySelector('link[rel="manifest"]').href = `manifest.${root.lang}.webmanifest`;
  }
  /** The link to the authors: while it loads and, from then on, when the game says that its title is there. */
  function showCredits(isShown) {
    const link = doc.getElementById('credits');
    link.hidden = !isShown;
    link.textContent = words('Créditos'); // the language may have been changed in the options
    link.href = `credits.html${language() === 'es' ? '' : `#${language()}`}`;
  }
  const LONGEST = 90000; // ms a file may take
  /** Brings a file for the game: `done` gets its content, or null if it has not come. */
  function bring(url, done) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), LONGEST);
    window.fetch(url, { signal: stop.signal }).then((answer) => (answer.ok ? answer.arrayBuffer() : null)).catch(() => null)
      .then((content) => { clearTimeout(timer); done(content); });
  }

  return { showCredits, bring, isHandheld, language, words, translate, needsIcon, needsHint, hintSeen, watchGap, closeGap, insets };
}());
