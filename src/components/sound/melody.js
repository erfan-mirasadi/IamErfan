import { clock } from "./sound";

// What the tar and the setar play under the visitor's hand: a small chahar mezrab, written for this
// house. The strings are tuned do-sol-do, and every figure is three strokes, right-left-right. The hand
// only starts it and keeps it going: the time is always the same, and so is the order of the notes.

// One row is a bar, two figures. A stroke is a step of the scale (strings.js) and the way the pick goes:
// v is rast, down and strong, ^ is chap, back up and lighter.
// Steps 0 to 3 lie on the deep do pair, 4 to 6 on the sol string, from 7 up on the high do pair.
// The melody stands on the beat. Up there the open sol answers it, on the sol string the high do pair does.
const PIECE = `
  0v 7^ 7v  4v 7^ 7v
  0v 7^ 7v  4v 7^ 7v

  0v 7^ 7v  7v 4^ 8v
  9v 4^ 9v  8v 4^ 7v
  0v 8^ 8v  8v 4^ 7v
  6v 7^ 7v  4v 7^ 7v

  0v 7^ 7v  7v 4^ 8v
  9v 4^ 9v  8v 4^ 7v
  6v 7^ 7v  8v 4^ 7v
  0v 7^ 7v  4v 7^ 7v

  0v 9^ 9v  10v 4^ 10v
  11v 4^ 11v  10v 4^ 9v
  10v 4^ 10v  9v 4^ 8v
  9v 4^ 8v  0v 7^ 7v

  0v 11^ 11v  12v 4^ 11v
  10v 4^ 11v  10v 4^ 9v
  8v 4^ 9v  8v 4^ 7v
  0v 7^ 7v  4v 7^ 7v

  6v 7^ 7v  5v 7^ 7v
  6v 7^ 7v  4v 7^ 7v
  5v 7^ 7v  6v 7^ 7v
  0v 7^ 7v  4v 7^ 7v
`;
const FIGURE = 3; // strokes
const BAR = 2 * FIGURE;
const INTRO = 2 * BAR; // only the first time
const STROKE = 0.15; // seconds from one to the next

const STROKES = PIECE.trim()
  .split(/\s+/)
  .map((mark, i) => {
    const step = parseInt(mark, 10);
    const up = mark.endsWith("^");
    const beat = i % FIGURE === 0;
    // the melody stands in front of the open strings
    return { step, up, force: beat ? 1 : step === 7 || step === 4 ? 0.42 : up ? 0.7 : 0.8 };
  });

/** The string a step lies on: 0 the deep do, 1 the sol, 2 the high do. */
export const stringOf = (step) => (step < 4 ? 0 : step < 7 ? 1 : 2);

const HOLD = 1.1; // seconds a hand may rest on the instrument before the music comes to its end
const SLIP = 0.3; // seconds it may slip off
const AHEAD = 0.15; // seconds: the strokes are set before they sound, so a slow picture cannot shake them
const FORGETS = 5; // seconds of silence, then it starts from the beginning

/** One player for both instruments: the time goes on when the hand goes from one to the other. */
export function createPlayer() {
  let on = null; // the instrument it plays
  let at = 0; // the next stroke
  let next = -1e9; // when that one sounds, on the clock of the sound card
  let until = 0; // the hand has kept it going until then
  let owed = 0; // strokes it plays in any case: whoever starts it hears a whole bar
  let loud = 0.8;
  return {
    /** The hand moves on this instrument. haste: 0..1, a faster hand is a little louder and nothing else. */
    keep(instrument, haste, seconds = HOLD) {
      const now = clock();
      if (now === null) return;
      if (!on) {
        // it goes on with the bar where it stopped, and stays in time if that was a moment ago
        if (now - next > FORGETS) at = 0;
        next = Math.max(now, next);
        owed = BAR;
      }
      on = instrument;
      until = Math.max(until, now + seconds);
      loud += (0.72 + 0.28 * haste - loud) * 0.08;
    },
    /** The hand has left them. */
    rest() {
      const now = clock();
      if (on && now !== null) until = Math.min(until, now + SLIP);
    },
    /** Every frame. */
    play() {
      const now = clock();
      if (now === null || !on) return;
      if (next < now - 0.3) next = now; // the page was asleep
      while (next < now + AHEAD) {
        if (next > until && owed <= 0 && at % BAR === 0) {
          // it never breaks off: the last thing one hears is the do, on the beat
          on.strike({ step: 0, force: 0.8 * loud, at: next });
          on.strike({ step: 7, force: 0.5 * loud, at: next + 0.03 });
          next += BAR * STROKE;
          on = null;
          return;
        }
        const { step, up, force } = STROKES[at];
        on.strike({ step, up, force: force * loud, at: next });
        at = at + 1 < STROKES.length ? at + 1 : INTRO;
        next += STROKE;
        owed--;
      }
    },
    /** The visitor walks away. */
    stop() {
      on = null;
      at = 0;
      next = -1e9;
      until = 0;
    },
  };
}
