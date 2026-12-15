export const fmtCurrency = (n: number, currency = 'USD') => {
  const map: Record<string, string> = { USD: 'en-US', CNY: 'zh-CN', EUR: 'de-DE', JPY: 'ja-JP' };
  try {
    return new Intl.NumberFormat(map[currency] || 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `$${n.toFixed(2)}`;
  }
};

export const fmtNumber = (n: number) => {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(Math.round(n));
};

export const fmtPercent = (n: number, decimals = 1) => `${n.toFixed(decimals)}%`;

export const fmtWhole = (n: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);

export const fmtDelta = (n: number) => {
  const sign = n > 0 ? '+' : '';
  return `${sign}${n.toFixed(1)}%`;
};

export const clsx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(' ');
