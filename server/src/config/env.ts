import { z } from "zod";

/**
 * Environment schema. Validated once at boot — the process crashes with a
 * readable message if anything is missing or malformed, so the rest of the
 * codebase can treat `env` as fully-typed, guaranteed-present configuration.
 *
 * Bun auto-loads `.env`, so no dotenv import is needed.
 */
const EnvSchema = z.object({
  OPENAI_API_KEY: z.string().min(1, "OPENAI_API_KEY is required"),
  OPENAI_MODEL: z.string().min(1).default("gpt-4.1-mini"),

  PORT: z.coerce.number().int().positive().default(3000),
  CLIENT_ORIGIN: z.string().min(1).default("http://localhost:3000"),

  // Directory of the built static client to serve (single-service deploy).
  // Resolved relative to the process cwd; if it doesn't exist (local dev, where
  // the client runs separately on :3000) static serving is simply skipped.
  CLIENT_DIR: z.string().min(1).default("public"),

  BATCH_SIZE: z.coerce.number().int().positive().max(200).default(25),
  BATCH_CONCURRENCY: z.coerce.number().int().positive().max(20).default(3),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(5),
  MAX_ROWS: z.coerce.number().int().positive().default(2000),
});

export type Env = z.infer<typeof EnvSchema>;

function loadEnv(): Env {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  • ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    // Fail fast and loud — a misconfigured server should never start.
    console.error(`\n✗ Invalid environment configuration:\n${issues}\n`);
    process.exit(1);
  }
  return parsed.data;
}

export const env = loadEnv();

/** GPT-5 family rejects an explicit `temperature`, so callers branch on this. */
export const IS_GPT5 = env.OPENAI_MODEL.startsWith("gpt-5");

export const MAX_FILE_SIZE_BYTES = Math.floor(env.MAX_FILE_SIZE_MB * 1024 * 1024);
