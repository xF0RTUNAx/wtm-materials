// Музыка ожидания боя (Mark 2026-11-29: «трек Маклеода про лифт… в ожиданиях загрузки карты после нажатия в бой, пока закрыты створки…
// плавно появляться и исчезать, и чтобы не был слишком громко»): «Local Forecast - Elevator», Kevin MacLeod (incompetech.com), CC BY 4.0 -
// первые 95 с, затухание в конце, моно (sounds/wait_elevator.mp3). Играет потоком из <audio> (почти без памяти), громкость - свой
// GainNode (на iPhone громкость <audio> не меняется). Звук выключен - молчит. Новая страница без нажатия (перезагрузка под карту) -
// Safari звук не даст: тогда без музыки.
export function createWaitMusic(url, isMuted, getVol) {
  const K = 0.22; // доля общей громкости игры
  let el = null, ctx = null, g = null, on = false, stopT = 0;
  function ensure() {
    if (el) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      el = new Audio(url); el.loop = true; el.preload = 'auto';
      ctx = new AC(); g = ctx.createGain(); g.gain.value = 0; ctx.createMediaElementSource(el).connect(g); g.connect(ctx.destination);
      return true;
    } catch (_) { el = null; return false; }
  }
  return {
    start() {
      if (on || isMuted() || !ensure()) return;
      clearTimeout(stopT); on = true;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      try { el.currentTime = 0; } catch (_) { /* ещё не загружен */ }
      const t = ctx.currentTime, v = K * Math.max(0, Math.min(1, getVol()));
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 1.5); // плавное появление
      const p = el.play(); if (p && p.catch) p.catch(() => { on = false; }); // без нажатия на странице - нельзя
    },
    stop() {
      if (!on || !ctx) return; on = false;
      const t = ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 1.2); // плавный уход
      stopT = setTimeout(() => { try { el.pause(); } catch (_) { /* нет */ } if (ctx.suspend) ctx.suspend().catch(() => {}); }, 1300);
    },
  };
}
