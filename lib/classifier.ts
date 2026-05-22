import { supabaseAdmin } from "./supabase";

export type Category = "negocio" | "proveedor" | "finanzas" | "publicidad" | "otros";
export type Priority = "low" | "normal" | "high" | "urgent";

export interface ClassifyInput {
  userId: string;
  from: string;
  fromDomain: string;
  subject: string;
  snippet: string;
  bodyText: string;
}

export interface ClassifyResult {
  category: Category;
  priority: Priority;
  autoAck: boolean;
  source: "rule" | "llm" | "fallback";
}

const NO_REPLY_HINTS = [
  "no-reply",
  "noreply",
  "do-not-reply",
  "donotreply",
  "mailer-daemon",
  "newsletter",
];

const PUBLI_KEYWORDS = [
  "unsubscribe",
  "promo",
  "promoción",
  "promocion",
  "descuento",
  "oferta",
  "newsletter",
  "marketing",
];

const FINANCE_KEYWORDS = [
  "invoice",
  "factura",
  "payment",
  "pago",
  "receipt",
  "recibo",
  "statement",
  "estado de cuenta",
  "tax",
  "irs",
  "hacienda",
];

const PROVIDER_KEYWORDS = [
  "purchase order",
  "orden de compra",
  "shipment",
  "tracking",
  "supplier",
  "proveedor",
  "quote",
  "cotizacion",
  "cotización",
];

const URGENT_KEYWORDS = ["urgente", "urgent", "asap", "immediately", "today", "hoy"];

export async function classify(input: ClassifyInput): Promise<ClassifyResult> {
  // 1) Hard rules from DB (user-specific + global where user_id is null)
  const sb = supabaseAdmin();
  const { data: rules } = await sb
    .from("rules")
    .select("*")
    .or(`user_id.eq.${input.userId},user_id.is.null`)
    .eq("active", true);

  const haystack = `${input.subject}\n${input.snippet}\n${input.bodyText}`.toLowerCase();
  const fromLow = input.from.toLowerCase();
  const domainLow = input.fromDomain.toLowerCase();

  for (const r of rules ?? []) {
    const v = String(r.match_value).toLowerCase();
    const hit =
      (r.match_type === "domain" && domainLow.endsWith(v)) ||
      (r.match_type === "sender" && fromLow.includes(v)) ||
      (r.match_type === "keyword" && haystack.includes(v));
    if (hit) {
      return {
        category: r.category as Category,
        priority: (r.priority as Priority) ?? "normal",
        autoAck: !!r.auto_ack,
        source: "rule",
      };
    }
  }

  // 2) Heuristic pre-pass — cheap before calling LLM
  const isNoReply = NO_REPLY_HINTS.some((h) => fromLow.includes(h));
  const isPubli =
    isNoReply || PUBLI_KEYWORDS.some((k) => haystack.includes(k));
  if (isPubli) {
    return { category: "publicidad", priority: "low", autoAck: false, source: "rule" };
  }

  let category: Category = "otros";
  if (FINANCE_KEYWORDS.some((k) => haystack.includes(k))) category = "finanzas";
  else if (PROVIDER_KEYWORDS.some((k) => haystack.includes(k))) category = "proveedor";

  let priority: Priority = "normal";
  if (URGENT_KEYWORDS.some((k) => haystack.includes(k))) priority = "urgent";

  // 3) LLM refinement (optional — only if API key is set)
  if (process.env.OPENAI_API_KEY) {
    try {
      const refined = await llmClassify(input);
      if (refined) return { ...refined, autoAck: false, source: "llm" };
    } catch (e) {
      console.error("[classifier] llm failed:", e);
    }
  }

  return { category, priority, autoAck: false, source: "fallback" };
}

async function llmClassify(
  input: ClassifyInput
): Promise<{ category: Category; priority: Priority } | null> {
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const prompt = `Clasifica este email para una imprenta de gran formato (DiSignXpress).
Categorías: negocio | proveedor | finanzas | publicidad | otros
Prioridad: low | normal | high | urgent

From: ${input.from}
Subject: ${input.subject}
Snippet: ${input.snippet}
Body: ${input.bodyText.slice(0, 1500)}

Devuelve JSON estricto: {"category":"...","priority":"..."}`;

  const r = await client.chat.completions.create({
    model,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: "Clasificas correos. Responde solo JSON válido." },
      { role: "user", content: prompt },
    ],
  });
  const txt = r.choices[0]?.message?.content ?? "{}";
  const parsed = JSON.parse(txt);
  const cat = parsed.category as Category;
  const pri = parsed.priority as Priority;
  const validCats: Category[] = ["negocio", "proveedor", "finanzas", "publicidad", "otros"];
  const validPris: Priority[] = ["low", "normal", "high", "urgent"];
  if (!validCats.includes(cat) || !validPris.includes(pri)) return null;
  return { category: cat, priority: pri };
}
