/** URL phát file nghe/ghi — hỗ trợ path tương đối Next và URL đầy đủ WordPress. */
export function entranceMediaSrc(stored: string): string {
  if (!stored) return "";
  if (/^https?:\/\//i.test(stored)) return stored;
  if (typeof window === "undefined") return stored;
  const cfg = (window as Window & { HP_CENTER_CONFIG?: { uploadsOrigin?: string } }).HP_CENTER_CONFIG;
  const prefix = cfg?.uploadsOrigin?.replace(/\/$/u, "") ?? "";
  return stored.startsWith("/") && prefix ? `${prefix}${stored}` : stored;
}