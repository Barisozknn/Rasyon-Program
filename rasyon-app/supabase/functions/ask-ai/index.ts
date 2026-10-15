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

      // Supabase Bağlantısı ve Güvenlik Kontrolü
      const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
      const supabase = createClient(supabaseUrl, supabaseKey);

      // Güvenlik: Authorization header'ındaki JWT token'dan kullanıcıyı doğrula
      const authHeader = req.headers.get("Authorization") || "";
      let targetId = deviceId;

      if (authHeader) {
        const token = authHeader.replace(/^Bearer\s+/i, "");
        const { data: userData } = await supabase.auth.getUser(token);
        if (userData?.user) {
          targetId = userData.user.id; // Doğrulanmış kullanıcı ID'si esas alınır
        }
      }

      if (!targetId) {
        throw new Error("Yetkisiz erişim: Kullanıcı veya cihaz kimliği eksik.");
      }

      const { data: codeData, error: dbError } = await supabase
        .from("ai_activation_codes")
        .select("id")
        .or(`user_id.eq.${targetId},device_id.eq.${targetId}`)
        .eq("is_used", true)
        .maybeSingle();

      if (dbError || !codeData) {
        throw new Error("Yetkisiz erişim: Bu hesap için geçerli bir aktivasyon bulunamadı.");
      }

      // Güvenlik duvarı geçildi, DeepSeek API'ye istek yapılıyor
      const apiKey = Deno.env.get("DEEPSEEK_API_KEY");
      if (!apiKey) {
        throw new Error("API Key is missing");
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
        throw new Error(err);
      }

      const data = await response.json();
      const msg = data.choices[0].message;
      
      return new Response(JSON.stringify({ 
        reply: msg.content,
        tool_calls: msg.tool_calls
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (error: any) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }
};
