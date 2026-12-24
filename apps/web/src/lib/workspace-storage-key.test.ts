import { describe, expect, it } from "vitest";

import { workspaceStorageKeyFromUrl } from "./workspace-storage-key";

const photo = "workspaces/ws_1/images/0f8fad5b/photo.webp";
const resume = "workspaces/ws_1/resumes/7c9e6679/resume.pdf";

describe("workspaceStorageKeyFromUrl", () => {
  it.each([
    ["a resume served by the app", `/api/storage/file?key=${encodeURIComponent(resume)}`, resume],
    ["a photo served by the app", `/api/storage/image?key=${encodeURIComponent(photo)}`, photo],
    ["a photo sent by the application form", `https://ats.example.test/api/storage/image?key=${encodeURIComponent(photo)}`, photo],
    ["an older local upload", `/uploads/${photo}`, photo],
    ["a file in a bucket", `https://files.example.test/${resume}`, resume],
    ["a bare key", photo, photo],
  ])("reads the key of %s", (_name, url, key) => {
    expect(workspaceStorageKeyFromUrl("ws_1", url)).toBe(key);
  });

  it.each([
    ["another workspace", `/api/storage/image?key=${encodeURIComponent("workspaces/ws_2/images/a/photo.webp")}`],
    ["a path that climbs out", `/api/storage/image?key=${encodeURIComponent("workspaces/ws_1/images/../../ws_2/a.webp")}`],
    ["a picture on another site", "https://media.example.test/people/photo.jpg"],
    ["a document, which has its own record", "/uploads/workspaces/ws_1/documents/a/contract.pdf"],
    ["an address that cannot be read", "http://%"],
  ])("ignores %s", (_name, url) => {
    expect(workspaceStorageKeyFromUrl("ws_1", url)).toBeNull();
  });

  it("only accepts the kind of file asked for", () => {
    expect(workspaceStorageKeyFromUrl("ws_1", `/api/storage/file?key=${encodeURIComponent(resume)}`, ["images"])).toBeNull();
  });
});
