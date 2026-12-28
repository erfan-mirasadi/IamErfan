// A setar and a tar without a recording: every note is a plucked string worked out in the browser
// (Karplus and Strong: a short burst of noise that runs around and loses its edge each time).

// A minor, like the music, from the open bass string to the top of the neck
const STEPS = [0, 2, 3, 5, 7, 8, 10];
export const SCALE = Array.from({ length: 22 }, (_, i) => 110 * 2 ** ((12 * Math.floor(i / 7) + STEPS[i % 7]) / 12));

// edge: how hard the strike is, strike: where on the string, ring: seconds until half as loud,
// body: what the bowl adds [Hz, dB, width]
const KINDS = {
  setar: { edge: 0.62, strike: 0.13, ring: 0.75, body: [[420, 7, 1.1]], level: 0.42 }, // a nail, a small wooden bowl
  tar: { edge: 0.85, strike: 0.09, ring: 0.5, body: [[330, 6, 1.3], [1250, 7, 0.9]], level: 0.4 }, // a brass pick, a skin
};

const notes = new Map(); // kind and frequency -> its sound, made when it is first played
const DULL = 0.28; // how much each turn takes off the edge

function makeNote(context, frequency, { edge, strike: place, ring }) {
  const rate = context.sampleRate;
  const size = Math.round(rate / frequency - DULL);
  // it is struck close to the bridge: bright, with a gap in its overtones
  let soft = 0;
  const burst = Float32Array.from({ length: size }, () => (soft += (Math.random() * 2 - 1 - soft) * edge));
  const strike = Math.max(1, Math.round(size * place));
  const line = burst.map((value, i) => value - burst[(i + size - strike) % size]);
  const keep = 0.5 ** (1 / (frequency * ring));
  const buffer = context.createBuffer(1, rate * 3, rate);
  const data = buffer.getChannelData(0);
  let before = 0;
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const at = i % size;
    const now = line[at];
    line[at] = ((1 - DULL) * now + DULL * before) * keep;
    before = now;
    data[i] = now * Math.min(1, i / 40) * Math.min(1, (data.length - i) / (rate * 0.4));
    peak = Math.max(peak, Math.abs(data[i]));
  }
  for (let i = 0; i < data.length; i++) data[i] /= peak;
  // a turn is a whole number of samples: the rest of the tuning is the speed it is played at
  return { buffer, speed: (frequency * (size + DULL)) / rate };
}

export function pluckString(kind, context, out, frequency, loudness, later) {
  const { body, level: full } = KINDS[kind];
  const name = `${kind} ${frequency}`;
  if (!notes.has(name)) notes.set(name, makeNote(context, frequency, KINDS[kind]));
  const gain = context.createGain();
  gain.gain.value = full * loudness;
  gain.connect(out);
  const bowl = body.reduce((next, [hertz, more, width]) => {
    const filter = Object.assign(context.createBiquadFilter(), { type: "peaking" });
    filter.frequency.value = hertz;
    filter.gain.value = more;
    filter.Q.value = width;
    filter.connect(next);
    return filter;
  }, gain);
  // two strings lie side by side, never exactly in tune, and the pick reaches the second one later
  const { buffer, speed } = notes.get(name);
  for (const [detune, wait, level] of [[Math.random() * 3 - 1.5, 0, 0.6], [3, 0.006, 0.42]]) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed * 2 ** (detune / 1200);
    const amount = context.createGain();
    amount.gain.value = level;
    source.connect(amount).connect(bowl);
    source.start(context.currentTime + later + wait);
  }
}
