// How far the visitor scrolls for every part of the camera path (which runs from 0 to 10).
// Not every part is worth the same: outside there is time to look at the house, and at the
// end the camera nearly stops, so the projects can be looked at before the last page comes.
const PARTS = [
  // [screens scrolled, place on the path]
  [0, 0],
  [1.9, 0.566], // past the car and through the window (opening.js)
  [9.9, 9.58], // through the rooms
  [12.2, 9.87], // in front of the projects
  [13, 10], // the last page
];
const LAST = PARTS.length - 1;
const LENGTH = PARTS[LAST][0];
export const PAGES = LENGTH + 1;

// one smooth curve through all parts that never runs backwards (monotone cubic)
const steps = PARTS.slice(1).map(([x, y], i) => (y - PARTS[i][1]) / (x - PARTS[i][0]));
const slopes = PARTS.map((_, i) => {
  if (i === 0 || i === LAST) return steps[i === 0 ? 0 : LAST - 1];
  const [before, after] = [steps[i - 1], steps[i]];
  return (2 * before * after) / (before + after);
});

/** scroll 0..1 -> place on the camera path 0..10 */
export function placeAt(scroll) {
  const x = Math.min(Math.max(scroll, 0), 1) * LENGTH;
  let i = 0;
  while (i < LAST - 1 && x > PARTS[i + 1][0]) i++;
  const [[x0, y0], [x1, y1]] = [PARTS[i], PARTS[i + 1]];
  const wide = x1 - x0;
  const t = (x - x0) / wide;
  const s = 1 - t;
  return s * s * (1 + 2 * t) * y0 + t * s * s * wide * slopes[i] + t * t * (3 - 2 * t) * y1 - t * t * s * wide * slopes[i + 1];
}

/** and back: where to scroll for a place on the path */
export function scrollFor(place) {
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (placeAt(middle) < place) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}
