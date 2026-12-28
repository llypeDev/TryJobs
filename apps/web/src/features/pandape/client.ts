import "server-only";

import { createHash } from "node:crypto";

import { z } from "zod";

import { createRequestLimiter, retryAfterMs, sleep, type Sleep } from "@/features/candidates/import/shared";

/**
 * Read-only client for Pandapé's public API (https://api.pandape.com.br,
 * OAuth2 client credentials). The client id and secret live in this object
 * only for the import request that created it: never stored, never logged.
 * Pandapé allows 1,000 requests per 5 minutes and account; the limiter stays
 * under that across every import this process runs with the same client id.
 */

export const PANDAPE_TOKEN_URL = "https://login.pandape.com.br/connect/token";
export const PANDAPE_API_BASE = "https://api.pandape.com.br";

const REQUESTS_PER_WINDOW = 900;
const WINDOW_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 3;
const MAX_RETRY_WAIT_MS = 60_000;

export type PandapeErrorCode =
  | "invalidCredentials"
  | "forbidden"
  | "rateLimited"
  | "unavailable"
  | "unexpectedResponse";

export class PandapeApiError extends Error {
  constructor(readonly code: PandapeErrorCode) {
    super(code);
    this.name = "PandapeApiError";
  }
}

const vacancySchema = z.object({
  idVacancy: z.number().int(),
  job: z.string().nullish(),
  description: z.string().nullish(),
  city: z.string().nullish(),
  status: z.number().int(),
  publishedDate: z.string().nullish(),
  numberVacancies: z.number().int().nullish(),
  tags: z.array(z.string()).nullish(),
});

const folderSchema = z.object({
  idVacancyFolder: z.number().int(),
  name: z.string().nullish(),
  sort: z.number().int().nullish(),
});

const modelListSchema = z.array(
  z.object({ idVacancyTemplate: z.number().int(), name: z.string().nullish() }),
);

const roleFields = {
  job: z.string().nullish(),
  description: z.string().nullish(),
  idContractWorkType: z.number().int().nullish(),
  idWorkingHours: z.number().int().nullish(),
  idWorkMethod: z.number().int().nullish(),
  tags: z.array(z.string()).nullish(),
};

const modelSchema = z.object({
  ...roleFields,
  idStudy1Min: z.number().int().nullish(),
  skills: z.array(z.string()).nullish(),
  idLicenseList: z.array(z.number().int()).nullish(),
});

const processSchema = z.object({
  ...roleFields,
  idVacancy: z.number().int(),
  status: z.number().int().nullish(),
  publishedDate: z.string().nullish(),
  insertDate: z.string().nullish(),
});

const processPageSchema = z.object({
  totalPages: z.number().int().nullish(),
  items: z.array(processSchema).nullish(),
});

const questionsSchema = z.array(
  z.object({
    idQuestionnaireQuestion: z.number().int(),
    type: z.number().int(),
    question: z.string().nullish(),
    answers: z.array(z.object({ answer: z.string().nullish() })).nullish(),
  }),
);

export type PandapeModelListItem = z.infer<typeof modelListSchema>[number];
export type PandapeModel = z.infer<typeof modelSchema>;
export type PandapeProcess = z.infer<typeof processSchema>;
export type PandapeQuestionItem = z.infer<typeof questionsSchema>[number];

const PROCESS_PAGE_SIZE = 1_000;
const MAX_PROCESS_PAGES = 20;

export type PandapeVacancy = z.infer<typeof vacancySchema>;
export type PandapeVacancyFolder = { idVacancyFolder: number; name: string; sort: number };

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().optional(),
});

export type PandapeClientOptions = {
  clientId: string;
  clientSecret: string;
  fetchImpl?: typeof fetch;
  sleepImpl?: Sleep;
  /**
   * Longest single wait for Pandapé's limit before giving up as "rateLimited".
   * Set it where someone is waiting for the answer and can try again.
   */
  patienceMs?: number;
};

export type PandapeClient = ReturnType<typeof createPandapeClient>;

/** When each account's recent requests happened, by a hash of its client id. */
const recentRequests = new Map<string, number[]>();

function requestWindow(clientId: string): number[] {
  const expired = Date.now() - WINDOW_MS;
  for (const [key, times] of recentRequests) {
    const last = times.at(-1);
    if (last !== undefined && last < expired) recentRequests.delete(key);
  }
  const key = createHash("sha256").update(clientId).digest("base64");
  const times = recentRequests.get(key) ?? [];
  recentRequests.set(key, times);
  return times;
}

export function createPandapeClient(options: PandapeClientOptions) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl = options.sleepImpl ?? sleep;
  const patience = options.patienceMs ?? Number.POSITIVE_INFINITY;
  const acquire = createRequestLimiter(
    async (ms) => {
      if (ms > patience) throw new PandapeApiError("rateLimited");
      await sleepImpl(ms);
    },
    REQUESTS_PER_WINDOW,
    WINDOW_MS,
    requestWindow(options.clientId),
  );
  let token: { value: string; expiresAt: number } | null = null;

  async function requestToken(): Promise<string> {
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: options.clientId,
      client_secret: options.clientSecret,
      scope: "PandapeApi",
    });
    let response: Response;
    await acquire();
    try {
      response = await fetchImpl(PANDAPE_TOKEN_URL, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new PandapeApiError("unavailable");
    }
    if (response.status === 400 || response.status === 401) throw new PandapeApiError("invalidCredentials");
    if (response.status === 429) throw new PandapeApiError("rateLimited");
    if (!response.ok) throw new PandapeApiError("unavailable");
    const parsed = tokenSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new PandapeApiError("unexpectedResponse");
    const lifetimeMs = Math.max(60, parsed.data.expires_in ?? 3600) * 1000;
    token = { value: parsed.data.access_token, expiresAt: Date.now() + lifetimeMs - 30_000 };
    return token.value;
  }

  async function accessToken(): Promise<string> {
    if (token && token.expiresAt > Date.now()) return token.value;
    return requestToken();
  }

  /** The body of a GET, or null when Pandapé has nothing there (204, 404 or a status in `missing`). */
  async function getJson(
    path: string,
    query: Record<string, string | undefined> = {},
    missing: readonly number[] = [],
  ): Promise<unknown> {
    const url = new URL(path, PANDAPE_API_BASE);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, value);
    }
    let refreshed = false;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const bearer = await accessToken();
      let response: Response;
      await acquire();
      try {
        response = await fetchImpl(url, {
          headers: { authorization: `Bearer ${bearer}`, accept: "application/json" },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch {
        if (attempt === MAX_ATTEMPTS) throw new PandapeApiError("unavailable");
        await sleepImpl(1_000 * attempt);
        continue;
      }
      if (response.status === 401 && !refreshed) {
        refreshed = true;
        token = null;
        attempt -= 1;
        continue;
      }
      if (response.status === 401) throw new PandapeApiError("invalidCredentials");
      if (response.status === 403) throw new PandapeApiError("forbidden");
      if ([204, 404, ...missing].includes(response.status)) return null;
      if (response.status === 429) {
        const wait = retryAfterMs(response) ?? 30_000;
        if (attempt === MAX_ATTEMPTS || wait > Math.min(patience, MAX_RETRY_WAIT_MS)) {
          throw new PandapeApiError("rateLimited");
        }
        await sleepImpl(wait);
        continue;
      }
      if (response.status >= 500) {
        if (attempt === MAX_ATTEMPTS) throw new PandapeApiError("unavailable");
        await sleepImpl(1_000 * attempt);
        continue;
      }
      if (!response.ok) throw new PandapeApiError("unexpectedResponse");
      return response.json().catch(() => {
        throw new PandapeApiError("unexpectedResponse");
      });
    }
    throw new PandapeApiError("unavailable");
  }

  function parse<T>(schema: z.ZodType<T>, body: unknown): T {
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new PandapeApiError("unexpectedResponse");
    return parsed.data;
  }

  return {
    /** Checks the credentials by asking for a token. */
    async verify(): Promise<void> {
      await requestToken();
    },

    async listVacancies(filters: { status?: number | null; internal?: boolean | null } = {}): Promise<PandapeVacancy[]> {
      const body = await getJson("/v1/Vacancy/List", {
        vacancyStatus: filters.status != null ? String(filters.status) : undefined,
        isInternalRecruitment: filters.internal != null ? String(filters.internal) : undefined,
      });
      return parse(z.array(vacancySchema), body ?? []);
    },

    async listFolders(idVacancy: number): Promise<PandapeVacancyFolder[]> {
      const body = await getJson("/v1/VacancyFolder/List", { idVacancy: String(idVacancy) });
      return parse(z.array(folderSchema), body ?? [])
        .map((folder, index) => ({
          idVacancyFolder: folder.idVacancyFolder,
          name: (folder.name ?? "").trim(),
          sort: folder.sort ?? index,
        }))
        .filter((folder) => folder.name.length > 0);
    },

    /** Every vacancy model of the account, including the ones this key may not read. */
    async listModels(): Promise<PandapeModelListItem[]> {
      return parse(modelListSchema, (await getJson("/v2/vacancies/templates")) ?? []);
    },

    /** One model, or null when it is gone or belongs to a company this key does not cover. */
    async readModel(idModel: number): Promise<PandapeModel | null> {
      const body = await getJson(`/v2/vacancies/templates/${idModel}`, {}, [400]);
      return body === null ? null : parse(modelSchema, body);
    },

    /** Every process, open or ended. */
    async listProcesses(): Promise<PandapeProcess[]> {
      const processes: PandapeProcess[] = [];
      for (let page = 1; page <= MAX_PROCESS_PAGES; page += 1) {
        const body = await getJson("/v2/vacancies", { Page: String(page), PageSize: String(PROCESS_PAGE_SIZE) });
        if (body === null) break;
        const { items, totalPages } = parse(processPageSchema, body);
        processes.push(...(items ?? []));
        if (!items?.length || page >= (totalPages ?? 1)) break;
      }
      return processes;
    },

    /** One process, or null when this key cannot see it. */
    async readProcess(idVacancy: number): Promise<PandapeProcess | null> {
      // Without the page parameters Pandapé answers 400, even for one id.
      const body = await getJson("/v2/vacancies", { IdVacancy: String(idVacancy), Page: "1", PageSize: "10" }, [400]);
      if (body === null) return null;
      return parse(processPageSchema, body).items?.find((item) => item.idVacancy === idVacancy) ?? null;
    },

    /** The questions candidates answer when applying to a model's or process's job. */
    async listQuestions(idVacancy: number): Promise<PandapeQuestionItem[]> {
      return parse(questionsSchema, (await getJson(`/v2/killer-questions/${idVacancy}`)) ?? []);
    },
  };
}
