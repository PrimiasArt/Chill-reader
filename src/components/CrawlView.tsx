import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Search,
  Compass,
  Download,
  Loader2,
  Layers,
  Sparkles,
  X,
  Eye,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  ShieldAlert,
  Wrench,
  Globe,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Flame,
  Clock
} from 'lucide-react';
import {
  searchStories,
  fetchFeed,
  fetchStoryDetail,
  fetchChapterContent,
  batchDownloadChapters,
  generateStoryId,
  pickBestChapterTitle,
  FEED_CATEGORIES,
  POPULAR_RECOMMENDED_STORIES,
  CRAWLER_SOURCES,
  type FeedCategory,
  type CrawlerSourceFilter,
  type CrawledStoryDetail
} from '../services/crawler';
import { db } from '../services/db';
import type { CrawlSearchResult, Story, Chapter } from '../types';

interface CrawlViewProps {
  onStoryCrawled: (story: Story, chapters: Chapter[]) => void;
}

function getSourceBadgeClass(sourceName: string): string {
  const s = (sourceName || '').toLowerCase();
  if (s.includes('truyenfull')) return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  if (s.includes('truyện hoàn')) return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  if (s.includes('mê truyện')) return 'bg-purple-500/20 text-purple-300 border-purple-500/40';
  if (s.includes('wetruyen')) return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  return 'bg-zinc-700/60 text-zinc-300 border-zinc-600';
}

export const CrawlView: React.FC<CrawlViewProps> = ({ onStoryCrawled }) => {
  const [keyword, setKeyword] = useState('');
  const [selectedSource, setSelectedSource] = useState<CrawlerSourceFilter>('all');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<CrawlSearchResult[]>(POPULAR_RECOMMENDED_STORIES);

  // Live Feed state
  const [feedCategory, setFeedCategory] = useState<FeedCategory>('updated');
  const [feedPage, setFeedPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [isLoadingFeed, setIsLoadingFeed] = useState(true);
  const [isFeedFallback, setIsFeedFallback] = useState(false);

  const loadFeed = useCallback(async (category: FeedCategory, page: number) => {
    setIsLoadingFeed(true);
    try {
      const data = await fetchFeed(category, page);
      setSearchResults(data.results);
      setFeedPage(data.page);
      setHasNextPage(data.hasNextPage);
      setIsFeedFallback(Boolean(data.isFallback));
    } finally {
      setIsLoadingFeed(false);
    }
  }, []);

  useEffect(() => {
    loadFeed(feedCategory, feedPage);
  }, [feedCategory, feedPage, loadFeed]);

  const handleSelectFeedCategory = (cat: FeedCategory) => {
    setKeyword('');
    setActiveSearchQuery('');
    if (cat === feedCategory && feedPage === 1) {
      loadFeed(cat, 1);
    } else {
      setFeedCategory(cat);
      setFeedPage(1);
    }
  };
  // Selected story for detail & downloading
  const [selectedStory, setSelectedStory] = useState<CrawlSearchResult | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [storyDetail, setStoryDetail] = useState<CrawledStoryDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Existing local chapters in IndexedDB
  const [existingLocalChapters, setExistingLocalChapters] = useState<Chapter[]>([]);

  // Chapter range selection
  const [fromChapter, setFromChapter] = useState<number>(1);
  const [toChapter, setToChapter] = useState<number>(50);
  const [skipExisting, setSkipExisting] = useState<boolean>(true);
  const [patchMissingOnly, setPatchMissingOnly] = useState<boolean>(false);

  // Preview state
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewContent, setPreviewContent] = useState<{ title: string; content: string } | null>(null);

  // Download progress & failed chapters tracking
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{ current: number; total: number; title?: string } | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [partialWarning, setPartialWarning] = useState<{
    savedStory: Story;
    savedChapters: Chapter[];
    failedChapters: { title: string; url: string; number: number; error?: string }[];
  } | null>(null);

  const runSearch = async (q: string, src: CrawlerSourceFilter) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setActiveSearchQuery('');
      await loadFeed(feedCategory, 1);
      return;
    }

    setIsSearching(true);
    setActiveSearchQuery(trimmed);
    setIsFeedFallback(false);
    try {
      const results = await searchStories(trimmed, src);
      setSearchResults(results);
    } catch (err) {
      console.error('Search error:', err);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSearch(keyword, selectedSource);
  };

  const handleSourceChange = async (src: CrawlerSourceFilter) => {
    setSelectedSource(src);
    await runSearch(keyword, src);
  };

  const handleSelectStory = async (story: CrawlSearchResult) => {
    setSelectedStory(story);
    setIsLoadingDetail(true);
    setStoryDetail(null);
    setDetailError(null);
    setPreviewContent(null);
    setDownloadError(null);
    setPartialWarning(null);
    setPatchMissingOnly(false);
    setExistingLocalChapters([]);

    try {
      const storyId = generateStoryId(story.sourceUrl, story.title);
      const [detail, localChs] = await Promise.all([
        fetchStoryDetail(story.sourceUrl),
        db.getStoryChapters(storyId).catch(() => [] as Chapter[])
      ]);

      setStoryDetail(detail);
      setExistingLocalChapters(localChs);

      const validLocal = localChs.filter(c => c.content && c.content.trim().length > 25);
      const maxLocal = validLocal.length > 0 ? Math.max(...validLocal.map(c => c.chapterNumber)) : 0;
      const totalCh = detail.totalChapters || detail.chapters.length || 50;
      const start = maxLocal > 0 ? Math.min(totalCh, maxLocal + 1) : 1;
      const end = Math.min(totalCh, maxLocal > 0 ? maxLocal + 50 : 50);

      setFromChapter(start);
      setToChapter(Math.max(start, end));
      setSkipExisting(true);
    } catch (err: any) {
      console.error('Cannot fetch story detail:', err);
      setDetailError(err.message || 'Không thể tải chi tiết truyện từ nguồn.');
    } finally {
      setIsLoadingDetail(false);
    }
  };

  // Detect missing middle chapters among already downloaded range
  const missingMiddleChapters = useMemo(() => {
    if (!storyDetail || existingLocalChapters.length === 0) return [];
    const validSet = new Set(
      existingLocalChapters
        .filter(c => c.content && c.content.trim().length > 25)
        .map(c => c.chapterNumber)
    );
    if (validSet.size === 0) return [];
    const maxLocal = Math.max(...Array.from(validSet));
    return storyDetail.chapters.filter(c => c.number <= maxLocal && !validSet.has(c.number));
  }, [storyDetail, existingLocalChapters]);

  const handlePreviewChapterOne = async () => {
    if (!storyDetail || storyDetail.chapters.length === 0) return;
    setIsPreviewLoading(true);
    setPreviewContent(null);

    try {
      const ch1 = storyDetail.chapters[0];
      const data = await fetchChapterContent(ch1.url);
      setPreviewContent({
        title: pickBestChapterTitle(data.title, ch1.title, ch1.number),
        content: data.content
      });
    } catch (err: any) {
      alert('Lỗi xem thử: ' + (err.message || 'Không tải được chương 1'));
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const executeDownloadList = async (
    targetChapters: { title: string; url: string; number: number }[]
  ) => {
    if (!storyDetail || targetChapters.length === 0) return;

    setIsDownloading(true);
    setDownloadError(null);
    setPartialWarning(null);
    setDownloadProgress({ current: 0, total: targetChapters.length, title: 'Đang kết nối máy chủ nguồn...' });

    try {
      const downloadedResults = await batchDownloadChapters(targetChapters, (curr, tot, title) => {
        setDownloadProgress({ current: curr, total: tot, title });
      });

      const storyId = generateStoryId(storyDetail.sourceUrl, storyDetail.title);
      const now = Date.now();
      const validChapters: Chapter[] = [];
      const failedList: { title: string; url: string; number: number; error?: string }[] = [];

      downloadedResults.forEach((res, idx) => {
        const chMeta = targetChapters[idx];
        const chNum = res.number || chMeta?.number || (idx + 1);
        if (res.success && res.content && res.content.trim().length > 25) {
          validChapters.push({
            id: `${storyId}_ch_${chNum}`,
            storyId,
            chapterNumber: chNum,
            title: pickBestChapterTitle(res.title, chMeta?.title, chNum),
            content: res.content,
            wordCount: res.wordCount || res.content.split(/\s+/).length,
            sourceUrl: res.url
          });
        } else {
          failedList.push({
            title: chMeta?.title || `Chương ${chNum}`,
            url: chMeta?.url || res.url,
            number: chNum,
            error: res.error
          });
        }
      });

      if (validChapters.length === 0) {
        throw new Error('Không thể tải được nội dung thực tế của các chương từ nguồn. Vui lòng thử nguồn khác hoặc thử lại sau.');
      }

      const existingStory = await db.stories.get(storyId);
      const allKnownNumbers = new Set([
        ...existingLocalChapters.filter(c => c.content && c.content.trim().length > 25).map(c => c.chapterNumber),
        ...validChapters.map(c => c.chapterNumber)
      ]);

      const story: Story = {
        id: storyId,
        title: storyDetail.title,
        author: storyDetail.author,
        coverUrl: storyDetail.coverUrl || existingStory?.coverUrl || '',
        description: storyDetail.description || existingStory?.description || storyDetail.title,
        totalChapters: Math.max(allKnownNumbers.size, existingStory?.totalChapters || 0),
        currentChapterNumber: existingStory?.currentChapterNumber || 1,
        currentProgressPercent: existingStory?.currentProgressPercent || 0,
        currentSentenceIndex: existingStory?.currentSentenceIndex || 0,
        source: 'crawler',
        sourceUrl: storyDetail.sourceUrl,
        isFavorite: existingStory?.isFavorite || false,
        tags: ['ONLINE', storyDetail.sourceName || 'CRAWLER'],
        lastReadAt: existingStory?.lastReadAt || now,
        createdAt: existingStory?.createdAt || now
      };

      setIsDownloading(false);
      setDownloadProgress(null);

      // Update local state in case user stays in modal to retry failed chapters
      const mergedLocalMap = new Map<number, Chapter>();
      existingLocalChapters.forEach(c => mergedLocalMap.set(c.chapterNumber, c));
      validChapters.forEach(c => mergedLocalMap.set(c.chapterNumber, c));
      setExistingLocalChapters(Array.from(mergedLocalMap.values()).sort((a, b) => a.chapterNumber - b.chapterNumber));

      if (failedList.length > 0) {
        // Save valid chapters immediately to DB so nothing is lost, and warn user about exact missing chapters!
        await db.transaction('rw', db.stories, db.chapters, async () => {
          await db.stories.put(story);
          await db.chapters.bulkPut(validChapters);
        });
        setPartialWarning({
          savedStory: story,
          savedChapters: validChapters,
          failedChapters: failedList
        });
      } else {
        setSelectedStory(null);
        onStoryCrawled(story, validChapters);
      }
    } catch (err: any) {
      console.error('Download error:', err);
      setIsDownloading(false);
      setDownloadError(err.message || 'Lỗi trong quá trình tải chương.');
    }
  };

  const handleDownloadAndSave = async () => {
    if (!storyDetail || storyDetail.chapters.length === 0) return;

    if (patchMissingOnly && missingMiddleChapters.length > 0) {
      await executeDownloadList(missingMiddleChapters);
      return;
    }

    const start = Math.max(1, Math.min(fromChapter, toChapter));
    const end = Math.max(start, Math.max(fromChapter, toChapter));

    const rangeChapters = storyDetail.chapters.filter(c => c.number >= start && c.number <= end);
    const validExistingSet = new Set(
      existingLocalChapters
        .filter(c => c.content && c.content.trim().length > 25)
        .map(c => c.chapterNumber)
    );

    const targetChapters = skipExisting
      ? rangeChapters.filter(c => !validExistingSet.has(c.number))
      : rangeChapters;

    if (targetChapters.length === 0) {
      alert(`Tất cả các chương từ ${start} đến ${end} đã có sẵn đầy đủ nội dung trong tủ sách!`);
      return;
    }

    await executeDownloadList(targetChapters);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      {/* Banner */}
      <div className="mb-5">
        <div className="flex items-center gap-2 text-amber-400 font-semibold text-xs tracking-wider uppercase mb-1">
          <Compass className="w-4 h-4" />
          Hệ thống cào truyện đa nguồn chuẩn
        </div>
        <h1 className="text-2xl font-bold text-zinc-100">
          Tìm kiếm & Cào truyện đa nguồn
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Kết nối song song <strong className="text-zinc-200">TruyenFull, Truyện Hoàn, Mê Truyện Chữ, WeTruyen</strong> — lấy trọn vẹn 100% danh sách chương chuẩn, tự động thử lại nếu nghẽn mạng để không sót chương giữa.
        </p>
      </div>

      {/* Search Bar (Supports Keyword OR Direct URL) */}
      <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2 max-w-3xl mb-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Nhập tên truyện hoặc dán trực tiếp link truyện (TruyenFull, Truyện Hoàn, Mê Truyện Chữ, WeTruyen)..."
            className="w-full bg-zinc-800/90 border border-zinc-700 rounded-xl pl-10 pr-9 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500 transition-colors"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => {
                setKeyword('');
                setActiveSearchQuery('');
                loadFeed(feedCategory, 1);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
              aria-label="Xóa tìm kiếm"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={isSearching}
          className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-semibold text-sm transition-all cursor-pointer shrink-0"
        >
          {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          <span>Tìm kiếm</span>
        </button>
      </form>

      {/* Live Feed Category Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-3 no-scrollbar">
        {FEED_CATEGORIES.map((cat) => {
          const isActive = !activeSearchQuery && feedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleSelectFeedCategory(cat.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                isActive
                  ? 'bg-amber-500 text-zinc-950 border-amber-400 shadow-md shadow-amber-500/20'
                  : 'bg-zinc-900/80 text-zinc-300 border-zinc-800 hover:border-amber-500/40 hover:text-amber-300'
              }`}
            >
              {cat.id === 'hot' && <Flame className="w-3.5 h-3.5" />}
              {cat.id === 'updated' && <Clock className="w-3.5 h-3.5" />}
              {cat.id === 'light-novel' && <Sparkles className="w-3.5 h-3.5" />}
              <span>{cat.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            if (activeSearchQuery) {
              runSearch(activeSearchQuery, selectedSource);
            } else {
              loadFeed(feedCategory, feedPage);
            }
          }}
          disabled={isLoadingFeed || isSearching}
          className="ml-auto p-2 rounded-xl bg-zinc-900/80 border border-zinc-800 text-zinc-400 hover:text-amber-400 hover:border-amber-500/40 transition-all cursor-pointer shrink-0"
          title="Làm mới danh sách"
          aria-label="Làm mới"
        >
          <RefreshCw className={`w-4 h-4 ${isLoadingFeed || isSearching ? 'animate-spin text-amber-400' : ''}`} />
        </button>
      </div>

      {/* Source Selector Filter Pills */}
      {activeSearchQuery && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2 mb-6">
          {CRAWLER_SOURCES.map((src) => {
            const isActive = selectedSource === src.id;
            return (
              <button
                key={src.id}
                type="button"
                onClick={() => handleSourceChange(src.id)}
                title={src.description}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap border transition-all cursor-pointer ${
                  isActive
                    ? 'bg-amber-500 text-zinc-950 border-amber-400 font-bold shadow-md shadow-amber-500/20'
                    : 'bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 border-zinc-800'
                }`}
              >
                <Globe className={`w-3.5 h-3.5 ${isActive ? 'text-zinc-950' : 'text-amber-400'}`} />
                <span>{src.name}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-md ${
                  isActive ? 'bg-zinc-950/20 text-zinc-950' : 'bg-zinc-800 text-zinc-400'
                }`}>
                  {src.badge}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Novel Results Grid */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-semibold text-zinc-200 flex items-center gap-2 min-w-0 truncate">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">
              {activeSearchQuery
                ? `Kết quả tìm kiếm cho "${activeSearchQuery}"`
                : `${FEED_CATEGORIES.find(c => c.id === feedCategory)?.label || 'Mới cập nhật'}${feedPage > 1 ? ` · Trang ${feedPage}` : ''}`}
            </span>
          </h2>
          <span className="text-xs text-zinc-400 shrink-0">{searchResults.length} tác phẩm</span>
        </div>

        {isFeedFallback && !activeSearchQuery && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Không thể kết nối danh sách trực tuyến — đang hiển thị truyện đề cử sẵn.</span>
          </div>
        )}

        {isLoadingFeed || isSearching ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-3.5 animate-pulse space-y-3"
              >
                <div className="flex gap-3">
                  <div className="w-20 h-28 rounded-xl bg-zinc-800 shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-4 bg-zinc-800 rounded w-5/6" />
                    <div className="h-3 bg-zinc-800 rounded w-2/3" />
                    <div className="h-3 bg-zinc-800 rounded w-1/2 mt-3" />
                  </div>
                </div>
                <div className="h-8 bg-zinc-800 rounded-xl w-full" />
              </div>
            ))}
          </div>
        ) : searchResults.length === 0 ? (
          <div className="bg-zinc-800/40 border border-zinc-700/60 rounded-2xl p-8 text-center max-w-md mx-auto my-8">
            <BookOpen className="w-10 h-10 text-zinc-500 mx-auto mb-3" />
            <p className="text-zinc-300 font-semibold text-sm">Không tìm thấy truyện phù hợp</p>
            <p className="text-xs text-zinc-500 mt-1">
              Hãy thử chuyển sang mục <span className="text-amber-400">Tất cả nguồn</span>, dùng từ khóa ngắn hơn hoặc dán trực tiếp link truyện vào ô tìm kiếm.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {searchResults.map((item) => (
                <div
                  key={item.id}
                  className="bg-zinc-800/50 hover:bg-zinc-800 border border-zinc-700/50 hover:border-amber-500/40 rounded-2xl p-3.5 flex flex-col justify-between transition-all duration-200 group"
                >
                  <div>
                    <div className="flex gap-3 mb-3">
                      <div className="relative w-20 h-28 rounded-xl overflow-hidden bg-zinc-900 border border-zinc-700/80 shrink-0">
                        {item.coverUrl ? (
                          <img
                            src={item.coverUrl}
                            alt={item.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center p-2 text-center text-[10px] text-zinc-400">
                            {item.title}
                          </div>
                        )}
                        {item.tags && item.tags.length > 0 && (
                          <span className={`absolute top-1 left-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shadow ${
                            item.tags.includes('Hot')
                              ? 'bg-rose-500 text-white'
                              : item.tags.includes('Full')
                              ? 'bg-emerald-500 text-zinc-950'
                              : 'bg-amber-400 text-zinc-950'
                          }`}>
                            {item.tags[0]}
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="mb-1">
                          <span className={`inline-block text-[10px] px-2 py-0.5 rounded-md border font-semibold ${getSourceBadgeClass(item.sourceName)}`}>
                            {item.sourceName}
                          </span>
                        </div>
                        <h3 className="font-semibold text-sm text-zinc-100 line-clamp-2 group-hover:text-amber-300 transition-colors">
                          {item.title}
                        </h3>
                        <p className="text-xs text-zinc-400 mt-1 truncate">
                          {item.author}
                        </p>
                        {item.latestChapter && (
                          <p className="text-[11px] text-amber-400/90 mt-1.5 line-clamp-1 font-medium">
                            {item.latestChapter}
                          </p>
                        )}
                      </div>
                    </div>

                    {item.description && (
                      <p className="text-xs text-zinc-400 line-clamp-2 mb-3">
                        {item.description}
                      </p>
                    )}
                  </div>

                  <button
                    onClick={() => handleSelectStory(item)}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-zinc-700/80 hover:bg-amber-500 hover:text-zinc-950 text-zinc-200 text-xs font-semibold transition-all cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Cào về tủ sách
                  </button>
                </div>
              ))}
            </div>

            {/* Feed Pagination */}
            {!activeSearchQuery && !isFeedFallback && (feedPage > 1 || hasNextPage) && (
              <div className="flex items-center justify-center gap-3 mt-8">
                <button
                  type="button"
                  disabled={feedPage <= 1 || isLoadingFeed}
                  onClick={() => {
                    setFeedPage(p => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="flex items-center gap-1 px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 hover:border-amber-500/40 disabled:opacity-40 text-xs font-semibold transition-all cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Trang trước
                </button>
                <span className="text-xs font-mono text-zinc-400 px-2">Trang {feedPage}</span>
                <button
                  type="button"
                  disabled={!hasNextPage || isLoadingFeed}
                  onClick={() => {
                    setFeedPage(p => p + 1);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="flex items-center gap-1 px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 hover:border-amber-500/40 disabled:opacity-40 text-xs font-semibold transition-all cursor-pointer"
                >
                  Trang sau
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Story Detail & Download Modal */}
      {selectedStory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div
            className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
              <h3 className="font-semibold text-zinc-100 text-sm truncate pr-4 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-400" />
                Thông tin & Cào truyện toàn vẹn
              </h3>
              <button
                onClick={() => {
                  if (!isDownloading) setSelectedStory(null);
                }}
                disabled={isDownloading}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {isLoadingDetail ? (
                <div className="py-12 text-center space-y-2">
                  <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
                  <p className="text-xs text-zinc-400">Đang trích xuất danh sách chương chuẩn từ {selectedStory.sourceName}...</p>
                </div>
              ) : detailError ? (
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertCircle className="w-4 h-4" />
                    Không thể kết nối đến nguồn truyện
                  </div>
                  <p>{detailError}</p>
                </div>
              ) : storyDetail ? (
                <>
                  <div className="flex gap-4">
                    <div className="w-24 h-32 rounded-xl overflow-hidden bg-zinc-800 border border-zinc-700 shrink-0">
                      {storyDetail.coverUrl ? (
                        <img
                          src={storyDetail.coverUrl}
                          alt={storyDetail.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center p-2 text-center text-xs text-zinc-500">
                          {storyDetail.title}
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-[10px] px-2 py-0.5 rounded-md border font-semibold ${getSourceBadgeClass(storyDetail.sourceName || selectedStory.sourceName)}`}>
                          {storyDetail.sourceName || selectedStory.sourceName}
                        </span>
                      </div>
                      <h2 className="font-bold text-base text-zinc-100 leading-snug">{storyDetail.title}</h2>
                      <p className="text-xs text-zinc-400 mt-1">
                        Tác giả: <span className="text-zinc-200 font-medium">{storyDetail.author}</span>
                      </p>
                      <p className="text-xs text-amber-400 mt-1.5 flex items-center gap-1 font-semibold">
                        <Layers className="w-3.5 h-3.5" />
                        Xác thực {storyDetail.totalChapters.toLocaleString('vi-VN')} chương từ mục lục gốc
                      </p>

                      <div className="mt-2.5">
                        <button
                          type="button"
                          onClick={handlePreviewChapterOne}
                          disabled={isPreviewLoading || isDownloading}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium border border-zinc-700 transition-colors cursor-pointer"
                        >
                          {isPreviewLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Eye className="w-3.5 h-3.5 text-amber-400" />
                          )}
                          Xem thử nội dung chương 1
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Chapter 1 Preview Box */}
                  {previewContent && (
                    <div className="bg-zinc-950/80 p-3.5 rounded-xl border border-amber-500/30 text-xs space-y-2">
                      <div className="flex items-center justify-between text-amber-400 font-semibold border-b border-zinc-800 pb-1.5">
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          {previewContent.title}
                        </span>
                        <button
                          onClick={() => setPreviewContent(null)}
                          className="text-zinc-500 hover:text-zinc-300"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="text-zinc-300 max-h-36 overflow-y-auto whitespace-pre-line leading-relaxed font-serif text-[13px] pr-1">
                        {previewContent.content.slice(0, 700)}...
                      </div>
                    </div>
                  )}

                  {/* Missing Middle Chapters Alert & 1-Click Patch Option */}
                  {missingMiddleChapters.length > 0 && (
                    <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                          <ShieldAlert className="w-4 h-4 shrink-0 text-amber-400" />
                          Phát hiện thiếu {missingMiddleChapters.length} chương ở khoảng giữa!
                        </span>
                        <button
                          type="button"
                          onClick={() => setPatchMissingOnly(!patchMissingOnly)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                            patchMissingOnly
                              ? 'bg-amber-500 text-zinc-950'
                              : 'bg-zinc-800 text-amber-300 border border-amber-500/40 hover:bg-zinc-700'
                          }`}
                        >
                          <Wrench className="w-3 h-3" />
                          {patchMissingOnly ? 'Đang chọn vá chương thiếu' : 'Chọn vá chương thiếu'}
                        </button>
                      </div>
                      <p className="text-[11px] text-zinc-300 leading-relaxed">
                        Các chương bị khuyết: <span className="font-mono text-amber-300">{missingMiddleChapters.slice(0, 12).map(c => c.number).join(', ')}{missingMiddleChapters.length > 12 ? '...' : ''}</span>
                      </p>
                    </div>
                  )}

                  {/* Existing Local Chapters Status */}
                  {existingLocalChapters.length > 0 && (
                    <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3.5 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          Đã có trong tủ sách: {existingLocalChapters.length} / {storyDetail.totalChapters} chương
                        </span>
                        <span className="text-[11px] text-zinc-400 font-medium">
                          (Tới chương {Math.max(...existingLocalChapters.map(c => c.chapterNumber))})
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-normal">
                        Vị trí đang đọc & nghe của bạn luôn được bảo toàn nguyên vẹn khi tải thêm hoặc vá chương!
                      </p>
                    </div>
                  )}

                  {/* Partial Failure Warning with 1-Click Retry */}
                  {partialWarning && (
                    <div className="bg-amber-500/15 border border-amber-500/40 rounded-xl p-4 space-y-3">
                      <div className="flex items-start gap-2 text-xs text-amber-200">
                        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="font-bold">
                            Đã lưu an toàn {partialWarning.savedChapters.length} chương, nhưng còn {partialWarning.failedChapters.length} chương chưa tải được từ máy chủ nguồn:
                          </p>
                          <p className="font-mono text-[11px] text-amber-300">
                            Chương: {partialWarning.failedChapters.slice(0, 15).map(f => f.number).join(', ')}
                            {partialWarning.failedChapters.length > 15 ? '...' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isDownloading}
                          onClick={() => executeDownloadList(partialWarning.failedChapters)}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs cursor-pointer flex items-center gap-1.5"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          Thử tải lại {partialWarning.failedChapters.length} chương bị lỗi
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const { savedStory, savedChapters } = partialWarning;
                            setSelectedStory(null);
                            onStoryCrawled(savedStory, savedChapters);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 font-medium text-xs cursor-pointer"
                        >
                          Mở đọc ngay ({partialWarning.savedChapters.length} chương đã lưu)
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Chapter Range Selector */}
                  {!patchMissingOnly && (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-zinc-200">
                          Chọn khoảng chương tải về:
                        </label>
                        <span className="text-[11px] text-amber-400 font-medium">
                          Tổng {storyDetail.totalChapters} chương có sẵn
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex-1">
                          <label className="text-[11px] text-zinc-400 mb-1 block">Từ chương:</label>
                          <input
                            type="number"
                            min={1}
                            max={storyDetail.totalChapters}
                            value={fromChapter}
                            onChange={(e) => setFromChapter(Math.max(1, parseInt(e.target.value) || 1))}
                            className="w-full bg-zinc-800 border border-zinc-700 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-zinc-100 font-semibold focus:outline-none"
                          />
                        </div>

                        <div className="pt-4 text-zinc-500 font-bold text-sm">→</div>

                        <div className="flex-1">
                          <label className="text-[11px] text-zinc-400 mb-1 block">Đến chương:</label>
                          <input
                            type="number"
                            min={1}
                            max={storyDetail.totalChapters}
                            value={toChapter}
                            onChange={(e) => setToChapter(Math.min(storyDetail.totalChapters, parseInt(e.target.value) || 1))}
                            className="w-full bg-zinc-800 border border-zinc-700 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-zinc-100 font-semibold focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Quick Selection Buttons */}
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {existingLocalChapters.length > 0 ? (
                          <>
                            {[50, 100, 300].map(step => (
                              <button
                                key={step}
                                type="button"
                                onClick={() => {
                                  const maxLocal = Math.max(...existingLocalChapters.map(c => c.chapterNumber));
                                  setFromChapter(Math.min(storyDetail.totalChapters, maxLocal + 1));
                                  setToChapter(Math.min(storyDetail.totalChapters, maxLocal + step));
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/70 text-[11px] text-zinc-300 font-medium transition-colors cursor-pointer"
                              >
                                +{step} chương tiếp
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                setFromChapter(1);
                                setToChapter(storyDetail.totalChapters);
                                setSkipExisting(true);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-amber-500/40 text-[11px] text-amber-300 font-medium transition-colors cursor-pointer"
                            >
                              Quét bù mọi chương còn thiếu (1 → {storyDetail.totalChapters})
                            </button>
                          </>
                        ) : (
                          <>
                            {[50, 100, 300, 500, 1000].map(count => (
                              <button
                                key={count}
                                type="button"
                                onClick={() => {
                                  setFromChapter(1);
                                  setToChapter(Math.min(storyDetail.totalChapters, count));
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/70 text-[11px] text-zinc-300 font-medium transition-colors cursor-pointer"
                              >
                                {count} chương đầu
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                setFromChapter(1);
                                setToChapter(storyDetail.totalChapters);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-amber-500/40 text-[11px] text-amber-300 font-medium transition-colors cursor-pointer"
                            >
                              Toàn bộ ({storyDetail.totalChapters} ch)
                            </button>
                          </>
                        )}
                      </div>

                      {/* Skip existing chapters checkbox */}
                      <div className="pt-1.5 space-y-1">
                        <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-zinc-300">
                          <input
                            type="checkbox"
                            checked={skipExisting}
                            onChange={(e) => setSkipExisting(e.target.checked)}
                            className="w-4 h-4 rounded text-amber-500 focus:ring-amber-500 bg-zinc-800 border-zinc-700"
                          />
                          <span>
                            <strong className="text-zinc-200">Tự động bỏ qua chương đã tải đủ chữ</strong> (Chỉ tải bù chương thiếu / chương rỗng)
                          </span>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Download Error */}
                  {downloadError && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{downloadError}</span>
                    </div>
                  )}

                  {/* Real-time Download Progress */}
                  {isDownloading && downloadProgress && (
                    <div className="space-y-2.5 bg-amber-500/10 border border-amber-500/30 p-4 rounded-xl">
                      <div className="flex justify-between text-xs font-medium text-amber-300">
                        <span className="truncate pr-2">{downloadProgress.title || 'Đang tải...'}</span>
                        <span className="shrink-0 font-bold">{downloadProgress.current} / {downloadProgress.total}</span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-amber-500 to-yellow-400 transition-all duration-300"
                          style={{ width: `${Math.round((downloadProgress.current / Math.max(1, downloadProgress.total)) * 100)}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-zinc-400 text-center">
                        Đa luồng song song · Tự động thử lại chương nghẽn để đảm bảo tính toàn vẹn
                      </p>
                    </div>
                  )}
                </>
              ) : null}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-zinc-800 flex items-center justify-between bg-zinc-900/80">
              <button
                onClick={() => setSelectedStory(null)}
                disabled={isDownloading}
                className="px-4 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
              >
                Đóng
              </button>

              {(() => {
                if (!storyDetail) return null;
                if (patchMissingOnly) {
                  return (
                    <button
                      onClick={handleDownloadAndSave}
                      disabled={isDownloading || missingMiddleChapters.length === 0}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-xs transition-all shadow-md cursor-pointer"
                    >
                      <Wrench className="w-4 h-4" />
                      Vá ngay {missingMiddleChapters.length} chương thiếu ở giữa
                    </button>
                  );
                }

                const start = Math.max(1, Math.min(fromChapter, toChapter));
                const end = Math.max(start, Math.max(fromChapter, toChapter));
                const range = storyDetail.chapters.filter(c => c.number >= start && c.number <= end);
                const validExistingSet = new Set(
                  existingLocalChapters
                    .filter(c => c.content && c.content.trim().length > 25)
                    .map(c => c.chapterNumber)
                );
                const toDownload = skipExisting ? range.filter(c => !validExistingSet.has(c.number)).length : range.length;

                return (
                  <button
                    onClick={handleDownloadAndSave}
                    disabled={isDownloading || isLoadingDetail || !storyDetail || toDownload === 0}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-xs transition-all shadow-md cursor-pointer"
                  >
                    {isDownloading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Đang lưu vào máy...
                      </>
                    ) : toDownload === 0 ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        Đã có đủ các chương này
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        Tải {toDownload} chương về tủ sách
                      </>
                    )}
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
