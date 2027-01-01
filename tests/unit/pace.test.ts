import { expect, it } from "vitest";
import { createPace, PACE } from "@/lib/map/pace";

const feed = (gap: number, ms: number, pace = createPace()) => { for (let t = 0; t < ms; t += gap) pace.add(gap); return pace; };

it("says nothing before it has seen enough movement", () => {
  expect(feed(100, PACE.watchMs / 2).slow()).toBeNull();
});
it("calls a map that moves at 20 frames a second slow, and one at 60 not", () => {
  expect(feed(50, PACE.watchMs * 2).slow()).toBe(true);
  expect(feed(16.7, PACE.watchMs * 2).slow()).toBe(false);
});
it("a few long pauses while models arrive don't make a fast computer slow", () => {
  const pace = feed(16.7, PACE.watchMs * 2);
  for (let i = 0; i < 6; i++) pace.add(200);
  expect(pace.slow()).toBe(false);
});
it("starts again after each answer, and leaves out the time the page was hidden", () => {
  const pace = feed(50, PACE.watchMs * 2);
  pace.slow();
  expect(pace.slow()).toBeNull();
  pace.add(60_000);
  expect(pace.slow()).toBeNull();
});
