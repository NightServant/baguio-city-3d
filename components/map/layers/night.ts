// The city's lights after dark. Each shader finds what shines among the colours and pictures it already draws (a window's
// glass, a lamp's head, a sign), so nothing is downloaded for it. Shares lit and strengths are ESTIMATES tuned by eye.

const uNight = { value: 0 }; // 1 after dark
export const placeNight = (night: boolean) => (uNight.value = night ? 1 : 0);
export const withNight = (sh: { uniforms: Record<string, unknown> }) => Object.assign(sh.uniforms, { uNight });

/** youngLamps(where): 1 where a street's lamps are new and white, 0 where they are old and orange. A few streets in a row
 *  were changed together, a third not yet (ESTIMATE: no data says which). */
export const LAMP_AGE = `
float youngLamps(vec2 at) { return step(-0.45, sin(at.x * 0.021 + 1.7 * sin(at.y * 0.013)) + sin(at.y * 0.027 + 1.3 * sin(at.x * 0.017))); }
`;

/** After NOISE_PARS. Light before the tone curve, which shows these as #FFC46B, #FFE3B0 and about #CFE2FF. windowLight(h, share): the light of
 *  a window whose own number is h (0 to 1), in a wall where `share` of them are lit; WINDOWS: what the lit ones average to on the screen, far off. */
export const NIGHT_PARS = `
uniform float uNight;
const vec3 WINDOWS = vec3(1.0, 0.54, 0.21);
vec3 windowLight(float h, float share) {
  float kind = fract(h * 57.31);
  vec3 c = kind < 0.7 ? vec3(1.65, 0.35, 0.04) : kind < 0.9 ? vec3(1.9, 0.75, 0.2) : vec3(0.55, 0.8, 1.6);
  return step(h, share) * (0.55 + 0.75 * fract(h * 91.7)) * c;
}
// a window's own number: its cell, its wall's paint, and which patch of about 30 m it stands in (no blending between two)
float ownNumber(vec2 cell, vec3 paint) {
  float place = textureLod(uNoise, (floor(vPosM.xz) + 0.5) / 256.0, 0.0).b;
  return fract(sin(dot(cell, vec2(127.1, 311.7)) + dot(paint, vec3(17.0, 31.0, 7.0))) * 43758.5453 + place * 7.3);
}
`;
