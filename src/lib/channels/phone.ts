/** Normalize a phone number to E.164. US/CA numbers without a country code get +1. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^whatsapp:/i, "");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (trimmed.startsWith("+")) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return `+${digits}`;
}

export function maskPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  return e164.length > 4 ? `${e164.slice(0, -4).replace(/\d/g, "•")}${e164.slice(-4)}` : e164;
}
