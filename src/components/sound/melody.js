// What the tar plays under the visitor's hand. The strokes are theirs, the notes come from here: a small
// piece in Abu Ata, written for this house. The high string carries it, the two deeper ones answer.

// step of the scale (see strings.js, 7 is the C of the high string), beats, and a way to play it:
// "lean" falls into the note from the one above, "roll" is three quick strokes
const PIECE = [
  // it circles around the C and comes to rest on the A in between the keys
  [7, 2], [8, 1], [7, 2], [6, 1],
  [7, 3, "lean"], [6, 1], [7, 1], [8, 1],
  [7, 2], [6, 1], [7, 1], [6, 1], [5, 1],
  [6, 1, "lean"], [5, 1], [6, 1], [5, 3, "roll"],

  [7, 2], [8, 1], [9, 2], [8, 1],
  [9, 1, "lean"], [8, 1], [7, 1], [8, 3],
  [7, 2], [8, 1], [7, 1], [6, 1], [7, 1],
  [6, 1, "lean"], [7, 1], [6, 1], [5, 3, "roll"],

  // up into Hejaz, where the voice would call
  [8, 2], [9, 1], [10, 2], [9, 1],
  [11, 3, "roll"], [10, 1], [11, 1], [12, 1],
  [11, 1, "lean"], [10, 1], [9, 1], [8, 3],
  [9, 2], [10, 1], [9, 1], [8, 1], [9, 1],
  [8, 1, "lean"], [9, 1], [8, 1], [7, 3, "roll"],

  // and home to the G
  [8, 2], [7, 1], [6, 1], [7, 1], [6, 1],
  [5, 2], [6, 1], [5, 1], [6, 1], [5, 1],
  [4, 6, "roll"],
];
const BEAT = 0.2; // seconds
const PATIENCE = 6; // seconds without a stroke, then it starts from the beginning

/** What one hears when the tar is picked up: all strings, then a few notes down the neck. [string, step, seconds] */
export const HELLO = [[0, 0, 0], [1, 4, 0.07], [2, 7, 0.14], [2, 8, 0.62], [2, 9, 0.8], [2, 8, 0.98], [2, 6, 1.16], [2, 7, 1.36], [1, 4, 1.4], [0, 0, 1.44]];

export function createMelody() {
  let at = -1;
  let since = -1e9; // when its note began
  let last = -1e9;
  return {
    /**
     * The note for a stroke at this moment. A quick hand does not run through the piece: it repeats the
     * note for as long as it lasts, the way a tar holds a long tone. A slow one gets a new note every time.
     */
    next(now) {
      if (now - last > PATIENCE) at = -1;
      last = now;
      const fresh = at < 0 || now - since >= PIECE[at][1] * BEAT * 0.86;
      if (fresh) {
        at = (at + 1) % PIECE.length;
        since = now;
      }
      const [step, , way] = PIECE[at];
      return { step, way: fresh ? way : undefined, fresh };
    },
  };
}
