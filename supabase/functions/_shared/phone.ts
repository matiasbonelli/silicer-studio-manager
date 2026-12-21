// Chatwoot exige E.164 estricto ("+549..." para celulares argentinos) para crear un contacto
// nuevo. En los formularios la gente escribe el número de cualquier manera: con espacios, con
// o sin código de país, y muchas veces con el "0" del código de área y el "15" del celular
// (ej. "0358 15 412-3456"), que en el formato internacional no van.
export function normalizePhone(phone: string): string {
  const raw = phone.trim()
  let digits = raw.replace(/\D/g, '')
  // Número de otro país escrito con "+": se respeta.
  if (raw.startsWith('+') && !digits.startsWith('54')) return `+${digits}`
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('54')) digits = digits.slice(2)
  if (digits.startsWith('9')) digits = digits.slice(1)
  if (digits.startsWith('0')) digits = digits.slice(1)
  // Código de área + número son 10 dígitos; si hay 12, sobra el "15" que sigue al área.
  if (digits.length === 12) {
    const largosDeArea = digits.startsWith('11') ? [2] : [3, 4]
    const area = largosDeArea.find((n) => digits.slice(n, n + 2) === '15')
    if (area) digits = digits.slice(0, area) + digits.slice(area + 2)
  }
  return `+549${digits}`
}
