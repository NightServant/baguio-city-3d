import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { PHONE_QUERY } from "@/lib/map/flat";

it("the words and the map switch at the same size: globals.css phone: is PHONE_QUERY", () => {
  expect(readFileSync("app/globals.css", "utf8")).toContain(`@media ${PHONE_QUERY} {`);
});
