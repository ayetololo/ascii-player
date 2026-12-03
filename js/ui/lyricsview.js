// Lyrics panel over the art: highlights the current line, tap a line to jump.
import { activeLine } from '../lrc.js';

export function createLyricsView({ player, load }) {
  const panel = document.getElementById('lyrics'), body = document.getElementById('lyricsBody'), btn = document.getElementById('openLyrics');
  let lines = [], synced = false, active = -2, shownFor = null, ticket = 0;

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const message = text => { lines = []; synced = false; body.innerHTML = `<p class="none">${esc(text)}</p>`; };

  async function show(song) {
    const my = ++ticket;
    shownFor = song ? song.id : null; active = -2;
    if (!song) return message('Nothing is playing');
    message('…');
    const res = await load(song);
    if (my !== ticket) return;
    if (!res.parsed.lines.length) return message('No lyrics found');
    lines = res.parsed.lines; synced = res.parsed.synced;
    body.innerHTML = lines.map((l, i) => synced
      ? `<button type="button" class="line" data-i="${i}">${esc(l.text) || '·'}</button>`
      : `<span class="line plain">${esc(l.text)}</span>`).join('');
    body.scrollTop = 0;
    update(player.state().pos);
  }
  function update(pos) {
    if (panel.hidden || !synced) return;
    const i = activeLine(lines, pos);
    if (i === active) return;
    active = i;
    body.querySelectorAll('.line.active').forEach(el => el.classList.remove('active'));
    const el = body.querySelector(`.line[data-i="${i}"]`);
    if (el) { el.classList.add('active'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
  body.addEventListener('click', e => { const b = e.target.closest('.line[data-i]'); if (b) player.seek(lines[Number(b.dataset.i)].t); });
  player.on('time', ({ pos }) => update(pos));
  player.on('track', song => { if (!panel.hidden && (song ? song.id : null) !== shownFor) show(song); });

  return {
    isOpen: () => !panel.hidden,
    open() { panel.hidden = false; btn.setAttribute('aria-pressed', 'true'); show(player.state().song); },
    close() { panel.hidden = true; btn.setAttribute('aria-pressed', 'false'); ticket++; },
    refresh() { if (!panel.hidden) show(player.state().song); },
  };
}
