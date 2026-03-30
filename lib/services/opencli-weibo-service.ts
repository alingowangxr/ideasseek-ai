// opencli 微博資料源服務（全新平台，TikHub 無支援）
// 僅搜尋（opencli 無微博評論讀取指令）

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

export interface OpenCLIWeiboOptions {
  maxPosts?: number;
}

export class OpenCLIWeiboService implements IDataSourceService {
  private client: OpenCLIClient;
  private defaultOptions: Required<OpenCLIWeiboOptions>;

  constructor(client?: OpenCLIClient, options?: OpenCLIWeiboOptions) {
    this.client = client ?? createOpenCLIClient();
    this.defaultOptions = { maxPosts: 20 };
    if (options) Object.assign(this.defaultOptions, options);
  }

  async searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    console.log(`[OpenCLI 微博] 搜尋: ${keyword}, 限制: ${limit}`);

    const rawTexts: string[] = [];
    const videos: any[] = [];

    const results: any[] = await this.client.runCommand([
      'weibo', 'search', keyword, '--limit', String(limit),
    ]);

    for (const item of results) {
      const post = this.convertItem(item, keyword);
      videos.push(post);

      if (post.title && post.title.length > 5) rawTexts.push(post.title);
    }

    const uniqueTexts = [...new Set(rawTexts)].filter(t => t.trim().length > 5);

    console.log(`[OpenCLI 微博] 完成: ${videos.length} 筆微博, ${uniqueTexts.length} 條文本`);

    return {
      rawTexts: uniqueTexts,
      videos,
      metadata: {
        source: 'weibo-opencli',
        keyword,
        totalResults: videos.length,
        returnedResults: videos.length,
      },
    };
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    // opencli 無微博評論讀取指令，退化為純搜尋
    console.warn('[OpenCLI 微博] 微博評論深爬不支援（opencli 無評論指令），回傳搜尋結果');

    const maxPosts = options?.maxVideos ?? this.defaultOptions.maxPosts;
    const { rawTexts, videos } = await this.searchAndFetch(keyword, maxPosts);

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
      publish_time: item.time ?? new Date().toISOString(),
      likes: '0', // opencli weibo search 不提供按讚數
      collected_at: new Date().toISOString(),
      comment_count: 0,
      source_keyword: sourceKeyword,
    };
  }
}

export class OpenCLIWeiboServiceAdapter implements IDataSourceService {
  private service: OpenCLIWeiboService;

  constructor(options?: OpenCLIWeiboOptions) {
    this.service = new OpenCLIWeiboService(undefined, options);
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
