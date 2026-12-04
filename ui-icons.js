// Small drawn icons, so buttons look the same on every device (no emoji lookalikes).
const svg = (body, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${extra}>${body}</svg>`;
const HEART = 'M12 20.5 3.6 12.3a5.2 5.2 0 0 1 7.3-7.4L12 6l1.1-1.1a5.2 5.2 0 0 1 7.3 7.4z';
export const ICON = {
  play: svg('<path d="M7 4v16l13-8z"/>'),
  pause: svg('<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>'),
  prev: svg('<path d="M5 4h3v16H5zM20 4v16L9 12z"/>'),
  next: svg('<path d="M16 4h3v16h-3zM4 4v16l11-8z"/>'),
  shuffle: svg('<path d="M3 7h3l9 10h4M3 17h3l3-3.3M12.5 10 15 7h4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M17.5 4.5 20.5 7l-3 2.500zM17.5 14.5l3 2.500-3 2.500z"/>'),
  heart: svg(`<path d="${HEART}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`),
  heartOn: svg(`<path d="${HEART}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`),
};
