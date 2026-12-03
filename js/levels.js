// Real audio levels for the SIGNAL mode. Never used on iPhone/iPad: routing
// audio through Web Audio there can stop playback when the screen locks.
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || ''));

export function createLevels(audio) {
  if (isIOS() || !(globalThis.AudioContext || globalThis.webkitAudioContext)) return null;
  let ac = null, analyser = null, bins = null;
  const out = new Float32Array(48);
  return {
    // Must be called from a user gesture (a tap on play or a song).
    ensure() {
      try {
        if (!ac) {
          ac = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
          analyser = ac.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.8;
          ac.createMediaElementSource(audio).connect(analyser); analyser.connect(ac.destination);
          bins = new Uint8Array(analyser.frequencyBinCount);
        }
        if (ac.state === 'suspended') ac.resume();
      } catch { /* keep playing through the normal path */ }
    },
    get() {
      if (!analyser || audio.paused) return null;
      analyser.getByteFrequencyData(bins);
      for (let i = 0; i < out.length; i++) out[i] = bins[Math.floor(Math.pow(i / out.length, 1.6) * bins.length * 0.75)] / 255;
      return out;
    },
  };
}
