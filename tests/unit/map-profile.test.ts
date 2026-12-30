import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LngLat } from "maplibre-gl";
import { PHONE_QUERY } from "@/lib/map/flat";
import { lazyUnproject } from "@/lib/map/profile";

it("the words and the map switch at the same size: globals.css phone: is PHONE_QUERY", () => {
  expect(readFileSync("app/globals.css", "utf8")).toContain(`@media ${PHONE_QUERY} {`);
});

describe("lazyUnproject (no GPU read-back per pointer event)", () => {
  it("computes a position only when something reads it, once, and stays a LngLat", () => {
    let calls = 0;
    const map = { unproject: () => { calls++; return new LngLat(120.6, 16.41); } };
    lazyUnproject(map as never);
    const ll = (map as unknown as { unproject: (p: unknown) => LngLat }).unproject([10, 20]);
    expect(calls).toBe(0);
    expect(ll).toBeInstanceOf(LngLat);
    expect(ll.lng).toBe(120.6);
    expect(ll.lat).toBe(16.41);
    expect(ll.toArray()).toEqual([120.6, 16.41]);
    expect(calls).toBe(1);
  });
});
