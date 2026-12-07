import { describe, expect, it } from 'vitest';
import {
  getInfinitePayUrl,
  validateInfinitePayUrl,
} from './infinitePay.js';

describe('InfinitePay URL validation', () => {
  it('accepts HTTPS links on the official InfinitePay domain', () => {
    expect(getInfinitePayUrl('https://infinitepay.io/checkout/abc'))
      .toBe('https://infinitepay.io/checkout/abc');
  });

  it('accepts official subdomains', () => {
    expect(getInfinitePayUrl('https://loja.infinitepay.io/produto/abc'))
      .toBe('https://loja.infinitepay.io/produto/abc');
  });

  it('rejects non-HTTPS links', () => {
    expect(getInfinitePayUrl('http://infinitepay.io/checkout/abc')).toBe('');
  });

  it('rejects lookalike domains', () => {
    expect(getInfinitePayUrl('https://infinitepay.io.evil.example/checkout')).toBe('');
  });

  it('rejects credentials embedded in a URL', () => {
    expect(getInfinitePayUrl('https://user:pass@infinitepay.io/checkout')).toBe('');
  });

  it('allows an empty optional link to clear checkout', () => {
    expect(validateInfinitePayUrl('')).toEqual({ valid: true, value: '' });
  });

  it('returns a validation message for an untrusted URL', () => {
    const result = validateInfinitePayUrl('https://example.com/pay');

    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/InfinitePay/);
  });
});
