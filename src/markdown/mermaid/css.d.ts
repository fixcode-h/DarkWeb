/** 构建时 .css 按文本打包（scripts/build.mjs 的 loader），拼进页面的 <style> */
declare module '*.css' {
  const text: string;
  export default text;
}
/** KaTeX 的字体：构建时（scripts/build.mjs 的 katex-fonts 插件）把 woff2 按 base64 打包，键是不带扩展名的文件名 */
declare module 'katex-fonts' {
  const fonts: Record<string, string>;
  export default fonts;
}
