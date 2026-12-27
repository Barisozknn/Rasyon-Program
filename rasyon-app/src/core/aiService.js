import { getSupabaseClient } from '../data/sync/supabaseClient.js';
import { getSyncState } from '../data/sync/syncManager.js';
import { toolsSchema } from './aiToolsSchema.js';
import { handleToolCall } from './toolHandler.js';

export const DAILY_AI_LIMIT = 10;
export const MAX_TOOL_RESULT_CHARS = 14_000;   // ask-ai 16.000 karakter tool mesajı tavanı altında güvenli sınır
export const MAX_SYSTEM_MSG_CHARS = 15_000;    // ask-ai 16.000 karakter system mesajı tavanı altında güvenli sınır

/**
 * Araç çıktısını `ask-ai` Edge Function limitini aşmayacak geçerli JSON metnine çevirir.
 * Büyük dizilerde eleman sayısını ikili arama / kademeli azaltma ile sınırlar.
 * @param {*} result
 * @param {number} [maxChars=MAX_TOOL_RESULT_CHARS]
 * @returns {string}
 */
export function serializeToolResult(result, maxChars = MAX_TOOL_RESULT_CHARS) {
  const full = JSON.stringify(result);
  if (full.length <= maxChars) return full;

  if (Array.isArray(result)) {
    let hi = result.length;
    let lo = 0;
    let best = JSON.stringify({ items: [], totalCount: result.length, truncated: true });
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const candidate = JSON.stringify({
        items: result.slice(0, mid),
        totalCount: result.length,
        shownCount: mid,
        truncated: true,
      });
      if (candidate.length <= maxChars) {
        best = candidate;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  }

  const budget = Math.max(200, maxChars - 100);
  return JSON.stringify({
    truncated: true,
    originalChars: full.length,
    preview: full.slice(0, budget),
  });
}

let _quotaCache = {
  daily_ai_count: 0,
  ai_limit: DAILY_AI_LIMIT,
  remaining: DAILY_AI_LIMIT,
  can_ask_ai: true,
  usage_date: null,
};

function updateQuotaCache(partial) {
  const limit = Number.isFinite(Number(partial?.ai_limit ?? partial?.limit))
    ? Number(partial.ai_limit ?? partial.limit)
    : DAILY_AI_LIMIT;
  const count = Number.isFinite(Number(partial?.daily_ai_count))
    ? Math.max(0, Number(partial.daily_ai_count))
    : _quotaCache.daily_ai_count;
  const remaining = Math.max(0, limit - count);

  _quotaCache = {
    daily_ai_count: count,
    ai_limit: limit,
    remaining,
    can_ask_ai: count < limit,
    usage_date: partial?.usage_date ?? _quotaCache.usage_date,
  };

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('rasyon:ai-quota-updated', { detail: { ..._quotaCache } }));
  }

  return { ..._quotaCache };
}

/**
 * Son bilinen günlük AI kota bilgisini döndürür.
 */
export function getCachedAiQuota() {
  return { ..._quotaCache };
}

/**
 * Test ortamları için kota önbelleğini sıfırlar.
 */
export function _resetAiQuotaCache() {
  _quotaCache = {
    daily_ai_count: 0,
    ai_limit: DAILY_AI_LIMIT,
    remaining: DAILY_AI_LIMIT,
    can_ask_ai: true,
    usage_date: null,
  };
}

/**
 * Kullanıcının günlük AI soru kullanımını Supabase RPC (`get_daily_usage`) üzerinden çeker.
 * @returns {Promise<{daily_ai_count: number, ai_limit: number, remaining: number, can_ask_ai: boolean}>}
 */
export async function fetchAiQuota() {
  try {
    const supabase = await getSupabaseClient();
    if (!supabase) return getCachedAiQuota();

    let userId = getSyncState()?.user?.id;
    if (!userId) {
      const { data: sessionData } = await supabase.auth.getSession();
      userId = sessionData?.session?.user?.id;
    }

    if (!userId) {
      return updateQuotaCache({ daily_ai_count: 0, ai_limit: DAILY_AI_LIMIT });
    }

    const { data, error } = await supabase.rpc('get_daily_usage');
    if (error || !data?.success) {
      if (error) console.warn('get_daily_usage RPC hatası:', error);
      return getCachedAiQuota();
    }

    return updateQuotaCache(data);
  } catch (err) {
    console.warn('fetchAiQuota hatası:', err);
    return getCachedAiQuota();
  }
}

/**
 * Sends a full conversation to the Supabase Edge Function 'ask-ai'.
 * Kullanıcı başına günlük 10 soru limiti sunucu tarafında uygulanır.
 *
 * @param {Array<{role: string, content: string}>} messages - Full conversation history
 * @returns {Promise<string>} The AI's response text.
 */
export async function askGemini(messages) {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase bağlantısı kurulamadı. Lütfen .env dosyasındaki ayarlarınızı kontrol edin.");
  }

  // Bulut hesabı doğrulaması (kullanıcı başına günlük 10 soru limiti için gereklidir)
  let user = getSyncState()?.user;
  if (!user) {
    const { data: sessionData } = await supabase.auth.getSession();
    user = sessionData?.session?.user;
  }

  if (!user) {
    const err = new Error("Yapay zeka asistanını kullanabilmek için lütfen bulut hesabınıza giriş yapın.");
    err.code = "AUTH_REQUIRED";
    throw err;
  }

  let currentMessages = messages.map((m) => {
    if (m && m.role === 'system' && typeof m.content === 'string' && m.content.length > MAX_SYSTEM_MSG_CHARS) {
      return { ...m, content: m.content.slice(0, MAX_SYSTEM_MSG_CHARS) };
    }
    return m;
  });
  let continuationToken = null;
  const maxLoops = 5; // Sonsuz döngü koruması
  let loopCount = 0;

  while (loopCount < maxLoops) {
    loopCount++;
    try {
      const reqBody = { messages: currentMessages, tools: toolsSchema };
      if (continuationToken) {
        reqBody.continuation_token = continuationToken;
      }
      const { data, error } = await supabase.functions.invoke('ask-ai', {
        body: reqBody,
      });

      if (error) {
        console.error("Supabase Edge Function Hatası:", error);
        let errBody = null;
        try {
          if (error.context && typeof error.context.json === 'function') {
            errBody = await error.context.json();
          }
        } catch (_) {}

        const status = error.context?.status || error.status;
        const errCode = errBody?.code || '';
        const errMsg = errBody?.error || error.message || '';

        if (
          status === 403 ||
          errCode === 'AI_QUOTA_EXCEEDED' ||
          errMsg.includes('AI_QUOTA_EXCEEDED') ||
          errMsg.includes('soru hakkınız doldu')
        ) {
          const limit = errBody?.limit ?? DAILY_AI_LIMIT;
          updateQuotaCache({ daily_ai_count: errBody?.daily_ai_count ?? limit, ai_limit: limit });
          const quotaErr = new Error(
            errMsg || `Bugünkü yapay zeka soru hakkınız doldu (Günlük limit: ${limit} soru). Limitiniz yarın otomatik olarak yenilenecektir.`
          );
          quotaErr.code = 'AI_QUOTA_EXCEEDED';
          throw quotaErr;
        }

        if (status === 429 || errCode === 'RATE_LIMITED') {
          const rateErr = new Error(errMsg || 'Çok hızlı istek gönderdiniz. Lütfen bir dakika bekleyip tekrar deneyin.');
          rateErr.code = 'RATE_LIMITED';
          throw rateErr;
        }

        if (status === 401 || errCode === 'AUTH_REQUIRED' || errMsg.includes('hesabınıza giriş')) {
          const { openAuthModal } = await import('../ui/components/authPanel.js');
          openAuthModal({
            message: 'Yapay zeka asistanını kullanabilmek ve günlük 10 soru hakkınızdan yararlanabilmek için lütfen hesabınıza giriş yapınız.',
          });
          const authErr = new Error('Yapay zeka için hesap girişi zorunludur.');
          authErr.code = 'AUTH_REQUIRED';
          throw authErr;
        }

        if (errBody?.quota) {
          updateQuotaCache(errBody.quota);
        }

        throw new Error(errMsg || `Edge Function Hatası: ${error.message}`);
      }

      if (data && data.tool_calls) {
        continuationToken = data.continuation_token || null;
        if (data.quota) {
          updateQuotaCache(data.quota);
        }
        const assistantMessage = {
          role: 'assistant',
          content: data.reply || null,
          tool_calls: data.tool_calls,
        };
        currentMessages.push(assistantMessage);

        for (const toolCall of data.tool_calls) {
          try {
            const result = await handleToolCall(toolCall.function.name, toolCall.function.arguments);
            currentMessages.push({
              role: 'tool',
              tool_call_id: toolCall.id,
              name: toolCall.function.name,
              content: serializeToolResult(result),
            });
          } catch (toolErr) {
            console.error("Tool execution error:", toolErr);
            currentMessages.push({
              role: 'tool',
              tool_call_id: toolCall.id,
              name: toolCall.function.name,
              content: JSON.stringify({ error: toolErr.message }),
            });
          }
        }
      } else if (data && data.reply) {
        if (data.quota) {
          updateQuotaCache(data.quota);
        } else {
          fetchAiQuota().catch(() => {});
        }
        return data.reply;
      } else if (data && data.error) {
        if (data.code === 'AI_QUOTA_EXCEEDED' || data.error.includes('soru hakkınız doldu')) {
          const limit = data.limit ?? DAILY_AI_LIMIT;
          updateQuotaCache({ daily_ai_count: data.daily_ai_count ?? limit, ai_limit: limit });
          const quotaErr = new Error(data.error);
          quotaErr.code = 'AI_QUOTA_EXCEEDED';
          throw quotaErr;
        }
        throw new Error(data.error);
      } else {
        throw new Error("Yapay zeka boş bir yanıt döndürdü.");
      }
    } catch (error) {
      console.error("Supabase Invoke Error:", error);
      if (error.code === 'AI_QUOTA_EXCEEDED' || error.code === 'AUTH_REQUIRED' || error.code === 'RATE_LIMITED') {
        throw error;
      }
      const msg = error.message || "";
      if (
        msg.includes("soru hakkınız doldu") ||
        msg.includes("hesap girişi zorunludur") ||
        msg.includes("hesabınıza giriş")
      ) {
        throw error;
      }
      throw new Error(`AI İletişim Hatası: ${error.message || "Bilinmeyen bir hata oluştu."}`);
    }
  }

  throw new Error("Yapay zeka çok fazla işlem yaptı (Döngü limitine ulaşıldı). Lütfen daha basit bir komut verin.");
}
