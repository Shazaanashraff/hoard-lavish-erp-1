/* Building CSV and PDF files, with no library. Pure: nothing here touches the page.
   Money stays integer cents until it is written out, as a plain decimal string (integer
   maths only) so a spreadsheet reads it as a number. */

import { SHOP } from './data.js';

/* ───────── numbers ───────── */
/** integer cents → "1250.50" (CSV) */
export function dec(cents) {
  const neg = cents < 0;
  const c = Math.abs(cents);
  return `${neg ? '-' : ''}${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
}
/** A number cell: written as is, never treated as text. */
export const num = (cents) => ({ raw: dec(cents) });
export const int = (n) => ({ raw: String(n) });

/* ───────── CSV ───────── */
/** Text that a spreadsheet could read as a formula is defused with a leading apostrophe. */
const safe = (s) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
const cell = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && 'raw' in v) return v.raw;
  const s = safe(String(v));
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** rows: arrays of cells. A leading BOM makes Excel read the file as UTF-8. */
export function csvBlob(rows) {
  const text = rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  return new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' });
}

/* ───────── PDF ─────────
   A small text-and-tables writer. Pages are A4. Fonts are the built-in Helvetica and Courier
   (Courier is fixed-width, so columns line up exactly). */
const PW = 595.28;
const PH = 841.89;
const MG = 40;
const SZ = 8.5; // table text
const CW = SZ * 0.6; // Courier character width
const ROW = 13;

/** Latin-1 only (WinAnsi): typographic characters are mapped, anything else becomes "?". */
const clean = (s) =>
  String(s)
    .replace(/[−–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
const pdfStr = (s) => clean(s).replace(/[\\()]/g, '\\$&');
const f2 = (n) => (Math.round(n * 100) / 100).toString();

/**
 * doc: { title, subtitle?, blocks: [
 *   { h: 'Heading' },
 *   { kv: [[label, value, bold?], …] },
 *   { table: { cols: [{ h, w, align? }], rows: [[…] | { bold, cells }] } },
 *   { note: 'text' } ] }
 * col.w is the width in characters; col.align is 'r' for numbers.
 */
export function pdfBlob(doc) {
  const pages = [[]];
  let y = PH - MG;
  const out = () => pages[pages.length - 1];
  const put = (s) => out().push(s);
  const text = (x, yy, s, font, size, color = '0 g') =>
    put(`${color} BT /${font} ${f2(size)} Tf ${f2(x)} ${f2(yy)} Td (${pdfStr(s)}) Tj ET`);
  const rule = (yy, g = 0.8) =>
    put(`${g} G 0.5 w ${MG} ${f2(yy)} m ${f2(PW - MG)} ${f2(yy)} l S 0 G`);
  const need = (h) => {
    if (y - h < MG + 24) {
      pages.push([]);
      y = PH - MG;
      return true;
    }
    return false;
  };

  /* header */
  text(MG, y - 18, doc.title, 'F2', 18, '0.69 0.13 0.12 rg');
  y -= 30;
  if (doc.subtitle) {
    text(MG, y, doc.subtitle, 'F1', 10.5);
    y -= 14;
  }
  const shop = [SHOP.name, SHOP.address, SHOP.phone].filter(Boolean).join('  ·  ');
  text(MG, y, shop, 'F1', 9, '0.4 g');
  y -= 12;
  text(
    MG,
    y,
    `Prepared ${new Date().toLocaleString('en-GB')} from the till's synced sales`,
    'F1',
    8,
    '0.55 g',
  );
  y -= 10;
  rule(y);
  y -= 18;

  for (const b of doc.blocks) {
    if (b.h) {
      need(40);
      y -= 6;
      text(MG, y, b.h, 'F2', 12);
      y -= 16;
    } else if (b.note) {
      need(20);
      text(MG, y, b.note, 'F1', 8.5, '0.4 g');
      y -= 14;
    } else if (b.kv) {
      for (const [k, v, bold] of b.kv) {
        need(ROW + 2);
        text(MG, y, k, bold ? 'F2' : 'F1', 10);
        const val = String(v);
        text(PW - MG - val.length * 10 * 0.6, y, val, bold ? 'F4' : 'F3', 10);
        y -= 15;
      }
      y -= 4;
    } else if (b.table) {
      const { cols, rows } = b.table;
      const xs = [];
      let acc = 0;
      for (const c of cols) {
        xs.push(MG + acc * CW);
        acc += c.w + 1;
      }
      const header = () => {
        put(`0.95 g ${MG} ${f2(y - 4)} ${f2(PW - 2 * MG)} ${ROW} re f 0 g`);
        cols.forEach((c, i) => {
          const s = String(c.h).slice(0, c.w);
          const x = c.align === 'r' ? xs[i] + (c.w - s.length) * CW : xs[i];
          text(x, y, s, 'F4', SZ);
        });
        y -= ROW + 2;
      };
      need(ROW * 3);
      header();
      for (const r of rows) {
        const cells = Array.isArray(r) ? r : r.cells;
        const bold = !Array.isArray(r) && r.bold;
        if (need(ROW)) header();
        cols.forEach((c, i) => {
          let s = String(cells[i] ?? '');
          if (s.length > c.w && c.align !== 'r') s = s.slice(0, Math.max(0, c.w - 1)) + '.';
          const x = c.align === 'r' ? xs[i] + (c.w - s.length) * CW : xs[i];
          text(x, y, s, bold ? 'F4' : 'F3', SZ);
        });
        y -= ROW;
      }
      if (!rows.length) {
        text(MG, y, 'Nothing to show.', 'F1', 9, '0.4 g');
        y -= ROW;
      }
      y -= 8;
    }
  }

  /* footers, now that the page count is known */
  pages.forEach((p, i) => {
    p.push(
      `0.5 g BT /F1 8 Tf ${MG} 24 Td (${pdfStr(`${doc.title}  ·  page ${i + 1} of ${pages.length}`)}) Tj ET 0 g`,
    );
  });

  /* objects: 1 catalog, 2 pages, 3-6 fonts, then a (page, content) pair per page */
  const objs = [];
  const kids = pages.map((_, i) => `${7 + i * 2} 0 R`).join(' ');
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`;
  const font = (name) =>
    `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  objs[3] = font('Helvetica');
  objs[4] = font('Helvetica-Bold');
  objs[5] = font('Courier');
  objs[6] = font('Courier-Bold');
  pages.forEach((p, i) => {
    const stream = p.join('\n');
    objs[7 + i * 2] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f2(PW)} ${f2(PH)}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> /Contents ${8 + i * 2} 0 R >>`;
    objs[8 + i * 2] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let body = '%PDF-1.4\n';
  const offsets = [];
  for (let n = 1; n < objs.length; n++) {
    offsets[n] = body.length;
    body += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  }
  const xref = body.length;
  body += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let n = 1; n < objs.length; n++)
    body += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  // every character is Latin-1, so one char is one byte and the offsets above are byte offsets
  const bytes = new Uint8Array(body.length);
  for (let i = 0; i < body.length; i++) bytes[i] = body.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: 'application/pdf' });
}
