/**
 * Geçmiş rasyonlar için doğrudan PDF ve Excel dışa aktarma yardımcıları
 */

import { showToast } from '../../utils.js';
import { t } from '../../i18n.js';

export async function exportHistoryRationPDF(ration) {
  if (!ration || !ration.result) {
    showToast(t('history.no_detail') || 'Geçersiz rasyon verisi.', 'error');
    return;
  }

  // PDF İhracatı PRO Lisans Kilidi
  const { isUserPro, triggerProModal, getQuotaMessage } = await import('../../../core/licenseManager.js');
  if (!isUserPro()) {
    triggerProModal({
      feature: 'pdf',
      title: t('pro.pdf_title'),
      message: getQuotaMessage('reports'),
    });
    return;
  }

  try {
    showToast(t('history.pdf_prep') || 'PDF hazırlanıyor...', 'info', 2000);
    const { downloadRationPDF } = await import('../../../reports/pdfExport.js');
    const safeName = (ration.name || 'Rasyon').replace(/[/\\?%*:|"<>]/g, '_');
    const filename = `${safeName}_${new Date().toISOString().slice(0, 10)}.pdf`;
    await downloadRationPDF({
      animal: ration.animal || {},
      result: ration.result,
      filename,
    });
    showToast(t('history.pdf_done') || 'PDF rapor indirildi.', 'success');
  } catch (err) {
    console.error('PDF hatası:', err);
    showToast((t('history.pdf_err') || 'PDF oluşturma hatası: ') + err.message, 'error');
  }
}

export async function exportHistoryRationExcel(ration) {
  if (!ration || !ration.result) {
    showToast(t('history.no_detail') || 'Geçersiz rasyon verisi.', 'error');
    return;
  }

  // FAZ 24: Excel İhracatı PRO Lisans Kilidi
  const { isUserPro, triggerProModal, getQuotaMessage } = await import('../../../core/licenseManager.js');
  if (!isUserPro()) {
    triggerProModal({
      feature: 'excel',
      title: t('pro.excel_title'),
      message: getQuotaMessage('reports'),
    });
    return;
  }

  try {
    showToast(t('history.excel_prep') || 'Excel hazırlanıyor...', 'info', 1500);
    const { downloadRationExcel } = await import('../../../reports/excelExport.js');
    const safeName = (ration.name || 'Rasyon').replace(/[/\\?%*:|"<>]/g, '_');
    const filename = `${safeName}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    await downloadRationExcel({
      animal: ration.animal || {},
      result: ration.result,
      filename,
    });
    showToast(t('history.excel_done') || 'Excel rapor indirildi.', 'success');
  } catch (err) {
    console.error('Excel hatası:', err);
    showToast((t('history.excel_err') || 'Excel oluşturma hatası: ') + err.message, 'error');
  }
}
