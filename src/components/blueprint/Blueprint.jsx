"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useScroll } from "@react-three/drei";
import {
  Box3,
  CustomBlending,
  MathUtils,
  Matrix4,
  NormalBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Quaternion,
  Raycaster,
  SrcAlphaFactor,
  Vector2,
  Vector3,
  ZeroFactor,
} from "three";
import { BlueprintEffect } from "./BlueprintEffect";
import { THINGS } from "./things";
import { getUi, look, setUi, subscribeUi, UNDRAWING } from "./state";
import { showAnswers } from "./answers";
import { closeMaking, dragLine, dropLine, forgetMaking, openMaking, stepMaking } from "./takeApart";
import { isWaiting, placeNow } from "../portfolio3d/journey";
import { paintProgress } from "../portfolio3d/loading/pictures";
import { daylight } from "../portfolio3d/daylight/daylight";
import { facadeUniforms } from "../portfolio3d/daylight/facade";
import { copyOf } from "../portfolio3d/daylight/bakedLight";
import { firstPictureIsDone } from "../portfolio3d/loading/sceneLoader";
import { answer, speakerCovers, touch, wouldAnswer } from "../portfolio3d/touch";

const WAVE_REACH = 58; // meters: further than anything in the house
const IDLE = 2600; // ms without moving, then the lens closes and leaves the picture alone
const DRAWING = 0.85; // seconds: the house never draws itself faster, even if everything is there
const damp = (from, to, smoothing, dt) => from + (to - from) * (1 - Math.exp(-dt / smoothing));

const _box = new Box3();
const _toNode = new Matrix4();
const _point = new Vector3();
const _mouse = new Vector2();
const _raycaster = new Raycaster();

/** The bounds of a node in its own space, so a tilted screen gets a tight box. */
function boundsOf(node) {
  if (node.userData.bounds) return node.userData.bounds;
  node.updateWorldMatrix(true, true);
  const inverse = node.matrixWorld.clone().invert();
  const bounds = new Box3();
  node.traverse((object) => {
    if (!object.isMesh) return;
    object.geometry.computeBoundingBox();
    _toNode.multiplyMatrices(inverse, object.matrixWorld);
    bounds.union(_box.copy(object.geometry.boundingBox).applyMatrix4(_toNode));
  });
  const center = bounds.getCenter(new Vector3()).applyMatrix4(node.matrixWorld);
  const corner = bounds.max.clone().applyMatrix4(node.matrixWorld);
  return (node.userData.bounds = { center, radius: center.distanceTo(corner) });
}

/** One ball around everything a thing is made of. */
const _span = new Vector3();
function ballOf(nodes) {
  const [first, ...rest] = nodes.map(boundsOf);
  return rest.reduce((ball, { center, radius }) => {
    const apart = _span.copy(center).sub(ball.center).length();
    const wide = Math.max((apart + ball.radius + radius) / 2, ball.radius, radius);
    return { center: ball.center.clone().addScaledVector(_span, apart ? (wide - ball.radius) / apart : 0), radius: wide };
  }, first);
}

/**
 * The spot where the hole of a thing sits: its middle, a `pin` on its picture (0..1 across and
 * down) or a place in the space of the thing itself (three numbers).
 */
function spotOf(node, pin) {
  if (!pin) return boundsOf(node).center;
  if (node.userData.pin === pin) return node.userData.spot;
  node.userData.pin = pin;
  if (pin.length === 3) return (node.userData.spot = new Vector3(...pin).applyMatrix4(node.matrixWorld));
  const { uv, position } = node.geometry.attributes;
  const u = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
  const v = Array.from({ length: uv.count }, (_, i) => uv.getY(i));
  const [left, right, top, bottom] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)];
  // the glass is flat: its corners give the place of any point on it
  const corner = (x, y) => {
    let best = 0;
    let closest = Infinity;
    for (let i = 0; i < u.length; i++) {
      const far = Math.hypot((u[i] - left) / (right - left) - x, (v[i] - top) / (bottom - top) - y);
      if (far < closest) [best, closest] = [i, far];
    }
    return new Vector3().fromBufferAttribute(position, best);
  };
  const start = corner(0, 0);
  const across = corner(1, 0).sub(start).multiplyScalar(pin[0]);
  const down = corner(0, 1).sub(start).multiplyScalar(pin[1]);
  return (node.userData.spot = start.add(across).add(down).applyMatrix4(node.matrixWorld));
}

/**
 * Lets a node mark its own pixels: while `uAlpha` is 0 they carry alpha 0 through the picture,
 * and the effect leaves them real. Same shaders otherwise, and nothing extra is drawn.
 */
function keepReal(node) {
  const alpha = { value: 1 };
  const seeThrough = [];
  const mark = (source) => {
    const material = copyOf(source);
    if (source.transparent) {
      // leaves and strings keep their own alpha, only the way it is stored changes
      material.onBeforeCompile = source.onBeforeCompile;
      material.customProgramCacheKey = source.customProgramCacheKey;
      if (source.blending !== NormalBlending || source.premultipliedAlpha) return source;
      material.blending = CustomBlending;
      material.blendSrc = SrcAlphaFactor;
      material.blendDst = OneMinusSrcAlphaFactor;
      material.blendSrcAlpha = OneFactor;
      material.blendDstAlpha = OneMinusSrcAlphaFactor;
      seeThrough.push(material);
      return material;
    }
    material.onBeforeCompile = (shader, gl) => {
      source.onBeforeCompile.call(material, shader, gl);
      shader.uniforms.uAlpha = alpha; // its own one, in the shader that everything has (bakedLight.js)
    };
    material.customProgramCacheKey = source.customProgramCacheKey;
    return material;
  };
  node.traverse((object) => {
    if (!object.isMesh) return;
    object.material = Array.isArray(object.material) ? object.material.map(mark) : mark(object.material);
  });
  return (real) => {
    alpha.value = real ? 0 : 1;
    for (const material of seeThrough) material.blendSrcAlpha = real ? ZeroFactor : OneFactor;
  };
}

const alphas = new Map(); // node -> its switch
const namesOf = (thing) => (thing.with ? [thing.node, thing.with] : [thing.node]); // two things that belong together
/** Gives everything under `root` that can be opened its switch. Before its shaders are compiled. */
export function prepareThings(root) {
  for (const name of Object.values(THINGS).flat().flatMap(namesOf)) {
    const node = root.getObjectByName(name);
    if (node && !alphas.has(node)) alphas.set(node, keepReal(node));
  }
}

/** Sends the blueprint out of a point (aim 1) or lets it run back into it (aim 0). */
export function sendWave(from, aim, seconds = 1.3) {
  const { wave } = look;
  if (from) wave.from.copy(from);
  wave.aim = aim;
  wave.seconds = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.15 : seconds;
}

export function useBlueprintEffect() {
  return useMemo(() => new BlueprintEffect(), []);
}

/** Moves the lenses, the wave and the camera focus. Lives in the canvas, draws nothing itself. */
export default function Blueprint({ effect }) {
  const { scene, camera, gl, size, clock } = useThree();
  const scroll = useScroll();
  const nodes = useRef(new Map());
  const hovered = useRef(-1);

  const find = (name) => {
    if (!nodes.current.has(name)) {
      const node = scene.getObjectByName(name);
      if (!node) return undefined; // the rooms come later
      nodes.current.set(name, node);
    }
    return nodes.current.get(name);
  };
  const findAll = (thing) => namesOf(thing).map(find).filter(Boolean);

  useEffect(() => {
    look.scroll.el = scroll.el;
  }, [scroll]);

  // before SceneWarmup compiles the scene
  useLayoutEffect(() => prepareThings(scene), [scene]);

  // opening and closing things, the map and the contact page all come down to one wave
  useEffect(() => {
    let last = getUi();
    const ahead = (meters) => camera.getWorldDirection(new Vector3()).multiplyScalar(meters).add(camera.position);
    return subscribeUi(() => {
      const ui = getUi();
      const before = last;
      last = ui;
      if (ui.making && ui.step === "contact") closeMaking(); // the last page is a drawing of its own
      if (ui.open !== before.open) {
        const parts = findAll(ui.open ?? before.open);
        const ball = ballOf(parts);
        if (ui.open) {
          look.keep.nodes = parts;
          look.keep.t = 1;
          const { stand } = ui.open;
          const by = stand && find(stand.by)?.matrixWorld;
          const spot = (place) => (by ? new Vector3(...place).applyMatrix4(by) : null);
          look.focus.eye = by ? spot(stand.eye) : null;
          look.focus.play = by ? spot(stand.play) : null;
          look.focus.ball = by ? { center: spot(stand.at), radius: stand.reach * by.getMaxScaleOnAxis() } : ball;
          look.focus.zoom = ui.open.zoom;
        }
        look.focus.aim = ui.open ? 1 : 0;
        sendWave(ball.center, ui.open ? 1 : 0);
      } else if (ui.map !== before.map) {
        look.keep.t = 0;
        if (ui.map) sendWave(ahead(1.5), 1, 1);
        else if (!look.scroll.goal && ui.step !== "contact") sendWave(ahead(4), 0, 1.1);
      } else if (ui.step !== before.step && !ui.map && look.scroll.goal === null) {
        const arrives = ui.step === "contact";
        if (arrives || before.step === "contact") {
          look.keep.t = 0;
          sendWave(ahead(2.5), arrives ? 1 : 0, 1.4);
        }
      } else if (ui.phase === "real" && before.phase !== "real") {
        firstPictureIsDone();
        sendWave(ahead(4.6), 0, 2.4); // the drawing pours back into the car at the gate: all of it is real
        // an article sent the visitor: iamerfan.me/#steps
        if (before.phase === "lines" && window.location.hash === "#steps") openMaking();
      }
      look.calm.aim = !ui.leaving && (ui.open || ui.map || (ui.step === "contact" && look.scroll.goal === null)) ? 1 : 0;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, camera]);

  // The graphics card can drop a page (sleep, too many tabs). That is a black hole in the page:
  // show the plan again until the picture is back, and offer a reload if it does not come back.
  useEffect(() => {
    const canvas = gl.domElement;
    let timer;
    let was;
    const lost = () => {
      was = getUi().phase;
      setUi({ phase: "loading", open: null, map: false, making: false });
      forgetMaking();
      timer = setTimeout(() => setUi({ stuck: true }), 5000);
    };
    const back = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setUi({ phase: was === "loading" ? was : "real", stuck: false }), 900);
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", back);
    return () => {
      clearTimeout(timer);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", back);
      setUi({ making: false });
      forgetMaking();
    };
  }, [gl]);

  // the pointer
  useEffect(() => {
    const { pointer } = look;
    let down = null;
    const move = (e) => {
      const canvas = gl.domElement.getBoundingClientRect();
      pointer.x = e.clientX - canvas.left;
      pointer.y = e.clientY - canvas.top;
      pointer.movedAt = performance.now();
      pointer.inside = !(e.target instanceof Element && e.target.closest("[data-ui]"));
      pointer.touch = e.pointerType === "touch";
      if (!down || !getUi().making) return;
      const [across, along] = [e.clientX - down.x, Math.abs(e.clientY - down.y)];
      if (look.making.held || (Math.abs(across) > 6 && Math.abs(across) > along)) dragLine((e.clientX - canvas.left) / canvas.width, across);
    };
    const leave = (e) => {
      if (!e.relatedTarget) pointer.inside = false;
    };
    // a click on the thing itself opens it, not only its label
    const press = (e) => {
      down = e.target instanceof Element && e.target.closest("[data-ui]") ? null : { x: e.clientX, y: e.clientY };
      move(e);
      Object.assign(pointer, { pressedAt: pointer.movedAt, pressedX: e.clientX, pressedY: e.clientY });
    };
    // a finger that goes up or down walks through the house: the browser takes it from here
    const cancel = () => {
      down = null;
      dropLine();
    };
    const release = (e) => {
      const ui = getUi();
      const tapped = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8;
      down = null;
      dropLine();
      if (!tapped || ui.open || ui.map || ui.making || ui.phase !== "real") return;
      if (e.target instanceof Element && e.target.closest("[data-ui]")) return;
      const things = THINGS[ui.step] ?? [];
      const index = pick(things);
      if (index >= 0) return setUi({ open: things[index] });
      aim();
      // the lens closes, or it would cover what happens
      if (touch(_raycaster.ray, look.scroll.at, daylight.night, clock.elapsedTime, scene)) look.pointer.movedAt = -IDLE;
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", press, { passive: true });
    window.addEventListener("pointerup", release, { passive: true });
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("pointerout", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("pointerout", leave);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, size]);

  function aim() {
    _mouse.set((look.pointer.x / size.width) * 2 - 1, 1 - (look.pointer.y / size.height) * 2);
    _raycaster.setFromCamera(_mouse, camera);
  }

  // which thing is under the pointer: its lens first, then its real shape
  function pick(things) {
    const { pointer, lenses } = look;
    for (let i = 0; i < things.length; i++) {
      const lens = lenses[i + 1];
      if (lens.aim > 0 && Math.hypot(pointer.x - lens.x, pointer.y - lens.y) < Math.max(lens.r, 24)) return i;
    }
    aim();
    let best = -1;
    let closest = Infinity;
    things.forEach((thing, i) => {
      if (!(lenses[i + 1].aim > 0)) return;
      const hit = _raycaster.intersectObjects(findAll(thing), true)[0];
      if (hit && hit.distance < closest) {
        closest = hit.distance;
        best = i;
      }
    });
    if (best >= 0) return speakerCovers(_raycaster.ray, closest, look.scroll.at) ? -1 : best;
    return things.findIndex((thing, i) => thing.grip && lenses[i + 1].aim > 0 && isNear(thing.grip));
  }

  /** Is the pointer close to one of these lines on the page? */
  function isNear(grip) {
    const { pointer } = look;
    return Object.entries(grip).some(([name, ends]) => {
      const node = find(name);
      if (!node) return false;
      const [a, b] = ends.map((end) => {
        const { x, y } = _point.fromArray(end).applyMatrix4(node.matrixWorld).project(camera);
        return [(x * 0.5 + 0.5) * size.width, (0.5 - y * 0.5) * size.height];
      });
      const [along, down] = [b[0] - a[0], b[1] - a[1]];
      const t = MathUtils.clamp(((pointer.x - a[0]) * along + (pointer.y - a[1]) * down) / (along * along + down * down), 0, 1);
      return Math.hypot(pointer.x - a[0] - along * t, pointer.y - a[1] - down * t) < (pointer.touch ? 30 : 20);
    });
  }

  const lastPick = useRef(0);
  const answering = useRef(null); // what the pointer rests on and would answer
  const hasHand = useRef(false);
  const setHand = (hand) => {
    if (hand === hasHand.current) return;
    hasHand.current = hand;
    document.body.style.cursor = hand ? "pointer" : "";
  };
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    const now = performance.now();
    const ui = getUi();
    const { pointer, lenses, wave, calm, keep, focus } = look;
    camera.updateMatrixWorld();
    effect.camera = camera;

    // travelling: a place picked on the map, the house stays a drawing on the way there
    const place = placeNow(scroll.offset);
    look.scroll.at = place;
    if (look.scroll.goal !== null && Math.abs(scroll.offset - look.scroll.goal) < 0.0015 && !isWaiting(0.01)) {
      look.scroll.goal = null;
      if (ui.step === "contact") look.calm.aim = 1;
      else {
        camera.getWorldDirection(_point).multiplyScalar(3).add(camera.position);
        sendWave(_point, 0, 1.5);
      }
    }

    // lenses
    const things = ui.phase === "real" && !ui.open && !ui.map && !ui.making ? (THINGS[ui.step] ?? []) : [];
    answer(dt);
    const free = ui.phase === "real" && !ui.open && !ui.map && !ui.making;
    if (free && pointer.inside && (things.length || !pointer.touch) && now - lastPick.current > 60) {
      lastPick.current = now;
      hovered.current = pick(things);
      answering.current = null;
      if (hovered.current < 0 && !pointer.touch) {
        aim();
        answering.current = wouldAnswer(_raycaster.ray, place, daylight.night);
      }
      setHand(hovered.current >= 0 || answering.current !== null);
    } else if (!free || !pointer.inside) {
      if (!free) hovered.current = -1;
      answering.current = null;
      if (!free) setHand(false);
    }
    const small = size.width < 700;
    const breathe = Math.sin(state.clock.elapsedTime * 2.2);
    for (let i = 1; i < lenses.length; i++) {
      const lens = lenses[i];
      const node = things[i - 1] && find(things[i - 1].node);
      lens.aim = 0;
      if (node) {
        _point.copy(spotOf(node, (size.width < size.height && things[i - 1].slim) || things[i - 1].pin)).project(camera);
        const { from = -1, to = 99 } = things[i - 1];
        const faces = place >= from && place <= to;
        const seen = faces && _point.z < 1 && Math.abs(_point.x) < 1.05 && Math.abs(_point.y) < 1.05;
        lens.x = (_point.x * 0.5 + 0.5) * size.width;
        lens.y = (0.5 - _point.y * 0.5) * size.height;
        if (seen) lens.aim = (hovered.current === i - 1 || ui.near === i - 1 ? (small ? 60 : 92) : small ? 20 : 24) + breathe * 2.5;
      }
      lens.r = damp(lens.r, lens.aim, 0.13, dt);
      const label = document.getElementById(`thing-${i - 1}`);
      if (label && node) {
        label.style.transform = `translate3d(${lens.x}px, ${lens.y}px, 0)`;
        label.style.visibility = lens.aim > 0 ? "visible" : "hidden";
        label.style.setProperty("--r", `${lens.r}px`);
        // the tag changes sides instead of running off the screen
        const tag = label.firstElementChild;
        const room = (tag.widthWas ||= tag.offsetWidth) + (lens.r + 22) * 0.71 + 12;
        const fitsRight = lens.x + room < size.width;
        const fitsLeft = lens.x - room > 0;
        const side = things[i - 1].side === "left" ? (fitsLeft ? "left" : "right") : fitsRight || !fitsLeft ? "right" : "left";
        if (label.dataset.side !== side) label.dataset.side = side;
      }
    }
    const { play, t: near } = look.focus;
    showAnswers({ free, play: ui.open && near > 0.97 ? play : null, place, night: daylight.night, hovered: answering.current, camera, size, now });
    const lead = lenses[0];
    const k = lead.r < 1 ? 1 : 1 - Math.exp(-dt / 0.055);
    const speed = Math.hypot(pointer.x - lead.x, pointer.y - lead.y);
    lead.x += (pointer.x - lead.x) * k;
    lead.y += (pointer.y - lead.y) * k;
    const awake = pointer.inside && !pointer.touch && now - pointer.movedAt < IDLE;
    lead.aim = awake && !ui.making && hovered.current < 0 && wave.t < 0.5 ? 58 + Math.min(speed * 0.35, 46) : 0;
    lead.r = damp(lead.r, lead.aim, awake ? 0.14 : 0.35, dt);

    // the wave
    const step = dt / wave.seconds;
    wave.t += MathUtils.clamp(wave.aim - wave.t, -step, step);
    if (wave.aim === 0 && wave.t === 0 && !ui.open) keep.t = 0;
    calm.t = damp(calm.t, calm.aim, 0.25, dt);
    focus.t = damp(focus.t, focus.aim, 0.32, dt);
    if (Math.abs(focus.t - focus.aim) < 0.0005) focus.t = focus.aim;

    // hand it all to the shader
    const u = (name) => effect.uniforms.get(name);
    u("uSize").value.set(size.width, size.height);
    u("uTime").value = state.clock.elapsedTime;
    lenses.forEach((lens, i) => u("uLens").value[i].set(lens.x, size.height - lens.y, lens.r));
    u("uWaveFrom").value.copy(wave.from);
    u("uWave").value = wave.t === 1 ? 1000 : WAVE_REACH * wave.t ** 2.6;
    u("uCalm").value = calm.t;
    u("uTall").value = size.width < size.height ? 1 : 0;
    u("uQuiet").value = damp(u("uQuiet").value, ui.open ? 0 : 1, 0.25, dt);
    u("uKeep").value = keep.t;

    // The loading bar is the house itself: the more of its pictures have arrived, the further
    // the pen has come. When the last line is drawn everything is there, and it turns real.
    if (ui.phase === "lines") {
      look.drawn = Math.min(look.drawn + dt / DRAWING, 0.3 + 0.7 * paintProgress());
      if (look.drawn >= 1) setUi({ phase: "real" });
    } else if (ui.phase === "real") {
      look.drawn = MathUtils.clamp(look.drawn + (ui.leaving ? -dt : dt) / UNDRAWING, 0, 1);
    }
    u("uDrawn").value = look.drawn < 1 ? 0.8 * 90 ** look.drawn : 1e4;

    facadeUniforms.uFacadeSketch.value = ui.phase === "real" ? 0 : 1; // the pen finds the holes in the wall by their light
    stepMaking(dt, state);
    for (const [node, setReal] of alphas) setReal(keep.t > 0 && keep.nodes.includes(node));
    // for the small map
    camera.getWorldDirection(_point);
    look.camera.yaw = Math.atan2(_point.x, -_point.z);
  });

  return null;
}

/** Turns the camera to the open thing and zooms in. Runs last, on top of the camera path. Only for a
    thing with its own place to stand (`stand` in things.js) it also leaves the path. */
const _aim = new Vector3();
const _turn = new Matrix4();
export function focusCamera(camera, quaternion, width, height) {
  const { focus } = look;
  if (!focus.t || !focus.ball) return camera.fov;
  const { center, radius } = focus.ball;
  const ease = focus.t;
  if (focus.eye) camera.position.lerp(focus.eye, ease);
  const distance = camera.position.distanceTo(center);
  const wide = width > height;
  const fit = (wide ? 1.3 : 1.9 * (height / width) * 0.55) / (focus.zoom ?? 1);
  const fov = MathUtils.clamp(MathUtils.radToDeg(2 * Math.atan((radius * fit) / distance)), 14, wide ? 75 / Math.min(focus.zoom ?? 1, 1) : camera.fov);
  _turn.lookAt(camera.position, center, _aim.set(0, 1, 0));
  quaternion.setFromRotationMatrix(_turn);
  const half = Math.tan(MathUtils.degToRad(fov / 2));
  // the thing sits on the right of the text on a wide screen, above it on a phone
  if (wide) quaternion.multiply(_yaw.setFromAxisAngle(_up, Math.atan(half * (width / height) * 0.48)));
  else quaternion.multiply(_yaw.setFromAxisAngle(_side, -Math.atan(half * 0.36)));
  return MathUtils.lerp(camera.fov, fov, ease);
}
const _yaw = new Quaternion();
const _up = new Vector3(0, 1, 0);
const _side = new Vector3(1, 0, 0);
