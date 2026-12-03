import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpotify } from '../../js/spotify.js';

const REDIRECT = 'https://example.test/app/';
function setup({ replies = [], t0 = 1_000_000 } = {}) {
  const store = new Map(), calls = [];
  let now = t0;
  const kv = { get: async (k, d) => (store.has(k) ? store.get(k) : d), set: async (k, v) => { store.set(k, v); } };
  const fetchFn = async (url, opts = {}) => {
    calls.push({ url: String(url), method: opts.method || 'GET', body: opts.body ? String(opts.body) : '', auth: opts.headers?.authorization });
    const r = replies.shift() ?? { status: 200, json: {} };
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.json, text: async () => JSON.stringify(r.json ?? '') };
  };
  const sp = createSpotify({ kv, redirectUri: REDIRECT, fetchFn, now: () => now });
  return { sp, store, calls, replies, tick: ms => { now += ms; } };
}
const TOKENS = { access_token: 'A1', refresh_token: 'R1', expires_in: 3600 };

test('login address carries the PKCE challenge, not the secret verifier', async () => {
  const { sp, store } = setup();
  const url = new URL(await sp.beginLogin('  client123 '));
  assert.equal(url.origin + url.pathname, 'https://accounts.spotify.com/authorize');
  const q = url.searchParams, saved = store.get('spotifyLogin');
  assert.equal(q.get('client_id'), 'client123');
  assert.equal(q.get('response_type'), 'code');
  assert.equal(q.get('redirect_uri'), REDIRECT);
  assert.equal(q.get('code_challenge_method'), 'S256');
  assert.match(q.get('scope'), /streaming/);
  assert.match(q.get('scope'), /user-modify-playback-state/);
  assert.equal(q.get('state'), saved.state);
  assert.ok(saved.verifier.length >= 43);
  assert.ok(!url.href.includes(saved.verifier));
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(saved.verifier))).toString('base64url');
  assert.equal(q.get('code_challenge'), digest);
});

test('finishing login swaps the code for tokens and remembers them', async () => {
  const { sp, store, calls } = setup({ replies: [{ status: 200, json: TOKENS }] });
  await sp.beginLogin('client123');
  const { state, verifier } = store.get('spotifyLogin');
  assert.equal(await sp.finishLogin(new URLSearchParams({ code: 'CODE', state })), true);
  assert.equal(calls[0].url, 'https://accounts.spotify.com/api/token');
  const body = new URLSearchParams(calls[0].body);
  assert.deepEqual([body.get('grant_type'), body.get('code'), body.get('code_verifier'), body.get('client_id'), body.get('redirect_uri')], ['authorization_code', 'CODE', verifier, 'client123', REDIRECT]);
  assert.equal(sp.connected(), true);
  assert.equal(await sp.token(), 'A1');
  assert.equal(store.get('spotifyLogin'), null);
});

test('a reply that does not match the login we started is refused', async () => {
  const { sp, calls } = setup();
  await sp.beginLogin('client123');
  await assert.rejects(sp.finishLogin(new URLSearchParams({ code: 'CODE', state: 'someone-else' })), /did not match/);
  assert.equal(calls.length, 0);
  assert.equal(sp.connected(), false);
});

test('saying no at Spotify is reported, not treated as a login', async () => {
  const { sp } = setup();
  await sp.beginLogin('client123');
  await assert.rejects(sp.finishLogin(new URLSearchParams({ error: 'access_denied', state: 'x' })), /access_denied/);
});

test('an expired token is renewed before use, and survives a restart', async () => {
  const a = setup({ replies: [{ status: 200, json: TOKENS }, { status: 200, json: { access_token: 'A2', expires_in: 3600 } }] });
  await a.sp.beginLogin('client123');
  await a.sp.finishLogin(new URLSearchParams({ code: 'CODE', state: a.store.get('spotifyLogin').state }));
  a.tick(3590 * 1000);
  assert.equal(await a.sp.token(), 'A2');
  const body = new URLSearchParams(a.calls[1].body);
  assert.deepEqual([body.get('grant_type'), body.get('refresh_token'), body.get('client_id')], ['refresh_token', 'R1', 'client123']);
  assert.equal(a.store.get('spotify').refresh, 'R1', 'keeps the old refresh token when no new one is sent');
});

test('api calls carry the token, retry once after a 401, and report errors readably', async () => {
  const { sp, store, calls, replies } = setup({ replies: [{ status: 200, json: TOKENS }] });
  await sp.beginLogin('client123');
  await sp.finishLogin(new URLSearchParams({ code: 'CODE', state: store.get('spotifyLogin').state }));
  replies.push({ status: 401, json: {} }, { status: 200, json: { access_token: 'A2', expires_in: 3600 } }, { status: 200, json: { devices: [{ id: 'd1', name: 'iPhone', is_active: true, is_restricted: false }] } });
  assert.deepEqual((await sp.devices()).map(d => d.name), ['iPhone']);
  assert.equal(calls[1].auth, 'Bearer A1');
  assert.equal(calls[3].auth, 'Bearer A2');
  replies.push({ status: 403, json: { error: { status: 403, message: 'Player command failed: Premium required', reason: 'PREMIUM_REQUIRED' } } });
  await assert.rejects(sp.play('d1', ['spotify:track:1']), /Premium required/);
  replies.push({ status: 204 });
  await sp.play('d1', ['spotify:track:1', 'spotify:track:2'], 1);
  const last = calls.at(-1);
  assert.equal(last.method, 'PUT');
  assert.match(last.url, /\/v1\/me\/player\/play\?device_id=d1$/);
  assert.deepEqual(JSON.parse(last.body), { uris: ['spotify:track:1', 'spotify:track:2'], offset: { position: 1 } });
});

test('search results are reduced to what the screen needs', async () => {
  const { sp, store, calls, replies } = setup({ replies: [{ status: 200, json: TOKENS }] });
  await sp.beginLogin('client123');
  await sp.finishLogin(new URLSearchParams({ code: 'CODE', state: store.get('spotifyLogin').state }));
  replies.push({ status: 200, json: {
    tracks: { items: [{ id: 't1', uri: 'spotify:track:t1', name: 'Paper Lanterns', duration_ms: 201500, artists: [{ name: 'Neon Fox' }, { name: 'Mira' }], album: { name: 'Harbor' }, external_urls: { spotify: 'https://open.spotify.com/track/t1' } }, null] },
    artists: { items: [{ id: 'a1', name: 'Neon Fox', uri: 'spotify:artist:a1' }] },
    albums: { items: [{ id: 'b1', name: 'Harbor', uri: 'spotify:album:b1', artists: [{ name: 'Neon Fox' }] }] },
  } });
  const r = await sp.search('paper lanterns');
  assert.match(calls.at(-1).url, /\/v1\/search\?q=paper\+lanterns&type=track%2Cartist%2Calbum&limit=10$/);
  assert.deepEqual(r.tracks, [{ id: 'sp:t1', uri: 'spotify:track:t1', title: 'Paper Lanterns', artist: 'Neon Fox, Mira', album: 'Harbor', duration: 201.5, url: 'https://open.spotify.com/track/t1', spotify: true }]);
  assert.deepEqual(r.artists, [{ id: 'a1', name: 'Neon Fox' }]);
  assert.deepEqual(r.albums, [{ id: 'b1', name: 'Harbor', artist: 'Neon Fox' }]);
});

test('disconnecting forgets the tokens but keeps the client id for next time', async () => {
  const { sp, store } = setup({ replies: [{ status: 200, json: TOKENS }] });
  await sp.beginLogin('client123');
  await sp.finishLogin(new URLSearchParams({ code: 'CODE', state: store.get('spotifyLogin').state }));
  await sp.disconnect();
  assert.equal(sp.connected(), false);
  assert.equal(sp.clientId(), 'client123');
  assert.equal(store.get('spotify').refresh, undefined);
});
