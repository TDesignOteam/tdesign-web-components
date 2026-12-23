// @vitest-environment jsdom
import CherryStream from 'cherry-markdown/dist/cherry-markdown.stream.esm.js';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { AddPartHook } from '../chat-message/md/utils';

describe('Chat Markdown SVG rendering', () => {
  let md: CherryStream;
  let host: HTMLElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    md = new CherryStream({
      el: host,
      engine: {
        global: { flowSessionContext: true },
        customSyntax: { AddPart: { syntaxClass: AddPartHook, before: 'frontMatter' } },
      },
    });
  });

  afterEach(() => {
    md.destroy();
    host.remove();
  });

  test('renders inline SVG with the surrounding text and Chat parts', () => {
    md.setMarkdown('前文 <svg width="20" height="20"><circle cx="10" cy="10" r="8"/></svg> 后文');
    const svg = host.querySelector('svg[part="md_svg"]');
    expect(svg?.querySelector('circle[part="md_circle"]')?.getAttribute('r')).toBe('8');
    expect(svg?.previousSibling?.textContent?.trim()).toBe('前文');
    expect(svg?.nextSibling?.textContent?.trim()).toBe('后文');
  });

  test('renders completed shapes before the closing tag and keeps them after completion', () => {
    const first = '<svg width="1500" height="30"><rect width="1500" height="30"/>';
    const second = first + '<circle cx="10" cy="10" r="5"/>';
    md.setMarkdown(first);
    expect(host.querySelector('svg[part="md_svg"] > rect')?.getAttribute('width')).toBe('1500');
    for (const frame of [second, second + '</svg>']) {
      md.setMarkdown(frame);
      expect(host.querySelectorAll('svg[part="md_svg"]')).toHaveLength(1);
      expect(host.querySelectorAll('svg[part="md_svg"] > rect + circle')).toHaveLength(1);
      expect(md.getMarkdown()).toBe(frame);
    }
  });

  test('keeps fenced SVG as code while streaming', () => {
    const source = '<svg width="20"><rect width="20" height="20"/></svg>';
    for (const end of ['', '\n```']) {
      md.setMarkdown('```html\n' + source + end);
      expect(host.querySelector('pre code')?.textContent).toContain(source);
      expect(host.querySelector('svg[part="md_svg"]')).toBeNull();
    }
  });
});
