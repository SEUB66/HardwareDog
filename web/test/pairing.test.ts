import { describe, expect, it } from 'vitest';
import { PAIR_KEY, onThisMachine, takePairing } from '../src/core/dogd';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('a phone paired with the dogd that served it (core/dogd.ts)', () => {
  it('takes the token from the link, keeps it, and clears the address bar', () => {
    const store = memory();
    let shown = '';
    const t = takePairing({ hash: '#pair=0123456789abcdef0123456789abcdef', pathname: '/', search: '' }, store, (u) => (shown = u));
    expect(t).toBe('0123456789abcdef0123456789abcdef');
    expect(store.m.get(PAIR_KEY)).toBe(t);
    // the address left on screen carries no token
    expect(shown).toBe('/');
  });

  it('opened again later: the token kept for this address', () => {
    const store = memory();
    store.setItem(PAIR_KEY, 'aaaaaaaaaaaaaaaa');
    let replaced = false;
    expect(takePairing({ hash: '', pathname: '/diagnostic.html', search: '' }, store, () => (replaced = true))).toBe('aaaaaaaaaaaaaaaa');
    expect(replaced).toBe(false);
  });

  it('a new code replaces the old one (dogd restarted)', () => {
    const store = memory();
    store.setItem(PAIR_KEY, 'aaaaaaaaaaaaaaaa');
    expect(takePairing({ hash: '#pair=bbbbbbbbbbbbbbbb', pathname: '/', search: '' }, store, () => {})).toBe('bbbbbbbbbbbbbbbb');
    expect(store.m.get(PAIR_KEY)).toBe('bbbbbbbbbbbbbbbb');
  });

  it('refuses what is not a token, and works without storage (a private window)', () => {
    expect(takePairing({ hash: '#pair=<script>', pathname: '/', search: '' }, memory(), () => {})).toBeNull();
    expect(takePairing({ hash: '#pair=00ff', pathname: '/', search: '' }, memory(), () => {})).toBeNull();
    const refusing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(takePairing({ hash: '#pair=0123456789abcdef', pathname: '/', search: '' }, refusing, () => {})).toBe('0123456789abcdef');
    expect(takePairing({ hash: '', pathname: '/', search: '' }, refusing, () => {})).toBeNull();
  });

  it('tells this machine from another one on the network', () => {
    expect(onThisMachine('127.0.0.1:4782')).toBe(true);
    expect(onThisMachine('localhost:4782')).toBe(true);
    expect(onThisMachine('[::1]:4782')).toBe(true);
    expect(onThisMachine('192.168.1.20:4782')).toBe(false);
    expect(onThisMachine('127.0.0.1.evil.example')).toBe(false);
  });
});
