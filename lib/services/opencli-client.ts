// opencli CLI 客戶端
// 封裝對 opencli 二進位的 spawn 呼叫，與 TikHub HTTP 客戶端對稱

import { spawn } from 'child_process';
import * as http from 'http';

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

// ── 主要客戶端類 ─────────────────────────────────────────────────────

export class OpenCLIClient {
  private readonly binaryPath: string;
  private readonly defaultTimeout: number;
  private readonly daemonPort: number;

  constructor(options?: { binaryPath?: string; timeout?: number; daemonPort?: number }) {
    this.binaryPath = options?.binaryPath
      ?? process.env.OPENCLI_PATH
      ?? 'opencli';
    this.defaultTimeout = options?.timeout
      ?? parseInt(process.env.OPENCLI_TIMEOUT ?? '120000', 10);
    this.daemonPort = options?.daemonPort ?? 19825;
  }

  /**
   * 執行 opencli 指令，回傳解析後的 JSON。
   * 自動附加 -f json 旗標。
   */
  async runCommand(args: string[], timeoutMs?: number): Promise<any> {
    const timeout = timeoutMs ?? this.defaultTimeout;
    const fullArgs = [...args, '-f', 'json'];

    console.log(`[OpenCLI] 執行: ${this.binaryPath} ${fullArgs.join(' ')}`);

    return new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let timedOut = false;

      const child = spawn(this.binaryPath, fullArgs, {
        shell: true,      // Windows 必須
        env: process.env,
      });

      const timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGTERM');
        reject(new OpenCLITimeoutError(timeout));
      }, timeout);

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });

      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });

      child.on('error', (err: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        if (err.code === 'ENOENT') {
          reject(new OpenCLINotFoundError());
        } else {
          reject(err);
        }
      });

      child.on('close', (code: number | null) => {
        clearTimeout(timer);
        if (timedOut) return;

        if (code !== 0) {
          reject(new OpenCLICommandError(stderr, code ?? -1));
          return;
        }

        try {
          const parsed = this.parseJsonOutput(stdout);
          resolve(parsed);
        } catch (e) {
          reject(e);
        }
      });
    });
  }

  /**
   * 清理 stdout 中可能存在的 ANSI escape codes 與非 JSON 前綴，
   * 然後解析 JSON。
   */
  private parseJsonOutput(raw: string): any {
    // 移除 ANSI escape codes
    const stripped = raw.replace(/\x1B\[[0-9;]*[mGKHF]/g, '');

    // 找到第一個 [ 或 { 的位置
    const arrayStart = stripped.indexOf('[');
    const objectStart = stripped.indexOf('{');

    let start = -1;
    if (arrayStart === -1 && objectStart === -1) {
      throw new OpenCLIParseError(raw);
    } else if (arrayStart === -1) {
      start = objectStart;
    } else if (objectStart === -1) {
      start = arrayStart;
    } else {
      start = Math.min(arrayStart, objectStart);
    }

    const jsonStr = stripped.substring(start).trim();

    try {
      return JSON.parse(jsonStr);
    } catch {
      throw new OpenCLIParseError(raw);
    }
  }

  /**
   * 確認 opencli daemon 正在監聽（port 19825）。
   */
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

  /**
   * 從 Bilibili URL 擷取 BV ID。
   * e.g. https://www.bilibili.com/video/BV1WtAGzYEBm → BV1WtAGzYEBm
   */
  extractBvid(url: string): string | null {
    const match = url.match(/\/video\/(BV[a-zA-Z0-9]+)/);
    return match ? match[1] : null;
  }

  /**
   * 從 YouTube URL 擷取 video ID。
   * 支援 youtube.com/watch?v=XXX 和 youtu.be/XXX
   */
  extractYoutubeVideoId(url: string): string | null {
    const watchMatch = url.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    if (watchMatch) return watchMatch[1];
    const shortMatch = url.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
    return shortMatch ? shortMatch[1] : null;
  }

  /**
   * 從知乎 URL 擷取 question ID。
   * e.g. https://www.zhihu.com/question/12345678 → 12345678
   */
  extractZhihuQuestionId(url: string): string | null {
    const match = url.match(/zhihu\.com\/question\/(\d+)/);
    return match ? match[1] : null;
  }
}

// ── 工廠函式（與 createTikHubClient 對稱）────────────────────────────

export function createOpenCLIClient(): OpenCLIClient {
  return new OpenCLIClient();
}
