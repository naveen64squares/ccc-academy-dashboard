import { jsPDF } from 'jspdf';
import {
  ATTENDANCE_STATUS_LABELS,
  CLASS_TYPE_LABELS,
  formatDate,
  sanitizeWhatsAppPhone,
} from './format';
import type { AttendanceLog, Coach, CurrencyCode, Student } from '../types/database';
import { getParentSalutation } from '../utils/whatsapp';

export interface CompletionReportPdfParams {
  student: Student;
  coach?: Coach;
  completedLogs: AttendanceLog[];
  packageSize: number;
  batchStartDate?: string | null;
}

export interface InvoicePdfParams {
  student: Student;
  coach?: Coach;
  completedLogs: AttendanceLog[];
  packageSize: number;
  batchStartDate?: string | null;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  amount: number;
  discountPercent?: number;
  currency: CurrencyCode;
  paymentDetails: string;
  notes?: string;
}

const NAVY: [number, number, number] = [15, 23, 42];
const GOLD: [number, number, number] = [217, 119, 6];
const SLATE_700: [number, number, number] = [51, 65, 85];
const SLATE_500: [number, number, number] = [100, 116, 139];
const SLATE_200: [number, number, number] = [226, 232, 240];
const SLATE_50: [number, number, number] = [248, 250, 252];
const EMERALD_700: [number, number, number] = [4, 120, 87];
const WHITE: [number, number, number] = [255, 255, 255];

/**
 * Formats currency amounts safely for standard jsPDF Helvetica font (no ₹ glyph).
 */
export function formatPdfCurrency(amount: number, currency: CurrencyCode): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const formatted = safeAmount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${currency} ${formatted}`;
}

function slugifyFileName(name: string): string {
  return (
    name
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Student'
  );
}

/**
 * Attempts to load /ccc-logo.png and recolor it pure white for the dark PDF header.
 * Returns null gracefully if the image cannot be loaded.
 */
async function loadWhiteLogoDataUrl(): Promise<{ dataUrl: string; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 400;
        canvas.height = img.naturalHeight || 126;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        // Convert non-transparent pixels to pure white for crisp contrast on navy header
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] > 20) {
            d[i] = 255;
            d[i + 1] = 255;
            d[i + 2] = 255;
          }
        }
        ctx.putImageData(imgData, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = '/ccc-logo.png';
  });
}

async function drawBrandedHeader(
  doc: jsPDF,
  docLabel: string,
  subLabel: string,
) {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Solid dark navy banner
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 34, 'F');

  // Gold accent bar along bottom of header
  doc.setFillColor(...GOLD);
  doc.rect(0, 34, pageWidth, 2, 'F');

  const logo = await loadWhiteLogoDataUrl();
  if (logo) {
    const targetH = 18;
    const targetW = (logo.width / logo.height) * targetH;
    doc.addImage(logo.dataUrl, 'PNG', 14, 8, Math.min(targetW, 64), targetH);
  } else {
    doc.setTextColor(...WHITE);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('COIMBATORE CHESS CENTRE', 14, 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text('coimbatorechesscentre.com', 14, 23);
  }

  // Right-side document title
  doc.setTextColor(...WHITE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(docLabel, pageWidth - 14, 16, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(251, 191, 36); // soft gold
  doc.text(subLabel, pageWidth - 14, 23, { align: 'right' });

  doc.setTextColor(...SLATE_500);
  doc.setFontSize(8);
  doc.text('coimbatorechesscentre.com', pageWidth - 14, 29, { align: 'right' });
}

function drawFooter(doc: jsPDF, note: string) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(...SLATE_200);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 16, pageWidth - 14, pageHeight - 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_500);
    doc.text(note, 14, pageHeight - 10);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 14, pageHeight - 10, { align: 'right' });
  }
}

export async function downloadClassCompletionReportPdf({
  student,
  coach,
  completedLogs,
  packageSize,
  batchStartDate,
}: CompletionReportPdfParams): Promise<string> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageWidth - marginX * 2;

  const coachDisplay = coach
    ? `${coach.title ? coach.title + ' ' : ''}${coach.name}`
    : 'Unassigned';

  const generatedOn = new Date().toISOString().slice(0, 10);

  await drawBrandedHeader(
    doc,
    'CLASS COMPLETION REPORT',
    `Generated ${formatDate(generatedOn)}`,
  );

  let y = 44;

  // Student & Package Summary Box
  doc.setFillColor(...SLATE_50);
  doc.setDrawColor(...SLATE_200);
  doc.roundedRect(marginX, y, contentW, 34, 2, 2, 'FD');

  const col1X = marginX + 5;
  const col2X = marginX + contentW / 2 + 3;

  const drawMeta = (x: number, rowY: number, label: string, value: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_500);
    doc.text(label.toUpperCase(), x, rowY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...NAVY);
    doc.text(value, x, rowY + 4.5);
  };

  drawMeta(
    col1X,
    y + 7,
    'Student Name',
    student.student_code ? `${student.full_name} (${student.student_code})` : student.full_name,
  );
  drawMeta(col2X, y + 7, 'Assigned Coach', coachDisplay);

  drawMeta(
    col1X,
    y + 19,
    'Program / Fee Plan',
    `${CLASS_TYPE_LABELS[student.class_type]} · ${student.fee_plan}`,
  );
  drawMeta(
    col2X,
    y + 19,
    'Batch Start / Package',
    `${batchStartDate ? formatDate(batchStartDate) : 'Not set'}  |  ${packageSize} Classes`,
  );

  y += 42;

  // Quick Progress Strip
  doc.setFillColor(...NAVY);
  doc.roundedRect(marginX, y, contentW, 13, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...WHITE);
  doc.text(
    `Completed Classes: ${completedLogs.length} / ${packageSize}`,
    marginX + 5,
    y + 8.3,
  );

  const dateRangeText =
    completedLogs.length > 0
      ? `${formatDate(completedLogs[0].session_date)}  to  ${formatDate(
          completedLogs[completedLogs.length - 1].session_date,
        )}`
      : 'No completed sessions found in range';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(251, 191, 36);
  doc.text(dateRangeText, pageWidth - marginX - 5, y + 8.3, { align: 'right' });

  y += 20;

  // Table Header (date-only for parent-facing report — no session time)
  const colIdxW = 12;
  const colDateW = 40;
  const colStatusW = 30;
  const colNotesW = contentW - (colIdxW + colDateW + colStatusW);

  const drawTableHeader = (topY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(...SLATE_200);
    doc.rect(marginX, topY, contentW, 8.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_500);
    doc.text('#', marginX + 3, topY + 5.6);
    doc.text('SESSION DATE', marginX + colIdxW + 2, topY + 5.6);
    doc.text('STATUS', marginX + colIdxW + colDateW + 2, topY + 5.6);
    doc.text('NOTES', marginX + colIdxW + colDateW + colStatusW + 2, topY + 5.6);
  };

  drawTableHeader(y);
  y += 8.5;

  if (completedLogs.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...SLATE_500);
    doc.text(
      'No completed (Present) attendance logs found for the selected start date.',
      marginX + 4,
      y + 9,
    );
    y += 16;
  } else {
    completedLogs.forEach((log, idx) => {
      const noteText = (log.notes ?? '').trim() || '—';
      const wrappedNote = doc.splitTextToSize(noteText, colNotesW - 4) as string[];
      const rowH = Math.max(8, wrappedNote.length * 4.5 + 3.5);

      if (y + rowH > pageHeight - 28) {
        doc.addPage();
        y = 18;
        drawTableHeader(y);
        y += 8.5;
      }

      if (idx % 2 === 1) {
        doc.setFillColor(...SLATE_50);
        doc.rect(marginX, y, contentW, rowH, 'F');
      }

      doc.setDrawColor(...SLATE_200);
      doc.setLineWidth(0.2);
      doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...SLATE_500);
      doc.text(String(idx + 1), marginX + 3, y + 5.5);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...NAVY);
      doc.text(formatDate(log.session_date), marginX + colIdxW + 2, y + 5.5);

      doc.setTextColor(...EMERALD_700);
      doc.setFont('helvetica', 'bold');
      doc.text(
        ATTENDANCE_STATUS_LABELS[log.status] ?? 'Present',
        marginX + colIdxW + colDateW + 2,
        y + 5.5,
      );

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...SLATE_700);
      doc.text(wrappedNote, marginX + colIdxW + colDateW + colStatusW + 2, y + 5.5);

      y += rowH;
    });
  }

  // Bottom Status Note
  if (y + 24 > pageHeight - 20) {
    doc.addPage();
    y = 20;
  }
  y += 10;
  doc.setFillColor(254, 243, 199); // amber-100
  doc.setDrawColor(245, 158, 11);
  doc.roundedRect(marginX, y, contentW, 14, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(146, 64, 14);
  const statusMsg =
    completedLogs.length >= packageSize
      ? `Package of ${packageSize} classes is complete. Please renew to continue uninterrupted coaching sessions.`
      : `${completedLogs.length} of ${packageSize} classes completed. Current remaining balance: ${student.balance_classes} classes.`;
  doc.text(statusMsg, marginX + 5, y + 8.5);

  drawFooter(
    doc,
    'Coimbatore Chess Centre · coimbatorechesscentre.com · Official Class Completion Report',
  );

  const fileName = `CCC_Completion_Report_${slugifyFileName(student.full_name)}_${generatedOn}.pdf`;
  doc.save(fileName);
  return fileName;
}

export async function downloadInvoicePdf({
  student,
  coach,
  completedLogs,
  packageSize,
  batchStartDate,
  invoiceNumber,
  issueDate,
  dueDate,
  amount,
  discountPercent = 0,
  currency,
  paymentDetails,
  notes,
}: InvoicePdfParams): Promise<string> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentW = pageWidth - marginX * 2;

  await drawBrandedHeader(doc, 'INVOICE', invoiceNumber);

  let y = 46;

  // Billed To & Invoice Details two-column layout
  const halfW = (contentW - 6) / 2;

  doc.setFillColor(...SLATE_50);
  doc.setDrawColor(...SLATE_200);
  doc.roundedRect(marginX, y, halfW, 38, 2, 2, 'FD');
  doc.roundedRect(marginX + halfW + 6, y, halfW, 38, 2, 2, 'FD');

  // Left: Billed To
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_500);
  doc.text('BILLED TO', marginX + 5, y + 7);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...NAVY);
  doc.text(student.full_name, marginX + 5, y + 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE_700);
  let leftY = y + 19.5;
  if (student.parent_name) {
    doc.text(`Parent: ${student.parent_name}`, marginX + 5, leftY);
    leftY += 4.8;
  }
  const phoneDisplay = student.parent_phone || student.phone;
  if (phoneDisplay) {
    doc.text(`WhatsApp / Phone: ${phoneDisplay}`, marginX + 5, leftY);
    leftY += 4.8;
  }
  const emailDisplay = student.parent_email || student.email;
  if (emailDisplay) {
    doc.text(`Email: ${emailDisplay}`, marginX + 5, leftY);
  }

  // Right: Invoice Metadata
  const rx = marginX + halfW + 11;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_500);
  doc.text('INVOICE DETAILS', rx, y + 7);

  const drawKv = (rowY: number, k: string, v: string, valueBold = false) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_500);
    doc.text(k, rx, rowY);

    doc.setFont('helvetica', valueBold ? 'bold' : 'normal');
    doc.setTextColor(...NAVY);
    doc.text(v, marginX + contentW - 5, rowY, { align: 'right' });
  };

  drawKv(y + 14, 'Invoice Number:', invoiceNumber, true);
  drawKv(y + 20, 'Issue Date:', formatDate(issueDate));
  drawKv(y + 26, 'Due Date:', formatDate(dueDate), true);
  drawKv(y + 32, 'Currency:', currency);

  y += 48;

  // Itemized Fee Table
  doc.setFillColor(...NAVY);
  doc.rect(marginX, y, contentW, 9.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...WHITE);
  doc.text('DESCRIPTION', marginX + 4, y + 6.2);
  doc.text('QTY', marginX + contentW - 52, y + 6.2, { align: 'right' });
  doc.text('AMOUNT', marginX + contentW - 4, y + 6.2, { align: 'right' });

  y += 9.5;

  const coachDisplay = coach
    ? `${coach.title ? coach.title + ' ' : ''}${coach.name}`
    : 'Academy Coach';
  const descTitle = `${CLASS_TYPE_LABELS[student.class_type]} — ${student.fee_plan} (${packageSize} Classes)`;
  const descLines: string[] = [
    `Student: ${student.full_name}  |  Coach: ${coachDisplay}`,
  ];
  if (batchStartDate) {
    descLines.push(`Batch Start Date: ${formatDate(batchStartDate)}`);
  }
  if (completedLogs.length > 0) {
    descLines.push(
      `Previous Cycle Completed: ${completedLogs.length} classes (${formatDate(
        completedLogs[0].session_date,
      )} to ${formatDate(completedLogs[completedLogs.length - 1].session_date)})`,
    );
  }

  const rowH = 12 + descLines.length * 4.8;
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...SLATE_200);
  doc.rect(marginX, y, contentW, rowH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...NAVY);
  doc.text(descTitle, marginX + 4, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_500);
  descLines.forEach((line, i) => {
    doc.text(line, marginX + 4, y + 12.5 + i * 4.8);
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('1', marginX + contentW - 52, y + 7, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.text(formatPdfCurrency(amount, currency), marginX + contentW - 4, y + 7, {
    align: 'right',
  });

  y += rowH + 6;

  const safeAmount = Math.max(0, Number(amount) || 0);
  const safeDiscountPercent = Number.isFinite(Number(discountPercent))
    ? Math.min(100, Math.max(0, Number(discountPercent)))
    : 0;
  const discountAmount = Number(((safeAmount * safeDiscountPercent) / 100).toFixed(2));
  const totalDue = Math.max(0, Number((safeAmount - discountAmount).toFixed(2)));

  // Total Box (with optional Subtotal / Discount breakdown when discountPercent > 0)
  const totalBoxW = 86;
  const totalBoxX = marginX + contentW - totalBoxW;

  if (safeDiscountPercent > 0) {
    doc.setFillColor(...SLATE_50);
    doc.setDrawColor(...SLATE_200);
    doc.roundedRect(totalBoxX, y, totalBoxW, 17, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_500);
    doc.text('Subtotal', totalBoxX + 5, y + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...NAVY);
    doc.text(formatPdfCurrency(safeAmount, currency), totalBoxX + totalBoxW - 5, y + 6.5, {
      align: 'right',
    });

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...EMERALD_700);
    doc.text(`Discount (${safeDiscountPercent}%)`, totalBoxX + 5, y + 12.8);
    doc.setFont('helvetica', 'bold');
    doc.text(`-${formatPdfCurrency(discountAmount, currency)}`, totalBoxX + totalBoxW - 5, y + 12.8, {
      align: 'right',
    });

    y += 19;
  }

  doc.setFillColor(...NAVY);
  doc.roundedRect(totalBoxX, y, totalBoxW, 14, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(251, 191, 36);
  doc.text(safeDiscountPercent > 0 ? 'BALANCE DUE' : 'TOTAL DUE', totalBoxX + 5, y + 8.8);

  doc.setFontSize(11.5);
  doc.setTextColor(...WHITE);
  doc.text(formatPdfCurrency(totalDue, currency), totalBoxX + totalBoxW - 5, y + 9, {
    align: 'right',
  });

  y += 24;

  const pageHeight = doc.internal.pageSize.getHeight();
  const bottomLimit = pageHeight - 22;

  type StructuredLine =
    | { kind: 'spacer'; height: number }
    | { kind: 'heading'; text: string; lines: string[] }
    | { kind: 'bullet'; text: string; lines: string[] }
    | { kind: 'text'; text: string; lines: string[] };

  const LINE_H = 4.6;
  const SPACER_H = 2.6;
  const BULLET_INDENT = 4.2;

  const layoutStructuredText = (raw: string, maxWidth: number): { items: StructuredLine[]; height: number } => {
    doc.setFontSize(8.5);
    const items: StructuredLine[] = [];
    let totalH = 0;
    const rawLines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

    for (const line of rawLines) {
      const trimmed = line.trim();
      if (!trimmed) {
        items.push({ kind: 'spacer', height: SPACER_H });
        totalH += SPACER_H;
        continue;
      }

      const bulletMatch = trimmed.match(/^(?:[•·●▪\-*])\s+(.*)$/);
      if (bulletMatch) {
        doc.setFont('helvetica', 'normal');
        const wrapped = doc.splitTextToSize(bulletMatch[1].trim(), maxWidth - BULLET_INDENT) as string[];
        items.push({ kind: 'bullet', text: bulletMatch[1].trim(), lines: wrapped });
        totalH += wrapped.length * LINE_H + 0.6;
        continue;
      }

      if (trimmed.endsWith(':') && trimmed.length <= 42) {
        doc.setFont('helvetica', 'bold');
        const wrapped = doc.splitTextToSize(trimmed, maxWidth) as string[];
        items.push({ kind: 'heading', text: trimmed, lines: wrapped });
        totalH += wrapped.length * LINE_H + 0.5;
        continue;
      }

      doc.setFont('helvetica', 'normal');
      const wrapped = doc.splitTextToSize(trimmed, maxWidth) as string[];
      items.push({ kind: 'text', text: trimmed, lines: wrapped });
      totalH += wrapped.length * LINE_H;
    }

    return { items, height: totalH };
  };

  const drawStructuredText = (items: StructuredLine[], x: number, startY: number, bulletColor: [number, number, number]) => {
    let cursorY = startY;
    doc.setFontSize(8.5);

    for (const item of items) {
      if (item.kind === 'spacer') {
        cursorY += item.height;
        continue;
      }

      if (item.kind === 'heading') {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...NAVY);
        doc.text(item.lines, x, cursorY);
        cursorY += item.lines.length * LINE_H + 0.5;
        continue;
      }

      if (item.kind === 'bullet') {
        doc.setFillColor(...bulletColor);
        doc.circle(x + 1.4, cursorY - 0.9, 0.7, 'F');
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...SLATE_700);
        doc.text(item.lines, x + BULLET_INDENT, cursorY);
        cursorY += item.lines.length * LINE_H + 0.6;
        continue;
      }

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...SLATE_700);
      doc.text(item.lines, x, cursorY);
      cursorY += item.lines.length * LINE_H;
    }

    return cursorY;
  };

  // Payment Details Card
  if (paymentDetails && paymentDetails.trim()) {
    const payLayout = layoutStructuredText(paymentDetails.trim(), contentW - 10);
    const payCardH = Math.max(24, payLayout.height + 14.5);

    if (y + payCardH > bottomLimit) {
      doc.addPage();
      y = 20;
    }

    doc.setFillColor(...SLATE_50);
    doc.setDrawColor(...SLATE_200);
    doc.roundedRect(marginX, y, contentW, payCardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...GOLD);
    doc.text('PAYMENT DETAILS', marginX + 5, y + 6.8);

    drawStructuredText(payLayout.items, marginX + 5, y + 12.6, GOLD);

    y += payCardH + 8;
  }

  // Invoice Notes / Terms & Conditions Card
  if (notes && notes.trim()) {
    const noteLayout = layoutStructuredText(notes.trim(), contentW - 10);
    const noteCardH = Math.max(20, noteLayout.height + 14);

    if (y + noteCardH > bottomLimit) {
      doc.addPage();
      y = 20;
    }

    doc.setFillColor(...WHITE);
    doc.setDrawColor(...SLATE_200);
    doc.roundedRect(marginX, y, contentW, noteCardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_500);
    doc.text('NOTES', marginX + 5, y + 6.8);

    drawStructuredText(noteLayout.items, marginX + 5, y + 12.6, SLATE_500);
  }

  drawFooter(
    doc,
    'Thank you for training with Coimbatore Chess Centre! · coimbatorechesscentre.com',
  );

  const fileName = `CCC_Invoice_${slugifyFileName(invoiceNumber)}_${slugifyFileName(student.full_name)}.pdf`;
  doc.save(fileName);
  return fileName;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function getSessionDurationMinutes(log: AttendanceLog): number {
  const noteText = log.notes ?? '';
  const minMatch = noteText.match(/(\d+)\s*(?:min|mins|minute|minutes)\b/i);
  if (minMatch) {
    const parsed = Number(minMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const deducted = Number(log.classes_deducted);
  if (Number.isFinite(deducted) && deducted > 0 && deducted < 1) {
    return Math.round(deducted * 60);
  }
  return 60;
}

function getOrdinalSuffix(day: number): string {
  if (day >= 11 && day <= 13) return 'th';
  switch (day % 10) {
    case 1:
      return 'st';
    case 2:
      return 'nd';
    case 3:
      return 'rd';
    default:
      return 'th';
  }
}

function formatOrdinalDayMonth(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return formatDate(isoDate);
  }
  const [, month, day] = parts;
  const monLabel = SHORT_MONTHS[month - 1] ?? '';
  return `${day}${getOrdinalSuffix(day)} ${monLabel}`.trim();
}

function formatDotDate(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return formatDate(isoDate);
  const [year, month, day] = parts;
  return `${day.padStart(2, '0')}.${month.padStart(2, '0')}.${year}`;
}

/**
 * Strictly separate WhatsApp message template for the Report & Invoice modal ONLY.
 * Does NOT reuse `buildRenewalReminderMessage` — never asks whether payment was already made
 * or requests a transaction screenshot/details.
 */
function buildCompletionReportInvoiceMessage(params: {
  studentName: string;
  parentName?: string | null;
  coachName: string;
  packageSize: number;
  completedCount: number;
  datesList: string;
  noteLine: string;
  invoiceNumber: string;
  feeLines: string;
  dueDate: string;
}): string {
  const salutation = getParentSalutation(params.parentName);
  return (
    `Hi ${salutation},\n\n` +
    `Hello from *Coimbatore Chess Centre*!\n\n` +
    `Here is the *Class Completion Report* for *${params.studentName}* (Coach: ${params.coachName}):\n` +
    `Package: *${params.packageSize} classes* (${params.completedCount} completed)\n\n` +
    `*Completed Class Dates:*\n${params.datesList}\n\n` +
    params.noteLine +
    `*Renewal Invoice:* ${params.invoiceNumber}\n` +
    params.feeLines +
    `*Due Date:* ${formatDate(params.dueDate)}\n\n` +
    `Both the payment invoice and the class report have been attached for your reference.\n\n` +
    `Thank you!\nCoimbatore Chess Centre · coimbatorechesscentre.com`
  );
}

export function buildCompletionWhatsAppUrl(params: {
  phone: string;
  studentName: string;
  parentName?: string | null;
  coachName: string;
  packageSize: number;
  completedLogs: AttendanceLog[];
  invoiceNumber: string;
  amount: number;
  subtotal?: number;
  discountPercent?: number;
  discountAmount?: number;
  currency: CurrencyCode;
  dueDate: string;
}): string {
  const digits = sanitizeWhatsAppPhone(params.phone);
  const fullDigits = digits.length === 10 ? `91${digits}` : digits;

  const datesList =
    params.completedLogs.length > 0
      ? params.completedLogs
          .map((log, i) => {
            const mins = getSessionDurationMinutes(log);
            const durationSuffix = mins < 60 ? ` (${mins} mins)` : '';
            return `${i + 1}. ${formatDate(log.session_date)}${durationSuffix}`;
          })
          .join('\n')
      : '(No completed dates logged yet)';

  // Build dynamic Note line for partial (< 60 mins) sessions and extra full-hour classes
  const noteParts: string[] = [];
  const partialLogs = params.completedLogs
    .map((log) => ({ log, mins: getSessionDurationMinutes(log) }))
    .filter((item) => item.mins < 60);

  if (partialLogs.length === 1) {
    const { log, mins } = partialLogs[0];
    noteParts.push(`One ${mins} mins class happened on ${formatOrdinalDayMonth(log.session_date)}.`);
  } else if (partialLogs.length > 1) {
    const uniqueMins = new Set(partialLogs.map((p) => p.mins));
    if (uniqueMins.size === 1) {
      const mins = partialLogs[0].mins;
      const dates = partialLogs.map((p) => formatOrdinalDayMonth(p.log.session_date));
      const formattedDates =
        dates.length === 2
          ? `${dates[0]} & ${dates[1]}`
          : `${dates.slice(0, -1).join(', ')} & ${dates[dates.length - 1]}`;
      noteParts.push(`${partialLogs.length} ${mins} mins classes happened on ${formattedDates}.`);
    } else {
      const entries = partialLogs.map(
        (p) => `${formatOrdinalDayMonth(p.log.session_date)} (${p.mins} mins)`,
      );
      const formattedEntries =
        entries.length === 2
          ? `${entries[0]} & ${entries[1]}`
          : `${entries.slice(0, -1).join(', ')} & ${entries[entries.length - 1]}`;
      noteParts.push(`Partial classes happened on ${formattedEntries}.`);
    }
  }

  if (params.completedLogs.length > params.packageSize) {
    const extraLogs = params.completedLogs.slice(params.packageSize);
    const fullHourExtras = extraLogs.filter((log) => getSessionDurationMinutes(log) >= 60);
    if (fullHourExtras.length === 1) {
      noteParts.push(
        `1 extra class happened on ${formatDotDate(fullHourExtras[0].session_date)}.`,
      );
    } else if (fullHourExtras.length > 1) {
      const extraDates = fullHourExtras.map((log) => formatDotDate(log.session_date)).join(', ');
      noteParts.push(`${fullHourExtras.length} extra classes happened on ${extraDates}.`);
    }
  }

  const noteLine = noteParts.length > 0 ? `*Note:* ${noteParts.join(' ')}\n\n` : '';

  const hasDiscount = (params.discountPercent ?? 0) > 0;
  const feeLines = hasDiscount
    ? `*Subtotal:* ${params.currency} ${(params.subtotal ?? params.amount).toLocaleString('en-IN')}\n` +
      `*Discount (${params.discountPercent}%):* -${params.currency} ${(params.discountAmount ?? 0).toLocaleString('en-IN')}\n` +
      `*Total Due:* ${params.currency} ${params.amount.toLocaleString('en-IN')}\n`
    : `*Amount Due:* ${params.currency} ${params.amount.toLocaleString('en-IN')}\n`;

  const text = buildCompletionReportInvoiceMessage({
    studentName: params.studentName,
    parentName: params.parentName,
    coachName: params.coachName,
    packageSize: params.packageSize,
    completedCount: params.completedLogs.length,
    datesList,
    noteLine,
    invoiceNumber: params.invoiceNumber,
    feeLines,
    dueDate: params.dueDate,
  });

  return `https://wa.me/${fullDigits}?text=${encodeURIComponent(text)}`;
}

export interface CoachPayrollPdfRow {
  coachName: string;
  status: string;
  rateModel: string;
  present: number;
  absent: number;
  rescheduled: number;
  holiday: number;
  earned: number;
  paid: number;
  pending: number;
  paidDateAndNotes: string;
}

export interface CoachPayrollPdfParams {
  monthLabel: string; // e.g. "December 2026"
  rows: CoachPayrollPdfRow[];
}

function formatRs(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = safe.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return `Rs. ${formatted}`;
}

/**
 * Exports the monthly Coach Payroll summary to a clean landscape A4 PDF.
 * Uses "Rs." instead of "₹" so jsPDF's built-in Helvetica font never renders broken glyphs.
 */
export function downloadCoachPayrollPdf(params: CoachPayrollPdfParams): string {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // ~841.89
  const pageH = doc.internal.pageSize.getHeight(); // ~595.28
  const marginX = 32;
  const contentW = pageW - marginX * 2;
  const generatedOn = new Date().toISOString().slice(0, 10);

  // Totals
  const totalActiveCoaches = params.rows.filter((r) => r.status === 'Active').length;
  const totalPresent = params.rows.reduce((s, r) => s + r.present, 0);
  const totalAbsent = params.rows.reduce((s, r) => s + r.absent, 0);
  const totalRescheduled = params.rows.reduce((s, r) => s + r.rescheduled, 0);
  const totalHoliday = params.rows.reduce((s, r) => s + r.holiday, 0);
  const totalEarned = params.rows.reduce((s, r) => s + r.earned, 0);
  const totalPaid = params.rows.reduce((s, r) => s + r.paid, 0);
  const totalPending = params.rows.reduce((s, r) => s + r.pending, 0);

  // Top Header Band
  const drawHeader = () => {
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, pageW, 64, 'F');
    doc.setFillColor(...GOLD);
    doc.rect(0, 64, pageW, 3, 'F');

    doc.setTextColor(...WHITE);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Coimbatore Chess Centre', marginX, 28);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(226, 232, 240);
    doc.text(`Coach Payroll Summary — ${params.monthLabel}`, marginX, 46);

    doc.setFontSize(9);
    doc.text(`Generated: ${formatDate(generatedOn)}`, pageW - marginX, 46, { align: 'right' });
  };

  drawHeader();

  // Summary KPI Strip
  let y = 84;
  const kpiCards = [
    { label: 'ACTIVE COACHES', value: String(totalActiveCoaches), color: NAVY },
    { label: 'PRESENT SESSIONS', value: String(totalPresent), color: EMERALD_700 },
    { label: 'TOTAL EARNED', value: formatRs(totalEarned), color: GOLD },
    { label: 'TOTAL PAID', value: formatRs(totalPaid), color: EMERALD_700 },
    { label: 'TOTAL PENDING', value: formatRs(totalPending), color: NAVY },
  ];
  const gap = 8;
  const cardW = (contentW - gap * (kpiCards.length - 1)) / kpiCards.length;
  const cardH = 44;

  kpiCards.forEach((card, idx) => {
    const cx = marginX + idx * (cardW + gap);
    doc.setFillColor(...SLATE_50);
    doc.setDrawColor(...SLATE_200);
    doc.roundedRect(cx, y, cardW, cardH, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_500);
    doc.text(card.label, cx + 10, y + 15);

    doc.setFontSize(12);
    doc.setTextColor(...card.color);
    doc.text(card.value, cx + 10, y + 34);
  });

  y += cardH + 16;

  // Table Columns (sum == contentW = 777.89 pt)
  const cols: Array<{
    label: string;
    width: number;
    align: 'left' | 'center' | 'right';
  }> = [
    { label: 'Coach Name', width: 112, align: 'left' },
    { label: 'Status', width: 46, align: 'center' },
    { label: 'Rate Model / Priced', width: 108, align: 'left' },
    { label: 'Pres.', width: 34, align: 'center' },
    { label: 'Abs.', width: 32, align: 'center' },
    { label: 'Resch.', width: 38, align: 'center' },
    { label: 'Hol.', width: 30, align: 'center' },
    { label: 'Earned (Rs.)', width: 76, align: 'right' },
    { label: 'Paid (Rs.)', width: 72, align: 'right' },
    { label: 'Pending (Rs.)', width: 78, align: 'right' },
    { label: 'Paid Date / Notes', width: contentW - 626, align: 'left' },
  ];

  const drawTableHeader = (topY: number) => {
    doc.setFillColor(...NAVY);
    doc.rect(marginX, topY, contentW, 24, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...WHITE);
    let x = marginX;
    for (const col of cols) {
      const textX =
        col.align === 'right'
          ? x + col.width - 5
          : col.align === 'center'
            ? x + col.width / 2
            : x + 5;
      doc.text(col.label, textX, topY + 15, { align: col.align });
      x += col.width;
    }
    return topY + 24;
  };

  y = drawTableHeader(y);

  doc.setFontSize(7.5);
  const bottomLimit = pageH - 42;

  params.rows.forEach((row, rIdx) => {
    const wrappedName = doc.splitTextToSize(row.coachName || '—', cols[0].width - 10) as string[];
    const wrappedRate = doc.splitTextToSize(row.rateModel || '—', cols[2].width - 10) as string[];
    const wrappedNotes = doc.splitTextToSize(
      row.paidDateAndNotes || '—',
      cols[10].width - 10,
    ) as string[];
    const lineCount = Math.max(wrappedName.length, wrappedRate.length, wrappedNotes.length, 1);
    const rowH = Math.max(22, lineCount * 10 + 10);

    if (y + rowH > bottomLimit) {
      doc.addPage();
      drawHeader();
      y = drawTableHeader(84);
      doc.setFontSize(7.5);
    }

    if (rIdx % 2 === 1) {
      doc.setFillColor(...SLATE_50);
      doc.rect(marginX, y, contentW, rowH, 'F');
    }
    doc.setDrawColor(...SLATE_200);
    doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

    const cellValues: Array<string | string[]> = [
      wrappedName,
      row.status,
      wrappedRate,
      String(row.present),
      String(row.absent),
      String(row.rescheduled),
      String(row.holiday),
      formatRs(row.earned),
      formatRs(row.paid),
      formatRs(row.pending),
      wrappedNotes,
    ];

    let x = marginX;
    cols.forEach((col, cIdx) => {
      const val = cellValues[cIdx];
      const textX =
        col.align === 'right'
          ? x + col.width - 5
          : col.align === 'center'
            ? x + col.width / 2
            : x + 5;
      if (cIdx === 0 || cIdx === 7 || cIdx === 9) {
        doc.setFont('helvetica', 'bold');
      } else {
        doc.setFont('helvetica', 'normal');
      }
      if (cIdx === 8 && row.paid > 0) {
        doc.setTextColor(...EMERALD_700);
      } else if (cIdx === 9 && row.pending > 0) {
        doc.setTextColor(...GOLD);
      } else if (cIdx === 0) {
        doc.setTextColor(...NAVY);
      } else {
        doc.setTextColor(...SLATE_700);
      }
      doc.text(val, textX, y + 13, { align: col.align });
      x += col.width;
    });

    y += rowH;
  });

  // Totals Footer Row
  if (y + 26 > bottomLimit) {
    doc.addPage();
    drawHeader();
    y = drawTableHeader(84);
  }
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(...NAVY);
  doc.rect(marginX, y, contentW, 24, 'F');
  doc.line(marginX, y, marginX + contentW, y);

  const totalsRow = [
    `TOTAL (${params.rows.length} coaches)`,
    '',
    '',
    String(totalPresent),
    String(totalAbsent),
    String(totalRescheduled),
    String(totalHoliday),
    formatRs(totalEarned),
    formatRs(totalPaid),
    formatRs(totalPending),
    '',
  ];
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  let fx = marginX;
  cols.forEach((col, cIdx) => {
    const val = totalsRow[cIdx];
    if (val) {
      const textX =
        col.align === 'right'
          ? fx + col.width - 5
          : col.align === 'center'
            ? fx + col.width / 2
            : fx + 5;
      doc.text(val, textX, y + 15, { align: col.align });
    }
    fx += col.width;
  });

  // Footer page stamp on every page
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_500);
    doc.text(
      `Coimbatore Chess Centre · coimbatorechesscentre.com · Coach Payroll (${params.monthLabel})`,
      marginX,
      pageH - 18,
    );
    doc.text(`Page ${p} of ${pageCount}`, pageW - marginX, pageH - 18, { align: 'right' });
  }

  const safeMonthFile = params.monthLabel.trim().replace(/\s+/g, '-');
  const fileName = `CCC-Coach-Payroll-${safeMonthFile}.pdf`;
  doc.save(fileName);
  return fileName;
}
