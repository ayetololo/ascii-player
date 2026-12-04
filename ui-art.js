// Art screen chrome: the mode menu and the now-playing panel.
import { formatTime } from './meta.js';
import { ICON } from './ui-icons.js';

export function createArtUi({ engine, player, onMode, onLike }) {
  const $ = id => document.getElementById(id);
  const modeBtn = $('modeBtn'), menu = $('menu'), fill = $('fill'), track = $('track');
  const title = $('npTitle'), link = $('npLink'), tPos = $('tPos'), tDur = $('tDur'), play = $('play'), like = $('npLike');

  $('prev').innerHTML = ICON.prev; $('next').innerHTML = ICON.next; play.innerHTML = ICON.play; like.innerHTML = ICON.heart;
  like.disabled = true;
  like.addEventListener('click', () => onLike());
  play.addEventListener('click', () => { play.classList.remove('ping'); void play.offsetWidth; play.classList.add('ping'); try { navigator.vibrate && navigator.vibrate(8); } catch { /* no buzz here */ } });

  menu.innerHTML = engine.modes().map(m => `<button type="button" role="menuitemradio" data-m="${m}">${engine.label(m)}</button>`).join('');
  const openMenu = o => { menu.hidden = !o; modeBtn.setAttribute('aria-expanded', String(o)); };
  function setMode(m, save = true) {
    if (!engine.modes().includes(m)) m = engine.modes()[0];
    engine.setMode(m);
    modeBtn.textContent = engine.label(m) + ' ▾';
    menu.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.m === m)));
    openMenu(false);
    if (save) onMode(m);
  }
  modeBtn.addEventListener('click', e => { e.stopPropagation(); openMenu(menu.hidden); });
  menu.addEventListener('click', e => { const b = e.target.closest('button[data-m]'); if (b) setMode(b.dataset.m); });
  document.addEventListener('click', e => { if (!menu.contains(e.target)) openMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') openMenu(false); });

  // A new title types itself in from scrambled characters.
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let scrambleJob = 0;
  function scramble(el, text) {
    const my = ++scrambleJob, noise = '01<>/\\[]{}#*+=-', start = performance.now(), dur = Math.min(520, 180 + text.length * 14);
    el.setAttribute('aria-label', text);
    if (calm || el.textContent === text) { el.textContent = text; return; }
    (function step() {
      if (my !== scrambleJob) return;
      const done = Math.floor(Math.min(1, (performance.now() - start) / dur) * text.length);
      if (done >= text.length) { el.textContent = text; return; }
      let out = text.slice(0, done);
      for (let i = done; i < text.length; i++) out += text[i] === ' ' ? ' ' : noise[(Math.random() * noise.length) | 0];
      el.textContent = out;
      requestAnimationFrame(step);
    })();
  }
  function showSong(song) {
    scramble(title.querySelector('b'), song ? song.title : 'Nothing playing');
    title.querySelector('span').textContent = song ? song.artist : '';
    document.title = song ? `${song.title} — ASCII Player` : 'ASCII Player';
    like.disabled = !song || !!song.spotify;
    link.hidden = !(song && song.spotify && song.url); if (!link.hidden) link.href = song.url;
  }
  showSong(null);
  player.on('track', showSong);
  player.on('time', ({ pos, dur }) => {
    const pct = dur > 0 ? Math.min(100, pos / dur * 100) : 0;
    fill.style.width = pct.toFixed(2) + '%';
    track.setAttribute('aria-valuenow', String(Math.round(pct)));
    tPos.textContent = formatTime(pos); tDur.textContent = formatTime(dur);
  });
  player.on('playing', on => {
    play.innerHTML = on ? ICON.pause : ICON.play;
    document.body.classList.toggle('playing', !!on);
    play.setAttribute('aria-label', on ? 'Pause' : 'Play');
    engine.setEnergy(on ? 1 : 0.1);
  });

  const seekTo = clientX => {
    const r = track.getBoundingClientRect(), { dur } = player.state();
    if (dur > 0 && r.width) player.seek(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * dur);
  };
  track.addEventListener('pointerdown', e => { track.setPointerCapture(e.pointerId); seekTo(e.clientX); });
  track.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') { if (track.hasPointerCapture(e.pointerId)) seekTo(e.clientX); } });
  track.addEventListener('keydown', e => {
    const { pos } = player.state();
    if (e.key === 'ArrowRight') player.seek(pos + 5); else if (e.key === 'ArrowLeft') player.seek(pos - 5);
  });
  return {
    setMode,
    setLiked(on, pop = false) {
      like.innerHTML = on ? ICON.heartOn : ICON.heart; like.setAttribute('aria-pressed', String(!!on));
      like.classList.remove('pop'); if (on && pop) { void like.offsetWidth; like.classList.add('pop'); }
    },
  };
}
