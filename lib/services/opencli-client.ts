import { spawn } from 'child_process';
import * as http from 'http';
import { DataSourceResult, DeepCrawlResult } from './data-source-interface';

// ── 自訂錯誤類型 ────────────────────────────────────────────────────

export class OpenCLINotFoundError extends Error {
  constructor() {
    super('opencli binary not found in PATH. Please install: npm i -g @jackwener/opencli');
    this.name = 'OpenCLINotFoundError';
  }
}

export class OpenCLICommandError extends Error {
  constructor(public readonly stderr: string, public readonly exitCode: number) {
    super(`opencli command failed (exit ${exitCode}): ${stderr}`);
    this.name = 'OpenCLICommandError';
  }
}

export class OpenCLITimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`opencli command timed out after ${timeoutMs}ms (browser automation can be slow)`);
    this.name = 'OpenCLITimeoutError';
  }
}

export class OpenCLIDaemonError extends Error {
  constructor() {
    super('opencli daemon is not running. Start it with: opencli serve  (and ensure Chrome extension is active)');
    this.name = 'OpenCLIDaemonError';
  }
}

export class OpenCLIParseError extends Error {
  constructor(public readonly raw: string) {
    super(`Failed to parse opencli JSON output. Raw: ${raw.substring(0, 200)}`);
    this.name = 'OpenCLIParseError';
  }
}

// ── 共用 helper 函式 ──────────────────────────────────────────────

/**
 * 建構標準 DataSourceResult，自動對 rawTexts 去重 + trim 過濾。
 * 所有 opencli searchAndFetch 方法皆透過此函式回傳，避免重複邏輯。
 */
export function buildDataSourceResult(
  rawTexts: string[],
  videos: any[],
  source: string,
  keyword: string,
  extra?: Record<string, unknown>
): DataSourceResult {
  return {
    rawTexts: [...new Set(rawTexts)].filter(t => t.trim().length > 5),
    videos,
    metadata: { source, keyword, totalResults: videos.length, returnedResults: videos.length, ...extra },
  };
}

/**
 * 建構 search-only 平台的 DeepCrawlResult（無評論指令時退化用）。
 */
export function searchOnlyDeepCrawlResult(rawTexts: string[], videos: any[]): DeepCrawlResult {
  return { rawTexts, videos, allComments: [], videoCount: videos.length, commentCount: 0 };
}

// ── 主要客戶端類 ─────────────────────────────────────────────────────

export class OpenCLIClient {
  private readonly binaryPath: string;
  private readonly defaultTimeout: number;
  private readonly daemonPort: number;

  constructor(options?: { binaryPath?: string; timeout?: number; daemonPort?: number }) {
    this.binaryPath = options?.binaryPath ?? process.env.OPENCLI_PATH ?? 'opencli';
    this.defaultTimeout = options?.timeout ?? parseInt(process.env.OPENCLI_TIMEOUT ?? '120000', 10);
    this.daemonPort = options?.daemonPort ?? 19825;
  }

  async runCommand(args: string[], timeoutMs?: number): Promise<any> {
    const timeout = timeoutMs ?? this.defaultTimeout;
    const fullArgs = [...args, '-f', 'json'];

    console.log(`[OpenCLI] 執行: ${this.binaryPath} ${fullArgs.join(' ')}`);

    return new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let timedOut = false;

      const child = spawn(this.binaryPath, fullArgs, { shell: true, env: process.env });

      const timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGTERM');
        reject(new OpenCLITimeoutError(timeout));
      }, timeout);

      child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8'); });
      child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8'); });

      child.on('error', (err: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        reject(err.code === 'ENOENT' ? new OpenCLINotFoundError() : err);
      });

      child.on('close', (code: number | null) => {
        clearTimeout(timer);
        if (timedOut) return;
        if (code !== 0) { reject(new OpenCLICommandError(stderr, code ?? -1)); return; }
        try { resolve(this.parseJsonOutput(stdout)); } catch (e) { reject(e); }
      });
    });
  }

  private parseJsonOutput(raw: string): any {
    const stripped = raw.replace(/\x1B\[[0-9;]*[mGKHF]/g, '');
    const positions = [stripped.indexOf('['), stripped.indexOf('{')].filter(i => i !== -1);
    if (positions.length === 0) throw new OpenCLIParseError(raw);
    const jsonStr = stripped.substring(Math.min(...positions)).trim();
    try { return JSON.parse(jsonStr); } catch { throw new OpenCLIParseError(raw); }
  }

  checkDaemonRunning(): Promise<boolean> {
    return new Promise((resolve) => {
      const req = http.get(
        { hostname: '127.0.0.1', port: this.daemonPort, path: '/', timeout: 3000 },
        () => { resolve(true); }
      );
      req.on('error', () => resolve(false));
      req.on('timeout', () => { req.destroy(); resolve(false); });
    });
  }

  /** 確認 daemon 正在執行，否則拋出 OpenCLIDaemonError。 */
  async ensureDaemonRunning(): Promise<boolean> {
    const running = await this.checkDaemonRunning();
    if (!running) throw new OpenCLIDaemonError();
    return true;
  }

  extractBvid(url: string): string | null {
    return url.match(/\/video\/(BV[a-zA-Z0-9]+)/)?.[1] ?? null;
  }

  extractYoutubeVideoId(url: string): string | null {
    return url.match(/[?&]v=([a-zA-Z0-9_-]{11})/)?.[1]
        ?? url.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/)?.[1]
        ?? null;
  }

  extractZhihuQuestionId(url: string): string | null {
    return url.match(/zhihu\.com\/question\/(\d+)/)?.[1] ?? null;
  }
}

export function createOpenCLIClient(): OpenCLIClient {
  return new OpenCLIClient();
}
