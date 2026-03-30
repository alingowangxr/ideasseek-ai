// opencli Twitter/X 資料源服務
// 僅支援搜尋（opencli 無 Twitter 回覆讀取指令）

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

export interface OpenCLITwitterOptions {
  maxTweets?: number;
  filter?: 'top' | 'live';
}

export class OpenCLITwitterService implements IDataSourceService {
  private client: OpenCLIClient;
  private defaultOptions: Required<OpenCLITwitterOptions>;

  constructor(client?: OpenCLIClient, options?: OpenCLITwitterOptions) {
    this.client = client ?? createOpenCLIClient();
    this.defaultOptions = { maxTweets: 20, filter: 'top' };
    if (options) Object.assign(this.defaultOptions, options);
  }

  async searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    console.log(`[OpenCLI Twitter] 搜尋: ${keyword}, 限制: ${limit}`);

    const rawTexts: string[] = [];
    const videos: any[] = [];

    const results: any[] = await this.client.runCommand([
      'twitter', 'search', keyword,
      '--filter', this.defaultOptions.filter,
      '--limit', String(limit),
    ]);

    for (const item of results) {
      const tweet = this.convertItem(item, keyword);
      videos.push(tweet);

      if (tweet.title && tweet.title.length > 5) rawTexts.push(tweet.title);
      // 推文內容通常比標題長，若 description 不同則也收入
      if (tweet.description && tweet.description.length > 10 && tweet.description !== tweet.title) {
        rawTexts.push(tweet.description);
      }
    }

    const uniqueTexts = [...new Set(rawTexts)].filter(t => t.trim().length > 5);

    console.log(`[OpenCLI Twitter] 完成: ${videos.length} 筆推文, ${uniqueTexts.length} 條文本`);

    return {
      rawTexts: uniqueTexts,
      videos,
      metadata: {
        source: 'twitter-opencli',
        keyword,
        totalResults: videos.length,
        returnedResults: videos.length,
      },
    };
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    // opencli 無 Twitter 回覆讀取指令，退化為純搜尋
    console.warn('[OpenCLI Twitter] Twitter 回覆讀取不支援（opencli 無此指令），回傳搜尋結果');

    const maxTweets = options?.maxVideos ?? this.defaultOptions.maxTweets;
    const { rawTexts, videos } = await this.searchAndFetch(keyword, maxTweets);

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
    const fullText: string = item.text ?? '';
    const title = fullText.substring(0, 200);
    return {
      title,
      description: fullText,
      author: item.author ?? '',
      video_url: item.url ?? '',
      publish_time: item.created_at ?? new Date().toISOString(),
      likes: String(item.likes ?? 0),
      collected_at: new Date().toISOString(),
      comment_count: 0,
      tweet_id: item.id ?? '',
      view_count: String(item.views ?? 0),
      source_keyword: sourceKeyword,
    };
  }
}

export class OpenCLITwitterServiceAdapter implements IDataSourceService {
  private service: OpenCLITwitterService;

  constructor(options?: OpenCLITwitterOptions) {
    this.service = new OpenCLITwitterService(undefined, options);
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
