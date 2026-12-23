/* =========================================================
   PITWALL — phone app layer (Android and iOS only).
   tools/build-app.mjs adds this file to the app's pages; the website never loads it.
   It runs before the game's own scripts.
   ========================================================= */
(() => {
'use strict';
const Cap = window.Capacitor;
if (!Cap || !Cap.isNativePlatform()) return;          // www/ opened in a normal browser
const [App, Orientation, KeepAwake, Files, Share, Bars] =
  ['App', 'ScreenOrientation', 'KeepAwake', 'Filesystem', 'Share', 'SystemBars'].map(n => (Cap.Plugins && Cap.Plugins[n]) || Cap.registerPlugin(n));     // SystemBars comes with Capacitor
const quiet = p => p.catch(e => console.warn('Phone feature unavailable:', e && e.message));
document.documentElement.classList.add('native');

/* ---------- keep the screen on ----------
   The game asks for a wake lock while driving and drops it when paused. Phone web views may
   not have one, so the same calls go to the phone itself. */
Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: {
  async request() {
    await KeepAwake.keepAwake();
    return { release: () => KeepAwake.allowSleep(), addEventListener() {} };
  }
} });

/* ---------- landscape and no system bars while the game is open ---------- */
const overlay = document.getElementById('game');
if (overlay) {
  let open = false;
  new MutationObserver(() => {
    const now = overlay.classList.contains('open');
    if (now === open) return;
    open = now;
    quiet(open ? Orientation.lock({ orientation: 'landscape' }) : Orientation.unlock());
    quiet(open ? Bars.hide() : Bars.show());
  }).observe(overlay, { attributes: true, attributeFilter: ['class'] });
}

/* ---------- Android Back button ----------
   Going back in history is what the game already listens for: it pauses first, then leaves.
   On the first page, Back puts the app in the background. */
if (Cap.getPlatform() === 'android') App.addListener('backButton', ({ canGoBack }) => {
  if (canGoBack || (history.state && history.state.pwGame)) history.back(); else App.minimizeApp();
});

/* ---------- Save photo ----------
   Web views ignore download links, so the picture goes to the phone's share sheet. */
const click = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function () {
  if (!this.download || !this.href.startsWith('data:')) return click.call(this);
  quiet(Files.writeFile({ path: this.download, data: this.href.split(',')[1], directory: 'CACHE' })
    .then(({ uri }) => Share.share({ files: [uri] })));
};
})();
