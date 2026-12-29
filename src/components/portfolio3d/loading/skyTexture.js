import { DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, RGBAFormat } from "three";
import data from "../daylight/bakedLight.data.json";

// The sunset sky used to be a 1.4MB .hdr file. The same picture is now a 70KB WebP that
// stores 8 bit logarithms (scripts/lighting/4-pack.mjs), unpacked here into the half
// floats three wants for lighting and background.
function unpackLight(image) {
  const { width, height } = image;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const stored = context.getImageData(0, 0, width, height).data;

  const { darkest, stops } = data.sky;
  const unpacked = Uint16Array.from({ length: 256 }, (_, value) =>
    DataUtils.toHalfFloat(2 ** ((value / 255) * stops + darkest) - 2 ** darkest),
  );
  const opaque = DataUtils.toHalfFloat(1);

  // rows go bottom-up, like the .hdr loader did
  const pixels = new Uint16Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    let from = (height - 1 - y) * width * 4;
    let to = y * width * 4;
    for (let x = 0; x < width; x++, from += 4, to += 4) {
      pixels[to] = unpacked[stored[from]];
      pixels[to + 1] = unpacked[stored[from + 1]];
      pixels[to + 2] = unpacked[stored[from + 2]];
      pixels[to + 3] = opaque;
    }
  }

  return { pixels, width, height };
}

const lightTexture = ({ pixels, width, height }) => new DataTexture(pixels, width, height, RGBAFormat, HalfFloatType);

export function unpackSky(image) {
  const texture = lightTexture(unpackLight(image));
  texture.mapping = EquirectangularReflectionMapping;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** What the car mirrors: [day, night], stored one above the other in the same way. */
export function unpackSurroundings(image) {
  const { pixels, width, height } = unpackLight(image);
  const half = pixels.length / 2; // the night is below, so it comes first here
  return [pixels.subarray(half), pixels.subarray(0, half)].map((part) => lightTexture({ pixels: part, width, height: height / 2 }));
}
