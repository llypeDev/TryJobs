import { randomBytes } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import {
  demoSandboxSettings,
  loadTryJobsConfig,
  secretHasEnoughEntropy,
} from "./index";
import {
  isEmailLocale,
  normalizeEmailLocale,
  resolveEmailLocale,
  supportedEmailLocales,
} from "./email-locale";

describe("email locale", () => {
  it("normalizes case and whitespace to a supported canonical locale", () => {
    expect(normalizeEmailLocale(" PT-br ")).toBe("pt-BR");
    expect(normalizeEmailLocale("NL-nl")).toBe("nl-NL");
  });

  it("rejects unsupported and non-string values without guessing", () => {
    expect(normalizeEmailLocale("pt-PT")).toBeNull();
    expect(normalizeEmailLocale("es-MX")).toBeNull();
    expect(normalizeEmailLocale(null)).toBeNull();
    expect(normalizeEmailLocale({})).toBeNull();
  });

  it("resolves missing or invalid preferences to the default language and validates canonical tags", () => {
    expect(resolveEmailLocale(undefined)).toBe("pt-BR");
    expect(resolveEmailLocale("pt-PT")).toBe("pt-BR");
    expect(supportedEmailLocales).toEqual([
      "en",
      "es",
      "pt-BR",
      "de",
      "fr",
      "nl-NL",
    ]);
    expect(isEmailLocale("pt-BR")).toBe(true);
    expect(isEmailLocale("PT-br")).toBe(false);
  });
});

const production = {
  NODE_ENV: "production",
  TRYJOBS_URL: "https://tryjobs.example.com",
  DATABASE_URL: "postgresql://tryjobs:secret@postgres:5432/tryjobs",
  BETTER_AUTH_SECRET: "ci-only-auth-secret-7Qx2mV9pLk4Rt8Wz",
  AI_ENCRYPTION_KEY: "ci-only-ai-key-Hn3Zc6Yd1Fs5Jb0Xu8Pa",
  STORAGE_UPLOAD_SECRET: "ci-only-upload-Tg4Ke7Ow2Mi9Rv5Cn1Ly",
  CRON_SECRET: "ci-only-cron-secret-Bp6Qa3Xe8Uz1Wk4Dj7",
  TRYJOBS_SETUP_SECRET: "ci-only-setup-secret-Nf5Hs2Vy9Gt0Lm6Ro3",
  TRYJOBS_INITIAL_ADMIN_EMAIL: "owner@example.com",
};

describe("loadTryJobsConfig", () => {
  it("accepts a complete production configuration", () => {
    expect(loadTryJobsConfig(production).TRYJOBS_URL).toBe(
      "https://tryjobs.example.com",
    );
  });

  it("starts without AI_ENCRYPTION_KEY (a key is derived from BETTER_AUTH_SECRET)", () => {
    const { AI_ENCRYPTION_KEY: _unset, ...withoutKey } = production;
    expect(loadTryJobsConfig(withoutKey).AI_ENCRYPTION_KEY).toBeUndefined();
    expect(() => loadTryJobsConfig({ ...production, AI_ENCRYPTION_KEY: "" })).not.toThrow();
  });

  it("still rejects a weak AI_ENCRYPTION_KEY when one is set", () => {
    expect(() =>
      loadTryJobsConfig({ ...production, AI_ENCRYPTION_KEY: "a".repeat(64) }),
    ).toThrow(/AI_ENCRYPTION_KEY/);
  });

  it("rejects short independent secrets", () => {
    expect(() =>
      loadTryJobsConfig({ ...production, CRON_SECRET: "short" }),
    ).toThrow(/CRON_SECRET/);
  });

  it("rejects long but low-entropy secrets", () => {
    for (const weak of ["a".repeat(64), "ab".repeat(32), "abcd".repeat(16)]) {
      expect(() =>
        loadTryJobsConfig({ ...production, CRON_SECRET: weak }),
      ).toThrow(/CRON_SECRET/);
    }
  });

  it("accepts openssl and CLI style generated secrets", () => {
    const generated = [
      randomBytes(32).toString("base64"),
      randomBytes(32).toString("hex"),
      randomBytes(32).toString("base64url"),
    ];
    for (const value of generated) {
      expect(secretHasEnoughEntropy(value)).toBe(true);
      expect(() =>
        loadTryJobsConfig({ ...production, CRON_SECRET: value }),
      ).not.toThrow();
    }
  });

  it("rejects an unspecified production public origin", () => {
    expect(() =>
      loadTryJobsConfig({ ...production, TRYJOBS_URL: "https://0.0.0.0:3000" }),
    ).toThrow(/TRYJOBS_URL/);
  });

  it("rejects localhost in production", () => {
    expect(() =>
      loadTryJobsConfig({ ...production, TRYJOBS_URL: "https://localhost:3000" }),
    ).toThrow(/TRYJOBS_URL/);
  });

  it("allows only an explicit HTTP loopback origin for production E2E", () => {
    expect(
      loadTryJobsConfig({
        ...production,
        TRYJOBS_URL: "http://127.0.0.1:3000",
        TRYJOBS_E2E: "true",
      }).TRYJOBS_URL,
    ).toBe("http://127.0.0.1:3000");
    expect(() =>
      loadTryJobsConfig({
        ...production,
        TRYJOBS_URL: "http://127.0.0.2:3000",
        TRYJOBS_E2E: "true",
      }),
    ).toThrow(/TRYJOBS_URL/);
  });

  it("rejects the full IPv4 loopback range in production", () => {
    expect(() =>
      loadTryJobsConfig({ ...production, TRYJOBS_URL: "https://127.0.0.2" }),
    ).toThrow(/TRYJOBS_URL/);
  });

  it("rejects localhost subdomains in production", () => {
    expect(() =>
      loadTryJobsConfig({ ...production, TRYJOBS_URL: "https://tenant.localhost" }),
    ).toThrow(/TRYJOBS_URL/);
  });

  it("requires OAuth credentials in pairs", () => {
    expect(() =>
      loadTryJobsConfig({ ...production, GOOGLE_CLIENT_ID: "id" }),
    ).toThrow(/GOOGLE/);
  });

  it("supports the deprecated URL fallback with one warning", () => {
    const warn = vi.fn();
    const config = loadTryJobsConfig(
      {
        ...production,
        TRYJOBS_URL: undefined,
        NEXT_PUBLIC_APP_URL: "https://legacy.example.com",
      },
      { warn },
    );
    expect(config.TRYJOBS_URL).toBe("https://legacy.example.com");
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe("demoSandboxSettings", () => {
  it("defaults to a four hour lifetime and forty sandboxes", () => {
    expect(demoSandboxSettings({})).toEqual({ ttlMinutes: 240, maxActive: 40 });
  });

  it("reads valid overrides and ignores out-of-range values", () => {
    expect(
      demoSandboxSettings({
        DEMO_SANDBOX_TTL_MINUTES: "60",
        DEMO_SANDBOX_MAX_ACTIVE: "10",
      }),
    ).toEqual({ ttlMinutes: 60, maxActive: 10 });
    expect(
      demoSandboxSettings({
        DEMO_SANDBOX_TTL_MINUTES: "1",
        DEMO_SANDBOX_MAX_ACTIVE: "abc",
      }),
    ).toEqual({ ttlMinutes: 240, maxActive: 40 });
  });
});
