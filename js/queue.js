// Play queue: order, shuffle, repeat. No browser APIs, so it can be unit-tested.
export function createQueue() {
  let original = [], ids = [], index = -1, shuffle = false, repeat = 'off';

  const current = () => (index >= 0 && index < ids.length ? ids[index] : null);

  return {
    current,
    set(list, startIndex = 0) {
      original = [...list]; ids = [...list];
      index = ids.length ? Math.max(0, Math.min(startIndex, ids.length - 1)) : -1;
      if (shuffle) this.setShuffle(true);
    },
    next({ auto = false } = {}) {
      if (!ids.length || index < 0) return null;
      if (auto && repeat === 'one') return current();
      if (index + 1 < ids.length) index++;
      else if (repeat === 'all') index = 0;
      else if (auto) { index = -1; return null; }
      else return current() && null;
      return current();
    },
    // What next() would return, without moving.
    peekNext({ auto = false } = {}) {
      if (!ids.length || index < 0) return null;
      if (auto && repeat === 'one') return current();
      if (index + 1 < ids.length) return ids[index + 1];
      return repeat === 'all' ? ids[0] : null;
    },
    prev() {
      if (!ids.length) return null;
      if (index > 0) index--; else if (index < 0) index = 0;
      return current();
    },
    add(id) { original.push(id); ids.push(id); if (index < 0 && ids.length === 1) index = -1; },
    playNext(id) {
      original.push(id);
      ids.splice(index + 1, 0, id);
    },
    remove(id) {
      original = original.filter(x => x !== id);
      for (let i = ids.length - 1; i >= 0; i--) {
        if (ids[i] !== id) continue;
        ids.splice(i, 1);
        if (i < index) index--;
      }
      if (index >= ids.length) index = -1;
    },
    setShuffle(on, rng = Math.random) {
      const cur = current();
      shuffle = !!on;
      if (shuffle) {
        const rest = ids.filter((x, i) => i !== index);
        for (let i = rest.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]];
        }
        ids = cur === null ? rest : [cur, ...rest];
        index = cur === null ? -1 : 0;
      } else {
        ids = [...original];
        index = cur === null ? -1 : ids.indexOf(cur);
      }
    },
    setRepeat(mode) { repeat = ['off', 'all', 'one'].includes(mode) ? mode : 'off'; },
    state: () => ({ ids: [...ids], index, shuffle, repeat }),
  };
}
