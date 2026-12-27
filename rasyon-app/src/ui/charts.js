/**
 * Chart.js grafikleri — Besin dengesi, mineral, pasta grafiği
 */

import { Chart, registerables } from 'chart.js';
import { t, feedDisplayName } from './i18n.js';
Chart.register(...registerables);

const chartInstances = {};

/** Mobil ekran tespiti */
const isMobile = () => window.innerWidth <= 768;



/**
 * FAZ 15.10: Chart.js global varsayılan renklerini temaya göre ayarlar.
 * Tüm grafikler (besin/mineral/pasta/rumen/dashboard/gözlem) bu global'ı
 * paylaştığından, tema değişiminden sonra yeniden çizilen her grafik adapte olur.
 * @param {'light'|'dark'} theme
 */
export function setChartTheme(theme) {
  const dark = theme === 'dark';
  Chart.defaults.color = dark ? '#cdd8d0' : '#5a7060';            // eksen/etiket metni
  Chart.defaults.borderColor = dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)'; // ızgara çizgileri
  
  // Tooltip metinlerini her zaman beyaz yap (okunabilirlik için)
  if (Chart.defaults.plugins && Chart.defaults.plugins.tooltip) {
    Chart.defaults.plugins.tooltip.titleColor = '#ffffff';
    Chart.defaults.plugins.tooltip.bodyColor = '#ffffff';
    Chart.defaults.plugins.tooltip.footerColor = '#ffffff';
  }
}

function destroyChart(id) {
  if (chartInstances[id]) {
    chartInstances[id].destroy();
    delete chartInstances[id];
  }
}

/** Kayıtlı tüm Chart.js grafiklerini yeniden boyutlandırır (sekme geçişinde DOM hazır olunca çağrılır). */
export function resizeAllCharts() {
  Object.values(chartInstances).forEach(chart => {
    try { chart.resize(); } catch (_) { /* grafik destroy edilmişse ignore */ }
  });
}

/** Pencere boyutu değiştiğinde kayıtlı tüm grafikleri (geçmiş ve canlı) güncel konteyner ölçülerine adapte et */
let _resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(_resizeTimer);
  _resizeTimer = setTimeout(() => {
    resizeAllCharts();
  }, 60);
});


export function renderNutrientCharts(result) {
  try { renderNutrientBar(result); } catch (e) { console.warn('[charts] renderNutrientBar hatası:', e); }
  try { renderMineralBar(result); } catch (e) { console.warn('[charts] renderMineralBar hatası:', e); }
  try { renderPieChart(result); } catch (e) { console.warn('[charts] renderPieChart hatası:', e); }
  if (result.rumenDynamics) {
    try { renderRumenPHChart(result.rumenDynamics); } catch (e) { console.warn('[charts] renderRumenPHChart hatası:', e); }
  }
}

/** Geçmiş rasyon detayı için grafik oluşturucu (özel canvas'lara çizer) */
export function renderHistoryCharts(container, result, prefix = 'hist-') {
  if (!container || !result) return;
  const cNutrients = container.querySelector(`#${prefix}chart-nutrients`);
  const cMinerals = container.querySelector(`#${prefix}chart-minerals`);
  const cPie = container.querySelector(`#${prefix}chart-pie`);
  const cRumen = container.querySelector(`#${prefix}chart-rumen-ph`) || container.querySelector('#chart-rumen-ph');
  if (cNutrients) {
    try { renderNutrientBar(result, cNutrients); } catch (err) { console.warn('[charts] hist nutrients hatası:', err); }
  }
  if (cMinerals) {
    try { renderMineralBar(result, cMinerals); } catch (err) { console.warn('[charts] hist minerals hatası:', err); }
  }
  if (cPie) {
    try { renderPieChart(result, cPie); } catch (err) { console.warn('[charts] hist pie hatası:', err); }
  }
  if (cRumen && result.rumenDynamics) {
    try { renderRumenPHChart(result.rumenDynamics, cRumen); } catch (err) { console.warn('[charts] hist rumen hatası:', err); }
  }
}

// ─── Rumen pH 24h Profile ─────────────────────────────────────────────────────

export function renderRumenPHChart(rumenSim, targetCanvas = null) {
  const canvas = targetCanvas || document.getElementById('chart-rumen-ph');
  if (!canvas) return;
  Chart.getChart(canvas)?.destroy();
  if (!targetCanvas) destroyChart('rumen-ph');

  if (!rumenSim || !Array.isArray(rumenSim.hours) || !Array.isArray(rumenSim.ph)) return;

  const labels = rumenSim.hours.map(h => `${String(h).padStart(2, '0')}:00`);

  // Tehlike bantları (background fill)
  const dangerLine = rumenSim.hours.map(() => 5.5);  // akut asidoz eşiği
  const saraLine = rumenSim.hours.map(() => 5.8);  // SARA eşiği
  const safeLine = rumenSim.hours.map(() => 6.2);  // güvenli eşik

  const chartKey = targetCanvas ? (targetCanvas.id || 'rumen-ph-hist') : 'rumen-ph';
  chartInstances[chartKey] = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Rumen pH',
          data: rumenSim.ph,
          borderColor: 'rgba(16,185,129,1)',
          backgroundColor: 'rgba(16,185,129,0.16)',
          borderWidth: 3,
          fill: true,
          tension: 0.35,
          pointRadius: 3.5,
          pointBackgroundColor: rumenSim.ph.map(p =>
            p < 5.5 ? '#7f1d1d' : p < 5.8 ? '#dc2626' : p < 6.2 ? '#f59e0b' : '#10b981'
          ),
        },
        {
          label: t('charts.safe_threshold'),
          data: safeLine,
          borderColor: 'rgba(16,185,129,0.6)',
          borderWidth: 1.5,
          borderDash: [5, 5],
          pointRadius: 0,
          fill: false,
        },
        {
          label: t('charts.sara_threshold'),
          data: saraLine,
          borderColor: 'rgba(245,158,11,0.8)',
          borderWidth: 1.5,
          borderDash: [5, 5],
          pointRadius: 0,
          fill: false,
        },
        {
          label: t('charts.acute_acidosis'),
          data: dangerLine,
          borderColor: 'rgba(217,83,79,0.8)',
          borderWidth: 1,
          borderDash: [5, 5],
          pointRadius: 0,
          fill: false,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 10 }, boxWidth: 14, padding: 8 } },
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.dataset.label}: pH ${ctx.parsed.y.toFixed(2)}`,
          },
        },
      },
      scales: {
        x: {
          title: { display: true, text: t('charts.hour'), font: { size: 11 } },
          ticks: { font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 12 },
        },
        y: {
          min: 5.0,
          max: 7.0,
          title: { display: true, text: 'Rumen pH', font: { size: 11 } },
          ticks: { font: { size: 11 }, stepSize: 0.2 },
        },
      },
    },
  });
}

// ─── Besin Dengesi (NEL / HP / NDF / NFC / peNDF) ────────────────────────────

function renderNutrientBar(result, targetCanvas = null) {
  const canvas = targetCanvas || document.getElementById('chart-nutrients');
  if (!canvas) return;
  Chart.getChart(canvas)?.destroy();
  if (!targetCanvas) destroyChart('nutrients');

  if (!result || !result.composition) return;

  const { composition, requirements = {} } = result;
  const req = requirements?.compositionTargets || {};

  const labels = [
    'NEL (Mcal)',
    t('charts.cp_dm'),
    t('charts.ndf_dm'),
    t('charts.nfc_dm'),
    t('charts.pendf_dm'),
    t('charts.forage_pct'),
  ];
  const achieved = [
    composition.nel_mcal ?? 0,
    composition.cp_pct ?? 0,
    composition.ndf_pct ?? 0,
    composition.nfc_pct ?? 0,
    composition.peNDF_pct ?? 0,
    composition.forage_pct ?? 0,
  ];
  const minimum = [
    requirements?.nel?.total ?? null,
    req.cp_pct?.min ?? null,
    req.ndf_pct?.min ?? null,
    null,
    req.peNDF_pct?.min ?? null,
    req.forage_pct?.min ?? null,
  ];
  const maximum = [
    null,
    req.cp_pct?.max ?? null,
    req.ndf_pct?.max ?? null,
    req.nfc_pct?.max ?? null,
    null,
    req.forage_pct?.max ?? null,
  ];

  const barColors = achieved.map((v, i) => {
    const mn = minimum[i];
    const mx = maximum[i];
    if (mn !== null && v < mn) return 'rgba(245,158,11,0.85)';
    if (mx !== null && v > mx) return 'rgba(220,38,38,0.80)';
    return 'rgba(16,185,129,0.82)';
  });

  const chartKey = targetCanvas ? (targetCanvas.id || `hist-nutrients-${Math.random()}`) : 'nutrients';
  chartInstances[chartKey] = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: t('charts.ration_value'),
          data: achieved,
          backgroundColor: barColors,
          borderColor: barColors.map(c => c.replace(/0\.\d+\)$/, '1)')),
          borderWidth: 1,
          borderRadius: 5,
        },
        {
          label: t('charts.minimum'),
          data: minimum,
          type: 'scatter',
          pointStyle: 'line',
          pointRadius: 10,
          pointBorderWidth: 2.5,
          pointBorderColor: 'rgba(245,158,11,0.95)',
          backgroundColor: 'transparent',
          showLine: false,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: true, position: 'bottom', labels: { font: { size: 11 } } } },
      scales: {
        x: { ticks: { font: { size: 11 } } },
        y: { beginAtZero: true, ticks: { font: { size: 11 } } },
      },
    },
  });
}

// ─── Mineral Dengesi ──────────────────────────────────────────────────────────

function renderMineralBar(result, targetCanvas = null) {
  const canvas = targetCanvas || document.getElementById('chart-minerals');
  if (!canvas) return;
  Chart.getChart(canvas)?.destroy();
  if (!targetCanvas) destroyChart('minerals');

  if (!result || !result.composition) return;

  const { composition, requirements = {} } = result;
  const mins = requirements?.minerals || {};

  const labels = ['Ca', 'P', 'Mg', 'K', 'Na'];
  const achieved = [
    composition.ca_g ?? 0,
    composition.p_g ?? 0,
    composition.mg_g ?? 0,
    composition.k_g ?? 0,
    composition.na_g ?? 0,
  ];
  const required = [
    mins.ca?.dietary ?? mins.ca?.total ?? null,
    mins.p?.dietary ?? mins.p?.total ?? null,
    mins.mg?.total ?? null,
    mins.k?.total ?? null,
    mins.na?.total ?? null,
  ];

  const chartKey = targetCanvas ? (targetCanvas.id || `hist-minerals-${Math.random()}`) : 'minerals';
  chartInstances[chartKey] = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: t('charts.ration_g_day'),
          data: achieved,
          backgroundColor: 'rgba(16,185,129,0.82)',
          borderColor: 'rgba(16,185,129,1)',
          borderWidth: 1,
          borderRadius: 5,
        },
        {
          label: t('charts.req_g_day'),
          data: required,
          backgroundColor: 'rgba(245,158,11,0.78)',
          borderColor: 'rgba(245,158,11,1)',
          borderWidth: 1,
          borderRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: true, position: 'bottom', labels: { font: { size: 11 } } } },
      scales: {
        x: { ticks: { font: { size: 11 } } },
        y: { beginAtZero: true, title: { display: true, text: t('charts.unit_g_day'), font: { size: 11 } } },
      },
    },
  });
}

// ─── Rasyon Pasta Grafiği ─────────────────────────────────────────────────────

function renderPieChart(result, targetCanvas = null) {
  const canvas = targetCanvas || document.getElementById('chart-pie');
  if (!canvas) return;
  Chart.getChart(canvas)?.destroy();
  if (!targetCanvas) destroyChart('pie');

  const { items } = result;
  if (!items || items.length === 0) return;

  const COLORS = [
    '#10b981', '#f59e0b', '#0ea5e9', '#059669', '#d97706',
    '#14b8a6', '#fb923c', '#6366f1', '#ec4899', '#84cc16',
    '#64748b', '#ef4444', '#0284c7', '#8b5cf6', '#eab308',
  ];

  const chartKey = targetCanvas ? (targetCanvas.id || `hist-pie-${Math.random()}`) : 'pie';
  const isNarrow = isMobile() || (canvas.parentElement?.clientWidth ? canvas.parentElement.clientWidth < 560 : false);
  chartInstances[chartKey] = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: items.map(i => feedDisplayName(i)),
      datasets: [{
        data: items.map(i => i.pctDm),
        backgroundColor: items.map((_, idx) => COLORS[idx % COLORS.length]),
        borderWidth: 1,
        borderColor: '#fff',
        cutout: '48%',
        radius: '90%',
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '48%',
      radius: '90%',
      layout: {
        padding: { top: 6, bottom: 6, left: 6, right: 6 },
      },
      plugins: {
        legend: {
          position: isNarrow ? 'bottom' : 'right',
          labels: { font: { size: 11 }, boxWidth: 12, padding: isNarrow ? 6 : 8 },
        },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.label}: ${ctx.parsed.toFixed(1)}%`,
          },
        },
      },
    },
  });
}
