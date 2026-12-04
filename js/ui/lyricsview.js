// Lyrics panel over the art: highlights the current line, tap a line to jump.
import { activeLine } from '../lrc.js';

export function createLyricsView({ player, load }) {
  const panel = document.getElementById('lyrics'), body = document.getElementById('lyricsBody'), btn = document.getElementById('openLyrics');
  let lines = [], synced = false, active = -2, shownFor = null, ticket = 0;

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const message = (text, extra = '') => { lines = []; synced = false; body.innerHTML = `<p class="none">${esc(text)}</p>${extra}`; };

  async function show(song, again = false) {
    const my = ++ticket;
    shownFor = song ? song.id : null; active = -2;
    if (!song) return message('Nothing is playing');
    message('Looking…');
    const res = await load(song, again);
    if (my !== ticket) return;
    if (!res.parsed.lines.length) {
      const why = res.why === 'off' ? 'Automatic lyrics are switched off in LIBRARY → SETTINGS.'
        : res.why === 'offline' ? 'No internet right now. Lyrics are fetched once and then kept on this device.'
        : `Searched for "${song.title}" by ${song.artist}. If that name is wrong, fix it in LIBRARY → ··· → EDIT NAME.`;
      return message('No lyrics found', `<p class="why">${esc(why)}</p>` + (res.why === 'off' ? '' : '<button type="button" class="retry">SEARCH AGAIN</button>'));
    }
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
    // Scroll only the lyrics box itself. (scrollIntoView can also push the whole screen up, over the play buttons.)
    if (el) { el.classList.add('active'); body.scrollTo({ top: el.offsetTop - (body.clientHeight - el.offsetHeight) / 2, behavior: 'smooth' }); }
  }
  body.addEventListener('click', e => {
    if (e.target.closest('.retry')) return show(player.state().song, true);
    const b = e.target.closest('.line[data-i]'); if (b) player.seek(lines[Number(b.dataset.i)].t);
  });
  player.on('time', ({ pos }) => update(pos));
  player.on('track', song => { if (!panel.hidden && (song ? song.id : null) !== shownFor) show(song); });

  return {
    isOpen: () => !panel.hidden,
    open() { panel.hidden = false; btn.setAttribute('aria-pressed', 'true'); show(player.state().song); },
    close() { panel.hidden = true; btn.setAttribute('aria-pressed', 'false'); ticket++; },
    refresh() { if (!panel.hidden) show(player.state().song); },
  };
}
