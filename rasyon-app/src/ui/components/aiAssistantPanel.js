import { t, getLanguage } from '../i18n.js';
import { askGemini, fetchAiQuota, DAILY_AI_LIMIT } from '../../core/aiService.js';
import { getNativeSpeechPlugin, isNativeAndroidApp } from '../../utils/nativePlatform.js';
import { showToast, escHtml } from '../utils.js';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { newId } from '../../data/uuid.js';
import { getAiChats, saveAiChat, deleteAiChat, rationGetAll, animalProfileGetAll, observationGetAll, getActiveFarm, feedGetAll, herdGroupGetAll, priceHistoryGetAll } from '../../data/db.js';
import { getSettings } from '../../data/settings.js';
import { getSyncState } from '../../data/sync/syncManager.js';
import { getSupabaseClient } from '../../data/sync/supabaseClient.js';

// ─── Sabit Limitler ───────────────────────────────────────────────────────────
const MAX_HISTORY_MESSAGES = 10;     // API'ya gönderilecek maksimum önceki mesaj sayısı
const MAX_CONTEXT_RATIONS = 30;      // Fihristte gönderilecek en güncel rasyon sayısı
const MAX_CONTEXT_PROFILES = 30;     // Fihristte gönderilecek en güncel hayvan profili sayısı
const MAX_CONTEXT_GROUPS = 20;       // Fihristte gönderilecek maksimum sürü grubu sayısı
const MAX_SYSTEM_PROMPT_CHARS = 14_000; // ask-ai 16.000 karakter sınırı için güvenli tavan
const MAX_NAME_CHARS = 80;

let chats = [];
let activeChatId = null;
let _activeNativeSpeechCleanup = null;
let _activeQuotaEventCleanup = null;

function clipStr(v, max = MAX_NAME_CHARS) {
  const s = String(v ?? '');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

// ─── Zengin Bağlam Verisi Oluşturucu ─────────────────────────────────────────

/**
 * IndexedDB'den fihrist verilerini çekerek AI'ın kullanacağı özet (slim) bağlamı oluşturur.
 * Yüksek veri hacminde ask-ai Edge Function'ının 16.000 karakter / 64 KB tavanını
 * aşmamak için en güncel kayıtlarla sınırlandırılır.
 */
export async function buildContextData() {
  try {
    const [allRations, allProfiles, activeFarm, allHerdGroups] = await Promise.all([
      rationGetAll().catch(() => []),
      animalProfileGetAll().catch(() => []),
      getActiveFarm().catch(() => null),
      herdGroupGetAll().catch(() => []),
    ]);

    const settings = getSettings();

    // Rasyon fihristi (İsim, ID ve Tarih) - Yeniden eskiye sıralı, en güncel MAX_CONTEXT_RATIONS
    const rationList = [...allRations]
      .sort((a, b) => new Date(b.updatedAt || b.createdAt || b._createdAt || 0) - new Date(a.updatedAt || a.createdAt || a._createdAt || 0))
      .slice(0, MAX_CONTEXT_RATIONS)
      .map(r => {
        const dateVal = r.createdAt || r._createdAt || r.updatedAt;
        const dateStr = dateVal ? new Date(dateVal).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Bilinmiyor';
        return {
          id: r.id || null,
          name: clipStr(r.name || 'İsimsiz Rasyon'),
          date: dateStr
        };
      });

    // Profil fihristi - Yeniden eskiye sıralı, en güncel MAX_CONTEXT_PROFILES
    const profileList = [...allProfiles]
      .sort((a, b) => new Date(b.updatedAt || b.createdAt || b._createdAt || 0) - new Date(a.updatedAt || a.createdAt || a._createdAt || 0))
      .slice(0, MAX_CONTEXT_PROFILES)
      .map(p => {
        const dateVal = p.createdAt || p._createdAt || p.updatedAt;
        const dateStr = dateVal ? new Date(dateVal).toLocaleDateString('tr-TR') : 'Bilinmiyor';
        return {
          id: p.id || null,
          name: clipStr(p.name || 'İsimsiz Profil'),
          date: dateStr
        };
      });

    // Grup fihristi - Maksimum MAX_CONTEXT_GROUPS
    const groupList = allHerdGroups.slice(0, MAX_CONTEXT_GROUPS).map(g => ({
      id: g.id || null,
      name: clipStr(g.name || 'İsimsiz Grup')
    }));

    const truncated =
      allRations.length > rationList.length ||
      allProfiles.length > profileList.length ||
      allHerdGroups.length > groupList.length;

    return {
      farm: {
        name: clipStr(activeFarm?.name || settings.farm?.name || 'Bilinmiyor')
      },
      summary: `Sistemde ${allRations.length} rasyon, ${allProfiles.length} hayvan profili ve ${allHerdGroups.length} grup bulunmaktadır.` +
        (truncated ? ` (Fihrist en güncel ${rationList.length} rasyon, ${profileList.length} profil, ${groupList.length} grup ile sınırlandı; diğer kayıtlar için ilgili araçları kullanın.)` : ''),
      ...(truncated ? { truncated: true } : {}),
      fihrist: {
        rations: rationList,
        profiles: profileList,
        groups: groupList
      }
    };
  } catch (err) {
    console.warn('buildContextData hatası (kısmi bağlam kullanılacak):', err);
    return { error: 'Veriler okunamadı' };
  }
}

/**
 * Sistem istemini `ask-ai` 16.000 karakter sınırı altında kalacak biçimde derler.
 * Gerekirse fihrist dizilerini kademeli daraltarak güvenli tavan (14.000 karakter) içine çeker.
 */
export function buildBoundedSystemPrompt(template, contextData, maxChars = MAX_SYSTEM_PROMPT_CHARS) {
  const safeTemplate = String(template || '{{data}}');
  const build = (ctx) => safeTemplate.replace('{{data}}', JSON.stringify(ctx));

  let prompt = build(contextData);
  if (prompt.length <= maxChars) return prompt;

  // Kademeli fihrist daraltma
  const ctx = {
    ...contextData,
    truncated: true,
    fihrist: {
      rations: Array.isArray(contextData?.fihrist?.rations) ? [...contextData.fihrist.rations] : [],
      profiles: Array.isArray(contextData?.fihrist?.profiles) ? [...contextData.fihrist.profiles] : [],
      groups: Array.isArray(contextData?.fihrist?.groups) ? [...contextData.fihrist.groups] : [],
    },
  };

  for (const cap of [15, 8, 3, 0]) {
    ctx.fihrist.rations = ctx.fihrist.rations.slice(0, cap);
    ctx.fihrist.profiles = ctx.fihrist.profiles.slice(0, cap);
    ctx.fihrist.groups = ctx.fihrist.groups.slice(0, cap);
    prompt = build(ctx);
    if (prompt.length <= maxChars) return prompt;
  }

  return prompt.slice(0, maxChars);
}

// ─── Ana Panel Renderlayıcı ───────────────────────────────────────────────────

export async function renderAiAssistantPanel(container) {
  const syncState = getSyncState();
  let isLoggedIn = syncState && syncState.user;

  if (!isLoggedIn) {
    const supabase = await getSupabaseClient();
    if (supabase) {
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session?.user) {
        isLoggedIn = sessionData.session.user;
      }
    }
  }

  if (!isLoggedIn) {
    const { openAuthModal } = await import('./authPanel.js');
    container.innerHTML = `
      <div class="ai-locked-screen" style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; text-align: center; padding: 2rem;">
        <i class="ti ti-cloud-lock" style="font-size: 5rem; color: var(--text-muted); margin-bottom: 1.5rem;"></i>
        <h2 style="margin-bottom: 1rem; color: var(--text-primary); font-weight: bold;">Bulut Hesabı Gerekli</h2>
        <p style="color: var(--text-secondary); max-width: 400px; margin-bottom: 2rem; line-height: 1.6;">
          Yapay zeka asistanını kullanabilmek ve günlük soru hakkınızı yönetebilmek için lütfen hesabınıza giriş yapın.
        </p>
        <button class="btn btn-accent" id="ai-login-btn" style="padding: 0.75rem 2rem; font-size: 1.05rem; border-radius: 2rem; cursor: pointer;">
          <i class="ti ti-login"></i> Giriş Yap / Kayıt Ol
        </button>
      </div>
    `;
    container.querySelector('#ai-login-btn')?.addEventListener('click', () => {
      openAuthModal({
        mandatory: false,
        message: 'Yapay zeka asistanını kullanabilmek ve günlük 10 soru hakkınızı takip edebilmek için lütfen hesabınıza giriş yapın veya ücretsiz kayıt olun.'
      });
    });
    return;
  }

  // Günlük AI soru kotası (kullanıcı başına 10 soru/gün; aktivasyon kodu gerekmez)
  const quota = await fetchAiQuota();
  const dailyCount = quota.daily_ai_count || 0;
  const limit = quota.ai_limit || DAILY_AI_LIMIT;
  const remaining = Math.max(0, limit - dailyCount);

  // Yükleme sırasında geçici ekran
  container.innerHTML = `<div class="p-4 text-center text-muted"><i class="ti ti-loader ti-spin"></i> Yükleniyor...</div>`;

  try {
    chats = await getAiChats();
  } catch (e) {
    console.error("Sohbetler yüklenemedi:", e);
    chats = [];
  }

  if (chats.length === 0) {
    startNewChat();
  } else if (!activeChatId || !chats.find(c => c.id === activeChatId)) {
    activeChatId = chats[0].id;
  }

  // Önceki render'dan kalan event listener'ları temizle
  if (_activeNativeSpeechCleanup) {
    try { _activeNativeSpeechCleanup(); } catch {}
    _activeNativeSpeechCleanup = null;
  }
  if (_activeQuotaEventCleanup) {
    try { _activeQuotaEventCleanup(); } catch {}
    _activeQuotaEventCleanup = null;
  }

  const getQuotaLevel = (rem) => (rem <= 0 ? 'empty' : rem <= 3 ? 'warn' : 'ok');
  const formatQuotaSummary = (c, lim, rem) =>
    String(t('ai.daily_quota', { count: c, limit: lim, remaining: rem })).replace(/<[^>]*>/g, '').trim();
  const formatQuotaCardSub = (c, lim, rem) =>
    getLanguage() === 'en'
      ? `Used ${c} / ${lim} today · ${rem} left`
      : `Bugün ${c} / ${lim} kullanıldı · ${rem} hak kaldı`;
  const quotaPct = limit > 0 ? Math.max(0, Math.min(100, Math.round((remaining / limit) * 100))) : 0;
  const quotaLevel = getQuotaLevel(remaining);
  const quotaSummaryText = formatQuotaSummary(dailyCount, limit, remaining);
  const quotaCardSubText = formatQuotaCardSub(dailyCount, limit, remaining);

  container.innerHTML = `
    <div class="ai-panel">
      <!-- SOL MENÜ: GEÇMİŞ SOHBETLER (Mobilde Bottom Sheet) -->
      <div class="ai-sidebar-overlay" id="aiSidebarOverlay"></div>
      <div class="ai-sidebar" id="aiSidebar">
        <div class="ai-sidebar-header d-flex d-md-none align-items-center mb-3" style="width: 100%; justify-content: space-between;">
          <h4 class="m-0 d-flex align-items-center gap-2" style="font-weight: bold;"><i class="ti ti-message-circle-2"></i> ${t('ai.chats_title')}</h4>
          <button id="aiCloseSidebarBtn" class="btn btn-icon p-0" style="background: transparent; border:none; color: var(--text-primary);"><i class="ti ti-x" style="font-size: 1.5rem;"></i></button>
        </div>
        <button id="aiNewChatBtn" class="btn btn-primary w-100 mb-3" style="margin-bottom: 1rem; border-radius: 1rem; padding: 0.75rem;">
          <i class="ti ti-plus"></i> ${t('ai.new_chat')}
        </button>
        <div id="aiChatList" class="ai-chat-list">
          <!-- Sohbet Listesi -->
        </div>
        <!-- Masaüstü & Sohbet Menüsü Altı Modern Kota Kartı (sohbet alanını bölmez) -->
        <div class="ai-quota-card" id="ai-quota-card" data-level="${quotaLevel}">
          <div class="ai-quota-card-head">
            <span class="ai-quota-card-label"><i class="ti ti-sparkles"></i> ${getLanguage() === 'en' ? 'Daily AI Quota' : 'Günlük AI Kotası'}</span>
            <span class="ai-quota-card-val" id="ai-quota-card-val">${remaining} / ${limit}</span>
          </div>
          <div class="ai-quota-track">
            <div class="ai-quota-fill" id="ai-quota-fill" style="width: ${quotaPct}%"></div>
          </div>
          <div class="ai-quota-card-sub" id="ai-quota-card-sub">${escHtml(quotaCardSubText)}</div>
        </div>
      </div>

      <!-- SAĞ EKRAN: AKTİF SOHBET -->
      <div class="ai-main">
        <div class="ai-mobile-header d-flex d-md-none align-items-center border-bottom">
          <button type="button" class="ai-quota-pill" id="ai-quota-pill-mobile" data-level="${quotaLevel}" title="${escHtml(quotaSummaryText)}" aria-label="${escHtml(quotaSummaryText)}">
            <i class="ti ti-sparkles"></i>
            <span id="ai-quota-pill-val">${remaining}/${limit}</span>
          </button>
          <h3 class="ai-chat-title m-0">${t('ai.chat_title')}</h3>
          <div class="ai-mobile-header-actions d-flex gap-3">
            <button id="aiMenuBtn" class="btn btn-icon p-0" style="background:transparent; border:none; color:var(--text-primary);"><i class="ti ti-menu-2" style="font-size: 1.45rem;"></i></button>
            <button id="aiDeleteCurrentChatBtn" class="btn btn-icon p-0" style="background:transparent; border:none; color:var(--text-secondary);"><i class="ti ti-trash" style="font-size: 1.4rem;"></i></button>
          </div>
        </div>
        
        <div class="ai-chat-history" id="aiChatHistory">
          <!-- Messages will appear here -->
        </div>
        
        <div class="ai-chat-input-wrapper">
          <div class="ai-chat-input-row">
            <textarea id="aiChatInput" placeholder="${t('ai.placeholder')}" rows="2"></textarea>
            
            <button id="aiMicBtn" type="button" class="btn btn-secondary" title="${t('ai.voice_typing')}" aria-label="${t('ai.voice_typing')}">
              <i class="ti ti-microphone"></i>
            </button>
            
            <button id="aiSendBtn" type="button" class="btn btn-accent" title="${t('ai.send')}" aria-label="${t('ai.send')}">
              <i class="ti ti-send"></i>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  const chatListEl = document.getElementById('aiChatList');
  const chatHistoryEl = document.getElementById('aiChatHistory');
  const chatInput = document.getElementById('aiChatInput');
  const sendBtn = document.getElementById('aiSendBtn');
  const newChatBtn = document.getElementById('aiNewChatBtn');
  // Toggle removed

  // Mobile specific elements
  const menuBtn = document.getElementById('aiMenuBtn');
  const closeSidebarBtn = document.getElementById('aiCloseSidebarBtn');
  const sidebar = document.getElementById('aiSidebar');
  const overlay = document.getElementById('aiSidebarOverlay');
  const deleteCurrentChatBtn = document.getElementById('aiDeleteCurrentChatBtn');

  const openSidebar = () => {
    sidebar.classList.add('open');
    overlay.classList.add('show');
  };

  const closeSidebar = () => {
    sidebar.classList.remove('open');
    overlay.classList.remove('show');
  };

  if (menuBtn) menuBtn.addEventListener('click', openSidebar);
  if (closeSidebarBtn) closeSidebarBtn.addEventListener('click', closeSidebar);
  if (overlay) overlay.addEventListener('click', closeSidebar);

  if (deleteCurrentChatBtn) {
    deleteCurrentChatBtn.addEventListener('click', async () => {
      if (!activeChatId) return;
      if (confirm("Mevcut sohbeti silmek istediğinize emin misiniz?")) {
        await deleteAiChat(activeChatId);
        chats = chats.filter(c => c.id !== activeChatId);
        activeChatId = chats.length > 0 ? chats[0].id : null;
        if (!activeChatId) startNewChat();
        renderSidebar();
        renderHistory();
      }
    });
  }

  const renderSidebar = () => {
    chatListEl.innerHTML = '';
    chats.forEach(chat => {
      const isActive = chat.id === activeChatId ? 'active' : '';
      const title = chat.title || 'Yeni Sohbet';

      let dateHtml = '';
      if (chat.updatedAt) {
        const d = new Date(chat.updatedAt);
        const dateStr = d.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: 'numeric' });
        const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        dateHtml = `<span style="font-size: 0.7rem; opacity: 0.6; margin-left: 1.5rem; white-space: nowrap;">${dateStr} - ${timeStr}</span>`;
      }

      const html = `
        <div class="ai-chat-item ${isActive}" data-id="${escHtml(chat.id)}">
          <div style="flex:1; display:flex; flex-direction:column; overflow:hidden;">
            <div class="ai-chat-item-title"><i class="ti ti-message-circle"></i> <span>${escHtml(title)}</span></div>
            ${dateHtml}
          </div>
          <button class="ai-chat-delete-btn" data-id="${escHtml(chat.id)}" title="Sil"><i class="ti ti-trash"></i></button>
        </div>
      `;
      chatListEl.insertAdjacentHTML('beforeend', html);
    });

    // Event listeners for sidebar items
    chatListEl.querySelectorAll('.ai-chat-item').forEach(item => {
      item.addEventListener('click', (e) => {
        if (e.target.closest('.ai-chat-delete-btn')) return; // Silme butonuna basıldıysa yoksay
        activeChatId = item.dataset.id;
        renderSidebar();
        renderHistory();
        if (window.innerWidth <= 768) closeSidebar();
      });
    });

    chatListEl.querySelectorAll('.ai-chat-delete-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const idToDelete = btn.dataset.id;
        if (confirm("Bu sohbeti silmek istediğinize emin misiniz?")) {
          await deleteAiChat(idToDelete);
          chats = chats.filter(c => c.id !== idToDelete);
          if (activeChatId === idToDelete) {
            activeChatId = chats.length > 0 ? chats[0].id : null;
            if (!activeChatId) startNewChat();
          }
          renderSidebar();
          renderHistory();
        }
      });
    });
  };

  const renderHistory = () => {
    const bannersHtml = `
      <div class="ai-disclaimer" style="margin: 0; flex-shrink: 0;">
        <i class="ti ti-alert-triangle"></i>
        <span>${t('ai.disclaimer')}</span>
      </div>
    `;

    chatHistoryEl.innerHTML = bannersHtml;
    const activeChat = chats.find(c => c.id === activeChatId);
    const messages = activeChat ? (activeChat.messages || []) : [];

    if (messages.length === 0) {
      const isEn = getLanguage() === 'en';
      const prompts = isEn
        ? [
            { icon: 'ti-activity-heartbeat', tone: 'amber',   q: 'Is there an acidosis (SARA) risk in my latest ration?' },
            { icon: 'ti-coins',              tone: 'emerald', q: 'How can I reduce my daily feed cost safely?' },
            { icon: 'ti-shield-check',       tone: 'amber',   q: 'Check dry-cow DCAD and milk fever risk in my herd' },
            { icon: 'ti-chart-line',         tone: 'emerald', q: 'Summarize my herd performance and observation trends' },
          ]
        : [
            { icon: 'ti-activity-heartbeat', tone: 'amber',   q: 'Son rasyonumda asidoz (SARA) riski var mı?' },
            { icon: 'ti-coins',              tone: 'emerald', q: 'Yem maliyetini düşürmek için ne önerirsin?' },
            { icon: 'ti-shield-check',       tone: 'amber',   q: 'Kuru dönem DCAD ve süt humması riskini kontrol et' },
            { icon: 'ti-chart-line',         tone: 'emerald', q: 'Sürü performansımı ve gözlem trendlerimi özetle' },
          ];

      chatHistoryEl.insertAdjacentHTML('beforeend', `
        <div class="ai-empty-state">
          <div class="ai-empty-orb"><i class="ti ti-sparkles"></i></div>
          <p class="ai-empty-title">${t('ai.welcome_title')}</p>
          <p class="ai-empty-sub">${t('ai.welcome_subtitle')}</p>
          <div class="ai-prompt-chips">
            ${prompts.map(p => `
              <button type="button" class="ai-prompt-chip chip-${p.tone}" data-prompt="${escHtml(p.q)}">
                <span class="ai-chip-icon"><i class="ti ${p.icon}"></i></span>
                <span class="ai-chip-text">${escHtml(p.q)}</span>
                <i class="ti ti-arrow-up-right ai-chip-arrow"></i>
              </button>
            `).join('')}
          </div>
        </div>
      `);

      chatHistoryEl.querySelectorAll('.ai-prompt-chip').forEach(chip => {
        chip.addEventListener('click', () => {
          const q = chip.dataset.prompt;
          if (!q || !chatInput) return;
          chatInput.value = q;
          sendMessage();
        });
      });
      return;
    }

    messages.forEach(msg => {
      let msgClass = msg.role === 'user' ? 'ai-message-user' : 'ai-message-assistant';
      if (msg.isError) msgClass += ' ai-message-error';

      let formattedContent = '';
      if (msg.role === 'assistant') {
        formattedContent = DOMPurify.sanitize(marked.parse(msg.content));
      } else {
        const div = document.createElement('div');
        div.innerText = msg.content;
        formattedContent = div.innerHTML.replace(/\n/g, '<br/>');
      }

      let timeHtml = '';
      if (msg.timestamp) {
        const d = new Date(msg.timestamp);
        const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        timeHtml = `<div style="font-size: 0.7rem; opacity: 0.6; text-align: right; margin-top: 6px;">${timeStr}</div>`;
      }

      const html = `
        <div class="ai-message ${msgClass}">
          <div class="ai-message-content markdown-body">
            ${formattedContent}
            ${timeHtml}
          </div>
        </div>
      `;
      chatHistoryEl.insertAdjacentHTML('beforeend', html);
    });

    chatHistoryEl.scrollTop = chatHistoryEl.scrollHeight;
  };

  let lastQuotaSummary = quotaSummaryText;

  const applyQuotaUi = (q) => {
    const count = Number.isFinite(Number(q?.daily_ai_count)) ? Math.max(0, Number(q.daily_ai_count)) : 0;
    const lim = Number.isFinite(Number(q?.ai_limit ?? q?.limit)) ? Number(q.ai_limit ?? q.limit) : DAILY_AI_LIMIT;
    const rem = Math.max(0, lim - count);
    const pct = lim > 0 ? Math.max(0, Math.min(100, Math.round((rem / lim) * 100))) : 0;
    const lvl = getQuotaLevel(rem);
    const summary = formatQuotaSummary(count, lim, rem);
    const subText = formatQuotaCardSub(count, lim, rem);
    lastQuotaSummary = summary;

    const pill = container.querySelector('#ai-quota-pill-mobile');
    const pillVal = container.querySelector('#ai-quota-pill-val');
    if (pill) {
      pill.dataset.level = lvl;
      pill.title = summary;
      pill.setAttribute('aria-label', summary);
    }
    if (pillVal) pillVal.textContent = `${rem}/${lim}`;

    const card = container.querySelector('#ai-quota-card');
    const cardVal = container.querySelector('#ai-quota-card-val');
    const cardFill = container.querySelector('#ai-quota-fill');
    const cardSub = container.querySelector('#ai-quota-card-sub');
    if (card) card.dataset.level = lvl;
    if (cardVal) cardVal.textContent = `${rem} / ${lim}`;
    if (cardFill) cardFill.style.width = `${pct}%`;
    if (cardSub) cardSub.textContent = subText;
  };

  container.querySelector('#ai-quota-pill-mobile')?.addEventListener('click', () => {
    showToast(lastQuotaSummary, 'info');
  });

  const onQuotaEvent = (e) => {
    if (e?.detail) applyQuotaUi(e.detail);
  };
  window.addEventListener('rasyon:ai-quota-updated', onQuotaEvent);
  _activeQuotaEventCleanup = () => window.removeEventListener('rasyon:ai-quota-updated', onQuotaEvent);

  const updateQuotaDisplay = async () => {
    try {
      const q = await fetchAiQuota();
      applyQuotaUi(q);
    } catch (e) {
      console.warn('AI Kota barı güncellenemedi:', e);
    }
  };

  const sendMessage = async () => {
    const text = chatInput.value.trim();
    if (!text) return;

    let activeChat = chats.find(c => c.id === activeChatId);
    if (!activeChat) {
      startNewChat();
      activeChat = chats[0];
    }

    // İlk mesajsa başlık oluştur
    if (!activeChat.title || activeChat.title === t('ai.new_chat')) {
      activeChat.title = text.length > 25 ? text.substring(0, 25) + '...' : text;
    }

    activeChat.updatedAt = Date.now();
    activeChat.messages.push({ role: 'user', content: text, timestamp: Date.now() });
    await saveAiChat(activeChat);

    chatInput.value = '';
    renderSidebar();
    renderHistory();

    // Show typing indicator
    const typingId = 'typing-indicator';
    const typingHtml = `
      <div class="ai-message ai-message-assistant" id="${typingId}">
        <div class="ai-message-content typing" style="display: flex; align-items: center; gap: 0.5rem; opacity: 0.7;">
          <i class="ti ti-loader ti-spin" style="font-size: 1.2rem;"></i>
          <span style="font-style: italic;">${t('ai.assistant_thinking')}</span>
        </div>
      </div>
    `;
    chatHistoryEl.insertAdjacentHTML('beforeend', typingHtml);
    chatHistoryEl.scrollTop = chatHistoryEl.scrollHeight;

    sendBtn.disabled = true;

    try {
      // ── 1. Zengin bağlam verisini async olarak derle (Diyet Bağlam) ───────
      const contextData = await buildContextData();

      // ── 2. System prompt'u bağlamla doldur (16.000 karakter sınırı korumalı) ──
      const systemPromptTemplate = t('ai.systemPrompt');
      const systemPrompt = buildBoundedSystemPrompt(systemPromptTemplate, contextData);

      // ── 3. Konuşma geçmişini hazırla (son MAX_HISTORY_MESSAGES mesaj) ──
      // Yeni kullanıcı mesajı zaten activeChat.messages'e eklendi, onu dahil et
      const allMessages = activeChat.messages;
      const historySlice = allMessages.length > MAX_HISTORY_MESSAGES
        ? allMessages.slice(-MAX_HISTORY_MESSAGES)
        : allMessages;

      // ── 4. Groq'a gönderilecek tam mesaj dizisi ─────────────────────────
      const apiMessages = [
        { role: 'system', content: systemPrompt },
        ...historySlice.map(m => ({ role: m.role, content: m.content })),
      ];

      const response = await askGemini(apiMessages);

      const typingEl = document.getElementById(typingId);
      if (typingEl) typingEl.remove();

      activeChat.updatedAt = Date.now();
      activeChat.messages.push({ role: 'assistant', content: response, timestamp: Date.now() });
      await saveAiChat(activeChat);

      renderSidebar();
      renderHistory();
      await updateQuotaDisplay();

    } catch (error) {
      console.error(error);
      const typingEl = document.getElementById(typingId);
      if (typingEl) typingEl.remove();

      const isQuotaError = error.code === 'AI_QUOTA_EXCEEDED' || error.message?.includes('soru hakkınız doldu') || error.message?.includes('AI_QUOTA_EXCEEDED') || error.message?.includes('yapay zeka soru');
      const isAuthError = error.code === 'AUTH_REQUIRED' || error.message?.includes('hesap girişi zorunludur') || error.message?.includes('hesabınıza giriş');

      let errorMessage;
      if (isQuotaError) {
        errorMessage = t('ai.quota_err_msg');
        showToast(t('ai.quota_err_toast'), "warn");
      } else if (isAuthError) {
        errorMessage = t('ai.auth_err_msg');
        showToast(t('ai.auth_err_toast'), "warn");
      } else {
        errorMessage = "⚠️ Sunucu ile iletişim kurulamadı veya bir hata oluştu. Lütfen tekrar deneyin. Detay: " + error.message;
        showToast(t('ai.error') || "Bir hata oluştu", "error");
      }

      activeChat.updatedAt = Date.now();
      activeChat.messages.push({ role: 'assistant', content: errorMessage, isError: true, timestamp: Date.now() });
      await saveAiChat(activeChat);

      renderSidebar();
      renderHistory();
      await updateQuotaDisplay();
    } finally {
      sendBtn.disabled = false;
      if (window.innerWidth > 768) chatInput.focus();
    }
  };

  newChatBtn.addEventListener('click', () => {
    startNewChat();
    renderSidebar();
    renderHistory();
    if (window.innerWidth > 768) chatInput.focus();
    if (window.innerWidth <= 768) closeSidebar();
  });

  sendBtn.addEventListener('click', sendMessage);
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  // --- Sesli Yazma (Android APK Yerel SpeechRecognizer + Web Speech API) ---
  const micBtn = document.getElementById('aiMicBtn');
  const nativeSpeech = getNativeSpeechPlugin();
  let isRecording = false;
  let silenceTimer = null;
  let initialText = '';

  const setMicVisual = (active) => {
    isRecording = active;
    if (!micBtn) return;
    micBtn.classList.toggle('mic-recording', active);
    micBtn.classList.toggle('btn-danger', active);
    micBtn.classList.toggle('btn-secondary', !active);
    micBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
  };

  const clearSilenceTimer = () => {
    if (silenceTimer) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  };

  if (nativeSpeech && micBtn) {
    // Android APK yerleşik SpeechRecognizer eklentisi (3 sn sessizlikte otomatik kapanır)
    const listenerHandles = [];

    const setupNativeListeners = async () => {
      try {
        const h1 = await nativeSpeech.addListener('listeningState', (ev) => {
          const started = ev?.status === 'started';
          if (started) {
            setMicVisual(true);
            clearSilenceTimer();
            silenceTimer = setTimeout(() => {
              if (isRecording) nativeSpeech.stop().catch(() => {});
            }, 3400);
          } else {
            clearSilenceTimer();
            setMicVisual(false);
          }
        });
        const h2 = await nativeSpeech.addListener('partialResults', (ev) => {
          const partial = String(ev?.text || '').trim();
          if (!partial) return;
          chatInput.value = initialText + partial;
          chatInput.scrollTop = chatInput.scrollHeight;
          clearSilenceTimer();
          silenceTimer = setTimeout(() => {
            if (isRecording) nativeSpeech.stop().catch(() => {});
          }, 2200);
        });
        const h3 = await nativeSpeech.addListener('finalResults', (ev) => {
          const finalText = String(ev?.text || '').trim();
          if (finalText) {
            chatInput.value = initialText + finalText;
            chatInput.scrollTop = chatInput.scrollHeight;
          }
          clearSilenceTimer();
          setMicVisual(false);
        });
        const h4 = await nativeSpeech.addListener('speechError', (ev) => {
          clearSilenceTimer();
          setMicVisual(false);
          if (ev?.message) showToast(ev.message, 'warn');
        });
        listenerHandles.push(h1, h2, h3, h4);
      } catch (err) {
        console.warn('NativeSpeech listener kurulamadı:', err);
      }
    };

    void setupNativeListeners();
    _activeNativeSpeechCleanup = () => {
      clearSilenceTimer();
      if (isRecording) nativeSpeech.stop().catch(() => {});
      listenerHandles.forEach((h) => { try { h?.remove?.(); } catch {} });
    };

    micBtn.addEventListener('click', async () => {
      if (isRecording) {
        clearSilenceTimer();
        setMicVisual(false);
        try { await nativeSpeech.stop(); } catch {}
        return;
      }
      initialText = chatInput.value + (chatInput.value.trim() ? ' ' : '');
      try {
        setMicVisual(true);
        await nativeSpeech.start({
          language: getLanguage() === 'en' ? 'en-US' : 'tr-TR',
          initialSilenceMs: 3000,
        });
      } catch (err) {
        clearSilenceTimer();
        setMicVisual(false);
        const msg = err?.message || (getLanguage() === 'en'
          ? 'Microphone permission or speech service is unavailable.'
          : 'Mikrofon izni verilmedi veya ses tanıma servisi kullanılamıyor.');
        showToast(msg, 'warn');
      }
    });
  } else if (micBtn && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = getLanguage() === 'en' ? 'en-US' : 'tr-TR';
    recognition.continuous = true;
    recognition.interimResults = true;
    let startWatchdog = null;

    const resetSilenceTimer = (delay) => {
      clearSilenceTimer();
      silenceTimer = setTimeout(() => {
        if (isRecording) {
          try { recognition.stop(); } catch {}
        }
      }, delay);
    };

    recognition.onstart = () => {
      if (startWatchdog) { clearTimeout(startWatchdog); startWatchdog = null; }
      setMicVisual(true);
      initialText = chatInput.value + (chatInput.value.trim() ? ' ' : '');
      resetSilenceTimer(3000); // 3 saniye hiç ses duymazsa otomatik kapat
    };

    recognition.onresult = (event) => {
      let currentFinal = '';
      let currentInterim = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          currentFinal += event.results[i][0].transcript;
        } else {
          currentInterim += event.results[i][0].transcript;
        }
      }
      chatInput.value = initialText + currentFinal + currentInterim;
      chatInput.scrollTop = chatInput.scrollHeight;
      resetSilenceTimer(2000); // Kelime duyarsa 2 saniye sessizlikte kapat
    };

    recognition.onerror = (e) => {
      if (startWatchdog) { clearTimeout(startWatchdog); startWatchdog = null; }
      clearSilenceTimer();
      console.warn('Ses tanıma hatası:', e.error);
      if (e.error && e.error !== 'no-speech' && e.error !== 'aborted') {
        const isEn = getLanguage() === 'en';
        const msg = (e.error === 'not-allowed' || e.error === 'service-not-allowed')
          ? (isEn ? 'Microphone permission denied.' : 'Mikrofon izni reddedildi veya bu WebView sürümünde desteklenmiyor.')
          : (e.error === 'audio-capture'
            ? (isEn ? 'No microphone detected.' : 'Mikrofon erişilemiyor.')
            : (isEn ? 'Voice recognition failed.' : 'Ses tanıma başlatılamadı.'));
        showToast(msg, 'warn');
      }
      setMicVisual(false);
      try { recognition.stop(); } catch {}
    };

    recognition.onend = () => {
      if (startWatchdog) { clearTimeout(startWatchdog); startWatchdog = null; }
      clearSilenceTimer();
      setMicVisual(false);
      if (window.innerWidth > 768) chatInput.focus();
    };

    micBtn.addEventListener('click', () => {
      if (isRecording) {
        clearSilenceTimer();
        try { recognition.stop(); } catch {}
        setMicVisual(false);
        return;
      }
      try {
        setMicVisual(true);
        recognition.lang = getLanguage() === 'en' ? 'en-US' : 'tr-TR';
        recognition.start();
        // Android WebView sessizce başlatamazsa 3.2 sn içinde butonu normale döndür
        startWatchdog = setTimeout(() => {
          startWatchdog = null;
          if (isRecording && !silenceTimer) {
            try { recognition.abort(); } catch {}
            setMicVisual(false);
            showToast(
              isNativeAndroidApp()
                ? 'Sesli yazma için güncel Android APK sürümünü kurun veya klavye mikrofonunu kullanın.'
                : 'Mikrofon başlatılamadı. Tarayıcı mikrofon iznini kontrol edin.',
              'warn'
            );
          }
        }, 3200);
      } catch (err) {
        setMicVisual(false);
        showToast(getLanguage() === 'en' ? 'Could not start microphone.' : 'Mikrofon başlatılamadı.', 'warn');
      }
    });
  } else if (micBtn) {
    micBtn.style.display = 'none';
  }

  // Initial render
  renderSidebar();
  renderHistory();
}

function startNewChat() {
  const newIdStr = newId();
  const newChat = { id: newIdStr, title: t('ai.new_chat'), messages: [], updatedAt: Date.now() };
  chats.unshift(newChat);
  activeChatId = newIdStr;
}
