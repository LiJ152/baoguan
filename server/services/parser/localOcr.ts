import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

export interface LocalOcrResult {
  ok: boolean;
  text: string;
  pages: number;
  lines: number;
  error?: string;
}

function resolveOcrPythonBin(): string | null {
  const candidates = [
    process.env.OCR_PYTHON_BIN?.trim(),
    '/opt/baoguan-academy/ocr-venv/bin/python',
  ].filter((p): p is string => Boolean(p));

  for (const bin of candidates) {
    try {
      if (fs.existsSync(bin)) return bin;
    } catch {
      // ignore
    }
  }
  return null;
}

function resolveOcrScriptPath(): string | null {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(currentDir, 'ocrRunner.py'),
    path.resolve(process.cwd(), 'server/services/parser/ocrRunner.py'),
    path.resolve(process.cwd(), 'dist/server/services/parser/ocrRunner.py'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function isLocalOcrAvailable(): boolean {
  return Boolean(resolveOcrPythonBin() && resolveOcrScriptPath());
}

export async function runLocalOcr(filePath: string): Promise<LocalOcrResult> {
  const pythonBin = resolveOcrPythonBin();
  const scriptPath = resolveOcrScriptPath();
  if (!pythonBin || !scriptPath) {
    return {
      ok: false,
      text: '',
      pages: 0,
      lines: 0,
      error: '本地 OCR 引擎未配置',
    };
  }

  try {
    const { stdout } = await execFileAsync(pythonBin, [scriptPath, filePath], {
      timeout: 60000,
      maxBuffer: 8 * 1024 * 1024,
      env: {
        ...process.env,
        PYTHONIOENCODING: 'utf-8',
        HOME: process.env.HOME || '/tmp',
        TMPDIR: process.env.TMPDIR || '/tmp',
      },
    });
    const raw = (stdout || '').trim();
    const lastJsonLine = raw.split(/\r?\n/).reverse().find((l) => l.trim().startsWith('{')) || raw;
    const parsed = JSON.parse(lastJsonLine) as Partial<LocalOcrResult>;
    if (!parsed.ok) {
      return {
        ok: false,
        text: '',
        pages: 0,
        lines: 0,
        error: parsed.error || '本地 OCR 识别失败',
      };
    }
    return {
      ok: true,
      text: String(parsed.text || '').trim(),
      pages: Number(parsed.pages) || 1,
      lines: Number(parsed.lines) || 0,
    };
  } catch (err) {
    return {
      ok: false,
      text: '',
      pages: 0,
      lines: 0,
      error: err instanceof Error ? err.message : '本地 OCR 执行超时或失败',
    };
  }
}
