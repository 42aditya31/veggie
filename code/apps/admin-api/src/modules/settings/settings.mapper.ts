import { GstMode, InvoiceSeriesKey, type SettingsResponse } from '@vp/admin-contracts';
import { formatSeriesCode } from '@vp/domain';

import { versionOf } from '@/shared/version';

import type { InvoiceSeriesRow, SettingsRow } from './settings.repository';

/** Invoice numbers have 6 digits, credit notes included (04 #87, fixing B14). */
const INVOICE_NUMBER_DIGITS = 6;

/**
 * The settings response (04 #87). Each invoice series shows the number it will issue next in the
 * current financial year: 1 while the year has no row yet.
 */
export function toSettingsResponse(
  row: SettingsRow,
  series: readonly InvoiceSeriesRow[],
  fyCode: string,
): SettingsResponse {
  const nextValues = new Map(series.map((s) => [s.series_key, s.next_value]));
  return {
    shopName: row.shop_name,
    shopPhone: row.shop_phone,
    shopAddress: row.shop_address,
    gstMode: GstMode.parse(row.gst_mode),
    gstin: row.gstin,
    upiId: row.upi_id,
    editLimitPaise: row.edit_limit_paise,
    ownerApprovalPinSet: true,
    numberSeries: InvoiceSeriesKey.options.map((key) => ({
      key,
      fyCode,
      nextCode: formatSeriesCode(key, fyCode, nextValues.get(key) ?? 1, INVOICE_NUMBER_DIGITS),
    })),
    version: versionOf(row.updated_at),
  };
}
