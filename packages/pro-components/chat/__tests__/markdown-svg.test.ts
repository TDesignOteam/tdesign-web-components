// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';

describe('Chat Markdown SVG layout', () => {
  beforeAll(() => {
    // jsdom 只验证选择器作用范围和样式声明，不计算实际滚动距离。
    const source = readFileSync(resolve(__dirname, '../chat-message/style/chat-content.less'), 'utf8');
    const style = document.createElement('style');
    style.textContent = source.match(/\.cherry-markdown[^{]*md_svg[^{]*\{[^}]*\}/)?.[0] ?? '';
    document.head.append(style);
    return () => style.remove();
  });

  test.each(['200%', '3000'])('keeps a %s SVG scrollable inside its own block', (width) => {
    document.body.innerHTML = `<section class="cherry-markdown">
      <div data-sign="block"><svg part="md_svg" width="${width}"></svg></div>
    </section>`;
    const block = document.querySelector('div')!;
    expect(getComputedStyle(block).maxWidth).toBe('100%');
    expect(getComputedStyle(block).overflowX).toBe('auto');
    expect(getComputedStyle(block.firstElementChild!).overflowX).not.toBe('auto');
  });

  test('leaves inline icons, mixed blocks and non-Markdown SVGs alone', () => {
    document.body.innerHTML = `<section class="cherry-markdown">
      <p data-sign="inline">前文 <svg part="md_svg"></svg> 后文</p>
      <div data-sign="mixed"><span>文字</span><svg part="md_svg"></svg></div>
      <div data-sign="plugin"><svg></svg></div>
    </section>
    <div data-sign="outside"><svg part="md_svg"></svg></div>`;
    document.querySelectorAll('[data-sign]').forEach((node) => {
      expect(getComputedStyle(node).overflowX).not.toBe('auto');
    });
  });
});
