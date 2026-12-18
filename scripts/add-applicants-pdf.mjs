// Adds Co-Applicant 2 and Co-Applicant 3 to page 1 of the commercial loan
// application PDF, in the APPLICANT – INDIVIDUAL OR SOLE PROPRIETOR section,
// each with their own address lines. The header gets four initial blanks
// and four joint-intent boxes, the sections below move down into the page's
// empty bottom, and the signature page gets two more signature lines.
//   node scripts/add-applicants-pdf.mjs <original.pdf> <out.pdf>
import fs from 'fs';
import { PDFDocument, PDFName, PDFDict, PDFString, StandardFonts, rgb } from 'pdf-lib';

const [src, out] = process.argv.slice(2);
const bytes = fs.readFileSync(src);
const doc = await PDFDocument.load(bytes);
// The form's own artwork is copied from an untouched load of the file.
const clean = await PDFDocument.load(bytes);
const [c1, c2] = clean.getPages();
const form = doc.getForm();
const B = await doc.embedFont(StandardFonts.HelveticaBold);
const R = await doc.embedFont(StandardFonts.Helvetica);
const black = rgb(0, 0, 0), white = rgb(1, 1, 1), red = rgb(0.93, 0, 0);
const [p1, p2] = doc.getPages();

const text = (name, page, x, y, w, h = 11) => {
  const t = form.createTextField(name);
  t.addToPage(page, { x, y, width: w, height: h, borderWidth: 0, font: R });
};
// Every box's outline is part of the page artwork, at the form's own line
// weight; the checkbox field on top draws only its checkmark. (Fields that
// drew their own border too doubled the outline and made it look heavy.)
const BOX_LINE = 0.72;
const square = (page, x, y, w = 9, h = 9) =>
  page.drawRectangle({ x, y, width: w, height: h, borderColor: black, borderWidth: BOX_LINE });
const box = (name, page, x, y, w = 9, h = 9, drawSquare = true) => {
  if (drawSquare) square(page, x, y, w, h);
  form.createCheckBox(name).addToPage(page, { x, y, width: w, height: h, borderWidth: 0 });
};
const line = (page, x1, x2, y, t = 0.6) => page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: t, color: black });
const copy = async (page, srcPage, bb, dx, dy) =>
  page.drawPage(await doc.embedPage(srcPage, bb), { x: bb.left + dx, y: bb.bottom + dy });
const widgetsOf = (name) => form.getField(name).acroField.getWidgets();
const moveField = (name, f) => widgetsOf(name).forEach((w) => w.setRectangle(f(w.getRectangle())));

// ============================ PAGE 1 ============================
const SHIFT_TOP = -10;     // business + officers sections
const SHIFT_LOW = -97;    // information, employees, references

// 1. old individual-section fields go; they are rebuilt below
const gone = new Set();
for (const n of ['Name', 'Name-0', 'Applicant Birthdate', 'CoApplicant Birthdate', 'DBA Business Name If applicable',
  'Mailing Address-0', 'Physical Address-0', 'CityStateZip-0', 'Applicants SSN', 'CoApplicants SSN',
  'Business Phone-0', 'Cell Phone-0', 'Fax Number-0', 'Email Address-0']) {
  const f = form.getField(n);
  f.acroField.getWidgets().forEach((w) => gone.add(doc.context.getObjectRef(w.dict)?.toString()));
  form.removeField(f);
}
// removeField can leave page 1's annotation list pointing at the deleted widgets
{
  const annots = p1.node.Annots();
  for (let i = annots.size() - 1; i >= 0; i--) if (gone.has(annots.get(i).toString())) annots.remove(i);
}

// 2. every other page-1 widget follows the section it sits in
for (const ref of p1.node.Annots()?.asArray() ?? []) {
  const d = doc.context.lookup(ref);
  const r = d.lookup(PDFName.of('Rect')).asArray().map((n) => n.asNumber());
  const cy = (r[1] + r[3]) / 2;
  const dy = cy > 513 && cy < 812 ? SHIFT_TOP : cy < 381 ? SHIFT_LOW : 0;
  if (dy) d.set(PDFName.of('Rect'), doc.context.obj([r[0], r[1] + dy, r[2], r[3] + dy]));
}

// 3. repaint the page from the original artwork, section by section
p1.drawRectangle({ x: 0, y: 0, width: 612, height: 1008, color: white });
await copy(p1, c1, { left: 0, bottom: 857, right: 612, top: 1008 }, 0, 0);   // title, logos, received date
await copy(p1, c1, { left: 0, bottom: 828, right: 215, top: 857 }, 0, 0);    // bottom of the FBMT logo
await copy(p1, c1, { left: 0, bottom: 812, right: 172, top: 828 }, 0, 0);
await copy(p1, c1, { left: 0, bottom: 513, right: 612, top: 812 }, 0, SHIFT_TOP); // business, officers, individual bar
await copy(p1, c1, { left: 0, bottom: 140, right: 612, top: 377 }, 0, SHIFT_LOW); // info, employees, references

// 4. header: four initial blanks and four joint-intent-by-phone boxes
const who = ['Applicant', 'Co-Applicant', 'Co-Applicant 2', 'Co-Applicant 3'];
const iniName = ['Applicant', 'CoApplicant', 'Co-Applicant 2 initials', 'Co-Applicant 3 initials'];
[276, 366, 456, 546].forEach((cx, i) => {
  line(p1, cx - 40, cx + 40, 844.5, 0.75);
  const w = B.widthOfTextAtSize(who[i], 9.5);
  p1.drawText(who[i], { x: cx - w / 2, y: 832, size: 9.5, font: B });
  if (i < 2) moveField(iniName[i], () => ({ x: cx - 40, y: 845, width: 80, height: 12 }));
  else text(iniName[i], p1, cx - 40, 845, 80, 12);
});
const phoneBox = ['CoApplicant applied for joint intent by phone', 'ChkBox']; // the form's own names
const ph = (s) => `${s} applied for joint intent by phone`;
[[0, 1, 818], [2, 3, 807.5]].forEach(([a, b, y]) => {
  const wa = B.widthOfTextAtSize(ph(who[a]), 7.6), wb = B.widthOfTextAtSize(ph(who[b]), 7.6);
  let x = 582 - (wa + 13 + 6 + wb + 13);
  [a, b].forEach((i) => {
    p1.drawText(ph(who[i]), { x, y, size: 7.6, font: B, color: red });
    x += (i === a ? wa : wb) + 3;
    if (i < 2) {
      // these two squares were in the part of the header that is redrawn
      square(p1, x, y - 1);
      moveField(phoneBox[i], () => ({ x, y: y - 1, width: 9, height: 9 }));
    }
    else box(ph(who[i]), p1, x, y - 1);
    x += 16;
  });
});

// 5. individual section: two pairs, each person with their own lines
const cols = [{ x: 36, end: 291 }, { x: 296, end: 582 }];
const SZ = 8.6, PITCH = 10.5;
const people = [
  { who: 'Applicant', bd: 'Applicant Birthdate:', ssn: 'Applicants SSN#',
    names: ['Name', 'Applicant Birthdate', 'DBA Business Name If applicable', 'Mailing Address-0', 'Physical Address-0', 'CityStateZip-0', 'Applicants SSN', 'Cell Phone-0', 'Email Address-0'] },
  { who: 'Co-Applicant', bd: 'Co-Applicant Birthdate', ssn: 'Co-Applicant’s SSN#', prefix: 'CoApplicant',
    names: ['Name-0', 'CoApplicant Birthdate'] },
  { who: 'Co-Applicant 2', bd: 'Co-Applicant 2 Birthdate', ssn: 'Co-Applicant 2’s SSN#', prefix: 'Co-Applicant 2' },
  { who: 'Co-Applicant 3', bd: 'Co-Applicant 3 Birthdate', ssn: 'Co-Applicant 3’s SSN#', prefix: 'Co-Applicant 3' },
];
const fieldKeys = ['Name', 'Birthdate', 'DBA Business Name', 'Mailing Address', 'Physical Address', 'City/State/Zip', 'SSN', 'Cell Phone', 'Email Address'];
const labelsPerPerson = fieldKeys.length;
let y = 493.5;
[[0, 1], [2, 3]].forEach((pair, pi) => {
  if (pi) y -= PITCH + 2;
  const top = y;
  pair.forEach((idx, ci) => {
    const p = people[idx], c = cols[ci];
    const labels = ['Name:', p.bd, 'DBA Business Name, If applicable:', 'Mailing Address:', 'Physical Address:', 'City/State/Zip:', p.ssn, 'Cell Phone:', 'Email Address:'];
    // blanks start at the same place in both pairs of a column
    const lw = Math.max(...[people[ci], people[ci + 2]].flatMap((q) => [q.bd, q.ssn, 'Physical Address:'])
      .map((l) => B.widthOfTextAtSize(l, SZ))) + 5;
    let yy = top;
    p1.drawText(p.who, { x: c.x, y: yy, size: SZ + 0.4, font: B });
    labels.forEach((l, k) => {
      yy -= PITCH;
      // a label wider than the column's others (the DBA line) is set smaller
      // so its blank lines up with the rest
      p1.drawText(l, { x: c.x, y: yy, size: Math.min(SZ, (SZ * (lw - 4)) / B.widthOfTextAtSize(l, SZ)), font: B });
      const lx = c.x + lw;
      line(p1, lx, c.end, yy - 1.5, 0.5);
      const name = (p.names && p.names[k]) || `${p.prefix} ${fieldKeys[k]}`;
      text(name, p1, lx, yy - 1, c.end - lx, 8.5);
    });
  });
  y = top - PITCH * labelsPerPerson;
});
console.log('individual section ends at', y - 1.5, '; info bar now at', 375.5 + SHIFT_LOW);

// ============================ PAGE 2 ============================
// Move FOR BANK USE ONLY down 80pt and repeat the second signature row twice.
const SHIFT = 80;
p2.drawRectangle({ x: 0, y: 150, width: 612, height: 122, color: white });
await copy(p2, c2, { left: 0, bottom: 150, right: 612, top: 272 }, 0, -SHIFT);
for (const n of ['Face to Face Interview', 'Phone Interview', 'Applicant Submitted by Fax or Mail',
  'Applicant Submitted via Email or Internet', 'Originator NMLS ID']) moveField(n, (r) => ({ ...r, y: r.y - SHIFT }));
for (const k of [1, 2]) {
  const d = 35 * k;
  await copy(p2, c2, { left: 0, bottom: 331, right: 612, top: 356 }, 0, -d);
  text(`Applicant Signature ${k + 2}`, p2, 31, 353.4 - d, 347, 13);
  text(`Date ${k + 2}`, p2, 398, 353.4 - d, 184, 13);
  // the copied row already has the square; match the form's own field on it
  box(`Applicant ${k + 2} authorized credit pull by phone`, p2, 372.5, 335.3 - d, 8.6, 8.1, false);
}

// Some of the original widgets name a stale copy of their page as /P; point
// each at the page it is really on so no reader trips over the old one.
for (const pg of doc.getPages())
  for (const ref of pg.node.Annots()?.asArray() ?? []) doc.context.lookup(ref).set(PDFName.of('P'), pg.ref);

// Every checkbox gets the same thin, drawn checkmark sized to its box, in
// place of the heavy font glyphs (which some viewers can't even draw).
const isBtn = (d) => {
  for (let n = d; n; n = n.lookup(PDFName.of('Parent'))) {
    const ft = n.lookup(PDFName.of('FT'));
    if (ft) return ft === PDFName.of('Btn');
  }
  return false;
};
for (const pg of doc.getPages()) {
  for (const ref of pg.node.Annots()?.asArray() ?? []) {
    const d = doc.context.lookup(ref);
    if (!isBtn(d)) continue;
    const [x1, y1, x2, y2] = d.lookup(PDFName.of('Rect')).asArray().map((n) => n.asNumber());
    const w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
    const N = d.lookup(PDFName.of('AP'))?.lookup(PDFName.of('N'));
    if (!(N instanceof PDFDict)) continue;
    const f = (v) => v.toFixed(2);
    const check = `q 0 g 0 G 0.65 w 1 J 1 j ${f(w * 0.22)} ${f(h * 0.52)} m ${f(w * 0.42)} ${f(h * 0.26)} l ${f(w * 0.80)} ${f(h * 0.80)} l S Q`;
    const dict = { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, w, h] };
    for (const key of N.keys())
      N.set(key, doc.context.register(doc.context.stream(key === PDFName.of('Off') ? ' ' : check, dict)));
    // A plain checkbox whose "on" state is named Yes gets redrawn as a heavy
    // blob by PDF Reader Pro; the ones named On keep this check. Radio
    // groups (their states name the group) are left as they are.
    const yes = N.get(PDFName.of('Yes'));
    if (yes && N.keys().length === 2) {
      N.delete(PDFName.of('Yes')); N.set(PDFName.of('On'), yes);
      d.set(PDFName.of('AS'), PDFName.of('Off'));
      if (d.get(PDFName.of('V'))) d.set(PDFName.of('V'), PDFName.of('Off'));
    }
    // no field border or fill (the page draws the square), and no font glyph
    // for viewers that rebuild appearances
    // Viewers that draw their own checkmark (ignoring the one above) take
    // its style from here: ZapfDingbats "3" is the light check, where the
    // form had "4", the heavy one. No /BC or /BG, so they add no border.
    d.set(PDFName.of('MK'), doc.context.obj({ CA: PDFString.of('3') }));
    d.set(PDFName.of('DA'), PDFString.of('/ZaDb 6 Tf 0 g'));
    d.lookup(PDFName.of('AP')).delete(PDFName.of('D')); // pressed look: old glyph
  }
}
form.acroForm.dict.set(PDFName.of('NeedAppearances'), doc.context.obj(false));

// Fields made here come out as a field with one separate widget, and the
// field carries a placeholder font ("/dummy__noop") that some apps (PDF
// Reader Pro) then use to redraw the box as a solid blob. Build each one the
// way the form's own fields are: one dictionary that is both field and
// widget, with a real font, and an "On" state like the originals.
{
  const K = (n) => PDFName.of(n);
  const fieldsArr = form.acroForm.dict.lookup(K('Fields'));
  const pageOf = new Map();
  for (const pg of doc.getPages())
    for (const r of pg.node.Annots()?.asArray() ?? []) pageOf.set(r.toString(), pg);
  for (let i = 0; i < fieldsArr.size(); i++) {
    const fref = fieldsArr.get(i), f = doc.context.lookup(fref);
    const kids = f.lookup(K('Kids'));
    // the form's own fields are single dictionaries or two-button radio
    // groups, so a field with exactly one kid is one made here
    if (!kids || kids.size() !== 1) continue;
    const wref = kids.get(0), w = doc.context.lookup(wref);
    const pg = pageOf.get(wref.toString());
    for (const [k, v] of w.entries()) if (k !== K('Parent') && k !== K('BS')) f.set(k, v);
    f.delete(K('Kids'));
    f.set(K('P'), pg.ref);
    const isBox = f.lookup(K('FT')) === K('Btn');
    f.set(K('DA'), PDFString.of(isBox ? '/ZaDb 6 Tf 0 g' : '/Helv 0 Tf 0 g'));
    // like the form's own fields: explicit flags and a tooltip name
    f.set(K('Ff'), doc.context.obj(0));
    f.set(K('TU'), PDFString.of(f.lookup(K('T')).decodeText()));
    if (!isBox) {
      // a blank draws nothing of its own (the page has the underline): no
      // outline or white fill, which doubled lines next to it
      const r = f.lookup(K('Rect')).asArray().map((n) => n.asNumber());
      const ap = doc.context.register(doc.context.stream('',
        { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, r[2] - r[0], r[3] - r[1]] }));
      f.set(K('AP'), doc.context.obj({ N: ap }));
      f.delete(K('MK'));
    }
    if (isBox) {
      const N = f.lookup(K('AP')).lookup(K('N'));
      const on = N.get(K('Yes'));
      if (on) { N.delete(K('Yes')); N.set(K('On'), on); }
      f.delete(K('V'));
      f.set(K('AS'), K('Off'));
    }
    const annots = pg.node.Annots();
    for (let j = 0; j < annots.size(); j++) if (annots.get(j).toString() === wref.toString()) annots.set(j, fref);
    doc.context.delete(wref);
  }
}

// Tab order. The pages tab through their fields in the order the page
// lists them (/Tabs /W), so list them in reading order: row by row, left to
// right, except in the borrower section, which goes one borrower at a time
// (Applicant, then Co-Applicant, Co-Applicant 2, Co-Applicant 3).
{
  const K = (n) => PDFName.of(n);
  const nameOf = (d) => {
    for (let n = d; n; n = n.lookup(K('Parent'))) { const t = n.lookup(K('T')); if (t) return t.decodeText(); }
    return '';
  };
  const rectOf = (d) => d.lookup(K('Rect')).asArray().map((n) => n.asNumber());
  const indTop = rectOf(form.getField('Name').acroField.dict).at(3) + 2;
  const pair2Top = rectOf(form.getField('Co-Applicant 2 Name').acroField.dict).at(3) + 2;
  const indBottom = rectOf(form.getField('Co-Applicant 3 Email Address').acroField.dict).at(1) - 2;
  const tabOrder = [];
  for (const [pi, pg] of doc.getPages().entries()) {
    const annots = pg.node.Annots();
    const items = annots.asArray().map((ref) => {
      const d = doc.context.lookup(ref), [x1, y1, x2, y2] = rectOf(d);
      return { ref, x: x1, top: y2, name: nameOf(d) };
    });
    const inBorrowers = (it) => pi === 0 && it.top <= indTop && it.top >= indBottom && it.x > 100;
    // rows: anything within 4pt of a row's top edge is on that row
    const rowOrder = (list) => {
      const sorted = [...list].sort((a, b) => b.top - a.top);
      const rows = [];
      for (const it of sorted) {
        const row = rows.at(-1);
        if (row && row[0].top - it.top < 4) row.push(it); else rows.push([it]);
      }
      return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
    };
    const borrowers = items.filter(inBorrowers);
    const rest = items.filter((it) => !inBorrowers(it));
    const byPerson = [...borrowers].sort((a, b) => {
      const pa = a.top > pair2Top ? 0 : 1, pb = b.top > pair2Top ? 0 : 1;
      if (pa !== pb) return pa - pb;
      const ca = a.x < 293 ? 0 : 1, cb = b.x < 293 ? 0 : 1;
      return ca - cb || b.top - a.top;
    });
    // the borrower blanks go where the section starts in the page's reading order
    const ordered = [];
    let placed = false;
    for (const it of rowOrder(rest)) {
      if (!placed && borrowers.length && it.top < indTop) { ordered.push(...byPerson); placed = true; }
      ordered.push(it);
    }
    if (!placed) ordered.push(...byPerson);
    pg.node.set(K('Annots'), doc.context.obj(ordered.map((it) => it.ref)));
    // /Tabs /W (PDF 2.0) isn't understood everywhere; with no /Tabs, readers
    // tab in the order the page lists its fields
    pg.node.delete(K('Tabs'));
    tabOrder.push(...ordered);
    if (process.env.SHOW_TABS) console.log(`page ${pi + 1}:`, ordered.map((it) => it.name).join(' | '));
  }
  // Some readers (PDF Reader Pro among them, it seems) tab through the form's
  // field list instead, so put that list in the same order. A radio group is
  // one field with two buttons; it goes where its first button is.
  const fieldsArr = form.acroForm.dict.lookup(K('Fields'));
  const topField = (ref) => {
    let d = doc.context.lookup(ref);
    for (let p = d.lookup(K('Parent')); p; p = d.lookup(K('Parent'))) d = p;
    return d;
  };
  const seen = new Set(), newFields = [];
  for (const it of tabOrder) {
    const top = topField(it.ref);
    const ref = fieldsArr.asArray().find((r) => doc.context.lookup(r) === top);
    if (ref && !seen.has(ref.toString())) { seen.add(ref.toString()); newFields.push(ref); }
  }
  for (const r of fieldsArr.asArray()) if (!seen.has(r.toString())) newFields.push(r);
  form.acroForm.dict.set(K('Fields'), doc.context.obj(newFields));
}

doc.setTitle('Commercial Loan Application'); doc.setAuthor(''); doc.setProducer(''); doc.setCreator('');
fs.writeFileSync(out, await doc.save({ updateFieldAppearances: false, useObjectStreams: false }));
console.log('ok');
