// Compact engagement counts: 999 → "999", 1234 → "1.2k", 15300 → "15k", 2_400_000 → "2.4M"
export default function formatCount(value) {
  const n = Number(value) || 0;
  if (n < 1000) return String(Math.max(0, n));
  const fmt = (num, suffix) => {
    const rounded = num >= 10 ? Math.floor(num) : Math.floor(num * 10) / 10;
    return `${rounded}${suffix}`;
  };
  if (n < 1_000_000) return fmt(n / 1000, "k");
  return fmt(n / 1_000_000, "M");
}
