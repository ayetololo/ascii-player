// The library screen: search, three sections, song rows with a small inline menu.
import { searchSongs, sortSongs, groupBy, formatBytes } from './meta.js';
import { ICON } from './ui-icons.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LIKED = '__liked';
const count = n => `${n} song${n === 1 ? '' : 's'}`;

export function createLibraryUi({ db, queue, player, actions }) {
  const $ = id => document.getElementById(id);
  const list = $('list'), search = $('search'), tabs = $('tabs'), stats = $('libStats');
  const head = $('listHead'), headCount = $('listCount'), shuffleBtn = $('shuffleAll');
  const ui = { tab: 'songs', open: null, menuFor: null, menuMode: 'main' };
  let songs = [], pls = [], liked = [];

  async function reload() {
    [songs, pls, liked] = await Promise.all([db.allSongs(), db.playlists(), db.kvGet('liked', [])]);
    render();
    const est = await db.storageEstimate();
    stats.textContent = `${count(songs.length)} · ${formatBytes(est.usage)} used`;
  }
  const byId = () => new Map(songs.map(s => [s.id, s]));
  const query = () => search.value.trim();

  function rowHtml(s) {
    const cur = player.state().song, isCur = cur && cur.id === s.id, on = liked.includes(s.id);
    let html = `<div class="row${isCur ? ' current' : ''}" data-id="${esc(s.id)}">
      <button type="button" class="rowmain"><span class="t">${esc(s.title)}</span><span class="s">${esc(s.artist)}</span></button>
      <button type="button" data-act="like" aria-pressed="${on}" aria-label="Like">${on ? ICON.heartOn : ICON.heart}</button>
      <button type="button" data-act="more" aria-label="More">···</button></div>`;
    if (ui.menuFor === s.id) html += menuHtml(s);
    return html;
  }
  function menuHtml(s) {
    const id = esc(s.id);
    if (ui.menuMode === 'edit') return `<div class="rowmenu" data-id="${id}">
      <label>TITLE<input name="title" value="${esc(s.title)}"></label><label>ARTIST<input name="artist" value="${esc(s.artist)}"></label><label>ALBUM<input name="album" value="${esc(s.album)}"></label>
      <button type="button" data-act="edit-save">SAVE</button><button type="button" data-act="cancel">CANCEL</button></div>`;
    if (ui.menuMode === 'delete') return `<div class="rowmenu" data-id="${id}"><span>Delete this song from this device?</span>
      <button type="button" class="danger" data-act="delete-yes">DELETE</button><button type="button" data-act="cancel">KEEP</button></div>`;
    const add = pls.map(p => `<button type="button" data-act="addto" data-pl="${esc(p.id)}">+ ${esc(p.name)}</button>`).join('');
    const inList = !query() && ui.tab === 'playlists' && ui.open && ui.open !== LIKED ? '<button type="button" data-act="unlist">REMOVE FROM PLAYLIST</button>' : '';
    return `<div class="rowmenu" data-id="${id}"><button type="button" data-act="playnext">PLAY NEXT</button>${add}${inList}
      <button type="button" data-act="edit">EDIT NAME</button><button type="button" class="danger" data-act="delete">DELETE</button></div>`;
  }
  const hint = t => `<p class="hint">${esc(t)}</p>`;
  const crumb = (back, name, extra = '') => `<div class="crumb"><button type="button" data-back>&lt; ${back}</button><span class="name">${esc(name)}</span>${extra}</div>`;
  const group = (key, name, n, cls = '') => `<button type="button" class="group${cls}" data-group="${esc(key)}"><span>${esc(name)}</span><span class="n">${n}</span></button>`;

  // The songs a tap, PLAY or SHUFFLE would queue up, in the order shown.
  function visibleSongs() {
    const map = byId(), pick = ids => ids.map(id => map.get(id)).filter(Boolean);
    if (query()) return sortSongs(searchSongs(songs, query()));
    if (ui.tab === 'songs') return sortSongs(songs);
    if (!ui.open) return [];
    if (ui.tab === 'artists') { const g = groupBy(songs, 'artist').find(x => x.name === ui.open); return g ? g.songs : []; }
    if (ui.open === LIKED) return pick(liked);
    const p = pls.find(x => x.id === ui.open);
    return p ? pick(p.songIds) : [];
  }
  function render() {
    const sp = ui.tab === 'spotify';
    const q = query(), v = sp ? [] : visibleSongs(), rows = () => v.map(rowHtml).join('');
    tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-current', String((sp || !q) && b.dataset.tab === ui.tab)));
    list.hidden = sp; $('spList').hidden = !sp;
    search.placeholder = sp ? 'search Spotify' : 'search songs and artists';
    if (sp) { head.hidden = true; return actions.spotifyQuery(search.value); }
    let html;
    if (!songs.length && (q || ui.tab !== 'playlists')) html = hint('No songs yet. Tap "+ ADD SONGS" to copy music files into the app.');
    else if (q) html = v.length ? rows() : hint('Nothing matches.');
    else if (ui.tab === 'songs') html = rows();
    else if (ui.tab === 'artists') {
      html = ui.open ? crumb('ARTISTS', ui.open) + rows()
        : groupBy(songs, 'artist').map(g => group(g.name, g.name, g.songs.length)).join('');
    } else if (!ui.open) {
      const map = byId(), have = ids => ids.filter(id => map.has(id)).length;
      html = '<input id="newPlaylist" placeholder="+ new playlist: type a name, press Enter" autocomplete="off" aria-label="New playlist name" enterkeyhint="done">'
        + group(LIKED, 'LIKED SONGS', have(liked), ' liked')
        + pls.map(p => group(p.id, p.name, have(p.songIds))).join('');
    } else if (ui.open === LIKED) html = crumb('PLAYLISTS', 'LIKED SONGS') + (v.length ? rows() : hint('No liked songs yet. Tap the heart on a song.'));
    else {
      const p = pls.find(x => x.id === ui.open);
      html = crumb('PLAYLISTS', p ? p.name : '', p ? `<button type="button" class="danger" data-delpl="${esc(p.id)}">DELETE LIST</button>` : '')
        + (v.length ? rows() : hint('Empty. Open SONGS, tap ··· on a song, then "+ ' + (p ? p.name : '') + '".'));
    }
    head.hidden = !v.length;
    headCount.textContent = count(v.length);
    shuffleBtn.setAttribute('aria-pressed', String(queue.state().shuffle));
    list.innerHTML = html;
  }

  tabs.addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]'); if (!b) return;
    search.value = ''; ui.tab = b.dataset.tab; ui.open = null; ui.menuFor = null; render();
  });
  search.addEventListener('input', () => { ui.menuFor = null; render(); });
  $('playAll').addEventListener('click', () => { const v = visibleSongs(); if (v.length) { actions.playList(v.map(s => s.id), false); render(); } });
  shuffleBtn.addEventListener('click', () => { const v = visibleSongs(); if (v.length) { actions.playList(v.map(s => s.id), true); render(); } });
  list.addEventListener('keydown', async e => {
    if (e.target.id !== 'newPlaylist' || e.key !== 'Enter') return;
    const name = e.target.value.trim(); if (!name) return;
    await db.savePlaylist({ id: db.newId(), name, songIds: [] });
    await reload();
  });
  list.addEventListener('click', async e => {
    if (e.target.closest('[data-back]')) { ui.open = null; ui.menuFor = null; return render(); }
    const grp = e.target.closest('[data-group]');
    if (grp) { ui.open = grp.dataset.group; ui.menuFor = null; return render(); }
    const delpl = e.target.closest('[data-delpl]');
    if (delpl) { await db.deletePlaylist(delpl.dataset.delpl); ui.open = null; return reload(); }
    const holder = e.target.closest('[data-id]'); if (!holder) return;
    const id = holder.dataset.id, act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) {
      if (!e.target.closest('.rowmain')) return;
      const v = visibleSongs();
      return actions.play(v.map(s => s.id), Math.max(0, v.findIndex(s => s.id === id)));
    }
    if (act === 'more') { ui.menuFor = ui.menuFor === id ? null : id; ui.menuMode = 'main'; return render(); }
    if (act === 'like') { liked = liked.includes(id) ? liked.filter(x => x !== id) : [...liked, id]; await db.kvSet('liked', liked); actions.likesChanged(); return render(); }
    if (act === 'cancel') { ui.menuMode = 'main'; return render(); }
    if (act === 'edit' || act === 'delete') { ui.menuMode = act; return render(); }
    if (act === 'playnext') { queue.playNext(id); player.queueChanged(); ui.menuFor = null; return render(); }
    if (act === 'addto') {
      const p = pls.find(x => x.id === e.target.closest('[data-pl]').dataset.pl);
      if (p && !p.songIds.includes(id)) { p.songIds.push(id); await db.savePlaylist(p); }
      ui.menuFor = null; return render();
    }
    if (act === 'unlist') {
      const p = pls.find(x => x.id === ui.open);
      if (p) { p.songIds = p.songIds.filter(x => x !== id); await db.savePlaylist(p); }
      ui.menuFor = null; return render();
    }
    if (act === 'edit-save') {
      const val = n => holder.querySelector(`[name=${n}]`).value.trim();
      const rec = await db.updateSong(id, { title: val('title') || 'Untitled', artist: val('artist') || 'Unknown artist', album: val('album') || 'Unknown album', lyricsMiss: 0 });
      player.refresh(rec);
      await actions.songEdited(id);
      ui.menuFor = null; return reload();
    }
    if (act === 'delete-yes') { ui.menuFor = null; await actions.deleteSong(id); return reload(); }
  });
  player.on('track', () => {
    if ($('library').hidden) return;
    const el = document.activeElement;       // do not wipe something the person is typing
    if (el && el.tagName === 'INPUT' && list.contains(el)) return;
    render();
  });

  return { reload, render, songCount: () => songs.length, leaveTab(tab) { if (ui.tab === tab) { ui.tab = 'songs'; ui.open = null; render(); } } };
}
