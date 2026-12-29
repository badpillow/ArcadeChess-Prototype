(() => {
  "use strict";

  const KH = (window.KnightHunt = window.KnightHunt || {});

  let ctx = null;
  let masterVolume = 0.8;
  let muted = false;
  let unlocked = false;

  function setVolume(vol) {
    masterVolume = Math.max(0, Math.min(1, Number(vol) || 0));
  }

  function getVolume() {
    return masterVolume;
  }

  function setMuted(isMuted) {
    muted = Boolean(isMuted);
  }

  function isMuted() {
    return muted;
  }

  function colToPan(col) {
    if (col === undefined || col === null || Number.isNaN(Number(col))) return 0;
    const clamped = Math.max(0, Math.min(7, Number(col)));
    return ((clamped / 7) * 2 - 1) * 0.78;
  }

  function connectToOutput(audioCtx, node, pan = 0) {
    if (pan !== 0 && typeof audioCtx.createStereoPanner === "function") {
      const panner = audioCtx.createStereoPanner();
      panner.pan.setValueAtTime(pan, audioCtx.currentTime);
      node.connect(panner);
      panner.connect(audioCtx.destination);
    } else {
      node.connect(audioCtx.destination);
    }
  }

  function ensureContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) ctx = new AudioCtx();
    return ctx;
  }

  function unlockFromGesture() {
    unlocked = true;
    try {
      const audioCtx = ensureContext();
      if (!audioCtx) return false;
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      if (audioCtx.createBuffer && audioCtx.createBufferSource) {
        const buffer = audioCtx.createBuffer(1, 1, 22050);
        const source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.connect(audioCtx.destination);
        source.start(0);
      }
      return true;
    } catch {
      return false;
    }
  }

  async function tryAutoUnlock() {
    try {
      const audioCtx = ensureContext();
      if (!audioCtx) return true;
      if (audioCtx.state === "running") {
        unlocked = true;
        return true;
      }
      await Promise.race([
        audioCtx.resume().catch(() => {}),
        new Promise(resolve => setTimeout(resolve, 60))
      ]);
      if (audioCtx.state === "running") {
        unlocked = true;
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  function playTone(audioCtx, { type, startFreq, endFreq, startTime, duration, peakGain, pan = 0 }) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== undefined && endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);
    }
    const scaled = Math.max(0.0001, peakGain * masterVolume);
    gain.gain.setValueAtTime(scaled, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    connectToOutput(audioCtx, gain, pan);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  function playSoftTone(audioCtx, { type, startFreq, endFreq, startTime, duration, peakGain, filterFreq, attack = 0.015, pan = 0 }) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== undefined && endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);
    }

    const scaled = Math.max(0.0001, peakGain * masterVolume);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(scaled, startTime + Math.min(attack, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    if (filterFreq && audioCtx.createBiquadFilter) {
      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(filterFreq, startTime);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    connectToOutput(audioCtx, gain, pan);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  function play(type, opts = {}) {
    if (muted || masterVolume <= 0) return;
    try {
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      if (audioCtx.state === "suspended") {
        if (!unlocked) return;
        audioCtx.resume().catch(() => {});
      }
      const now = audioCtx.currentTime;
      const pan = colToPan(opts?.col);

      if (type === "click") {
        playSoftTone(audioCtx, {
          type: "triangle",
          startFreq: 145,
          endFreq: 105,
          startTime: now,
          duration: 0.045,
          peakGain: 0.12,
          filterFreq: 480,
          attack: 0.004,
          pan
        });
        playSoftTone(audioCtx, {
          type: "triangle",
          startFreq: 680,
          endFreq: 780,
          startTime: now,
          duration: 0.036,
          peakGain: 0.065,
          attack: 0.003,
          pan
        });
      } else if (type === "hover") {
        playSoftTone(audioCtx, {
          type: "triangle",
          startFreq: 165,
          endFreq: 105,
          startTime: now,
          duration: 0.065,
          peakGain: 0.12,
          filterFreq: 420,
          attack: 0.006,
          pan
        });
      } else if (type === "move") {
        playTone(audioCtx, {
          type: "triangle",
          startFreq: 280,
          endFreq: 190,
          startTime: now,
          duration: 0.09,
          peakGain: 0.14,
          pan
        });
      } else if (type === "spawn") {
        playTone(audioCtx, {
          type: "sine",
          startFreq: 330,
          endFreq: 495,
          startTime: now,
          duration: 0.11,
          peakGain: 0.12,
          pan
        });
      } else if (type === "capture") {
        playTone(audioCtx, {
          type: "sawtooth",
          startFreq: 340,
          endFreq: 620,
          startTime: now,
          duration: 0.14,
          peakGain: 0.13,
          pan
        });
      } else if (type === "promote") {
        playTone(audioCtx, {
          type: "triangle",
          startFreq: 783.99,
          startTime: now,
          duration: 0.12,
          peakGain: 0.17,
          pan
        });
        playTone(audioCtx, {
          type: "triangle",
          startFreq: 1046.5,
          startTime: now + 0.1,
          duration: 0.24,
          peakGain: 0.18,
          pan
        });
      } else if (type === "win") {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          const o = audioCtx.createOscillator();
          const g = audioCtx.createGain();
          o.type = "triangle";
          o.frequency.setValueAtTime(freq, now + i * 0.09);
          g.gain.setValueAtTime(Math.max(0.0001, 0.12 * masterVolume), now + i * 0.09);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.25);
          o.connect(g);
          g.connect(audioCtx.destination);
          o.start(now + i * 0.09);
          o.stop(now + i * 0.09 + 0.26);
        });
      } else if (type === "blunder") {
        // Old single-note heavy drop — now plays whenever Black captures a friendly piece
        playTone(audioCtx, {
          type: "sawtooth",
          startFreq: 200,
          endFreq: 100,
          startTime: now,
          duration: 0.4,
          peakGain: 0.15,
          pan: 0
        });
      } else if (type === "gameover") {
        // Heavy 3-note descending tone with the final note held longer
        const notes = [
          { freq: 160, offset: 0.0,  dur: 0.16, gain: 0.16 },
          { freq: 130.0,  offset: 0.15, dur: 0.16, gain: 0.17 },
          { freq: 100,   offset: 0.30, dur: 0.48, gain: 0.20 }
        ];
        notes.forEach(n => {
          playSoftTone(audioCtx, {
            type: "sawtooth",
            startFreq: n.freq,
            startTime: now + n.offset,
            duration: n.dur,
            peakGain: n.gain,
            filterFreq: 720,
            attack: 0.01,
            pan: 0
          });
        });
      } else if (type === "powerup") {
        // Happy bright two-tone sound (distinct from promote's G5->C6)
        playSoftTone(audioCtx, {
          type: "triangle",
          startFreq: 659.25,
          startTime: now,
          duration: 0.10,
          peakGain: 0.16,
          attack: 0.005,
          pan
        });
        playSoftTone(audioCtx, {
          type: "sine",
          startFreq: 987.77,
          startTime: now + 0.075,
          duration: 0.22,
          peakGain: 0.18,
          attack: 0.005,
          pan
        });
      } else if (type === "powerdown") {
        // Quick subtle bassy pitch drop (fast zipper-close feel)
        playSoftTone(audioCtx, {
          type: "triangle",
          startFreq: 220,
          endFreq: 92,
          startTime: now,
          duration: 0.13,
          peakGain: 0.11,
          filterFreq: 480,
          attack: 0.004,
          pan
        });
      } else if (type === "captureBR") {
        playSoftTone(audioCtx, {
          type: "sawtooth",
          startFreq: 340,
          endFreq: 620,
          startTime: now,
          duration: 0.14,
          peakGain: 0.13,
          pan
        });
      } else if (type === "captureQN") {
        playSoftTone(audioCtx, {
          type: "sawtooth",
          startFreq: 230,
          endFreq: 420,
          startTime: now,
          duration: 0.16,
          peakGain: 0.135,
          filterFreq: 1600,
          pan
        });
      } else if (type === "gameStart") {
        const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
        notes.forEach((freq, i) => {
          playSoftTone(audioCtx, {
            type: "sine",
            startFreq: freq,
            startTime: now + i * 0.072,
            duration: i === notes.length - 1 ? 0.19 : 0.11,
            peakGain: 0.075,
            pan: 0
          });
        });
      } else if (type === "spawnP") {
        playSoftTone(audioCtx, {
          type: "sine",
          startFreq: 1046.5,
          startTime: now,
          duration: 0.1,
          peakGain: 0.055,
          pan
        });
      } else if (type === "spawnB") {
        playSoftTone(audioCtx, {
          type: "sine",
          startFreq: 783.99,
          startTime: now,
          duration: 0.12,
          peakGain: 0.06,
          pan
        });
      } else if (type === "spawnQ") {
        playSoftTone(audioCtx, {
          type: "triangle",
          startFreq: 523.25,
          startTime: now,
          duration: 0.1,
          peakGain: 0.06,
          pan
        });
        playSoftTone(audioCtx, {
          type: "triangle",
          startFreq: 659.25,
          startTime: now + 0.085,
          duration: 0.15,
          peakGain: 0.065,
          pan
        });
      } else if (type === "spawnR") {
        playSoftTone(audioCtx, {
          type: "triangle",
          startFreq: 146.83,
          startTime: now,
          duration: 0.18,
          peakGain: 0.085,
          filterFreq: 620,
          pan
        });
      } else if (type === "spawnBN") {
        const notes = [
          { freq: 349.23, offset: 0.0,   dur: 0.12, gain: 0.095 },
          { freq: 277.18, offset: 0.105, dur: 0.12, gain: 0.10 },
          { freq: 196.0,  offset: 0.21,  dur: 0.24, gain: 0.115 }
        ];
        notes.forEach(n => {
          playSoftTone(audioCtx, {
            type: "sawtooth",
            startFreq: n.freq,
            startTime: now + n.offset,
            duration: n.dur,
            peakGain: n.gain,
            filterFreq: 860,
            pan
          });
        });
      } else if (type === "kingArrive") {
        const notes = [
          { freq: 392.0,  offset: 0.0,  dur: 0.13, gain: 0.16 },
          { freq: 293.66, offset: 0.11, dur: 0.13, gain: 0.17 },
          { freq: 207.65, offset: 0.22, dur: 0.30, gain: 0.20 }
        ];
        notes.forEach(n => {
          playSoftTone(audioCtx, {
            type: "sawtooth",
            startFreq: n.freq,
            startTime: now + n.offset,
            duration: n.dur,
            peakGain: n.gain,
            filterFreq: 950,
            pan
          });
        });
      }
    } catch {
      // Ignore audio errors
    }
  }

  KH.audio = {
    setVolume,
    getVolume,
    setMuted,
    isMuted,
    unlockFromGesture,
    tryAutoUnlock,
    play
  };
})();