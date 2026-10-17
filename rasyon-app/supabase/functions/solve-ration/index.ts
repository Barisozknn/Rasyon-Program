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
      const body = await req.json().catch(() => ({}));
      const { opts, lp } = body;

      // Supabase Bağlantısı
      const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
      const supabase = createClient(supabaseUrl, supabaseKey);

      // Kullanıcı Kimlik Doğrulama (Hesap Bağlama Zorunludur)
      const authHeader = req.headers.get("Authorization") || "";
      let userId: string | null = null;

      if (authHeader) {
        const token = authHeader.replace(/^Bearer\s+/i, "");
        const { data: userData } = await supabase.auth.getUser(token);
        if (userData?.user) {
          userId = userData.user.id;
        }
      }

      if (!userId) {
        return new Response(JSON.stringify({ 
          error: "Rasyon optimizasyonu çalıştırabilmek için lütfen hesabınıza giriş yapınız.",
          code: "AUTH_REQUIRED"
        }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // 1. PRO Kullanıcı Doğrulama
      const { data: isProRpc } = await supabase.rpc("is_user_pro", { p_uid: userId });
      const isPro = Boolean(isProRpc);

      // CNCPS, NASEM 2021 ve INRA 2018 İleri Biyolojik Motorları PRO Doğrulaması
      const isCncps = Boolean(opts?.isCncps || lp?._meta?.isCncps || lp?.isCncps);
      const scienceModel = String(opts?.scienceModel || lp?._meta?.scienceModel || lp?.scienceModel || "");
      const isAdvancedModel = isCncps || scienceModel === "NASEM2021" || scienceModel === "INRA2018";
      if (isAdvancedModel && !isPro) {
        return new Response(JSON.stringify({
          error: "CNCPS v6.5, NASEM 2021 ve INRA 2018 ileri bilimsel modelleri PRO lisansa özeldir. Lütfen PRO plana geçiniz.",
          code: "SCIENCE_MODEL_PRO_REQUIRED",
          is_pro: false
        }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // 2. Günlük Kota Kontrolü (Free: 3 çözüm/gün, PRO: Sınırsız)
      let dailySolverCount = 0;
      if (!isPro) {
        const { data: usageData } = await supabase.rpc("get_daily_usage", { p_user_id: userId });
        if (usageData && typeof usageData.daily_solver_count === "number") {
          dailySolverCount = usageData.daily_solver_count;
        }

        if (dailySolverCount >= 3) {
          return new Response(JSON.stringify({
            error: "Bugünkü optimizasyon hakkınız doldu (Ücretsiz kullanıcılar için günde 3 formülasyon). Sınırsız otomatik rasyon çözümü için PRO lisansa geçiniz.",
            code: "SOLVER_LIMIT_REACHED",
            daily_solver_count: dailySolverCount,
            solver_limit: 3,
            is_pro: false
          }), {
            status: 403,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }

      // 3. Sayaç Artırma (Tekrarlı alt-iterasyonlar için skipIncrement desteklenir)
      const skipIncrement = Boolean(body?.skipIncrement || opts?.skipIncrement);
      let newCount = dailySolverCount;

      if (!skipIncrement) {
        try {
          await supabase.rpc("increment_daily_usage", { 
            p_user_id: userId, 
            p_type: "solver" 
          });
          newCount = dailySolverCount + 1;
        } catch (err) {
          console.warn("Solver sayacı artırılamadı:", err);
        }
      }

      const result = {
        success: true,
        authorized: true,
        message: "Optimizasyon izni doğrulandı.",
        quota: {
          daily_solver_count: newCount,
          solver_limit: isPro ? -1 : 3,
          is_pro: isPro
        }
      };

      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (error: any) {
      return new Response(JSON.stringify({ 
        error: error.message || "Bilinmeyen optimizasyon hatası",
        code: "SOLVER_ERROR"
      }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }
};
