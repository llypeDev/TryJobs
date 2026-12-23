import { expect, test } from "./test-fixtures";
import { FIXTURE } from "./constants";

// What Chrome leaves for the page on a 1366x768 laptop at 100 % zoom.
test.use({ viewport: { width: 1366, height: 600 } });

test("the account menu keeps Sign out in sight on a short screen", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(FIXTURE.recruiterEmail);
  await page.locator("input#password").fill(FIXTURE.recruiterPassword);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard(?:\/|$)/, { timeout: 60_000 });
  const cookies = page.getByRole("button", { name: "Accept all", exact: true });
  if (await cookies.isVisible()) await cookies.click();

  await page.getByRole("button", { name: "Account menu", exact: true }).click();
  const signOut = page.getByRole("menuitem", { name: "Sign out", exact: true });
  await expect(signOut).toBeInViewport({ ratio: 1 });

  // Too short for the whole menu: its middle scrolls and Sign out stays put.
  await page.setViewportSize({ width: 1366, height: 360 });
  await expect(signOut).toBeInViewport({ ratio: 1 });
  const lastLink = page.getByRole("menuitem", { name: "Star on GitHub", exact: true });
  await lastLink.scrollIntoViewIfNeeded();
  await expect(lastLink).toBeInViewport({ ratio: 1 });
  await expect(signOut).toBeInViewport({ ratio: 1 });
});
