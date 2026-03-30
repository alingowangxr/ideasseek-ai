import { OpenCLIClient, createOpenCLIClient, buildDataSourceResult, searchOnlyDeepCrawlResult } from './opencli-client';
import { IDataSourceService, DataSourceResult, DeepCrawlResult, DeepCrawlOptions } from './data-source-interface';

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

    const results: any[] = await this.client.runCommand(['bilibili', 'search', keyword, '--limit', String(limit)]);
    const videos = results.map(item => this.convertSearchItem(item, keyword));
    const rawTexts = videos.map(v => v.title).filter(Boolean);

    console.log(`[OpenCLI Bilibili] 完成: ${videos.length} 筆影片`);
    // opencli bilibili search 的 score 是播放量，非按讚數
    return buildDataSourceResult(rawTexts, videos, 'bilibili-opencli', keyword, { note: 'likes=play_count' });
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    // opencli bilibili 無 comments 指令
    console.warn('[OpenCLI Bilibili] 無評論指令，退化為純搜尋');
    const { rawTexts, videos } = await this.searchAndFetch(keyword, options?.maxVideos ?? this.defaultOptions.maxVideos);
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
      publish_time: now,
      likes: String(item.score ?? 0),
      collected_at: now,
      comment_count: 0,
      bvid: this.client.extractBvid(item.url ?? ''),
      source_keyword: sourceKeyword,
    };
  }
}

export class OpenCLIBilibiliServiceAdapter implements IDataSourceService {
  private service: OpenCLIBilibiliService;

  constructor(options?: OpenCLIBilibiliOptions) {
    this.service = new OpenCLIBilibiliService(undefined, options);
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
