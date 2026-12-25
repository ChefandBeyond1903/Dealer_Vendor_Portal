import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { formatMoney } from "@/lib/money";
import { documentName, lineNet } from "@/lib/documents";
import { termsLabel } from "@/lib/terms";

/* The quote and invoice layout, taken from the POS's invoice PDF. */

type Doc = {
  kind: "QUOTE" | "INVOICE";
  number: number;
  /** Printed instead of the usual name, for a vendor's own numbering. */
  label?: string;
  createdAt: Date;
  invoiceDate: string;
  dueDate: string;
  termsDays: number;
  customerName: string;
  customerCompany: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  shipAddress: string;
  note: string;
  subtotalCents: number;
  discountCents: number;
  taxBps: number;
  taxCents: number;
  shippingCents: number;
  ccFeeBps: number;
  ccFeeCents: number;
  totalCents: number;
  amountPaidCents: number;
  lines: { modelNumber: string; description: string; quantity: number; unitPriceCents: number; discountCents: number }[];
};

type Seller = {
  name: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  website: string;
  invoiceFinePrint: string;
  quoteFinePrint: string;
  quoteTerms: string;
};

const GREEN = rgb(61 / 255, 139 / 255, 47 / 255);
const WHITE = rgb(1, 1, 1);
const GRAY = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.85, 0.86, 0.88);
const INK = rgb(0.12, 0.14, 0.18);

/** The built-in PDF fonts only cover Latin text; anything else would throw. */
const clean = (s: string) => s.replace(/[−–]/g, "-").replace(/×/g, "x").replace(/[^\x20-\x7E\xA0-\xFF—‘’“”•…]/g, "?");

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of clean(paragraph).split(/\s+/).filter(Boolean)) {
      let rest = word;
      // A single word longer than the column is cut into pieces.
      while (font.widthOfTextAtSize(rest, size) > width) {
        let n = rest.length - 1;
        while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), size) > width) n--;
        if (line) out.push(line);
        line = "";
        out.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      const next = line ? `${line} ${rest}` : rest;
      if (font.widthOfTextAtSize(next, size) <= width) line = next;
      else {
        out.push(line);
        line = rest;
      }
    }
    out.push(line);
  }
  return out;
}

const calendarDay = (day: string) => new Date(day).toLocaleDateString("en-US", { timeZone: "UTC" });

export async function documentPdf(doc: Doc, seller: Seller, logo: { mime: string; data: Uint8Array } | null): Promise<Uint8Array> {
  const isQuote = doc.kind === "QUOTE";
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const name = doc.label ?? documentName(doc);
  pdf.setTitle(name);
  let image: PDFImage | null = null;
  if (logo) {
    // Checked at upload; if it still fails, the document prints without it.
    try {
      image = logo.mime === "image/png" ? await pdf.embedPng(logo.data) : await pdf.embedJpg(logo.data);
    } catch (err) {
      console.error("Could not embed logo", err);
    }
  }

  const W = 612;
  const H = 792;
  const M = 40;
  const right = W - M;
  let page!: PDFPage;
  let y = 0;

  const text = (t: string, x: number, size: number, f = font, color = INK) => page.drawText(clean(t), { x, y, size, font: f, color });
  const textRight = (t: string, xr: number, size: number, f = font, color = INK) => {
    const c = clean(t);
    page.drawText(c, { x: xr - f.widthOfTextAtSize(c, size), y, size, font: f, color });
  };

  const modelX = M + 8;
  const descX = M + 112;
  const qtyR = right - 158;
  const rateR = right - 86;
  const amtR = right - 8;
  const descW = qtyR - 34 - descX;

  const drawHead = () => {
    page.drawRectangle({ x: M, y: y - 7, width: right - M, height: 22, color: GREEN });
    text("MODEL #", modelX, 8.5, bold, WHITE);
    text("DESCRIPTION", descX, 8.5, bold, WHITE);
    textRight("QTY", qtyR, 8.5, bold, WHITE);
    textRight("RATE", rateR, 8.5, bold, WHITE);
    textRight("AMOUNT", amtR, 8.5, bold, WHITE);
    y -= 26;
  };
  const newPage = (first = false) => {
    page = pdf.addPage([W, H]);
    y = H - 44;
    if (first) return;
    page.drawRectangle({ x: 0, y: H - 10, width: W, height: 10, color: GREEN });
    text(`${name} (continued)`, M, 10, bold, GRAY);
    y -= 26;
  };
  const ensure = (needed: number) => {
    if (y - needed < M + 20) newPage();
  };

  newPage(true);

  // Top: the dealer's details on the left, their logo on the right.
  const logoBox = image ? image.scaleToFit(190, 70) : null;
  if (image && logoBox) page.drawImage(image, { x: right - logoBox.width, y: y - logoBox.height + 12, ...logoBox });
  for (const l of wrap(seller.name, bold, 10.5, 280)) {
    text(l, M, 10.5, bold);
    y -= 14;
  }
  const place = [seller.city, [seller.state, seller.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  for (const part of [seller.address, place, seller.phone, seller.email, seller.website].filter(Boolean)) {
    for (const l of wrap(part, font, 9.5, 280)) {
      text(l, M, 9.5);
      y -= 12.5;
    }
  }
  y = Math.min(y, H - 44 - (logoBox?.height ?? 0) + 12) - 22;

  // Bill to / Ship to on the left, the number box on the right.
  const partyTop = y;
  const colW = 150;
  const business = doc.customerCompany || doc.customerName;
  const contact = doc.customerCompany ? `Attn: ${doc.customerName}` : "";
  const drawParty = (title: string, address: string, x: number) => {
    let yy = partyTop;
    page.drawText(title, { x, y: yy, size: 9, font: bold, color: INK });
    yy -= 15;
    const parts: [string, PDFFont][] = [[business, bold], [contact, font], [doc.customerPhone, font], [address, font]];
    for (const [part, f] of parts) {
      if (!part) continue;
      for (const l of wrap(part, f, 9.5, colW)) {
        page.drawText(l, { x, y: yy, size: 9.5, font: f, color: INK });
        yy -= 12.5;
      }
    }
    return yy;
  };
  const billEnd = drawParty(isQuote ? "QUOTE FOR" : "BILL TO", doc.customerAddress, M);
  const shipEnd = drawParty("SHIP TO", doc.shipAddress || doc.customerAddress, M + colW + 14);

  const bx = 372;
  const band = (top: number, h: number, title: string, parts: [string, string][] = []) => {
    page.drawRectangle({ x: bx, y: top - h, width: right - bx, height: h, color: GREEN });
    let x = bx + 8;
    const ty = top - h / 2 - 4;
    if (title) page.drawText(title, { x, y: ty, size: 13, font: bold, color: WHITE });
    for (const [k, v] of parts) {
      page.drawText(k, { x, y: ty, size: 8.5, font: bold, color: WHITE });
      x += bold.widthOfTextAtSize(k, 8.5) + 4;
      page.drawText(clean(v), { x, y: ty, size: 8.5, font, color: WHITE });
      x += font.widthOfTextAtSize(clean(v), 8.5) + 12;
    }
  };
  const date = doc.invoiceDate
    ? calendarDay(doc.invoiceDate)
    : doc.createdAt.toLocaleDateString("en-US", { timeZone: "America/Chicago" });
  band(partyTop + 12, 28, name.toUpperCase());
  if (isQuote) {
    const from = doc.invoiceDate ? Date.parse(doc.invoiceDate) : doc.createdAt.getTime();
    band(partyTop - 20, 24, "", [
      ["DATE", date],
      ["VALID UNTIL", calendarDay(new Date(from + 30 * 86_400_000).toISOString().slice(0, 10))],
    ]);
  } else {
    band(partyTop - 20, 24, "", [["DATE", date], ["TERMS", termsLabel(doc.termsDays)]]);
    band(partyTop - 50, 24, "", [["DUE DATE", doc.dueDate ? calendarDay(doc.dueDate) : date]]);
  }
  y = Math.min(billEnd, shipEnd, partyTop - (isQuote ? 44 : 74)) - 14;
  page.drawRectangle({ x: M, y, width: bx - M - 8, height: 4, color: GREEN });
  y -= 24;

  if (doc.note) {
    for (const l of wrap(doc.note, font, 9, right - M)) {
      ensure(12);
      text(l, M, 9, font, GRAY);
      y -= 12;
    }
    y -= 6;
  }

  // Items.
  ensure(70);
  drawHead();
  for (const item of doc.lines) {
    const model = wrap(item.modelNumber, bold, 9.5, descX - modelX - 8);
    const description = wrap(item.description, font, 9.5, descW);
    const rows = Math.max(model.length, description.length);
    for (let i = 0; i < rows; i++) {
      if (y - 16 < M + 20) {
        newPage();
        drawHead();
      }
      if (model[i]) text(model[i], modelX, 9.5, bold);
      if (description[i]) text(description[i], descX, 9.5);
      if (i === 0) {
        textRight(String(item.quantity), qtyR, 9.5);
        textRight(formatMoney(item.unitPriceCents), rateR, 9.5);
        textRight(formatMoney(lineNet(item)), amtR, 9.5);
      }
      y -= 12.5;
    }
    if (item.discountCents > 0) {
      ensure(11);
      text(`Discount on this line: - ${formatMoney(item.discountCents)}`, descX, 8, font, GRAY);
      y -= 11;
    }
    y -= 4;
    page.drawLine({ start: { x: M, y: y + 2 }, end: { x: right, y: y + 2 }, thickness: 0.5, color: LINE });
    y -= 10;
  }

  // Totals on the right, fine print beside them.
  const rows: [string, string][] = [["SUBTOTAL", formatMoney(doc.subtotalCents)]];
  if (doc.discountCents) rows.push(["DISCOUNT", `-${formatMoney(doc.discountCents)}`]);
  rows.push([`TAX${doc.taxBps ? ` (${doc.taxBps / 100}%)` : ""}`, formatMoney(doc.taxCents)]);
  if (doc.shippingCents) rows.push(["SHIPPING", formatMoney(doc.shippingCents)]);
  if (doc.ccFeeCents) rows.push([`CARD FEE (${doc.ccFeeBps / 100}%)`, formatMoney(doc.ccFeeCents)]);
  rows.push(["TOTAL", formatMoney(doc.totalCents)]);
  if (!isQuote && doc.amountPaidCents) rows.push(["PAID", `-${formatMoney(doc.amountPaidCents)}`]);

  const finePrint = isQuote ? seller.quoteFinePrint : seller.invoiceFinePrint;
  const fine = finePrint ? wrap(finePrint, font, 8, 270) : [];
  const savedCents = doc.discountCents;
  const totalsHeight = rows.length * 17 + 54 + (savedCents ? 22 : 0);
  ensure(Math.max(totalsHeight, fine.length * 10.5 + 8) + 10);
  y -= 6;
  const top = y;

  const tx = 340;
  for (const [label, value] of rows) {
    text(label, tx + 4, 9.5);
    textRight(value, amtR, 9.5);
    y -= 17;
  }
  y -= 10;
  const balance = doc.totalCents - doc.amountPaidCents;
  page.drawRectangle({ x: tx, y: y - 12, width: right - tx, height: 32, color: GREEN });
  page.drawText(isQuote ? "ESTIMATED TOTAL" : balance > 0 ? "TOTAL DUE" : "PAID IN FULL", { x: tx + 8, y: y - 1, size: 10, font, color: WHITE });
  textRight(formatMoney(!isQuote && balance > 0 ? balance : doc.totalCents), amtR + 2, 15, bold, WHITE);
  let totalsEnd = y - 24;
  if (savedCents) {
    y -= 30;
    textRight(`${isQuote ? "You save" : "You saved"} ${formatMoney(savedCents)}`, amtR + 2, 10, bold, GREEN);
    totalsEnd = y - 8;
  }

  y = top;
  for (const l of fine) {
    text(l, M, 8);
    y -= 10.5;
  }
  y = Math.min(y, totalsEnd) - 14;

  ensure(16);
  text(isQuote ? "Thank you for your interest!" : "Thank you for your business!", M, 10, bold, GREEN);

  // Terms & conditions across the full width, onto more pages if needed.
  if (isQuote && seller.quoteTerms) {
    y -= 22;
    for (const raw of seller.quoteTerms.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const heading = line.endsWith(":");
      const bullet = line.startsWith("- ");
      const size = heading ? 7 : 6.5;
      const indent = bullet ? 6 : 0;
      if (heading) {
        y -= 4;
        ensure(24);
      }
      for (const l of wrap(bullet ? `• ${line.slice(2)}` : line, heading ? bold : font, size, right - M - indent)) {
        ensure(size + 2);
        text(l, M + indent, size, heading ? bold : font);
        y -= size + 2;
      }
    }
  }

  return pdf.save();
}
