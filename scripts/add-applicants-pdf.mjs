// Adds Co-Applicant 2 and Co-Applicant 3 to the commercial loan application
// PDF, leaving the bank's own pages as they are: a new page 2 for their
// details and joint-intent initials, and two more signature lines on the
// signature page (the FOR BANK USE ONLY block moves down to make room).
//   node scripts/add-applicants-pdf.mjs <original.pdf> <out.pdf>
import fs from 'fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const [src, out] = process.argv.slice(2);
const doc = await PDFDocument.load(fs.readFileSync(src));
const form = doc.getForm();
const B = await doc.embedFont(StandardFonts.HelveticaBold);
const R = await doc.embedFont(StandardFonts.Helvetica);
const black = rgb(0, 0, 0), white = rgb(1, 1, 1), red = rgb(0.93, 0, 0);
const [p1, p2] = doc.getPages();
// Copies of the form's own artwork come from an untouched load of the file,
// so nothing drawn here leaks into them.
const clean = await PDFDocument.load(fs.readFileSync(src));
const [c1, c2] = clean.getPages();

function text(f, name, page, x, y, w, h = 12) {
  const t = form.createTextField(name);
  t.addToPage(page, { x, y, width: w, height: h, borderWidth: 0, font: R });
  return t;
}
function box(name, page, x, y) {
  const c = form.createCheckBox(name);
  c.addToPage(page, { x, y, width: 9, height: 9, borderWidth: 1, borderColor: black, backgroundColor: white });
}
function line(page, x1, x2, y, t = 0.75) {
  page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: t, color: black });
}

// ---------------- page 2 (signatures): make room for 2 more signers ----------------
// Move the FOR BANK USE ONLY block down 80pt, then repeat the second
// "Applicant Signature" row twice in the space it left.
const SHIFT = 80;
const bank = await doc.embedPage(c2, { left: 0, bottom: 150, right: 612, top: 272 });
p2.drawRectangle({ x: 0, y: 150, width: 612, height: 122, color: white });
p2.drawPage(bank, { x: 0, y: 150 - SHIFT });
for (const n of ['Face to Face Interview', 'Phone Interview', 'Applicant Submitted by Fax or Mail',
                 'Applicant Submitted via Email or Internet', 'Originator NMLS ID']) {
  for (const w of form.getField(n).acroField.getWidgets()) {
    const r = w.getRectangle(); w.setRectangle({ ...r, y: r.y - SHIFT });
  }
}
const sigRow = await doc.embedPage(c2, { left: 0, bottom: 331, right: 612, top: 356 });
[1, 2].forEach((k) => {
  const dy = 35 * k;
  p2.drawPage(sigRow, { x: 0, y: 331 - dy });
  // the paper form's signature and date lines are the fields' own borders
  line(p2, 31, 378, 352.6 - dy, 0.6); line(p2, 398, 582, 352.6 - dy, 0.6);
  text(null, `Applicant Signature ${k + 2}`, p2, 31, 353.4 - dy, 347, 13);
  text(null, `Date ${k + 2}`, p2, 398, 353.4 - dy, 184, 13);
  box(`Applicant ${k + 2} authorized credit pull by phone`, p2, 372, 335 - dy);
});

// ---------------- new page: Co-Applicant 2 and Co-Applicant 3 ----------------
const pg = doc.insertPage(1, [612, 1008]);
const title = await doc.embedPage(c1, { left: 0, bottom: 925, right: 612, top: 968 });
pg.drawPage(title, { x: 0, y: 925 });
const ask = await doc.embedPage(c1, { left: 275, bottom: 866, right: 590, top: 894 });
pg.drawPage(ask, { x: 306 - (590 - 275) / 2, y: 866 });
const foot = await doc.embedPage(c2, { left: 30, bottom: 34, right: 220, top: 56 });
pg.drawPage(foot, { x: 30, y: 34 });

const who = ['Co-Applicant 2', 'Co-Applicant 3'];
// joint-intent initials
[166, 446].forEach((cx, i) => {
  line(pg, cx - 48, cx + 48, 845);
  const w = B.widthOfTextAtSize(who[i], 9.5);
  pg.drawText(who[i], { x: cx - w / 2, y: 832, size: 9.5, font: B });
  text(null, `${who[i]} initials`, pg, cx - 46, 846, 92);
});
const ph = (s) => `${s} applied for joint intent by phone`;
let x = 120;
who.forEach((s, i) => {
  pg.drawText(ph(s), { x, y: 815, size: 7.6, font: B, color: red });
  x += B.widthOfTextAtSize(ph(s), 7.6) + 3;
  box(`${s} applied for joint intent by phone`, pg, x, 814);
  x += 22;
});

// section bar
const bar = 'APPLICANT – INDIVIDUAL OR SOLE PROPRIETOR (CONTINUED)';
pg.drawRectangle({ x: 31, y: 789, width: 551, height: 14, color: black });
pg.drawText(bar, { x: 306 - B.widthOfTextAtSize(bar, 10.5) / 2, y: 792.5, size: 10.5, font: B, color: white });

// two columns, the same lines the paper form asks of each applicant
const cols = [{ x: 36, end: 291 }, { x: 296, end: 582 }];
const poss = ['Co-Applicant 2’s', 'Co-Applicant 3’s'];
cols.forEach((c, i) => {
  let y = 770;
  pg.drawText(who[i], { x: c.x, y, size: 9, font: B });
  const rows = ['Name:', `${who[i]} Birthdate`, 'Mailing Address:', 'Physical Address:', 'City/State/Zip:',
                `${poss[i]} SSN#`, 'Cell Phone:', 'Email Address:'];
  const labelW = Math.max(...rows.map((r) => B.widthOfTextAtSize(r, 9)));
  rows.forEach((r) => {
    y -= 15;
    pg.drawText(r, { x: c.x, y, size: 9, font: B });
    const fx = c.x + Math.min(labelW, 92) + 6;
    const lx = Math.max(fx, c.x + B.widthOfTextAtSize(r, 9) + 4);
    line(pg, lx, c.end, y - 2, 0.5);
    text(null, r.startsWith(who[i]) ? r.replace(/[’s]*\s*(SSN)#$/, ' $1').replace(/[:#]/g, '').trim()
                                    : `${who[i]} ${r.replace(/[:#]/g, '').trim()}`, pg, lx, y - 1.5, c.end - lx);
  });
});

doc.setTitle('Commercial Loan Application'); doc.setAuthor(''); doc.setProducer(''); doc.setCreator('');
fs.writeFileSync(out, await doc.save({ updateFieldAppearances: false }));
console.log('ok');
