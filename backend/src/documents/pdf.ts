// unpdf ships a serverless build of pdfjs that needs no native canvas or DOM
// shims, so PDF text extraction runs the same locally & on Vercel.
import { getDocumentProxy, getResolvedPDFJS } from 'unpdf';

import type { Block } from '../content/blocks.js';

import { gridBlocks, listBlocks } from './pdfGrid.js';
import type { ListLayout, PageBox, PositionedText } from './pdfGrid.js';

interface Line {
  text: string;
  y: number;
  height: number;
}

/**
 * Extracts a PDF's text into paragraph blocks for the Original view. This is
 * the native rich-text fallback: it reads the text layer line by line and
 * joins lines into paragraphs by the gaps between them. A page laid out as a
 * weekly timetable grid is rebuilt as a table instead, from where its text
 * sits, so the grid parser can read it; a PDF with no text layer at all comes
 * back empty, for the caller to handle.
 */
export async function pdfToBlocks(data: Uint8Array): Promise<Block[]> {
  // Quiet: pdf.js warns of every odd font instruction,   const doc = await getDocumentProxy(data); the logs are for errors.
  const doc = await getDocumentProxy(data, { verbosity: 0 });
  const blocks: Block[] = [];
  let layout: ListLayout | undefined;

  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();

    const positioned: PositionedText[] = [];
    // Text set sideways against the rest of the page, as a label run down a
    // day blocked out whole ("ΕΘ304Ε - ΚΛΙΝΙΚΗ ΑΣΚΗΣΗ Ι"), kept apart, at its
    // middle. A page printed sideways turns all its text, & reads as before.
    const turned: PositionedText[] = [];
    const items = content.items.filter(
      (
        item,
      ): item is (typeof content.items)[number] & {
        str: string;
        transform: number[];
        width: number;
      } => 'str' in item && item.str.trim() !== '',
    );
    const sideways = (item: { transform: number[] }): boolean =>
      Math.abs(item.transform[1]!) > Math.abs(item.transform[0]!);
    const fewTurned = items.filter(sideways).length < items.length * 0.2;
    for (const item of items) {
      const a = Number(item.transform[0]);
      const b = Number(item.transform[1]);
      if (fewTurned && sideways(item)) {
        const length = Math.hypot(a, b);
        turned.push({
          text: item.str,
          x: (item.transform[4] as number) + ((a / length) * item.width) / 2,
          y: (item.transform[5] as number) + ((b / length) * item.width) / 2,
          width: 0,
        });
        continue;
      }
      positioned.push({
        text: item.str,
        x: item.transform[4] as number,
        y: item.transform[5] as number,
        width: item.width,
      });
    }
    // A list with its own heading row (or running on from the page before)
    // is the more telling layout; a weekly grid next; failing both, the page
    // reads as text.
    const list = listBlocks(positioned, layout);
    layout = list?.layout;
    const grid = list?.blocks ?? gridBlocks(positioned, await filledBoxes(page), turned);
    if (grid) {
      if (pageNumber > 1) blocks.push({ type: 'divider' });
      blocks.push(...grid);
      page.cleanup();
      continue;
    }

    const lines: Line[] = [];
    let current = '';
    let y = 0;
    let height = 0;
    for (const item of content.items) {
      if (!('str' in item)) continue;
      current += item.str;
      y = item.transform[5] as number;
      height = Math.max(height, item.height || 0);
      if (item.hasEOL) {
        const text = current.replace(/\s+/g, ' ').trim();
        if (text) lines.push({ text, y, height: height || 10 });
        current = '';
        height = 0;
      }
    }
    const tail = current.replace(/\s+/g, ' ').trim();
    if (tail) lines.push({ text: tail, y, height: height || 10 });

    if (pageNumber > 1 && lines.length) blocks.push({ type: 'divider' });
    blocks.push(...linesToParagraphs(lines));
    page.cleanup();
  }

  return blocks;
}

type Matrix = [number, number, number, number, number, number];

const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

/**
 * The boxes filled on a page, in the page's space as its text is: the shapes
 * a timetable draws round its classes. Each filled path's bounds, carried
 * through the transforms in force where it is drawn.
 */
async function filledBoxes(page: {
  getOperatorList: () => Promise<{ fnArray: number[]; argsArray: unknown[][] }>;
}): Promise<PageBox[]> {
  const { OPS } = await getResolvedPDFJS();
  const fills = new Set<number>([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke]);
  const { fnArray, argsArray } = await page.getOperatorList();
  const boxes: PageBox[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  const saved: Matrix[] = [];
  fnArray.forEach((fn, index) => {
    const args = argsArray[index]!;
    if (fn === OPS.save) saved.push(ctm);
    else if (fn === OPS.restore) ctm = saved.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = multiply(ctm, args as Matrix);
    else if (fn === OPS.constructPath && fills.has(args[0] as number)) {
      // The path's bounds, as the operator list gives them: min x, min y, max x, max y.
      const bounds = args[2] as ArrayLike<number> | null;
      if (!bounds || bounds.length < 4) return;
      const corners = [
        [bounds[0]!, bounds[1]!],
        [bounds[2]!, bounds[3]!],
      ].map(([x, y]) => [ctm[0] * x! + ctm[2] * y! + ctm[4], ctm[1] * x! + ctm[3] * y! + ctm[5]]);
      boxes.push({
        x0: Math.min(corners[0]![0]!, corners[1]![0]!),
        y0: Math.min(corners[0]![1]!, corners[1]![1]!),
        x1: Math.max(corners[0]![0]!, corners[1]![0]!),
        y1: Math.max(corners[0]![1]!, corners[1]![1]!),
      });
    }
  });
  return boxes;
}

/** Joins lines into paragraphs: a gap taller than a line starts a new one. */
function linesToParagraphs(lines: Line[]): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let previousY: number | null = null;
  let previousHeight = 10;

  const flush = () => {
    if (paragraph.length)
      blocks.push({ type: 'paragraph', content: [{ text: paragraph.join(' ') }] });
    paragraph = [];
  };

  for (const line of lines) {
    if (previousY !== null) {
      const gap = previousY - line.y;
      if (gap > previousHeight * 1.8) flush();
    }
    paragraph.push(line.text);
    previousY = line.y;
    previousHeight = line.height;
  }
  flush();
  return blocks;
}
