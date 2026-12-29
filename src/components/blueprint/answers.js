import { Vector3 } from "three";
import { SIGNS, known } from "../portfolio3d/touch";
import { look } from "./state";

// Some things in the house answer to a touch. What gives them away is a mark of the same pen that
// drew the house: three short strokes, like the ones around a bell in a drawing. It only comes when
// the visitor stands still, for one thing at a time, and never again for a thing they have touched.
// Until the first touch there is a word beside it. The strings of the open tar have the same strokes on
// both sides.
const STILL = 1000; // ms without scrolling before the first one
const STAY = 3000; // as long as the strokes in blueprint.css
const PAUSE = 1700;
const EDGE = 44; // px that stay free around the page
const TOP = 24;
const CORNER = 170; // px: the plan of the house on the right, the buttons above
const APART = 95; // px from the name of something that can be opened

const STRINGS = { what: "tar", at: null, word: "play" };

const _spot = new Vector3();
const mark = { sign: null, until: 0, next: 0, last: -1, movedAt: 0, place: 0 };

/** Where on the page a sign is now, or null if there is no room for a mark. */
function spotOf(sign, camera, { width, height }) {
  const { x, y, z } = _spot.copy(sign.at).project(camera);
  if (z > 1) return null;
  const [left, top] = [(x * 0.5 + 0.5) * width, (0.5 - y * 0.5) * height];
  if (sign === STRINGS) return [left, top]; // the camera stands there for them, and the plan is away
  if (left < EDGE || left > width - EDGE - 50 || top < TOP || top > height - EDGE * 2) return null;
  if (left > width - CORNER && (top > height - CORNER * 1.3 || top < CORNER * 0.5)) return null;
  if (left < CORNER * 1.3 && top < CORNER * 0.6) return null; // the music and the name of the song
  if (look.lenses.some((lens, i) => i > 0 && lens.aim > 0 && Math.hypot(lens.x - left, lens.y - top) < APART)) return null;
  return [left, top];
}

const suits = (sign, place, night) =>
  !known.has(sign.what) && (sign.when?.() ?? true) && place >= (sign.from ?? 0) && place <= sign.to && (sign.night === undefined || (sign.night ? night > 0.6 : night < 0.4));

/** Every frame. `hovered`: what the pointer rests on, its mark comes at once and sits at the pointer.
    `play`: the strings of the tar while it is open, nothing else answers then. */
export function showAnswers({ free, play, place, night, hovered, camera, size, now }) {
  const el = document.getElementById("answers");
  if (Math.abs(place - mark.place) > 2e-4) mark.movedAt = now;
  mark.place = place;
  if (!el || !(free || play)) {
    if (el) el.dataset.on = "false";
    return void (mark.sign = null);
  }

  if (hovered && !known.has(hovered) && mark.sign?.what !== hovered) {
    mark.sign = { what: hovered, pointer: true };
    mark.until = now + STAY;
    el.dataset.on = "false";
    void el.offsetWidth; // the strokes start again
  }
  if (play && mark.sign !== STRINGS) mark.sign = null;
  const { sign } = mark;
  if (!sign && play) {
    if (now < mark.next || known.has(STRINGS.what)) return;
    STRINGS.at = play;
    [mark.sign, mark.until] = [STRINGS, now + STAY];
  } else if (!sign) {
    if (now < mark.next || now - mark.movedAt < STILL) return;
    for (let i = 1; i <= SIGNS.length; i++) {
      const at = (mark.last + i) % SIGNS.length;
      if (!suits(SIGNS[at], place, night) || !spotOf(SIGNS[at], camera, size)) continue;
      [mark.sign, mark.last, mark.until] = [SIGNS[at], at, now + STAY];
      break;
    }
    if (!mark.sign) return void (mark.next = now + 400);
  }
  const spot = mark.sign.pointer ? [look.pointer.x, look.pointer.y] : spotOf(mark.sign, camera, size);
  const over = now > mark.until || (mark.sign === STRINGS && !play) || known.has(mark.sign.what) || (mark.sign.pointer ? hovered !== mark.sign.what : mark.movedAt === now);
  if (!spot || over) {
    mark.sign = null;
    mark.next = now + PAUSE;
    if (el.dataset.on !== "false") el.dataset.on = "false";
    return;
  }
  el.style.transform = `translate3d(${spot[0].toFixed(1)}px, ${spot[1].toFixed(1)}px, 0)`;
  if (el.dataset.on !== "true") {
    const { word } = mark.sign;
    el.querySelector("span").textContent = word ?? "touch";
    el.dataset.first = Boolean(word) || known.size === 0;
    el.dataset.around = mark.sign === STRINGS;
    el.dataset.on = "true";
  }
}
