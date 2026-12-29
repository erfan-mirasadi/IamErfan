"use client";

import { useState } from "react";

const SIZES = [256, 512, 1024, 2048, 4096];
// bits for one pixel on the graphics card
const FORMATS = [
  { name: "WebP, JPEG, PNG", note: "RGBA8", bits: 32, isPlain: true },
  { name: "KTX2 on a desktop card", note: "BC7", bits: 8 },
  { name: "KTX2 (UASTC) on a phone", note: "ASTC 4×4", bits: 8 },
  { name: "KTX2 (ETC1S, no alpha) on a phone", note: "ETC2", bits: 4 },
];
const write = (bytes) => {
  const mb = bytes / 1e6;
  return mb >= 1000 ? `${(mb / 1000).toFixed(2)} GB` : mb >= 100 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
};

/** What textures really take on the graphics card, whatever their files weigh. */
export default function Memory() {
  const [size, setSize] = useState(1024);
  const [count, setCount] = useState(40);
  const most = size * size * count * 4 * (4 / 3);
  return (
    <div className="memory">
      <fieldset>
        <legend>Size of one texture</legend>
        {SIZES.map((value) => (
          <label key={value}>
            <input type="radio" name="size" checked={size === value} onChange={() => setSize(value)} />
            <span>{value}²</span>
          </label>
        ))}
      </fieldset>
      <label className="count">
        {count} {count === 1 ? "texture" : "textures"}, with mipmaps
        <input type="range" min="1" max="120" value={count} onChange={(e) => setCount(Number(e.target.value))} />
      </label>
      <div className="bars" aria-live="polite">
        <dl>
          {FORMATS.map(({ name, note, bits, isPlain }) => {
            const bytes = ((size * size * bits) / 8) * (4 / 3) * count;
            return (
              <div key={name}>
                <dt>
                  {name} <small>({note})</small>
                </dt>
                <dd data-chosen={isPlain} style={{ "--part": bytes / most }}>
                  {write(bytes)}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </div>
  );
}
