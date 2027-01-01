// Shapes of one material in one draw call (three's BatchedMesh): each stands where it is put and is skipped when off
// screen. A shape that leaves the view is only hidden, so coming back is free. When the batch is full, what was hidden
// longest goes; it grows only when what is on screen needs the room.
import type { BatchedMesh, BufferGeometry, Material, Matrix4 } from "three";

type ThreeKit = typeof import("./threeKit");
export interface Shape { geometry: BufferGeometry; matrices: Matrix4[] }
interface Held { shapes: number[]; copies: { id: number; local: Matrix4 }[]; on: boolean; vertices: number }

export class Batch {
  readonly mesh: BatchedMesh;
  private held = new Map<string, Held>(); // in the order they were last hidden or added
  constructor(private kit: ThreeKit, material: Material, private size: { vertices: number; indices: number; copies: number }, private dropped: (key: string) => void = () => {}) {
    this.mesh = new kit.BatchedMesh(size.copies, size.vertices, size.indices, material);
    this.mesh.frustumCulled = false; // each shape is tested on its own
    this.mesh.sortObjects = false;
    this.mesh.matrixAutoUpdate = false;
  }

  has(key: string) {
    return this.held.has(key);
  }

  add(key: string, shapes: Shape[], place: Matrix4) {
    const sum = (f: (s: Shape) => number) => shapes.reduce((n, s) => n + f(s), 0);
    const vertices = sum((s) => s.geometry.getAttribute("position").count);
    this.makeRoom(vertices, sum((s) => s.geometry.index!.count), sum((s) => s.matrices.length));
    const h: Held = { shapes: [], copies: [], on: true, vertices };
    for (const s of shapes) {
      const shape = this.mesh.addGeometry(s.geometry);
      h.shapes.push(shape);
      for (const local of s.matrices) h.copies.push({ id: this.mesh.addInstance(shape), local });
    }
    this.held.set(key, h);
    this.place(key, place);
  }

  /** Stand a model's copies at `place` (its own metres to the scene's). */
  place(key: string, place: Matrix4) {
    const m = new this.kit.Matrix4();
    for (const c of this.held.get(key)?.copies ?? []) this.mesh.setMatrixAt(c.id, m.multiplyMatrices(place, c.local));
  }

  /** False when the batch doesn't hold it (never added, or dropped to make room). */
  show(key: string, on: boolean) {
    const h = this.held.get(key);
    if (!h) return false;
    if (h.on !== on) {
      h.on = on;
      for (const c of h.copies) this.mesh.setVisibleAt(c.id, on);
      this.held.delete(key);
      this.held.set(key, h);
    }
    return true;
  }

  /** Hide everything not in `keys`. */
  only(keys: Set<string>) {
    for (const key of [...this.held.keys()]) if (!keys.has(key)) this.show(key, false);
  }

  drop(key: string) {
    const h = this.held.get(key);
    if (!h) return;
    this.held.delete(key);
    for (const s of h.shapes) this.mesh.deleteGeometry(s); // and its copies
  }

  private makeRoom(vertices: number, indices: number, copies: number) {
    const m = this.mesh;
    const fits = () => m.unusedVertexCount >= vertices && m.unusedIndexCount >= indices;
    if (!fits()) {
      // a quarter at a time: closing the gaps moves everything behind them
      let freed = 0;
      for (const [key, h] of [...this.held]) {
        if (h.on) continue;
        if (freed >= Math.max(vertices, this.size.vertices / 4)) break;
        this.drop(key);
        this.dropped(key);
        freed += h.vertices;
      }
      if (freed) m.optimize();
      if (!fits()) {
        const { vertices: v, indices: i } = this.size; // its buffers don't exist before the first shape
        this.size = { ...this.size, vertices: Math.ceil(Math.max(v * 1.5, v - m.unusedVertexCount + vertices)), indices: Math.ceil(Math.max(i * 1.5, i - m.unusedIndexCount + indices)) };
        m.setGeometrySize(this.size.vertices, this.size.indices);
      }
    }
    if (m.instanceCount + copies > m.maxInstanceCount) m.setInstanceCount(Math.ceil(Math.max(m.maxInstanceCount * 1.5, m.instanceCount + copies)));
  }
}
