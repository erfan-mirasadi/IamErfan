// The song, in pieces of a few seconds. An <audio> element would be less to write, but the moment it starts
// Chrome tells the computer what is playing now, and on a Mac that holds up the pictures for two seconds.
// Nothing else has to know where to cut: every frame of the file is as long as the next one and needs none
// of its neighbours. It was made with ffmpeg -ar 48000 -c:a libmp3lame -b:a 160k -reservoir 0 -write_xing 0
// -id3v2_version 0 -map_metadata -1.
const FILE = "/music/roscoe.mp3";
const FRAMES = 11868;
const BYTES = 480; // of a frame
const SECONDS = 1152 / 48000;
const PIECE = 400; // frames, 9.6 seconds
const SPARE = 4; // frames more on both sides: a decoder needs a moment to get into the music

export function createTrack(context, out) {
  let first = 0; // the frame the next piece begins with
  let next = 0; // and when it has to be heard
  let queue = null;

  async function add() {
    const from = Math.max(first - SPARE, 0);
    const to = Math.min(first + PIECE, FRAMES);
    let buffer;
    try {
      const [start, end] = [from * BYTES, (to + SPARE) * BYTES];
      const answer = await fetch(FILE, { headers: { Range: `bytes=${start}-${end - 1}` } });
      if (!answer.ok) throw new Error(answer.status);
      const bytes = await answer.arrayBuffer();
      buffer = await context.decodeAudioData(answer.status === 206 ? bytes : bytes.slice(start, end)); // not every server cuts
    } catch {
      await new Promise((again) => setTimeout(again, 2000)); // the line is gone: silence until it is back
      return add();
    }
    const long = (to - first) * SECONDS;
    const source = new AudioBufferSourceNode(context, { buffer });
    source.connect(out);
    source.onended = more;
    next = Math.max(next, context.currentTime + 0.05);
    source.start(next, (first - from) * SECONDS, long);
    next += long;
    first = to % FRAMES;
  }

  const more = () => (queue = queue.then(add));

  /** From here on it goes round and round, and stands still whenever the context does. */
  return function start() {
    queue ??= add().then(add); // while one piece is heard the next one is there
  };
}
