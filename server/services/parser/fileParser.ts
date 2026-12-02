import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';

export interface ParsedFileContent {
  fileName: string;
  mimeType: string;
  kind: 'image' | 'pdf' | 'spreadsheet' | 'text';
  extractedText: string;
  base64Data?: string; // 图片或 PDF 原文件 base64（供多模态模型直读）
  isScannedPdf?: boolean;
}

export async function parseUploadedFile(
  filePath: string,
  originalName: string,
  mimeType: string
): Promise<ParsedFileContent> {
  const ext = path.extname(originalName).toLowerCase();
  const buffer = await fs.readFile(filePath);

  // 1. 图片文件
  if (
    mimeType.startsWith('image/') ||
    ['.png', '.jpg', '.jpeg', '.webp', '.bmp'].includes(ext)
  ) {
    const resolvedMime =
      mimeType && mimeType.startsWith('image/')
        ? mimeType
        : ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : 'image/jpeg';
    return {
      fileName: originalName,
      mimeType: resolvedMime,
      kind: 'image',
      extractedText: '',
      base64Data: buffer.toString('base64'),
    };
  }

  // 2. Excel 表格文件 (.xlsx)
  if (
    ext === '.xlsx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const lines: string[] = [];
    workbook.eachSheet((sheet) => {
      lines.push(`=== 工作表: ${sheet.name} ===`);
      sheet.eachRow((row, rowNumber) => {
        if (rowNumber > 200) return;
        const cells: string[] = [];
        row.eachCell({ includeEmpty: true }, (cell) => {
          const val = cell.text ?? (cell.value !== null && cell.value !== undefined ? String(cell.value) : '');
          cells.push(val.replace(/\s+/g, ' ').trim());
        });
        const joined = cells.join(' | ').trim();
        if (joined.replace(/\|/g, '').trim()) {
          lines.push(`Row ${rowNumber}: ${joined}`);
        }
      });
    });

    return {
      fileName: originalName,
      mimeType: mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      kind: 'spreadsheet',
      extractedText: lines.join('\n').slice(0, 24000),
    };
  }

  // 3. PDF 文件（同时提取文本并保留 base64 供 Gemini 多模态直读）
  if (ext === '.pdf' || mimeType === 'application/pdf') {
    let text = '';
    try {
      // 直接导入 pdf-parse 核心模块，避免默认入口加载 test/data 文件报错
      const pdfParseModule = (await import('pdf-parse/lib/pdf-parse.js')) as {
        default?: (buf: Buffer) => Promise<{ text: string }>;
      };
      const pdfParse = pdfParseModule.default ?? (pdfParseModule as unknown as (buf: Buffer) => Promise<{ text: string }>);
      const parsed = await pdfParse(buffer);
      text = (parsed?.text || '').trim();
    } catch {
      text = '';
    }

    return {
      fileName: originalName,
      mimeType: 'application/pdf',
      kind: 'pdf',
      extractedText: text.slice(0, 24000),
      base64Data: buffer.toString('base64'),
      isScannedPdf: text.length < 40,
    };
  }

  // 4. CSV / TXT / JSON 等纯文本
  return {
    fileName: originalName,
    mimeType: mimeType || 'text/plain',
    kind: 'text',
    extractedText: buffer.toString('utf8').slice(0, 24000),
  };
}
