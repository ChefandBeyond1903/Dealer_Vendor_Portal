import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { formatMoney } from "@/lib/money";
import { documentName } from "@/lib/documents";

type Doc = {
  kind: "QUOTE" | "INVOICE";
  number: number;
  createdAt: Date;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  note: string;
  subtotalCents: number;
  taxBps: number;
  taxCents: number;
  totalCents: number;
  lines: { modelNumber: string; description: string; quantity: number; unitPriceCents: number }[];
};

const PAGE = { width: 612, height: 792, margin: 48 };
const RIGHT = PAGE.width - PAGE.margin;

/** The built-in PDF fonts only cover Latin text; anything else would throw. */
const safe = (text: string) => text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of safe(paragraph).split(" ")) {
      let rest = word;
      // A single word longer than the column is cut into pieces.
      while (font.widthOfTextAtSize(rest, size) > width) {
        let n = rest.length - 1;
        while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), size) > width) n--;
        if (line) lines.push(line);
        line = "";
        lines.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      const next = line ? `${line} ${rest}` : rest;
      if (font.widthOfTextAtSize(next, size) <= width) line = next;
      else {
        lines.push(line);
        line = rest;
      }
    }
    lines.push(line);
  }
  return lines;
}

type Seller = { name: string; phone: string; email: string; address: string; city: string; state: string; zip: string; website: string };

export async function documentPdf(doc: Doc, seller: Seller): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setTitle(documentName(doc));
  let page = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - PAGE.margin;

  const draw = (text: string, x: number, opts: { font?: PDFFont; size?: number; right?: boolean; grey?: boolean } = {}) => {
    const font = opts.font ?? regular;
    const size = opts.size ?? 10;
    const value = safe(text);
    page.drawText(value, {
      x: opts.right ? x - font.widthOfTextAtSize(value, size) : x,
      y,
      size,
      font,
      color: opts.grey ? rgb(0.4, 0.4, 0.4) : rgb(0, 0, 0),
    });
  };
  const rule = () => page.drawLine({ start: { x: PAGE.margin, y }, end: { x: RIGHT, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });
  const header = () => {
    draw("Model #", PAGE.margin, { font: bold });
    draw("Description", 150, { font: bold });
    draw("Qty", 400, { font: bold, right: true });
    draw("Price", 480, { font: bold, right: true });
    draw("Amount", RIGHT, { font: bold, right: true });
    y -= 6;
    rule();
    y -= 14;
  };
  /** Starts a new page if fewer than `need` points are left. */
  const room = (need: number, withHeader = false) => {
    if (y - need >= PAGE.margin) return;
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - PAGE.margin;
    if (withHeader) header();
  };

  draw(seller.name, PAGE.margin, { font: bold, size: 16 });
  draw(documentName(doc).toUpperCase(), RIGHT, { font: bold, size: 16, right: true });
  y -= 18;
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Chicago" }).format(doc.createdAt);
  draw(date, RIGHT, { right: true, grey: true });
  // The dealer's details from Settings, under their name.
  const place = [seller.city, [seller.state, seller.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  for (const part of [seller.address, place, seller.phone, seller.email, seller.website].filter(Boolean)) {
    y -= 13;
    draw(part, PAGE.margin, { grey: true });
  }
  y -= 20;
  draw(doc.kind === "QUOTE" ? "Quote for" : "Bill to", PAGE.margin, { grey: true });
  y -= 14;
  for (const part of [doc.customerName, doc.customerAddress, doc.customerPhone, doc.customerEmail].filter(Boolean)) {
    for (const line of wrap(part, regular, 10, 300)) {
      draw(line, PAGE.margin);
      y -= 13;
    }
  }
  y -= 14;

  header();
  for (const l of doc.lines) {
    const model = wrap(l.modelNumber, regular, 10, 92);
    const description = wrap(l.description, regular, 10, 210);
    const rows = Math.max(model.length, description.length);
    for (let i = 0; i < rows; i++) {
      room(13, true);
      if (model[i]) draw(model[i], PAGE.margin);
      if (description[i]) draw(description[i], 150);
      if (i === 0) {
        draw(String(l.quantity), 400, { right: true });
        draw(formatMoney(l.unitPriceCents), 480, { right: true });
        draw(formatMoney(l.quantity * l.unitPriceCents), RIGHT, { right: true });
      }
      y -= 13;
    }
    y -= 5;
  }

  room(60);
  rule();
  y -= 16;
  const total = (label: string, cents: number, font = regular) => {
    draw(label, 480, { right: true, font });
    draw(formatMoney(cents), RIGHT, { right: true, font });
    y -= 14;
  };
  total("Subtotal", doc.subtotalCents);
  if (doc.taxBps) total(`Tax (${doc.taxBps / 100}%)`, doc.taxCents);
  total("Total", doc.totalCents, bold);

  if (doc.note) {
    y -= 14;
    for (const line of wrap(doc.note, regular, 10, RIGHT - PAGE.margin)) {
      room(13);
      draw(line, PAGE.margin);
      y -= 13;
    }
  }
  return pdf.save();
}
