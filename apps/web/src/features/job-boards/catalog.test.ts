import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { knownSourceKey, SOURCE_DISPLAY_NAMES } from "@/lib/application-attribution";

import {
  feedReaderName,
  getJobBoard,
  JOB_BOARD_IDS,
  JOB_BOARDS,
  jobBoardFromFeedFile,
  jobBoardStatus,
} from "./catalog";

const messages = JSON.parse(readFileSync(resolve(process.cwd(), "messages/en.json"), "utf8")).features.jobBoards;

describe("job board catalog", () => {
  it("has one entry per id, in order", () => {
    expect(JOB_BOARDS.map((board) => board.id)).toEqual([...JOB_BOARD_IDS]);
  });

  it.each(JOB_BOARDS.map((board) => [board.id, board] as const))("%s is complete", (id, board) => {
    // Applications that come through the site's link are attributed to it.
    expect(knownSourceKey(id)).toBe(id);
    expect(SOURCE_DISPLAY_NAMES[id]).toBeTruthy();
    expect(board.mode === "feed").toBe(Boolean(board.format));
    expect(board.required.every((field) => board.fields.includes(field))).toBe(true);
    expect(messages.notes[board.note]).toBeTruthy();
    expect(new URL(board.actionUrl).protocol).toBe("https:");
  });

  it("serves every logo from this app", () => {
    const source = readFileSync(resolve(process.cwd(), "src/features/job-boards/JobBoardLogo.tsx"), "utf8");
    for (const id of JOB_BOARD_IDS) {
      const file = source.match(new RegExp(`\\b${id}: "([^"]+)"`))?.[1];
      expect(file, id).toBeTruthy();
      expect(existsSync(resolve(process.cwd(), "public/brands/job-boards", file!)), id).toBe(true);
    }
  });

  it("only maps files of sites that read a feed", () => {
    expect(jobBoardFromFeedFile("jooble.xml")?.format).toBe("jooble");
    expect(jobBoardFromFeedFile("infojobs.xml")).toBeNull();
    expect(jobBoardFromFeedFile("google.xml")).toBeNull();
    expect(jobBoardFromFeedFile("jooble.json")).toBeNull();
    expect(jobBoardFromFeedFile("../jooble.xml")).toBeNull();
  });
});

describe("jobBoardStatus", () => {
  const off = { enabled: false, lastReadAt: null };
  const on = { enabled: true, lastReadAt: null };
  it("separates a feed that is on from one the site has read", () => {
    const jooble = getJobBoard("jooble")!;
    expect(jobBoardStatus(jooble, off)).toBe("off");
    expect(jobBoardStatus(jooble, on)).toBe("waiting");
    expect(jobBoardStatus(jooble, { enabled: true, lastReadAt: new Date() })).toBe("reading");
  });
  it("covers sites without a feed", () => {
    expect(jobBoardStatus(getJobBoard("infojobs")!, on)).toBe("manual");
    expect(jobBoardStatus(getJobBoard("google")!, off)).toBe("automatic");
  });
});

describe("feedReaderName", () => {
  const read = (headers: Record<string, string>) => feedReaderName(new Headers(headers));
  it("names the crawler", () => {
    expect(read({ "user-agent": "HTTP/1.1 JoobleBot (compatible; https://jooble.org/jooble-bot)" })).toBe("JoobleBot");
    expect(read({ "user-agent": "Mozilla/5.0 (compatible; Indeedbot/1.1)" })).toBe("Indeedbot");
    expect(read({ "user-agent": "Java/17.0.2" })).toBe("Java");
    expect(read({})).toBe("unknown");
  });
  it("stays short and quick with an oversized header", () => {
    expect(read({ "user-agent": "a".repeat(20_000) })).toHaveLength(80);
  });
  it("ignores people opening the address in a browser", () => {
    expect(read({ "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/131 Safari/537.36" })).toBeNull();
    expect(read({ "user-agent": "CustomBrowser/1", "sec-fetch-mode": "navigate" })).toBeNull();
  });
});
