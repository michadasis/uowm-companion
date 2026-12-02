import { load } from 'cheerio';
import { isTag, isText } from 'domhandler';
import type { AnyNode, Element } from 'domhandler';

import { attachmentFormat } from './blocks.js';
import type { Block, Inline, InlineRun } from './blocks.js';

/**
 * Turns the HTML a WordPress site serves for a post (or the main content of a
 * page) into the app's block model. It keeps the shapes the app can render
 * and throws the rest away: an announcement is text, lists, tables, images,
 * the documents it links & the odd rule, not a web layout.
 */
export function htmlToBlocks(html: string, baseUrl: string): Block[] {
  const $ = load(html);
  $('script, style, noscript, iframe, form, button, svg').remove();
  const root = $('body')[0];
  const blocks: Block[] = [];
  if (root) walkChildren(root, blocks, baseUrl);
  return mergeAdjacent(blocks);
}

const headingTags: Record<string, 2 | 3 | 4> = { h1: 2, h2: 2, h3: 3, h4: 4, h5: 4, h6: 4 };
// Containers that carry no meaning of their own: walk into them as if their
// children sat where they do.
const transparentTags = new Set(['div', 'section', 'article', 'main', 'header', 'span', 'a']);
// Block-level tags that can turn up inside something inline (a nested list in
// a list item, say); their content belongs to their own block, not the text.
const blockWithinInline = new Set(['ul', 'ol', 'table', 'figure', 'blockquote']);

function isElement(node: AnyNode): node is Element {
  return isTag(node);
}

function resolveUrl(href: string, baseUrl: string): string | null {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return null;
  }
}

function walkChildren(parent: AnyNode & { children?: AnyNode[] }, out: Block[], baseUrl: string) {
  for (const child of parent.children ?? []) {
    walk(child, out, baseUrl);
  }
}

function walk(node: AnyNode, out: Block[], baseUrl: string) {
  if (isText(node)) {
    // Loose text between block elements becomes a paragraph of its own.
    const content = normalise([{ text: node.data }]);
    if (content.length) out.push({ type: 'paragraph', content });
    return;
  }
  if (!isElement(node)) return;

  const tag = node.name.toLowerCase();

  if (tag in headingTags) {
    const content = inlineOf(node, baseUrl, {});
    if (content.length) out.push({ type: 'heading', level: headingTags[tag]!, content });
    return;
  }

  switch (tag) {
    case 'p':
      pushParagraphOrMedia(node, out, baseUrl);
      return;
    case 'ul':
    case 'ol':
      pushList(node, out, baseUrl, tag === 'ol');
      return;
    case 'blockquote': {
      const content = inlineOf(node, baseUrl, {});
      if (content.length) out.push({ type: 'quote', content });
      return;
    }
    case 'table':
      pushTable(node, out, baseUrl);
      return;
    case 'figure':
    case 'picture':
      pushFigure(node, out, baseUrl);
      return;
    case 'img':
      pushImage(node, out, baseUrl);
      return;
    case 'hr':
      out.push({ type: 'divider' });
      return;
    case 'br':
      return;
    case 'li':
    case 'tr':
    case 'td':
    case 'th':
      // Reached out of context (malformed markup); treat as a paragraph.
      pushParagraphOrMedia(node, out, baseUrl);
      return;
    default:
      if (transparentTags.has(tag)) {
        // A standalone link to a document is an attachment wherever it sits —
        // a PDF viewer plugin's link among them — its text, if any, the name.
        if (tag === 'a' && isDocumentLink(node, baseUrl)) {
          pushAttachment(node, out, baseUrl);
          return;
        }
        walkChildren(node, out, baseUrl);
      }
      return;
  }
}

function pushParagraphOrMedia(node: Element, out: Block[], baseUrl: string) {
  // A paragraph that is really just a document link, or just an image, is
  // lifted to a block of its own instead of a line of text.
  const link = onlyDocumentLink(node, baseUrl);
  if (link) {
    pushAttachment(link, out, baseUrl);
    return;
  }
  const image = onlyImage(node);
  if (image) {
    pushImage(image, out, baseUrl);
    return;
  }
  const content = inlineOf(node, baseUrl, {});
  if (content.length) out.push({ type: 'paragraph', content });
}

function pushList(node: Element, out: Block[], baseUrl: string, ordered: boolean) {
  const items: Inline[] = [];
  for (const li of childElements(node, 'li')) {
    const content = inlineOf(li, baseUrl, {});
    if (content.length) items.push(content);
    // A list nested inside this item is flattened in after it.
    for (const nested of childElements(li, 'ul', 'ol')) {
      const nestedBlocks: Block[] = [];
      pushList(nested, nestedBlocks, baseUrl, nested.name.toLowerCase() === 'ol');
      for (const block of nestedBlocks) {
        if (block.type === 'list') items.push(...block.items);
      }
    }
  }
  if (items.length) out.push({ type: 'list', ordered, items });
}

// A table cell can hold several paragraphs — a course, its teacher & its room,
// say. They are joined with newlines so a parser & the renderer both keep the
// lines apart, which they would otherwise run together.
function cellInline(cell: Element, baseUrl: string): Inline {
  const paragraphs = childElements(cell, 'p');
  if (paragraphs.length <= 1) return inlineOf(cell, baseUrl, {});
  const runs: InlineRun[] = [];
  paragraphs.forEach((paragraph, index) => {
    if (index > 0) runs.push({ text: '\n' });
    runs.push(...inlineOf(paragraph, baseUrl, {}));
  });
  return normalise(runs);
}

const spanOf = (cell: Element, name: 'rowspan' | 'colspan'): number =>
  Math.max(1, Number.parseInt(cell.attribs[name] ?? '1', 10) || 1);

/**
 * A table as a grid: each cell in the column it sits in, the places a merged
 * cell covers left empty & the merge kept in `spans`. Without this a row under
 * a cell merged down from above is a cell short, & everything after the gap
 * slides a column to the left, onto the wrong day of a timetable.
 */
function pushTable(node: Element, out: Block[], baseUrl: string) {
  const grid: { cells: Inline[]; header: boolean }[] = [];
  const merged: { row: (typeof grid)[number]; col: number; rows: number; cols: number }[] = [];
  // The column -> rows still covered by a cell merged down from above.
  const coveredFor = new Map<number, number>();

  for (const tr of descendantElements(node, 'tr')) {
    const sources = childElements(tr, 'td', 'th');
    if (!sources.length && coveredFor.size === 0) continue;
    const row = { cells: [] as Inline[], header: false };
    const covered = new Set(coveredFor.keys());
    let col = 0;
    const skipCovered = () => {
      while (covered.has(col)) row.cells[col++] = [];
    };
    for (const source of sources) {
      skipCovered();
      const rows = spanOf(source, 'rowspan');
      const cols = spanOf(source, 'colspan');
      row.cells[col] = cellInline(source, baseUrl);
      for (let extra = 1; extra < cols; extra++) row.cells[col + extra] = [];
      if (rows > 1 || cols > 1) merged.push({ row, col, rows, cols });
      if (rows > 1) for (let c = col; c < col + cols; c++) coveredFor.set(c, rows);
      col += cols;
    }
    // Columns covered from above past the row's last cell.
    for (const c of covered) if (c >= col) row.cells[c] = [];
    for (let c = 0; c < row.cells.length; c++) row.cells[c] ??= [];
    // One row less for every cell merged down, its own row included.
    for (const [c, left] of coveredFor) {
      if (left <= 1) coveredFor.delete(c);
      else coveredFor.set(c, left - 1);
    }
    row.header = sources.length > 0 && sources.every((cell) => cell.name.toLowerCase() === 'th');
    grid.push(row);
  }

  const headerRow = grid.find((row) => row.header) ?? null;
  const ordered = headerRow ? [headerRow, ...grid.filter((row) => row !== headerRow)] : grid;
  const spans = merged.map(({ row, col, rows, cols }) => ({
    row: ordered.indexOf(row),
    col,
    rows,
    cols,
  }));

  const header = headerRow?.cells ?? null;
  const rows = grid.filter((row) => row !== headerRow).map((row) => row.cells);
  if (header || rows.length) {
    out.push({ type: 'table', header, rows, ...(spans.length ? { spans } : {}) });
  }
}

function pushFigure(node: Element, out: Block[], baseUrl: string) {
  const img = descendantElements(node, 'img')[0];
  if (!img) {
    walkChildren(node, out, baseUrl);
    return;
  }
  const caption = descendantElements(node, 'figcaption')[0];
  const alt = textOf(img.attribs['alt']) || (caption ? plainTextOf(caption) : '') || undefined;
  pushImage(img, out, baseUrl, alt);
}

function pushImage(node: Element, out: Block[], baseUrl: string, altOverride?: string) {
  const rawSrc = node.attribs['src'] ?? firstSrcFromSet(node.attribs['srcset']);
  if (!rawSrc) return;
  const src = resolveUrl(rawSrc, baseUrl);
  if (!src) return;
  if (isDecoration(node, src)) return;
  const alt = altOverride ?? (textOf(node.attribs['alt']) || undefined);
  out.push({ type: 'image', src, ...(alt ? { alt } : {}) });
}

/**
 * An image that is part of the page's machinery, not the post: a plugin's
 * loading spinner (a view counter's sits in every post of some sites), the
 * emoji WordPress swaps in, a tracking pixel, a spacer or a small icon.
 */
function isDecoration(node: Element, src: string): boolean {
  if (src.startsWith('data:')) return true;
  if (/\/wp-content\/plugins\/|\/wp-includes\/|s\.w\.org\/images\/core\/emoji/.test(src))
    return true;
  if (/(ajax-)?loader|loading|spinner/i.test(src.split('/').pop() ?? '')) return true;
  if (/wp-smiley|emoji/.test(node.attribs['class'] ?? '')) return true;
  const width = Number.parseInt(node.attribs['width'] ?? '', 10);
  const height = Number.parseInt(node.attribs['height'] ?? '', 10);
  return (width > 0 && width <= 24) || (height > 0 && height <= 24);
}

function pushAttachment(link: Element, out: Block[], baseUrl: string) {
  const href = resolveUrl(link.attribs['href'] ?? '', baseUrl);
  if (!href) return;
  const format = attachmentFormat(href);
  if (!format) return;
  const name = plainTextOf(link) || decodeURIComponent(href.split('/').pop() ?? href);
  out.push({ type: 'attachment', name, href, format });
}

// --- inline ---

function inlineOf(
  node: Element,
  baseUrl: string,
  marks: { bold?: boolean; italic?: boolean },
): Inline {
  const runs: InlineRun[] = [];
  collectInline(node, baseUrl, marks, undefined, runs);
  return normalise(runs);
}

function collectInline(
  node: AnyNode,
  baseUrl: string,
  marks: { bold?: boolean; italic?: boolean },
  href: string | undefined,
  out: InlineRun[],
) {
  for (const child of (node as Element).children ?? []) {
    if (isText(child)) {
      // A newline in HTML text is just whitespace; only <br> breaks a line.
      out.push({ text: child.data.replace(/\s+/g, ' '), ...marks, ...(href ? { href } : {}) });
      continue;
    }
    if (!isElement(child)) continue;
    const tag = child.name.toLowerCase();
    if (tag === 'br') {
      out.push({ text: '\n' });
      continue;
    }
    // Block-level content nested inside inline is handled as its own block,
    // so it is skipped here rather than flattened into the text.
    if (blockWithinInline.has(tag)) continue;
    if (tag === 'img') {
      // Inline images are dropped, but their alt text is kept so a sentence
      // that leans on the image still reads.
      const alt = textOf(child.attribs['alt']);
      if (alt) out.push({ text: alt, ...marks, ...(href ? { href } : {}) });
      continue;
    }
    const nextMarks = {
      bold: marks.bold || tag === 'strong' || tag === 'b',
      italic: marks.italic || tag === 'em' || tag === 'i',
    };
    let nextHref = href;
    if (tag === 'a') {
      const resolved = resolveUrl(child.attribs['href'] ?? '', baseUrl);
      if (resolved) nextHref = resolved;
    }
    collectInline(child, baseUrl, nextMarks, nextHref, out);
  }
}

function normalise(runs: InlineRun[]): Inline {
  const cleaned: InlineRun[] = [];
  for (const run of runs) {
    // Collapse runs of whitespace but keep the newlines <br> produced.
    const text = run.text.replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n');
    if (text === '') continue;
    cleaned.push({ ...run, text });
  }
  // Drop leading & trailing whitespace across the whole inline.
  while (cleaned.length && cleaned[0]!.text.trim() === '' && !cleaned[0]!.href) cleaned.shift();
  while (
    cleaned.length &&
    cleaned[cleaned.length - 1]!.text.trim() === '' &&
    !cleaned[cleaned.length - 1]!.href
  ) {
    cleaned.pop();
  }
  const merged: InlineRun[] = [];
  for (const run of cleaned) {
    const last = merged[merged.length - 1];
    if (
      last &&
      Boolean(last.bold) === Boolean(run.bold) &&
      Boolean(last.italic) === Boolean(run.italic) &&
      last.href === run.href
    ) {
      last.text += run.text;
    } else {
      merged.push({ ...run });
    }
  }
  // Marks are only kept when true, so equal runs compare & serialise cleanly.
  return merged.map((run) => {
    const out: InlineRun = { text: run.text };
    if (run.bold) out.bold = true;
    if (run.italic) out.italic = true;
    if (run.href) out.href = run.href;
    return out;
  });
}

function mergeAdjacent(blocks: Block[]): Block[] {
  // Two dividers in a row, or a leading or trailing divider, are noise.
  const out: Block[] = [];
  for (const block of blocks) {
    if (block.type === 'divider' && (out.length === 0 || out[out.length - 1]!.type === 'divider')) {
      continue;
    }
    out.push(block);
  }
  while (out.length && out[out.length - 1]!.type === 'divider') out.pop();
  return out;
}

// --- helpers ---

function childElements(node: Element, ...names: string[]): Element[] {
  const wanted = new Set(names);
  return (node.children ?? []).filter(
    (child): child is Element => isElement(child) && wanted.has(child.name.toLowerCase()),
  );
}

function descendantElements(node: Element, name: string): Element[] {
  const found: Element[] = [];
  const visit = (current: AnyNode) => {
    for (const child of (current as Element).children ?? []) {
      if (!isElement(child)) continue;
      if (child.name.toLowerCase() === name) found.push(child);
      else visit(child);
    }
  };
  visit(node);
  return found;
}

function textOf(value: string | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function plainTextOf(node: Element): string {
  return textOf(collectText(node));
}

function collectText(node: AnyNode): string {
  let text = '';
  for (const child of (node as Element).children ?? []) {
    if (isText(child)) text += child.data;
    else if (isElement(child)) text += collectText(child);
  }
  return text;
}

function firstSrcFromSet(srcset: string | undefined): string | undefined {
  if (!srcset) return undefined;
  return srcset.split(',')[0]?.trim().split(/\s+/)[0];
}

function isDocumentLink(node: Element, baseUrl: string): boolean {
  const href = resolveUrl(node.attribs['href'] ?? '', baseUrl);
  return href !== null && attachmentFormat(href) !== null;
}

/** The sole link in a block when that block is nothing but that link. */
function onlyDocumentLink(node: Element, baseUrl: string): Element | null {
  const links = descendantElements(node, 'a').filter((a) => isDocumentLink(a, baseUrl));
  if (links.length !== 1) return null;
  // The paragraph's text must be only the link's own text.
  const linkText = collectText(links[0]!).trim();
  const allText = collectText(node).trim();
  return linkText === allText ? links[0]! : null;
}

function onlyImage(node: Element): Element | null {
  const images = descendantElements(node, 'img');
  if (images.length !== 1) return null;
  return collectText(node).trim() === '' ? images[0]! : null;
}
