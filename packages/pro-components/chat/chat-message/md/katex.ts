import type CherryStream from 'cherry-markdown/dist/cherry-markdown.stream.esm.js';

type CherryOptions = ConstructorParameters<typeof CherryStream>[0];
type Syntax = NonNullable<CherryOptions['engine']>['syntax'];

// IIFE 的资源相对入口脚本发布，异步加载时 document.currentScript 已不可用。
const scriptSrc = (document.currentScript as HTMLScriptElement | null)?.src;
let styles: Promise<string> | undefined;

async function loadStyles() {
  const { default: resource } = await import('katex/dist/katex.min.css');
  let css: string;
  if (typeof resource === 'string') {
    css = resource;
  } else {
    const response = await fetch(new URL(resource.href, scriptSrc || document.baseURI));
    if (!response.ok) throw new Error(response.statusText);
    css = await response.text();
  }

  // 部分浏览器无法使用 Shadow DOM 内的 @font-face，字体只需在文档中注册一次。
  const fontFace = /@font-face\s*\{[^}]+\}/g;
  if (!document.head.querySelector('style[data-td-katex-fonts]')) {
    const fonts = document.createElement('style');
    fonts.dataset.tdKatexFonts = '';
    fonts.textContent = css.match(fontFace)?.join('') || '';
    document.head.appendChild(fonts);
  }
  return css.replace(fontFace, '');
}

function getKatexStyles() {
  styles ??= loadStyles().catch((error) => {
    styles = undefined;
    throw error;
  });
  return styles;
}

export async function applyKatexStyles(container: HTMLElement, syntax?: Syntax) {
  const { mathBlock, inlineMath } = syntax || {};
  const blockEnabled = mathBlock && mathBlock.engine === 'katex';
  if (!blockEnabled && !(inlineMath && inlineMath.engine === 'katex')) return;

  const root = container.getRootNode() as ShadowRoot;
  if (mathBlock && mathBlock.css) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = mathBlock.css;
    link.onload = () => container.classList.add('katex-ready');
    root.appendChild(link);
    return;
  }

  try {
    const css = await getKatexStyles();
    const style = document.createElement('style');
    style.textContent = css;
    root.appendChild(style);
    container.classList.add('katex-ready');
  } catch {
    // 样式加载失败时保留 MathML 渲染。
  }
}
