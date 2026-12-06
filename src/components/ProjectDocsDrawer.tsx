import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Check,
  Copy,
  FileCode2,
  Hash,
  Layers,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Locale } from '../types/canvas';
import {
  PROJECT_DOCS,
  parseInlineTokens,
  parseMarkdownBlocks,
  type MarkdownBlock,
} from '../docs/projectDocsData';

export interface ProjectDocsDrawerProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
}

function renderInline(text: string, keyPrefix: string) {
  const tokens = parseInlineTokens(text);
  return tokens.map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (tok.type) {
      case 'code':
        return (
          <code
            key={key}
            className="font-mono-tech text-[11.5px] px-1.5 py-0.5 rounded border"
            style={{
              backgroundColor: 'var(--studio-surface-2)',
              borderColor: 'var(--studio-border)',
              color: 'var(--studio-accent)',
            }}
          >
            {tok.value}
          </code>
        );
      case 'strong':
        return (
          <strong key={key} className="font-semibold" style={{ color: 'var(--studio-text)' }}>
            {tok.value}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic" style={{ color: 'var(--studio-text-secondary)' }}>
            {tok.value}
          </em>
        );
      case 'link':
        return (
          <a
            key={key}
            href={tok.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-medium"
            style={{ color: 'var(--studio-cyan)' }}
          >
            {tok.label}
          </a>
        );
      case 'text':
      default:
        return <Fragment key={key}>{tok.value}</Fragment>;
    }
  });
}

function renderBlock(block: MarkdownBlock, blockIdx: number) {
  const key = `blk-${blockIdx}`;
  switch (block.type) {
    case 'heading': {
      if (block.level === 1) {
        return (
          <h1
            key={key}
            id={block.id}
            className="font-display font-bold text-xl sm:text-2xl tracking-tight pb-2.5 border-b scroll-mt-4"
            style={{ color: 'var(--studio-text)', borderColor: 'var(--studio-border)' }}
          >
            {renderInline(block.text, key)}
          </h1>
        );
      }
      if (block.level === 2) {
        return (
          <h2
            key={key}
            id={block.id}
            className="font-display font-bold text-base sm:text-lg tracking-tight pt-4 pb-1.5 border-b scroll-mt-4"
            style={{ color: 'var(--studio-text)', borderColor: 'var(--studio-border)' }}
          >
            {renderInline(block.text, key)}
          </h2>
        );
      }
      if (block.level === 3) {
        return (
          <h3
            key={key}
            id={block.id}
            className="font-display font-bold text-sm sm:text-[15px] pt-2.5 scroll-mt-4"
            style={{ color: 'var(--studio-accent)' }}
          >
            {renderInline(block.text, key)}
          </h3>
        );
      }
      return (
        <h4
          key={key}
          id={block.id}
          className="font-mono-tech text-xs font-bold uppercase tracking-wider pt-2 scroll-mt-4"
          style={{ color: 'var(--studio-text-secondary)' }}
        >
          {renderInline(block.text, key)}
        </h4>
      );
    }

    case 'paragraph':
      return (
        <p
          key={key}
          className="text-[13px] leading-relaxed"
          style={{ color: 'var(--studio-text-secondary)' }}
        >
          {renderInline(block.text, key)}
        </p>
      );

    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="rounded-xl border-l-4 border px-4 py-3 space-y-1 text-[12.5px] leading-relaxed"
          style={{
            backgroundColor: 'var(--studio-surface-2)',
            borderColor: 'var(--studio-border)',
            borderLeftColor: 'var(--studio-accent)',
            color: 'var(--studio-text-secondary)',
          }}
        >
          {block.lines.map((line, lIdx) => (
            <div key={`${key}-q-${lIdx}`}>{renderInline(line, `${key}-q-${lIdx}`)}</div>
          ))}
        </blockquote>
      );

    case 'hr':
      return <hr key={key} className="my-3 border-t" style={{ borderColor: 'var(--studio-border)' }} />;

    case 'code':
      return (
        <div
          key={key}
          className="rounded-xl border overflow-hidden"
          style={{
            backgroundColor: 'var(--studio-surface-2)',
            borderColor: 'var(--studio-border)',
          }}
        >
          <div
            className="px-3 py-1.5 border-b flex items-center justify-between font-mono-tech text-[10px] font-semibold uppercase tracking-wider"
            style={{
              backgroundColor: 'var(--studio-surface)',
              borderColor: 'var(--studio-border)',
              color: 'var(--studio-text-muted)',
            }}
          >
            <span className="flex items-center gap-1.5">
              <FileCode2 size={11} style={{ color: 'var(--studio-cyan)' }} />
              <span>{block.language}</span>
            </span>
            <span>READ-ONLY</span>
          </div>
          <pre
            className="p-3.5 overflow-x-auto studio-scroll font-mono-tech text-[11px] leading-relaxed"
            style={{ color: 'var(--studio-text)' }}
          >
            <code>{block.code}</code>
          </pre>
        </div>
      );

    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return (
        <Tag
          key={key}
          className={`${block.ordered ? 'list-decimal' : 'list-disc'} pl-5 space-y-1.5 text-[13px] leading-relaxed`}
          style={{ color: 'var(--studio-text-secondary)' }}
        >
          {block.items.map((item, iIdx) => (
            <li key={`${key}-li-${iIdx}`}>{renderInline(item, `${key}-li-${iIdx}`)}</li>
          ))}
        </Tag>
      );
    }

    case 'table':
      return (
        <div
          key={key}
          className="w-full overflow-x-auto studio-scroll rounded-xl border"
          style={{ borderColor: 'var(--studio-border)' }}
        >
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr
                style={{
                  backgroundColor: 'var(--studio-surface-2)',
                  borderBottom: '1px solid var(--studio-border)',
                }}
              >
                {block.headers.map((header, hIdx) => (
                  <th
                    key={`${key}-th-${hIdx}`}
                    className="px-3 py-2 font-mono-tech text-[10.5px] font-bold uppercase tracking-wider whitespace-nowrap"
                    style={{ color: 'var(--studio-text)' }}
                  >
                    {renderInline(header, `${key}-th-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr
                  key={`${key}-tr-${rIdx}`}
                  style={{
                    backgroundColor: rIdx % 2 === 1 ? 'var(--studio-surface-2)' : 'transparent',
                    borderTop: '1px solid var(--studio-border)',
                  }}
                >
                  {row.map((cell, cIdx) => (
                    <td
                      key={`${key}-td-${rIdx}-${cIdx}`}
                      className="px-3 py-2 align-top leading-snug"
                      style={{ color: 'var(--studio-text-secondary)' }}
                    >
                      {renderInline(cell, `${key}-td-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export function ProjectDocsDrawer({ open, onClose, locale }: ProjectDocsDrawerProps) {
  const [activeIndex, setActiveIndex] = useState<0 | 1 | 2 | 3>(0);
  const [copied, setCopied] = useState(false);
  const articleRef = useRef<HTMLDivElement>(null);
  const isVi = locale === 'vi';

  const activeDoc = PROJECT_DOCS[activeIndex];
  const parsed = useMemo(() => parseMarkdownBlocks(activeDoc.content), [activeDoc.content]);
  const sectionHeadings = useMemo(
    () => parsed.headings.filter((h) => h.level === 2 || h.level === 3),
    [parsed.headings],
  );
  const lineCount = useMemo(() => activeDoc.content.split('\n').length, [activeDoc.content]);

  // Pause background WebGL2 + LivingArtistOverlay while reading documentation (0% GPU!)
  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }));
    return () => {
      window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }));
    };
  }, [open]);

  // Escape key close handler
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Reset article scroll position on tab switch
  useEffect(() => {
    if (articleRef.current) {
      articleRef.current.scrollTop = 0;
    }
    setCopied(false);
  }, [activeIndex]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const handleCopyMarkdown = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(activeDoc.content);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleJumpToSection = (headingId: string) => {
    const container = articleRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`#${headingId}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return createPortal(
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
      style={{ backgroundColor: 'rgba(10, 12, 20, 0.76)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isVi ? 'Tài liệu kỹ thuật Atelier Canvas Pro' : 'Atelier Canvas Pro Engineering Dossier'}
        data-testid="project-docs-drawer"
        className="w-full max-w-[1140px] h-[90vh] max-h-[820px] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--studio-surface)',
          borderColor: 'var(--studio-border-strong)',
          color: 'var(--studio-text)',
        }}
      >
        {/* Top Modal Header */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0"
          style={{
            backgroundColor: 'var(--studio-surface)',
            borderColor: 'var(--studio-border)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--studio-accent-soft)',
                color: 'var(--studio-accent)',
              }}
            >
              <BookOpen size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-sm sm:text-[15px] tracking-tight truncate">
                  {isVi ? 'Hồ Sơ Kỹ Thuật Atelier Canvas Pro' : 'Atelier Canvas Pro — Engineering Dossier'}
                </span>
                <span
                  className="hidden sm:inline-flex font-mono-tech text-[9.5px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--studio-accent-soft)',
                    borderColor: 'var(--studio-border-strong)',
                    color: 'var(--studio-accent)',
                  }}
                >
                  4 DOCS · VI/EN
                </span>
              </div>
              <div
                className="font-mono-tech text-[10px] flex items-center gap-2 truncate"
                style={{ color: 'var(--studio-text-muted)' }}
              >
                <span>{activeDoc.filename}</span>
                <span>|</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {isVi ? 'WebGL tạm dừng (0% GPU)' : 'Background WebGL Paused (0% GPU)'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="project-docs-copy"
              onClick={handleCopyMarkdown}
              className="h-8 px-2.5 rounded-lg border font-mono-tech text-[10.5px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: copied ? 'rgba(16, 185, 129, 0.14)' : 'var(--studio-surface-2)',
                borderColor: copied ? 'rgba(16, 185, 129, 0.5)' : 'var(--studio-border)',
                color: copied ? '#059669' : 'var(--studio-text)',
              }}
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
              <span className="hidden sm:inline">
                {copied
                  ? isVi ? 'Đã sao chép' : 'Copied MD'
                  : isVi ? 'Sao chép MD' : 'Copy Markdown'}
              </span>
            </button>

            <button
              type="button"
              data-testid="project-docs-close"
              onClick={onClose}
              aria-label={isVi ? 'Đóng tài liệu' : 'Close documentation'}
              className="h-8 w-8 rounded-lg border flex items-center justify-center cursor-pointer"
              style={{
                backgroundColor: 'var(--studio-surface-2)',
                borderColor: 'var(--studio-border)',
                color: 'var(--studio-text-secondary)',
              }}
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* 4 Standalone Document Tab Bar */}
        <div
          role="tablist"
          aria-label="Documentation chapters"
          className="px-3 py-2 border-b grid grid-cols-2 sm:grid-cols-4 gap-1.5 shrink-0"
          style={{
            backgroundColor: 'var(--studio-surface-2)',
            borderColor: 'var(--studio-border)',
          }}
        >
          {PROJECT_DOCS.map((docItem) => {
            const selected = docItem.index === activeIndex;
            return (
              <button
                key={docItem.id}
                type="button"
                role="tab"
                aria-selected={selected}
                data-testid={`project-docs-tab-${docItem.index}`}
                onClick={() => setActiveIndex(docItem.index)}
                className="px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-2 min-w-0"
                style={{
                  backgroundColor: selected ? 'var(--studio-accent)' : 'var(--studio-surface)',
                  borderColor: selected ? 'var(--studio-accent)' : 'var(--studio-border)',
                  color: selected ? '#FFFFFF' : 'var(--studio-text)',
                }}
              >
                <span
                  className="font-mono-tech text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0"
                  style={{
                    backgroundColor: selected ? 'rgba(255, 255, 255, 0.22)' : 'var(--studio-accent-soft)',
                    color: selected ? '#FFFFFF' : 'var(--studio-accent)',
                  }}
                >
                  {docItem.code}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display font-bold text-[12px] leading-tight truncate">
                    {isVi ? docItem.tabVi : docItem.tabEn}
                  </span>
                  <span
                    className="hidden md:block font-mono-tech text-[9px] truncate mt-0.5"
                    style={{ color: selected ? 'rgba(255, 255, 255, 0.84)' : 'var(--studio-text-muted)' }}
                  >
                    {docItem.filename.replace('docs/', '')}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Body: Quick Section Jump Rail + Pure React JSX Markdown Viewport */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Desktop Quick Section Jump Sidebar */}
          <aside
            className="hidden lg:flex w-[240px] shrink-0 border-r flex-col"
            style={{
              backgroundColor: 'var(--studio-surface-2)',
              borderColor: 'var(--studio-border)',
            }}
          >
            <div
              className="px-3.5 py-2.5 border-b font-mono-tech text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0"
              style={{ borderColor: 'var(--studio-border)', color: 'var(--studio-text-muted)' }}
            >
              <Hash size={11} style={{ color: 'var(--studio-accent)' }} />
              <span>{isVi ? 'Chuyển Nhanh Mục' : 'Quick Section Jump'}</span>
            </div>

            <nav
              aria-label="Document sections"
              className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2 space-y-1"
            >
              {sectionHeadings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => handleJumpToSection(h.id)}
                  className={`w-full text-left rounded-lg px-2.5 py-1.5 text-[11.5px] leading-snug break-words transition-colors cursor-pointer ${
                    h.level === 3 ? 'pl-4 text-[10.5px]' : 'font-semibold'
                  }`}
                  style={{
                    color: h.level === 2 ? 'var(--studio-text)' : 'var(--studio-text-secondary)',
                    backgroundColor: 'transparent',
                  }}
                >
                  {h.text.replace(/`/g, '').replace(/\*\*/g, '')}
                </button>
              ))}
            </nav>

            <div
              className="p-3 border-t space-y-1 font-mono-tech text-[9.5px] shrink-0"
              style={{ borderColor: 'var(--studio-border)', color: 'var(--studio-text-muted)' }}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <Layers size={10} style={{ color: 'var(--studio-cyan)' }} />
                  <span>{lineCount} lines</span>
                </span>
                <span>{activeDoc.content.length.toLocaleString()} chars</span>
              </div>
              <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                <ShieldCheck size={10} />
                <span>Pure JSX · 0 HTML Injection</span>
              </div>
            </div>
          </aside>

          {/* Main Scrollable Markdown Reader */}
          <div
            ref={articleRef}
            data-testid="project-docs-content"
            className="flex-1 min-w-0 min-h-0 overflow-y-auto studio-scroll p-4 sm:p-6"
            style={{ backgroundColor: 'var(--studio-surface)' }}
          >
            {/* Mobile/Tablet Compact Section Jump Pills */}
            {sectionHeadings.length > 0 && (
              <div className="flex lg:hidden flex-wrap gap-1.5 mb-4 pb-3 border-b" style={{ borderColor: 'var(--studio-border)' }}>
                {sectionHeadings
                  .filter((h) => h.level === 2)
                  .map((h) => (
                    <button
                      key={`mob-${h.id}`}
                      type="button"
                      onClick={() => handleJumpToSection(h.id)}
                      className="px-2 py-1 rounded-md border font-mono-tech text-[10px] font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--studio-surface-2)',
                        borderColor: 'var(--studio-border)',
                        color: 'var(--studio-text-secondary)',
                      }}
                    >
                      {h.text.replace(/`/g, '').replace(/\*\*/g, '').split('/')[0].trim()}
                    </button>
                  ))}
              </div>
            )}

            <article className="max-w-[820px] space-y-3.5 pb-6">
              {parsed.blocks.map((block, idx) => renderBlock(block, idx))}
            </article>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default ProjectDocsDrawer;
