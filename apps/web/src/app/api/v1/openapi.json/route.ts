import { NextResponse } from "next/server";
import { z } from "zod";

import { API_SCOPES } from "@tryjobs/api";

import { apiContracts } from "@/server/api/contracts/registry";
import { jsonSchema } from "@/server/api/contracts";
import { clientIp, enforceRateLimit } from "@/server/api/ratelimit";
import { withApi } from "@/server/api/respond";
import { getTryJobsPublicOrigin } from "@/lib/public-origin";

export const runtime = "nodejs";

function baseUrl(): string {
  return getTryJobsPublicOrigin();
}

function parameterList(contract: (typeof apiContracts)[number]) {
  const parameters: Record<string, unknown>[] = [];
  for (const [location, schema] of Object.entries(contract.parameters ?? {})) {
    const shape = schema.shape;
    for (const [name, field] of Object.entries(shape)) {
      const schema = field as z.ZodTypeAny;
      parameters.push({
        name,
        in: location,
        required: !(schema.isOptional?.() ?? false),
        schema: jsonSchema(schema),
      });
    }
  }
  return parameters;
}

function responseEntry(
  def:
    | {
        description?: string;
        examples?: Record<string, { summary?: string; value: unknown }>;
        schema?: z.ZodTypeAny;
      }
    | z.ZodTypeAny,
) {
  const schema = "schema" in def ? def.schema : def;
  if (!schema || !("safeParse" in schema)) {
    throw new Error("OpenAPI response schema is missing.");
  }
  const response =
    def && "schema" in def
      ? def
      : { description: undefined, examples: undefined };
  return {
    description: response.description ?? "OK",
    content: {
      "application/json": {
        schema: jsonSchema(schema),
        ...(response.examples ? { examples: response.examples } : {}),
      },
    },
  };
}

export const GET = withApi(async (request) => {
  await enforceRateLimit(`public:openapi:${clientIp(request)}`, {
    limit: 60,
    windowMs: 60_000,
  });

  const paths: Record<string, Record<string, unknown>> = {};
  for (const contract of apiContracts) {
    const method = contract.method.toLowerCase();
    paths[contract.path] ??= {};
    paths[contract.path][method] = {
      summary: contract.summary,
      description: contract.description,
      operationId: contract.operationId,
      tags: contract.tags ?? [],
      parameters: parameterList(contract),
      responses: Object.fromEntries(
        Object.entries(contract.responses).map(([status, def]) => [
          status,
          responseEntry(def),
        ]),
      ),
      ...(contract.requestBody
        ? {
            requestBody: {
              required: !(
                "required" in contract.requestBody &&
                contract.requestBody.required === false
              ),
              content: {
                "application/json": {
                  schema: jsonSchema(
                    "schema" in contract.requestBody
                      ? contract.requestBody.schema
                      : contract.requestBody,
                  ),
                },
              },
            },
          }
        : {}),
      ...(contract.auth?.scopes?.length
        ? {
            security: [{ bearerAuth: [] }],
            "x-tryjobs-required-scopes": contract.auth.scopes,
            ...(contract.auth.keyTypes
              ? { "x-tryjobs-key-types": contract.auth.keyTypes }
              : {}),
          }
        : {}),
    };
  }

  const document = {
    openapi: "3.1.0",
    info: {
      title: "TryJobs API",
      version: process.env.TRYJOBS_VERSION ?? "0.1.0-dev",
    },
    servers: [{ url: baseUrl() }],
    paths,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "TryJobs API key",
        },
      },
      schemas: {},
      "x-tryjobs-api-scopes": API_SCOPES,
    },
  };

  return NextResponse.json(document);
}, { cors: true });
