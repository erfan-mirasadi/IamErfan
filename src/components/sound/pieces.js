// What one hears of the tar and the setar is a real player on a real instrument: one piece each, from the
// first stroke to the last one ringing out (scripts/strings, credits in README.md). Nothing is put together
// out of single notes. The visitor's hand lets it play, and a hand that leaves lets it fade.
// The recordings load once the visitor stands in front of the instruments, about 340 KB for the two.

const LEVEL = { tar: 0.8, setar: 0.9 }; // a little louder than the music of the house, and one like the other
const [COMES, GOES] = [0.05, 0.4]; // seconds, how fast it gets louder and how it dies away
const SILENT = 0.004;
// what the strings swing with: the deep do, the sol, the high do. Hz
const RANGES = [[95, 180], [180, 250], [250, 1100]];

const pieces = new Map(); // the instrument -> its piece

/** Brings the recordings into the house. Can be asked as often as one likes. */
export function loadPieces(context) {
  for (const kind of Object.keys(LEVEL)) {
    if (pieces.has(kind)) continue;
    const piece = { buffer: null, failed: false, source: null, at: 0, goal: 0, before: [0, 0, 0] };
    pieces.set(kind, piece);
    fetch(`/strings/${kind}.mp3`)
      .then((answer) => (answer.ok ? answer.arrayBuffer() : Promise.reject()))
      .then((bytes) => context.decodeAudioData(bytes))
      .then((buffer) => (piece.buffer = buffer))
      .catch(() => (piece.failed = true)); // no sound then
  }
}

function start(piece, kind, context, out) {
  piece.ears ??= new AnalyserNode(context, { fftSize: 2048, smoothingTimeConstant: 0 });
  piece.bins ??= new Uint8Array(piece.ears.frequencyBinCount);
  const source = new AudioBufferSourceNode(context, { buffer: piece.buffer });
  const gain = new GainNode(context, { gain: 0 });
  source.connect(piece.ears);
  source.connect(gain).connect(out);
  source.start(0, piece.at);
  Object.assign(piece, { source, gain: gain.gain, goal: 0, startedAt: context.currentTime - piece.at });
  source.onended = () => {
    gain.disconnect();
    if (piece.source !== source) return;
    Object.assign(piece, { source: null, at: 0, plays: piece.plays + 1 }); // it has come to its end
  };
}

/** Every frame. loudness: 0 = no hand on it. Returns how often it has been played to the end, or -1 as long as it cannot play. */
export function playPiece(kind, loudness, context, out) {
  const piece = pieces.get(kind);
  if (!piece?.buffer) return piece?.failed ? 1 : -1;
  piece.plays ??= 0;
  const now = context.currentTime;
  if (loudness > 0 && !piece.source) start(piece, kind, context, out);
  if (!piece.source) return piece.plays;
  if (loudness !== piece.goal) {
    piece.gain.cancelScheduledValues(now);
    piece.gain.setTargetAtTime(loudness * LEVEL[kind], now, loudness > piece.goal ? COMES : GOES);
    piece.goal = loudness;
  } else if (loudness === 0 && piece.gain.value < SILENT) {
    // it goes on from here when the hand comes back
    const { source } = piece;
    Object.assign(piece, { source: null, at: Math.max(now - piece.startedAt, 0) % piece.buffer.duration });
    source.stop();
  }
  return piece.plays;
}

/** The next visitor to sit down hears it from its first stroke. */
export function rewind(kind) {
  const piece = pieces.get(kind);
  if (piece && !piece.source) piece.at = 0;
}

/** Which strings have just been struck in the recording, 0..1 each, added to what still swings. */
export function strikes(kind, swing) {
  const piece = pieces.get(kind);
  if (!piece?.source || piece.gain.value < SILENT) return;
  const { ears, bins, before } = piece;
  ears.getByteFrequencyData(bins);
  const width = ears.context.sampleRate / ears.fftSize;
  RANGES.forEach(([from, to], s) => {
    let loud = 0;
    for (let i = Math.round(from / width); i <= to / width; i++) loud = Math.max(loud, bins[i]);
    if (loud > before[s] + 9 && loud > 90) swing[s] = Math.max(swing[s], Math.min((loud - 60) / 170, 1));
    before[s] = Math.max(loud, before[s] - 5);
  });
}
