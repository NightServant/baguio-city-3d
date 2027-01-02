import { expect, it } from "vitest";
import mist from "@/lib/map/mist.json";
import { mistSheet } from "@/components/map/layers/air";

const picture = (deep: number[]) => ({ width: 3, data: deep.flatMap((d) => [10, d, 0, 255]) });

it("the sheet covers only the squares with mist at one of their corners", () => {
  expect(mistSheet(picture([0, 0, 0, 0, 0, 0, 0, 0, 0])).index).toEqual([]);
  const one = mistSheet(picture([7, 0, 0, 0, 0, 0, 0, 0, 0]));
  expect(one.index).toHaveLength(6);
  expect(one.deep).toEqual([7, 0, 0, 0]);
});

it("it is centred on the scene, at the mist's height, its corners shared", () => {
  const all = mistSheet(picture(Array(9).fill(5)));
  expect(all.at.slice(0, 3)).toEqual([-mist.cellM, mist.lowestM + 10 * mist.stepM, -mist.cellM]);
  expect(all.deep).toHaveLength(9);
  expect(all.index).toHaveLength(4 * 6);
});
