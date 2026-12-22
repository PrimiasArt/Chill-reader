import type { CrawlSearchResult } from '../../types';
import { getApiBase } from '../apiConfig';

export type CrawlerSourceFilter = 'all' | 'truyenfull' | 'truyenhoan' | 'metruyenchu' | 'wetruyen' | 'hh3d';

export interface CrawlerSourceOption {
  id: CrawlerSourceFilter;
  name: string;
  badge: string;
  description: string;
}

export const CRAWLER_SOURCES: CrawlerSourceOption[] = [
  {
    id: 'all',
    name: 'Tất cả nguồn',
    badge: 'Đa nguồn',
    description: 'Quét song song toàn bộ các kho truyện lớn để chọn bản đầy đủ nhất'
  },
  {
    id: 'truyenfull',
    name: 'TruyenFull',
    badge: 'Chuẩn Full',
    description: 'Kho truyện dịch & hoàn thành kinh điển, đầy đủ tên chương'
  },
  {
    id: 'truyenhoan',
    name: 'Truyện Hoàn',
    badge: 'Ổn định',
    description: 'Chuyên các bộ truyện đã hoàn thành trọn bộ, tốc độ tải nhanh'
  },
  {
    id: 'metruyenchu',
    name: 'Mê Truyện Chữ',
    badge: 'Convert & Mới',
    description: 'Kho Tiên Hiệp, Huyền Huyễn, Hệ Thống cập nhật chương mới liên tục'
  },
  {
    id: 'wetruyen',
    name: 'WeTruyen',
    badge: 'Siêu tốc',
    description: 'Máy chủ CDN tốc độ cao, tương thích ổn định mọi nhà mạng'
  },
  {
    id: 'hh3d',
    name: 'TruyenHH3D',
    badge: '3D Nguyên tác',
    description: 'Nguyên tác tiểu thuyết hoạt hình 3D tu tiên'
  }
];

export interface CrawledStoryDetail {
  title: string;
  author: string;
  coverUrl: string;
  description: string;
  sourceUrl: string;
  sourceName?: string;
  totalChapters: number;
  chapters: { title: string; url: string; number: number }[];
}

export interface FetchedChapterResult {
  url: string;
  number?: number;
  title: string;
  content: string;
  wordCount: number;
  success: boolean;
  error?: string;
}

export function generateStoryId(sourceUrl: string, title: string): string {
  const cleanUrl = sourceUrl.split('?')[0].replace(/\/+$/, '');
  const lastPart = cleanUrl.split('/').pop() || '';
  const slug = lastPart.replace(/[^\w-]/g, '_').toLowerCase();
  if (slug && slug.length >= 3) return `crawled_${slug}`;
  return `crawled_${title.toLowerCase().trim().replace(/[^\w-]/g, '_')}`;
}

/**
 * Pick the richer chapter title between TOC metadata and scraped chapter page
 * (e.g. prefers "Chương 76: Hợp Tác" over bare "Chương 76")
 */
export function pickBestChapterTitle(fetchedTitle?: string, metaTitle?: string, chapterNumber?: number): string {
  const clean = (s?: string) => (s || '').replace(/\s+/g, ' ').replace(/:\s*$/, '').trim();
  const f = clean(fetchedTitle);
  const m = clean(metaTitle);

  const hasSubtitle = (s: string) => {
    if (!s) return false;
    const stripped = s.replace(/^(?:quyển\s+\d+\s*[-–—:]?\s*)?(?:chương|hồi|phần|tiết|tập|chapter)\s*\d+\s*[:.\-–—]?\s*/i, '').trim();
    return stripped.length >= 2;
  };

  if (hasSubtitle(f) && !hasSubtitle(m)) return f;
  if (hasSubtitle(m) && !hasSubtitle(f)) return m;
  if (f.length >= m.length && f.length > 0) return f;
  if (m.length > 0) return m;
  return chapterNumber ? `Chương ${chapterNumber}` : 'Chương mới';
}

/**
 * Curated popular Vietnamese novels across verified multi-sources
 */
export const POPULAR_RECOMMENDED_STORIES: CrawlSearchResult[] = [
  {
    id: 'tf-dau-pha-thuong-khung',
    title: 'Đấu Phá Thương Khung',
    author: 'Thiên Tàm Thổ Đậu',
    coverUrl: 'https://cdn.wetruyen.com/medias/covers/0/12-dau-pha-thuong-khung_cover_large.jpg',
    description: 'Đây là thế giới thuộc về Đấu Khí, không có ma pháp hoa lệ, chỉ có đấu khí đã phồn thịnh tới đỉnh cao!',
    latestChapter: '1641 chương · Full',
    sourceUrl: 'https://truyenfull.live/truyen-dau-pha-thuong-khung/',
    sourceName: 'TruyenFull'
  },
  {
    id: 'tf-pham-nhan-tu-tien',
    title: 'Phàm Nhân Tu Tiên',
    author: 'Vong Ngữ',
    coverUrl: 'https://cdn.wetruyen.com/medias/covers/0/21-pham-nhan-tu-tien_cover_large.jpg',
    description: 'Một thiếu niên bình thường nơi thôn quê nghèo khó, tình cờ bước vào con đường tu tiên đầy chông gai...',
    latestChapter: '2446 chương · Full',
    sourceUrl: 'https://truyenfull.live/pham-nhan-tu-tien/',
    sourceName: 'TruyenFull'
  },
  {
    id: 'tf-muc-than-ky',
    title: 'Mục Thần Ký',
    author: 'Trạch Trư',
    coverUrl: 'https://cdn.wetruyen.com/medias/covers/3/3570-muc-than-ky_cover_large.jpg',
    description: 'Đại Khư tàn tích, đêm tối buông xuống, bóng tối thôn phệ vạn vật: Đừng đi ra ngoài khi trời tối!',
    latestChapter: '1830 chương · Full',
    sourceUrl: 'https://truyenfull.live/muc-than-ky/',
    sourceName: 'TruyenFull'
  },
  {
    id: 'wt-quy-bi-chi-chu',
    title: 'Quỷ Bí Chi Chủ (Lord of Mysteries)',
    author: 'Ái Tiềm Thủy Đích Ô Tặc',
    coverUrl: 'https://cdn.wetruyen.com/medias/covers/3/3941-quy-bi-chi-chu_cover_large.jpg',
    description: 'Trong làn sương mù mờ ảo của hơi nước và máy móc, ai có thể tiếp cận được siêu phàm...',
    latestChapter: '1432 chương · Full',
    sourceUrl: 'https://wetruyen.com/quy-bi-chi-chu.3941/',
    sourceName: 'WeTruyen'
  },
  {
    id: 'wt-dai-phung-da-canh-nhan',
    title: 'Đại Phụng Đả Canh Nhân',
    author: 'Mại Báo Tiểu Lang Quân',
    coverUrl: 'https://cdn.wetruyen.com/medias/covers/4/4648-dai-phung-da-canh-nhan_cover_large.jpg',
    description: 'Cảnh sát hình sự Hứa Thất An xuyên không về thế giới tiên hiệp kỳ bí, phá án đoạt mệnh...',
    latestChapter: '931 chương · Full',
    sourceUrl: 'https://wetruyen.com/dai-phung-da-canh-nhan.4648/',
    sourceName: 'WeTruyen'
  },
  {
    id: 'th-tien-nghich',
    title: 'Tiên Nghịch',
    author: 'Nhĩ Căn',
    coverUrl: 'https://cdn.wetruyen.com/medias/covers/0/23-tien-nghich_cover_large.jpg',
    description: 'Thuận vi phàm, nghịch vi tiên, chỉ tại nhất niệm chi gian...',
    latestChapter: '1976 chương · Full',
    sourceUrl: 'https://truyenhoan.com/tien-nghich.23/',
    sourceName: 'Truyện Hoàn'
  },
  {
    id: 'tf-the-gioi-hoan-my',
    title: 'Thế Giới Hoàn Mỹ',
    author: 'Thần Đông',
    coverUrl: 'https://cdn.wetruyen.com/medias/covers/0/141-the-gioi-hoan-my_cover_large.jpg',
    description: 'Một hạt bụi có thể lấp biển, một cọng cỏ chém hết mặt trời mặt trăng và ngôi sao...',
    latestChapter: '2015 chương · Full',
    sourceUrl: 'https://truyenfull.live/the-gioi-hoan-my/',
    sourceName: 'TruyenFull'
  },
  {
    id: 'wt-de-ba',
    title: 'Đế Bá',
    author: 'Yếm Bút Tiêu Sinh',
    coverUrl: 'https://cdn.wetruyen.com/medias/covers/0/134-de-ba_cover_large.jpg',
    description: 'Ngàn vạn năm trước, Lý Thất Dạ gieo xuống một cây trúc, dưỡng thành một con quạ đen...',
    latestChapter: '5000+ chương',
    sourceUrl: 'https://wetruyen.com/de-ba.134/',
    sourceName: 'WeTruyen'
  }
];

export type FeedCategory =
  | 'updated'
  | 'hot'
  | 'new'
  | 'light-novel'
  | 'di-gioi'
  | 'full';

export interface FeedCategoryOption {
  id: FeedCategory;
  label: string;
}

export const FEED_CATEGORIES: FeedCategoryOption[] = [
  { id: 'updated', label: 'Mới cập nhật' },
  { id: 'hot', label: 'Hot' },
  { id: 'new', label: 'Truyện mới' },
  { id: 'light-novel', label: 'Light Novel' },
  { id: 'di-gioi', label: 'Dị giới' },
  { id: 'full', label: 'Hoàn thành' }
];

export interface FeedResponse {
  type: FeedCategory;
  page: number;
  hasNextPage: boolean;
  results: CrawlSearchResult[];
  isFallback?: boolean;
}

/**
 * Fetch live story feed (updated / hot / new / light-novel / full) via serverless API with offline fallback
 */
export async function fetchFeed(type: FeedCategory = 'updated', page = 1): Promise<FeedResponse> {
  try {
    const res = await fetch(
      `${getApiBase()}/api/crawler?action=feed&type=${encodeURIComponent(type)}&page=${Math.max(1, page)}`,
      { signal: AbortSignal.timeout(10000) }
    );

    if (res.ok) {
      const data = await res.json();
      if (data.success && Array.isArray(data.results) && data.results.length > 0) {
        return {
          type,
          page: Number(data.page) || page,
          hasNextPage: Boolean(data.hasNextPage),
          results: data.results,
          isFallback: false
        };
      }
    }
  } catch (err) {
    console.warn(`Lỗi tải feed (${type}, trang ${page}), dùng danh sách đề cử cục bộ:`, err);
  }

  return {
    type,
    page: 1,
    hasNextPage: false,
    results: POPULAR_RECOMMENDED_STORIES,
    isFallback: true
  };
}

/**
 * Search stories via multi-source serverless API with local fallback
 */
export async function searchStories(
  keyword: string,
  source: CrawlerSourceFilter = 'all'
): Promise<CrawlSearchResult[]> {
  const trimmed = keyword.trim();
  if (!trimmed) {
    if (source === 'all') return POPULAR_RECOMMENDED_STORIES;
    const bySrc = POPULAR_RECOMMENDED_STORIES.filter(s => {
      const n = s.sourceName.toLowerCase();
      if (source === 'truyenfull') return n.includes('truyenfull');
      if (source === 'truyenhoan') return n.includes('truyện hoàn');
      if (source === 'wetruyen') return n.includes('wetruyen');
      if (source === 'metruyenchu') return n.includes('mê truyện');
      if (source === 'hh3d') return n.includes('hh3d');
      return true;
    });
    return bySrc.length > 0 ? bySrc : POPULAR_RECOMMENDED_STORIES;
  }

  try {
    const res = await fetch(
      `${getApiBase()}/api/crawler?action=search&q=${encodeURIComponent(trimmed)}&source=${encodeURIComponent(source)}`,
      { signal: AbortSignal.timeout(14000) }
    );

    if (res.ok) {
      const data = await res.json();
      if (data.success && Array.isArray(data.results)) {
        return data.results;
      }
    }
  } catch (err) {
    console.warn('Lỗi gọi API tìm kiếm đa nguồn, thử tìm kiếm cục bộ:', err);
  }

  const lower = trimmed.toLowerCase();
  const matched = POPULAR_RECOMMENDED_STORIES.filter(
    s => s.title.toLowerCase().includes(lower) || s.author.toLowerCase().includes(lower)
  );
  return matched;
}

/**
 * Fetch story details & complete chapter list
 */
export async function fetchStoryDetail(storyUrl: string): Promise<CrawledStoryDetail> {
  const res = await fetch(`${getApiBase()}/api/crawler?action=detail&url=${encodeURIComponent(storyUrl)}`, {
    signal: AbortSignal.timeout(18000)
  });

  if (!res.ok) {
    throw new Error(`Không thể lấy thông tin truyện (HTTP ${res.status}).`);
  }

  const data = await res.json();
  if (!data.success || !data.detail) {
    throw new Error(data.error || 'Dữ liệu truyện không hợp lệ.');
  }

  return data.detail;
}

/**
 * Fetch a single chapter's content
 */
export async function fetchChapterContent(
  chapterUrl: string
): Promise<{ title: string; content: string; wordCount: number }> {
  const res = await fetch(`${getApiBase()}/api/crawler?action=chapter&url=${encodeURIComponent(chapterUrl)}`, {
    signal: AbortSignal.timeout(14000)
  });

  if (!res.ok) {
    throw new Error(`Lỗi tải chương (HTTP ${res.status}).`);
  }

  const data = await res.json();
  if (!data.success || !data.chapter) {
    throw new Error(data.error || 'Nội dung chương không tồn tại.');
  }

  return data.chapter;
}

/**
 * Batch download multiple chapters concurrently with automatic retry pass for failed chapters
 * so middle chapters are never dropped due to transient rate-limiting or network blips!
 */
export async function batchDownloadChapters(
  chapters: { title: string; url: string; number: number }[],
  onProgress?: (current: number, total: number, currentTitle: string) => void
): Promise<FetchedChapterResult[]> {
  const total = chapters.length;
  const results: FetchedChapterResult[] = new Array(total);
  const chunkSize = 10;
  let completedCount = 0;

  // Pass 1: High-speed batch fetch
  for (let i = 0; i < chapters.length; i += chunkSize) {
    const chunk = chapters.slice(i, i + chunkSize);
    const chunkUrls = chunk.map(c => c.url);
    let handledViaBatch = false;

    try {
      const res = await fetch(`${getApiBase()}/api/crawler`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'batch', urls: chunkUrls }),
        signal: AbortSignal.timeout(28000)
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.chapters) && data.chapters.length === chunk.length) {
          data.chapters.forEach((ch: any, idx: number) => {
            const originalCh = chunk[idx];
            const bestTitle = pickBestChapterTitle(ch.title, originalCh.title, originalCh.number);
            const isValid = ch.success !== false && Boolean(ch.content && ch.content.trim().length > 25);
            results[i + idx] = {
              url: originalCh.url,
              number: originalCh.number,
              title: bestTitle,
              content: ch.content || '',
              wordCount: ch.wordCount || (ch.content ? ch.content.split(/\s+/).length : 0),
              success: isValid,
              error: isValid ? undefined : (ch.error || 'Nội dung chương quá ngắn hoặc trống')
            };
            completedCount++;
            onProgress?.(completedCount, total, bestTitle);
          });
          handledViaBatch = true;
        }
      }
    } catch (e) {
      console.warn('Batch POST failed, falling back to parallel fetch:', e);
    }

    if (!handledViaBatch) {
      const chunkResults = await Promise.all(
        chunk.map(async (ch) => {
          try {
            const data = await fetchChapterContent(ch.url);
            const bestTitle = pickBestChapterTitle(data.title, ch.title, ch.number);
            const isValid = Boolean(data.content && data.content.trim().length > 25);
            return {
              url: ch.url,
              number: ch.number,
              title: bestTitle,
              content: data.content || '',
              wordCount: data.wordCount || 0,
              success: isValid,
              error: isValid ? undefined : 'Nội dung chương quá ngắn hoặc trống'
            };
          } catch (err: any) {
            return {
              url: ch.url,
              number: ch.number,
              title: ch.title,
              content: '',
              wordCount: 0,
              success: false,
              error: err.message
            };
          }
        })
      );

      chunkResults.forEach((r, idx) => {
        results[i + idx] = r;
        completedCount++;
        onProgress?.(completedCount, total, r.title);
      });
    }
  }

  // Pass 2: Automatic targeted retry for any failed chapters (prevents middle-chapter holes!)
  const failedIndices: number[] = [];
  results.forEach((r, idx) => {
    if (!r || !r.success || !r.content || r.content.trim().length <= 25) {
      failedIndices.push(idx);
    }
  });

  if (failedIndices.length > 0 && failedIndices.length <= Math.max(15, Math.ceil(total * 0.4))) {
    const retryConcurrency = 3;
    for (let k = 0; k < failedIndices.length; k += retryConcurrency) {
      const slice = failedIndices.slice(k, k + retryConcurrency);
      await Promise.all(
        slice.map(async (targetIdx) => {
          const ch = chapters[targetIdx];
          onProgress?.(total, total, `Đang thử tải lại Chương ${ch.number}...`);
          try {
            await new Promise(res => setTimeout(res, 300));
            const data = await fetchChapterContent(ch.url);
            if (data.content && data.content.trim().length > 25) {
              results[targetIdx] = {
                url: ch.url,
                number: ch.number,
                title: pickBestChapterTitle(data.title, ch.title, ch.number),
                content: data.content,
                wordCount: data.wordCount || data.content.split(/\s+/).length,
                success: true
              };
            }
          } catch {
            // Keep original error in results[targetIdx]
          }
        })
      );
    }
  }

  return results;
}
