import { jsPDF } from 'jspdf';

export interface ReportExportOptions {
  title: string;
  subtitle: string;
  period: string;
  zoneName: string;
  authorOrg: string;
  sources: string[];
  methodology: string;
  statistics: { label: string; value: string }[];
  interpretation: string;
  limitations: string;
  recommendations: string[];
  orientation: 'portrait' | 'landscape';
  mapCanvasDataUrl?: string | null;
}

export function exportScientificPdfReport(options: ReportExportOptions): void {
  const doc = new jsPDF({
    orientation: options.orientation,
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  let y = 16;

  // Institutional header bar
  doc.setFillColor(18, 61, 50); // #123D32
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('TCHAD COOL | Observatoire National Climat & Îlots de Chaleur', margin, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Rapport scientifique & cartographique · Date de production : ${new Date().toLocaleDateString('fr-FR')} · Moteur Satellitaire GEE`,
    margin,
    18
  );

  y = 33;
  doc.setTextColor(17, 28, 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(options.title, margin, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(70, 85, 80);
  doc.text(
    `${options.subtitle} | Zone : ${options.zoneName} | Période : ${options.period}`,
    margin,
    y
  );
  y += 8;

  // Optional embedded map snapshot with North arrow & scale bar
  if (options.mapCanvasDataUrl) {
    const imgWidth = options.orientation === 'landscape' ? 140 : pageWidth - margin * 2;
    const imgHeight = options.orientation === 'landscape' ? 78 : 68;
    try {
      doc.addImage(options.mapCanvasDataUrl, 'PNG', margin, y, imgWidth, imgHeight);
      doc.setDrawColor(18, 61, 50);
      doc.rect(margin, y, imgWidth, imgHeight);
      // North badge on map corner
      doc.setFillColor(255, 255, 255);
      doc.rect(margin + imgWidth - 14, y + 3, 11, 10, 'F');
      doc.setFontSize(8);
      doc.setTextColor(18, 61, 50);
      doc.setFont('helvetica', 'bold');
      doc.text('N ↑', margin + imgWidth - 11.5, y + 9.5);
      // Scale bar
      doc.setFillColor(18, 61, 50);
      doc.rect(margin + 4, y + imgHeight - 7, 24, 1.5, 'F');
      doc.setFontSize(7);
      doc.text('0        50 km', margin + 4, y + imgHeight - 9);
      y += imgHeight + 7;
    } catch {
      // Skip image if canvas could not be embedded
    }
  }

  // Key statistics table
  doc.setTextColor(18, 61, 50);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Indicateurs quantitatifs calculés', margin, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 40, 38);
  options.statistics.slice(0, 8).forEach((stat, idx) => {
    if (y > pageHeight - 35) return;
    if (idx % 2 === 0) {
      doc.setFillColor(245, 247, 245);
      doc.rect(margin, y - 4, pageWidth - margin * 2, 6.5, 'F');
    }
    doc.text(stat.label, margin + 2, y);
    doc.setFont('helvetica', 'bold');
    doc.text(stat.value, pageWidth - margin - 2, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += 6.5;
  });

  y += 4;
  const addSection = (heading: string, body: string) => {
    if (y > pageHeight - 28) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(18, 61, 50);
    doc.text(heading, margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(40, 52, 48);
    const lines = doc.splitTextToSize(body, pageWidth - margin * 2);
    doc.text(lines, margin, y);
    y += lines.length * 4.2 + 4;
  };

  addSection('Sources satellitaires & référentiels', options.sources.join(' · '));
  addSection('Méthodologie scientifique', options.methodology);
  addSection('Interprétation climatique', options.interpretation);
  addSection('Limites, biais et incertitudes', options.limitations);
  addSection(
    'Recommandations opérationnelles (sous réserve de validation terrain)',
    options.recommendations.map((r, i) => `${i + 1}. ${r}`).join('\n')
  );

  // Footer
  doc.setFontSize(8);
  doc.setTextColor(110, 120, 116);
  doc.text(
    `Organisme producteur : ${options.authorOrg} · Système de coordonnées : WGS 84 (EPSG:4326) · TCHAD COOL`,
    margin,
    pageHeight - 8
  );

  const safeSlug = options.zoneName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  doc.save(`TCHAD_COOL_Rapport_${safeSlug}_${options.orientation}.pdf`);
}

export function exportCsvUtf8(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",;\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.map(escapeCell).join(';'),
    ...rows.map((r) => r.map(escapeCell).join(';')),
  ].join('\n');

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportExcelSpreadsheetXml(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const xmlEscape = (v: string | number) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const headerCells = headers
    .map((h) => `<Cell><Data ss:Type="String">${xmlEscape(h)}</Data></Cell>`)
    .join('');

  const bodyRows = rows
    .map((row) => {
      const cells = row
        .map((cell) => {
          const isNum = typeof cell === 'number' && Number.isFinite(cell);
          return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${xmlEscape(cell)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${xmlEscape(sheetName.slice(0, 30))}">
  <Table>
   <Row>${headerCells}</Row>
   ${bodyRows}
  </Table>
 </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.xls') ? filename : `${filename}.xls`);
}

export function exportGeoJsonFile(filename: string, geojson: unknown): void {
  const blob = new Blob([JSON.stringify(geojson, null, 2)], {
    type: 'application/geo+json;charset=utf-8;',
  });
  triggerDownload(blob, filename.endsWith('.geojson') ? filename : `${filename}.geojson`);
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
