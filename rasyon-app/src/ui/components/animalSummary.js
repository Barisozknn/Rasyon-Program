/**
 * Hayvan Profili Özet Kartı
 * Rasyon Kurucu, Sonuçlar ve Geçmiş Kayıtlı Rasyonlar görünümlerinde
 * aynı kompakt formatta aktif hayvan profilini gösterir.
 */

import { t } from '../i18n.js';
import { escHtml } from '../utils.js';

export function renderAnimalSummary(a) {
  if (!a || typeof a !== 'object') return '';
  const bw = a.bw ?? a.bodyWeight;
  const milkYield = a.milkYield;
  const milkFat = a.milkFat;
  const milkProtein = a.milkProtein;
  const dim = a.dim;
  const parity = a.parity;
  const bcs = a.bcs;

  return `
    <div style="font-size:0.83rem; display:grid; grid-template-columns:1fr 1fr; gap:0.3rem 1rem">
      <span class="text-muted">${t('ration.sum_bw')}</span><span><b>${bw != null ? `${escHtml(String(bw))} kg` : '—'}</b></span>
      <span class="text-muted">${t('ration.sum_milk')}</span><span><b>${milkYield != null ? `${escHtml(String(milkYield))} ${t('ration.kg_per_day')}` : '—'}</b></span>
      <span class="text-muted">${t('ration.sum_fat_protein')}</span><span><b>${(milkFat != null || milkProtein != null) ? `${escHtml(String(milkFat ?? '—'))}% / ${escHtml(String(milkProtein ?? '—'))}%` : '—'}</b></span>
      <span class="text-muted">${t('ration.sum_dim_parity')}</span><span><b>${(dim != null || parity != null) ? `${escHtml(String(dim ?? '—'))} ${t('ration.sum_days')} / ${escHtml(String(parity ?? '—'))}` : '—'}</b></span>
      <span class="text-muted">${t('ration.sum_bcs')}</span><span><b>${bcs != null ? escHtml(String(bcs)) : '—'}</b></span>
      ${a.pregnant ? `<span class="text-muted">${t('ration.sum_pregnancy')}</span><span><b>${t('ration.sum_month', { n: a.pregnancyMonth ?? '—' })}</b></span>` : ''}
    </div>`;
}

export function renderAnimalSummaryCard(animal, { id = '', className = 'card', style = '' } = {}) {
  if (!animal || typeof animal !== 'object') return '';
  const hasAny = (animal.bw ?? animal.bodyWeight) != null || animal.milkYield != null || animal.dim != null || animal.bcs != null;
  if (!hasAny) return '';
  const idAttr = id ? ` id="${escHtml(id)}"` : '';
  const styleAttr = style ? ` style="${style}"` : '';
  return `
    <div class="${className}"${idAttr}${styleAttr}>
      <div class="card-title">${t('ration.active_profile')}</div>
      ${renderAnimalSummary(animal)}
    </div>`;
}
