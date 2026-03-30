import { OpenCLIClient, createOpenCLIClient, buildDataSourceResult, searchOnlyDeepCrawlResult } from './opencli-client';
import { IDataSourceService, DataSourceResult, DeepCrawlResult, DeepCrawlOptions } from './data-source-interface';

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

    const results: any[] = await this.client.runCommand(['weibo', 'search', keyword, '--limit', String(limit)]);
    const videos = results.map(item => this.convertSearchItem(item, keyword));
    const rawTexts = videos.map(v => v.title).filter(Boolean);

    console.log(`[OpenCLI 微博] 完成: ${videos.length} 筆微博`);
    return buildDataSourceResult(rawTexts, videos, 'weibo-opencli', keyword);
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    console.warn('[OpenCLI 微博] 無評論指令，退化為純搜尋');
    const { rawTexts, videos } = await this.searchAndFetch(keyword, options?.maxVideos ?? this.defaultOptions.maxPosts);
    return searchOnlyDeepCrawlResult(rawTexts, videos);
  }

  async checkAvailability(): Promise<boolean> {
    return this.client.ensureDaemonRunning();
  }

  private convertSearchItem(item: any, sourceKeyword: string): any {
    const now = new Date().toISOString();
    return {
      title: item.title ?? '',
      description: item.title ?? '',
      author: item.author ?? '',
      video_url: item.url ?? '',
      publish_time: item.time ?? now,
      likes: '0',
      collected_at: now,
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
