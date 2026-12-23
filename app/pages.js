/* =========================================================
   PITWALL app: one screen at a time.
   The website's Learn page and Drive setup are long scrolling pages. In the app this file sorts
   their content into screens with Back and Next buttons, and shrinks a screen that would not fit,
   so nothing scrolls. It runs after the page's own scripts and only moves elements they made.
   tools/build-app.mjs adds it; the website never loads it.
   ========================================================= */
(() => {
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const make = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
const DRIVE = document.body.classList.contains('page-drive');
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };

/* ---------- lists too long for one screen: show a few at a time ---------- */
function deck(list, per) {
  const items = () => [...list.children].filter(e => !e.classList.contains('note'));
  const d = {
    at: 0,
    count: () => Math.max(1, Math.ceil(items().length / per)),
    show(n) { d.at = Math.max(0, Math.min(n, d.count() - 1)); items().forEach((e, i) => e.classList.toggle('off', Math.floor(i / per) !== d.at)); }
  };
  new MutationObserver(() => { d.show(Math.min(d.at, d.count() - 1)); paint(); }).observe(list, { childList: true });
  return d;
}

/* ---------- the screens ----------
   [chapter, class, elements in order, deck] */
const heads = id => $$(`#${id} > .sec-head, #${id} > .sub-head`);
const notes = s => $$(s);
let plan;
if (DRIVE) {
  const h4 = $$('.ds-panel h4'), opts = $('.ds-opts'), more = make('div', 'ds-opts');
  ['cam', 'aids', 'ghost', 'gfx', 'steer', 'vibe'].forEach(k => { const o = $(`[data-opt="${k}"]`, opts); if (o) more.append(o.parentElement); });
  h4.concat($('.drive-chal h4')).forEach(h => { const n = $('span', h); if (n) n.remove(); });
  const h = t => make('h4', '', t);
  plan = [
    ['Circuit', 'p-circuit', [h4[0], $('#dsTracks')]],
    ['Car', 'p-cars', [h4[1], $('#dsCars')]],
    ['Race', 'p-race', [h4[2], opts, $('#dsModeNote')]],
    ['Options', 'p-more', [h('Options'), more]],
    ['Ready', 'p-ready', [$('.ds-preview')]],
    ['Challenges', 'p-chal', [$('.drive-chal h4'), $('#dsChallenges')], () => deck($('#dsChallenges'), 3)]
  ];
} else {
  const [bHead, bWeek, bPts, bFlags] = heads('basics'), [cHead, cPu] = heads('car'), [tHead, tCmp] = heads('teams'), [hHead, hClub] = heads('history');
  const both = (...e) => { const d = make('div', 'pair'); d.append(...e); return d; };
  plan = [
    ['basics', 'p-basics', [bHead, $('#basics .cards-3')]],
    ['basics', 'p-week', [bWeek, $('.weekend')]],
    ['basics', 'p-points', [bPts, $('#points'), ...notes('#basics > .note')]],
    ['basics', 'p-flags', [bFlags, $('#flags')], () => deck($('#flags'), 6)],
    ['car', 'p-car', [cHead, $('.spec-strip')]],
    ['car', 'p-parts', [$('.anatomy')]],
    ['car', 'p-pu', [cPu, $('.pu')]],
    ['tyres', 'p-tyres', [heads('tyres')[0], $('.tyre-lab')]],
    ['teams', 'p-teams', [tHead, $('#teamsGrid')]],
    ['teams', 'p-compare', [tCmp, $('#compare')]],
    ['tracks', 'p-tracks', [heads('tracks')[0], $('#trackList')]],
    ['tracks', 'p-track', [$('.track-view')]],
    ['strategy', 'p-tips', [heads('strategy')[0], $('.strat-tips')]],
    ['strategy', 'p-strat', [$('.strat')]],
    ['reaction', 'p-react', [heads('reaction')[0], $('#react')]],
    ['history', 'p-time', [hHead, $('#timeline')], () => deck($('#tlTrack'), 4)],
    ['history', 'p-club', [hClub, $('#legends')]],
    ['glossary', 'p-words', [both(heads('glossary')[0], $('.gl-search')), $('#glossaryList')], () => deck($('#glossaryList'), 6)],
    ['quiz', 'p-quiz', [heads('quiz')[0], $('#quizBox')]],
    ['drive', 'p-drive', [heads('drive')[0], $('.drive-launch')]]
  ];
}
const main = $('main');
const steps = plan.map(([chapter, cls, els, mk]) => {
  const sec = DRIVE ? $('#drive') : document.getElementById(chapter);
  const el = make('div', `pg ${cls}`), box = make('div', 'pg-box'), inner = make('div', 'pg-in');
  inner.append(...els.filter(Boolean)); box.append(inner); el.append(box); sec.append(el);
  return { chapter, sec, el, box, inner, deck: mk ? mk() : null };
});
const chapters = [...new Set(steps.map(s => s.chapter))];
const label = c => DRIVE ? c : document.getElementById(c).dataset.label;

/* ---------- shrink to fit ---------- */
let zoom = 1;
function fit(fresh) {
  const { el, box, inner } = steps[at];
  const cs = getComputedStyle(el), room = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  if (room <= 0) return;
  const over = () => box.offsetHeight > room + 1 || box.scrollWidth > box.clientWidth + 1;
  if (fresh) { zoom = innerHeight > 560 ? Math.min(1.7, innerHeight / 430) : 1; inner.style.zoom = zoom; }
  for (let k = 0; k < 40 && zoom > .5 && over(); k++) { zoom -= .03; inner.style.zoom = zoom; }
}
let queued = 0;
const refit = fresh => { cancelAnimationFrame(queued); queued = requestAnimationFrame(() => { const was = zoom; fit(fresh); fitCard(); if (zoom !== was) dispatchEvent(new Event('resize')); }); };

/* a team's window */
const card = $('#teamModalCard'), modal = $('#teamModal');
function fitCard() {
  if (!modal || !modal.classList.contains('open')) return;
  let z = 1; card.style.zoom = z;
  while (z > .5 && card.getBoundingClientRect().height > innerHeight - 16) { z -= .04; card.style.zoom = z; }
}
if (modal) new MutationObserver(() => refit(false)).observe(modal, { attributes: true, attributeFilter: ['class'] });

/* ---------- the bar at the bottom ---------- */
const bar = make('div', 'ab', `
  <a class="ab-b" href="home.html" aria-label="Main screen"><svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5M6 10v9.5h12V10"/></svg></a>
  ${DRIVE ? `<div class="ab-tabs" role="tablist">${chapters.map((c, i) => `<button role="tab" data-c="${i}">${c}</button>`).join('')}</div>`
    : '<button class="ab-ch" aria-haspopup="dialog"><b></b><span class="ab-dots"></span></button>'}
  <button class="ab-back">‹<span>Back</span></button>
  <button class="ab-next">Next ›</button>
  ${DRIVE ? '<button class="ab-go">Lights out</button>' : ''}`);
document.body.append(bar);
let menu = null;
if (!DRIVE) {
  $('.ab-ch', bar).before($('#soundBtn'));
  menu = make('div', 'ab-menu', `<div>${chapters.map((c, i) => `<button data-c="${i}"><i>${String(i + 1).padStart(2, '0')}</i>${label(c)}</button>`).join('')}</div>`);
  document.body.append(menu);
  $('.ab-ch', bar).addEventListener('click', () => { paint(); menu.classList.toggle('open'); });
  menu.addEventListener('click', e => { const b = e.target.closest('[data-c]'); menu.classList.remove('open'); if (b) go(first(chapters[+b.dataset.c])); });
} else {
  $('.ab-tabs', bar).addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) go(+b.dataset.c); });
  $('.ab-go', bar).addEventListener('click', () => $('#dsStart').click());
}
$('.ab-next', bar).addEventListener('click', () => next(1));
$('.ab-back', bar).addEventListener('click', () => next(-1));

/* ---------- moving between screens ---------- */
let at = 0;
const first = c => steps.findIndex(s => s.chapter === c);
const size = s => s.deck ? s.deck.count() : 1;
function next(d) {
  const s = steps[at];
  if (s.deck && s.deck.at + d >= 0 && s.deck.at + d < s.deck.count()) { s.deck.show(s.deck.at + d); paint(); fit(true); return; }
  if (at + d < 0 || (DRIVE && at + d >= steps.length)) return;
  if (at + d >= steps.length) { location.href = 'drive.html'; return; }
  go(at + d, d < 0);
}
function go(n, fromEnd) {
  at = n;
  const s = steps[n];
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  steps.forEach((o, i) => o.el.classList.toggle('on', i === n));
  $$('main > section').forEach(x => x.classList.toggle('on', x === s.sec));
  // the last screen of a chapter is where the page's own "chapter done" marker counts
  s.sec.classList.toggle('last', !steps[n + 1] || steps[n + 1].sec !== s.sec);
  if (s.deck) s.deck.show(fromEnd ? s.deck.count() - 1 : 0);
  if (!DRIVE) store('pw-learn-at', `${s.chapter}/${n - first(s.chapter)}`);
  paint(); fit(true);
  dispatchEvent(new Event('resize'));             // charts measure themselves once they are on screen
}
function paint() {
  const s = steps[at];
  $('.ab-back', bar).disabled = at === 0 && !(s.deck && s.deck.at > 0);
  if (DRIVE) {
    $$('.ab-tabs button', bar).forEach((b, i) => { b.classList.toggle('on', i === at); b.setAttribute('aria-selected', i === at); });
    $('.ab-next', bar).disabled = at === steps.length - 1 && s.deck.at === s.deck.count() - 1;
    return;
  }
  const own = steps.filter(o => o.chapter === s.chapter), total = own.reduce((a, o) => a + size(o), 0);
  const here = own.slice(0, own.indexOf(s)).reduce((a, o) => a + size(o), 0) + (s.deck ? s.deck.at : 0);
  $('.ab-ch b', bar).textContent = label(s.chapter);
  $('.ab-ch', bar).setAttribute('aria-label', `${label(s.chapter)}, screen ${here + 1} of ${total}. All chapters`);
  $('.ab-dots', bar).innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i === here ? 'on' : ''}"></i>`).join('');
  $('.ab-next', bar).textContent = at === steps.length - 1 ? 'Drive ›' : 'Next ›';
  let done = []; try { done = JSON.parse(store('pw-progress')).done; } catch (e) { /* nothing done yet */ }
  $$('[data-c]', menu).forEach((b, i) => { b.classList.toggle('on', chapters[i] === s.chapter); b.classList.toggle('done', done.includes(chapters[i])); });
}

/* ---------- page-specific touches ---------- */
if (!DRIVE) {
  // picking a circuit opens it; the arrows step through the calendar
  $$('.tl-btn').forEach(b => b.addEventListener('click', () => { if (steps[at].el.classList.contains('p-tracks')) go(at + 1); }));
  const arrows = make('div', 'tv-step', '<button aria-label="Previous circuit">‹</button><button aria-label="Next circuit">›</button>');
  $('.tv-head').append(arrows);
  $$('button', arrows).forEach((b, i) => b.addEventListener('click', () => { const l = $$('.tl-btn'), n = l.findIndex(x => x.classList.contains('active')); l[(n + (i ? 1 : -1) + l.length) % l.length].click(); }));
  if (!$('.tl-btn.active')) $('.tl-btn').click();
  $('.p-flags .sub-head p').textContent = 'Marshals talk to drivers with flags.';
  $('#teams .sec-head p').textContent = '11 teams, 22 drivers. Tap a team to open its garage.';
  $('#history .sec-head p').textContent = 'The moments that shaped the sport.';
  // links inside the page
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    e.preventDefault(); const n = first(a.getAttribute('href').slice(1)); go(n < 0 ? 0 : n);
  });
}
// something on the screen changed size (an answer, a result, another car part): make sure it still fits
steps.forEach((s, i) => new MutationObserver(() => { if (i === at) refit(false); }).observe(s.inner, { childList: true, subtree: true }));
addEventListener('resize', e => { if (e.isTrusted) refit(true); });
if (document.fonts) document.fonts.ready.then(() => refit(true));
window.pwBack = () => {
  const open = [modal, menu, $('#keysModal')].find(m => m && m.classList.contains('open')); if (!open) return false;
  if (open === modal) $('.mc-close', card).click(); else open.classList.remove('open');
  return true;
};

/* ---------- where to start ---------- */
let start = 0;
if (!DRIVE) {
  const c = decodeURIComponent(location.hash.slice(1)), [was, n] = (store('pw-learn-at') || '').split('/');
  start = Math.max(0, first(c));
  if (/resume/.test(location.search) && was === c && steps[start + +n] && steps[start + +n].chapter === c) start += +n;
} else if (/[?&]track=/.test(location.search)) start = 4;      // "Drive this track": the circuit is already chosen
go(start);
document.documentElement.classList.add('paged');
})();
