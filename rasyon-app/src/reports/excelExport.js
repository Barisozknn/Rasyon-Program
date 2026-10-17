/**
 * Excel Export — SheetJS (xlsx)
 * Çok-sheet'li rasyon raporu
 * FAZ 22.3: dil-tutarlı export — aktif dile (TR/EN) göre etiketler + yem adları
 * (karışık-dil riski olmadan). Dil-nötr kısaltmalar (NEL/NDF/Ca/DCAD…) korunur.
 */

import * as XLSX from 'xlsx-js-style';
import { getSettings } from '../data/settings.js';
import { getSupabaseClient } from '../data/sync/supabaseClient.js';
import { triggerProModal } from '../core/licenseManager.js';
import { t } from '../ui/i18n.js';

const STAGE_LABELS = {
  tr: { early: 'Erken Laktasyon', mid: 'Orta Laktasyon', late: 'Geç Laktasyon', far_off: 'Kuru — Far-off', close_up: 'Yakın Kuru — Close-up (Anyonik)' },
  en: { early: 'Early Lactation', mid: 'Mid Lactation', late: 'Late Lactation', far_off: 'Dry — Far-off', close_up: 'Close-up (Anionic)' },
};

const STATUS_LABELS = {
  tr: { ok: 'Tamam', below: 'Düşük', above: 'Yüksek', optimal: 'Optimal', marginal: 'Marjinal', deficient: 'Eksik', excess: 'Fazla', below_target: 'Hedef Altı' },
  en: { ok: 'OK', below: 'Low', above: 'High', optimal: 'Optimal', marginal: 'Marginal', deficient: 'Deficient', excess: 'Excess', below_target: 'Below Target' },
};

// FAZ 22.3 denetim: yem kategorisi de dil-tutarlı (eskiden ham 'roughage' anahtarı görünüyordu).
const CATEGORY_LABELS = {
  tr: { roughage: 'Kaba Yem', grain: 'Tahıl/Konsantre', protein: 'Protein', byproduct: 'Yan Ürün', fat: 'Yağ', mineral: 'Mineral/Katkı' },
  en: { roughage: 'Forage', grain: 'Grain/Concentrate', protein: 'Protein', byproduct: 'By-product', fat: 'Fat', mineral: 'Mineral/Additive' },
};

/**
 * Rasyon sonucundan çok-sheet'li Excel workbook üretir.
 * @returns {XLSX.WorkBook}
 */
export function generateRationExcel({ animal, result }) {
  const lang = getSettings().language === 'en' ? 'en' : 'tr';
  const L = (tr, en) => (lang === 'en' ? en : tr);
  const feedName = (it) => (lang === 'en' && it.nameEn ? it.nameEn : it.name) || '';
  const stageLabel = STAGE_LABELS[lang][animal.lactationStage] || STAGE_LABELS[lang].early;
  const statusLabel = (s) => STATUS_LABELS[lang][s] || s;
  const catLabel = (c) => CATEGORY_LABELS[lang][c] || c;

  const wb = XLSX.utils.book_new();

  // ─── Sheet 1: Özet ─────────────────────────────────────────────────────────
  const summaryData = [
    [L('SÜT SIĞIRI RASYON RAPORU', 'DAIRY CATTLE RATION REPORT')],
    [L('Tarih', 'Date'), new Date().toLocaleString(lang === 'en' ? 'en-GB' : 'tr-TR')],
    [L('Kaynak', 'Source'), 'NRC 2001 / NASEM 2021 / CNCPS v6.5'],
    [],
    [L('HAYVAN PROFİLİ', 'ANIMAL PROFILE')],
    [L('Canlı Ağırlık (kg)', 'Body Weight (kg)'),  animal.bw],
    [L('Süt Verimi (kg/gün)', 'Milk Yield (kg/d)'), animal.milkYield],
    [L('Süt Yağı (%)', 'Milk Fat (%)'),        animal.milkFat],
    [L('Süt Proteini (%)', 'Milk Protein (%)'),    animal.milkProtein],
    [L('Parite', 'Parity'),              animal.parity],
    [L('Laktasyon Günü (DIM)', 'Days in Milk (DIM)'), animal.dim],
    ['BCS',                 animal.bcs],
    [L('Dönem', 'Stage'),               stageLabel],
    [L('Gebe mi?', 'Pregnant?'),            animal.pregnant ? L(`Evet (${animal.pregnancyMonth}. ay)`, `Yes (month ${animal.pregnancyMonth})`) : L('Hayır', 'No')],
    ['THI',                 animal.thi ?? L('Belirtilmedi', 'Not specified')],
    [],
    [L('SONUÇ DURUMU', 'RESULT STATUS')],
    [L('Fizibil mi?', 'Feasible?'),         result.feasible ? L('EVET', 'YES') : L('HAYIR', 'NO')],
    ['LP Status',           result.statusName],
    [],
    [L('ÖZET METRİKLER', 'SUMMARY METRICS')],
    [L('KM (kg/gün)', 'DM (kg/d)'),         result.dmi.achieved_kg],
    [L('Hedef KMT (kg/gün)', 'Target DMI (kg/d)'),  result.dmi.target_kg],
    [L('KMT Yöntemi', 'DMI Method'),         result.dmi.method],
    [L('NEL (Mcal/gün)', 'NEL (Mcal/d)'),      result.composition.nel_mcal],
    [L('HP (%KM)', 'CP (%DM)'),            result.composition.cp_pct],
    [L('MP (g/gün)', 'MP (g/d)'),          Math.round(result.composition.mp_g || 0)],
    [L('NDF (%KM)', 'NDF (%DM)'),           result.composition.ndf_pct],
    [L('Maliyet (₺/gün)', 'Cost (₺/d)'),     result.totalCost],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
  wsSummary['!cols'] = [{ wch: 35 }, { wch: 30 }];
  
  // Özet tablosunda başlıkları renklendir
  const summaryRange = XLSX.utils.decode_range(wsSummary['!ref']);
  for (let R = summaryRange.s.r; R <= summaryRange.e.r; ++R) {
    for (let C = summaryRange.s.c; C <= summaryRange.e.c; ++C) {
      const cell = wsSummary[XLSX.utils.encode_cell({c: C, r: R})];
      if (!cell) continue;
      
      // İlk satır ana başlık
      if (R === 0 && C === 0) {
        cell.s = { font: { bold: true, sz: 14, color: { rgb: "FF000000" } } };
      }
      
      // Bölüm Başlıkları (Tamamı büyük harf ve altı boşsa genelde başlık olur)
      if (typeof cell.v === 'string' && cell.v === cell.v.toUpperCase() && cell.v.length > 5) {
        cell.s = {
          fill: { fgColor: { rgb: "FFD9D9D9" } },
          font: { bold: true },
          border: { bottom: { style: "thin", color: { rgb: "FF000000" } } }
        };
      }
      
      // Sol Sütun Kalın
      if (C === 0 && (!cell.s || !cell.s.font)) {
        cell.s = { font: { bold: true } };
      }
    }
  }
  
  XLSX.utils.book_append_sheet(wb, wsSummary, L('Özet', 'Summary'));

  // ─── Sheet 2: Rasyon Bileşenleri ───────────────────────────────────────────
  const itemsHeader = [L('Yem', 'Feed'), L('Kategori', 'Category'), L('KM (kg/gün)', 'DM (kg/d)'), L('Yaş (kg/gün)', 'As-fed (kg/d)'), L('% KM', '% DM'), '₺/' + L('gün', 'd')];
  const itemsRows = result.items.map(it => [
    feedName(it), catLabel(it.category), it.dmKg, it.asFedKg, it.pctDm, it.costPerDay,
  ]);
  const totalDm = result.items.reduce((s, i) => s + i.dmKg, 0);
  const totalAsFed = result.items.reduce((s, i) => s + i.asFedKg, 0);
  const totalCost = result.items.reduce((s, i) => s + i.costPerDay, 0);
  itemsRows.push([L('TOPLAM', 'TOTAL'), '', totalDm, totalAsFed, 100, totalCost]);
  
  const wsItems = XLSX.utils.aoa_to_sheet([itemsHeader, ...itemsRows]);
  
  wsItems['!cols'] = [{ wch: 35 }, { wch: 18 }, { wch: 15 }, { wch: 15 }, { wch: 12 }, { wch: 15 }];
  wsItems['!views'] = [{ state: 'frozen', xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft' }];
  
  const rangeItems = XLSX.utils.decode_range(wsItems['!ref']);

  for (let R = rangeItems.s.r; R <= rangeItems.e.r; ++R) {
    for (let C = rangeItems.s.c; C <= rangeItems.e.c; ++C) {
      const cell = wsItems[XLSX.utils.encode_cell({c: C, r: R})];
      if (!cell) continue;
      
      const borderStyle = {
        top: { style: "thin", color: { rgb: "FFBFBFBF" } }, bottom: { style: "thin", color: { rgb: "FFBFBFBF" } },
        left: { style: "thin", color: { rgb: "FFBFBFBF" } }, right: { style: "thin", color: { rgb: "FFBFBFBF" } }
      };

      if (R === 0) {
        cell.s = { fill: { fgColor: { rgb: "FF4F81BD" } }, font: { bold: true, color: { rgb: "FFFFFFFF" } }, alignment: { horizontal: "center", vertical: "center" }, border: { ...borderStyle, bottom: { style: "medium", color: { rgb: "FF000000" } } } };
      } else {
        const isEven = (R % 2 === 0);
        cell.s = { fill: { fgColor: { rgb: isEven ? "FFF2F2F2" : "FFFFFFFF" } }, border: borderStyle, alignment: { vertical: "center" } };
        if (C === 5 && cell.t === 'n') cell.z = '#,##0.00 "₺"'; // Fiyat formatı
      }
    }
  }

  XLSX.utils.book_append_sheet(wb, wsItems, L('Rasyon', 'Ration'));

  // ─── Sheet 3: Diagnostik ───────────────────────────────────────────────────
  const diagHeader = [L('Kısıt', 'Constraint'), L('Değer', 'Value'), 'Min', L('Maks', 'Max'), L('Durum', 'Status')];
  const diagRows = result.diagnostics.map(d => [
    d.name, d.value,
    d.min ?? '—',
    d.max ?? '—',
    statusLabel(d.status),
  ]);
  const wsDiag = XLSX.utils.aoa_to_sheet([diagHeader, ...diagRows]);
  
  wsDiag['!cols'] = [{ wch: 30 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 18 }];
  wsDiag['!views'] = [{ state: 'frozen', xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft' }];
  
  const rangeDiag = XLSX.utils.decode_range(wsDiag['!ref']);
  
  for (let R = rangeDiag.s.r; R <= rangeDiag.e.r; ++R) {
    for (let C = rangeDiag.s.c; C <= rangeDiag.e.c; ++C) {
      const cell = wsDiag[XLSX.utils.encode_cell({c: C, r: R})];
      if (!cell) continue;
      
      const borderStyle = {
        top: { style: "thin", color: { rgb: "FFBFBFBF" } }, bottom: { style: "thin", color: { rgb: "FFBFBFBF" } },
        left: { style: "thin", color: { rgb: "FFBFBFBF" } }, right: { style: "thin", color: { rgb: "FFBFBFBF" } }
      };

      if (R === 0) {
        cell.s = { fill: { fgColor: { rgb: "FF4F81BD" } }, font: { bold: true, color: { rgb: "FFFFFFFF" } }, alignment: { horizontal: "center", vertical: "center" }, border: { ...borderStyle, bottom: { style: "medium", color: { rgb: "FF000000" } } } };
      } else {
        const isEven = (R % 2 === 0);
        cell.s = { fill: { fgColor: { rgb: isEven ? "FFF2F2F2" : "FFFFFFFF" } }, border: borderStyle, alignment: { vertical: "center" } };
      }
    }
  }
  
  XLSX.utils.book_append_sheet(wb, wsDiag, L('Diagnostik', 'Diagnostics'));

  // ─── Sheet 4: Tam Besin Profili ────────────────────────────────────────────
  const c = result.composition;
  const UDM = L('% KM', '% DM'); const UGD = L('g/gün', 'g/d');
  const profile = [
    [L('Besin Maddesi', 'Nutrient'), L('Değer', 'Value'), L('Birim', 'Unit')],
    ['NEL',          c.nel_mcal,   L('Mcal/gün', 'Mcal/d')],
    [L('HP', 'CP'),  c.cp_g,       UGD],
    [L('HP', 'CP'),  c.cp_pct,     UDM],
    ['MP',           c.mp_g || 0,  UGD],
    ['RUP',          c.rup_g,      UGD],
    ['RDP',          c.rdp_g,      UGD],
    ['NDF',          c.ndf_pct,    UDM],
    ['ADF',          c.adf_pct,    UDM],
    ['aNDF',         c.aNDF_pct,   UDM],
    ['NFC',          c.nfc_pct,    UDM],
    [L('Nişasta', 'Starch'),  c.starch_pct, UDM],
    [L('Şeker', 'Sugar'),     c.sugar_pct,  UDM],
    [L('Yağ', 'Fat'),         c.fat_pct,    UDM],
    [L('Kül', 'Ash'),         c.ash_pct,    UDM],
    ['peNDF',        c.peNDF_pct,  UDM],
    [L('Kaba yem', 'Forage'), c.forage_pct, UDM],
    ['DCAD',         c.dcad_meq,   L('mEq/100g KM', 'mEq/100g DM')],
    ['Ca',           c.ca_g,       UGD],
    ['P',            c.p_g,        UGD],
    ['Mg',           c.mg_g,       UGD],
    ['K',            c.k_g,        UGD],
    ['Na',           c.na_g,       UGD],
    ['S',            c.s_g,        UGD],
    ['Cl',           c.cl_g,       UGD],
  ];
  const wsProfile = XLSX.utils.aoa_to_sheet(profile);
  
  wsProfile['!cols'] = [{ wch: 25 }, { wch: 18 }, { wch: 18 }];
  wsProfile['!views'] = [{ state: 'frozen', xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft' }];
  
  const rangeProf = XLSX.utils.decode_range(wsProfile['!ref']);
  
  for (let R = rangeProf.s.r; R <= rangeProf.e.r; ++R) {
    for (let C = rangeProf.s.c; C <= rangeProf.e.c; ++C) {
      const cell = wsProfile[XLSX.utils.encode_cell({c: C, r: R})];
      if (!cell) continue;
      
      const borderStyle = {
        top: { style: "thin", color: { rgb: "FFBFBFBF" } }, bottom: { style: "thin", color: { rgb: "FFBFBFBF" } },
        left: { style: "thin", color: { rgb: "FFBFBFBF" } }, right: { style: "thin", color: { rgb: "FFBFBFBF" } }
      };

      if (R === 0) {
        cell.s = { fill: { fgColor: { rgb: "FF4F81BD" } }, font: { bold: true, color: { rgb: "FFFFFFFF" } }, alignment: { horizontal: "center", vertical: "center" }, border: { ...borderStyle, bottom: { style: "medium", color: { rgb: "FF000000" } } } };
      } else {
        const isEven = (R % 2 === 0);
        cell.s = { fill: { fgColor: { rgb: isEven ? "FFF2F2F2" : "FFFFFFFF" } }, border: borderStyle, alignment: { vertical: "center" } };
      }
    }
  }

  XLSX.utils.book_append_sheet(wb, wsProfile, L('Besin Profili', 'Nutrient Profile'));

  // ─── Sheet 5: AA Paneli ────────────────────────────────────────────────────
  if (result.aminoAcids) {
    const aa = result.aminoAcids;
    // Tam EAA: 10 AA tablosu (Lys/Met/His sınırlayıcı + 7 EAA gösterim)
    const AA_XL = [
      ['lys', L('Lizin (Lys)', 'Lysine (Lys)')], ['met', L('Metiyonin (Met)', 'Methionine (Met)')], ['his', L('Histidin (His)', 'Histidine (His)')],
      ['arg', L('Arginin (Arg)', 'Arginine (Arg)')], ['thr', L('Treonin (Thr)', 'Threonine (Thr)')], ['ile', L('İzolösin (Ile)', 'Isoleucine (Ile)')],
      ['leu', L('Lösin (Leu)', 'Leucine (Leu)')], ['val', L('Valin (Val)', 'Valine (Val)')], ['phe', L('Fenilalanin (Phe)', 'Phenylalanine (Phe)')], ['trp', L('Triptofan (Trp)', 'Tryptophan (Trp)')],
    ];
    const aaTableRows = [];
    for (const [k, name] of AA_XL) {
      const st = aa.assessment[k];
      if (!st) continue;
      const sup = aa.supply[k];
      aaTableRows.push([name, sup.total_g, st.required_g ?? '—', sup.pctMP, st.targetPctMP,
        statusLabel(st.status)]);
    }
    const fl = aa.assessment.firstLimiting;
    const aaData = [
      [L('AMİNO ASİT DENGESİ', 'AMINO ACID BALANCE')],
      [],
      [L('Genel Skor', 'Overall Score'), aa.assessment.overallScore, '/ 100'],
      [L('Lys : Met Oranı', 'Lys : Met Ratio'), aa.assessment.ratio.actual ?? '—', L(`Hedef ≥ ${aa.assessment.ratio.target}`, `Target ≥ ${aa.assessment.ratio.target}`)],
      fl ? [L('İlk sınırlayıcı AA', 'First-limiting AA'), (fl.aa || '').toUpperCase(), L(`%${fl.pctOfTarget} hedef`, `${fl.pctOfTarget}% of target`)] : [],
      [],
      ['AA', L('Tedarik (g/gün)', 'Supply (g/d)'), L('Gereksinim (g/gün)', 'Requirement (g/d)'), L('% MP', '% MP'), L('Hedef % MP', 'Target % MP'), L('Durum', 'Status')],
      ...aaTableRows,
      [],
      [L('DETAYLI TEDARİK KIRILIMI (Lys/Met/His)', 'DETAILED SUPPLY BREAKDOWN (Lys/Met/His)')],
      [L('Lys mikrobiyal (g)', 'Lys microbial (g)'), aa.supply.lys.fromMCP_g],
      [L('Lys RUP (g)', 'Lys RUP (g)'),        aa.supply.lys.fromRUP_g],
      [L('Met mikrobiyal (g)', 'Met microbial (g)'), aa.supply.met.fromMCP_g],
      [L('Met RUP (g)', 'Met RUP (g)'),        aa.supply.met.fromRUP_g],
      [L('His mikrobiyal (g)', 'His microbial (g)'), aa.supply.his?.fromMCP_g ?? '—'],
      [L('His RUP (g)', 'His RUP (g)'),        aa.supply.his?.fromRUP_g ?? '—'],
      [L('RUP profili Lys %', 'RUP profile Lys %'),  aa.rupProfile.lysPct],
      [L('RUP profili Met %', 'RUP profile Met %'),  aa.rupProfile.metPct],
      [],
      [L('Not', 'Note'), L('Arg/Thr/Ile/Leu/Val/Phe/Trp gösterim amaçlıdır (nadiren sınırlayıcı); formülasyon Lys/Met/His ile yönetilir. EAA değerleri başlıca türlerde NRC 2001 Tablo 15-1 tip-profili.', 'Arg/Thr/Ile/Leu/Val/Phe/Trp are display-only (rarely limiting); formulation is driven by Lys/Met/His. EAA values are NRC 2001 Table 15-1 type-profiles for major species.')],
    ];

    if (aa.recommendations.length > 0) {
      aaData.push([], [L('ÖNERİLER', 'RECOMMENDATIONS')]);
      for (const rec of aa.recommendations) {
        aaData.push([rec.name, L(`Eksik: ${rec.deficitG} g/gün`, `Deficit: ${rec.deficitG} g/d`), rec.note]);
      }
    }

    const wsAA = XLSX.utils.aoa_to_sheet(aaData);
    
    wsAA['!cols'] = [{ wch: 35 }, { wch: 22 }, { wch: 25 }, { wch: 15 }, { wch: 15 }, { wch: 15 }];
    wsAA['!views'] = [{ state: 'frozen', xSplit: 0, ySplit: 7, topLeftCell: 'A8', activePane: 'bottomLeft' }];
    
    // Tasarım
    const rangeAA = XLSX.utils.decode_range(wsAA['!ref']);
    for (let R = rangeAA.s.r; R <= rangeAA.e.r; ++R) {
      for (let C = rangeAA.s.c; C <= rangeAA.e.c; ++C) {
        const cell = wsAA[XLSX.utils.encode_cell({c: C, r: R})];
        if (!cell) continue;

        if (R === 6) {
          // AA Tablosu Ana Başlıkları
          cell.s = { fill: { fgColor: { rgb: "FF4F81BD" } }, font: { bold: true, color: { rgb: "FFFFFFFF" } }, alignment: { horizontal: "center", vertical: "center" }, border: { bottom: { style: "medium", color: { rgb: "FF000000" } } } };
        } else if (R > 6 && R < 6 + aaTableRows.length + 1) {
          // AA Tablosu Zebra
          const isEven = (R % 2 === 0);
          cell.s = { fill: { fgColor: { rgb: isEven ? "FFF2F2F2" : "FFFFFFFF" } } };
        }
      }
    }
    XLSX.utils.book_append_sheet(wb, wsAA, L('AA Paneli', 'AA Panel'));
  }

  return wb;
}
function triggerBlobDownload(blob, filename) {
  if (typeof window === 'undefined' || !window.document) return;
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

async function requestBackendExcel(payload, defaultFilename) {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error('Excel ihracatı için internet ve bulut bağlantısı gereklidir.');
  }

  // Kullanıcı oturum kontrolü (Giriş yapmamış kullanıcı Excel raporu alamaz)
  const { getSession } = await import('../data/auth.js');
  const session = await getSession().catch(() => null);
  if (!session?.user) {
    const { openAuthModal } = await import('../ui/components/authPanel.js');
    const { showToast } = await import('../ui/utils.js');
    showToast('Excel raporu alabilmek için lütfen hesabınıza giriş yapınız.', 'warn');
    openAuthModal({
      mandatory: true,
      message: 'Excel raporu indirebilmek için lütfen hesabınıza giriş yapın veya ücretsiz kayıt olun.'
    });
    throw new Error('Excel raporu alabilmek için hesap girişi zorunludur.');
  }

  const { data, error } = await supabase.functions.invoke('export-excel', {
    body: payload,
  });

  if (error) {
    const errorMsg = error.message || '';
    if (error.status === 401 || errorMsg.includes('AUTH_REQUIRED')) {
      const { openAuthModal } = await import('../ui/components/authPanel.js');
      const { showToast } = await import('../ui/utils.js');
      showToast('Excel raporu alabilmek için lütfen hesabınıza giriş yapınız.', 'warn');
      openAuthModal({
        mandatory: true,
        message: 'Oturum süreniz dolmuş veya giriş yapılmamış. Excel raporu alabilmek için lütfen hesabınıza giriş yapınız.'
      });
      throw new Error('Excel raporu alabilmek için hesap girişi zorunludur.');
    }
    if (error.status === 403 || errorMsg.includes('PRO_REQUIRED')) {
      triggerProModal({
        feature: 'excel',
        title: t('pro.excel_title'),
        message: t('pro.excel_msg'),
      });
      throw new Error(t('pro.excel_msg') || 'Excel ihracatı PRO lisans gerektirir.');
    }
    throw new Error(errorMsg || 'Excel oluşturulamadı.');
  }

  let blob = null;
  const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  if (data?.base64) {
    const binary = atob(data.base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    blob = new Blob([bytes], { type: mimeType });
  } else if (data instanceof Blob) {
    blob = data;
  } else if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
    blob = new Blob([data], { type: mimeType });
  } else if (typeof data === 'string') {
    try {
      const binary = atob(data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      blob = new Blob([bytes], { type: mimeType });
    } catch (_) {
      const buf = new Uint8Array(data.length);
      for (let i = 0; i < data.length; i++) buf[i] = data.charCodeAt(i) & 0xff;
      blob = new Blob([buf], { type: mimeType });
    }
  }

  if (blob) {
    triggerBlobDownload(blob, defaultFilename);
    return;
  }

  throw new Error('Sunucudan geçersiz Excel yanıtı alındı.');
}

export function generateTmrExcel(tmrResults, lang = 'tr') {
  const isEn = lang === 'en';
  const L = (tr, en) => (isEn ? en : tr);
  const tmrTotals = {};
  (tmrResults || []).filter((r) => r.result && r.result.items).forEach((r) => {
    r.result.items.forEach((item) => {
      const feedId = item.id || item.feedId || item.name;
      const feedName = item.name;
      const dailyKg = item.asFedKg * (r.groupSize || 1);
      if (!tmrTotals[feedId]) tmrTotals[feedId] = { name: feedName, kg: 0 };
      tmrTotals[feedId].kg += dailyKg;
    });
  });

  const tmrRowsData = Object.values(tmrTotals)
    .sort((a, b) => b.kg - a.kg)
    .map(t => [t.name, Number(t.kg.toFixed(1)), Number((t.kg * 30).toFixed(1))]);

  const wb = XLSX.utils.book_new();
  const titleRow = [L('Günlük Yükleme (TMR) İhtiyacı', 'Daily Loading (TMR) Requirement')];
  const dateRow = [L('Tarih', 'Date'), new Date().toLocaleString(isEn ? 'en-GB' : 'tr-TR')];
  const headers = [L('Yem Adı', 'Feed Name'), L('Günlük Toplam (Kg)', 'Daily Total (Kg)'), L('Aylık Toplam (Kg)', 'Monthly Total (Kg)')];
  
  const allData = [titleRow, dateRow, [], headers, ...tmrRowsData];
  const ws = XLSX.utils.aoa_to_sheet(allData);
  ws['!cols'] = [{ wch: 40 }, { wch: 25 }, { wch: 25 }];
  
  const range = XLSX.utils.decode_range(ws['!ref']);
  for (let R = range.s.r; R <= range.e.r; ++R) {
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const cell = ws[XLSX.utils.encode_cell({c: C, r: R})];
      if (!cell) continue;
      if (R === 0 && C === 0) {
        cell.s = { font: { bold: true, sz: 16, color: { rgb: "FF004B87" } } };
      } else if (R === 3) {
        cell.s = { 
          fill: { fgColor: { rgb: "FF004B87" } }, 
          font: { bold: true, color: { rgb: "FFFFFFFF" } },
          alignment: { horizontal: "center", vertical: "center" },
        };
      } else if (R > 3) {
        const isEven = (R % 2 === 0);
        cell.s = { fill: { fgColor: { rgb: isEven ? "FFF2F6FA" : "FFFFFFFF" } } };
      }
    }
  }
  XLSX.utils.book_append_sheet(wb, ws, 'TMR İhtiyacı');
  return wb;
}

export function generateStockExcel(stockData, lang = 'tr') {
  const isEn = lang === 'en';
  const wb = XLSX.utils.book_new();
  const title = isEn ? 'FEED STOCK TRACKING REPORT' : 'YEM STOK TAKİBİ RAPORU';
  const rows = [
    [title],
    [isEn ? 'Date' : 'Tarih', new Date().toLocaleString(isEn ? 'en-GB' : 'tr-TR')],
    [],
    [
      isEn ? 'Feed Name' : 'Yem Adı',
      isEn ? 'Daily Need (kg)' : 'Günlük İhtiyaç (kg)',
      isEn ? 'Stock Amount' : 'Stok Miktarı',
      isEn ? 'Planned Time' : 'Planlanan Zaman',
      isEn ? 'Status' : 'Durum'
    ]
  ];

  (stockData || []).forEach((d) => {
    const stockText = d.stockQty ? `${d.stockQty} ${d.stockUnit}` : '-';
    const planText = d.planQty ? `${d.planQty} ${d.planUnit}` : '-';
    rows.push([d.feedName, d.dailyKg, stockText, planText, d.status]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 30 }, { wch: 20 }, { wch: 15 }, { wch: 15 }, { wch: 25 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Stok Takibi');
  return wb;
}

/**
 * Stok takibi verilerini Excel'e aktarır.
 * @param {Array} stockData 
 */
export async function downloadStockReportExcel(stockData, filename) {
  const lang = getSettings().language === 'en' ? 'en' : 'tr';
  const name = filename || `Stok_Raporu_${new Date().toISOString().split('T')[0]}.xlsx`;
  await requestBackendExcel({
    type: 'stock',
    stockData,
    lang,
  }, name);
}

/**
 * Rasyon raporunu Excel olarak indirir (Sunucu tarafında renkli & zebra stiliyle).
 */
export async function downloadRationExcel({ animal, result, filename }) {
  const lang = getSettings().language === 'en' ? 'en' : 'tr';
  const name = filename || `rasyon_${new Date().toISOString().slice(0, 10)}.xlsx`;
  await requestBackendExcel({
    type: 'ration',
    animal,
    result,
    lang,
  }, name);
}

/**
 * Günlük Yükleme (TMR) İhtiyacı tablosunu Excel olarak indirir.
 */
export async function downloadTmrExcel(results, filename) {
  const lang = getSettings().language === 'en' ? 'en' : 'tr';
  const name = filename || `tmr_ihtiyaci_${new Date().toISOString().slice(0, 10)}.xlsx`;
  await requestBackendExcel({
    type: 'tmr',
    tmrResults: results,
    lang,
  }, name);
}


