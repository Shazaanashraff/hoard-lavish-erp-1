/* Downloads: CSV and PDF files built on the phone, with no library and no server.
   The files themselves are built in files.js; this module hands them to the person. */

import { isIOS } from './install.js';
import { toast } from './core.js';
import { csvBlob, pdfBlob } from './files.js';

export { dec, num, int, csvBlob, pdfBlob } from './files.js';

/* ───────── delivering the file ───────── */
/** The browser's own download; on iPhone (where a home-screen app can't save a download) the share sheet. */
export async function deliver(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (isIOS() && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  toast(`Saved ${name}`);
}

/** File-name friendly: "HoardLavish-Z-report-2026-10-25" */
export const fileBase = (...parts) =>
  ['HoardLavish', ...parts].join('-').replace(/[^A-Za-z0-9._-]+/g, '-');

/** Two buttons, wired by `wireExport`. */
export const exportButtons = (id, icon) => `<div class="export-row" id="${id}">
    <button class="btn ghost" data-export="pdf">${icon('download', 'sm')}Download PDF</button>
    <button class="btn ghost" data-export="csv">${icon('download', 'sm')}Download CSV</button>
  </div>`;

/** build(kind) returns { name, rows | doc }; kind is 'csv' or 'pdf'. */
export function wireExport(root, id, build) {
  const el = root.querySelector(`#${id}`);
  if (!el) return;
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-export]');
    if (!b) return;
    const kind = b.dataset.export;
    b.disabled = true;
    try {
      const made = build(kind);
      await deliver(
        kind === 'csv' ? csvBlob(made.rows) : pdfBlob(made.doc),
        `${made.name}.${kind}`,
      );
    } catch {
      toast('Couldn’t make that file');
    } finally {
      b.disabled = false;
    }
  });
}
