import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import * as XLSXModule from "xlsx-js-style";

const XLSX = (XLSXModule as any).default || XLSXModule;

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

const CATEGORY_LABELS: Record<string, Record<string, string>> = {
  tr: { roughage: 'Kaba Yem', grain: 'Tahıl/Konsantre', protein: 'Protein', byproduct: 'Yan Ürün', fat: 'Yağ', mineral: 'Mineral/Katkı' },
  en: { roughage: 'Forage', grain: 'Grain/Concentrate', protein: 'Protein', byproduct: 'By-product', fat: 'Fat', mineral: 'Mineral/Additive' },
};

function buildRationWorkbook({ animal, result, lang = 'tr' }: any) {
  const isEn = lang === 'en';
  const L = (tr: string, en: string) => (isEn ? en : tr);
  const feedName = (it: any) => (isEn && it.nameEn ? it.nameEn : it.name) || '';
  const stageLabel = (STAGE_LABELS[lang] || STAGE_LABELS.tr)[animal.lactationStage] || (STAGE_LABELS[lang] || STAGE_LABELS.tr).early;
  const statusLabel = (s: string) => (STATUS_LABELS[lang] || STATUS_LABELS.tr)[s] || s;
  const catLabel = (c: string) => (CATEGORY_LABELS[lang] || CATEGORY_LABELS.tr)[c] || c;

  const wb = XLSX.utils.book_new();

  // 1. Özet Sheet
  const summaryData = [
    [L('SÜT SIĞIRI RASYON RAPORU (PRO)', 'DAIRY CATTLE RATION REPORT (PRO)')],
    [L('Tarih', 'Date'), new Date().toLocaleString(isEn ? 'en-GB' : 'tr-TR')],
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
    [L('KM (kg/gün)', 'DM (kg/d)'),         result.dmi?.achieved_kg],
    [L('Hedef KMT (kg/gün)', 'Target DMI (kg/d)'),  result.dmi?.target_kg],
    [L('KMT Yöntemi', 'DMI Method'),         result.dmi?.method],
    [L('NEL (Mcal/gün)', 'NEL (Mcal/d)'),      result.composition?.nel_mcal],
    [L('HP (%KM)', 'CP (%DM)'),            result.composition?.cp_pct],
    [L('MP (g/gün)', 'MP (g/d)'),          Math.round(result.composition?.mp_g || 0)],
    [L('NDF (%KM)', 'NDF (%DM)'),           result.composition?.ndf_pct],
    [L('Maliyet (₺/gün)', 'Cost (₺/d)'),     result.totalCost],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
  wsSummary['!cols'] = [{ wch: 35 }, { wch: 30 }];
  
  const summaryRange = XLSX.utils.decode_range(wsSummary['!ref']);
  for (let R = summaryRange.s.r; R <= summaryRange.e.r; ++R) {
    for (let C = summaryRange.s.c; C <= summaryRange.e.c; ++C) {
      const cell = wsSummary[XLSX.utils.encode_cell({c: C, r: R})];
      if (!cell) continue;
      if (R === 0 && C === 0) {
        cell.s = { font: { bold: true, sz: 14, color: { rgb: "FF004B87" } } };
      } else if (typeof cell.v === 'string' && cell.v === cell.v.toUpperCase() && cell.v.length > 5) {
        cell.s = {
          fill: { fgColor: { rgb: "FFD9D9D9" } },
          font: { bold: true },
          border: { bottom: { style: "thin", color: { rgb: "FF000000" } } }
        };
      } else if (C === 0 && (!cell.s || !cell.s.font)) {
        cell.s = { font: { bold: true } };
      }
    }
  }
  XLSX.utils.book_append_sheet(wb, wsSummary, L('Özet', 'Summary'));

  // 2. Rasyon Sheet
  const itemsHeader = [L('Yem', 'Feed'), L('Kategori', 'Category'), L('KM (kg/gün)', 'DM (kg/d)'), L('Yaş (kg/gün)', 'As-fed (kg/d)'), L('% KM', '% DM'), '₺/' + L('gün', 'd')];
  const itemsRows = (result.items || []).map((it: any) => [
    feedName(it), catLabel(it.category), it.dmKg, it.asFedKg, it.pctDm, it.costPerDay,
  ]);
  const totalDm = (result.items || []).reduce((s: number, i: any) => s + (i.dmKg || 0), 0);
  const totalAsFed = (result.items || []).reduce((s: number, i: any) => s + (i.asFedKg || 0), 0);
  const totalCost = (result.items || []).reduce((s: number, i: any) => s + (i.costPerDay || 0), 0);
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
        cell.s = { fill: { fgColor: { rgb: "FF004B87" } }, font: { bold: true, color: { rgb: "FFFFFFFF" } }, alignment: { horizontal: "center", vertical: "center" }, border: { ...borderStyle, bottom: { style: "medium", color: { rgb: "FF000000" } } } };
      } else {
        const isEven = (R % 2 === 0);
        cell.s = { fill: { fgColor: { rgb: isEven ? "FFF2F6FA" : "FFFFFFFF" } }, border: borderStyle, alignment: { vertical: "center" } };
        if (C === 5 && cell.t === 'n') cell.z = '#,##0.00 "₺"';
      }
    }
  }
  XLSX.utils.book_append_sheet(wb, wsItems, L('Rasyon', 'Ration'));

  // 3. Diagnostik Sheet
  const diagHeader = [L('Kısıt', 'Constraint'), L('Değer', 'Value'), 'Min', L('Maks', 'Max'), L('Durum', 'Status')];
  const diagRows = (result.diagnostics || []).map((d: any) => [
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
        cell.s = { fill: { fgColor: { rgb: "FF004B87" } }, font: { bold: true, color: { rgb: "FFFFFFFF" } }, alignment: { horizontal: "center", vertical: "center" }, border: { ...borderStyle, bottom: { style: "medium", color: { rgb: "FF000000" } } } };
      } else {
        const isEven = (R % 2 === 0);
        cell.s = { fill: { fgColor: { rgb: isEven ? "FFF2F6FA" : "FFFFFFFF" } }, border: borderStyle, alignment: { vertical: "center" } };
      }
    }
  }
  XLSX.utils.book_append_sheet(wb, wsDiag, L('Diagnostik', 'Diagnostics'));

  // 4. Besin Profili Sheet
  const c = result.composition || {};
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
        cell.s = { fill: { fgColor: { rgb: "FF004B87" } }, font: { bold: true, color: { rgb: "FFFFFFFF" } }, alignment: { horizontal: "center", vertical: "center" }, border: { ...borderStyle, bottom: { style: "medium", color: { rgb: "FF000000" } } } };
      } else {
        const isEven = (R % 2 === 0);
        cell.s = { fill: { fgColor: { rgb: isEven ? "FFF2F6FA" : "FFFFFFFF" } }, border: borderStyle, alignment: { vertical: "center" } };
      }
    }
  }
  XLSX.utils.book_append_sheet(wb, wsProfile, L('Besin Profili', 'Nutrient Profile'));

  // 5. AA Paneli Sheet
  if (result.aminoAcids) {
    const aa = result.aminoAcids;
    const AA_XL = [
      ['lys', L('Lizin (Lys)', 'Lysine (Lys)')], ['met', L('Metiyonin (Met)', 'Methionine (Met)')], ['his', L('Histidin (His)', 'Histidine (His)')],
      ['arg', L('Arginin (Arg)', 'Arginine (Arg)')], ['thr', L('Treonin (Thr)', 'Threonine (Thr)')], ['ile', L('İzolösin (Ile)', 'Isoleucine (Ile)')],
      ['leu', L('Lösin (Leu)', 'Leucine (Leu)')], ['val', L('Valin (Val)', 'Valine (Val)')], ['phe', L('Fenilalanin (Phe)', 'Phenylalanine (Phe)')], ['trp', L('Triptofan (Trp)', 'Tryptophan (Trp)')],
    ];
    const aaTableRows = [];
    for (const [k, name] of AA_XL) {
      const st = aa.assessment?.[k];
      if (!st) continue;
      const sup = aa.supply?.[k] || {};
      aaTableRows.push([name, sup.total_g, st.required_g ?? '—', sup.pctMP, st.targetPctMP, statusLabel(st.status)]);
    }
    const fl = aa.assessment?.firstLimiting;
    const aaData = [
      [L('AMİNO ASİT DENGESİ', 'AMINO ACID BALANCE')],
      [],
      [L('Genel Skor', 'Overall Score'), aa.assessment?.overallScore, '/ 100'],
      [L('Lys : Met Oranı', 'Lys : Met Ratio'), aa.assessment?.ratio?.actual ?? '—', L(`Hedef ≥ ${aa.assessment?.ratio?.target || 2.7}`, `Target ≥ ${aa.assessment?.ratio?.target || 2.7}`)],
      fl ? [L('İlk sınırlayıcı AA', 'First-limiting AA'), (fl.aa || '').toUpperCase(), L(`%${fl.pctOfTarget} hedef`, `${fl.pctOfTarget}% of target`)] : [],
      [],
      ['AA', L('Tedarik (g/gün)', 'Supply (g/d)'), L('Gereksinim (g/gün)', 'Requirement (g/d)'), L('% MP', '% MP'), L('Hedef % MP', 'Target % MP'), L('Durum', 'Status')],
      ...aaTableRows,
    ];
    const wsAA = XLSX.utils.aoa_to_sheet(aaData);
    wsAA['!cols'] = [{ wch: 35 }, { wch: 22 }, { wch: 25 }, { wch: 15 }, { wch: 15 }, { wch: 15 }];
    XLSX.utils.book_append_sheet(wb, wsAA, L('AA Paneli', 'AA Panel'));
  }

  return wb;
}

function buildTmrWorkbook({ tmrResults, lang = 'tr' }: any) {
  const isEn = lang === 'en';
  const L = (tr: string, en: string) => (isEn ? en : tr);
  const tmrTotals: Record<string, { name: string; kg: number }> = {};
  (tmrResults || []).filter((r: any) => r.result && r.result.items).forEach((r: any) => {
    r.result.items.forEach((item: any) => {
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
  const titleRow = [L('Günlük Yükleme (TMR) İhtiyacı (PRO)', 'Daily Loading (TMR) Requirement (PRO)')];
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

function buildStockWorkbook({ stockData, lang = 'tr' }: any) {
  const isEn = lang === 'en';
  const wb = XLSX.utils.book_new();
  const title = isEn ? 'FEED STOCK TRACKING REPORT (PRO)' : 'YEM STOK TAKİBİ RAPORU (PRO)';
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

  (stockData || []).forEach((d: any) => {
    const stockText = d.stockQty ? `${d.stockQty} ${d.stockUnit}` : '-';
    const planText = d.planQty ? `${d.planQty} ${d.planUnit}` : '-';
    rows.push([d.feedName, d.dailyKg, stockText, planText, d.status]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 30 }, { wch: 20 }, { wch: 15 }, { wch: 15 }, { wch: 25 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Stok Takibi');
  return wb;
}

export default {
  async fetch(req: Request) {
    if (req.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }

    try {
      const payload = await req.json();
      const { type = 'ration', animal, result, tmrResults, stockData, lang = 'tr' } = payload;

      // Supabase Yetkilendirme Kontrolü
      const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
      const supabase = createClient(supabaseUrl, supabaseKey);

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
          error: "Excel ihracatı için lütfen giriş yapınız.",
          code: "AUTH_REQUIRED"
        }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      // PRO Lisans Doğrulaması (Sunucu Katmanı)
      const { data: isProRpc } = await supabase.rpc("is_user_pro", { p_uid: userId });
      if (!isProRpc) {
        return new Response(JSON.stringify({
          error: "Renkli & Zebra Excel ihracatı PRO lisansa özeldir. Lütfen PRO plana geçiniz.",
          code: "PRO_REQUIRED"
        }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      // Excel Workbook Oluşturma
      let wb: any;
      if (type === 'tmr') {
        wb = buildTmrWorkbook({ tmrResults, lang });
      } else if (type === 'stock') {
        wb = buildStockWorkbook({ stockData, lang });
      } else {
        wb = buildRationWorkbook({ animal, result, lang });
      }

      // Base64 XLSX çıktısı (Deno ve Supabase client ile %100 bozulmasız tam uyumlu)
      const base64 = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });

      return new Response(JSON.stringify({
        success: true,
        base64,
        filename: "rasyon_raporu.xlsx",
      }), {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      });
    } catch (err: any) {
      console.error("Excel ihracatı hatası:", err);
      return new Response(JSON.stringify({
        error: "Excel oluşturulurken bir hata oluştu: " + (err.message || String(err)),
        code: "EXCEL_GENERATION_FAILED"
      }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }
  }
};
