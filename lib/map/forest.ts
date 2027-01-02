// How far the forest goes, and how it ends without a line to see. Distances in metres.
export const FOREST = { reachM: 3_000, fullM: 900 }; // from the map's centre; the camera's ground point

/** The share of trees drawn `d` from the camera: all of them near, fewer the smaller they look. Each tile's trees are in
 *  random order (build_flora.py), so its first ones are an even sample, and only those are fetched. */
export const share = (d: number) => Math.max(0.3, Math.min(1, FOREST.fullM / d));

/** What is left of a tree's height `d` from the centre: the last ones shrink to nothing. */
export const shrink = (d: number) => Math.min(1, Math.max(0, (FOREST.reachM - d) / 400));

/** Whether ground `r` metres wide, its middle `ox` east and `oz` south of the centre, is in the picture's wedge. `east` and
 *  `north`: from the camera to the centre; halfWide: half the picture's width over its distance;
 *  halfHigh: half the lens's angle, radians. */
export function sees(v: { east: number; north: number; upM: number; pitch: number; halfWide: number; halfHigh: number }, ox: number, oz: number, r: number) {
  const back = Math.hypot(v.east, v.north), p = (v.pitch * Math.PI) / 180;
  if (back < 1) return true; // straight down: the map's own bounds are the picture
  const nearest = v.upM * Math.tan(p - v.halfHigh) - r; // the ground at the picture's lower edge
  const e = v.east / back, n = v.north / back, x = v.east + ox, y = v.north - oz;
  const ahead = x * e + y * n, aside = Math.abs(x * n - y * e);
  return ahead > nearest && aside < v.halfWide * (Math.max(ahead, 0) * Math.sin(p) + v.upM * Math.cos(p)) + r * 1.2;
}
