import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import * as jspdfMod from "jspdf";
import * as atMod from "jspdf-autotable";

const jsPDF: any = (jspdfMod as any).jsPDF || (jspdfMod as any).default?.jsPDF || (jspdfMod as any).default || jspdfMod;
const autoTable: any = (atMod as any).default?.default || (atMod as any).default || (atMod as any).applyPlugin || atMod;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const STAGE_LABELS: Record<string, Record<string, string>> = {
  tr: { early: 'Erken Laktasyon', mid: 'Orta Laktasyon', late: 'Geç Laktasyon', far_off: 'Kuru — Far-off', close_up: 'Yakın Kuru — Close-up (Anyonik)' },
  en: { early: 'Early Lactation', mid: 'Mid Lactation', late: 'Late Lactation', far_off: 'Dry — Far-off', close_up: 'Close-up (Anionic)' },
};

const STATUS_LABELS: Record<string, Record<string, string>> = {
  tr: { ok: 'Tamam', below: 'Düşük', above: 'Yüksek', optimal: 'Optimal', marginal: 'Marjinal', deficient: 'Eksik', excess: 'Fazla', below_target: 'Hedef Altı' },
  en: { ok: 'OK', below: 'Low', above: 'High', optimal: 'Optimal', marginal: 'Marginal', deficient: 'Deficient', excess: 'Excess', below_target: 'Below Target' },
};

const AA_STATUS_LABELS: Record<string, Record<string, string>> = {
  tr: { optimal: 'Optimal', marginal: 'Marjinal', deficient: 'Eksik', excess: 'Fazla', ok: 'Tamam', below_target: 'Düşük' },
  en: { optimal: 'Optimal', marginal: 'Marginal', deficient: 'Deficient', excess: 'Excess', ok: 'OK', below_target: 'Low' },
};

function ascii(str: any): string {
  if (str == null) return '';
  return String(str)
    .replace(/ş/g, 's').replace(/Ş/g, 'S')
    .replace(/ı/g, 'i').replace(/İ/g, 'I')
    .replace(/ğ/g, 'g').replace(/Ğ/g, 'G')
    .replace(/ü/g, 'u').replace(/Ü/g, 'U')
    .replace(/ö/g, 'o').replace(/Ö/g, 'O')
    .replace(/ç/g, 'c').replace(/Ç/g, 'C');
}

function fmt(v: any, d = 2): string {
  if (v === undefined || v === null) return '—';
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(d) : '—';
}

function sectionHeader(doc: any, text: string, y: number): number {
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216);
  doc.text(text, 15, y);
  doc.setDrawColor(29, 78, 216);
  doc.setLineWidth(0.3);
  doc.line(15, y + 1, doc.internal.pageSize.getWidth() - 15, y + 1);
  doc.setTextColor(0);
  doc.setFont('helvetica', 'normal');
  return y + 5;
}

function applyWatermark(doc: any) {
  try {
    const pageCount = doc.internal.getNumberOfPages();
    for (let p = 1; p <= pageCount; p++) {
      doc.setPage(p);
      const w = doc.internal.pageSize.getWidth();
      const h = doc.internal.pageSize.getHeight();
      if (typeof doc.saveGraphicsState === 'function') doc.saveGraphicsState();
      doc.setFontSize(28);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(215, 215, 215);
      doc.text('RasyoMetri — Ucretsiz Plan (Demo)', w / 2, h / 2, {
        align: 'center',
        angle: 45,
      });
      if (typeof doc.restoreGraphicsState === 'function') doc.restoreGraphicsState();
    }
  } catch (err) {
    console.warn('Watermark hatası:', err);
  }
}

function buildRationPDF({ animal, result, lang = 'tr', title = 'Süt Sığırı Rasyon Raporu', farm = {}, isPro = false }: any) {
  const isEn = lang === 'en';
  const L = (tr: string, en: string) => (isEn ? en : tr);
  const feedName = (it: any) => (isEn && it.nameEn ? it.nameEn : it.name) || '';
  const str = ascii;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  let y = margin;

  // Başlık
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216);
  doc.text(str(title), pageWidth / 2, y, { align: 'center' });
  y += 7;

  if (farm.name || farm.advisor) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(60);
    const farmLine = [farm.name, farm.advisor ? `${L('Danışman', 'Advisor')}: ${farm.advisor}` : ''].filter(Boolean).join('   •   ');
    doc.text(str(farmLine), pageWidth / 2, y, { align: 'center' });
    y += 5;
    if (farm.address) {
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(120);
      doc.text(str(farm.address), pageWidth / 2, y, { align: 'center' });
      y += 5;
    }
  }

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100);
  doc.text(`NRC 2001 / NASEM 2021 / CNCPS v6.5 | ${new Date().toLocaleString(isEn ? 'en-GB' : 'tr-TR')}`, pageWidth / 2, y, { align: 'center' });
  y += 8;

  // Hayvan Profili
  y = sectionHeader(doc, str(L('Hayvan Profili', 'Animal Profile')), y);
  const stageMap = STAGE_LABELS[lang] || STAGE_LABELS.tr;
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [[str(L('Parametre', 'Parameter')), str(L('Değer', 'Value')), str(L('Parametre', 'Parameter')), str(L('Değer', 'Value'))]],
    body: [
      [str(L('Canlı Ağırlık', 'Body Weight')), `${animal.bw} kg`, str(L('Süt Verimi', 'Milk Yield')), `${animal.milkYield} ${L('kg/gün', 'kg/d')}`],
      [str(L('Süt Yağı', 'Milk Fat')), `${animal.milkFat}%`, str(L('Süt Proteini', 'Milk Protein')), `${animal.milkProtein}%`],
      [str(L('Parite', 'Parity')), `${animal.parity}`, str(L('Laktasyon Günü', 'Days in Milk')), `${animal.dim} ${L('gün', 'd')}`],
      ['BCS', `${animal.bcs}`, str(L('Dönem', 'Stage')), str(stageMap[animal.lactationStage] || stageMap.early)],
      [str(L('Gebelik', 'Pregnancy')), animal.pregnant ? L(`${animal.pregnancyMonth || '?'}. ay`, `month ${animal.pregnancyMonth || '?'}`) : str(L('Hayır', 'No')),
       str(L('Isı Stresi', 'Heat Stress')), animal.thi ? `THI ${animal.thi}` : L('Yok', 'None')],
    ],
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [29, 78, 216], textColor: 255, fontSize: 8 },
    columnStyles: { 0: { fontStyle: 'bold' }, 2: { fontStyle: 'bold' } },
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // Sonuç Durumu
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(result.feasible ? 45 : 217, result.feasible ? 125 : 83, result.feasible ? 70 : 79);
  doc.text(result.feasible ? str(L('✓ UYGUN RASYON', '✓ FEASIBLE RATION')) : str(L(`✗ UYGUN RASYON BULUNAMADI (${result.statusName})`, `✗ NO FEASIBLE RATION (${result.statusName})`)), margin, y);
  y += 6;

  // Özet Kutu
  const nFmt = (v: any, d = 1) => (v != null && !isNaN(Number(v)) ? Number(v).toFixed(d) : '0.0');
  const dmi = result?.dmi || {};
  const comp = result?.composition || {};
  const summaryItems = [[
    str(`${L('KM', 'DM')}: ${nFmt(dmi.achieved_kg, 1)} ${L('kg/gün', 'kg/d')}`),
    str(`NEL: ${nFmt(comp.nel_mcal, 1)} Mcal`),
    str(`${L('HP', 'CP')}: ${nFmt(comp.cp_pct, 1)}%`),
    str(`MP: ${nFmt(comp.mp_g, 0)} g`),
    str(`NDF: ${nFmt(comp.ndf_pct, 1)}%`),
    str(`${L('Maliyet', 'Cost')}: ${nFmt(result?.totalCost, 2)} ${L('TL/gün', 'TL/d')}`),
  ]];
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    body: summaryItems,
    styles: { fontSize: 9, fontStyle: 'bold', halign: 'center', cellPadding: 2, fillColor: [232, 245, 236], textColor: [30, 92, 50] },
    theme: 'plain',
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // Rasyon Bileşenleri
  y = sectionHeader(doc, str(L('Rasyon Bileşenleri', 'Ration Components')), y);
  const itemRows = (result?.items || []).map((it: any) => [
    str(feedName(it)),
    nFmt(it.dmKg, 2),
    nFmt(it.asFedKg, 2),
    nFmt(it.pctDm, 1),
    it.costPerDay > 0 ? nFmt(it.costPerDay, 2) : '—',
  ]);
  const totalDm   = (result?.items || []).reduce((s: number, i: any) => s + (Number(i.dmKg) || 0), 0);
  const totalAsFed = (result?.items || []).reduce((s: number, i: any) => s + (Number(i.asFedKg) || 0), 0);
  const totalCost  = (result?.items || []).reduce((s: number, i: any) => s + (Number(i.costPerDay) || 0), 0);
  itemRows.push([str(L('TOPLAM', 'TOTAL')), nFmt(totalDm, 2), nFmt(totalAsFed, 2), '100', nFmt(totalCost, 2)]);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [[str(L('Yem', 'Feed')), str(L('KM (kg)', 'DM (kg)')), str(L('Yaş (kg)', 'As-fed (kg)')), L('%KM', '%DM'), L('TL/gün', 'TL/d')]],
    body: itemRows,
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [29, 78, 216], textColor: 255 },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // Kısıt Uyumu (Diagnostik)
  if (Array.isArray(result.diagnostics) && result.diagnostics.length > 0) {
    if (y > 220) { doc.addPage(); y = margin; }
    y = sectionHeader(doc, str(L('Kısıt Uyumu (Diagnostik)', 'Constraint Compliance (Diagnostics)')), y);
    const diagRows = result.diagnostics.map((d: any) => [
      str(d.name),
      fmt(d.value),
      d.min !== undefined ? fmt(d.min) : '—',
      d.max !== undefined ? fmt(d.max) : '—',
      str((STATUS_LABELS[lang] || STATUS_LABELS.tr)[d.status] || d.status),
    ]);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [[str(L('Kısıt', 'Constraint')), str(L('Değer', 'Value')), 'Min', str(L('Maks', 'Max')), str(L('Durum', 'Status'))]],
      body: diagRows,
      styles: { fontSize: 8, cellPadding: 1.5 },
      headStyles: { fillColor: [29, 78, 216], textColor: 255 },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
    });
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  // Amino Asit Paneli
  if (result.aminoAcids && result.aminoAcids.assessment) {
    if (y > 210) { doc.addPage(); y = margin; }
    y = sectionHeader(doc, str(L('Amino Asit Dengesi (Lys/Met/His + EAA)', 'Amino Acid Balance (Lys/Met/His + EAA)')), y);
    const aa = result.aminoAcids;
    const AA_PDF = [
      ['lys', L('Lizin (Lys)', 'Lysine (Lys)')], ['met', L('Metiyonin (Met)', 'Methionine (Met)')], ['his', L('Histidin (His)', 'Histidine (His)')],
    ];
    const aaRows = [];
    for (const [k, name] of AA_PDF) {
      const st = aa.assessment[k];
      if (!st) continue;
      const sup = aa.supply?.[k] || {};
      aaRows.push([str(name), `${sup.total_g || 0} ${L('g/gün', 'g/d')}`, `${st.required_g ?? '-'} ${L('g/gün', 'g/d')}`,
        `${sup.pctMP || 0}%`, `${st.targetPctMP || 0}%`, str((AA_STATUS_LABELS[lang] || AA_STATUS_LABELS.tr)[st.status] || st.status)]);
    }
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['AA', str(L('Tedarik', 'Supply')), str(L('Gereksinim', 'Requirement')), '%MP', L('Hedef %MP', 'Target %MP'), str(L('Durum', 'Status'))]],
      body: aaRows,
      styles: { fontSize: 8, cellPadding: 1.5 },
      headStyles: { fillColor: [29, 78, 216], textColor: 255 },
    });
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  // Altbilgi ve Sayfa Numaraları
  const pageCount = doc.internal.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7);
    doc.setTextColor(120);
    doc.text(str(L(`RasyoMetri — Sayfa ${p}/${pageCount}`, `RasyoMetri — Page ${p}/${pageCount}`)), pageWidth / 2, doc.internal.pageSize.getHeight() - 8, { align: 'center' });
  }

  // Filigran
  if (!isPro) {
    applyWatermark(doc);
  }

  return doc;
}

function buildBatchPDF({ batchResults = [], meta = {}, lang = 'tr', farm = {}, isPro = true }: any) {
  const isEn = lang === 'en';
  const L = (tr: string, en: string) => (isEn ? en : tr);
  const str = ascii;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  let y = margin;

  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216);
  doc.text(str(L('Sürü Optimizasyon Özeti', 'Herd Optimization Summary')), pageWidth / 2, y, { align: 'center' });
  y += 7;

  if (farm.name || farm.advisor) {
    doc.setFontSize(10);
    doc.setTextColor(60);
    const farmLine = [farm.name, farm.advisor ? `${L('Danışman', 'Advisor')}: ${farm.advisor}` : ''].filter(Boolean).join('   •   ');
    doc.text(str(farmLine), pageWidth / 2, y, { align: 'center' });
    y += 6;
  }

  const STAGE_MAP: Record<string, Record<string, string>> = {
    tr: { early: 'Erken Lakt', mid: 'Orta Lakt', late: 'Geç Lakt', far_off: 'Kuru Far-off', close_up: 'Yakın Kuru' },
    en: { early: 'Early Lact', mid: 'Mid Lact', late: 'Late Lact', far_off: 'Dry Far-off', close_up: 'Close-up' },
  };
  const STAGE = STAGE_MAP[lang] || STAGE_MAP.tr;

  const rows = (batchResults || []).map((r: any) => {
    const prof = r.profile || {};
    const res = r.result || {};
    return [
      str(prof.name || prof.id || '—'),
      str(r.groupName || '—'),
      str(STAGE[prof.lactationStage] || prof.lactationStage || '—'),
      String(prof.milkYield ?? '—'),
      res.dmi?.achieved_kg != null ? Number(res.dmi.achieved_kg).toFixed(1) : '—',
      res.composition?.nel_mcal != null ? Number(res.composition.nel_mcal).toFixed(1) : '—',
      res.composition?.cp_pct != null ? Number(res.composition.cp_pct).toFixed(1) : '—',
      res.totalCost != null ? Number(res.totalCost).toFixed(2) : '—',
      String(r.groupSize || 1),
      r.error ? L('Hata', 'Error') : (res.feasible ? L('Uygun', 'Feasible') : L('İnfizibil', 'Infeasible'))
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [[
      str(L('Grup / Profil', 'Group / Profile')),
      str(L('Grup Adı', 'Group Name')),
      str(L('Dönem', 'Stage')),
      str(L('Süt (kg)', 'Milk (kg)')),
      str(L('KM (kg)', 'DM (kg)')),
      'NEL',
      str(L('HP %', 'CP %')),
      str(L('Maliyet TL', 'Cost TL')),
      str(L('Baş', 'Head')),
      str(L('Durum', 'Status'))
    ]],
    body: rows,
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [29, 78, 216], textColor: 255 },
  });

  const pageCount = doc.internal.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7);
    doc.setTextColor(120);
    doc.text(str(L(`RasyoMetri — Sayfa ${p}/${pageCount}`, `RasyoMetri — Page ${p}/${pageCount}`)), pageWidth / 2, doc.internal.pageSize.getHeight() - 8, { align: 'center' });
  }

  return doc;
}

function buildTmrPDF({ batchResults = [], lang = 'tr', farm = {}, isPro = true }: any) {
  const isEn = lang === 'en';
  const L = (tr: string, en: string) => (isEn ? en : tr);
  const str = ascii;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  let y = margin;

  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216);
  doc.text(str(L('Günlük Yükleme (TMR) İhtiyacı', 'Daily Loading (TMR) Requirement')), pageWidth / 2, y, { align: 'center' });
  y += 7;

  const tmrTotals: Record<string, { name: string, kg: number }> = {};
  (batchResults || []).filter((r: any) => r.result && r.result.items).forEach((r: any) => {
    r.result.items.forEach((item: any) => {
      const feedId = item.id || item.feedId || item.name;
      const dailyKg = (Number(item.asFedKg) || 0) * (r.groupSize || 1);
      if (!tmrTotals[feedId]) tmrTotals[feedId] = { name: item.name, kg: 0 };
      tmrTotals[feedId].kg += dailyKg;
    });
  });

  const tmrArray = Object.values(tmrTotals).sort((a: any, b: any) => b.kg - a.kg);
  const rows = tmrArray.map((t: any) => [
    str(t.name),
    `${t.kg.toFixed(1)} kg`,
    `${(t.kg * 30).toFixed(1)} kg`
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [[str(L('Yem Adı', 'Feed Name')), str(L('Günlük Toplam (Kg)', 'Daily Total (Kg)')), str(L('Aylık Toplam (Kg)', 'Monthly Total (Kg)'))]],
    body: rows,
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [29, 78, 216], textColor: 255 },
  });

  const pageCount = doc.internal.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7);
    doc.setTextColor(120);
    doc.text(str(L(`RasyoMetri — Sayfa ${p}/${pageCount}`, `RasyoMetri — Page ${p}/${pageCount}`)), pageWidth / 2, doc.internal.pageSize.getHeight() - 8, { align: 'center' });
  }

  return doc;
}

function buildStockPDF({ stockData = [], lang = 'tr', farm = {}, isPro = true }: any) {
  const isEn = lang === 'en';
  const L = (tr: string, en: string) => (isEn ? en : tr);
  const str = ascii;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  let y = margin;

  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216);
  doc.text(str(L('Yem Stok Takip Raporu', 'Feed Stock Tracking Report')), pageWidth / 2, y, { align: 'center' });
  y += 7;

  const rows = (stockData || []).map((d: any) => [
    str(d.name || d.feedName || '—'),
    `${d.dailyNeed_kg != null ? Number(d.dailyNeed_kg).toFixed(1) : '—'} kg`,
    `${d.stock_kg != null ? Number(d.stock_kg).toFixed(0) : '—'} kg`,
    str(d.daysRemaining != null ? `${d.daysRemaining} ${L('gün', 'days')}` : '—'),
    str(d.status || 'OK')
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [[str(L('Yem Adı', 'Feed Name')), str(L('Günlük İhtiyaç', 'Daily Need')), str(L('Mevcut Stok', 'Current Stock')), str(L('Yetme Süresi', 'Run-out Time')), str(L('Durum', 'Status'))]],
    body: rows,
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [29, 78, 216], textColor: 255 },
  });

  const pageCount = doc.internal.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7);
    doc.setTextColor(120);
    doc.text(str(L(`RasyoMetri — Sayfa ${p}/${pageCount}`, `RasyoMetri — Page ${p}/${pageCount}`)), pageWidth / 2, doc.internal.pageSize.getHeight() - 8, { align: 'center' });
  }

  return doc;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    let isPro = false;
    let userId: string | null = null;
    const authHeader = req.headers.get("Authorization");

    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "");
      const { data: { user } } = await supabase.auth.getUser(token);
      if (user) {
        userId = user.id;
        const { data: isProRpc } = await supabase.rpc("is_user_pro", { p_uid: userId });
        isPro = Boolean(isProRpc);
      }
    }

    if (!userId) {
      return new Response(JSON.stringify({
        error: "Rasyon PDF raporu alabilmek için lütfen hesabınıza giriş yapınız.",
        code: "AUTH_REQUIRED"
      }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    const body = await req.json();
    const { type = 'ration', animal, result, lang = 'tr', title, farm, batchResults, meta, stockData, isProRequested } = body;

    // PRO kilidi: PDF ihracatı yalnızca PRO lisanslı kullanıcılara açıktır
    if (!isPro) {
      return new Response(JSON.stringify({
        error: "Çiftlik ve danışman hekim künyeli, filigransız kurumsal PDF rasyon raporu PRO lisansa özeldir. Lütfen PRO plana geçiniz.",
        code: "PRO_REQUIRED",
        is_pro: false,
      }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let doc: any;
    if (type === 'batch') {
      doc = buildBatchPDF({ batchResults, meta, lang, farm, isPro });
    } else if (type === 'tmr') {
      doc = buildTmrPDF({ batchResults, lang, farm, isPro });
    } else if (type === 'stock') {
      doc = buildStockPDF({ stockData, lang, farm, isPro });
    } else {
      doc = buildRationPDF({ animal, result, lang, title, farm, isPro });
    }

    const base64 = doc.output("datauristring").split(",")[1];

    return new Response(JSON.stringify({
      success: true,
      base64,
      filename: "rasyon_raporu.pdf",
    }), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });
  } catch (err: any) {
    console.error("PDF Export Hatası:", err);
    return new Response(JSON.stringify({ error: err.message || "PDF oluşturulamadı." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
