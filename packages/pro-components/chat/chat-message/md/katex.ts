import type CherryStream from 'cherry-markdown/dist/cherry-markdown.stream.esm.js';

type CherryOptions = ConstructorParameters<typeof CherryStream>[0];
type Syntax = NonNullable<CherryOptions['engine']>['syntax'];

export function applyKatexStyles(container: HTMLElement, syntax?: Syntax) {
  const { mathBlock, inlineMath } = syntax || {};
  if (!mathBlock || !mathBlock.css) return;
  if (mathBlock.engine !== 'katex' && !(inlineMath && inlineMath.engine === 'katex')) return;

  // 页面样式无法穿透 Shadow DOM。加载成功前保留 MathML，避免公式重复显示。
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = mathBlock.css;
  link.onload = () => container.classList.add('katex-ready');
  container.getRootNode().appendChild(link);
}
