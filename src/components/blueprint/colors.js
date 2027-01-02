// The one place that decides the colour of the whole interface: the black of an old film and warm paper white.
export const PAPER = "#2a2928"; // the drawing and the loading screen
export const SHADE = "#353432"; // the sides of the drawing that look away from the light
export const LINE = "#d5cfc6"; // the lines of the drawing
export const INK = "#f4efe6"; // text and the floor plan
export const CREST = "#f4efe6"; // the glowing front of the wave
export const LAMP = "#f2b45c"; // on the map: where one is
export const GOLD = "#e0a94e"; // the bird on the car

// The house behind its own drawing is a black and white film, about as dark as PAPER, so even the
// thinnest line stays readable on it. The televisions use the same one (scene/model/screens.js)
export const FILM = /* glsl */ `
  vec3 filmOf( const in vec3 color ) {
    float grey = min( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ), 1.0 );
    grey = 0.06 + 0.37 * pow( sRGBTransferOETF( vec4( vec3( grey ), 1.0 ) ).r, 1.15 );
    return sRGBTransferEOTF( vec4( grey * vec3( 1.0, 0.99, 0.972 ), 1.0 ) ).rgb;
  }
`;
