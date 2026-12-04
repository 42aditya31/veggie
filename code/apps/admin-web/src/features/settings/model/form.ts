import {
  UpdateSettingsRequest,
  type InvoiceSeriesKey,
  type SettingsResponse,
} from '@vp/admin-contracts';
import { formatRupeesPlain } from '@vp/domain';

/** The Owner's editable settings, as typed (03 C.17). Ruling: controlled form, contract copy. */
export interface SettingsForm {
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  gstin: string;
  upiId: string;
  /** Rupees. */
  editLimit: string;
}

export function formFromSettings(s: SettingsResponse): SettingsForm {
  return {
    shopName: s.shopName,
    shopPhone: s.shopPhone,
    shopAddress: s.shopAddress,
    gstin: s.gstin ?? '',
    upiId: s.upiId,
    editLimit: formatRupeesPlain(s.editLimitPaise),
  };
}

/** Rupees → paise; null when not a whole-paise number (the contract then reports it). */
function limitPaise(text: string): number | null {
  if (!/^\d{1,9}(\.\d{0,2})?$/.test(text.trim())) return null;
  return Math.round(Number(text.trim()) * 100);
}

/**
 * #88 body: only the changed fields (03 C.17). The GSTIN belongs to this form only while the shop
 * is already on Regular GST; switching GST mode is its own immediate action.
 */
export function toUpdateRequest(form: SettingsForm, s: SettingsResponse): UpdateSettingsRequest {
  const body: UpdateSettingsRequest = {};
  if (form.shopName.trim() !== s.shopName) body.shopName = form.shopName.trim();
  if (form.shopPhone.trim() !== s.shopPhone) body.shopPhone = form.shopPhone.trim();
  if (form.shopAddress.trim() !== s.shopAddress) body.shopAddress = form.shopAddress.trim();
  if (s.gstMode === 'regular' && form.gstin.trim().toUpperCase() !== (s.gstin ?? '')) {
    body.gstin = form.gstin.trim().toUpperCase();
  }
  if (form.upiId.trim() !== s.upiId) body.upiId = form.upiId.trim();
  const limit = limitPaise(form.editLimit);
  if (limit !== s.editLimitPaise) body.editLimitPaise = limit ?? -1;
  return body;
}

/** The first failing rule, in the contract's (server) copy (03 C.17). */
export function validateSettings(form: SettingsForm, s: SettingsResponse): string | null {
  const parsed = UpdateSettingsRequest.safeParse(toUpdateRequest(form, s));
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? null);
}

export const isDirty = (form: SettingsForm, s: SettingsResponse): boolean =>
  Object.keys(toUpdateRequest(form, s)).length > 0;

const SERIES: Record<InvoiceSeriesKey, string> = {
  'VP-C': 'Counter bills',
  'VP-R': 'Credit notes',
  'VP-P': 'Udhaar receipts',
};

export const seriesLabel = (key: InvoiceSeriesKey): string => SERIES[key];

/** The receipt preview's area line: the last line of the address. */
export function areaLine(address: string): string {
  const lines = address
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');
  return lines.at(-1) ?? '';
}

const PATH_FIELD: Record<string, keyof SettingsForm> = {
  shopName: 'shopName',
  shopPhone: 'shopPhone',
  shopAddress: 'shopAddress',
  gstin: 'gstin',
  upiId: 'upiId',
  editLimitPaise: 'editLimit',
};

/** The first failing rule with the field it belongs to (aria-invalid on that field, B.9). */
export function settingsIssue(
  form: SettingsForm,
  s: SettingsResponse,
): { field: keyof SettingsForm | null; message: string } | null {
  const parsed = UpdateSettingsRequest.safeParse(toUpdateRequest(form, s));
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  if (issue === undefined) return null;
  return { field: PATH_FIELD[String(issue.path[0])] ?? null, message: issue.message };
}

/**
 * A newer version arrived (own GST switch, another device): fields the user has not touched take
 * the new values; touched fields keep what was typed (03 C.18.1 — never replaced under the user).
 */
export function rebaseForm(
  form: SettingsForm,
  oldBase: SettingsResponse,
  next: SettingsResponse,
): SettingsForm {
  const before = formFromSettings(oldBase);
  const after = formFromSettings(next);
  const merged = { ...after };
  for (const key of Object.values(PATH_FIELD)) {
    if (form[key] !== before[key]) merged[key] = form[key];
  }
  return merged;
}
