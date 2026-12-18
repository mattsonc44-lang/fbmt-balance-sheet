// Splits a PDF into page ranges small enough to send to a Netlify function.
//
// Netlify rejects request bodies over 6 MB ("Server returned 413"). The PDF
// travels base64-encoded inside JSON, which adds about a third, so each
// piece's raw bytes must stay under ~4.4 MB. Small files go through as one
// piece and never load pdf-lib; larger ones are cut on page boundaries, and
// any piece that is still too big is halved until it fits.

export const MAX_PDF_PIECE_BYTES = 4 * 1024 * 1024;

export async function splitPdfForUpload(file, maxBytes = MAX_PDF_PIECE_BYTES) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length <= maxBytes) return [{ bytes, from: 1, to: null }];

  const { PDFDocument } = await import('pdf-lib');
  let src;
  try {
    src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  } catch {
    throw new Error("This PDF is too large to send in one piece and couldn't be opened to split it. Split it into smaller files and import each one.");
  }
  const pageCount = src.getPageCount();

  const build = async (from, to) => {           // 0-based, inclusive
    const out = await PDFDocument.create();
    const idx = [];
    for (let i = from; i <= to; i++) idx.push(i);
    const pages = await out.copyPages(src, idx);
    pages.forEach(p => out.addPage(p));
    return out.save({ useObjectStreams: true });
  };

  const pieces = [];
  const fit = async (from, to) => {
    const piece = await build(from, to);
    if (piece.length <= maxBytes) { pieces.push({ bytes: piece, from: from + 1, to: to + 1 }); return; }
    if (from === to) {
      throw new Error(`Page ${from + 1} alone is over ${Math.round(maxBytes / 1048576)} MB (likely a high-resolution scan). Re-scan or re-save the PDF at a lower resolution and try again.`);
    }
    const mid = Math.floor((from + to) / 2);
    await fit(from, mid);
    await fit(mid + 1, to);
  };

  // First guess at pages per piece from the average page size, then halve
  // whatever still comes out too big.
  const perPiece = Math.max(1, Math.floor(pageCount * (maxBytes * 0.85) / bytes.length));
  for (let start = 0; start < pageCount; start += perPiece) {
    await fit(start, Math.min(pageCount - 1, start + perPiece - 1));
  }
  return pieces;
}

export function bytesToBase64(bytes) {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(bin);
}
