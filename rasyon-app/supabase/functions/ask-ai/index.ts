import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const DAILY_AI_LIMIT = 10;
const MAX_BODY_BYTES = 64 * 1024;          // 64 KB maksimum istek gövdesi
const MAX_MESSAGES = 20;                   // Maksimum mesaj sayısı
const MAX_USER_MSG_CHARS = 8_000;          // user / assistant mesaj karakter tavanı
const MAX_SYSTEM_OR_TOOL_CHARS = 16_000;   // system / tool bağlam karakter tavanı
const MAX_TOOLS_JSON_CHARS = 24_000;       // tools şeması boyut tavanı
const MAX_TOOL_HOPS = 4;                   // Tek soruda en fazla 4 araç devam turu
const CONTINUATION_TTL_MS = 60_000;        // Araç devam token'ı ömrü: 60 sn
const BURST_WINDOW_MS = 60_000;            // Kayan hız sınırı penceresi: 60 sn
const MAX_REQUESTS_PER_MINUTE = 12;        // Kullanıcı başına dakikada maks. istek

const ALLOWED_ROLES = new Set(["system", "user", "assistant", "tool"]);

const ALLOWED_TOOL_NAMES = new Set([
  "get_dashboard_summary",
  "get_efficiency_and_cost_metrics",
  "list_animal_profiles",
  "get_profile_details",
  "calc_animal_requirements",
  "get_group_active_rations",
  "assign_ration_to_group",
  "get_tmr_loading_needs",
  "search_feed_database",
  "get_feed_nutrition",
  "update_feed_price",
  "list_saved_rations",
  "get_ration_composition",
  "get_ration_ingredients",
  "run_ration_optimizer",
  "get_cncps_fractions",
  "get_all_profile_observations",
  "add_field_observation",
  "search_academic_recommendations",
  "get_system_settings",
  "update_default_settings",
  "navigate_to_tab",
]);

const DEFAULT_ALLOWED_ORIGINS = new Set([
  "https://rasyometri.com",
  "https://www.rasyometri.com",
  "https://localhost",
  "capacitor://localhost",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
]);

// İzolat içi kayan pencere hız sınırlayıcı (kötüye kullanım koruması)
const burstHits = new Map<string, number[]>();
const BURST_MAP_PRUNE_THRESHOLD = 2000;
// Aynı continuation_token ile birden fazla kota iadesi yapılmasını engeller
const refundedContinuationTokens = new Map<string, number>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  if (burstHits.size > BURST_MAP_PRUNE_THRESHOLD) {
    for (const [uid, times] of burstHits.entries()) {
      const fresh = times.filter((ts) => now - ts < BURST_WINDOW_MS);
      if (fresh.length === 0) burstHits.delete(uid);
      else burstHits.set(uid, fresh);
    }
  }
  const prev = (burstHits.get(userId) || []).filter((ts) => now - ts < BURST_WINDOW_MS);
  if (prev.length >= MAX_REQUESTS_PER_MINUTE) {
    burstHits.set(userId, prev);
    return true;
  }
  prev.push(now);
  burstHits.set(userId, prev);
  return false;
}

function getAllowedOrigins(): Set<string> {
  const origins = new Set(DEFAULT_ALLOWED_ORIGINS);
  const extra = Deno.env.get("ALLOWED_ORIGINS") || "";
  for (const raw of extra.split(",")) {
    const clean = raw.trim().replace(/\/+$/, "");
    if (clean) origins.add(clean);
  }
  return origins;
}

function buildCorsHeaders(origin: string | null): { allowed: boolean; headers: Record<string, string> } {
  const allowedOrigins = getAllowedOrigins();
  const normalized = origin ? origin.trim().replace(/\/+$/, "") : null;
  const allowed = !normalized || allowedOrigins.has(normalized);
  const allowOrigin = normalized && allowed ? normalized : "https://rasyometri.com";

  return {
    allowed,
    headers: {
      "Access-Control-Allow-Origin": allowOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Vary": "Origin",
    },
  };
}

// ─── HMAC-SHA256 Araç Devam (Continuation) Belirteci ─────────────────────────
// İstemcinin sahte `role: "tool"` göndererek günlük 10 soru kotasını atlatmasını engeller.

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacSign(secret: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return toBase64Url(new Uint8Array(sig));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

interface ContinuationPayload {
  uid: string;
  hop: number;
  exp: number;
  count: number;
}

async function createContinuationToken(secret: string, payload: ContinuationPayload): Promise<string> {
  const body = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmacSign(secret, body);
  return `${body}.${sig}`;
}

async function verifyContinuationToken(
  secret: string,
  token: unknown,
  expectedUid: string,
): Promise<ContinuationPayload | null> {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  try {
    const expectedSig = await hmacSign(secret, body);
    if (!timingSafeEqual(sig, expectedSig)) return null;
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as ContinuationPayload;
    if (
      !parsed ||
      parsed.uid !== expectedUid ||
      typeof parsed.hop !== "number" ||
      parsed.hop < 1 ||
      parsed.hop > MAX_TOOL_HOPS ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// ─── İstek ve Araç Doğrulama ─────────────────────────────────────────────────

function validateMessages(rawMessages: unknown): { ok: true; messages: any[] } | { ok: false; error: string } {
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    return { ok: false, error: "Geçerli bir mesaj listesi gereklidir." };
  }
  if (rawMessages.length > MAX_MESSAGES) {
    return { ok: false, error: `En fazla ${MAX_MESSAGES} mesaj gönderilebilir.` };
  }

  const sanitized: any[] = [];
  for (const m of rawMessages) {
    if (!m || typeof m !== "object") {
      return { ok: false, error: "Geçersiz mesaj biçimi." };
    }
    const role = (m as any).role;
    if (typeof role !== "string" || !ALLOWED_ROLES.has(role)) {
      return { ok: false, error: "Desteklenmeyen mesaj rolü." };
    }

    const content = (m as any).content;
    const maxLen = (role === "system" || role === "tool") ? MAX_SYSTEM_OR_TOOL_CHARS : MAX_USER_MSG_CHARS;
    if (content !== null && content !== undefined) {
      if (typeof content !== "string") {
        return { ok: false, error: "Mesaj içeriği metin olmalıdır." };
      }
      if (content.length > maxLen) {
        return { ok: false, error: "Mesaj uzunluğu izin verilen sınırı aşıyor." };
      }
    }

    const cleanMsg: Record<string, unknown> = { role, content: content ?? null };
    if (role === "assistant" && Array.isArray((m as any).tool_calls)) {
      cleanMsg.tool_calls = (m as any).tool_calls.slice(0, 8);
    }
    if (role === "tool") {
      if (typeof (m as any).tool_call_id === "string") cleanMsg.tool_call_id = (m as any).tool_call_id;
      if (typeof (m as any).name === "string" && ALLOWED_TOOL_NAMES.has((m as any).name)) {
        cleanMsg.name = (m as any).name;
      }
    }
    sanitized.push(cleanMsg);
  }

  return { ok: true, messages: sanitized };
}

function sanitizeTools(rawTools: unknown): any[] {
  if (!Array.isArray(rawTools) || rawTools.length === 0) return [];
  const filtered = rawTools.filter(
    (item) =>
      item &&
      typeof item === "object" &&
      (item as any).type === "function" &&
      typeof (item as any).function?.name === "string" &&
      ALLOWED_TOOL_NAMES.has((item as any).function.name),
  ).slice(0, ALLOWED_TOOL_NAMES.size);

  if (JSON.stringify(filtered).length > MAX_TOOLS_JSON_CHARS) {
    return [];
  }
  return filtered;
}

export default {
  async fetch(req: Request) {
    const origin = req.headers.get("Origin");
    const { allowed: originAllowed, headers: corsHeaders } = buildCorsHeaders(origin);

    if (req.method === "OPTIONS") {
      if (!originAllowed) {
        return new Response("Forbidden", { status: 403, headers: corsHeaders });
      }
      return new Response("ok", { headers: corsHeaders });
    }

    if (!originAllowed) {
      return new Response(JSON.stringify({
        error: "Bu kaynaktan erişime izin verilmiyor.",
        code: "ORIGIN_NOT_ALLOWED",
      }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (req.method !== "POST") {
      return new Response(JSON.stringify({
        error: "Yalnızca POST istekleri desteklenir.",
        code: "METHOD_NOT_ALLOWED",
      }), {
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let targetId: string | null = null;
    let supabase: ReturnType<typeof createClient> | null = null;
    let currentCount = 0;
    let shouldRefundOnFailure = false;
    let activeContTokenKey: string | null = null;

    const refundQuotaOnError = async (): Promise<{ daily_ai_count: number; limit: number; remaining: number } | undefined> => {
      if (!shouldRefundOnFailure || !targetId || !supabase) return undefined;
      shouldRefundOnFailure = false;

      if (activeContTokenKey) {
        const now = Date.now();
        if (refundedContinuationTokens.size > 500) {
          for (const [k, exp] of refundedContinuationTokens.entries()) {
            if (exp <= now) refundedContinuationTokens.delete(k);
          }
        }
        if (refundedContinuationTokens.has(activeContTokenKey)) {
          return undefined;
        }
        refundedContinuationTokens.set(activeContTokenKey, now + CONTINUATION_TTL_MS);
      }

      let refundedCount = Math.max(0, currentCount - 1);
      try {
        const { data: rpcData, error: rpcErr } = await supabase.rpc("refund_daily_ai_quota", {
          p_user_id: targetId,
        });
        if (!rpcErr && rpcData && typeof rpcData.daily_ai_count === "number") {
          refundedCount = Math.max(0, Number(rpcData.daily_ai_count));
        } else {
          // SQL RPC henüz uygulanmamışsa service_role ile doğrudan geri al
          const today = new Date().toISOString().slice(0, 10);
          const { data: row } = await supabase
            .from("daily_usage_counters")
            .select("daily_ai_count")
            .eq("user_id", targetId)
            .eq("usage_date", today)
            .maybeSingle();
          if (row && typeof row.daily_ai_count === "number" && row.daily_ai_count > 0) {
            refundedCount = row.daily_ai_count - 1;
            await supabase
              .from("daily_usage_counters")
              .update({ daily_ai_count: refundedCount, updated_at: new Date().toISOString() })
              .eq("user_id", targetId)
              .eq("usage_date", today);
          }
        }
      } catch (refundErr) {
        console.error("[ask-ai] Quota refund failed:", refundErr);
      }

      return {
        daily_ai_count: refundedCount,
        limit: DAILY_AI_LIMIT,
        remaining: Math.max(0, DAILY_AI_LIMIT - refundedCount),
      };
    };

    try {
      // Gövde boyut kontrolü (DoS / token suistimali koruması)
      const rawBodyText = await req.text();
      if (new TextEncoder().encode(rawBodyText).length > MAX_BODY_BYTES) {
        return new Response(JSON.stringify({
          error: "İstek boyutu izin verilen sınırı aşıyor.",
          code: "PAYLOAD_TOO_LARGE",
        }), {
          status: 413,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      let body: any;
      try {
        body = JSON.parse(rawBodyText);
      } catch {
        return new Response(JSON.stringify({
          error: "Geçersiz JSON gövdesi.",
          code: "INVALID_JSON",
        }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { messages: rawMessages, tools: rawTools, continuation_token } = body || {};

      // Supabase Admin Bağlantısı (service_role)
      const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
      const signingSecret = Deno.env.get("AI_CONTINUATION_SECRET") || supabaseKey;
      supabase = createClient(supabaseUrl, supabaseKey);

      // 1. Kimlik Doğrulama (JWT)
      const authHeader = req.headers.get("Authorization") || "";

      if (authHeader) {
        const token = authHeader.replace(/^Bearer\s+/i, "");
        const { data: userData } = await supabase.auth.getUser(token);
        if (userData?.user) {
          targetId = userData.user.id;
        }
      }

      if (!targetId) {
        return new Response(JSON.stringify({
          error: "Yapay zeka asistanını kullanabilmek için lütfen hesabınıza giriş yapınız.",
          code: "AUTH_REQUIRED",
        }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // 2. Dakikalık Hız Sınırı (Burst Protection)
      if (isRateLimited(targetId)) {
        return new Response(JSON.stringify({
          error: "Çok hızlı istek gönderdiniz. Lütfen bir dakika bekleyip tekrar deneyin.",
          code: "RATE_LIMITED",
        }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // 3. Mesaj ve Araç Doğrulama
      const msgValidation = validateMessages(rawMessages);
      if (!msgValidation.ok) {
        return new Response(JSON.stringify({
          error: msgValidation.error,
          code: "INVALID_INPUT",
        }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const messages = msgValidation.messages;
      const tools = sanitizeTools(rawTools);

      // 4. Sunucu İmzalı Araç Devamı Doğrulaması + Atomik Kota Tüketimi
      // İstemci yalnızca sunucunun ürettiği geçerli HMAC continuation_token ile
      // aynı sorunun araç devam turunu (en fazla 4 tur) kotasız tamamlayabilir.
      const lastMsgIsTool = messages[messages.length - 1]?.role === "tool";
      const verifiedCont = lastMsgIsTool
        ? await verifyContinuationToken(signingSecret, continuation_token, targetId)
        : null;

      let currentHop = 0;

      if (verifiedCont) {
        currentCount = verifiedCont.count;
        currentHop = verifiedCont.hop;
        // Araç devam turunda upstream hatası olursa sorunun ilk turunda düşen 1 kotayı iade et
        shouldRefundOnFailure = true;
        activeContTokenKey = typeof continuation_token === "string" ? continuation_token : null;
      } else {
        // Atomik kota tüketimi (DeepSeek çağrısından ÖNCE — yarış koşulunu engeller)
        const { data: quotaRes, error: quotaErr } = await supabase.rpc("consume_daily_ai_quota", {
          p_user_id: targetId,
          p_limit: DAILY_AI_LIMIT,
        });

        if (!quotaErr && quotaRes && typeof quotaRes.allowed === "boolean") {
          currentCount = Number(quotaRes.daily_ai_count) || 0;
          if (!quotaRes.allowed) {
            const quotaErrorMsg = `Bugünkü yapay zeka soru hakkınız doldu (Günlük limit: ${DAILY_AI_LIMIT} soru). Limitiniz yarın otomatik olarak yenilenecektir.`;
            return new Response(JSON.stringify({
              error: quotaErrorMsg,
              code: "AI_QUOTA_EXCEEDED",
              daily_ai_count: currentCount,
              limit: DAILY_AI_LIMIT,
              remaining: 0,
            }), {
              status: 403,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }
          shouldRefundOnFailure = true;
        } else {
          // Geriye dönük yedek (yeni SQL RPC henüz çalıştırılmamışsa)
          const { data: usageData } = await supabase.rpc("get_daily_usage", { p_user_id: targetId });
          const existingCount = typeof usageData?.daily_ai_count === "number" ? usageData.daily_ai_count : 0;
          if (existingCount >= DAILY_AI_LIMIT) {
            const quotaErrorMsg = `Bugünkü yapay zeka soru hakkınız doldu (Günlük limit: ${DAILY_AI_LIMIT} soru). Limitiniz yarın otomatik olarak yenilenecektir.`;
            return new Response(JSON.stringify({
              error: quotaErrorMsg,
              code: "AI_QUOTA_EXCEEDED",
              daily_ai_count: existingCount,
              limit: DAILY_AI_LIMIT,
              remaining: 0,
            }), {
              status: 403,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }
          const { data: updatedCount } = await supabase.rpc("increment_daily_usage", {
            p_user_id: targetId,
            p_type: "ai",
          });
          currentCount = typeof updatedCount === "number" ? updatedCount : existingCount + 1;
          shouldRefundOnFailure = true;
        }
      }

      // 5. DeepSeek API İsteği
      const apiKey = Deno.env.get("DEEPSEEK_API_KEY");
      if (!apiKey) {
        console.error("[ask-ai] DEEPSEEK_API_KEY secret is missing.");
        const quota = await refundQuotaOnError();
        return new Response(JSON.stringify({
          error: "Yapay zeka servisi geçici olarak kullanılamıyor.",
          code: "SERVICE_UNAVAILABLE",
          ...(quota ? { quota } : {}),
        }), {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const payload: Record<string, unknown> = {
        model: "deepseek-chat",
        messages,
        temperature: 0.35,
        max_tokens: 2048,
        top_p: 0.9,
      };

      // Maksimum araç turuna ulaşıldıysa artık yalnızca nihai metin yanıtı iste
      if (tools.length > 0 && currentHop < MAX_TOOL_HOPS) {
        payload.tools = tools;
      }

      const response = await fetch("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const rawErr = await response.text();
        console.error("[ask-ai] DeepSeek upstream error:", response.status, rawErr.slice(0, 500));
        const quota = await refundQuotaOnError();
        return new Response(JSON.stringify({
          error: "Yapay zeka yanıt üretirken bir sorun oluştu. Lütfen biraz sonra tekrar deneyin.",
          code: "UPSTREAM_ERROR",
          ...(quota ? { quota } : {}),
        }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const data = await response.json();
      const msg = data?.choices?.[0]?.message;
      const hasToolCalls = Array.isArray(msg?.tool_calls) && msg.tool_calls.length > 0;
      const hasReplyText = typeof msg?.content === "string" && msg.content.trim().length > 0;
      if (!msg || (!hasToolCalls && !hasReplyText)) {
        throw new Error("Empty upstream message");
      }

      // Yanıt başarıyla üretildi — artık iade yapma
      shouldRefundOnFailure = false;
      let nextContinuationToken: string | undefined;

      if (hasToolCalls && currentHop < MAX_TOOL_HOPS) {
        nextContinuationToken = await createContinuationToken(signingSecret, {
          uid: targetId,
          hop: currentHop + 1,
          exp: Date.now() + CONTINUATION_TTL_MS,
          count: currentCount,
        });
      }

      return new Response(JSON.stringify({
        reply: msg.content,
        tool_calls: hasToolCalls ? msg.tool_calls : undefined,
        continuation_token: nextContinuationToken,
        quota: {
          daily_ai_count: currentCount,
          limit: DAILY_AI_LIMIT,
          remaining: Math.max(0, DAILY_AI_LIMIT - currentCount),
        },
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (error: any) {
      console.error("[ask-ai] Unexpected error:", error?.message || error);
      const quota = await refundQuotaOnError();
      return new Response(JSON.stringify({
        error: "Sunucu tarafında beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.",
        code: "SERVER_ERROR",
        ...(quota ? { quota } : {}),
      }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  },
};
