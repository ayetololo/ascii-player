// The library screen: one search box, a row of chips (all songs, liked, artists,
// each playlist), a list of songs, and a sheet that slides up for a song's options.
import { searchSongs, sortSongs, groupBy, formatBytes, formatTime } from './meta.js';
import { ICON } from './ui-icons.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const count = n => `${n} song${n === 1 ? '' : 's'}`;
const EQ = '<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>';

export function createLibraryUi({ db, queue, player, actions, spotifyOn = () => false }) {
  const $ = id => document.getElementById(id);
  const list = $('list'), search = $('search'), tabs = $('tabs'), stats = $('libStats'), sheet = $('sheet'), panel = $('sheetPanel');
  const head = $('listHead'), headCount = $('listCount'), shuffleBtn = $('shuffleAll');
  // tab: 'songs' | 'liked' | 'artists' | 'pl:<id>' | 'spotify'.  open: the artist being looked at.
  const ui = { tab: 'songs', open: null, menuFor: null, menuMode: 'main', drawn: '', sheetKey: '' };
  let songs = [], pls = [], liked = [], confirmDel = false;
  $('playAll').innerHTML = ICON.play + '<span>PLAY</span>'; shuffleBtn.innerHTML = ICON.shuffle + '<span>SHUFFLE</span>';

  async function reload() {
    [songs, pls, liked] = await Promise.all([db.allSongs(), db.playlists(), db.kvGet('liked', [])]);
    if (ui.tab.startsWith('pl:') && !playlist()) ui.tab = 'songs';
    render();
    const est = await db.storageEstimate();
    stats.textContent = `${count(songs.length)} · ${formatBytes(est.usage)} used`;
  }
  const byId = () => new Map(songs.map(s => [s.id, s]));
  const query = () => search.value.trim();
  const playlist = () => (ui.tab.startsWith('pl:') ? pls.find(p => p.id === ui.tab.slice(3)) : null);

  function rowHtml(s, i) {
    const cur = player.state().song, isCur = cur && cur.id === s.id, on = liked.includes(s.id);
    return `<div class="row${isCur ? ' current' : ''}" data-id="${esc(s.id)}" style="--i:${Math.min(i, 14)}">
      <button type="button" class="rowmain">${EQ}<span class="tx"><span class="t">${esc(s.title)}</span><span class="s">${esc(s.artist)}</span></span><span class="d">${s.duration ? formatTime(s.duration) : ''}</span></button>
      <button type="button" data-act="like" aria-pressed="${on}" aria-label="Like">${on ? ICON.heartOn : ICON.heart}</button>
      <button type="button" data-act="more" aria-label="More">···</button></div>`;
  }
  const hint = t => `<p class="hint">${esc(t)}</p>`;
  const crumb = (back, name) => `<div class="crumb"><button type="button" data-back>&lt; ${back}</button><span class="name">${esc(name)}</span></div>`;
  const group = (key, name, n, i) => `<button type="button" class="group" data-group="${esc(key)}" style="--i:${Math.min(i, 14)}"><span>${esc(name)}</span><span class="n">${n}</span></button>`;

  // The songs a tap, PLAY or SHUFFLE would queue up, in the order shown.
  function visibleSongs() {
    const map = byId(), pick = ids => ids.map(id => map.get(id)).filter(Boolean);
    if (query()) return sortSongs(searchSongs(songs, query()));
    if (ui.tab === 'songs') return sortSongs(songs);
    if (ui.tab === 'liked') return pick(liked);
    if (ui.tab === 'artists') { const g = ui.open && groupBy(songs, 'artist').find(x => x.name === ui.open); return g ? g.songs : []; }
    const p = playlist();
    return p ? pick(p.songIds) : [];
  }
  function chips(sp, q) {
    const chip = (tab, label, extra = '') => `<button type="button" data-tab="${esc(tab)}"${extra} aria-current="${(sp || !q) && ui.tab === tab}">${label}</button>`;
    tabs.innerHTML = chip('songs', 'ALL') + (spotifyOn() ? chip('spotify', 'SPOTIFY', ' id="spTab"') : '') + chip('liked', 'LIKED') + chip('artists', 'ARTISTS')
      + pls.map(p => chip('pl:' + p.id, esc(p.name))).join('') + '<button type="button" id="newPl" aria-label="New playlist">+ PLAYLIST</button>';
  }
  function render() {
    if (ui.tab === 'spotify' && !spotifyOn()) ui.tab = 'songs';
    const sp = ui.tab === 'spotify', q = query(), v = sp ? [] : visibleSongs(), rows = () => v.map(rowHtml).join('');
    chips(sp, q);
    list.hidden = sp; $('spList').hidden = !sp;
    search.placeholder = sp ? 'search Spotify' : 'search your songs';
    renderSheet();
    if (sp) { head.hidden = true; return actions.spotifyQuery(search.value); }
    const p = playlist();
    let html;
    if (!songs.length) html = hint('No songs yet. Tap "+ ADD SONGS" to copy music files into the app.');
    else if (q) html = v.length ? rows() : hint('Nothing matches in your songs.');
    else if (ui.tab === 'songs') html = rows();
    else if (ui.tab === 'liked') html = v.length ? rows() : hint('No liked songs yet. Tap the heart on a song.');
    else if (ui.tab === 'artists') html = ui.open ? crumb('ARTISTS', ui.open) + rows() : groupBy(songs, 'artist').map((g, i) => group(g.name, g.name, g.songs.length, i)).join('');
    else html = (v.length ? rows() : hint(`Empty. Open ALL, tap ··· on a song, then "+ ${p ? p.name : ''}".`))
      + (p ? `<button type="button" class="quiet" data-delpl="${esc(p.id)}">${confirmDel ? 'TAP AGAIN TO DELETE THIS PLAYLIST' : 'DELETE THIS PLAYLIST'}</button>` : '');
    if (q && spotifyOn()) html += `<button type="button" class="group tosp" id="toSpotify"><span>Search “${esc(q)}” on Spotify</span><span class="n"></span></button>`;
    head.hidden = !v.length;
    headCount.textContent = count(v.length);
    shuffleBtn.setAttribute('aria-pressed', String(queue.state().shuffle));
    const key = ui.tab + '|' + (ui.open || '') + '|' + (q ? 'q' : '');
    list.classList.toggle('fresh', key !== ui.drawn);                  // rows glide in when a different list is opened
    ui.drawn = key;
    list.innerHTML = html;
  }

  // ----- the sheet: a song's options, or the box for a new playlist's name -----
  function renderSheet() {
    const s = ui.menuFor ? byId().get(ui.menuFor) : null;
    if (!s && ui.menuMode !== 'newpl') { sheet.hidden = true; ui.menuFor = null; ui.sheetKey = ''; return; }
    const key = ui.menuMode + '|' + (s ? s.id : '');                     // do not wipe a name that is being typed
    if (!sheet.hidden && key === ui.sheetKey && (ui.menuMode === 'newpl' || ui.menuMode === 'edit')) return;
    ui.sheetKey = key;
    const title = s ? `<div class="sheethead"><b>${esc(s.title)}</b><span>${esc(s.artist)}</span></div>` : '';
    let html;
    if (ui.menuMode === 'newpl') html = `${title}<label>NAME OF THE NEW PLAYLIST<input id="newPlaylist" autocomplete="off" enterkeyhint="done" maxlength="60"></label>
      <div class="pair"><button type="button" class="main" data-act="newpl-save">CREATE</button><button type="button" data-act="cancel">CANCEL</button></div>`;
    else if (ui.menuMode === 'edit') html = `<label>TITLE<input name="title" value="${esc(s.title)}"></label><label>ARTIST<input name="artist" value="${esc(s.artist)}"></label><label>ALBUM<input name="album" value="${esc(s.album)}"></label>
      <div class="pair"><button type="button" class="main" data-act="edit-save">SAVE</button><button type="button" data-act="cancel">CANCEL</button></div>`;
    else if (ui.menuMode === 'delete') html = `${title}<p>Delete this song from this device?</p>
      <div class="pair"><button type="button" class="danger" data-act="delete-yes">DELETE</button><button type="button" data-act="cancel">KEEP</button></div>`;
    else {
      const p = playlist();
      html = title + '<button type="button" data-act="playnext">PLAY NEXT</button>'
        + pls.map(x => `<button type="button" data-act="addto" data-pl="${esc(x.id)}">${x.songIds.includes(s.id) ? '✓' : '+'} ${esc(x.name)}</button>`).join('')
        + '<button type="button" data-act="newpl">+ NEW PLAYLIST</button>'
        + (p && !query() ? '<button type="button" data-act="unlist">REMOVE FROM THIS PLAYLIST</button>' : '')
        + '<button type="button" data-act="edit">EDIT NAME</button><button type="button" class="danger" data-act="delete">DELETE FROM DEVICE</button>';
    }
    const was = sheet.hidden;
    panel.dataset.id = s ? s.id : '';
    panel.innerHTML = html;
    sheet.hidden = false;
    if (was || ui.menuMode === 'newpl') { const first = panel.querySelector('input'); if (first && ui.menuMode === 'newpl') first.focus(); }
  }
  const closeSheet = () => { ui.menuFor = null; ui.menuMode = 'main'; render(); };
  async function createPlaylist() {
    const name = (panel.querySelector('#newPlaylist').value || '').trim(); if (!name) return;
    const p = { id: db.newId(), name, songIds: ui.menuFor ? [ui.menuFor] : [] };
    await db.savePlaylist(p);
    if (!ui.menuFor) { ui.tab = 'pl:' + p.id; ui.open = null; search.value = ''; }
    ui.menuFor = null; ui.menuMode = 'main';
    await reload();
  }
  async function act(id, name, target) {
    if (name === 'more') { ui.menuFor = id; ui.menuMode = 'main'; return render(); }
    if (name === 'like') {
      liked = liked.includes(id) ? liked.filter(x => x !== id) : [...liked, id];
      await db.kvSet('liked', liked); actions.likesChanged(); render();
      const btn = list.querySelector(`.row[data-id="${CSS.escape(id)}"] [data-act=like]`);
      if (btn && liked.includes(id)) btn.classList.add('pop');
      return;
    }
    if (name === 'cancel') { if (ui.menuMode === 'main' || !ui.menuFor) return closeSheet(); ui.menuMode = 'main'; return render(); }
    if (name === 'edit' || name === 'delete' || name === 'newpl') { ui.menuMode = name; return render(); }
    if (name === 'newpl-save') return createPlaylist();
    if (name === 'playnext') { queue.playNext(id); player.queueChanged(); return closeSheet(); }
    if (name === 'addto') {
      const p = pls.find(x => x.id === target.closest('[data-pl]').dataset.pl);
      if (p && !p.songIds.includes(id)) { p.songIds.push(id); await db.savePlaylist(p); }
      return closeSheet();
    }
    if (name === 'unlist') {
      const p = playlist();
      if (p) { p.songIds = p.songIds.filter(x => x !== id); await db.savePlaylist(p); }
      return closeSheet();
    }
    if (name === 'edit-save') {
      const val = n => panel.querySelector(`[name=${n}]`).value.trim();
      const rec = await db.updateSong(id, { title: val('title') || 'Untitled', artist: val('artist') || 'Unknown artist', album: val('album') || 'Unknown album', lyricsMiss: 0 });
      player.refresh(rec);
      await actions.songEdited(id);
      ui.menuFor = null; ui.menuMode = 'main'; return reload();
    }
    if (name === 'delete-yes') { ui.menuFor = null; ui.menuMode = 'main'; await actions.deleteSong(id); return reload(); }
  }

  tabs.addEventListener('click', e => {
    if (e.target.closest('#newPl')) { ui.menuFor = null; ui.menuMode = 'newpl'; return render(); }
    const b = e.target.closest('button[data-tab]'); if (!b) return;
    if (b.dataset.tab !== 'spotify' || ui.tab === 'spotify') search.value = '';
    ui.tab = b.dataset.tab; ui.open = null; confirmDel = false; render();
    const cur = tabs.querySelector('[aria-current=true]');             // keep the chosen chip in view (scrolls the chip row only)
    if (cur) { const l = cur.offsetLeft - 16, r = cur.offsetLeft + cur.offsetWidth + 16 - tabs.clientWidth; if (tabs.scrollLeft > l) tabs.scrollLeft = Math.max(0, l); else if (tabs.scrollLeft < r) tabs.scrollLeft = r; }
  });
  search.addEventListener('input', () => render());
  $('playAll').addEventListener('click', () => { const v = visibleSongs(); if (v.length) { actions.playList(v.map(s => s.id), false); render(); } });
  shuffleBtn.addEventListener('click', () => { const v = visibleSongs(); if (v.length) { actions.playList(v.map(s => s.id), true); render(); } });
  sheet.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) return closeSheet();
    const b = e.target.closest('[data-act]'); if (b) act(panel.dataset.id || null, b.dataset.act, b);
  });
  sheet.addEventListener('keydown', e => {
    if (e.key === 'Escape') return closeSheet();
    if (e.key === 'Enter' && e.target.id === 'newPlaylist') { e.preventDefault(); createPlaylist(); }
  });
  list.addEventListener('click', async e => {
    if (e.target.closest('#toSpotify')) { ui.tab = 'spotify'; return render(); }       // the same words, searched on Spotify
    if (e.target.closest('[data-back]')) { ui.open = null; return render(); }
    const grp = e.target.closest('[data-group]');
    if (grp) { ui.open = grp.dataset.group; return render(); }
    const delpl = e.target.closest('[data-delpl]');
    if (delpl) {
      if (!confirmDel) { confirmDel = true; return render(); }
      confirmDel = false; await db.deletePlaylist(delpl.dataset.delpl); ui.tab = 'songs'; return reload();
    }
    const holder = e.target.closest('[data-id]'); if (!holder) return;
    const id = holder.dataset.id, btn = e.target.closest('[data-act]');
    if (btn) return act(id, btn.dataset.act, btn);
    if (!e.target.closest('.rowmain')) return;
    const v = visibleSongs();
    holder.classList.add('tapped');
    return actions.play(v.map(s => s.id), Math.max(0, v.findIndex(s => s.id === id)));
  });
  player.on('track', () => { if (!$('library').hidden) render(); });

  return {
    reload, render, songCount: () => songs.length,
    closeSheet() { if (!sheet.hidden) closeSheet(); },
  };
}
