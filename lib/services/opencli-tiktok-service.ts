// opencli TikTok 資料源服務
// 僅支援搜尋（opencli tiktok comment 指令只能發文，無法讀取評論）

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

export interface OpenCLITikTokOptions {
  maxVideos?: number;
}

export class OpenCLITikTokService implements IDataSourceService {
  private client: OpenCLIClient;
  private defaultOptions: Required<OpenCLITikTokOptions>;

  constructor(client?: OpenCLIClient, options?: OpenCLITikTokOptions) {
    this.client = client ?? createOpenCLIClient();
    this.defaultOptions = { maxVideos: 20 };
    if (options) Object.assign(this.defaultOptions, options);
  }

  async searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    console.log(`[OpenCLI TikTok] 搜尋: ${keyword}, 限制: ${limit}`);

    const rawTexts: string[] = [];
    const videos: any[] = [];

    const results: any[] = await this.client.runCommand([
      'tiktok', 'search', keyword, '--limit', String(limit),
    ]);

    for (const item of results) {
      const video = this.convertItem(item, keyword);
      videos.push(video);

      if (video.title && video.title.length > 5) rawTexts.push(video.title);
    }

    const uniqueTexts = [...new Set(rawTexts)].filter(t => t.trim().length > 5);

    console.log(`[OpenCLI TikTok] 完成: ${videos.length} 筆影片, ${uniqueTexts.length} 條文本`);

    return {
      rawTexts: uniqueTexts,
      videos,
      metadata: {
        source: 'tiktok-opencli',
        keyword,
        totalResults: videos.length,
        returnedResults: videos.length,
      },
    };
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    // opencli 的 tiktok comment 是發文用，無法讀取評論，退化為純搜尋
    console.warn('[OpenCLI TikTok] TikTok 評論讀取不支援（opencli 無 tiktok 評論讀取指令），回傳搜尋結果');

    const maxVideos = options?.maxVideos ?? this.defaultOptions.maxVideos;
    const { rawTexts, videos } = await this.searchAndFetch(keyword, maxVideos);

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
    const desc = item.desc ?? '';
    return {
      title: desc,
      description: desc,
      author: item.author ?? '',
      video_url: item.url ?? '',
      publish_time: new Date().toISOString(), // opencli tiktok search 不提供發布時間
      likes: String(item.likes ?? 0),
      collected_at: new Date().toISOString(),
      comment_count: item.comments ?? 0,
      play_count: String(item.plays ?? 0),
      share_count: String(item.shares ?? 0),
      source_keyword: sourceKeyword,
    };
  }
}

export class OpenCLITikTokServiceAdapter implements IDataSourceService {
  private service: OpenCLITikTokService;

  constructor(options?: OpenCLITikTokOptions) {
    this.service = new OpenCLITikTokService(undefined, options);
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
