// @vitest-environment jsdom
import { expect, test } from 'vitest';

import { applyKatexStyles } from '../chat-message/md/katex';

function createContainer() {
  const root = document.createElement('div').attachShadow({ mode: 'open' });
  return root.appendChild(document.createElement('div'));
}

test('skips styles without a CSS URL or a KaTeX engine', () => {
  const container = createContainer();
  applyKatexStyles(container);
  applyKatexStyles(container, { mathBlock: { engine: 'katex' } });
  applyKatexStyles(container, { mathBlock: { engine: 'MathJax', css: '/custom.css' } });
  expect(container.parentNode.querySelector('style,link')).toBeNull();
  expect(container.classList.contains('katex-ready')).toBe(false);
});

test('applies custom CSS only once the stylesheet loads', () => {
  const container = createContainer();
  applyKatexStyles(container, { mathBlock: { engine: 'katex', css: '/custom.css' } });
  const link = container.parentNode.querySelector('link');
  expect(link.getAttribute('href')).toBe('/custom.css');
  expect(container.classList.contains('katex-ready')).toBe(false);
  link.dispatchEvent(new Event('load'));
  expect(container.classList.contains('katex-ready')).toBe(true);
});
