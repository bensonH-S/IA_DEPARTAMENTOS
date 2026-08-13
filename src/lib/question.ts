/** Garante ponto de interrogação no fim do enunciado da pergunta. */
export function asQuestion(label: string): string {
  const t = String(label || '').trim()
  if (!t) return t
  if (/[?？]$/.test(t)) return t
  const cleaned = t.replace(/[.!…]+$/u, '').trim()
  return cleaned ? `${cleaned}?` : t
}
