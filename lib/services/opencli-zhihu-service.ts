// opencli 知乎資料源服務（全新平台，TikHub 無支援）
// 支援搜尋 + 問題回答深爬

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

export interface OpenCLIZhihuOptions {
  maxItems?: number;
  maxAnswersPerQuestion?: number;
  requestDelay?: number;
}

export class OpenCLIZhihuService implements IDataSourceService {
  private client: OpenCLIClient;
  private defaultOptions: Required<OpenCLIZhihuOptions>;

  constructor(client?: OpenCLIClient, options?: OpenCLIZhihuOptions) {
    this.client = client ?? createOpenCLIClient();
    this.defaultOptions = {
      maxItems: 15,
      maxAnswersPerQuestion: 5,
      requestDelay: 2000,
    };
    if (options) Object.assign(this.defaultOptions, options);
  }

  async searchAndFetch(keyword: string, limit: number): Promise<DataSourceResult> {
    console.log(`[OpenCLI 知乎] 搜尋: ${keyword}, 限制: ${limit}`);

    const rawTexts: string[] = [];
    const videos: any[] = [];

    const results: any[] = await this.client.runCommand([
      'zhihu', 'search', keyword, '--limit', String(limit),
    ]);

    for (const item of results) {
      const post = this.convertSearchItem(item, keyword);
      videos.push(post);

      if (post.title && post.title.length > 5) rawTexts.push(post.title);
    }

    const uniqueTexts = [...new Set(rawTexts)].filter(t => t.trim().length > 5);

    console.log(`[OpenCLI 知乎] 完成: ${videos.length} 筆結果, ${uniqueTexts.length} 條文本`);

    return {
      rawTexts: uniqueTexts,
      videos,
      metadata: {
        source: 'zhihu-opencli',
        keyword,
        totalResults: videos.length,
        returnedResults: videos.length,
      },
    };
  }

  async searchWithComments(keyword: string, options?: DeepCrawlOptions): Promise<DeepCrawlResult> {
    console.log(`[OpenCLI 知乎] 深度搜尋（含問答）: ${keyword}`);

    const maxItems = options?.maxVideos ?? this.defaultOptions.maxItems;
    const maxAnswers = options?.maxCommentsPerVideo ?? this.defaultOptions.maxAnswersPerQuestion;

    const { videos: itemList } = await this.searchAndFetch(keyword, maxItems);

    if (itemList.length === 0) {
      return { rawTexts: [], videos: [], allComments: [], videoCount: 0, commentCount: 0 };
    }

    const rawTexts: string[] = [];
    const answerTexts: string[] = [];
    const allComments: any[] = [];

    // 先收集標題
    for (const item of itemList) {
      if (item.title && item.title.length > 5) rawTexts.push(item.title);
    }

    // 只對 type='question' 的項目抓取回答
    const questionItems = itemList.filter(item => item.zhihu_type === 'question');
    console.log(`[OpenCLI 知乎] 共 ${questionItems.length} 個問題，開始抓取回答...`);

    for (const item of questionItems) {
      const questionId = this.client.extractZhihuQuestionId(item.video_url);
      if (!questionId) {
        console.warn(`[OpenCLI 知乎] 無法擷取 question ID: ${item.video_url}`);
        continue;
      }

      try {
        console.log(`[OpenCLI 知乎] 抓取問題 ${questionId}: ${item.title}`);

        const answers: any[] = await this.client.runCommand([
          'zhihu', 'question', questionId, '--limit', String(maxAnswers),
        ]);

        for (const answer of answers) {
          const content: string = answer.content ?? '';
          if (content.length <= 5) continue;

          const comment = {
            video_title: item.title,
            comment_text: content,
            username: answer.author ?? '',
            likes: String(answer.votes ?? 0),
          };
          allComments.push(comment);
          answerTexts.push(content);
        }

        console.log(`[OpenCLI 知乎] 問題 ${questionId}: 取得 ${answers.length} 個回答`);
      } catch (err) {
        console.error(`[OpenCLI 知乎] 抓取回答失敗 (${questionId}):`, err);
      }

      await new Promise(r => setTimeout(r, this.defaultOptions.requestDelay));
    }

    const allTexts = [...new Set([...rawTexts, ...answerTexts])];

    console.log(
      `[OpenCLI 知乎] 完成: ${itemList.length} 筆結果, ` +
      `${allComments.length} 個回答, ${allTexts.length} 條文本`
    );

    return {
      rawTexts: allTexts,
      videos: itemList,
      allComments,
      videoCount: itemList.length,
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
      likes: String(item.votes ?? 0),
      collected_at: new Date().toISOString(),
      comment_count: 0,
      zhihu_type: item.type ?? '',  // 'answer' | 'article' | 'question'
      source_keyword: sourceKeyword,
    };
  }
}

export class OpenCLIZhihuServiceAdapter implements IDataSourceService {
  private service: OpenCLIZhihuService;

  constructor(options?: OpenCLIZhihuOptions) {
    this.service = new OpenCLIZhihuService(undefined, options);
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
