import { OpenCLIClient, createOpenCLIClient, buildDataSourceResult, searchOnlyDeepCrawlResult } from './opencli-client';
import { IDataSourceService, DataSourceResult, DeepCrawlResult, DeepCrawlOptions } from './data-source-interface';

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

    const results: any[] = await this.client.runCommand(['xiaohongshu', 'search', keyword, '--limit', String(limit)]);
    const videos = results.map(item => this.convertSearchItem(item, keyword));
    const rawTexts = videos.map(v => v.title).filter(Boolean);

    console.log(`[OpenCLI XHS] 完成: ${videos.length} 筆筆記`);
    return buildDataSourceResult(rawTexts, videos, 'xiaohongshu-opencli', keyword);
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    console.warn('[OpenCLI XHS] 無評論指令，退化為純搜尋');
    const { rawTexts, videos } = await this.searchAndFetch(keyword, options?.maxVideos ?? this.defaultOptions.maxNotes);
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
      publish_time: item.published_at ?? now,
      likes: String(item.likes ?? 0),
      collected_at: now,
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
