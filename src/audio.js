export function createAudio({ onBlocked }) {
  const player = new Audio();
  let generation = 0;
  let gap;
  let context;

  function stop() {
    generation += 1;
    clearTimeout(gap);
    player.onended = null;
    player.onerror = null;
    player.pause();
  }

  function play(tracks, { delay = 0 } = {}) {
    stop();
    const current = generation;
    let index = 0;

    function next() {
      if (current !== generation) return;
      if (index === tracks.length) {
        stop();
        return;
      }
      player.src = tracks[index];
      index += 1;
      player.onended = player.onerror = () => {
        clearTimeout(gap);
        gap = setTimeout(next, 65);
      };
      player.play().catch((error) => {
        if (current !== generation) return;
        if (error.name === 'NotAllowedError') {
          stop();
          onBlocked();
        } else {
          clearTimeout(gap);
          gap = setTimeout(next, 65);
        }
      });
    }

    if (delay) gap = setTimeout(next, delay);
    else next();
  }

  function thud() {
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContext) return;
    context ??= new AudioContext();
    context.resume().then(() => {
      const time = context.currentTime;
      const tone = context.createOscillator();
      const level = context.createGain();
      tone.frequency.setValueAtTime(94, time);
      tone.frequency.exponentialRampToValueAtTime(62, time + 0.09);
      level.gain.setValueAtTime(0.0001, time);
      level.gain.exponentialRampToValueAtTime(0.047, time + 0.012);
      level.gain.exponentialRampToValueAtTime(0.0001, time + 0.105);
      tone.connect(level).connect(context.destination);
      tone.start(time);
      tone.stop(time + 0.12);
    }).catch(() => {});
  }

  return { play, stop, thud };
}
