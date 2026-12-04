// Real audio levels for the SIGNAL mode. Never used on iPhone/iPad: routing
// audio through Web Audio there can stop playback when the screen locks.
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || ''));

// Levels from the microphone, so the art can follow sound this app cannot read directly
// (Spotify). Nothing is recorded or sent anywhere: the sound is only measured, moment by moment.
// Not offered on iPhone/iPad, where opening the microphone disturbs what is playing.
export function createMicLevels() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  let ac = null, analyser = null, bins = null, stream = null, peak = 0.3;
  const out = new Float32Array(24);
  return {
    supported: () => !isIOS() && !!AC && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
    on: () => !!analyser,
    async start() {
      if (analyser) return;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      ac = new AC();
      analyser = ac.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.55; analyser.minDecibels = -85; analyser.maxDecibels = -20;
      ac.createMediaStreamSource(stream).connect(analyser);
      bins = new Uint8Array(analyser.frequencyBinCount);
    },
    stop() {
      try { if (stream) stream.getTracks().forEach(t => t.stop()); if (ac) ac.close(); } catch { /* already closed */ }
      ac = analyser = bins = stream = null;
    },
    get() {
      if (!analyser) return null;
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      analyser.getByteFrequencyData(bins);
      const hz = ac.sampleRate / analyser.fftSize, lo = 40, hi = 11000;
      let top = 0;
      for (let b = 0; b < out.length; b++) {
        const from = Math.max(1, Math.round(lo * Math.pow(hi / lo, b / out.length) / hz)), to = Math.max(from + 1, Math.round(lo * Math.pow(hi / lo, (b + 1) / out.length) / hz));
        let sum = 0; for (let k = from; k < to && k < bins.length; k++) sum += bins[k];
        out[b] = sum / (to - from) / 255; if (out[b] > top) top = out[b];
      }
      peak += (top - peak) * (top > peak ? 0.2 : 0.002); if (peak < 0.12) peak = 0.12;   // quiet rooms and loud rooms end up looking alike
      for (let b = 0; b < out.length; b++) out[b] = Math.min(1, Math.pow(out[b] / peak, 1.3));
      return top < 0.04 ? null : out;                               // silence: let the fallback take over
    },
  };
}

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
