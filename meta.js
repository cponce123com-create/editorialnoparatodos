export function descriptionText(text, max = 170) {
  const value = String(text || "")
    .replace(/\s+/gu, " ")
    .trim();
  if (value.length <= max) return value;
  // No publica una palabra cortada, incluso si la primera excede el máximo.
  const prefix = value.slice(0, max + 1);
  const end = prefix.search(/\s+\S*$/u);
  return end < 0 ? "" : prefix.slice(0, end).trim();
}
