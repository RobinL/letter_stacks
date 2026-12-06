export function createAudio({ onBlocked }) {
  const player = new Audio();
  let generation = 0;
  let gap;

  function stop() {
    generation += 1;
    clearTimeout(gap);
    player.onended = null;
    player.onerror = null;
    player.pause();
  }

  function play(tracks, { delay = 0, onComplete } = {}) {
    stop();
    const current = generation;
    let index = 0;

    function next() {
      if (current !== generation) return;
      if (index === tracks.length) {
        stop();
        onComplete?.();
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

  return { play, stop };
}
