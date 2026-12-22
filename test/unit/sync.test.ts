import { describe, expect, it } from 'vitest';
import { keepSecrets, splitChunks, stripSecrets } from '../../src/sync/sync';

describe('跨设备同步', () => {
  it('上传时去掉翻译密钥，下载时保留本机的密钥', () => {
    const local = { engine: 'llm', deeplKey: 'dk-local', llm: { baseUrl: 'https://a', apiKey: 'sk-xxxx', model: 'm' } };
    const up = stripSecrets('translate', local) as Record<string, unknown>;
    expect(up.deeplKey).toBeUndefined();
    expect((up.llm as Record<string, unknown>).apiKey).toBeUndefined();
    expect(local.llm.apiKey).toBe('sk-xxxx');
    const remote = { engine: 'google', llm: { baseUrl: 'https://b', model: 'n' } };
    const merged = keepSecrets('translate', remote, local) as Record<string, unknown>;
    expect(merged.engine).toBe('google');
    expect(merged.deeplKey).toBe('dk-local');
    expect(merged.llm).toEqual({ baseUrl: 'https://b', model: 'n', apiKey: 'sk-xxxx' });
    expect(stripSecrets('settings', { a: 1 })).toEqual({ a: 1 });
  });
  it('切块后拼回原文', () => {
    const text = 'x'.repeat(15000) + '中文';
    const parts = splitChunks(text);
    expect(parts.length).toBe(3);
    expect(parts.every((p) => p.length <= 7000)).toBe(true);
    expect(parts.join('')).toBe(text);
  });
});
