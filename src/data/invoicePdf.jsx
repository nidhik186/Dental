// Makes an A4 PDF of an invoice in the browser, exactly as it prints.
// The paper is drawn off-screen, turned into a picture, and placed on one PDF page.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import InvoicePaper from '../components/InvoicePaper.jsx';
import { normalizeInvoice } from './invoice.js';

const A4 = [595.28, 841.89]; // points

// A minimal PDF holding one full-page JPEG.
function pdfWithImage(jpeg, w, h) {
  const enc = new TextEncoder();
  const scale = Math.min(A4[0] / w, A4[1] / h); // a very long invoice is shrunk to fit the page
  const [iw, ih] = [w * scale, h * scale];
  const draw = `q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${((A4[0] - iw) / 2).toFixed(2)} ${(A4[1] - ih).toFixed(2)} cm /Im0 Do Q`;
  const parts = [];
  const offsets = [];
  let size = 0;
  const add = (x) => {
    const bytes = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(bytes);
    size += bytes.length;
  };
  const obj = (n, head, body) => {
    offsets[n] = size;
    add(`${n} 0 obj\n${head}\n`);
    if (body) {
      add('stream\n');
      add(body);
      add('\nendstream\n');
    }
    add('endobj\n');
  };
  add('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4[0]} ${A4[1]}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  obj(5, `<< /Length ${draw.length} >>`, draw);
  const xref = size;
  add(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => String(offsets[n]).padStart(10, '0') + ' 00000 n \n').join('')}`);
  add(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

export async function invoicePdf(inv, patients = []) {
  const { default: html2canvas } = await import('html2canvas-pro');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;background:#fff';
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<InvoicePaper inv={normalizeInvoice(inv)} patientList={patients} />));
    const paper = host.querySelector('.inv-paper');
    paper.style.boxShadow = 'none';
    paper.style.borderRadius = '0';
    paper.style.margin = '0';
    const canvas = await html2canvas(paper, { scale: 2.5, backgroundColor: '#ffffff', logging: false });
    const jpeg = await new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Could not draw the invoice'))), 'image/jpeg', 0.9));
    const pdf = pdfWithImage(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height);
    const who = String(inv.name || '').trim().replace(/[^\p{L}\p{N}]+/gu, '-');
    return new File([pdf], `${inv.id}${who ? '-' + who : ''}.pdf`, { type: 'application/pdf' });
  } finally {
    root.unmount();
    host.remove();
  }
}
