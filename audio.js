window.AudioFX = (function () {
  let ctx = null;
  function getCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur, vol, type, delay) {
    const c = getCtx();
    if (!c || vol <= 0) return;
    const t0 = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.01, vol * 0.16), t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  const PATTERNS = {
    pop: [[520, 0.06, 'square', 0]],
    nota1: [[440, 0.07, 'square', 0]],
    nota2: [[587, 0.08, 'triangle', 0]],
    nota3: [[659, 0.08, 'square', 0]],
    nota4: [[784, 0.08, 'square', 0]],
    moneda: [[987, 0.06, 'square', 0], [1318, 0.14, 'square', 0.06]],
    comer: [[330, 0.06, 'triangle', 0], [440, 0.08, 'triangle', 0.06], [523, 0.09, 'triangle', 0.13]],
    reto: [[523, 0.08, 'square', 0], [659, 0.08, 'square', 0.08], [784, 0.09, 'square', 0.16], [1046, 0.2, 'square', 0.25]],
    evolucion: [[392, 0.09, 'square', 0], [523, 0.09, 'square', 0.09], [659, 0.09, 'square', 0.18], [784, 0.12, 'square', 0.27], [1046, 0.28, 'square', 0.39]],
    susto: [[220, 0.14, 'sawtooth', 0], [146, 0.22, 'sawtooth', 0.12]],
    bronce: [[440, 0.09, 'triangle', 0], [554, 0.14, 'triangle', 0.09]],
    plata: [[523, 0.09, 'square', 0], [659, 0.16, 'square', 0.09]],
    oro: [[587, 0.08, 'square', 0], [740, 0.08, 'square', 0.08], [880, 0.18, 'square', 0.16]],
    platino: [[659, 0.08, 'square', 0], [880, 0.08, 'square', 0.08], [1174, 0.22, 'square', 0.16]],
    leyenda: [[523, 0.08, 'square', 0], [659, 0.08, 'square', 0.08], [784, 0.08, 'square', 0.16], [1046, 0.1, 'square', 0.24], [1318, 0.28, 'square', 0.34]],
  };

  return {
    play(name, volumePct, muted) {
      if (muted || volumePct <= 0) return;
      const v = Math.min(1, Math.max(0, (volumePct ?? 70) / 100));
      const seq = PATTERNS[name] || PATTERNS.pop;
      seq.forEach(s => tone(s[0], s[1], v, s[2], s[3]));
    },
    vibrate(ms) {
      try {
        if (window.AndroidBridge && window.AndroidBridge.vibrate) window.AndroidBridge.vibrate(ms || 25);
      } catch (_) {}
    }
  };
})();
