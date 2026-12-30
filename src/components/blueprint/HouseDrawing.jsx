// The house in lines on one sheet, the map as an upright window sees it (scripts/wireframe/drawing.mjs).
// Drawn on the server: it is there with the first paint, and no script carries its numbers.
import drawing from "./drawing.json";
import eagle from "./eagle.json";
import { AREAS, DRAWING, FLOOR } from "./map/views.mjs";
import { onHood } from "./map/walk";
import { drawnIn, onScreen } from "../pages/house/wire";

const SHEET = `0 0 ${DRAWING.wide} ${DRAWING.high}`;
const POSE = drawnIn({ left: 0, top: 0, width: DRAWING.wide });
const MAIN = drawing.main.map(([path]) => path).join("");
const STROKES = drawing.main.length + drawing.fine.length;

const stroke = ([path, long], i) => (
  <path key={i} className={i < drawing.main.length ? "ink" : "ink fine"} style={{ "--stroke": i }} pathLength={long} d={path} />
);

/** Lays a flat picture into the drawing. spot: where a point of that picture is in the house. */
function laid(spot) {
  const [o, a, b] = [[0, 0], [1, 0], [0, 1]].map((point) => onScreen(POSE, spot(point)));
  return `matrix(${[a[0] - o[0], a[1] - o[1], b[0] - o[0], b[1] - o[1], ...o].map((v) => +v.toFixed(3)).join(" ")})`;
}
const ON_FLOOR = laid(([x, z]) => [x, FLOOR, z]); // meters in the house
const ON_HOOD = laid(onHood);

/**
 * All of it, for the house itself (blueprint/Plan.jsx): the pencil under the ink, every stroke of the pen,
 * the floor of each place, the body of the car on it, the visitor, and the bird in both sizes. The large
 * map shows the same bird (#eagle).
 */
export default function HouseDrawing() {
  return (
    <svg className="house-drawing" viewBox={SHEET} style={{ "--strokes": STROKES }} aria-hidden="true">
      <g className="floor" transform={ON_FLOOR}>
        {AREAS.map((area, i) => area && <rect key={i} style={{ "--place": i }} x={area[0]} y={area[1]} width={area[2] - area[0]} height={area[3] - area[1]} />)}
      </g>
      <path className="body" d={drawing.car} />
      <use className="pencil" href="#pen" />
      <g id="pen">{drawing.main.map(stroke)}</g>
      {drawing.fine.map((line, i) => stroke(line, drawing.main.length + i))}
      <g className="eagle" transform={ON_HOOD}>
        <g className="full">
          <path id="eagle" d={eagle.full} />
        </g>
        <path className="small" d={eagle.small} />
      </g>
      <g className="floor" transform={ON_FLOOR}>
        <g className="you">
          <path d="M0 0L-1.9 -3.4A3.9 3.9 0 0 1 1.9 -3.4Z" />
          <circle r="0.6" />
        </g>
      </g>
    </svg>
  );
}

/** Only what one reads when it is as large as a stamp: the corner of the pages around the house. */
export function SmallHouse() {
  return (
    <svg className="house-drawing" viewBox={SHEET} aria-hidden="true">
      <path id="house-lines" d={MAIN} />
      <path className="eagle" transform={ON_HOOD} d={eagle.small} />
    </svg>
  );
}

/** The same lines once more, in pencil: with them the house starts, before any of its files are there. */
export function PencilHouse() {
  return (
    <svg className="house-drawing" viewBox={SHEET} aria-hidden="true">
      <use href="#house-lines" />
    </svg>
  );
}
