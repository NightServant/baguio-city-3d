/** Text that says "3D" on larger screens only: phones get the flat map and the name "Baguio" (owner, 2026-12-30).
 *  "Baguio 3D" reads "Baguio" there, "the 3D map" reads "the map", "mapped in 3D." reads "mapped." */
export function Text3D({ children }: { children: string }) {
  return (
    <span>
      {children.split(/( in 3D| 3D)/).map((part, i) => (i % 2 ? <span key={i} className="phone:hidden">{part}</span> : part))}
    </span>
  );
}
