import { describe, expect, it } from 'vitest';
import {
  PROJECT_DOCS,
  extractMarkdownHeadings,
  parseInlineTokens,
  parseMarkdownBlocks,
} from '../../docs/projectDocsData';

const FORBIDDEN_EMOJI_OR_DINGBAT_RE = /[\u2600-\u27BF\u{1F000}-\u{1FAFF}]/u;
const FORBIDDEN_HTML_INJECTION_RE =
  /<\s*(script|iframe|object|embed|style)\b|on(error|load|click)\s*=|javascript\s*:/i;

describe('Wave 18 Project Documentation Dossier & Pure JSX Markdown Parser', () => {
  it('loads all 4 separate standalone markdown documents non-empty via Vite ?raw', () => {
    expect(PROJECT_DOCS).toHaveLength(4);
    expect(PROJECT_DOCS.map((d) => d.filename)).toEqual([
      'docs/01-project-overview.md',
      'docs/02-user-guide.md',
      'docs/03-tech-architecture.md',
      'docs/04-engineering-skills.md',
    ]);

    for (const doc of PROJECT_DOCS) {
      expect(doc.content.trim().length).toBeGreaterThan(1500);
      expect(doc.content.startsWith('# ')).toBe(true);
    }
  });

  it('contains zero Unicode emojis, dingbats, or unsafe HTML/JS injection tokens across all 4 docs', () => {
    for (const doc of PROJECT_DOCS) {
      expect(doc.content).not.toMatch(FORBIDDEN_EMOJI_OR_DINGBAT_RE);
      expect(doc.content).not.toMatch(FORBIDDEN_HTML_INJECTION_RE);
      expect(doc.tabVi).not.toMatch(FORBIDDEN_EMOJI_OR_DINGBAT_RE);
      expect(doc.tabEn).not.toMatch(FORBIDDEN_EMOJI_OR_DINGBAT_RE);
    }
  });

  it('grounds all 4 docs in verified atelier-canvas architecture, Living Atelier & .NET 10 artifacts', () => {
    const [overview, guide, arch, skills] = PROJECT_DOCS;

    // 01 Project Overview
    expect(overview.content).toContain('Living Atelier');
    expect(overview.content).toContain('Sketch Pass');
    expect(overview.content).toContain('Shader Paint');
    expect(overview.content).toContain('Light Sculpt');
    expect(overview.content).toContain('Gallery Sign');
    expect(overview.content).toContain('144');

    // 02 User Guide
    expect(guide.content).toContain('Optical Wipe');
    expect(guide.content).toContain('2.5D Explode');
    expect(guide.content).toContain('Auto-Cycle');
    expect(guide.content).toContain('Ctrl + K');

    // 03 Tech Architecture
    expect(arch.content).toContain('19.1.0');
    expect(arch.content).toContain('6.3.3');
    expect(arch.content).toContain('.NET 10');
    expect(arch.content).toContain('0 PointLights');
    expect(arch.content).toContain('SwiftShader');
    expect(arch.content).toContain("script-src 'self'");
    expect(arch.content).toContain('tvt:pause-bg-webgl');

    // 04 Engineering Skills
    expect(skills.content).toContain('LwwElementSetCrdt');
    expect(skills.content).toContain('Gauss-Legendre');
    expect(skills.content).toContain('golden_vectors.json');
    expect(skills.content).toContain('APCA');
  });

  it('parses headings, tables, fenced code blocks, lists and blockquotes cleanly for every doc', () => {
    for (const doc of PROJECT_DOCS) {
      const { blocks, headings } = parseMarkdownBlocks(doc.content);
      const h2Count = headings.filter((h) => h.level === 2).length;
      expect(h2Count).toBeGreaterThanOrEqual(4);
      expect(blocks.some((b) => b.type === 'table')).toBe(true);
      expect(blocks.some((b) => b.type === 'blockquote')).toBe(true);
      expect(extractMarkdownHeadings(doc.content).length).toBe(headings.length);
    }

    const archParsed = parseMarkdownBlocks(PROJECT_DOCS[2].content);
    expect(archParsed.blocks.some((b) => b.type === 'code')).toBe(true);
  });

  it('tokenizes inline code, bold, italic, and blocks non-http(s) links safely', () => {
    const safeTokens = parseInlineTokens(
      'Use **React 19** with `createPortal` and *pure JSX* at [GitHub](https://github.com/tvt987).',
    );
    expect(safeTokens.some((t) => t.type === 'strong' && t.value === 'React 19')).toBe(true);
    expect(safeTokens.some((t) => t.type === 'code' && t.value === 'createPortal')).toBe(true);
    expect(safeTokens.some((t) => t.type === 'em' && t.value === 'pure JSX')).toBe(true);
    expect(
      safeTokens.some((t) => t.type === 'link' && t.href === 'https://github.com/tvt987'),
    ).toBe(true);

    const blockedTokens = parseInlineTokens('Ignore [bad](javascript:alert(1)) link.');
    expect(blockedTokens.some((t) => t.type === 'link')).toBe(false);
    expect(blockedTokens.some((t) => t.type === 'text' && t.value === 'bad')).toBe(true);
  });
});
