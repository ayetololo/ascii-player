// Art screen chrome: the mode menu and the now-playing line.
import { formatTime } from '../meta.js';

export function createArtUi({ engine, player, onMode }) {
  const $ = id => document.getElementById(id);
  const modeBtn = $('modeBtn'), menu = $('menu'), fill = $('fill'), track = $('track');
  const title = $('npTitle'), time = $('time'), play = $('play');

  menu.innerHTML = engine.modes().map(m => `<button type="button" role="menuitemradio" data-m="${m}">${m.toUpperCase()}</button>`).join('');
  const openMenu = o => { menu.hidden = !o; modeBtn.setAttribute('aria-expanded', String(o)); };
  function setMode(m, save = true) {
    if (!engine.modes().includes(m)) m = engine.modes()[0];
    engine.setMode(m);
    modeBtn.textContent = m.toUpperCase() + ' ▾';
    menu.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.m === m)));
    openMenu(false);
    if (save) onMode(m);
  }
  modeBtn.addEventListener('click', e => { e.stopPropagation(); openMenu(menu.hidden); });
  menu.addEventListener('click', e => { const b = e.target.closest('button[data-m]'); if (b) setMode(b.dataset.m); });
  document.addEventListener('click', e => { if (!menu.contains(e.target)) openMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') openMenu(false); });

  player.on('track', song => {
    title.querySelector('b').textContent = song ? song.title : '';
    title.querySelector('span').textContent = song ? ' — ' + song.artist : '';
    document.title = song ? `${song.title} — ASCII Player` : 'ASCII Player';
  });
  player.on('time', ({ pos, dur }) => {
    const pct = dur > 0 ? Math.min(100, pos / dur * 100) : 0;
    fill.style.width = pct.toFixed(2) + '%';
    track.setAttribute('aria-valuenow', String(Math.round(pct)));
    time.textContent = formatTime(pos) + ' / ' + formatTime(dur);
  });
  player.on('playing', on => {
    play.textContent = on ? '▮▮' : '▶';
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
  return { setMode };
}
