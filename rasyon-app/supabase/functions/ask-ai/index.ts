import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export default {
  async fetch(req: Request) {
    if (req.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }

    try {
      const { messages, deviceId, tools } = await req.json();

      // Supabase Admin Bağlantısı (service_role)
      const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
      const supabase = createClient(supabaseUrl, supabaseKey);

      // Güvenlik: Authorization header'ındaki JWT token'dan kullanıcıyı doğrula (Hesap Zorunludur)
      const authHeader = req.headers.get("Authorization") || "";
      let targetId: string | null = null;

      if (authHeader) {
        const token = authHeader.replace(/^Bearer\s+/i, "");
        const { data: userData } = await supabase.auth.getUser(token);
        if (userData?.user) {
          targetId = userData.user.id; // Doğrulanmış kullanıcı ID'si esas alınır
        }
      }

      if (!targetId) {
        return new Response(JSON.stringify({ 
          error: "Yapay zeka asistanını kullanabilmek için lütfen hesabınıza giriş yapınız.",
          code: "AUTH_REQUIRED"
        }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // 1. PRO Kullanıcı Kontrolü (is_user_pro RPC ve eski ai_activation_codes uyumluluğu)
      let isPro = false;
      const { data: proResult } = await supabase.rpc("is_user_pro", { p_uid: targetId });
      if (proResult === true) {
        isPro = true;
      } else {
        // Geriye dönük uyumluluk: Eski sistemde kod aktifleştirmiş kullanıcılar
        const { data: legacyCode } = await supabase
          .from("ai_activation_codes")
          .select("id")
          .or(`user_id.eq.${targetId},device_id.eq.${targetId}`)
          .eq("is_used", true)
          .maybeSingle();
        if (legacyCode) {
          isPro = true;
        }
      }

      // 2. Günlük Kota Kontrolü (Free: 2 soru, PRO: 30 soru)
      const limit = isPro ? 30 : 2;
      let dailyAiCount = 0;

      const { data: usageData } = await supabase.rpc("get_daily_usage", { p_user_id: targetId });
      if (usageData && typeof usageData.daily_ai_count === "number") {
        dailyAiCount = usageData.daily_ai_count;
      }

      // Eğer son mesaj bir tool cevabıysa (role === 'tool'), bu mevcut sorunun devam döngüsüdür
      const isToolContinuation = Array.isArray(messages) && messages.length > 0 && messages[messages.length - 1]?.role === "tool";

      if (!isToolContinuation && dailyAiCount >= limit) {
        const quotaErrorMsg = isPro
          ? "Bugünkü yapay zeka soru hakkınız doldu (PRO günlük kota: 30 soru). Yarın tekrar sorabilirsiniz."
          : "Bugünkü ücretsiz yapay zeka soru hakkınız doldu (Günlük kota: 2 soru). Sınırsız uzman rasyon danışmanlığı için PRO lisansa geçiniz.";

        return new Response(JSON.stringify({ 
          error: quotaErrorMsg,
          code: "AI_QUOTA_EXCEEDED",
          daily_ai_count: dailyAiCount,
          limit,
          is_pro: isPro
        }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // 3. DeepSeek API İstek Hazırlığı
      const apiKey = Deno.env.get("DEEPSEEK_API_KEY");
      if (!apiKey) {
        throw new Error("DeepSeek API Key is missing in Supabase secrets");
      }

      const payload: any = {
        model: "deepseek-chat",
        messages,
        temperature: 0.35,
        max_tokens: 4096,
        top_p: 0.9,
      };

      if (tools && tools.length > 0) {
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
        const err = await response.text();
        throw new Error(`DeepSeek API Hatası: ${err}`);
      }

      const data = await response.json();
      const msg = data.choices[0].message;

      // 4. Günlük Sayacı Artır (YALNIZCA nihai kullanıcı yanıtı üretildiğinde; Tool Call çağrılarında sayaç artırılmaz!)
      const isToolCall = Boolean(msg.tool_calls && msg.tool_calls.length > 0);
      let newCount = dailyAiCount;

      if (!isToolCall) {
        try {
          await supabase.rpc("increment_daily_usage", { 
            p_user_id: targetId, 
            p_type: "ai" 
          });
          newCount = dailyAiCount + 1;
        } catch (err) {
          console.warn("daily_usage_counters güncellenemedi:", err);
        }
      }
      
      return new Response(JSON.stringify({ 
        reply: msg.content,
        tool_calls: msg.tool_calls,
        quota: {
          daily_ai_count: newCount,
          limit,
          is_pro: isPro
        }
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (error: any) {
      return new Response(JSON.stringify({ 
        error: error.message,
        code: "SERVER_ERROR"
      }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }
};
