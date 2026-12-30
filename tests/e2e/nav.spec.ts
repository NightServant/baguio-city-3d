import { expect, test } from "@playwright/test";

test("the logo goes home", async ({ page }) => {
  await page.goto("/destinations");
  await page.getByRole("link", { name: "Baguio 3D home" }).click();
  await expect(page).toHaveURL("/");
});

test("the wordmark says Baguio 3D on a larger screen and Baguio on a small one", async ({ page }) => {
  await page.goto("/about");
  for (const [width, name] of [[1280, "Baguio 3D"], [768, "Baguio 3D"], [767, "Baguio"], [360, "Baguio"]] as const) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByRole("link", { name: `${name} home`, exact: true })).toBeVisible();
    await expect(page.locator("h1")).toHaveText(`About ${name}`, { useInnerText: true });
  }
});

test("the desktop nav lists the sections only; the map's one way in is in the page", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Primary" });
  await expect(nav.getByRole("link")).toHaveText(["Destinations", "Jeepneys", "Eat & stay"]);
});

test("the header is solid, not frosted glass", async ({ page }) => {
  await page.goto("/");
  const blur = await page.locator("header").first().evaluate((el) => getComputedStyle(el).backdropFilter);
  expect(blur === "none" || blur === "").toBe(true);
});

test("nav links show a visible focus outline when tabbed to", async ({ page }) => {
  await page.goto("/");
  const cta = page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Destinations" });
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    if (await cta.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(cta).toBeFocused();
  const outlineStyle = await cta.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outlineStyle).not.toBe("none");
});
