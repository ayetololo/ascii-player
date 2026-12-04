// The SPOTIFY section of the library, browsed like Spotify itself: a home with what
// was played lately, search results (songs, artists, albums) that can be extended,
// and a page for an artist and for an album. Pages stack up; BACK goes one level back.
import { ICON } from './ui-icons.js';
import { PAGE } from './spotify.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const time = s => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');
const step = i => `style="--i:${Math.min(i, 14)}"`;
// Covers and artist pictures are shown exactly as Spotify sends them.
const pic = (url, cls = 'th') => (url ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy">` : `<span class="${cls}"></span>`);
const EQ = '<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>';

// One Spotify song as a row: its picture (or its number, on an album's page), title, artists, length and a heart.
export function trackRow(t, i, { current = false, liked = false, numbered = false } = {}) {
  return `<div class="row${current ? ' current' : ''}" data-sp="${esc(t.id)}" ${step(i)}>`
    + `<button type="button" class="rowmain" data-play="${i}">${numbered ? `<span class="no">${i + 1}</span>` : pic(t.thumb)}<span class="tx"><span class="t">${esc(t.title)}</span><span class="s">${esc(t.artist)}</span></span>${EQ}<span class="d">${time(t.duration)}</span></button>`
    + `<button type="button" data-act="like" aria-pressed="${liked}" aria-label="Like">${liked ? ICON.heartOn : ICON.heart}</button></div>`;
}

export function createSpotifyView({ spotify, box, currentId, likes, recent, onPlay, onLike = () => {}, note = () => {} }) {
  // found: what the search gave, with how far each kind has been fetched. stack: the open pages, the last one is shown.
  let q = '', found = null, foundNo = 0, stack = [], home = [], busy = false, error = '', ticket = 0, timer = 0, drawn = '', loadingMore = '', rootScroll = 0;
  const page = () => stack[stack.length - 1] || null;
  const tracksNow = () => (page() ? page().tracks : q ? (found ? found.tracks : []) : home);
  const why = e => (navigator.onLine === false ? 'No internet. Spotify only works online.' : 'Spotify: ' + ((e && e.message) || 'something went wrong'));

  const hint = t => `<p class="hint">${esc(t)}</p>`;
  const head = t => `<h3 class="sec">${t}</h3>`;
  const rows = (list, numbered) => list.map((t, i) => trackRow(t, i, { current: currentId() === t.id, liked: likes.has(t.id), numbered })).join('');
  const group = (attr, o, sub, right, i) => `<button type="button" class="group pic" data-${attr}="${esc(o.id)}" ${step(i)}><span class="rowmain">${pic(o.thumb)}<span class="tx"><span class="t">${esc(o.name)}</span>${sub ? `<span class="s">${esc(sub)}</span>` : ''}</span></span><span class="n">${esc(right)}</span></button>`;
  const artistRows = (list, sub = '') => list.map((a, i) => group('artist', a, sub, '', i)).join('');
  const albumRows = (list, withArtist) => list.map((a, i) => group('album', a, withArtist ? a.artist : '', a.year, i)).join('');
  const moreBtn = (kind, label) => `<button type="button" class="more" data-more="${kind}"${loadingMore === kind ? ' disabled' : ''}>${loadingMore === kind ? 'LOADING…' : label}</button>`;
  const playBtn = '<button type="button" class="playall" data-playall>' + ICON.play + '<span>PLAY</span></button>';
  const same = (a, b) => String(a).trim().toLowerCase().startsWith(String(b).trim().toLowerCase());

  function pageHtml(p) {
    const back = '<div class="pagebar"><button type="button" data-back>&lt; BACK</button></div>';
    const body = p.error ? hint(p.error) : p.loading ? hint('Loading…') : null;
    if (p.kind === 'album') {
      const by = p.lead ? `<button type="button" data-artist="${esc(p.lead.id)}">${esc(p.artist || p.lead.name)}</button>` : esc(p.artist);
      return back + `<div class="pagehead">${pic(p.cover, 'big')}<div class="tx"><span class="kind">ALBUM</span><b>${esc(p.name)}</b><span class="sub">${by}${p.year ? ' · ' + esc(p.year) : ''}</span>${p.tracks.length ? playBtn : ''}</div></div>`
        + (body ?? (p.tracks.length ? rows(p.tracks, true) : hint('Nothing in here.')));
    }
    return back + `<div class="pagehead">${pic(p.cover, 'big')}<div class="tx"><span class="kind">ARTIST</span><b>${esc(p.name)}</b>${p.tracks.length ? playBtn : ''}</div></div>`
      + (body ?? ((p.tracks.length || p.moreTracks ? head('SONGS') + rows(p.tracks) + (p.moreTracks ? moreBtn('atracks', 'MORE SONGS') : '') : '')
        + (p.albums.length ? head('ALBUMS AND SINGLES') + albumRows(p.albums, false) + (p.moreAlbums ? moreBtn('aalbums', 'MORE ALBUMS') : '') : '')
        + (!p.tracks.length && !p.moreTracks && !p.albums.length ? hint('Nothing found for this artist.') : '')));
  }
  function resultsHtml() {
    const f = found, m = f.more;
    if (!f.tracks.length && !f.artists.length && !f.albums.length) return hint('Spotify found nothing for that.');
    // Typed an artist's name? That artist comes first, as on Spotify.
    const top = f.artists.find(a => same(a.name, f.q)) || null, others = f.artists.filter(a => a !== top);
    return (top ? artistRows([top], 'ARTIST') : '')
      + (f.tracks.length ? head('SONGS') + rows(f.tracks) + (m.tracks ? moreBtn('tracks', 'MORE SONGS') : '') : '')
      + (others.length || m.artists ? head('ARTISTS') + artistRows(others) + (m.artists ? moreBtn('artists', 'MORE ARTISTS') : '') : '')
      + (f.albums.length ? head('ALBUMS') + albumRows(f.albums, true) + (m.albums ? moreBtn('albums', 'MORE ALBUMS') : '') : '');
  }
  function render() {
    const p = page();
    let html, key;
    if (p) { key = p.kind + ':' + p.id + ':' + (p.loading ? 0 : 1); html = pageHtml(p); }
    else if (error) { key = 'error'; html = hint(error); }
    else if (q) { key = 'results:' + (busy || !found ? '' : foundNo); html = busy || !found ? hint('Searching Spotify…') : resultsHtml(); }
    else {
      key = 'home';
      if (!home.length) home = recent.all().slice();
      html = (navigator.onLine === false ? hint('No internet. Spotify only works online.') : '')
        + (home.length ? head('RECENT') + rows(home) : hint('Search for a song, an artist or an album. Songs you play show up here.'));
    }
    box.classList.toggle('fresh', key !== drawn);                      // rows glide in when something else is shown
    drawn = key;
    box.innerHTML = html;
  }

  async function search() {
    const my = ++ticket, words = q;
    busy = true; error = ''; render();
    try {
      const r = await spotify.search(words);
      if (my !== ticket) return;                                       // the words changed meanwhile
      found = { ...r, q: words, off: { tracks: PAGE, artists: PAGE, albums: PAGE } }; foundNo++;
    } catch (e) { if (my !== ticket) return; error = why(e); }
    busy = false; render();
  }
  // Adds further results below the ones shown; what is shown is never fetched again.
  const append = (list, extra) => { for (const x of extra) if (!list.some(y => y.id === x.id)) list.push(x); };
  async function more(kind) {
    if (loadingMore) return;
    const p = page(), f = found;
    loadingMore = kind; render();
    try {
      if (kind === 'atracks') { const r = await spotify.artistTracks(p.id, p.name, p.tOff); p.tOff += PAGE; append(p.tracks, r.tracks); p.moreTracks = r.more; }
      else if (kind === 'aalbums') { const r = await spotify.artistAlbums(p.id, p.aOff); p.aOff += PAGE; append(p.albums, r.albums); p.moreAlbums = r.more; }
      else if (f && f.off[kind] !== undefined) {
        const r = await spotify.search(f.q, { type: { tracks: 'track', artists: 'artist', albums: 'album' }[kind], offset: f.off[kind] });
        f.off[kind] += PAGE; append(f[kind], r[kind]); f.more[kind] = r.more[kind];
      }
    } catch (e) { note(why(e)); }
    loadingMore = ''; render();
  }

  // ----- pages -----
  function open(p, job) {
    if (page()) page().scroll = box.scrollTop; else rootScroll = box.scrollTop;   // each level remembers where it was scrolled to
    stack.push(p); render(); box.scrollTop = 0;
    job().catch(e => { p.error = why(e); }).then(() => { p.loading = false; if (page() === p) render(); });
  }
  function openArtist(id, name, known) {
    const p = { kind: 'artist', id, name: name || '', cover: (known && (known.cover || known.thumb)) || '', tracks: [], albums: [], moreTracks: false, moreAlbums: false, tOff: PAGE, aOff: PAGE, loading: true, error: '' };
    open(p, async () => {
      const [t, a] = await Promise.all([spotify.artistTracks(id, p.name), spotify.artistAlbums(id)]);
      p.tracks = t.tracks; p.moreTracks = t.more; p.albums = a.albums; p.moreAlbums = a.more;
    });
    if (!p.cover) spotify.artist(id).then(a => { if (a && a.cover) { p.cover = a.cover; if (page() === p) render(); } }).catch(() => {});
  }
  function openAlbum(id, known = {}) {
    const p = { kind: 'album', id, name: known.name || '', artist: known.artist || '', lead: known.lead || null, year: known.year || '', cover: known.cover || known.thumb || '', tracks: [], loading: true, error: '' };
    open(p, async () => {
      const a = await spotify.album(id);
      Object.assign(p, { name: a.name || p.name, artist: a.artist || p.artist, lead: a.lead || p.lead, year: a.year || p.year, cover: a.cover || p.cover, tracks: a.tracks });
    });
  }
  function back() {
    stack.pop();
    const to = page();
    render();
    box.scrollTop = (to ? to.scroll : rootScroll) || 0;
  }

  box.addEventListener('click', async e => {
    if (e.target.closest('[data-back]')) return back();
    const moreEl = e.target.closest('[data-more]');
    if (moreEl) return more(moreEl.dataset.more);
    const likeEl = e.target.closest('[data-act=like]'), row = e.target.closest('.row[data-sp]');
    if (likeEl && row) {
      const id = row.dataset.sp, t = tracksNow().find(x => x.id === id); if (!t) return;
      const on = await likes.toggle(t);
      if (!likeEl.isConnected) render();                                // the list was redrawn meanwhile
      else { likeEl.setAttribute('aria-pressed', String(on)); likeEl.innerHTML = on ? ICON.heartOn : ICON.heart; likeEl.classList.toggle('pop', on); }
      onLike();
      return;
    }
    if (e.target.closest('[data-playall]')) { if (tracksNow().length) onPlay(tracksNow(), 0); return; }
    const play = e.target.closest('[data-play]');
    if (play) { if (row) row.classList.add('tapped'); return onPlay(tracksNow(), Number(play.dataset.play)); }
    const p = page();
    const al = e.target.closest('[data-album]');
    if (al) return openAlbum(al.dataset.album, ((p && p.albums) || (found && found.albums) || []).find(a => a.id === al.dataset.album));
    const ar = e.target.closest('[data-artist]');
    if (ar) {
      const id = ar.dataset.artist, under = stack[stack.length - 2];
      if (p && under && under.kind === 'artist' && under.id === id) return back();     // the album was opened from this artist's page
      const known = (found && found.artists.find(a => a.id === id)) || null;
      return openArtist(id, known ? known.name : p && p.lead && p.lead.id === id ? p.lead.name : '', known);
    }
  });

  return {
    render,
    // The section has just been opened: show the newest "recently played".
    shown() { home = recent.all().slice(); },
    // Called on every keystroke; waits for a pause in typing before asking Spotify.
    query(text) {
      text = text.trim();
      if (text === q) return render();
      q = text; stack = []; clearTimeout(timer); ticket++;             // an answer still on its way is for other words
      busy = false; error = '';
      if (!q) { found = null; home = recent.all().slice(); return render(); }
      timer = setTimeout(search, 350);
      render();
    },
  };
}
