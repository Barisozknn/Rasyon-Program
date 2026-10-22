import { escHtml } from '../../utils.js';
import { t } from '../../i18n.js';

/**
 * FAZ 16.1 & FAZ 16.6: INRA 2018 Sonuç Paneli
 *
 * UFL (Enerji), PDIE/PDIN (Protein) ve UEL (Doluluk) durumunu gösterir.
 * LP aktif rozeti, büyüme/BCS mobilizasyon bileşenleri ve yem-bazlı veri kalitesi göstergesi içerir.
 */
export function renderINRAPanel(result) {
  if (!result || !result.inra) return '';

  const inra = result.inra;
  const { supply, requirements, balance } = inra;
  if (!supply || !requirements || !balance || !requirements.ufl || supply.ufl == null) return '';

  const isLpActive = result.system === 'INRA2018' || result.requirements?.system === 'INRA2018';

  // Bar renkleri
  const color = (pct) => {
    if (pct < 95) return 'var(--danger)';
    if (pct > 115) return 'var(--warning)';
    return 'var(--success)';
  };

  // UEL için ters mantık (fazla doluluk = kırmızı)
  const uelColor = (pct) => {
    if (pct > 100) return 'var(--danger)';
    if (pct > 90) return 'var(--warning)';
    return 'var(--success)';
  };

  // FAZ 22.4: mesajlar artık { level, text } objesi (emoji'siz) → level'a göre kutu + SVG ikon.
  const MSG_META = {
    warn: { box: 'box-warn', icon: 'ti-alert-triangle' },
    ok:   { box: 'box-ok',   icon: 'ti-circle-check' },
    info: { box: 'box-info', icon: 'ti-info-circle' },
  };
  const messagesHtml = (balance.messages || []).map(m => {
    const level = (m && typeof m === 'object') ? (m.level || 'info') : 'info';
    const text = (m && typeof m === 'object') ? m.text : String(m);
    const meta = MSG_META[level] || MSG_META.info;
    return `
    <div class="${meta.box} mb-1" style="padding: 8px; border-radius: 4px; font-size: 0.9em; display:flex; align-items:flex-start; gap:0.4rem;">
      <i class="ti ${meta.icon}" style="flex-shrink:0; margin-top:1px;"></i>
      <span>${escHtml(text)}</span>
    </div>
    `;
  }).join('');

  const feedBreakdown = supply.feedBreakdown || [];

  return `
    <div class="card mt-2 border-primary">
      <div class="card-title" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.5rem;">
        <div style="display:flex; align-items:center; gap:0.5rem;">
          <span style="font-weight:600;">${t('inra.title')}</span>
          <span class="badge bg-primary text-white">${t('inra.badge')}</span>
          ${isLpActive
            ? `<span class="badge bg-success text-white" style="display:inline-flex; align-items:center; gap:0.25rem;"><i class="ti ti-circle-check"></i> ${t('inra.badge_lp_active')}</span>`
            : `<span class="badge badge-display">${t('results.display_badge')}</span>`
          }
        </div>
      </div>
      <div class="info-box mb-2">
        ${t('inra.intro')}
      </div>

      <div class="messages-container mb-2">
        ${messagesHtml}
      </div>

      <div class="progress-grid">
        <!-- Energy (UFL) -->
        <div class="progress-box">
          <div class="flex justify-between text-small mb-1">
            <strong>${t('inra.energy')}</strong>
            <span>${supply.ufl.toFixed(2)} / ${requirements.ufl.total.toFixed(2)} UFL</span>
          </div>
          <div class="progress-bar">
            <div class="progress-fill" style="width: ${Math.min(100, balance.uflBalance_pct)}%; background-color: ${color(balance.uflBalance_pct)}"></div>
          </div>
          <div class="text-small text-muted mt-1 text-center">${t('inra.coverage', { p: balance.uflBalance_pct })}</div>
          ${requirements.ufl.growth > 0 ? `
            <div class="text-small mt-1 text-info" style="font-size:0.8rem; display:flex; align-items:center; justify-content:space-between; border-top:1px dashed var(--border, #ccc); padding-top:3px;">
              <span><i class="ti ti-plant"></i> ${t('inra.growth')}</span>
              <span>+${requirements.ufl.growth.toFixed(2)} UFL</span>
            </div>
          ` : ''}
          ${requirements.ufl.bcsMobilization > 0 ? `
            <div class="text-small mt-1 text-warning" style="font-size:0.8rem; display:flex; align-items:center; justify-content:space-between; border-top:1px dashed var(--border, #ccc); padding-top:3px;">
              <span><i class="ti ti-battery-charging"></i> ${t('inra.bcs_mob')}</span>
              <span>-${requirements.ufl.bcsMobilization.toFixed(2)} UFL</span>
            </div>
          ` : ''}
        </div>

        <!-- Protein (PDI/Effective) -->
        <div class="progress-box">
          <div class="flex justify-between text-small mb-1">
            <strong>${t('inra.protein')}</strong>
            <span>${balance.effectivePDI_g.toFixed(0)} / ${requirements.pdi.total.toFixed(0)} g/gün</span>
          </div>
          <div class="progress-bar">
            <div class="progress-fill" style="width: ${Math.min(100, balance.pdiBalance_pct)}%; background-color: ${color(balance.pdiBalance_pct)}"></div>
          </div>
          <div class="text-small text-muted mt-1 text-center">${t('inra.coverage', { p: balance.pdiBalance_pct })}</div>
          <div class="flex justify-between text-small text-muted mt-1" style="border-top: 1px dashed var(--border, #ccc); padding-top: 4px;">
            <span>PDIE: ${supply.pdie_g.toFixed(0)} g</span>
            <span>PDIN: ${supply.pdin_g.toFixed(0)} g</span>
          </div>
          ${requirements.pdi.growth > 0 ? `
            <div class="text-small mt-1 text-info" style="font-size:0.8rem; display:flex; align-items:center; justify-content:space-between; border-top:1px dashed var(--border, #ccc); padding-top:3px;">
              <span><i class="ti ti-plant"></i> ${t('inra.growth')}</span>
              <span>+${requirements.pdi.growth} g PDI</span>
            </div>
          ` : ''}
        </div>

        <!-- Fill (UEL) -->
        <div class="progress-box">
          <div class="flex justify-between text-small mb-1">
            <strong>${t('inra.fill')}</strong>
            <span>${supply.uel.toFixed(2)} / ${t('inra.capacity')}: ${requirements.uelCapacity.toFixed(2)}</span>
          </div>
          <div class="progress-bar">
            <div class="progress-fill" style="width: ${Math.min(100, balance.uelUsage_pct)}%; background-color: ${uelColor(balance.uelUsage_pct)}"></div>
          </div>
          <div class="text-small text-muted mt-1 text-center">${t('inra.capacity_used', { p: balance.uelUsage_pct })}</div>
        </div>
      </div>

      <!-- Gereksinim Bileşenleri Özeti -->
      <div class="card mt-2 p-2" style="background:var(--bg-card, #f8f9fa); border:1px solid var(--border, #e9ecef); border-radius:6px; font-size:0.85rem;">
        <div class="text-muted mb-1" style="font-weight:600; font-size:0.8rem; text-transform:uppercase;">
          <i class="ti ti-layers-subtract"></i> ${t('inra.req_breakdown')}
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:0.75rem; justify-content:space-between;">
          <div><span class="text-muted">${t('inra.maint')}:</span> <strong>${requirements.ufl.maintenance.toFixed(2)} UFL</strong> / <strong>${requirements.pdi.maintenance} g PDI</strong></div>
          <div><span class="text-muted">${t('inra.milk')}:</span> <strong>${requirements.ufl.lactation.toFixed(2)} UFL</strong> / <strong>${requirements.pdi.lactation} g PDI</strong></div>
          ${requirements.ufl.pregnancy > 0 ? `<div><span class="text-muted">${t('inra.preg')}:</span> <strong>${requirements.ufl.pregnancy.toFixed(2)} UFL</strong> / <strong>${requirements.pdi.pregnancy} g PDI</strong></div>` : ''}
          ${requirements.ufl.growth > 0 ? `<div class="text-info"><span class="text-muted">${t('inra.growth')}:</span> <strong>+${requirements.ufl.growth.toFixed(2)} UFL</strong> / <strong>+${requirements.pdi.growth} g PDI</strong></div>` : ''}
          ${requirements.ufl.bcsMobilization > 0 ? `<div class="text-warning"><span class="text-muted">${t('inra.bcs_mob')}:</span> <strong>-${requirements.ufl.bcsMobilization.toFixed(2)} UFL</strong></div>` : ''}
        </div>
      </div>

      <!-- Yem Bazında INRA 2018 Değerleri & Kalite -->
      ${feedBreakdown.length > 0 ? `
      <details class="acc-panel mt-2">
        <summary><strong>${t('inra.feed_details')}</strong></summary>
        <div style="overflow-x:auto;">
          <table class="diag-table mt-1" style="width:100%; font-size:0.85rem;">
            <thead>
              <tr>
                <th>${t('inra.table_feed')}</th>
                <th class="num">${t('inra.table_qty')}</th>
                <th class="num">UFL</th>
                <th class="num">PDIE (g)</th>
                <th class="num">PDIN (g)</th>
                <th class="num">UEL</th>
                <th style="text-align:center;">${t('inra.quality')}</th>
              </tr>
            </thead>
            <tbody>
              ${feedBreakdown.map(fb => `
                <tr>
                  <td><strong>${escHtml(fb.name)}</strong></td>
                  <td class="num">${fb.dmKg.toFixed(2)}</td>
                  <td class="num">${fb.ufl.toFixed(2)}</td>
                  <td class="num">${fb.pdie.toFixed(1)}</td>
                  <td class="num">${fb.pdin.toFixed(1)}</td>
                  <td class="num">${fb.uel.toFixed(2)}</td>
                  <td style="text-align:center;">
                    ${fb.isVerified
                      ? `<span class="badge" style="background:#e8f5e9; color:#2e7d32; border:1px solid #c8e6c9; font-size:0.75rem;"><i class="ti ti-certificate"></i> ${t('inra.std_table')}</span>`
                      : `<span class="badge" style="background:#fff8e1; color:#f57f17; border:1px solid #ffe082; font-size:0.75rem;"><i class="ti ti-calculator"></i> ${t('inra.derived')}</span>`
                    }
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        ${supply.hasDerivedFeeds ? `
          <div class="text-small text-muted mt-2" style="font-size:0.8rem; display:flex; align-items:center; gap:0.3rem;">
            <i class="ti ti-info-circle text-info"></i>
            <span>${t('inra.derived_warning')}</span>
          </div>
        ` : ''}
      </details>
      ` : ''}

      <!-- Rasyon Ortalama Birim Değerleri (1 kg KM'de) -->
      <details class="acc-panel mt-2">
        <summary><strong>${t('inra.acc_title')}</strong></summary>
        <table class="diag-table mt-1">
          <thead>
            <tr>
              <th>${t('inra.col_unit')}</th>
              <th class="num">${t('inra.col_value')}</th>
              <th>${t('inra.col_desc')}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>UFL</strong></td>
              <td class="num">${supply.perKgDM.ufl.toFixed(2)}</td>
              <td class="text-small text-muted">${t('inra.ufl_desc')}</td>
            </tr>
            <tr>
              <td><strong>PDIE</strong></td>
              <td class="num">${supply.perKgDM.pdie.toFixed(1)} g</td>
              <td class="text-small text-muted">${t('inra.pdie_desc')}</td>
            </tr>
            <tr>
              <td><strong>PDIN</strong></td>
              <td class="num">${supply.perKgDM.pdin.toFixed(1)} g</td>
              <td class="text-small text-muted">${t('inra.pdin_desc')}</td>
            </tr>
            <tr>
              <td><strong>UEL</strong></td>
              <td class="num">${supply.perKgDM.uel.toFixed(2)}</td>
              <td class="text-small text-muted">${t('inra.uel_desc')}</td>
            </tr>
          </tbody>
        </table>
      </details>
    </div>
  `;
}
