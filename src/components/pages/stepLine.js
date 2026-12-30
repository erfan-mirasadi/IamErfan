// What moves the line of <Steps>. The same rules as in the house (blueprint/takeApart.js): a pause at
// every step, a hand anywhere on the picture takes the line, and it stays where one lets go of it.
export const LAST = 5;
const FIRST = 0.9; // seconds the wireframe stands there
const STEP = 1.9; // seconds for one step when it goes by itself
const REST = 0.5; // of them it stands still

const clamp = (v, low, high) => Math.min(Math.max(v, low), high);
const smooth = (t) => t * t * (3 - 2 * t);

/** `onStep`: the step that fills most of the picture has changed. */
export function startSteps(box, onStep) {
  const picture = box.firstElementChild;
  const images = [...picture.querySelectorAll("img")];
  const isCalm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let at = LAST;
  let shown = LAST;
  let playing = null; // seconds since it started to go by itself
  let way = null; // { from, to, t, seconds }: on the way to a step
  let down = null; // where a finger or the mouse went down
  let hand = null; // { step, x }: it holds the line
  let frame = 0;
  let before = 0;

  const write = () => {
    box.style.setProperty("--at", at.toFixed(4));
    box.style.setProperty("--x", at === LAST ? 1 : (at % 1).toFixed(4));
    const step = Math.round(at);
    if (step !== shown) onStep((shown = step));
  };
  const tick = (now) => {
    frame = 0;
    const dt = Math.min((now - before) / 1000, 0.05);
    before = now;
    if (hand) {
      at += (hand.step + hand.x - at) * (1 - Math.exp(-dt / 0.05));
    } else if (way) {
      way.t = Math.min(way.t + dt / way.seconds, 1);
      at = way.t === 1 ? way.to : way.from + (way.to - way.from) * smooth(way.t);
      if (way.t === 1) {
        if (way.isRewind) playing = -FIRST;
        way = null;
      }
    } else if (playing !== null) {
      playing += dt;
      const seconds = Math.max(playing, 0);
      const step = Math.floor(seconds / STEP);
      at = step >= LAST ? LAST : step + smooth(Math.min((seconds - step * STEP) / (STEP - REST), 1));
      if (at === LAST) playing = null;
    }
    write();
    if (hand || way || playing !== null) frame = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (frame) return;
    before = performance.now();
    frame = requestAnimationFrame(tick);
  };
  const goTo = (to) => {
    playing = hand = null;
    way = { from: at, to: clamp(to, 0, LAST), t: 0, seconds: isCalm ? 0.01 : 0.45 + 0.4 * Math.abs(to - at) };
    wake();
  };

  const press = (e) => {
    if (e.button) return;
    down = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const move = (e) => {
    if (e.pointerId !== down?.id) return;
    const across = e.clientX - down.x;
    if (!hand) {
      if (Math.abs(across) < 5 || Math.abs(across) < Math.abs(e.clientY - down.y)) return;
      picture.setPointerCapture(e.pointerId);
      playing = way = null;
      // no line to be seen: to the right it brings the next step, to the left the one before
      const isWhole = Math.abs(at - Math.round(at)) < 0.004;
      hand = { step: clamp(isWhole ? Math.round(at) - (across < 0 ? 1 : 0) : Math.floor(at), 0, LAST - 1), x: 0 };
    }
    const { left, width } = picture.getBoundingClientRect();
    hand.x = clamp((e.clientX - left) / width, 0, 1);
    wake();
  };
  const release = () => {
    down = null;
    if (!hand) return;
    const { step, x } = hand;
    hand = null;
    if (x > 0.94) goTo(step + 1);
    else if (x < 0.06) goTo(step);
  };
  const key = (e) => {
    if (e.key === "ArrowRight") goTo(Math.floor((way?.to ?? at) + 1.01));
    else if (e.key === "ArrowLeft") goTo(Math.ceil((way?.to ?? at) - 1.01));
  };

  // it starts when most of it can be seen, and not before all of its pictures are there
  let isGone = false;
  const seen = new IntersectionObserver(
    ([{ isIntersecting }]) => {
      if (!isIntersecting) return;
      seen.disconnect();
      Promise.all(images.map((image) => image.decode().catch(() => {}))).then(() => {
        if (isGone || hand || way || at !== LAST) return;
        way = { from: at, to: 0, t: 0, seconds: 1.1, isRewind: true };
        wake();
      });
    },
    { threshold: 0.6 },
  );
  if (!isCalm) seen.observe(picture);

  picture.addEventListener("pointerdown", press);
  picture.addEventListener("pointermove", move);
  picture.addEventListener("pointerup", release);
  picture.addEventListener("pointercancel", release);
  box.addEventListener("keydown", key);
  return {
    goTo,
    stop() {
      isGone = true;
      seen.disconnect();
      cancelAnimationFrame(frame);
      picture.removeEventListener("pointerdown", press);
      picture.removeEventListener("pointermove", move);
      picture.removeEventListener("pointerup", release);
      picture.removeEventListener("pointercancel", release);
      box.removeEventListener("keydown", key);
    },
  };
}
