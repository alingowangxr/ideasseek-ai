// 数据源工厂
import { TikHubServiceAdapter } from './tikhub-service';
import { TikTokServiceAdapter } from './tiktok-service';
import { BilibiliServiceAdapter } from './bilibili-service';
import { WeChatServiceAdapter } from './wechat-service';
import { YouTubeServiceAdapter } from './youtube-service';
import { XiaohongshuServiceAdapter } from './xiaohongshu-service';
import { TwitterServiceAdapter } from './twitter-service';
import { RedditServiceAdapter } from './reddit-service';
import { OpenCLIBilibiliServiceAdapter } from './opencli-bilibili-service';
import { OpenCLIXiaohongshuServiceAdapter } from './opencli-xiaohongshu-service';
import { OpenCLITikTokServiceAdapter } from './opencli-tiktok-service';
import { OpenCLITwitterServiceAdapter } from './opencli-twitter-service';
import { OpenCLIRedditServiceAdapter } from './opencli-reddit-service';
import { OpenCLIYouTubeServiceAdapter } from './opencli-youtube-service';
import { OpenCLIZhihuServiceAdapter } from './opencli-zhihu-service';
import { OpenCLIWeiboServiceAdapter } from './opencli-weibo-service';
import { IDataSourceService, DataSourceType, DataSourceResult, DeepCrawlResult, DeepCrawlOptions, TikTokCrawlOptions } from './data-source-interface';

// 支援 opencli/tikhub 切換的平台（有兩個 provider 可選）
type SwitchablePlatform = 'bilibili' | 'xiaohongshu' | 'tiktok' | 'twitter' | 'reddit' | 'youtube';

// 僅 opencli 支援（無 TikHub 後備）的平台
type OpenCLIOnlyPlatform = 'zhihu' | 'weibo';

type OpenCLICapablePlatform = SwitchablePlatform | OpenCLIOnlyPlatform;

// 数据源工厂类
export class DataSourceFactory {
  /**
   * 讀取環境變數，決定某平台使用哪個 provider。
   * 優先順序：DATASOURCE_<PLATFORM> > DATASOURCE_PROVIDER > 預設 tikhub
   */
  static getProviderForPlatform(platform: OpenCLICapablePlatform): 'opencli' | 'tikhub' {
    const platformKey = `DATASOURCE_${platform.toUpperCase()}`;
    const platformEnv = process.env[platformKey]?.toLowerCase();
    if (platformEnv === 'opencli') return 'opencli';
    if (platformEnv === 'tikhub') return 'tikhub';

    const globalEnv = process.env.DATASOURCE_PROVIDER?.toLowerCase();
    if (globalEnv === 'opencli') return 'opencli';

    return 'tikhub';
  }

  static createDataSource(type: DataSourceType): IDataSourceService {
    switch (type) {
      case 'tikhub':
        return new TikHubServiceAdapter();
      case 'tiktok':
        return DataSourceFactory.getProviderForPlatform('tiktok') === 'opencli'
          ? new OpenCLITikTokServiceAdapter()
          : new TikTokServiceAdapter();
      case 'bilibili':
        return DataSourceFactory.getProviderForPlatform('bilibili') === 'opencli'
          ? new OpenCLIBilibiliServiceAdapter()
          : new BilibiliServiceAdapter();
      case 'wechat':
        return new WeChatServiceAdapter();
      case 'youtube':
        return DataSourceFactory.getProviderForPlatform('youtube') === 'opencli'
          ? new OpenCLIYouTubeServiceAdapter()
          : new YouTubeServiceAdapter();
      case 'xiaohongshu':
        return DataSourceFactory.getProviderForPlatform('xiaohongshu') === 'opencli'
          ? new OpenCLIXiaohongshuServiceAdapter()
          : new XiaohongshuServiceAdapter();
      case 'twitter':
        return DataSourceFactory.getProviderForPlatform('twitter') === 'opencli'
          ? new OpenCLITwitterServiceAdapter()
          : new TwitterServiceAdapter();
      case 'reddit':
        return DataSourceFactory.getProviderForPlatform('reddit') === 'opencli'
          ? new OpenCLIRedditServiceAdapter()
          : new RedditServiceAdapter();
      case 'zhihu':
        return new OpenCLIZhihuServiceAdapter();
      case 'weibo':
        return new OpenCLIWeiboServiceAdapter();
      default:
        throw new Error(`不支持的数据源类型: ${type}`);
    }
  }

  static getSupportedSources(): DataSourceType[] {
    return ['tikhub', 'tiktok', 'bilibili', 'wechat', 'youtube', 'xiaohongshu', 'twitter', 'reddit', 'zhihu', 'weibo'];
  }

  static getSourceDisplayName(type: DataSourceType): string {
    const names: Record<DataSourceType, string> = {
      'tikhub': 'Douyin API',
      'tiktok': 'TikTok',
      'bilibili': 'Bilibili',
      'wechat': '微信视频号',
      'youtube': 'YouTube',
      'xiaohongshu': '小红书',
      'twitter': 'X (Twitter)',
      'reddit': 'Reddit',
      'zhihu': '知乎',
      'weibo': '微博',
    };
    return names[type] || type;
  }

  static getSourceDescription(type: DataSourceType): string {
    const switchable: SwitchablePlatform[] = ['bilibili', 'xiaohongshu', 'tiktok', 'twitter', 'reddit', 'youtube'];
    const opencliOnly: OpenCLIOnlyPlatform[] = ['zhihu', 'weibo'];

    // 純 opencli 平台
    if (opencliOnly.includes(type as OpenCLIOnlyPlatform)) {
      const deepCrawlNote = type === 'zhihu' ? '，支援問答深爬' : '';
      return `${DataSourceFactory.getSourceDisplayName(type)}（opencli 免費，需本機 Chrome${deepCrawlNote}）`;
    }

    // 可切換平台
    if (switchable.includes(type as SwitchablePlatform)) {
      const isOpenCLI = DataSourceFactory.getProviderForPlatform(type as SwitchablePlatform) === 'opencli';
      return isOpenCLI
        ? `${DataSourceFactory.getSourceDisplayName(type)}（opencli 免費，需本機 Chrome）`
        : `${DataSourceFactory.getSourceDisplayName(type)} API（TikHub，按需付費）`;
    }

    // 固定 TikHub 平台
    return `${DataSourceFactory.getSourceDisplayName(type)} API（TikHub，按需付費）`;
  }

  static supportsDeepCrawl(type: DataSourceType): boolean {
    const switchable: SwitchablePlatform[] = ['bilibili', 'xiaohongshu', 'tiktok', 'twitter', 'reddit', 'youtube'];

    if (switchable.includes(type as SwitchablePlatform)
        && DataSourceFactory.getProviderForPlatform(type as SwitchablePlatform) === 'opencli') {
      // opencli 模式下的深爬支援：
      // - Reddit ✅ (reddit read 可取得貼文+留言)
      // - YouTube ✅ (transcript)
      // - Bilibili ❌ (無 comments 指令)
      // - 其餘 ❌
      return type === 'reddit' || type === 'youtube';
    }

    // 知乎固定 opencli，支援問答深爬
    if (type === 'zhihu') return true;

    // 微博僅搜尋
    if (type === 'weibo') return false;

    // TikHub 模式：全部支援
    return type === 'tikhub' || type === 'tiktok' || type === 'bilibili' ||
           type === 'wechat' || type === 'youtube' || type === 'xiaohongshu' ||
           type === 'twitter' || type === 'reddit';
  }

  // ── 便捷建立方法 ────────────────────────────────────────────────

  static createTikHubDataSource(): TikHubServiceAdapter {
    return new TikHubServiceAdapter();
  }

  static createTikTokDataSource(): TikTokServiceAdapter {
    return new TikTokServiceAdapter();
  }

  static createBilibiliDataSource(): BilibiliServiceAdapter {
    return new BilibiliServiceAdapter();
  }

  static createWeChatDataSource(): WeChatServiceAdapter {
    return new WeChatServiceAdapter();
  }

  static createYouTubeDataSource(): YouTubeServiceAdapter {
    return new YouTubeServiceAdapter();
  }

  static createXiaohongshuDataSource(): XiaohongshuServiceAdapter {
    return new XiaohongshuServiceAdapter();
  }

  static createTwitterDataSource(): TwitterServiceAdapter {
    return new TwitterServiceAdapter();
  }

  static createRedditDataSource(): RedditServiceAdapter {
    return new RedditServiceAdapter();
  }
}
