import { z } from "zod";

const envSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url(),
  NEXTAUTH_SECRET: z.string().min(16),

  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  GOOGLE_REDIRECT_URI: z.string().url(),

  PUBSUB_TOPIC: z.string().min(1),
  PUBSUB_VERIFICATION_TOKEN: z.string().min(8),

  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE: z.string().min(1),

  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),

  TOKEN_ENC_KEY: z.string().regex(/^[a-f0-9]{64}$/i, "Must be 64 hex chars"),
});

export const env = (() => {
  // Lazy parse — avoid crashing build if optional vars missing in CI
  try {
    return envSchema.parse(process.env);
  } catch (e) {
    if (process.env.NODE_ENV === "production") throw e;
    return process.env as unknown as z.infer<typeof envSchema>;
  }
})();
