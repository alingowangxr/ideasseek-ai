// opencli YouTube 資料源服務
// 支援搜尋 + 逐字稿深爬（transcript 是高品質痛點分析文本）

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

export interface OpenCLIYouTubeOptions {
  maxVideos?: number;
  requestDelay?: number;
}

export class OpenCLIYouTubeService implements IDataSourceService {
  private client: OpenCLIClient;
  private defaultOptions: Required<OpenCLIYouTubeOptions>;

  constructor(client?: OpenCLIClient, options?: OpenCLIYouTubeOptions) {
    this.client = client ?? createOpenCLIClient();
    this.defaultOptions = {
      maxVideos: 10, // 逐字稿抓取較耗時，預設較少
      requestDelay: 2500,
    };
    if (options) Object.assign(this.defaultOptions, options);
  }

  async searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    console.log(`[OpenCLI YouTube] 搜尋: ${keyword}, 限制: ${limit}`);

    const rawTexts: string[] = [];
    const videos: any[] = [];

    const results: any[] = await this.client.runCommand([
      'youtube', 'search', keyword, '--limit', String(limit),
    ]);

    for (const item of results) {
      const video = this.convertSearchItem(item, keyword);
      videos.push(video);

      if (video.title && video.title.length > 5) rawTexts.push(video.title);
    }

    const uniqueTexts = [...new Set(rawTexts)].filter(t => t.trim().length > 5);

    console.log(`[OpenCLI YouTube] 完成: ${videos.length} 部影片, ${uniqueTexts.length} 條文本`);

    return {
      rawTexts: uniqueTexts,
      videos,
      metadata: {
        source: 'youtube-opencli',
        keyword,
        totalResults: videos.length,
        returnedResults: videos.length,
      },
    };
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    console.log(`[OpenCLI YouTube] 深度搜尋（含逐字稿）: ${keyword}`);

    const maxVideos = options?.maxVideos ?? this.defaultOptions.maxVideos;
    const { videos: videoList } = await this.searchAndFetch(keyword, maxVideos);

    if (videoList.length === 0) {
      return { rawTexts: [], videos: [], allComments: [], videoCount: 0, commentCount: 0 };
    }

    const rawTexts: string[] = [];
    const transcriptTexts: string[] = [];

    // 先收集標題文本
    for (const video of videoList) {
      if (video.title && video.title.length > 5) rawTexts.push(video.title);
    }

    console.log(`[OpenCLI YouTube] 開始抓取 ${videoList.length} 部影片逐字稿...`);

    for (const video of videoList) {
      const videoId = this.client.extractYoutubeVideoId(video.video_url);
      if (!videoId) {
        console.warn(`[OpenCLI YouTube] 無法擷取 video ID，略過: ${video.video_url}`);
        continue;
      }

      try {
        console.log(`[OpenCLI YouTube] 抓取逐字稿: ${videoId} (${video.title})`);

        const transcript: any[] = await this.client.runCommand([
          'youtube', 'transcript', videoId,
        ]);

        // opencli youtube transcript 回傳 [{text: "..."}]，文本已整合
        for (const segment of transcript) {
          const text: string = segment.text ?? '';
          if (text.length > 10) {
            // 逐字稿可能很長，切割成句子片段加入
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

    // 逐字稿作為高品質文本加入 rawTexts，但不放入 allComments
    const allTexts = [...new Set([...rawTexts, ...transcriptTexts])];

    console.log(
      `[OpenCLI YouTube] 完成: ${videoList.length} 部影片, ` +
      `${transcriptTexts.length} 段逐字稿, ${allTexts.length} 條文本`
    );

    // allComments 留空（逐字稿不是評論，放入 rawTexts 供聚類使用）
    return {
      rawTexts: allTexts,
      videos: videoList,
      allComments: [],
      videoCount: videoList.length,
      commentCount: 0,
    };
  }

  async checkAvailability(): Promise<boolean> {
    const running = await this.client.checkDaemonRunning();
    if (!running) throw new OpenCLIDaemonError();
    return true;
  }

  private convertSearchItem(item: any, sourceKeyword: string): any {
    return {
      title: item.title ?? '',
      description: item.title ?? '',
      author: item.channel ?? '',
      video_url: item.url ?? '',
      publish_time: new Date().toISOString(),
      likes: '0', // opencli youtube search 不提供按讚數
      collected_at: new Date().toISOString(),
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
