/**
 * Rapor & Geçmiş işlemleri (FAZ 15.8 — resultsPanel'den ayrıldı)
 * PDF/Excel/yazdır/kaydet butonları + geçmiş rasyon karşılaştırma modalı.
 */

import { rationAdd, rationGetAll, rationDelete } from '../../../data/db.js';
import { getAllFeeds } from '../../../data/feedService.js';
import { showToast, escHtml } from '../../utils.js';
import { t } from '../../i18n.js';
import { exportHistoryRationPDF, exportHistoryRationExcel } from './historyExport.js';
import { renderRationDetailHTML, attachRationDetailHandlers, setDetailViewerFeeds } from './rationDetailViewer.js';

export { exportHistoryRationPDF, exportHistoryRationExcel };

function _lockZoom() {
  if (window.resetResultsZoom) window.resetResultsZoom();
  const meta = document.querySelector('meta[name="viewport"]');
  if (meta) meta.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover');
}

function _restoreZoom() {
  const meta = document.querySelector('meta[name="viewport"]');
  if (meta && document.body.getAttribute('data-active-tab') === 'results') {
    meta.setAttribute('content', 'width=device-width, initial-scale=1.0, viewport-fit=cover');
  }
}

export function attachReportHandlers(container, state, { onRationLoaded } = {}) {
  const result = state.rationResult;

  container.querySelector('#btn-pdf')?.addEventListener('click', async () => {
    try {
      const { isUserPro, triggerProModal, getQuotaMessage, getQuotaTitle } = await import('../../../core/licenseManager.js');
      if (!isUserPro()) {
        triggerProModal({
          feature: 'pdf',
          title: t('pro.pdf_title'),
          message: getQuotaMessage('reports'),
        });
        return;
      }
      showToast(t('history.pdf_prep'), 'info', 3000);
      const { downloadRationPDF } = await import('../../../reports/pdfExport.js');
      await downloadRationPDF({ animal: state.animal, result });
      showToast(t('history.pdf_done'), 'success');
    } catch (err) {
      console.error('PDF hatası:', err);
      showToast(t('history.pdf_err') + err.message, 'error');
    }
  });

  container.querySelector('#btn-excel')?.addEventListener('click', async () => {
    try {
      const { isUserPro, triggerProModal, getQuotaMessage, getQuotaTitle } = await import('../../../core/licenseManager.js');
      if (!isUserPro()) {
        triggerProModal({
          feature: 'excel',
          title: t('pro.excel_title'),
          message: getQuotaMessage('reports'),
        });
        return;
      }
      showToast(t('history.excel_prep'), 'info', 1500);
      const { downloadRationExcel } = await import('../../../reports/excelExport.js');
      await downloadRationExcel({ animal: state.animal, result });
      showToast(t('history.excel_done'), 'success');
    } catch (err) {
      console.error('Excel hatası:', err);
      showToast(t('history.excel_err') + err.message, 'error');
    }
  });

  container.querySelector('#btn-print')?.addEventListener('click', () => {
    window.print();
  });

  // Rasyonu kaydet (geçmiş için)
  container.querySelector('#btn-save-ration')?.addEventListener('click', async () => {
    try {
      const { isUserPro, triggerProModal, getQuotaMessage, getQuotaTitle } = await import('../../../core/licenseManager.js');
      if (!isUserPro()) {
        const existingRations = await rationGetAll();
        if (existingRations && existingRations.length >= 3) {
          triggerProModal({
            feature: 'ration',
            title: getQuotaTitle('rations'),
            message: getQuotaMessage('rations', existingRations.length),
          });
          return;
        }
      }

      const profileName = state.animal.name || `${state.animal.lactationStage}-${state.animal.milkYield}kg`;
      const defaultName = `${profileName} — ${new Date().toLocaleDateString()}`;
      // denetim #3: prompt() yerine uygulama-içi modal (kurulu PWA/mobilde prompt engellenebiliyor)
      const name = await promptModal(t('history.prompt_name'), defaultName);
      if (!name) return;
      const milkPriceEl = container.querySelector('#econ-milk-price');
      const herdSizeEl = container.querySelector('#econ-herd-size');
      const rawMP = milkPriceEl && milkPriceEl.value.trim() !== '' ? Number(milkPriceEl.value) : Number(state.economics?.milkPrice_tl);
      const curMilkPrice = (Number.isFinite(rawMP) && rawMP >= 0) ? rawMP : 18;
      const rawHS = herdSizeEl && herdSizeEl.value.trim() !== '' ? Number(herdSizeEl.value) : Number(state.economics?.herdSize);
      const curHerdSize = (Number.isFinite(rawHS) && rawHS >= 1) ? Math.floor(rawHS) : 1;
      const econSnapshot = {
        milkPrice_tl: curMilkPrice,
        herdSize: curHerdSize,
      };
      if (state) state.economics = { ...econSnapshot };
      const ration = {
        name,
        animal: { ...state.animal },
        economics: econSnapshot,
        input: {
          feeds: state.selectedFeeds ? [...state.selectedFeeds] : [],
          feedLimits: state.feedLimits ? { ...state.feedLimits } : {},
          groupLimits: state.groupLimits ? { ...state.groupLimits } : {},
          objective: state.objective || 'cost',
          economics: econSnapshot,
        },
        // Tam ve zengin snapshot: geçmiş detayında ve dışa aktarımda eksiksiz sonuç
        result: {
          ...result,
          economics: econSnapshot,
        },
        savedAt: new Date().toISOString(),
      };
      await rationAdd(ration);
      showToast(t('history.saved', { name }), 'success');
    } catch (err) {
      console.error('Kayıt hatası:', err);
      if (err.message && !err.message.includes('KOTA_ASILDI')) {
        showToast(t('history.save_err') + err.message, 'error');
      }
    }
  });

  // Geçmiş rasyonları göster
  container.querySelector('#btn-history')?.addEventListener('click', async () => {
    _lockZoom();
    const modal = container.querySelector('#history-modal');
    const content = container.querySelector('#history-content');
    const badge = modal?.querySelector('#hist-total-badge');
    if (!modal || !content) return;
    modal.style.display = 'flex';
    content.innerHTML = `
      <div class="empty-state" style="padding:4rem 1rem; width:100%; text-align:center;">
        <i class="ti ti-loader-2 spin" style="font-size:2rem; color:var(--primary); margin-bottom:0.75rem;"></i>
        <p class="text-muted">${t('history.loading') || 'Yükleniyor...'}</p>
      </div>`;
    try {
      const [rations, feeds] = await Promise.all([
        rationGetAll(),
        getAllFeeds().catch(() => []),
      ]);
      setDetailViewerFeeds(feeds);
      const sorted = [...rations].sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));
      if (badge) {
        if (sorted.length > 0) {
          badge.textContent = t('history.count_badge', { n: sorted.length }) || `${sorted.length} Kayıt`;
          badge.style.display = 'inline-flex';
        } else {
          badge.style.display = 'none';
        }
      }
      initHistorySplitView(content, sorted, state, modal, { onRationLoaded, feeds });
    } catch (err) {
      console.error('[historyReports] Yükleme hatası:', err);
      content.innerHTML = `<div class="warn-box" style="margin:1rem">${t('history.load_err')}${escHtml(err.message)}</div>`;
    }
  });

  container.querySelector('#btn-close-history')?.addEventListener('click', () => {
    _restoreZoom();
    const modal = container.querySelector('#history-modal');
    if (modal) modal.style.display = 'none';
  });

  // Modal dışına tıklanarak kapatma
  const historyModal = container.querySelector('#history-modal');
  if (historyModal) {
    historyModal.addEventListener('mousedown', (e) => {
      if (e.target === historyModal) {
        _restoreZoom();
        historyModal.style.display = 'none';
      }
    });
  }
}

/**
 * Denetim #3: prompt() yerine uygulama-içi isim modalı (kurulu PWA / bazı mobil
 * tarayıcılarda window.prompt engellenip kayıt sessizce başarısız oluyordu).
 * @returns {Promise<string|null>} girilen ad (boş/iptal → null)
 */
function promptModal(title, defaultValue = '') {
  _lockZoom();
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:2000; display:flex; align-items:center; justify-content:center; padding:1rem';
    overlay.innerHTML = `
      <div class="card" style="max-width:420px; width:100%; margin:0">
        <div class="card-title" style="margin-bottom:0.6rem">${escHtml(title)}</div>
        <input type="text" id="__prompt-input" value="${escHtml(defaultValue)}"
          style="width:100%; padding:0.55rem 0.65rem; border:1px solid var(--border); border-radius:var(--radius-sm); font-size:16px; box-sizing:border-box" />
        <div class="flex gap-1" style="justify-content:flex-end; margin-top:0.75rem">
          <button class="btn btn-secondary btn-sm" id="__prompt-cancel">${t('history.modal_cancel')}</button>
          <button class="btn btn-primary btn-sm" id="__prompt-ok">${t('history.modal_save')}</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const input = overlay.querySelector('#__prompt-input');
    const done = (val) => { overlay.remove(); _restoreZoom(); resolve(val); };
    setTimeout(() => { input.focus(); input.select(); }, 30);
    overlay.querySelector('#__prompt-ok').addEventListener('click', () => done(input.value.trim() || null));
    overlay.querySelector('#__prompt-cancel').addEventListener('click', () => done(null));
    overlay.addEventListener('mousedown', e => { if (e.target === overlay) done(null); });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') done(input.value.trim() || null);
      else if (e.key === 'Escape') done(null);
    });
  });
}

/** Mobil ekran genişliği kontrolü (<900px) */
const isMobileLayout = () => window.innerWidth < 900;

/** Sol listedeki tekil rasyon kartı render fonksiyonu */
function renderHistoryCard(r, isActive, cur) {
  const d = r.savedAt ? new Date(r.savedAt).toLocaleString() : '—';
  const c = r.result?.composition || {};
  const cost = r.result?.totalCost ?? 0;
  const dmi = r.result?.dmi?.achieved_kg ?? 0;
  const nel = c.nel_mcal ?? 0;
  const cp = c.cp_pct ?? 0;
  const mp = c.mp_g ?? 0;
  const mpText = mp > 0 ? `${Math.round(mp)} g MP` : (cp ? `%${cp.toFixed(1)} HP` : '—');
  const animal = r.animal || {};
  const stageLabels = {
    early: t('profile.stage_early') || 'Erken',
    mid: t('profile.stage_mid') || 'Orta',
    late: t('profile.stage_late') || 'Geç',
    far_off: t('profile.stage_far_off') || 'Kuru',
    close_up: t('profile.stage_close_up') || 'Yakın Kuru',
  };
  const animalParts = [
    stageLabels[animal.lactationStage] || animal.lactationStage || '',
    animal.milkYield ? `${animal.milkYield}kg ${t('profile.milk') || 'Süt'}` : '',
  ].filter(Boolean).join(' • ');

  const deltaCost = (val, curVal) => {
    if (!cur || curVal == null) return '';
    const diff = val - curVal;
    if (Math.abs(diff) < 0.05 * curVal) return '';
    return diff > 0
      ? `<span style="color:var(--danger)" title="${t('history.more_than', { v: diff.toFixed(1) })}"><i class="ti ti-trending-up"></i></span>`
      : `<span style="color:var(--primary)" title="${t('history.less_than', { v: Math.abs(diff).toFixed(1) })}"><i class="ti ti-trending-down"></i></span>`;
  };

  return `
    <div class="history-card ${isActive ? 'active' : ''}" data-id="${r.id}">
      <div class="hist-card-header">
        <div class="hist-card-title">${escHtml(r.name || 'Rasyon')}</div>
        <div class="hist-card-actions">
          <button class="btn btn-ghost btn-load-ration text-primary" data-id="${r.id}" title="${t('history.btn_load_title') || 'Bu rasyonu çalışma alanına yükle'}">
            <i class="ti ti-rotate-clockwise"></i>
          </button>
          <button class="btn btn-ghost btn-pdf-ration" data-id="${r.id}" title="${t('history.btn_pdf')}">
            <i class="ti ti-file-type-pdf"></i>
          </button>
          <button class="btn btn-ghost btn-excel-ration" data-id="${r.id}" title="${t('history.btn_excel')}">
            <i class="ti ti-file-spreadsheet"></i>
          </button>
          <button class="btn btn-ghost btn-del-ration text-danger" data-id="${r.id}" title="${t('common.delete') || 'Sil'}">
            <i class="ti ti-trash"></i>
          </button>
        </div>
      </div>

      <div class="hist-card-meta">
        <span><i class="ti ti-calendar"></i> ${d}</span>
        ${animalParts ? `<span><i class="ti ti-dna"></i> ${escHtml(animalParts)}</span>` : ''}
      </div>

      <div class="hist-card-pills">
        <span class="hist-pill hist-pill-cost" title="${t('results.sum_cost') || 'Maliyet'}">
          <i class="ti ti-coin"></i> ${cost.toFixed(2)} ₺ ${deltaCost(cost, cur?.cost)}
        </span>
        <span class="hist-pill hist-pill-dmi" title="${t('results.sum_dmi') || 'KMT'}">
          <i class="ti ti-scale"></i> ${dmi.toFixed(1)} kg
        </span>
        <span class="hist-pill hist-pill-nel" title="${t('results.sum_nel') || 'NEL'}">
          <i class="ti ti-bolt"></i> ${nel.toFixed(1)} Mcal
        </span>
        <span class="hist-pill hist-pill-cp" title="${t('results.sum_mp') || 'Metabolize Protein (MP)'}">
          <i class="ti ti-atom"></i> ${mpText}
        </span>
      </div>
    </div>
  `;
}

/**
 * Split-View (Masaüstü) & Akıllı Kart / Detay (Mobil) Görünüm Yöneticisi
 */
function initHistorySplitView(content, initialRations, state, modal, { onRationLoaded, feeds = [] } = {}) {
  let rations = [...initialRations];
  if (!rations.length) {
    content.innerHTML = `
      <div class="empty-state" style="padding: 4rem 1.5rem; text-align:center; width:100%;">
        <div class="icon" style="font-size:2.5rem; color:var(--text-muted); margin-bottom:1rem;"><i class="ti ti-history-off"></i></div>
        <div style="font-size:1.1rem; font-weight:600; margin-bottom:0.5rem;">${t('history.empty')}</div>
        <p class="text-muted text-small">${t('history.footer')}</p>
      </div>`;
    return;
  }

  let activeId = rations[0].id;
  let searchQuery = '';
  const initialView = isMobileLayout() ? 'list' : 'split';
  const currentResult = state?.rationResult;

  const cur = currentResult ? {
    cost: currentResult.totalCost,
    dmi: currentResult.dmi?.achieved_kg,
    nel: currentResult.composition?.nel_mcal,
    cp:  currentResult.composition?.cp_pct,
    ndf: currentResult.composition?.ndf_pct,
  } : null;

  async function loadHistoricalRation(targetRation) {
    if (!targetRation || !targetRation.result) return;
    const name = targetRation.name || 'Rasyon';
    if (!confirm(t('history.confirm_load') || `"${name}" rasyonunu çalışma alanına yüklemek istiyor musunuz?`)) return;

    // 1. Hayvan profili durumunu güncelle
    if (targetRation.animal && state?.animal) {
      Object.assign(state.animal, targetRation.animal);
      state.lastOptimizedAnimal = { ...targetRation.animal };
    }

    // 1b. Kaydedilen süt fiyatı ve sürü boyutunu geri yükle
    if (state) {
      const histEcon = targetRation.economics || targetRation.input?.economics || targetRation.result?.economics;
      if (histEcon) {
        state.economics = {
          milkPrice_tl: Number(histEcon.milkPrice_tl) || 18,
          herdSize: Math.max(1, Number(histEcon.herdSize) || 1),
        };
      }
    }

    // 2. Yemler ve kısıtları geri yükle
    if (targetRation.input && state) {
      if (Array.isArray(targetRation.input.feeds)) {
        state.selectedFeeds = targetRation.input.feeds.map(f => ({ ...f }));
      }
      if (targetRation.input.feedLimits) {
        state.feedLimits = { ...targetRation.input.feedLimits };
      }
      if (targetRation.input.groupLimits) {
        state.groupLimits = { ...targetRation.input.groupLimits };
      }
      if (targetRation.input.objective) {
        state.objective = targetRation.input.objective;
      }
      state.lastOptimizeInput = {
        animal: { ...state.animal },
        feeds: state.selectedFeeds ? [...state.selectedFeeds] : [],
        feedLimits: state.feedLimits ? { ...state.feedLimits } : {},
        groupLimits: state.groupLimits ? { ...state.groupLimits } : {},
        objective: state.objective || 'cost',
      };
    }

    // 3. Çözücü sonucunu aktif yap
    if (state) {
      state.rationResult = { ...targetRation.result };
      state.lastOptimizedAt = targetRation.savedAt ? new Date(targetRation.savedAt) : new Date();
    }

    // 4. Sonuçlar sekmesi rozetini güncelle
    const badge = document.getElementById('results-badge');
    if (badge) badge.style.display = targetRation.result.feasible ? 'inline-flex' : 'none';

    // 5. Modalı kapat ve zoom'u geri getir
    _restoreZoom();
    if (modal) modal.style.display = 'none';

    // 6. Bilgilendirme tostu göster
    showToast(t('history.loaded', { name }), 'success');

    // 7. Sonuçlar panelini yeniden çiz
    if (typeof onRationLoaded === 'function') {
      onRationLoaded(targetRation);
    }

    // 8. Grafikleri yeniden boyutlandır
    window.dispatchEvent(new Event('resize'));
  }

  content.innerHTML = `
    <div class="history-split-layout" data-view="${initialView}" id="history-layout-root">
      <!-- Sol Panel: Liste & Arama -->
      <aside class="history-sidebar" id="history-sidebar">
        <div class="history-search-bar">
          <div class="history-search-input-wrap">
            <i class="ti ti-search"></i>
            <input type="search" id="hist-search-input" placeholder="${t('history.search_placeholder') || 'Rasyon adı veya tarih ara...'}" />
            <button id="hist-search-clear" style="display:none;" title="Temizle">&times;</button>
          </div>
        </div>

        <div class="history-list" id="history-items-list">
          <!-- Kartlar renderList() ile doldurulur -->
        </div>
      </aside>

      <!-- Sağ Panel: Tam Sonuç Detayı -->
      <main class="history-main-detail" id="history-main-detail">
        <div class="history-mobile-topbar" id="history-mobile-topbar">
          <button class="btn btn-sm btn-secondary" id="btn-history-back-to-list">
            <i class="ti ti-arrow-left"></i> ${t('history.back_to_list') || '← Listeye Dön'}
          </button>
          <div class="history-mobile-title" id="history-mobile-title"></div>
        </div>

        <div class="history-detail-inner" id="history-detail-inner">
          <!-- Detay içeriği renderDetail() ile doldurulur -->
        </div>
      </main>
    </div>
  `;

  const layout = content.querySelector('#history-layout-root');
  const listEl = content.querySelector('#history-items-list');
  const detailInner = content.querySelector('#history-detail-inner');
  const searchInput = content.querySelector('#hist-search-input');
  const searchClear = content.querySelector('#hist-search-clear');
  const backBtn = content.querySelector('#btn-history-back-to-list');
  const mobileTitle = content.querySelector('#history-mobile-title');
  const badge = modal.querySelector('#hist-total-badge');

  async function deleteRationById(id) {
    const target = rations.find(item => item.id === id);
    const targetName = target?.name || 'Rasyon';
    if (!confirm(t('history.confirm_del', { name: targetName }) || `"${targetName}" rasyonunu silmek istediğinize emin misiniz?`)) return;
    try {
      await rationDelete(id);
      showToast(t('history.deleted') || 'Rasyon silindi.', 'success');
      rations = rations.filter(item => item.id !== id);
      if (badge) {
        badge.textContent = t('history.count_badge', { n: rations.length }) || `${rations.length} Kayıt`;
        if (!rations.length) badge.style.display = 'none';
      }
      if (!rations.length) {
        initHistorySplitView(content, [], state, modal, { onRationLoaded, feeds });
        return;
      }
      if (activeId === id) {
        activeId = rations[0].id;
      }
      renderList();
      renderDetail();
    } catch (err) {
      showToast((t('history.save_err') || 'Hata: ') + err.message, 'error');
    }
  }

  function getFilteredRations() {
    if (!searchQuery) return rations;
    return rations.filter(r => {
      const name = (r.name || '').toLocaleLowerCase('tr-TR');
      const date = (r.savedAt ? new Date(r.savedAt).toLocaleString() : '').toLocaleLowerCase('tr-TR');
      const animal = (r.animal?.name || '').toLocaleLowerCase('tr-TR');
      return name.includes(searchQuery) || date.includes(searchQuery) || animal.includes(searchQuery);
    });
  }

  function renderList() {
    const filtered = getFilteredRations();
    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state" style="padding:2.5rem 0.75rem; text-align:center;">
          <p class="text-muted text-small">${t('history.no_search_results') || 'Aramanızla eşleşen kayıt bulunamadı.'}</p>
        </div>`;
      return;
    }

    listEl.innerHTML = filtered.map(r => renderHistoryCard(r, r.id === activeId, cur)).join('');

    // Kart seçim ve aksiyon olayları
    listEl.querySelectorAll('.history-card').forEach(card => {
      const id = card.dataset.id;

      card.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        selectRation(id);
      });

      card.querySelector('.btn-load-ration')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = rations.find(item => item.id === id);
        if (r) loadHistoricalRation(r);
      });

      card.querySelector('.btn-pdf-ration')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = rations.find(item => item.id === id);
        if (r) exportHistoryRationPDF(r);
      });

      card.querySelector('.btn-excel-ration')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = rations.find(item => item.id === id);
        if (r) exportHistoryRationExcel(r);
      });

      card.querySelector('.btn-del-ration')?.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteRationById(id);
      });
    });
  }

  function selectRation(id) {
    activeId = id;
    listEl.querySelectorAll('.history-card').forEach(c => {
      c.classList.toggle('active', c.dataset.id === id);
    });
    renderDetail();
    if (isMobileLayout()) {
      layout.setAttribute('data-view', 'detail');
    }
  }

  function renderDetail() {
    const selected = rations.find(r => r.id === activeId);
    if (!selected) {
      detailInner.innerHTML = `
        <div class="empty-state" style="padding:3rem 1rem; text-align:center;">
          <p class="text-muted">${t('history.select_prompt') || 'Detayını görmek için soldan bir rasyon seçin.'}</p>
        </div>`;
      if (mobileTitle) mobileTitle.textContent = '';
      return;
    }

    if (mobileTitle) {
      mobileTitle.textContent = selected.name || 'Rasyon Detayı';
    }

    try {
      detailInner.innerHTML = renderRationDetailHTML(selected, { showActions: true, prefix: 'hist-view-', feeds });
      attachRationDetailHandlers(detailInner, selected, {
        prefix: 'hist-view-',
        onLoadRation: loadHistoricalRation,
        onDeleteRation: (r) => deleteRationById(r.id),
      });
    } catch (err) {
      console.error('[historyReports] Detay render hatası:', err);
      detailInner.innerHTML = `
        <div class="info-box box-danger" style="margin:1.5rem;">
          <b>${t('history.load_err') || 'Detay yüklenemedi:'}</b> ${escHtml(err.message)}
        </div>`;
    }
    detailInner.scrollTo({ top: 0, behavior: 'instant' });
    detailInner.closest('.history-main-detail')?.scrollTo({ top: 0, behavior: 'instant' });
  }

  // Arama dinleyicisi
  searchInput?.addEventListener('input', (e) => {
    searchQuery = (e.target.value || '').trim().toLocaleLowerCase('tr-TR');
    searchClear.style.display = searchQuery ? 'block' : 'none';
    const filtered = getFilteredRations();
    if (filtered.length && !filtered.some(r => r.id === activeId)) {
      activeId = filtered[0].id;
      renderDetail();
    }
    renderList();
  });

  searchClear?.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    searchClear.style.display = 'none';
    searchInput.focus();
    renderList();
  });

  // Mobil Geri Butonu
  backBtn?.addEventListener('click', () => {
    layout.setAttribute('data-view', 'list');
  });

  // İlk çalıştırma
  renderList();
  renderDetail();
}
