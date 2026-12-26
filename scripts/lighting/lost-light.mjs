/**
 * Two kinds of surfaces come out of the bake black although they stand in a bright room:
 *   - modelled inside out: the bake lit the side that touches the wall
 *   - big panes lit from their corners only, and the corners are buried in the frame
 * Both get the light of the surfaces around them that face the same way.
 */
export const INSIDE_OUT = new Set(["tablo", "Project_4", "KB3D_CPI_IntGarage.17632"]);

const CELL = 0.6;
const REACH = 2.4; // metres
const SAME_WAY = 0.7;
const key = (x, y, z) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);

export function createLightAround() {
  const cells = new Map();
  return {
    /** A lit place of the house. day, lamp: linear [r, g, b]. */
    add(place, normal, day, lamp) {
      const id = key(...place.map((p) => Math.floor(p / CELL)));
      const cell = cells.get(id);
      const sample = [...place, ...normal, ...day, ...lamp];
      if (cell) cell.push(sample);
      else cells.set(id, [sample]);
    },
    /** What a surface at this place would get, or null when nothing around looks its way. */
    at(place, normal) {
      const [x, y, z] = place.map((p) => Math.floor(p / CELL));
      const steps = Math.ceil(REACH / CELL);
      const sum = new Float64Array(6);
      let total = 0;
      for (let i = -steps; i <= steps; i++) {
        for (let j = -steps; j <= steps; j++) {
          for (let k = -steps; k <= steps; k++) {
            for (const s of cells.get(key(x + i, y + j, z + k)) ?? []) {
              if (s[3] * normal[0] + s[4] * normal[1] + s[5] * normal[2] < SAME_WAY) continue;
              const away = (s[0] - place[0]) ** 2 + (s[1] - place[1]) ** 2 + (s[2] - place[2]) ** 2;
              if (away > REACH * REACH) continue;
              const weight = 1 / (away + 0.02) ** 2;
              total += weight;
              for (let c = 0; c < 6; c++) sum[c] += s[6 + c] * weight;
            }
          }
        }
      }
      if (!total) return null;
      const mean = Array.from(sum, (value) => value / total);
      return { day: mean.slice(0, 3), lamp: mean.slice(3) };
    },
  };
}
