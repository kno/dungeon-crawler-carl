// What the page does for the game on a phone: full screen whenever it is in landscape, and the
// one-time help for the iPhone, which does not allow it. It is done here and not in Godot because
// the browser only grants it within the touch or the turn itself. Tests:
// tools/godot/tests/page.test.mjs.
window.carlPage = (function () {
  'use strict';
  const HINT = 'carl-iphone-hint', doc = window.document, root = doc.documentElement, turn = window.screen.orientation;
  const request = root.requestFullscreen || root.webkitRequestFullscreen, exit = doc.exitFullscreen || doc.webkitExitFullscreen;
  const matches = (query) => window.matchMedia(query).matches;
  let isAsking = false, isHintSeen = false;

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

  /** Is it an iPhone without full screen that has not been told yet? */
  function needsHint() {
    if (request || isInstalled() || !/iPhone|iPod/.test(window.navigator.userAgent) || isHintSeen) return false;
    try { return window.localStorage.getItem(HINT) === null; } catch { return true; }
  }
  function hintSeen() {
    isHintSeen = true;
    try { window.localStorage.setItem(HINT, '1'); } catch { /* with the storage blocked, until the next visit */ }
  }

  /** What the notch and the system bar cover, in pixels of the page: "left top right bottom". */
  function insets() {
    const style = window.getComputedStyle(doc.getElementById('safe-area'));
    return ['Left', 'Top', 'Right', 'Bottom'].map((side) => parseFloat(style['padding' + side]) || 0).join(' ');
  }
  return { isHandheld, needsHint, hintSeen, insets };
}());
