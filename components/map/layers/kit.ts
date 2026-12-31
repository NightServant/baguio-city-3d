// The Baguio parts kit in the map: small parts on ordinary houses (balconies, tanks, gutters, doors, poles), as copies of
// eight shapes at the places build_kit.py worked out. Illustrative, as /about says.
import type { BufferGeometry, InstancedMesh, Material } from "three";

type ThreeKit = typeof import("@/lib/map/threeKit");

export type RecordTile = [x: number, y: number, count: number, low: number, name: string];
export interface PartsIndex { z: number; parts: string; names: string[]; palette: [number, number, number][]; tiles: RecordTile[] }

/** Drawn once a metre at the view's centre covers this many pixels, and this far from it (ESTIMATES: a door is 2 px wide). */
export const KIT_REACH = { full: { fromPxPerM: 2, reachM: 300 }, light: { fromPxPerM: 3, reachM: 120 } };

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** One mesh per part, in metres around the view's centre. A record: x, y, z (uint16), part, heading, width, colour. */
export function partCopies(k: ThreeKit, made: { geo: Map<string, BufferGeometry>; mat: Material }, idx: PartsIndex,
  tiles: { ox: number; oz: number; s: number; low: number; records: Uint8Array }[], reachM: number): InstancedMesh[] {
  const at: number[][] = idx.names.map(() => []), hue: number[][] = idx.names.map(() => []);
  const palette = idx.palette.map((c) => c.map((v) => linear(v / 255)));
  for (const { ox, oz, s, low, records } of tiles) {
    const v = new DataView(records.buffer, records.byteOffset, records.byteLength);
    for (let i = 0; i < records.length; i += 10) {
      const x = ox + (v.getUint16(i, true) / 80 - 400) * s, z = oz - (v.getUint16(i + 2, true) / 80 - 400) * s;
      if (Math.hypot(x, z) > reachM) continue;
      const part = records[i + 6], a = (records[i + 7] / 128) * Math.PI, c = Math.cos(a), n = Math.sin(a), wide = records[i + 8] / 20;
      at[part].push(c * wide, 0, -n * wide, 0, 0, 1, 0, 0, n, 0, c, 0, x, low + v.getUint16(i + 4, true) / 20, z, 1);
      hue[part].push(...palette[records[i + 9]]);
    }
  }
  return idx.names.flatMap((name, i) => {
    const geometry = made.geo.get(name);
    if (!at[i].length || !geometry) return [];
    const m = new k.InstancedMesh(geometry, made.mat, at[i].length / 16);
    m.instanceMatrix = new k.InstancedBufferAttribute(new Float32Array(at[i]), 16);
    m.instanceColor = new k.InstancedBufferAttribute(new Float32Array(hue[i]), 3);
    return [m];
  });
}
