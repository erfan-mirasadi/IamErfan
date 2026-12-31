import { BlendFunction, Effect, EffectAttribute } from "postprocessing";

// A lens does not bend all colours alike: towards the corners of the picture red lands a little
// further out and blue a little further in. In the middle nothing moves. While the visitor scrolls the
// motion blur draws over it, and what is out of focus has none.
const FRINGE = 0.006; // in the very corner a quarter of this, in widths of the picture, for red and for blue

const fragmentShader = /* glsl */ `
  void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
    vec2 aside = uv - 0.5;
    vec2 shift = aside * dot( aside, aside ) * ${FRINGE};
    outputColor = vec4( texture2D( inputBuffer, uv + shift ).r, inputColor.g, texture2D( inputBuffer, uv - shift ).b, inputColor.a );
  }
`;

export class FringeEffect extends Effect {
  constructor() {
    super("FringeEffect", fragmentShader, { blendFunction: BlendFunction.SRC, attributes: EffectAttribute.DEPTH }); // DEPTH: so it stays in front of the motion blur
  }
}
