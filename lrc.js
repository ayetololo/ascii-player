// Lyrics text -> lines. Understands LRC time stamps; anything else is plain text.
const STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const META = /^\[[a-zA-Z#]+:.*\]$/;

export function parseLrc(text) {
  const lines = [];
  let synced = false;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (META.test(line)) continue;
    const stamps = [...line.matchAll(STAMP)];
    if (stamps.length && line.indexOf(stamps[0][0]) === 0) {
      synced = true;
      const body = line.replace(STAMP, '').trim();
      for (const m of stamps) {
        const frac = m[3] ? Number('0.' + m[3]) : 0;
        lines.push({ t: Number(m[1]) * 60 + Number(m[2]) + frac, text: body });
      }
    } else if (line) {
      lines.push({ t: null, text: line });
    }
  }
  if (!synced) return { synced: false, lines };
  return { synced: true, lines: lines.filter(l => l.t !== null).sort((a, b) => a.t - b.t) };
}

export function activeLine(lines, t) {
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].t !== null && lines[i].t <= t) idx = i; else if (lines[i].t !== null) break;
  }
  return idx;
}

// Picks the best lyrics text from an lrclib.net record (or search hit).
export function pickLrclib(rec) {
  if (!rec || rec.instrumental) return null;
  return rec.syncedLyrics || rec.plainLyrics || null;
}
