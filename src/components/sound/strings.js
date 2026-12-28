// The setar and the tar sound like the real ones, because they are: single notes of two recordings
// (scripts/strings, credits in README.md). Every other pitch is the nearest of them, played a
// little faster or slower. They only load once the visitor stands in front of the instruments.

// A minor, like the music, from a low A up
const STEPS = [0, 2, 3, 5, 7, 8, 10];
export const SCALE = Array.from({ length: 22 }, (_, i) => 110 * 2 ** ((12 * Math.floor(i / 7) + STEPS[i % 7]) / 12));

const KINDS = {
  setar: { level: 0.62, notes: [["setar-low", 217.4], ["setar-mid", 244.6], ["setar-high", 436.6]] },
  tar: { level: 0.8, notes: [["tar", 294.4]] },
};

const files = new Map(); // name -> its bytes, then its sound

/** Brings the recordings into the house, about 100 KB. Can be asked as often as one likes. */
export function loadStrings() {
  if (files.size) return;
  for (const [name] of Object.values(KINDS).flatMap(({ notes }) => notes)) {
    const file = { buffer: null, opening: false };
    file.bytes = fetch(`/strings/${name}.mp3`)
      .then((answer) => (answer.ok ? answer.arrayBuffer() : null))
      .catch(() => null);
    files.set(name, file);
  }
}

async function open(context, file) {
  if (file.opening) return;
  file.opening = true;
  try {
    const buffer = await context.decodeAudioData(await file.bytes);
    // mp3 puts a breath of silence in front: the note has to sound the moment the string moves
    const data = buffer.getChannelData(0);
    let first = 0;
    while (first < data.length && Math.abs(data[first]) < 0.02) first++;
    file.start = Math.max(first / buffer.sampleRate - 0.002, 0);
    file.buffer = buffer;
  } catch {
    // no sound then, the strings still move
  }
}

/** Gets the notes ready to be played. */
export function tuneStrings(context) {
  loadStrings();
  for (const file of files.values()) open(context, file);
}

const ringing = new Map(); // instrument and string -> what still sounds on it
let turn = 1; // the pick goes down and up again

export function pluckString({ kind, string, frequency, loudness, later }, context, out) {
  const { level, notes } = KINDS[kind];
  const apart = ([, hertz]) => Math.abs(Math.log(frequency / hertz));
  const [name, hertz] = notes.reduce((best, note) => (apart(note) < apart(best) ? note : best));
  const file = files.get(name);
  if (!file?.buffer) return;
  const now = context.currentTime + later;
  turn = -turn;
  // no two strokes are the same: a hair of pitch, of force and of where the pick hits
  const speed = (frequency / hertz) * 2 ** ((Math.random() * 6 - 3) / 1200);
  const force = level * (0.35 + 0.65 * loudness) * (turn > 0 ? 1 : 0.86) * (0.94 + Math.random() * 0.12);
  const tone = context.createBiquadFilter();
  tone.type = "lowpass";
  tone.Q.value = 0.3;
  tone.frequency.value = Math.min((3200 + 9500 * loudness ** 1.5) * (turn > 0 ? 1 : 0.8), 16000); // soft strokes are dark ones
  const gain = context.createGain();
  gain.gain.value = force;
  const source = context.createBufferSource();
  source.buffer = file.buffer;
  source.playbackRate.value = speed;
  source.connect(tone).connect(gain).connect(out);
  source.start(now, file.start);
  // a string can only do one thing at a time: the new stroke ends the last one
  const place = `${kind} ${string}`;
  const last = ringing.get(place);
  if (last) {
    last.gain.setTargetAtTime(0, now, 0.012);
    last.source.stop(now + 0.1);
  }
  const mine = { gain: gain.gain, source };
  ringing.set(place, mine);
  source.onended = () => {
    if (ringing.get(place) === mine) ringing.delete(place);
    gain.disconnect();
  };
}
