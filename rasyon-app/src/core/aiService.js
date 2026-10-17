import { getSupabaseClient } from '../data/sync/supabaseClient.js';
import { getSyncState } from '../data/sync/syncManager.js';
import { toolsSchema } from './aiToolsSchema.js';
import { handleToolCall } from './toolHandler.js';

/**
 * Sends a full conversation to the Supabase Edge Function 'ask-ai'.
 *
 * @param {Array<{role: string, content: string}>} messages - Full conversation history
 * @returns {Promise<string>} The AI's response text.
 */
export async function askGemini(messages) {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase bağlantısı kurulamadı. Lütfen .env dosyasındaki ayarlarınızı kontrol edin.");
  }

  // Bulut hesabı doğrulaması
  const syncUser = getSyncState()?.user;
  let user = syncUser;
  if (!user) {
    const { data: sessionData } = await supabase.auth.getSession();
    user = sessionData?.session?.user;
  }

  if (!user) {
    throw new Error("Yapay zeka asistanını kullanabilmek için lütfen bulut hesabınıza giriş yapın.");
  }

  // Cihaz/hesap kimliği olarak kullanıcının doğrulanmış UUID'sini gönderiyoruz
  const deviceId = user.id;

  // Orijinal mesajları korumak için kopyasını alıyoruz
  let currentMessages = [...messages];
  let maxLoops = 5; // Sonsuz döngü koruması
  let loopCount = 0;

  while (loopCount < maxLoops) {
    loopCount++;
    try {
      // Araç şemalarını (toolsSchema) isteğe ekliyoruz
      const { data, error } = await supabase.functions.invoke('ask-ai', {
        body: { messages: currentMessages, deviceId, tools: toolsSchema }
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
          const { triggerProModal } = await import('./licenseManager.js');
          triggerProModal({
            feature: 'ai',
            title: 'Günlük Soru Sınırı',
            message: errMsg || 'Bugünkü ücretsiz yapay zeka soru hakkınız doldu (Günlük kota: 2 soru). Sınırsız uzman rasyon danışmanlığı için PRO plana geçebilirsiniz.',
          });
          throw new Error('Bugünkü yapay zeka soru hakkınız doldu.');
        }

        if (status === 401 || errCode === 'AUTH_REQUIRED' || errMsg.includes('hesabınıza giriş')) {
          const { openAuthModal } = await import('../ui/components/authPanel.js');
          openAuthModal({
            mandatory: true,
            message: 'Yapay zeka asistanını kullanabilmek için lütfen hesabınıza giriş yapınız.'
          });
          throw new Error('Yapay zeka için hesap girişi zorunludur.');
        }

        throw new Error(errMsg || `Edge Function Hatası: ${error.message}`);
      }

      if (data && data.tool_calls) {
        // AI tool çağırdı, önce asistanın kendi mesajını (ve tool_calls verisini) ekle
        const assistantMessage = {
          role: 'assistant',
          content: data.reply || null,
          tool_calls: data.tool_calls
        };
        currentMessages.push(assistantMessage);

        // Her bir tool'u frontend'de çalıştır ve sonucunu tool rolüyle mesaja ekle
        for (const toolCall of data.tool_calls) {
          try {
            const result = await handleToolCall(toolCall.function.name, toolCall.function.arguments);
            currentMessages.push({
              role: 'tool',
              tool_call_id: toolCall.id,
              name: toolCall.function.name,
              content: JSON.stringify(result)
            });
          } catch (toolErr) {
            console.error("Tool execution error:", toolErr);
            currentMessages.push({
              role: 'tool',
              tool_call_id: toolCall.id,
              name: toolCall.function.name,
              content: JSON.stringify({ error: toolErr.message })
            });
          }
        }
        // Döngü başa dönecek ve currentMessages (tool sonuçlarıyla) tekrar Edge Function'a gidecek
      } else if (data && data.reply) {
        // Kota bilgisini asenkron güncelle
        import('./licenseManager.js').then(m => m.fetchLicenseStatus()).catch(() => {});
        return data.reply; // Nihai yanıtı döndür
      } else if (data && data.error) {
        if (data.code === 'AI_QUOTA_EXCEEDED' || data.error.includes('soru hakkınız doldu')) {
          const { triggerProModal } = await import('./licenseManager.js');
          triggerProModal({
            feature: 'ai',
            title: 'Günlük Soru Sınırı',
            message: data.error || 'Bugünkü yapay zeka soru hakkınız doldu. Sınırsız uzman rasyon danışmanlığı için PRO plana geçebilirsiniz.',
          });
          throw new Error(data.error);
        }
        if (data.error.includes("Yetkisiz erişim") || data.error.includes("aktivasyon")) {
          handleAuthRevocation();
        }
        throw new Error(data.error);
      } else {
        throw new Error("Yapay zeka boş bir yanıt döndürdü.");
      }

    } catch (error) {
      console.error("Supabase Invoke Error:", error);
      const msg = error.message || "";
      if (
        msg.includes("Bugünkü yapay zeka soru hakkınız doldu") ||
        msg.includes("hesap girişi zorunludur") ||
        msg.includes("hesabınıza giriş")
      ) {
        throw error;
      }
      if (msg.includes("Yetkisiz erişim") || msg.includes("aktivasyon")) {
        handleAuthRevocation();
      }
      throw new Error(`AI İletişim Hatası: ${error.message || "Bilinmeyen bir hata oluştu."}`);
    }
  }

  throw new Error("Yapay zeka çok fazla işlem yaptı (Döngü limitine ulaşıldı). Lütfen daha basit bir komut verin.");
}

let isRevoking = false;

function handleAuthRevocation() {
  const wasActive = localStorage.getItem('ai_activated') === 'true';
  if (!wasActive || isRevoking) return; // Zaten devre dışı ise veya işlem sürüyorsa tekrar tetikleme

  isRevoking = true;
  localStorage.removeItem('ai_activated');

  const syncUser = getSyncState()?.user;
  if (syncUser?.user_metadata) {
    syncUser.user_metadata.ai_activated = false;
  }

  getSupabaseClient().then(c => {
    if (c) {
      return c.auth.updateUser({ data: { ai_activated: false } });
    }
  }).catch(err => {
    console.warn('ai_activated metadata update error:', err);
  }).finally(() => {
    isRevoking = false;
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('rasyon:ai-deactivated'));
  }
}

/**
 * Kullanıcının yapay zeka aktivasyon durumunu canlı olarak Supabase veritabanından sorgular.
 * Kod silinmişse veya aktif değilse yerel durumu temizler, kilit event'ini tetikler ve false döner.
 * @returns {Promise<boolean>}
 */
let _checkAiPromise = null;

/**
 * Kullanıcının yapay zeka aktivasyon durumunu canlı olarak Supabase veritabanından sorgular.
 * Kod silinmişse veya aktif değilse yerel durumu temizler, kilit event'ini tetikler ve false döner.
 * Eşzamanlı çağrılarda tek bir istek üzerinden çözümlenir (deduplicated).
 * @returns {Promise<boolean>}
 */
export async function checkAiActivationStatus() {
  if (_checkAiPromise) return _checkAiPromise;
  _checkAiPromise = _doCheckAiActivationStatus().finally(() => {
    _checkAiPromise = null;
  });
  return _checkAiPromise;
}

async function _doCheckAiActivationStatus() {
  try {
    const supabase = await getSupabaseClient();
    if (!supabase) return localStorage.getItem('ai_activated') === 'true';

    let user = getSyncState()?.user;
    if (!user) {
      const { data: sessionData } = await supabase.auth.getSession();
      user = sessionData?.session?.user;
    }

    if (!user) {
      localStorage.removeItem('ai_activated');
      return false;
    }

    const { data: isActive, error } = await supabase.rpc('check_ai_activation');
    if (error) {
      console.warn('check_ai_activation RPC error, fallback to local state:', error);
      return localStorage.getItem('ai_activated') === 'true';
    }

    if (isActive) {
      localStorage.setItem('ai_activated', 'true');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('rasyon:ai-tab-update'));
      }
      return true;
    } else {
      const wasActive = localStorage.getItem('ai_activated') === 'true';
      if (wasActive) {
        handleAuthRevocation();
      }
      return false;
    }
  } catch (err) {
    console.warn('checkAiActivationStatus hatası:', err);
    return localStorage.getItem('ai_activated') === 'true';
  }
}

