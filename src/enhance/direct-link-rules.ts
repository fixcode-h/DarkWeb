/**
 * 外链直达：各网站“即将离开本站”中转页的地址格式。目标网址都明文放在查询参数里，取出来直接跳过去。
 * 目标加密的中转页（思否、百度贴吧）没法还原，不在列表里。
 * manifest 里 direct-link.js 的 matches 要和这里的主机名保持一致（test/unit/enhance.test.ts 会核对）。
 */
export interface JumpRule {
  host: string;
  /** 路径前缀；空串表示任意路径 */
  path: string;
  /** 放目标网址的参数名，按顺序取第一个有值的 */
  params: string[];
}

export const JUMP_RULES: JumpRule[] = [
  { host: 'link.zhihu.com', path: '/', params: ['target'] },
  { host: 'link.csdn.net', path: '/', params: ['target'] },
  { host: 'link.juejin.cn', path: '/', params: ['target'] },
  { host: 'www.jianshu.com', path: '/go-wild', params: ['url'] },
  { host: 'weibo.cn', path: '/sinaurl', params: ['u', 'toasturl', 'url'] },
  { host: 'gitee.com', path: '/link', params: ['target'] },
  { host: 'sspai.com', path: '/link', params: ['target'] },
  { host: 'www.oschina.net', path: '/action/GoToLink', params: ['url'] },
  { host: 'c.pc.qq.com', path: '/', params: ['pfurl', 'url'] },
  { host: 'docs.qq.com', path: '/scenario/link.html', params: ['url'] },
  { host: 'www.yuque.com', path: '/r/goto', params: ['url'] },
  { host: 'leetcode.cn', path: '/link', params: ['target'] },
  { host: 'www.infoq.cn', path: '/link', params: ['target'] },
  { host: 'www.douban.com', path: '/link2', params: ['url'] },
  { host: 'afdian.com', path: '/link', params: ['target'] },
  { host: 'www.kdocs.cn', path: '/office/link', params: ['target'] },
  { host: 'hd.nowcoder.com', path: '/link.html', params: ['target'] },
  { host: 'developers.weixin.qq.com', path: '/community/middlepage/href', params: ['href'] },
  { host: 'steamcommunity.com', path: '/linkfilter', params: ['u', 'url'] },
  { host: 'www.youtube.com', path: '/redirect', params: ['q'] },
];

/** 中转页地址 -> 目标网址；不是中转页、或目标不是 http(s) 时返回 null */
export function resolveJump(href: string): string | null {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  const rule = JUMP_RULES.find((r) => r.host === u.hostname && u.pathname.startsWith(r.path));
  if (!rule) return null;
  for (const p of rule.params) {
    let v = u.searchParams.get(p);
    if (!v) continue;
    // 少数网站把目标再编码了一层
    if (/^https?%3A/i.test(v)) {
      try {
        v = decodeURIComponent(v);
      } catch {
        return null;
      }
    }
    if (!/^https?:\/\//i.test(v)) return null;
    try {
      return new URL(v).href;
    } catch {
      return null;
    }
  }
  return null;
}
