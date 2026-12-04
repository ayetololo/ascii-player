// The SPOTIFY section of the library: search, then songs, artists and albums.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createSpotifyView({ spotify, box, currentId, onPlay }) {
  let q = '', found = null, view = null, busy = false, error = '', ticket = 0, timer = 0;   // view: { kind, name, tracks?, albums? }

  const hint = t => `<p class="hint">${esc(t)}</p>`;
  const head = t => `<h3 class="sec">${t}</h3>`;
  // Covers are shown exactly as Spotify sends them.
  const pic = url => (url ? `<img class="th" src="${esc(url)}" alt="" loading="lazy">` : '');
  const time = s => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');
  const row = (t, i) => `<div class="row${currentId() === t.id ? ' current' : ''}" style="--i:${Math.min(i, 14)}"><button type="button" class="rowmain" data-play="${i}">${pic(t.thumb)}<span class="tx"><span class="t">${esc(t.title)}</span><span class="s">${esc(t.artist)}</span></span><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span><span class="d">${time(t.duration)}</span></button></div>`;
  const group = (attr, id, name, sub, thumb) => `<button type="button" class="group" data-${attr}="${esc(id)}" data-name="${esc(name)}"><span class="rowmain">${pic(thumb)}<span class="tx"><span class="t">${esc(name)}</span></span></span><span class="n">${esc(sub)}</span></button>`;
  const albums = list => list.map(a => group('album', a.id, a.name, a.artist, a.thumb)).join('');

  function render() {
    let html;
    if (error) html = hint(error);
    else if (busy) html = hint('Searching Spotify…');
    else if (view) {
      html = `<div class="crumb"><button type="button" data-back>&lt; RESULTS</button><span class="name">${esc(view.name)}</span></div>`
        + (view.tracks ? (view.tracks.length ? view.tracks.map(row).join('') : hint('Nothing in here.')) : (view.albums.length ? albums(view.albums) : hint('No albums found.')));
    } else if (!found) html = hint('Search Spotify for songs, artists and albums. Plays online only.');
    else if (!found.tracks.length && !found.artists.length && !found.albums.length) html = hint('Spotify found nothing for that.');
    else html = (found.tracks.length ? head('SONGS') + found.tracks.map(row).join('') : '')
      + (found.artists.length ? head('ARTISTS') + found.artists.map(a => group('artist', a.id, a.name, '')).join('') : '')
      + (found.albums.length ? head('ALBUMS') + albums(found.albums) : '');
    box.innerHTML = html;
  }
  async function run(job) {
    const my = ++ticket;
    busy = true; error = ''; render();
    try { const r = await job(); if (my === ticket) { busy = false; r(); } }
    catch (e) { if (my === ticket) { busy = false; error = navigator.onLine ? 'Spotify: ' + e.message : 'No internet. Spotify only works online.'; } }
    if (my === ticket) render();
  }
  box.addEventListener('click', e => {
    if (e.target.closest('[data-back]')) { ticket++; busy = false; error = ''; view = null; return render(); }
    const play = e.target.closest('[data-play]');
    if (play) return onPlay(view && view.tracks ? view.tracks : found.tracks, Number(play.dataset.play));
    const al = e.target.closest('[data-album]');
    if (al) return run(async () => { const tracks = await spotify.albumTracks(al.dataset.album); return () => { view = { name: al.dataset.name, tracks }; }; });
    const ar = e.target.closest('[data-artist]');
    if (ar) return run(async () => { const list = await spotify.artistAlbums(ar.dataset.artist); return () => { view = { name: ar.dataset.name, albums: list }; }; });
  });

  return {
    render,
    // Called on every keystroke; waits for a pause in typing before asking Spotify.
    query(text) {
      text = text.trim();
      if (text === q) return render();
      q = text; view = null; clearTimeout(timer);
      if (!q) { ticket++; busy = false; error = ''; found = null; return render(); }
      timer = setTimeout(() => run(async () => { const r = await spotify.search(q); return () => { found = r; }; }), 350);
    },
  };
}
