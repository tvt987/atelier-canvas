import overviewDoc from '../../docs/01-project-overview.md?raw';
import userGuideDoc from '../../docs/02-user-guide.md?raw';
import techArchitectureDoc from '../../docs/03-tech-architecture.md?raw';
import engineeringSkillsDoc from '../../docs/04-engineering-skills.md?raw';

export interface ProjectDocEntry {
  readonly id: 'overview' | 'user-guide' | 'tech-architecture' | 'engineering-skills';
  readonly index: 0 | 1 | 2 | 3;
  readonly code: '01' | '02' | '03' | '04';
  readonly filename: string;
  readonly tabVi: string;
  readonly tabEn: string;
  readonly titleVi: string;
  readonly titleEn: string;
  readonly summaryVi: string;
  readonly summaryEn: string;
  readonly content: string;
}

function stripLeadingBom(raw: string): string {
  return raw.replace(/^\uFEFF/, '');
}

export const PROJECT_DOCS: readonly ProjectDocEntry[] = [
  {
    id: 'overview',
    index: 0,
    code: '01',
    filename: 'docs/01-project-overview.md',
    tabVi: 'Tổng Quan',
    tabEn: 'Overview',
    titleVi: 'Tổng Quan Dự Án',
    titleEn: 'Project Overview',
    summaryVi: 'Bài toán thực tế, mục tiêu hệ thống, Living Atelier & ROI',
    summaryEn: 'Domain problem, system goals, Living Atelier actors & ROI',
    content: stripLeadingBom(overviewDoc),
  },
  {
    id: 'user-guide',
    index: 1,
    code: '02',
    filename: 'docs/02-user-guide.md',
    tabVi: 'Hướng Dẫn',
    tabEn: 'User Guide',
    titleVi: 'Hướng Dẫn Sử Dụng',
    titleEn: 'Interactive User Guide',
    summaryVi: 'Điều khiển WebGL2, 4 pha Living Atelier, 2.5D Z-Stack & phím tắt',
    summaryEn: 'WebGL2 stage, 4 Living Atelier phases, 2.5D Z-Stack & shortcuts',
    content: stripLeadingBom(userGuideDoc),
  },
  {
    id: 'tech-architecture',
    index: 2,
    code: '03',
    filename: 'docs/03-tech-architecture.md',
    tabVi: 'Công Nghệ',
    tabEn: 'Tech & Arch',
    titleVi: 'Công Nghệ & Kiến Trúc',
    titleEn: 'Tech Stack & Architecture',
    summaryVi: 'React 19, .NET 10, 5 GLSL shaders, 0 PointLights, 60 FPS & OWASP CSP',
    summaryEn: 'React 19, .NET 10, 5 GLSL shaders, 0 PointLights, 60 FPS & OWASP CSP',
    content: stripLeadingBom(techArchitectureDoc),
  },
  {
    id: 'engineering-skills',
    index: 3,
    code: '04',
    filename: 'docs/04-engineering-skills.md',
    tabVi: 'Kỹ Năng',
    tabEn: 'Skills',
    titleVi: 'Kỹ Năng Kỹ Thuật',
    titleEn: 'Engineering Skills Matrix',
    summaryVi: 'Năng lực Solution Architect, CRDT, WebGL2, Color Science & DevOps',
    summaryEn: 'Solution Architect patterns, CRDT, WebGL2, Color Science & DevOps',
    content: stripLeadingBom(engineeringSkillsDoc),
  },
] as const;

export interface MarkdownHeading {
  readonly id: string;
  readonly level: 1 | 2 | 3 | 4;
  readonly text: string;
}

export type InlineToken =
  | { readonly type: 'text'; readonly value: string }
  | { readonly type: 'code'; readonly value: string }
  | { readonly type: 'strong'; readonly value: string }
  | { readonly type: 'em'; readonly value: string }
  | { readonly type: 'link'; readonly label: string; readonly href: string };

export type MarkdownBlock =
  | { readonly type: 'heading'; readonly level: 1 | 2 | 3 | 4; readonly id: string; readonly text: string }
  | { readonly type: 'paragraph'; readonly text: string }
  | { readonly type: 'blockquote'; readonly lines: readonly string[] }
  | { readonly type: 'code'; readonly language: string; readonly code: string }
  | { readonly type: 'hr' }
  | { readonly type: 'list'; readonly ordered: boolean; readonly items: readonly string[] }
  | { readonly type: 'table'; readonly headers: readonly string[]; readonly rows: readonly (readonly string[])[] };

export function slugifyHeading(text: string, suffixIndex: number): string {
  const base = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `doc-sec-${base || 'section'}-${suffixIndex}`;
}

function splitTableCells(rowLine: string): string[] {
  const trimmed = rowLine.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  let escaped = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitTableCells(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

export function parseMarkdownBlocks(rawMarkdown: string): {
  blocks: MarkdownBlock[];
  headings: MarkdownHeading[];
} {
  const normalized = stripLeadingBom(rawMarkdown).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  const headings: MarkdownHeading[] = [];

  let i = 0;
  let headingCounter = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed === '') {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^```([\w+-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const language = fenceMatch[1] || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2].trim();
      const id = slugifyHeading(text, headingCounter);
      headingCounter += 1;
      headings.push({ id, level, text });
      blocks.push({ type: 'heading', level, id, text });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // GFM Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const headers = splitTableCells(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowTrim = lines[i].trim();
        if (rowTrim === '' || !rowTrim.includes('|')) break;
        rows.push(splitTableCells(rowTrim));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = /^[-*+]\s+(.+)$/.exec(cur);
        if (!m) break;
        items.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const m = /^\d+\.\s+(.+)$/.exec(cur);
        if (!m) break;
        items.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (join contiguous non-block lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        cur === '' ||
        /^```/.test(cur) ||
        /^#{1,4}\s+/.test(cur) ||
        cur.startsWith('>') ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(cur) ||
        /^[-*+]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    } else {
      i += 1;
    }
  }

  return { blocks, headings };
}

export function extractMarkdownHeadings(rawMarkdown: string): MarkdownHeading[] {
  return parseMarkdownBlocks(rawMarkdown).headings;
}

function isSafeHttpUrl(href: string): boolean {
  const lower = href.trim().toLowerCase();
  return lower.startsWith('https://') || lower.startsWith('http://');
}

/**
 * Pure React-safe inline Markdown tokenizer (inline code, bold, italic, safe http/https links).
 */
export function parseInlineTokens(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = pattern.exec(text);

  while (match !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'strong', value: raw.slice(2, -2) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ type: 'em', value: raw.slice(1, -1) });
    } else if (raw.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(raw);
      if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
        tokens.push({ type: 'link', label: linkMatch[1], href: linkMatch[2].trim() });
      } else {
        tokens.push({ type: 'text', value: linkMatch ? linkMatch[1] : raw });
      }
    } else {
      tokens.push({ type: 'text', value: raw });
    }
    lastIndex = match.index + raw.length;
    match = pattern.exec(text);
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}
