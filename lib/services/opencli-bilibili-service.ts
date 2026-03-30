// opencli Bilibili 資料源服務
// 透過 opencli CLI 抓取 Bilibili 搜尋結果與影片評論（免費，需本機 Chrome）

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

export interface OpenCLIBilibiliOptions {
  maxVideos?: number;
}

export class OpenCLIBilibiliService implements IDataSourceService {
  private client: OpenCLIClient;
  private defaultOptions: Required<OpenCLIBilibiliOptions>;

  constructor(client?: OpenCLIClient, options?: OpenCLIBilibiliOptions) {
    this.client = client ?? createOpenCLIClient();
    this.defaultOptions = { maxVideos: 20 };
    if (options) Object.assign(this.defaultOptions, options);
  }

  async searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    console.log(`[OpenCLI Bilibili] 搜尋: ${keyword}, 限制: ${limit}`);

    const rawTexts: string[] = [];
    const videos: any[] = [];

    const results: any[] = await this.client.runCommand([
      'bilibili', 'search', keyword, '--limit', String(limit),
    ]);

    for (const item of results) {
      const video = this.convertItem(item, keyword);
      videos.push(video);

      if (video.title && video.title.length > 5) rawTexts.push(video.title);
      // opencli bilibili search 沒有獨立 description，跳過重複推入
    }

    const uniqueTexts = [...new Set(rawTexts)].filter(t => t.trim().length > 5);

    console.log(`[OpenCLI Bilibili] 完成: ${videos.length} 筆影片, ${uniqueTexts.length} 條文本`);

    return {
      rawTexts: uniqueTexts,
      videos,
      metadata: {
        source: 'bilibili-opencli',
        keyword,
        totalResults: videos.length,
        returnedResults: videos.length,
        // 注意：opencli bilibili search 的 score 是播放量，非按讚數
        note: 'likes field contains play_count (from opencli score)',
      },
    };
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    // opencli bilibili 無 comments 指令，退化為純搜尋
    console.warn('[OpenCLI Bilibili] Bilibili 評論深爬不支援（opencli 無 comments 指令），回傳搜尋結果');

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

  // ── 私有轉換方法 ──────────────────────────────────────────────────

  private convertItem(item: any, sourceKeyword: string): any {
    const bvid = this.client.extractBvid(item.url ?? '');
    return {
      title: item.title ?? '',
      description: item.title ?? '',   // opencli search 不提供獨立 description
      author: item.author ?? '',
      video_url: item.url ?? '',
      publish_time: new Date().toISOString(), // opencli search 不提供發布時間
      likes: String(item.score ?? 0),         // score = 播放量，非按讚數
      collected_at: new Date().toISOString(),
      comment_count: 0,                       // search 結果不含評論數
      bvid,
      source_keyword: sourceKeyword,
    };
  }

}

export class OpenCLIBilibiliServiceAdapter implements IDataSourceService {
  private service: OpenCLIBilibiliService;

  constructor(options?: OpenCLIBilibiliOptions) {
    this.service = new OpenCLIBilibiliService(undefined, options);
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
