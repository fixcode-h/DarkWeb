import { describe, expect, it } from 'vitest';
import { isCssResponse } from '../../src/shared/css-fetch';

const res = (type: string | null) => new Response('', { headers: type === null ? {} : { 'content-type': type } });

describe('isCssResponse', () => {
  it('只认样式表类型，接口返回的 JSON、HTML 不改写进页面', () => {
    expect(isCssResponse(res('text/css'))).toBe(true);
    expect(isCssResponse(res('text/css; charset=utf-8'))).toBe(true);
    expect(isCssResponse(res('TEXT/CSS'))).toBe(true);
    expect(isCssResponse(res('application/json'))).toBe(false);
    expect(isCssResponse(res('text/html'))).toBe(false);
    expect(isCssResponse(res('text/plain'))).toBe(false);
  });
});
