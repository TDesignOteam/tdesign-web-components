// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';

import { applyKatexStyles } from '../chat-message/md/katex';

vi.mock('katex/dist/katex.min.css', () => ({
  default: '@font-face{font-family:KaTeX_Main}.katex-display{display:block}',
}));

function createContainer() {
  const root = document.createElement('div').attachShadow({ mode: 'open' });
  return root.appendChild(document.createElement('div'));
}

test('leaves default and MathJax previews unchanged', async () => {
  const container = createContainer();
  await applyKatexStyles(container);
  await applyKatexStyles(container, { mathBlock: false, inlineMath: { engine: 'MathJax' } });
  expect(container.parentNode.querySelector('style,link')).toBeNull();
  expect(container.classList.contains('katex-ready')).toBe(false);
});

test('applies custom CSS only once the stylesheet loads', async () => {
  const container = createContainer();
  await applyKatexStyles(container, { mathBlock: { engine: 'katex', css: '/custom.css' } });
  const link = container.parentNode.querySelector('link');
  expect(link.getAttribute('href')).toBe('/custom.css');
  expect(container.classList.contains('katex-ready')).toBe(false);
  link.dispatchEvent(new Event('load'));
  expect(container.classList.contains('katex-ready')).toBe(true);
});

test('shares fonts across previews and scopes layout to each shadow root', async () => {
  const block = createContainer();
  const inline = createContainer();
  await Promise.all([
    applyKatexStyles(block, { mathBlock: { engine: 'katex' } }),
    applyKatexStyles(inline, { inlineMath: { engine: 'katex' } }),
  ]);
  for (const container of [block, inline]) {
    expect(container.parentNode.querySelector('style').textContent).toBe('.katex-display{display:block}');
    expect(container.classList.contains('katex-ready')).toBe(true);
  }
  const fonts = document.head.querySelectorAll('style[data-td-katex-fonts]');
  expect(fonts).toHaveLength(1);
  expect(fonts[0].textContent).toBe('@font-face{font-family:KaTeX_Main}');
  fonts[0].remove();
});
