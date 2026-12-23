import { expect, test } from "./test-fixtures";

// TryJobs shows every image as it is, so the resizing endpoint that comes with
// Next.js stays closed.
test("the image resizing endpoint is closed and the image itself still opens", async ({ request }) => {
  const image = "/brands/job-boards/infojobs.png";
  expect((await request.get(image)).status()).toBe(200);

  const resized = await request.get(`/_next/image?url=${encodeURIComponent(image)}&w=64&q=75`);
  expect(resized.status()).toBe(404);
});
