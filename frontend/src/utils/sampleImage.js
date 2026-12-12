/**
 * Generates a realistic document/receipt sample canvas for instant 1-click testing
 */
export function generateSampleDocument() {
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');

  // Background: off-white paper with subtle gradient
  const grad = ctx.createLinearGradient(0, 0, 800, 600);
  grad.addColorStop(0, '#fbfbfa');
  grad.addColorStop(1, '#f4f3ef');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 800, 600);

  // Border frame
  ctx.strokeStyle = '#e2e0d8';
  ctx.lineWidth = 1;
  ctx.strokeRect(20, 20, 760, 560);

  // Header banner
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(40, 40, 720, 70);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('ACME CORPORATION', 60, 84);

  ctx.fillStyle = '#f43f5e';
  ctx.font = '600 14px sans-serif';
  ctx.fillText('INVOICE / RECEIPT', 620, 80);

  // Invoice Details
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('Invoice Number:', 60, 160);
  ctx.font = 'normal 16px sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.fillText('INV-2026-9842', 200, 160);

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('Issued Date:', 60, 195);
  ctx.font = 'normal 16px sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.fillText('October 19, 2026', 200, 195);

  ctx.fillStyle = '#334155';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('Client Name:', 60, 230);
  ctx.font = 'normal 16px sans-serif';
  ctx.fillStyle = '#0f172a';
  ctx.fillText('Antigravity Solutions Inc', 200, 230);

  // Table header
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(60, 270, 680, 36);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('DESCRIPTION', 80, 294);
  ctx.fillText('QTY', 420, 294);
  ctx.fillText('RATE', 520, 294);
  ctx.fillText('AMOUNT', 640, 294);

  // Table rows
  ctx.fillStyle = '#0f172a';
  ctx.font = 'normal 15px sans-serif';
  ctx.fillText('AI Text Detection & OCR Engine', 80, 340);
  ctx.fillText('1', 430, 340);
  ctx.fillText('$850.00', 520, 340);
  ctx.fillText('$850.00', 640, 340);

  ctx.fillText('Inpainting & Realism Filters Suite', 80, 385);
  ctx.fillText('1', 430, 385);
  ctx.fillText('$400.00', 520, 385);
  ctx.fillText('$400.00', 640, 385);

  // Total divider
  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(60, 420);
  ctx.lineTo(740, 420);
  ctx.stroke();

  // Grand Total
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('TOTAL DUE:', 500, 460);
  ctx.fillStyle = '#e11d48';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('$1,250.00', 635, 460);

  // Footer note
  ctx.fillStyle = '#64748b';
  ctx.font = 'italic 13px sans-serif';
  ctx.fillText('Thank you for choosing PhoText! Scan, click any text box, and edit in-place.', 60, 530);

  const dataUrl = canvas.toDataURL('image/png');
  return {
    dataUrl,
    width: 800,
    height: 600,
    name: 'Sample_Invoice_Document.png'
  };
}
