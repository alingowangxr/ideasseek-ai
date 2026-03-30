// opencli 小紅書資料源服務
// 僅支援搜尋（opencli 無小紅書評論指令）

import {
  OpenCLIClient,
  createOpenCLIClient,
  OpenCLIDaemonError,
} from './opencli-client';
import {
  IDataSourceService,
  DataSourceResult,
  DeepCrawlResult,
  DeepCrawlOptions,
} from './data-source-interface';

export interface OpenCLIXiaohongshuOptions {
  maxNotes?: number;
}

export class OpenCLIXiaohongshuService implements IDataSourceService {
  private client: OpenCLIClient;
  private defaultOptions: Required<OpenCLIXiaohongshuOptions>;

  constructor(client?: OpenCLIClient, options?: OpenCLIXiaohongshuOptions) {
    this.client = client ?? createOpenCLIClient();
    this.defaultOptions = { maxNotes: 20 };
    if (options) Object.assign(this.defaultOptions, options);
  }

  async searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    console.log(`[OpenCLI XHS] 搜尋: ${keyword}, 限制: ${limit}`);

    const rawTexts: string[] = [];
    const videos: any[] = [];

    const results: any[] = await this.client.runCommand([
      'xiaohongshu', 'search', keyword, '--limit', String(limit),
    ]);

    for (const item of results) {
      const note = this.convertItem(item, keyword);
      videos.push(note);

      if (note.title && note.title.length > 5) rawTexts.push(note.title);
    }

    const uniqueTexts = [...new Set(rawTexts)].filter(t => t.trim().length > 5);

    console.log(`[OpenCLI XHS] 完成: ${videos.length} 筆筆記, ${uniqueTexts.length} 條文本`);

    return {
      rawTexts: uniqueTexts,
      videos,
      metadata: {
        source: 'xiaohongshu-opencli',
        keyword,
        totalResults: videos.length,
        returnedResults: videos.length,
      },
    };
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    // opencli 無小紅書評論指令，退化為純搜尋
    console.warn('[OpenCLI XHS] 小紅書評論深爬不支援（opencli 無評論指令），回傳搜尋結果');

    const maxNotes = options?.maxVideos ?? this.defaultOptions.maxNotes;
    const { rawTexts, videos } = await this.searchAndFetch(keyword, maxNotes);

    return {
      rawTexts,
      videos,
      allComments: [],
      videoCount: videos.length,
      commentCount: 0,
    };
  }

  async checkAvailability(): Promise<boolean> {
    const running = await this.client.checkDaemonRunning();
    if (!running) throw new OpenCLIDaemonError();
    return true;
  }

  private convertItem(item: any, sourceKeyword: string): any {
    return {
      title: item.title ?? '',
      description: item.title ?? '',
      author: item.author ?? '',
      video_url: item.url ?? '',
      publish_time: item.published_at ?? new Date().toISOString(),
      likes: String(item.likes ?? 0),
      collected_at: new Date().toISOString(),
      comment_count: 0,
      author_url: item.author_url ?? '',
      source_keyword: sourceKeyword,
    };
  }
}

export class OpenCLIXiaohongshuServiceAdapter implements IDataSourceService {
  private service: OpenCLIXiaohongshuService;

  constructor(options?: OpenCLIXiaohongshuOptions) {
    this.service = new OpenCLIXiaohongshuService(undefined, options);
  }

  async searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    return this.service.searchAndFetch(keyword, limit);
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    return this.service.searchWithComments(keyword, options);
  }

  async checkAvailability(): Promise<boolean> {
    return this.service.checkAvailability();
  }
}
