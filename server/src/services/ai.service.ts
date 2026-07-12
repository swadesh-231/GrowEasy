import OpenAI from "openai";
import type { z } from "zod";
import { env, IS_GPT5 } from "../config/env";
import { AiError } from "../utils/api-error";
import { PROFILING_SYSTEM_PROMPT } from "../prompts/profiling.prompt";
import { EXTRACTION_SYSTEM_PROMPT } from "../prompts/extraction.prompt";
import {
  AiBatchResponseWireSchema,
  MappingProfileWireSchema,
  type AiBatchResponse,
  type MappingProfile,
  type MappingProfileWire,
} from "../schemas/crm.schema";
import {
  EXTRACTION_JSON_SCHEMA,
  PROFILE_JSON_SCHEMA,
} from "../schemas/openai.schema";

/**
 * PROVIDER ISOLATION: this is the ONLY module that imports the OpenAI SDK.
 * Swapping models is an env change; swapping providers means changing one file.
 */
const openai = new OpenAI({
  apiKey: env.OPENAI_API_KEY,
  timeout: 60_000,
  maxRetries: 0, // retries are handled by utils/retry with our own policy
});

export interface ProfileInput {
  headers: string[];
  sample_rows: Record<string, string>[];
  total_rows: number;
  dropped_empty_columns: string[];
}

export interface BatchRow {
  row_index: number;
  data: Record<string, string>;
}

/**
 * Single structured-output call. Uses raw `json_schema` + `strict: true` (the
 * most portable path across SDK/zod versions), then re-validates the parsed
 * JSON with the zod wire schema so a malformed response is a caught error, not
 * corrupt downstream data.
 */
async function structuredCall<T>(
  system: string,
  user: unknown,
  jsonSchema: Record<string, unknown>,
  name: string,
  wireSchema: z.ZodType<T>,
): Promise<T> {
  const completion = await openai.chat.completions.create({
    model: env.OPENAI_MODEL,
    ...(IS_GPT5 ? {} : { temperature: 0 }),
    messages: [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify(user) },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name, strict: true, schema: jsonSchema },
    },
  });

  const msg = completion.choices[0]?.message;
  if (msg?.refusal) throw new AiError(`model refused: ${msg.refusal}`);
  const content = msg?.content;
  if (!content) throw new AiError("empty structured response");

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new AiError("model returned non-JSON content");
  }

  const result = wireSchema.safeParse(parsed);
  if (!result.success) {
    throw new AiError(`response failed schema validation: ${result.error.message}`);
  }
  return result.data;
}

/** Stage A — derive a file-wide mapping profile from headers + a row sample. */
export function profileCsv(input: ProfileInput): Promise<MappingProfileWire> {
  return structuredCall(
    PROFILING_SYSTEM_PROMPT,
    input,
    PROFILE_JSON_SCHEMA,
    "mapping_profile",
    MappingProfileWireSchema,
  );
}

/** Stage B — extract one batch of rows, with the profile pinned into the call. */
export function extractBatch(
  profile: MappingProfile | null,
  rows: BatchRow[],
): Promise<AiBatchResponse> {
  return structuredCall(
    EXTRACTION_SYSTEM_PROMPT,
    { profile, rows },
    EXTRACTION_JSON_SCHEMA,
    "extraction",
    AiBatchResponseWireSchema,
  );
}
