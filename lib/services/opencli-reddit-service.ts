import { OpenCLIClient, createOpenCLIClient, buildDataSourceResult } from './opencli-client';
import { IDataSourceService, DataSourceResult, DeepCrawlResult, DeepCrawlOptions } from './data-source-interface';

export interface OpenCLIRedditOptions {
  maxPosts?: number;
  maxCommentsPerPost?: number;
  commentDepth?: number;
  requestDelay?: number;
}

export class OpenCLIRedditService implements IDataSourceService {
  private client: OpenCLIClient;
  private defaultOptions: Required<OpenCLIRedditOptions>;

  constructor(client?: OpenCLIClient, options?: OpenCLIRedditOptions) {
    this.client = client ?? createOpenCLIClient();
    this.defaultOptions = { maxPosts: 15, maxCommentsPerPost: 5, commentDepth: 2, requestDelay: 2000 };
    if (options) Object.assign(this.defaultOptions, options);
  }

  async searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    console.log(`[OpenCLI Reddit] 搜尋: ${keyword}, 限制: ${limit}`);

    const results: any[] = await this.client.runCommand(['reddit', 'search', keyword, '--limit', String(limit)]);
    const videos = results.map(item => this.convertSearchItem(item, keyword));
    const rawTexts = videos.map(v => v.title).filter(Boolean);

    console.log(`[OpenCLI Reddit] 完成: ${videos.length} 筆貼文`);
    return buildDataSourceResult(rawTexts, videos, 'reddit-opencli', keyword);
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    console.log(`[OpenCLI Reddit] 深度搜尋（含留言）: ${keyword}`);

    const maxPosts = options?.maxVideos ?? this.defaultOptions.maxPosts;
    const maxComments = options?.maxCommentsPerVideo ?? this.defaultOptions.maxCommentsPerPost;

    // 複用 searchAndFetch 的 rawTexts，不重建
    const { videos: postList, rawTexts: titleTexts } = await this.searchAndFetch(keyword, maxPosts);
    if (postList.length === 0) {
      return { rawTexts: [], videos: [], allComments: [], videoCount: 0, commentCount: 0 };
    }

    const commentTexts: string[] = [];
    const allComments: any[] = [];

    console.log(`[OpenCLI Reddit] 開始讀取 ${postList.length} 篇貼文留言...`);

    for (const post of postList) {
      try {
        const thread: any[] = await this.client.runCommand([
          'reddit', 'read', post.video_url,
          '--sort', 'best',
          '--max-depth', String(this.defaultOptions.commentDepth),
          '--replies', String(maxComments),
        ]);

        for (const entry of thread) {
          if (entry.type === 'POST') {
            if (entry.text && entry.text.length > 10) {
              commentTexts.push(entry.text);
              post.description = entry.text;
            }
          } else {
            if (!entry.text || entry.text.length <= 5) continue;
            allComments.push({
              video_title: post.title,
              comment_text: entry.text,
              username: entry.author ?? '',
              likes: String(entry.score ?? 0),
              comment_level: entry.type,
            });
            commentTexts.push(entry.text);
          }
        }
      } catch (err) {
        console.error(`[OpenCLI Reddit] 讀取失敗 (${post.video_url}):`, err);
      }

      await new Promise(r => setTimeout(r, this.defaultOptions.requestDelay));
    }

    const allTexts = [...new Set([...titleTexts, ...commentTexts])];
    console.log(`[OpenCLI Reddit] 完成: ${postList.length} 篇, ${allComments.length} 條留言`);

    return { rawTexts: allTexts, videos: postList, allComments, videoCount: postList.length, commentCount: allComments.length };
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
