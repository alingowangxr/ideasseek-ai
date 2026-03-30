// opencli Reddit 資料源服務
// 支援搜尋 + 深爬留言（透過 reddit read <url> 取得貼文串）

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

export interface OpenCLIRedditOptions {
  maxPosts?: number;
  maxCommentsPerPost?: number; // reddit read 的 --replies 參數
  commentDepth?: number;       // reddit read 的 --max-depth 參數
  requestDelay?: number;
}

export class OpenCLIRedditService implements IDataSourceService {
  private client: OpenCLIClient;
  private defaultOptions: Required<OpenCLIRedditOptions>;

  constructor(client?: OpenCLIClient, options?: OpenCLIRedditOptions) {
    this.client = client ?? createOpenCLIClient();
    this.defaultOptions = {
      maxPosts: 15,
      maxCommentsPerPost: 5,
      commentDepth: 2,
      requestDelay: 2000,
    };
    if (options) Object.assign(this.defaultOptions, options);
  }

  async searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    console.log(`[OpenCLI Reddit] 搜尋: ${keyword}, 限制: ${limit}`);

    const rawTexts: string[] = [];
    const videos: any[] = [];

    const results: any[] = await this.client.runCommand([
      'reddit', 'search', keyword, '--limit', String(limit),
    ]);

    for (const item of results) {
      const post = this.convertSearchItem(item, keyword);
      videos.push(post);

      if (post.title && post.title.length > 5) rawTexts.push(post.title);
    }

    const uniqueTexts = [...new Set(rawTexts)].filter(t => t.trim().length > 5);

    console.log(`[OpenCLI Reddit] 完成: ${videos.length} 筆貼文, ${uniqueTexts.length} 條文本`);

    return {
      rawTexts: uniqueTexts,
      videos,
      metadata: {
        source: 'reddit-opencli',
        keyword,
        totalResults: videos.length,
        returnedResults: videos.length,
      },
    };
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    console.log(`[OpenCLI Reddit] 深度搜尋（含留言）: ${keyword}`);

    const maxPosts = options?.maxVideos ?? this.defaultOptions.maxPosts;
    const maxComments = options?.maxCommentsPerVideo ?? this.defaultOptions.maxCommentsPerPost;

    const { videos: postList } = await this.searchAndFetch(keyword, maxPosts);

    if (postList.length === 0) {
      return { rawTexts: [], videos: [], allComments: [], videoCount: 0, commentCount: 0 };
    }

    const rawTexts: string[] = [];
    const commentTexts: string[] = [];
    const allComments: any[] = [];

    // 先收集標題文本
    for (const post of postList) {
      if (post.title && post.title.length > 5) rawTexts.push(post.title);
    }

    console.log(`[OpenCLI Reddit] 開始讀取 ${postList.length} 篇貼文留言...`);

    for (const post of postList) {
      try {
        console.log(`[OpenCLI Reddit] 讀取: ${post.video_url}`);

        // reddit read 回傳陣列：第一筆 type=POST，其餘為 L0/L1/L2 留言
        const thread: any[] = await this.client.runCommand([
          'reddit', 'read', post.video_url,
          '--sort', 'best',
          '--max-depth', String(this.defaultOptions.commentDepth),
          '--replies', String(maxComments),
        ]);

        for (const entry of thread) {
          if (entry.type === 'POST') {
            // 貼文正文補充到影片 description 與 rawTexts
            if (entry.text && entry.text.length > 10) {
              rawTexts.push(entry.text);
              post.description = entry.text;
            }
          } else {
            // L0 / L1 / L2 留言
            if (!entry.text || entry.text.length <= 5) continue;
            const comment = {
              video_title: post.title,
              comment_text: entry.text,
              username: entry.author ?? '',
              likes: String(entry.score ?? 0),
              comment_level: entry.type,
            };
            allComments.push(comment);
            commentTexts.push(entry.text);
          }
        }

        console.log(`[OpenCLI Reddit] 取得 ${thread.length - 1} 條留言`);
      } catch (err) {
        console.error(`[OpenCLI Reddit] 讀取失敗 (${post.video_url}):`, err);
      }

      await new Promise(r => setTimeout(r, this.defaultOptions.requestDelay));
    }

    const allTexts = [...new Set([...rawTexts, ...commentTexts])];

    console.log(
      `[OpenCLI Reddit] 完成: ${postList.length} 篇貼文, ` +
      `${allComments.length} 條留言, ${allTexts.length} 條文本`
    );

    return {
      rawTexts: allTexts,
      videos: postList,
      allComments,
      videoCount: postList.length,
      commentCount: allComments.length,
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
      author: item.author ?? '',
      video_url: item.url ?? '',
      publish_time: new Date().toISOString(),
      likes: String(item.score ?? 0),
      collected_at: new Date().toISOString(),
      comment_count: item.comments ?? 0,
      subreddit: item.subreddit ?? '',
      source_keyword: sourceKeyword,
    };
  }
}

export class OpenCLIRedditServiceAdapter implements IDataSourceService {
  private service: OpenCLIRedditService;

  constructor(options?: OpenCLIRedditOptions) {
    this.service = new OpenCLIRedditService(undefined, options);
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
