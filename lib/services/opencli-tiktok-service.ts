import { OpenCLIClient, createOpenCLIClient, buildDataSourceResult, searchOnlyDeepCrawlResult } from './opencli-client';
import { IDataSourceService, DataSourceResult, DeepCrawlResult, DeepCrawlOptions } from './data-source-interface';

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

    const results: any[] = await this.client.runCommand(['tiktok', 'search', keyword, '--limit', String(limit)]);
    const videos = results.map(item => this.convertSearchItem(item, keyword));
    const rawTexts = videos.map(v => v.title).filter(Boolean);

    console.log(`[OpenCLI TikTok] 完成: ${videos.length} 筆影片`);
    return buildDataSourceResult(rawTexts, videos, 'tiktok-opencli', keyword);
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    // opencli tiktok comment 指令只能發文，無法讀取評論
    console.warn('[OpenCLI TikTok] 無評論讀取指令，退化為純搜尋');
    const { rawTexts, videos } = await this.searchAndFetch(keyword, options?.maxVideos ?? this.defaultOptions.maxVideos);
    return searchOnlyDeepCrawlResult(rawTexts, videos);
  }

  async checkAvailability(): Promise<boolean> {
    return this.client.ensureDaemonRunning();
  }

  private convertSearchItem(item: any, sourceKeyword: string): any {
    const now = new Date().toISOString();
    const desc = item.desc ?? '';
    return {
      title: desc,
      description: desc,
      author: item.author ?? '',
      video_url: item.url ?? '',
      publish_time: now,
      likes: String(item.likes ?? 0),
      collected_at: now,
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
