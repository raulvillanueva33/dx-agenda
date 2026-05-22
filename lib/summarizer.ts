export async function summarize(input: {
  subject: string;
  snippet: string;
  bodyText: string;
}): Promise<string> {
  const fallback = (input.snippet || input.bodyText || input.subject).slice(0, 240);
  if (!process.env.OPENAI_API_KEY) return fallback;

  try {
    const { default: OpenAI } = await import("openai");
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
    const r = await client.chat.completions.create({
      model,
      temperature: 0.2,
      max_tokens: 120,
      messages: [
        {
          role: "system",
          content:
            "Resume emails en español, máximo 240 caracteres, una sola frase, sin saludos ni firmas. Enfócate en la acción/petición.",
        },
        {
          role: "user",
          content: `Asunto: ${input.subject}\n\n${input.bodyText.slice(0, 3000) || input.snippet}`,
        },
      ],
    });
    const out = r.choices[0]?.message?.content?.trim() ?? "";
    return (out || fallback).slice(0, 240);
  } catch (e) {
    console.error("[summarizer] failed:", e);
    return fallback;
  }
}
