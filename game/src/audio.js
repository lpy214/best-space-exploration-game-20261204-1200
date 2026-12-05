// Synthesized sound, no audio files: a WebAudio graph built on the first user
// gesture. Thrust is looped filtered noise whose gain follows the throttle,
// the rest are short one-shots. Everything is quiet until the player presses
// a key or clicks, so browsers allow it.

export function createAudio() {
  let ctx = null;
  let master = null;
  let thrustGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      // Thrust: brown-ish noise through a low-pass filter, looped forever.
      const length = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      thrustGain = ctx.createGain();
      thrustGain.gain.value = 0;
      noise.connect(filter);
      filter.connect(thrustGain);
      thrustGain.connect(master);
      noise.start();
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, seconds, type, volume, when = 0, slideTo = 0) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo > 0) osc.frequency.exponentialRampToValueAtTime(slideTo, t + seconds);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  return {
    /** Call on any user gesture so the context is allowed to start. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    setThrust(on) {
      if (!ensure() || muted) return;
      thrustGain.gain.setTargetAtTime(on ? 0.16 : 0, ctx.currentTime, 0.08);
    },
    scanPing() {
      tone(880, 0.35, 'sine', 0.2, 0, 1760);
    },
    discovery() {
      tone(523.25, 0.22, 'triangle', 0.22);
      tone(659.25, 0.22, 'triangle', 0.22, 0.09);
      tone(783.99, 0.4, 'triangle', 0.24, 0.18);
    },
    thud() {
      tone(90, 0.25, 'sine', 0.35, 0, 45);
    },
    dock() {
      tone(392, 0.3, 'sine', 0.18);
      tone(587.33, 0.45, 'sine', 0.18, 0.12);
    },
    alarm() {
      tone(220, 0.18, 'square', 0.08, 0, 180);
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      if (thrustGain && muted) thrustGain.gain.value = 0;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
