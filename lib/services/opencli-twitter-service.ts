import { OpenCLIClient, createOpenCLIClient, buildDataSourceResult, searchOnlyDeepCrawlResult } from './opencli-client';
import { IDataSourceService, DataSourceResult, DeepCrawlResult, DeepCrawlOptions } from './data-source-interface';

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

    const results: any[] = await this.client.runCommand([
      'twitter', 'search', keyword, '--filter', this.defaultOptions.filter, '--limit', String(limit),
    ]);
    const videos = results.map(item => this.convertSearchItem(item, keyword));
    const rawTexts = videos.flatMap(v => {
      const texts: string[] = [];
      if (v.title) texts.push(v.title);
      if (v.description && v.description !== v.title) texts.push(v.description);
      return texts;
    });

    console.log(`[OpenCLI Twitter] 完成: ${videos.length} 筆推文`);
    return buildDataSourceResult(rawTexts, videos, 'twitter-opencli', keyword);
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    console.warn('[OpenCLI Twitter] 無回覆讀取指令，退化為純搜尋');
    const { rawTexts, videos } = await this.searchAndFetch(keyword, options?.maxVideos ?? this.defaultOptions.maxTweets);
    return searchOnlyDeepCrawlResult(rawTexts, videos);
  }

  async checkAvailability(): Promise<boolean> {
    return this.client.ensureDaemonRunning();
  }

  private convertSearchItem(item: any, sourceKeyword: string): any {
    const now = new Date().toISOString();
    const fullText: string = item.text ?? '';
    return {
      title: fullText.substring(0, 200),
      description: fullText,
      author: item.author ?? '',
      video_url: item.url ?? '',
      publish_time: item.created_at ?? now,
      likes: String(item.likes ?? 0),
      collected_at: now,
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

  searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    return this.service.searchAndFetch(keyword, limit);
  }

  searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    return this.service.searchWithComments(keyword, options);
  }

  checkAvailability(): Promise<boolean> {
    return this.service.checkAvailability();
  }
}
