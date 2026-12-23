/* =========================================================
   PITWALL — page chrome for drive.html
   (nav, scroll bar, custom cursor, magnetic buttons, reveals).
   The game itself lives in drive.js.
   ========================================================= */
(() => {
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const lerp = (a, b, t) => a + (b - a) * t;

/* nav + scroll progress */
const nav = $('#nav'), prog = $('#scrollProgress');
let lastY = 0;
addEventListener('scroll', () => {
  const y = scrollY;
  nav.classList.toggle('scrolled', y > 40);
  lastY = y;
  const max = document.documentElement.scrollHeight - innerHeight;
  prog.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
}, { passive: true });
const menuOpen = on => { $('.nav-links').classList.toggle('open', on); $('#burger').setAttribute('aria-expanded', on); };
$('#burger').addEventListener('click', () => menuOpen(!$('.nav-links').classList.contains('open')));
document.addEventListener('pointerdown', e => { if (!e.target.closest('.nav-links, #burger')) menuOpen(false); });

/* reveal on scroll */
const revObs = new IntersectionObserver(entries => entries.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); revObs.unobserve(e.target); }
}), { threshold: .1 });
$$('.reveal').forEach(el => revObs.observe(el));

/* custom cursor + magnetic buttons (mouse only) */
if (matchMedia('(pointer: fine)').matches) {
  const cur = $('#cursor'), dot = $('#cursorDot');
  let cx = 0, cy = 0, tx = 0, ty = 0;
  addEventListener('mousemove', e => {
    tx = e.clientX; ty = e.clientY;
    dot.style.transform = `translate(${tx}px,${ty}px) translate(-50%,-50%)`;
  });
  (function loop() { cx = lerp(cx, tx, .18); cy = lerp(cy, ty, .18); cur.style.transform = `translate(${cx}px,${cy}px) translate(-50%,-50%)`; requestAnimationFrame(loop); })();
  const hov = 'a,button,input';
  document.addEventListener('mouseover', e => { if (e.target.closest(hov)) cur.classList.add('hover'); });
  document.addEventListener('mouseout', e => { if (e.target.closest(hov)) cur.classList.remove('hover'); });
  $$('.magnetic').forEach(b => {
    b.addEventListener('mousemove', e => {
      const r = b.getBoundingClientRect();
      b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .25}px,${(e.clientY - r.top - r.height / 2) * .35}px)`;
    });
    b.addEventListener('mouseleave', () => b.style.transform = '');
  });
}
})();
