// Talks to Spotify through its official developer programme: login without a
// secret (PKCE), then search and remote-control calls. No screen code in here.
const AUTH = 'https://accounts.spotify.com', API = 'https://api.spotify.com/v1';
const SCOPES = 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state';

const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = n => b64url(crypto.getRandomValues(new Uint8Array(n)));
const names = list => (list || []).map(a => a && a.name).filter(Boolean).join(', ');

// Cover pictures come in a few sizes, largest first: one for the big view, one small for lists.
export const covers = images => {
  const list = (images || []).filter(i => i && i.url);
  return list.length ? { cover: list[0].url, thumb: list[list.length - 1].url } : {};
};
// A Spotify track in the same shape the rest of the app uses for songs.
export const toTrack = (t, album, images) => t && t.uri ? {
  id: 'sp:' + (t.id || t.uri), uri: t.uri, title: t.name || 'Untitled', artist: names(t.artists) || 'Unknown artist',
  album: (t.album && t.album.name) || album || '', duration: (t.duration_ms || 0) / 1000,
  url: (t.external_urls && t.external_urls.spotify) || '', spotify: true, ...covers((t.album && t.album.images) || images),
  isrc: (t.external_ids && t.external_ids.isrc) || '',
} : null;
// An album as the lists show it. `year` is the release year, when Spotify gives one.
// `lead` is the first artist (id and name), so the screen can lead on to that artist's page.
const toAlbum = a => {
  const first = (a.artists || []).find(x => x && x.id && x.name);
  return { id: a.id, name: a.name || '', artist: names(a.artists), lead: first ? { id: first.id, name: first.name } : null, year: String(a.release_date || '').slice(0, 4), ...covers(a.images) };
};
// Spotify hands newer apps at most 10 results per request; the screens ask for further pages.
export const PAGE = 10;

export function createSpotify({ kv, redirectUri, fetchFn = (...a) => fetch(...a), now = () => Date.now() }) {
  let s = {};                                             // { clientId, access, refresh, expires, name }
  let loaded = null, renewing = null;
  const load = () => loaded || (loaded = kv.get('spotify', {}).then(v => { s = v || {}; }));
  const save = () => kv.set('spotify', { ...s });

  async function tokenCall(params) {
    const res = await fetchFn(`${AUTH}/api/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) throw new Error(data.error_description || data.error || 'Spotify did not accept the login');
    s.access = data.access_token;
    s.expires = now() + (data.expires_in || 3600) * 1000;
    if (data.refresh_token) s.refresh = data.refresh_token;
    await save();
  }
  function renew() {
    if (!renewing) renewing = tokenCall({ grant_type: 'refresh_token', refresh_token: s.refresh, client_id: s.clientId }).finally(() => { renewing = null; });
    return renewing;
  }
  async function token() {
    await load();
    if (!s.refresh) throw new Error('Not connected to Spotify');
    if (!s.access || s.expires - now() < 60000) await renew();
    return s.access;
  }
  async function api(method, path, body) {
    const call = async () => fetchFn(API + path, { method, headers: { authorization: 'Bearer ' + await token(), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let res = await call();
    if (res.status === 401) { await renew(); res = await call(); }
    if (res.status === 204 || res.status === 202) return null;
    const data = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error((data && data.error && data.error.message) || `Spotify answered ${res.status}`), { status: res.status, reason: data && data.error && data.error.reason });
    return data;
  }
  const items = page => ((page && page.items) || []).filter(Boolean);
  // Another page is worth asking for only if Spotify says so and this one came back full.
  const more = page => !!(page && page.next && (page.items || []).length >= PAGE);

  return {
    init: load,
    connected: () => !!s.refresh,
    clientId: () => s.clientId || '',
    userName: () => s.name || '',
    token,
    // Returns the address of Spotify's login page. The proof needed to finish stays on this device.
    async beginLogin(clientId) {
      await load();
      const verifier = random(48), state = random(12);
      const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      await kv.set('spotifyLogin', { clientId: String(clientId).trim(), verifier, state });
      return `${AUTH}/authorize?` + new URLSearchParams({ client_id: String(clientId).trim(), response_type: 'code', redirect_uri: redirectUri, code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES, state });
    },
    // Call with the page's query when Spotify sends the person back. True when a login was completed.
    async finishLogin(query) {
      await load();
      if (!query.get('code') && !query.get('error')) return false;
      const pending = await kv.get('spotifyLogin', null);
      if (query.get('error')) { await kv.set('spotifyLogin', null); throw new Error('Spotify login was not completed (' + query.get('error') + ')'); }
      if (!pending || pending.state !== query.get('state')) throw new Error('The reply from Spotify did not match the login that was started here');
      s = { clientId: pending.clientId };
      await tokenCall({ grant_type: 'authorization_code', code: query.get('code'), redirect_uri: redirectUri, client_id: pending.clientId, code_verifier: pending.verifier });
      await kv.set('spotifyLogin', null);
      return true;
    },
    async whoAmI() { const me = await api('GET', '/me'); s.name = (me && (me.display_name || me.id)) || ''; s.premium = !!me && me.product === 'premium'; await save(); return { name: s.name, premium: s.premium }; },
    async disconnect() { await load(); s = { clientId: s.clientId }; await save(); },

    // Songs, artists and albums for some words. `type` and `offset` fetch a further page of one kind
    // (offset 10, 20, …). `more` says, per kind, whether Spotify has another page after this one.
    async search(q, { type = 'track,artist,album', offset = 0 } = {}) {
      const r = await api('GET', '/search?' + new URLSearchParams({ q, type, limit: String(PAGE), ...(offset ? { offset: String(offset) } : {}) }));
      return {
        tracks: items(r && r.tracks).map(t => toTrack(t)).filter(Boolean),
        artists: items(r && r.artists).map(a => ({ id: a.id, name: a.name, ...covers(a.images) })),
        albums: items(r && r.albums).map(toAlbum),
        more: { tracks: more(r && r.tracks), artists: more(r && r.artists), albums: more(r && r.albums) },
      };
    },
    // An artist's songs. Spotify no longer gives newer apps an artist's "top tracks", so this searches by
    // the artist's name and keeps the tracks that really list this artist.
    async artistTracks(id, name, offset = 0) {
      const r = await api('GET', '/search?' + new URLSearchParams({ q: `artist:"${String(name).replace(/"/g, '')}"`, type: 'track', limit: String(PAGE), ...(offset ? { offset: String(offset) } : {}) }));
      const page = r && r.tracks;
      return { tracks: items(page).filter(t => (t.artists || []).some(a => a && a.id === id)).map(t => toTrack(t)).filter(Boolean), more: more(page) };
    },
    async artistAlbums(id, offset = 0) {
      const r = await api('GET', `/artists/${encodeURIComponent(id)}/albums?` + new URLSearchParams({ include_groups: 'album,single', limit: String(PAGE), ...(offset ? { offset: String(offset) } : {}) }));
      return { albums: items(r).map(toAlbum), more: more(r) };
    },
    // One album with all of its tracks. Long albums come in several pages; they are fetched one after another.
    async album(id) {
      const a = (await api('GET', '/albums/' + encodeURIComponent(id))) || { id };
      const first = a.tracks || {}, raw = [...((first.items) || [])], step = Math.min(50, Math.max(1, first.limit || raw.length || 50));
      let next = first.next;
      for (let guard = 0; next && raw.length && raw.length < (first.total || Infinity) && guard < 20; guard++) {
        const r = await api('GET', `/albums/${encodeURIComponent(id)}/tracks?` + new URLSearchParams({ limit: String(step), offset: String(raw.length) }));
        raw.push(...((r && r.items) || []));
        next = r && r.next && r.items && r.items.length;
      }
      return { ...toAlbum(a), tracks: raw.filter(Boolean).map(t => toTrack(t, a.name, a.images)).filter(Boolean) };
    },
    track: async id => toTrack(await api('GET', '/tracks/' + encodeURIComponent(id))),
    // An artist's name and picture.
    async artist(id) { const a = await api('GET', '/artists/' + encodeURIComponent(id)); return a && a.id ? { id: a.id, name: a.name || '', ...covers(a.images) } : null; },

    async devices() { const r = await api('GET', '/me/player/devices'); return (r && r.devices) || []; },
    play: (deviceId, uris, position = 0) => api('PUT', '/me/player/play?device_id=' + encodeURIComponent(deviceId), uris ? { uris, offset: { position } } : undefined),
    pause: deviceId => api('PUT', '/me/player/pause' + (deviceId ? '?device_id=' + encodeURIComponent(deviceId) : '')),
    next: () => api('POST', '/me/player/next'),
    previous: () => api('POST', '/me/player/previous'),
    seek: ms => api('PUT', '/me/player/seek?position_ms=' + Math.max(0, Math.round(ms))),
    playback: () => api('GET', '/me/player'),
    // Spotify's own measurement of a track. Refused (403) for developer apps created after November 2024.
    analysis: trackId => api('GET', '/audio-analysis/' + encodeURIComponent(trackId)),
  };
}
