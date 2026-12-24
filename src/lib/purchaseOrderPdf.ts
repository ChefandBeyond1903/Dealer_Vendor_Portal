import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { formatMoney } from "@/lib/money";

/* The purchase order layout, taken from the POS. */

type Party = { name: string; address: string; city: string; state: string; zip: string; phone: string };

type Order = {
  number: number;
  createdAt: Date;
  sentAt: Date | null;
  createdBy: string;
  shipTo: string;
  shipVia: string;
  note: string;
  subtotalCents: number;
  freightCents: number | null;
  lines: { modelNumber: string; description: string; quantity: number; unitCostCents: number }[];
  dealer: Party & { email: string; logo: { mime: string; data: Uint8Array } | null };
  vendor: Party & { contactName: string };
};

const GREEN = rgb(61 / 255, 139 / 255, 47 / 255);
const INK = rgb(31 / 255, 38 / 255, 43 / 255);
const GRAY = rgb(115 / 255, 125 / 255, 133 / 255);
const BORDER = rgb(209 / 255, 214 / 255, 217 / 255);
const WHITE = rgb(1, 1, 1);

/** The built-in PDF fonts only cover Latin text; anything else would throw. */
const clean = (s: string) => s.replace(/[−–]/g, "-").replace(/×/g, "x").replace(/[^\x20-\x7E\xA0-\xFF—‘’“”•…]/g, "?");

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of clean(paragraph).split(/\s+/).filter(Boolean)) {
      let rest = word;
      // A single word longer than the column is cut into pieces.
      while (rest.length > 1 && font.widthOfTextAtSize(rest, size) > width) {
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

const place = (p: Party) => [p.city, [p.state, p.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");

export async function purchaseOrderPdf(po: Order): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setTitle(`PO ${po.number}`);
  let logo: PDFImage | null = null;
  if (po.dealer.logo) {
    try {
      logo = po.dealer.logo.mime === "image/png" ? await pdf.embedPng(po.dealer.logo.data) : await pdf.embedJpg(po.dealer.logo.data);
    } catch (err) {
      console.error("Could not embed logo", err);
    }
  }

  const W = 612;
  const H = 792;
  const L = 46;
  const R = 566;
  let page!: PDFPage;

  // Coordinates are measured down from the top of the page.
  const text = (t: string, x: number, top: number, size: number, f = font, color = INK) =>
    page.drawText(clean(t), { x, y: H - top, size, font: f, color });
  const textRight = (t: string, xr: number, top: number, size: number, f = font, color = INK) =>
    text(t, xr - f.widthOfTextAtSize(clean(t), size), top, size, f, color);
  const textCenter = (t: string, xc: number, top: number, size: number, f = font, color = INK) =>
    text(t, xc - f.widthOfTextAtSize(clean(t), size) / 2, top, size, f, color);
  const rect = (x: number, top: number, w: number, h: number, opts: { fill?: typeof GREEN; border?: boolean }) =>
    page.drawRectangle({
      x,
      y: H - top - h,
      width: w,
      height: h,
      ...(opts.fill ? { color: opts.fill } : {}),
      ...(opts.border ? { borderColor: BORDER, borderWidth: 0.75 } : {}),
    });
  const hline = (x1: number, x2: number, top: number, color = BORDER, thickness = 0.75) =>
    page.drawLine({ start: { x: x1, y: H - top }, end: { x: x2, y: H - top }, thickness, color });
  const newPage = () => {
    page = pdf.addPage([W, H]);
  };
  newPage();

  // The dealer on the left, their logo on the right, then the title and boxes.
  let top = 54;
  for (const l of wrap(po.dealer.name.toUpperCase(), bold, 15, 300)) {
    text(l, L, top, 15, bold);
    top += 16;
  }
  top -= 3;
  for (const l of [po.dealer.address, place(po.dealer), po.dealer.phone, po.dealer.email].filter(Boolean)) {
    for (const w of wrap(l, font, 8.5, 176)) {
      text(w, L, top, 8.5, font, GRAY);
      top += 11;
    }
  }
  if (logo) {
    const size = logo.scaleToFit(134, 55);
    page.drawImage(logo, { x: R - size.width, y: H - 36 - size.height, ...size });
  }
  textRight("PURCHASE ORDER", R, 112, 13, bold);

  const metaBox = (x: number, label: string, value: string) => {
    rect(x, 122, 108, 33, { border: true });
    rect(x, 122, 108, 15, { fill: GREEN });
    textCenter(label, x + 54, 133, 7.5, bold, WHITE);
    const size = value.length > 18 ? 7 : 8.5;
    textCenter(value.slice(0, 28), x + 54, 150, size, bold);
  };
  if (po.createdBy) metaBox(230, "CREATED BY", po.createdBy);
  metaBox(344, "P.O. NO.", String(po.number));
  metaBox(458, "DATE", (po.sentAt ?? po.createdAt).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "America/Chicago" }));

  // Vendor and ship-to boxes. Long addresses can't push past the page.
  const boxW = 252;
  const lines = (parts: string[]) =>
    parts
      .filter(Boolean)
      .flatMap((l, i) => wrap(l, i === 0 ? bold : font, 9, boxW - 14).map((w) => ({ w, strong: i === 0 })))
      .slice(0, 12);
  const vendor = lines([po.vendor.name, po.vendor.contactName, po.vendor.address, place(po.vendor), po.vendor.phone && `Phone: ${po.vendor.phone}`]);
  const shipTo = po.shipTo.trim()
    ? lines(po.shipTo.split(/\r?\n/))
    : lines([po.dealer.name, po.dealer.address, place(po.dealer), po.dealer.phone]);
  const boxH = Math.max(75, 30 + (Math.max(vendor.length, shipTo.length) - 1) * 12 + 9);
  const infoBox = (x: number, label: string, body: { w: string; strong: boolean }[]) => {
    rect(x, 173, boxW, boxH, { border: true });
    rect(x, 173, boxW, 15, { fill: GREEN });
    text(label, x + 7, 184, 7.5, bold, WHITE);
    body.forEach((l, i) => text(l.w, x + 7, 203 + i * 12, 9, l.strong ? bold : font));
  };
  infoBox(L, "VENDOR", vendor);
  infoBox(314, po.shipVia ? `SHIP TO — VIA ${po.shipVia.toUpperCase().slice(0, 40)}` : "SHIP TO", shipTo);

  // Items.
  const drawHead = (headTop: number) => {
    rect(L, headTop, R - L, 17, { fill: GREEN });
    text("MODEL #", 52, headTop + 12, 8, bold, WHITE);
    text("DESCRIPTION", 154, headTop + 12, 8, bold, WHITE);
    text("QTY", 400, headTop + 12, 8, bold, WHITE);
    text("RATE", 469, headTop + 12, 8, bold, WHITE);
    text("AMOUNT", 525, headTop + 12, 8, bold, WHITE);
  };
  const headTop = 173 + boxH + 12;
  drawHead(headTop);
  let baseline = headTop + 34;
  for (const item of po.lines) {
    const model = wrap(item.modelNumber, bold, 8.5, 92);
    const description = wrap(item.description, font, 8.5, 235).slice(0, 40);
    const rows = Math.max(description.length, model.length, 1);
    if (baseline + rows * 11 + 6 > H - 90) {
      newPage();
      drawHead(46);
      baseline = 80;
    }
    model.forEach((w, i) => text(w, 52, baseline + i * 11, 8.5, bold));
    description.forEach((w, i) => text(w, 154, baseline + i * 11, 8.5));
    textCenter(String(item.quantity), 413.5, baseline, 9);
    textRight(formatMoney(item.unitCostCents), 490, baseline, 9);
    textRight(formatMoney(item.quantity * item.unitCostCents), 560, baseline, 9, bold);
    const last = baseline + (rows - 1) * 11;
    hline(L, R, last + 11, BORDER, 0.5);
    baseline = last + 28;
  }

  // Totals on the right, the message to the vendor beside them.
  const message = po.note.trim() ? wrap(po.note.trim(), font, 8.5, 300) : [];
  if (baseline + Math.max(60, message.length * 11 + 20) + 90 > H - 40) {
    newPage();
    baseline = 60;
  }
  let tTop = baseline - 3;
  const total = (label: string, value: string, size = 9, color = INK) => {
    // Long values ("To be confirmed") push their label left.
    textRight(label, Math.min(490, 552 - bold.widthOfTextAtSize(value, size)), tTop, size - 1, bold, color);
    textRight(value, 560, tTop, size, bold, color);
  };
  total("SUBTOTAL", formatMoney(po.subtotalCents), 9.5);
  tTop += 14;
  total("SHIPPING", po.freightCents === null ? "To be confirmed" : po.freightCents === 0 ? "Free" : formatMoney(po.freightCents));
  tTop += 8;
  hline(396, R, tTop);
  tTop += 14;
  total("TOTAL", formatMoney(po.subtotalCents + (po.freightCents ?? 0)), 11.5, GREEN);

  if (message.length) {
    let mTop = baseline - 3;
    text("MESSAGE TO VENDOR", L, mTop, 8, bold, GRAY);
    mTop += 13;
    for (const l of message) {
      text(l, L, mTop, 8.5);
      mTop += 11;
    }
    tTop = Math.max(tTop, mTop);
  }

  const sigTop = tTop + 50;
  hline(L, 256, sigTop, INK);
  hline(306, 446, sigTop, INK);
  text("Approved By", L, sigTop + 11, 8, bold, GRAY);
  text("Date", 306, sigTop + 11, 8, bold, GRAY);
  let nTop = sigTop + 30;
  for (const l of wrap("Please confirm stock and pricing by reply, and include the PO number on all correspondence and BOLs.", font, 7.5, R - L)) {
    text(l, L, nTop, 7.5, font, GRAY);
    nTop += 10;
  }

  return pdf.save();
}
