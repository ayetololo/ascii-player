// The library screen: tabs, search, song rows with a small inline menu.
import { searchSongs, sortSongs, groupBy, formatTime, formatBytes } from '../meta.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createLibraryUi({ db, queue, player, actions }) {
  const $ = id => document.getElementById(id);
  const list = $('list'), search = $('search'), tabs = $('tabs'), stats = $('libStats');
  const ui = { tab: 'songs', open: null, menuFor: null, menuMode: 'main' };
  let songs = [], pls = [], liked = [];

  async function reload() {
    [songs, pls, liked] = await Promise.all([db.allSongs(), db.playlists(), db.kvGet('liked', [])]);
    render();
    const est = await db.storageEstimate();
    stats.textContent = `${songs.length} song${songs.length === 1 ? '' : 's'} · ${formatBytes(est.usage)} used`;
  }
  const byId = () => new Map(songs.map(s => [s.id, s]));

  function rowHtml(s, extra = '') {
    const cur = player.state().song, isCur = cur && cur.id === s.id;
    let html = `<div class="row${isCur ? ' current' : ''}${extra}" data-id="${esc(s.id)}">
      <button type="button" class="rowmain"><span class="t">${esc(s.title)}</span><span class="s">${esc(s.artist)} · ${esc(s.album)}</span></button>
      <span class="dur">${formatTime(s.duration)}</span>
      <button type="button" data-act="like" aria-pressed="${liked.includes(s.id)}" aria-label="Like">${liked.includes(s.id) ? '♥' : '♡'}</button>
      <button type="button" data-act="more" aria-label="More">···</button></div>`;
    if (ui.menuFor === s.id) html += menuHtml(s);
    return html;
  }
  function menuHtml(s) {
    const id = esc(s.id);
    if (ui.menuMode === 'edit') return `<div class="rowmenu" data-id="${id}">
      <input name="title" value="${esc(s.title)}" aria-label="Title"><input name="artist" value="${esc(s.artist)}" aria-label="Artist"><input name="album" value="${esc(s.album)}" aria-label="Album">
      <button type="button" data-act="edit-save">SAVE</button><button type="button" data-act="cancel">CANCEL</button></div>`;
    if (ui.menuMode === 'delete') return `<div class="rowmenu" data-id="${id}"><span>Delete this song from this device?</span>
      <button type="button" class="danger" data-act="delete-yes">DELETE</button><button type="button" data-act="cancel">KEEP</button></div>`;
    const add = pls.length
      ? pls.map(p => `<button type="button" data-act="addto" data-pl="${esc(p.id)}">+ ${esc(p.name)}</button>`).join('')
      : '<span>no playlists yet</span>';
    const ctx = ui.tab === 'playlists' && ui.open ? '<button type="button" data-act="unlist">REMOVE FROM PLAYLIST</button>'
      : ui.tab === 'queue' ? '<button type="button" data-act="unqueue">REMOVE FROM QUEUE</button>' : '';
    return `<div class="rowmenu" data-id="${id}"><button type="button" data-act="playnext">PLAY NEXT</button>${add}${ctx}
      <button type="button" data-act="edit">EDIT</button><button type="button" class="danger" data-act="delete">DELETE</button></div>`;
  }
  const hint = t => `<p class="hint">${esc(t)}</p>`;

  // The songs a tap would queue up, in the order shown.
  function visibleSongs() {
    const q = search.value, map = byId();
    if (ui.tab === 'songs') return sortSongs(searchSongs(songs, q));
    if (ui.tab === 'liked') return searchSongs(liked.map(id => map.get(id)).filter(Boolean), q);
    if (ui.tab === 'queue') return queue.state().ids.map(id => map.get(id)).filter(Boolean);
    if (ui.tab === 'playlists') { const p = pls.find(x => x.id === ui.open); return p ? p.songIds.map(id => map.get(id)).filter(Boolean) : []; }
    const g = groupBy(searchSongs(songs, q), ui.tab === 'albums' ? 'album' : 'artist').find(x => x.name === ui.open);
    return g ? g.songs : [];
  }
  function render() {
    tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-current', String(b.dataset.tab === ui.tab)));
    search.hidden = ui.tab === 'queue' || ui.tab === 'playlists';
    let html = '';
    if (!songs.length && ui.tab !== 'playlists') html = hint('No songs yet. Use "+ ADD SONGS" to copy music files into the app.');
    else if (ui.tab === 'songs' || ui.tab === 'liked' || ui.tab === 'queue') {
      const v = visibleSongs();
      html = v.length ? v.map(s => rowHtml(s)).join('')
        : hint(ui.tab === 'liked' ? 'No liked songs yet. Tap ♡ on a song.' : ui.tab === 'queue' ? 'The queue is empty. Tap a song to play.' : 'No songs match.');
    } else if (ui.tab === 'albums' || ui.tab === 'artists') {
      const groups = groupBy(searchSongs(songs, search.value), ui.tab === 'albums' ? 'album' : 'artist');
      html = groups.length ? groups.map(g => {
        const open = ui.open === g.name;
        return `<button type="button" class="group" data-group="${esc(g.name)}" aria-expanded="${open}"><span>${esc(g.name)}</span><span class="n">${g.songs.length}</span></button>`
          + (open ? g.songs.map(s => rowHtml(s, ' indent')).join('') : '');
      }).join('') : hint('No songs match.');
    } else {
      const map = byId();
      html = '<input id="newPlaylist" placeholder="new playlist name, then Enter" autocomplete="off" aria-label="New playlist name" enterkeyhint="done">'
        + (pls.length ? pls.map(p => {
          const open = ui.open === p.id, items = p.songIds.map(id => map.get(id)).filter(Boolean);
          return `<div class="plrow"><button type="button" class="group" data-group="${esc(p.id)}" aria-expanded="${open}"><span>${esc(p.name)}</span><span class="n">${items.length}</span></button>`
            + (open ? `<button type="button" class="del" data-delpl="${esc(p.id)}">DELETE LIST</button>` : '') + '</div>'
            + (open ? (items.length ? items.map(s => rowHtml(s, ' indent')).join('') : hint('Empty. Add songs from the SONGS tab with ···')) : '');
        }).join('') : hint('No playlists yet.'));
    }
    list.innerHTML = html;
  }

  tabs.addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]'); if (!b) return;
    ui.tab = b.dataset.tab; ui.open = null; ui.menuFor = null; render();
  });
  search.addEventListener('input', () => { ui.menuFor = null; render(); });
  list.addEventListener('keydown', async e => {
    if (e.target.id !== 'newPlaylist' || e.key !== 'Enter') return;
    const name = e.target.value.trim(); if (!name) return;
    await db.savePlaylist({ id: db.newId(), name, songIds: [] });
    await reload();
  });
  list.addEventListener('click', async e => {
    const grp = e.target.closest('[data-group]');
    if (grp) { ui.open = ui.open === grp.dataset.group ? null : grp.dataset.group; ui.menuFor = null; return render(); }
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
    if (act === 'like') { liked = liked.includes(id) ? liked.filter(x => x !== id) : [...liked, id]; await db.kvSet('liked', liked); return render(); }
    if (act === 'cancel') { ui.menuMode = 'main'; return render(); }
    if (act === 'edit' || act === 'delete') { ui.menuMode = act; return render(); }
    if (act === 'playnext') { queue.playNext(id); player.queueChanged(); ui.menuFor = null; return render(); }
    if (act === 'unqueue') { await player.removeSong(id); ui.menuFor = null; return render(); }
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
      await actions.songEdited(id);
      player.refresh(rec); ui.menuFor = null; return reload();
    }
    if (act === 'delete-yes') { ui.menuFor = null; await actions.deleteSong(id); return reload(); }
  });
  player.on('track', () => {
    if ($('library').hidden) return;
    const el = document.activeElement;       // do not wipe something the person is typing
    if (el && el.tagName === 'INPUT' && list.contains(el)) return;
    render();
  });

  return { reload, render, songCount: () => songs.length };
}
