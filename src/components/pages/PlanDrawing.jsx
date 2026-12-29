import plan from "../blueprint/plan.json";

const box = "0 0 214 476"; // as in blueprint/Plan.jsx

function Cased({ className, d }) {
  return (
    <>
      <path className={`${className} plan-case`} d={d} />
      <path className={className} d={d} />
    </>
  );
}

/** The small floor plan from the corner of the house. Drawn on the server, so no page carries its numbers. */
export function SmallPlan() {
  return (
    <svg viewBox={box} aria-hidden="true">
      <Cased className="plan-walls" d={plan.walls + plan.yard} />
      <Cased className="plan-rooms" d={plan.rooms} />
      <Cased className="plan-car" d={plan.car} />
      <path className="plan-car plan-glass" d={plan.carLines} />
      <path className="plan-bird" d={plan.birdSmall} />
    </svg>
  );
}

/** The pencil lines the house starts with, before any of its files are there. */
export function PencilPlan() {
  return (
    <svg viewBox={box} aria-hidden="true">
      <path d={plan.walls + plan.rooms + plan.yard + plan.car} />
    </svg>
  );
}
