import { describe, it, expect } from 'vitest';
import { normalizePhone } from '../../supabase/functions/_shared/phone';

describe('normalizePhone', () => {
  it.each([
    '3584123456',
    '358 412-3456',
    '0358 4123456',
    '0358 15 4123456',
    '358154123456',
    '+54 358 412 3456',
    '+54 9 358 412 3456',
    '5493584123456',
    '54 0358 15 4123456',
  ])('%s', entrada => {
    expect(normalizePhone(entrada)).toBe('+5493584123456');
  });

  it('códigos de área de 2 y 4 dígitos con 15', () => {
    expect(normalizePhone('011 15 2345-6789')).toBe('+5491123456789');
    expect(normalizePhone('03576 15 412345')).toBe('+5493576412345');
  });

  it('respeta un número de otro país', () => {
    expect(normalizePhone('+598 99 123 456')).toBe('+59899123456');
  });
});
