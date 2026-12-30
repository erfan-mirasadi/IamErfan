// What the tar and the setar play under the visitor's hand: a small chahar mezrab, written for this
// house. The strings are tuned do-sol-do, and every figure is three strokes, right-left-right: the two
// deep do strings or the sol give the beat, the high do pair answers it twice. The melody moves through
// that, now on the sol string, now on the high one, and the open strings never stop.

// One row is a bar, two figures. A stroke is a step of the scale (strings.js) and the way the pick goes:
// v is rast, down and strong, ^ is chap, back up and lighter.
// Steps 0 to 3 lie on the deep do pair, 4 to 6 on the sol string, from 7 up on the high do pair.
const PIECE = `
  0v 7^ 7v  4v 7^ 7v
  0v 7^ 7v  4v 7^ 7v

  0v 7^ 7v  6v 7^ 7v
  5v 7^ 7v  4v 7^ 7v
  0v 7^ 7v  6v 7^ 7v
  5v 7^ 7v  6v 7^ 7v

  0v 8^ 8v  4v 7^ 7v
  0v 9^ 9v  4v 8^ 7v
  0v 8^ 9v  4v 8^ 7v
  0v 7^ 7v  4v 7^ 7v

  0v 9^ 10v  4v 11^ 11v
  0v 11^ 11v  4v 10^ 9v
  0v 10^ 10v  4v 9^ 8v
  0v 9^ 9v  4v 8^ 7v
  0v 11^ 12v  4v 11^ 10v
  0v 10^ 11v  4v 10^ 9v
  0v 9^ 10v  4v 9^ 8v
  0v 8^ 9v  4v 8^ 7v

  6v 7^ 7v  5v 7^ 7v
  6v 7^ 7v  4v 7^ 7v
  5v 7^ 7v  6v 7^ 7v
  0v 7^ 7v  4v 7^ 7v
`;
export const FIGURE = 3; // strokes
const AGAIN = 12; // when it comes around, it leaves out the first two bars

const STROKES = PIECE.trim()
  .split(/\s+/)
  .map((mark, i) => {
    const step = parseInt(mark, 10);
    const up = mark.endsWith("^");
    const beat = i % FIGURE === 0;
    // the beat is the loudest, the melody stands in front of the open strings
    return { step, up, force: beat ? 1 : step === 7 ? 0.6 : up ? 0.78 : 0.9 };
  });

/** The string a step lies on: 0 the deep do, 1 the sol, 2 the high do. */
export const stringOf = (step) => (step < 4 ? 0 : step < 7 ? 1 : 2);

const BREATH = 0.35; // seconds without a stroke, then it starts at the beat again
const PATIENCE = 6; // and then from the beginning
let at = 0;
let last = -1e9;

/** The next stroke, for this moment in seconds. Both instruments share the piece: one goes on where the other stopped. */
export function nextStroke(now) {
  if (now - last > PATIENCE) at = 0;
  else if (now - last > BREATH) at -= at % FIGURE;
  last = now;
  const stroke = STROKES[at];
  at = at + 1 < STROKES.length ? at + 1 : AGAIN;
  return stroke;
}

/** What one hears when the tar is picked up: how it is tuned, do-sol-do, and the first bar. [step, seconds] */
export const HELLO = [[0, 0], [4, 0.16], [7, 0.32], ...STROKES.slice(0, 7).map(({ step }, i) => [step, 0.9 + i * 0.13])];
