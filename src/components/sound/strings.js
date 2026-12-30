// The tar sounds like a real one, because it is: single strokes of a recorded tar (scripts/strings,
// credits in README.md). Whatever note is asked for, the nearest recording is only a hair faster or
// slower. They load once the visitor stands in front of the instruments. The setar has the same tuning
// and borrows them: what makes it a setar is the thin wood and the fingernail, see KINDS.

// the file and how high it really sounds
const RECORDINGS = [
  ["c3", 130.9],
  ["c3-open", 130.8],
  ["g3", 195.7],
  ["bb3", 232.6],
  ["c4", 261.4],
  ["eb4", 310.7],
  ["ab4", 412.3],
  ["db5", 553.7],
];
const LEVEL = 0.62;
const DEEP = 190; // Hz: below this it is the deep do pair. The microphone heard mostly the octave string of it
// the setar has no skin under its bridge: less body, more wire, and it is quieter and shorter
const KINDS = { tar: {}, setar: { level: 0.8, body: 230, wire: [2400, 5], rings: 0.55 } };
const REACH = 4.2; // semitones: a recording further away than this no longer sounds like a tar

// Abu Ata: the scale of Shur on G, but everything circles around the C, which is the open high string of
// a tar tuned do-sol-do. In cents above C. The A lies between the keys of a piano.
const MODE = [0, 200, 300, 500, 700, 840, 1000];
const LOWEST = 130.8;
/** How high a step of the scale sounds: 0 is the deep C, 4 the G above it, 7 the next C. */
export const hertz = (step) => LOWEST * 2 ** (Math.floor(step / 7) + MODE[((step % 7) + 7) % 7] / 1200);

const files = new Map(); // name -> its bytes, then its sound

/** Brings the recordings into the house, about 145 KB. Can be asked as often as one likes. */
export function loadStrings() {
  if (files.size) return;
  for (const [name] of RECORDINGS) {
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
    file.failed = true; // no sound then, the strings still move
  }
}

/** Gets the notes ready to be played. */
export function tuneStrings(context) {
  loadStrings();
  for (const file of files.values()) open(context, file);
}

/** All of them are here, or as many as will ever come. */
export const inTune = () => files.size > 0 && [...files.values()].every(({ buffer, failed }) => buffer || failed);

const ringing = new Map(); // instrument and string -> what still sounds on it
let turn = 1; // the pick goes down and up again
let count = 0;

/** The recording for a stroke. Down and up never use the same one twice in a row if there is a choice. */
function recordingFor(frequency, down) {
  const near = RECORDINGS.map(([name, pitch]) => ({ file: files.get(name), pitch, apart: Math.abs(12 * Math.log2(frequency / pitch)) }))
    .filter(({ file }) => file?.buffer)
    .sort((a, b) => a.apart - b.apart);
  if (!near.length || near[0].apart > REACH) return null; // the right one has not arrived yet
  const same = near.filter(({ apart }) => apart < near[0].apart + 0.3);
  if (same.length > 1) return same[count++ % same.length];
  return !down && near[1]?.apart < REACH ? near[1] : near[0];
}

/** up: which way the pick goes. Left out, it goes down and up in turn. */
export function pluckString({ kind, string, frequency, loudness, later, up }, context, out) {
  turn = -turn;
  const down = up === undefined ? turn > 0 : !up;
  const recording = recordingFor(frequency, down);
  if (!recording) return;
  const { file, pitch } = recording;
  const now = context.currentTime + later;
  // no two strokes are the same: a hair of pitch, of force and of where the pick hits
  const speed = (frequency / pitch) * 2 ** ((Math.random() * 6 - 3) / 1200);
  const { level = 1, body, wire, rings } = KINDS[kind];
  const force = LEVEL * level * (0.35 + 0.65 * loudness) * (down ? 1 : 0.86) * (0.94 + Math.random() * 0.12);
  const tone = context.createBiquadFilter();
  tone.type = "lowpass";
  tone.Q.value = 0.3;
  tone.frequency.value = Math.min((3200 + 9500 * loudness ** 1.5) * (down ? 1 : 0.8), 16000); // soft strokes are dark ones
  const gain = context.createGain();
  gain.gain.value = force;
  const source = context.createBufferSource();
  source.buffer = file.buffer;
  source.playbackRate.value = speed;
  let end = source.connect(tone);
  if (frequency < DEEP) end = end.connect(new BiquadFilterNode(context, { type: "peaking", frequency, Q: 1.1, gain: 11 }));
  if (body) end = end.connect(new BiquadFilterNode(context, { type: "highpass", frequency: Math.min(body, frequency), Q: 0.6 }));
  if (wire) end = end.connect(new BiquadFilterNode(context, { type: "peaking", frequency: wire[0], Q: 0.8, gain: wire[1] }));
  if (rings) gain.gain.setTargetAtTime(0, now + 0.12, rings);
  end.connect(gain).connect(out);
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
