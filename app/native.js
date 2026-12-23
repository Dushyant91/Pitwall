/* =========================================================
   PITWALL — phone app layer (Android and iOS only).
   tools/build-app.mjs adds this file to the app's pages; the website never loads it.
   It runs before the game's own scripts.
   ========================================================= */
(() => {
'use strict';
const Cap = window.Capacitor;
if (!Cap || !Cap.isNativePlatform()) return;          // www/ opened in a normal browser
const [App, KeepAwake, Files, Share, Bars] =
  ['App', 'KeepAwake', 'Filesystem', 'Share', 'SystemBars'].map(n => (Cap.Plugins && Cap.Plugins[n]) || Cap.registerPlugin(n));     // SystemBars comes with Capacitor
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

/* ---------- full screen ----------
   The whole app is landscape (set in the Android and iOS projects), so the system bars stay hidden. */
quiet(Bars.hide());

/* ---------- Android Back button ----------
   In a race, going back in history is what the game already listens for: it pauses first, then leaves.
   Elsewhere Back closes an open window, then goes to the main screen, then leaves the app. */
if (Cap.getPlatform() === 'android') App.addListener('backButton', () => {
  if (history.state && history.state.pwGame) history.back();
  else if (window.pwBack && window.pwBack()) return;
  else if (document.getElementById('goLearn')) App.minimizeApp();
  else location.href = 'home.html';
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
