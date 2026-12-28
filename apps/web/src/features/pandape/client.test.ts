import { describe, expect, it, vi } from "vitest";

import { createPandapeClient, PANDAPE_TOKEN_URL, PandapeApiError, type PandapeClientOptions } from "./client";

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function setup(
  responses: Array<(url: string, init?: RequestInit) => Response>,
  options: Partial<PandapeClientOptions> = {},
) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error(`unexpected call ${url}`);
    return next(url, init);
  });
  const client = createPandapeClient({
    clientId: "synthetic-client",
    clientSecret: "synthetic-secret",
    fetchImpl: fetchImpl as unknown as typeof fetch,
    sleepImpl: async () => undefined,
    ...options,
  });
  return { client, calls };
}

const token = () => json({ access_token: "token-1", expires_in: 3600 });

describe("Pandapé client", () => {
  it("gets a client-credentials token and lists vacancies with filters", async () => {
    const { client, calls } = setup([
      token,
      () =>
        json([
          { idVacancy: 1234567, job: "Vendedor(a)", description: "Texto", city: "Porto Alegre", status: 2, publishedDate: "2026-11-01T10:00:00", numberVacancies: 2, tags: ["varejo"] },
        ]),
    ]);
    const vacancies = await client.listVacancies({ status: 2, internal: false });
    expect(vacancies).toHaveLength(1);
    expect(vacancies[0]).toMatchObject({ idVacancy: 1234567, job: "Vendedor(a)", status: 2 });
    expect(calls[0]!.url).toBe(PANDAPE_TOKEN_URL);
    const body = String(calls[0]!.init?.body);
    expect(body).toContain("grant_type=client_credentials");
    expect(body).toContain("scope=PandapeApi");
    expect(calls[1]!.url).toBe("https://api.pandape.com.br/v1/Vacancy/List?vacancyStatus=2&isInternalRecruitment=false");
    expect((calls[1]!.init?.headers as Record<string, string>).authorization).toBe("Bearer token-1");
  });

  it("lists folders, refreshing the token once on 401 and waiting out 429", async () => {
    const { client } = setup([
      token,
      () => new Response("", { status: 401 }),
      () => json({ access_token: "token-2" }),
      () => new Response("", { status: 429, headers: { "retry-after": "1" } }),
      () => json([{ idVacancyFolder: 1, name: " Inscritos ", sort: 1 }, { idVacancyFolder: 2, name: "", sort: 2 }]),
    ]);
    expect(await client.listFolders(1234567)).toEqual([{ idVacancyFolder: 1, name: "Inscritos", sort: 1 }]);
  });

  it("maps failures to codes", async () => {
    await expect(setup([() => new Response("", { status: 400 })]).client.listVacancies()).rejects.toMatchObject({ code: "invalidCredentials" });
    await expect(setup([token, () => new Response("", { status: 403 })]).client.listVacancies()).rejects.toMatchObject({ code: "forbidden" });
    await expect(setup([token, () => json({ not: "a list" })]).client.listVacancies()).rejects.toBeInstanceOf(PandapeApiError);
    await expect(
      setup([token, () => new Response("", { status: 503 }), () => new Response("", { status: 503 }), () => new Response("", { status: 503 })]).client.listVacancies(),
    ).rejects.toMatchObject({ code: "unavailable" });
  });

  it("reads models, and none where the key does not reach", async () => {
    const { client, calls } = setup([
      token,
      () => json([{ idVacancyTemplate: 7, name: "CAIXA - ACME 16" }]),
      () => json({ job: "Caixa", description: "Texto", idContractWorkType: 2, skills: null, publish: true }),
      () => new Response(null, { status: 204 }),
      () => new Response("", { status: 400 }),
    ]);
    expect(await client.listModels()).toEqual([{ idVacancyTemplate: 7, name: "CAIXA - ACME 16" }]);
    expect(await client.readModel(7)).toEqual({ job: "Caixa", description: "Texto", idContractWorkType: 2, skills: null });
    expect(await client.readModel(8)).toBeNull();
    expect(await client.readModel(9)).toBeNull();
    expect(calls.at(-1)!.url).toBe("https://api.pandape.com.br/v2/vacancies/templates/9");
  });

  it("pages through processes and reads one by id", async () => {
    const page = (id: number) => json({ totalPages: 2, items: [{ idVacancy: id, job: `Vaga ${id}` }] });
    const { client, calls } = setup([
      token,
      () => page(1),
      () => page(2),
      () => json({ totalPages: 0, items: [{ idVacancy: 5, job: "Outra" }, { idVacancy: 6, job: "Esta" }] }),
      () => new Response("", { status: 404 }),
    ]);
    expect((await client.listProcesses()).map((process) => process.idVacancy)).toEqual([1, 2]);
    expect(await client.readProcess(6)).toMatchObject({ job: "Esta" });
    expect(await client.readProcess(7)).toBeNull();
    expect(calls[2]!.url).toBe("https://api.pandape.com.br/v2/vacancies?Page=2&PageSize=1000");
    expect(calls[3]!.url).toBe("https://api.pandape.com.br/v2/vacancies?IdVacancy=6&Page=1&PageSize=10");
  });

  it("reads questions, and none when Pandapé has no content", async () => {
    const question = { idQuestionnaireQuestion: 1, type: 2, question: "Pode viajar?", answers: [{ answer: "Sim" }] };
    const { client } = setup([token, () => json([question]), () => new Response(null, { status: 204 })]);
    expect(await client.listQuestions(7)).toEqual([question]);
    expect(await client.listQuestions(8)).toEqual([]);
  });

  it("gives up instead of waiting past the caller's patience", async () => {
    const busy = () => new Response("", { status: 429, headers: { "retry-after": "40" } });
    const { client } = setup([token, busy], { patienceMs: 15_000 });
    await expect(client.listModels()).rejects.toMatchObject({ code: "rateLimited" });
  });

  it("shares one request window between the clients of an account", async () => {
    const clientId = "synthetic-busy-client";
    const { client } = setup([token, ...Array.from({ length: 899 }, () => () => json([]))], { clientId });
    for (let call = 0; call < 899; call += 1) await client.listQuestions(call + 1);
    const second = setup([token], { clientId, patienceMs: 1_000 });
    await expect(second.client.listModels()).rejects.toMatchObject({ code: "rateLimited" });
    expect(second.calls).toHaveLength(0);
    const other = setup([token, () => json([])], { clientId: "synthetic-other-client", patienceMs: 1_000 });
    expect(await other.client.listModels()).toEqual([]);
  });
});
