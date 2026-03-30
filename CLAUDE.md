# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

SeekMoney (找商机：用户痛点发现器) is a full-stack web application that helps indie developers and product managers automatically discover user pain points from Chinese social media platforms using AI-powered semantic clustering and deep analysis.

**Core Functionality:**
- Crawls user-generated content from multiple platforms (Douyin, Xiaohongshu, TikTok, Bilibili, WeChat, YouTube)
- Performs semantic clustering using GLM embedding-3 + DBSCAN algorithm (Python) or TypeScript clustering
- Generates deep pain point analysis using GLM-4.6 thinking model
- Scores business opportunity priority based on demand, market size, and competition
- Supports Chinese/English with full internationalization

## Development Commands

```bash
# Development
npm run dev              # Start dev server with Turbopack

# Production
npm run build            # Build for production
npm run start            # Start production server

# Code Quality
npm run lint             # Run ESLint

# Tests
npm test                 # Run clustering tests
npm run test:quick       # Run quick clustering tests

# Python Dependencies
pip install -r requirements.txt
```

## Required Environment Variables

Create `.env.local` with:

```env
# Required: TikHub API (data collection)
TIKHUB_API_TOKEN=your_tikhub_api_token_here
TIKHUB_USE_CHINA_DOMAIN=false
TIKHUB_ENABLE_CACHE=true

# Required: Zhipu AI GLM API (LLM analysis)
GLM_API_KEY=your_glm_api_key_here
GLM_MODEL_NAME=glm-4.6
GLM_EMBEDDING_MODEL=embedding-3

# Optional: Embedding Provider Selection
EMBEDDING_PROVIDER=zhipuai  # Options: 'zhipuai' | 'openai' | 'auto'

# Optional: OpenAI Embedding Configuration
# OPENAI_API_KEY=sk-your_openai_api_key_here
# OPENAI_EMBEDDING_MODEL=text-embedding-3-small
```

Get API keys from:
- Zhipu AI: https://open.bigmodel.cn/
- TikHub: https://api.tikhub.io/
- OpenAI: https://platform.openai.com/

### Embedding Provider Options

The system supports multiple embedding providers for semantic clustering:

| Provider | Model | Dimensions | Environment Variables |
|----------|-------|------------|----------------------|
| Zhipu AI | embedding-3 | 1024 | `EMBEDDING_PROVIDER=zhipuai` |
| OpenAI | text-embedding-3-small | 512 | `EMBEDDING_PROVIDER=openai` + `OPENAI_API_KEY` |
| OpenAI | text-embedding-3-large | 3072 | `EMBEDDING_PROVIDER=openai` + `OPENAI_API_KEY` |

**Note**: Current version requires Zhipu GLM for LLM analysis. Only embedding can be switched to OpenAI.

## Architecture Overview

### Job Processing Pipeline

The application uses an asynchronous job-based architecture:

1. **Job Creation** (`lib/services/job-manager.ts`): Creates UUID-tracked jobs via `/api/analyze`
2. **Data Collection**: TikHub API fetches video/comment data from social platforms
3. **Data Cleaning**: Noise filtering and quality scoring in `lib/semantic_clustering.py`
4. **Semantic Clustering**: Embedding-3 + DBSCAN via Python subprocess or TypeScript
5. **AI Analysis**: GLM-4.6 deep analysis of each cluster
6. **Priority Scoring**: Multi-factor business opportunity assessment
7. **Result Polling**: Frontend uses SWR to poll `/api/jobs/[jobId]`

### Key Design Patterns

**Factory Pattern** (`lib/services/data-source-factory.ts`):
- Abstracts data sources behind `IDataSourceService` interface
- Supports: `tikhub` (Douyin), `tiktok`, `bilibili`, `wechat`, `youtube`, `xiaohongshu`
- All data sources use TikHub API internally
- Use `DataSourceFactory.createDataSource(type)` to get appropriate service

**Service Layer Organization**:
- `job-manager.ts`: Central orchestration of the pain-point analysis pipeline
- `ai-product-job-manager.ts`: Orchestration for the AI product ideation pipeline
- `ai-product-service.ts`: AI product concept generation from clusters
- `tikhub-client.ts`: TikHub API client with caching and cost tracking
- `analysis-storage-service.ts`: Persists raw + clustered results to `analysis-results/` on disk
- `glm-service.ts`: Zhipu AI API integration with thinking model support
- `clustering-service.ts`: TypeScript wrapper for Python semantic clustering
- `priority-scoring.ts`: Business priority calculation
- Data source adapters: `tikhub-service.ts`, `tiktok-service.ts`, `bilibili-service.ts`, `wechat-service.ts`, `youtube-service.ts`, `xiaohongshu-service.ts`, `twitter-service.ts`, `reddit-service.ts`

### Internationalization Architecture

- URL-based routing with locale prefix: `/zh/`, `/en/`, `/zh-TW/`
- `next-intl` for translation management
- `src/middleware.ts`: Auto-detects browser language, always shows locale prefix
- Translation files: `src/messages/zh.json`, `src/messages/en.json`, `src/messages/zh-TW.json`
- AI analysis respects current locale via `job.locale` parameter

### Data Flow

```
User Input (keywords + data source)
    ↓
DataSourceFactory → Crawler Service
    ↓
Raw Video Data + Comment Data
    ↓
Separate Clustering (videos vs comments to avoid semantic层次混淆)
    ↓
Python: semantic_clustering.py
  - DataCleaner: Noise filtering, quality scoring
  - ZhipuEmbedding: Get embeddings via GLM API
  - SemanticClusterer: DBSCAN with cosine distance
    ↓
Cluster Results (with representative texts)
    ↓
GLM-4.6 Analysis (per cluster)
  - Pain depth (surface → root causes → scenarios)
  - Market landscape (existing solutions → unmet needs)
  - MVP plan (features → validation → timeline)
  - Market size score (0-5)
    ↓
Priority Scoring (demand + market + competition)
    ↓
Sorted Results → Frontend Display
```

### Python Integration

Python scripts are invoked via `spawn()` subprocess with JSON over stdin/stdout:

- `lib/semantic_clustering.py`: Main clustering service
  - Accepts parameters: `--stdin`, `--min-length`, `--eps`, `--min-samples`
  - Returns JSON with clusters, representative texts
  - Auto-calculates DBSCAN parameters based on data size if not specified

- `lib/services/clustering/`: TypeScript clustering service (alternative to Python)

### Data Quality Grading

The system automatically grades data reliability:
- **exploratory** (<50 items): Small sample, results should be validated
- **preliminary** (50-200 items): Medium confidence, good for initial research
- **reliable** (≥200 items): High confidence, statistically significant

### Clustering Behavior

- Videos and comments are clustered **separately** to avoid mixing different semantic levels
- Video clusters appear first in results, followed by comment clusters
- Minimum cluster size: 3 items (for statistical significance)
- Python automatically calculates `min_samples` based on data size if not specified
- Fallback clustering uses keyword matching if Python service fails
- **Two clustering options available**:
  - **Python** (`lib/semantic_clustering.py`): GLM embeddings + DBSCAN, called via subprocess
  - **TypeScript** (`lib/services/clustering/`): Native clustering with OpenAI/GLM embeddings

## API Routes

- `POST /api/analyze`: Create new analysis job (returns 202 with jobId)
- `GET /api/jobs/[jobId]`: Poll job status and results (used by SWR)

## Data Sources

All data sources are powered by TikHub API (stable, pay-per-use ~¥0.01/request, 24-hour cache):

| Source | Platform |
|--------|----------|
| `tikhub` | Douyin (抖音) |
| `tiktok` | TikTok |
| `bilibili` | Bilibili (B站) |
| `wechat` | WeChat Channels (微信视频号) |
| `youtube` | YouTube |
| `xiaohongshu` | Xiaohongshu (小红书) |
| `twitter` | Twitter/X |
| `reddit` | Reddit |

## Second Pipeline: AI Product Analysis

The `/ai-product` route runs a separate pipeline that generates **AI product ideas** instead of pain-point clusters:

- **API**: `POST /api/analyze-ai-product` → `GET /api/ai-product-jobs/[jobId]`
- **Manager**: `lib/services/ai-product-job-manager.ts` (same async job pattern as `job-manager.ts`)
- **Service**: `lib/services/ai-product-service.ts` — analyses clusters to propose concrete AI product concepts (name, category, features, tech stack, roadmap, difficulty, market potential)
- **Components**: `AIProductCard.tsx`, `AIProductDetailModal.tsx`

## Component Structure

- `AnalysisForm.tsx`: Keyword input, data source selection, deep crawl toggle
- `JobStatus.tsx`: Real-time job progress with SWR polling
- `ResultsTable.tsx`: Sortable results with priority indicators
- `DetailModal.tsx`: Full cluster analysis with representative texts
- `DataQualityBanner.tsx`: Visual indicator of data reliability level
- `ExportButton.tsx`: CSV export of analysis results
- `RawDataExportButton.tsx`: Export raw crawler data and clustered groups

## Important Notes

- **Cost Monitoring**: TikHub API has usage tracking via `getUsageStats()` method on `TikHubAPIClient`.
- **Clustering Parameters**: The Python script auto-calculates optimal DBSCAN parameters. Only override if you understand the impact.
- **Analysis Storage**: Completed analyses are written to `analysis-results/<date>_<keyword>_<shortId>/` by `analysis-storage-service.ts`. This directory is not gitignored by default — avoid committing large result sets.

## License Considerations

- Main project: MIT License

## Frontend State Management

- **SWR**: Used for polling job status (`/api/jobs/[jobId]`)
- **React State**: Local component state for forms and UI
- **URL Params**: Locale and other routing state
- **No Global State**: Application uses direct API calls with SWR, no Redux/Zustand
