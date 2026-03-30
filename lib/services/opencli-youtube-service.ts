import { OpenCLIClient, createOpenCLIClient, buildDataSourceResult } from './opencli-client';
import { IDataSourceService, DataSourceResult, DeepCrawlResult, DeepCrawlOptions } from './data-source-interface';

const MAX_TRANSCRIPT_SENTENCES = 500;

export interface OpenCLIYouTubeOptions {
  maxVideos?: number;
  requestDelay?: number;
}

export class OpenCLIYouTubeService implements IDataSourceService {
  private client: OpenCLIClient;
  private defaultOptions: Required<OpenCLIYouTubeOptions>;

  constructor(client?: OpenCLIClient, options?: OpenCLIYouTubeOptions) {
    this.client = client ?? createOpenCLIClient();
    this.defaultOptions = { maxVideos: 10, requestDelay: 2500 };
    if (options) Object.assign(this.defaultOptions, options);
  }

  async searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    console.log(`[OpenCLI YouTube] 搜尋: ${keyword}, 限制: ${limit}`);

    const results: any[] = await this.client.runCommand(['youtube', 'search', keyword, '--limit', String(limit)]);
    const videos = results.map(item => this.convertSearchItem(item, keyword));
    const rawTexts = videos.map(v => v.title).filter(Boolean);

    console.log(`[OpenCLI YouTube] 完成: ${videos.length} 部影片`);
    return buildDataSourceResult(rawTexts, videos, 'youtube-opencli', keyword);
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    console.log(`[OpenCLI YouTube] 深度搜尋（含逐字稿）: ${keyword}`);

    const maxVideos = options?.maxVideos ?? this.defaultOptions.maxVideos;
    const { videos: videoList, rawTexts: titleTexts } = await this.searchAndFetch(keyword, maxVideos);

    if (videoList.length === 0) {
      return { rawTexts: [], videos: [], allComments: [], videoCount: 0, commentCount: 0 };
    }

    const transcriptTexts: string[] = [];

    console.log(`[OpenCLI YouTube] 開始抓取 ${videoList.length} 部影片逐字稿...`);

    for (const video of videoList) {
      if (transcriptTexts.length >= MAX_TRANSCRIPT_SENTENCES) break;

      const videoId = this.client.extractYoutubeVideoId(video.video_url);
      if (!videoId) {
        console.warn(`[OpenCLI YouTube] 無法擷取 video ID，略過: ${video.video_url}`);
        continue;
      }

      try {
        const transcript: any[] = await this.client.runCommand(['youtube', 'transcript', videoId]);

        for (const segment of transcript) {
          const text: string = segment.text ?? '';
          if (text.length > 10) {
            const sentences = text.split(/[。.!?！？\n]/).map((s: string) => s.trim()).filter((s: string) => s.length > 10);
            transcriptTexts.push(...sentences);
          }
        }

        console.log(`[OpenCLI YouTube] ${videoId}: 逐字稿已加入`);
      } catch (err) {
        console.error(`[OpenCLI YouTube] 逐字稿抓取失敗 (${videoId}):`, err);
      }

      await new Promise(r => setTimeout(r, this.defaultOptions.requestDelay));
    }

    const allTexts = [...new Set([...titleTexts, ...transcriptTexts])];

    console.log(`[OpenCLI YouTube] 完成: ${videoList.length} 部影片, ${transcriptTexts.length} 段逐字稿, ${allTexts.length} 條文本`);

    return { rawTexts: allTexts, videos: videoList, allComments: [], videoCount: videoList.length, commentCount: 0 };
  }

  async checkAvailability(): Promise<boolean> {
    return this.client.ensureDaemonRunning();
  }

  private convertSearchItem(item: any, sourceKeyword: string): any {
    const now = new Date().toISOString();
    return {
      title: item.title ?? '',
      description: item.title ?? '',
      author: item.channel ?? '',
      video_url: item.url ?? '',
      publish_time: now,
      likes: '0',
      collected_at: now,
      comment_count: 0,
      views: item.views ?? '',
      duration: item.duration ?? '',
      source_keyword: sourceKeyword,
    };
  }
}

export class OpenCLIYouTubeServiceAdapter implements IDataSourceService {
  private service: OpenCLIYouTubeService;

  constructor(options?: OpenCLIYouTubeOptions) {
    this.service = new OpenCLIYouTubeService(undefined, options);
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
