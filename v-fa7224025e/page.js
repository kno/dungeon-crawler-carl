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
  return { isHandheld, needsIcon, needsHint, hintSeen, watchGap, closeGap, insets };
}());
