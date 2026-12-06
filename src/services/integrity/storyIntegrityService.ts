import { db } from '../db';
import {
  fetchStoryDetail,
  batchDownloadChapters,
  searchStories,
  pickBestChapterTitle,
  type CrawledStoryDetail
} from '../crawler';
import { supabaseSync } from '../sync/supabaseSync';
import type { Story, Chapter, CrawlSearchResult } from '../../types';

export interface IntegrityRange {
  from: number;
  to: number;
}

export interface StoryIntegrityReport {
  storyId: string;
  storyTitle: string;
  localChapterCount: number;
  maxLocalChapter: number;
  remoteTotalChapters: number | null;
  remoteSourceName?: string;
  remoteSourceUrl?: string;
  missingMiddleNumbers: number[];
  missingEndNumbers: number[];
  corruptedChapterNumbers: number[];
  duplicateRecordIds: string[];
  untitledChapterNumbers: number[];
  enrichableTitleCount: number;
  isHealthy: boolean;
  healthScorePercent: number;
}

/**
 * Compress sorted chapter numbers into human-readable ranges (e.g., [1,2,3, 7, 10,11] -> "Ch.1–3, Ch.7, Ch.10–11")
 */
export function formatChapterRanges(numbers: number[], maxSegments = 12): string {
  if (!numbers || numbers.length === 0) return 'Không có';
  const sorted = Array.from(new Set(numbers)).sort((a, b) => a - b);
  const ranges: IntegrityRange[] = [];

  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push({ from: start, to: prev });
      start = cur;
      prev = cur;
    }
  }
  ranges.push({ from: start, to: prev });

  const formatted = ranges.slice(0, maxSegments).map(r =>
    r.from === r.to ? `Ch.${r.from}` : `Ch.${r.from}–${r.to}`
  );
  if (ranges.length > maxSegments) {
    formatted.push(`... (+${ranges.length - maxSegments} khoảng nữa)`);
  }
  return formatted.join(', ');
}

function isChapterContentCorrupted(chapter: Chapter, isComic: boolean): boolean {
  const raw = (chapter.content || '').trim();
  if (!raw) return true;
  if (isComic || raw.includes('"comicPages":')) return false;
  if (raw.length < 50) return true;
  const lower = raw.toLowerCase();
  if (
    raw.length < 220 &&
    (lower.includes('404 not found') ||
      lower.includes('không tìm thấy nội dung') ||
      lower.includes('nội dung chương đang được cập nhật') ||
      lower.includes('error 502') ||
      lower.includes('bad gateway'))
  ) {
    return true;
  }
  return false;
}

function hasChapterSubtitle(title: string): boolean {
  if (!title) return false;
  const stripped = title
    .replace(/^(?:quyển\s+\d+\s*[-–—:]?\s*)?(?:chương|hồi|phần|tiết|tập|chapter)\s*\d+\s*[:.\-–—]?\s*/i, '')
    .trim();
  return stripped.length >= 2;
}

/**
 * Pure deterministic integrity analyzer (testable standalone)
 */
export function analyzeStoryIntegrity(
  story: Story,
  chapters: Chapter[],
  remoteDetail?: CrawledStoryDetail | null
): StoryIntegrityReport {
  const isComic = story.source === 'local_comic';
  const byNumber = new Map<number, Chapter[]>();

  for (const ch of chapters) {
    const num = Number(ch.chapterNumber);
    if (!num || num <= 0) continue;
    const list = byNumber.get(num) || [];
    list.push(ch);
    byNumber.set(num, list);
  }

  const duplicateRecordIds: string[] = [];
  const validChapterMap = new Map<number, Chapter>();
  const corruptedSet = new Set<number>();
  const untitledChapterNumbers: number[] = [];

  const allDistinctNums = Array.from(byNumber.keys()).sort((a, b) => a - b);

  for (const num of allDistinctNums) {
    const group = byNumber.get(num)!;
    // Sort group so best/longest chapter is first; mark remaining rows as duplicate IDs
    group.sort((a, b) => (b.content?.length || 0) - (a.content?.length || 0));
    const best = group[0];
    for (let i = 1; i < group.length; i++) {
      duplicateRecordIds.push(group[i].id);
    }

    if (isChapterContentCorrupted(best, isComic)) {
      corruptedSet.add(num);
    } else {
      validChapterMap.set(num, best);
    }

    if (!hasChapterSubtitle(best.title)) {
      untitledChapterNumbers.push(num);
    }
  }

  const maxLocalChapter = allDistinctNums.length > 0 ? allDistinctNums[allDistinctNums.length - 1] : 0;

  // Detect missing middle chapters between 1 and maxLocalChapter
  const missingMiddleNumbers: number[] = [];
  for (let n = 1; n <= maxLocalChapter; n++) {
    if (!byNumber.has(n)) {
      missingMiddleNumbers.push(n);
    }
  }

  // Compare against remote detail if provided
  let remoteTotalChapters: number | null = null;
  const missingEndNumbers: number[] = [];
  let enrichableTitleCount = 0;

  if (remoteDetail && Array.isArray(remoteDetail.chapters) && remoteDetail.chapters.length > 0) {
    const remoteMax = Math.max(
      remoteDetail.totalChapters || 0,
      ...remoteDetail.chapters.map(rc => rc.number)
    );
    remoteTotalChapters = remoteMax;

    for (const rc of remoteDetail.chapters) {
      if (rc.number > maxLocalChapter) {
        missingEndNumbers.push(rc.number);
      }
      const localCh = validChapterMap.get(rc.number);
      if (localCh && !hasChapterSubtitle(localCh.title) && hasChapterSubtitle(rc.title)) {
        enrichableTitleCount++;
      }
    }
  } else if (story.totalChapters && story.totalChapters > maxLocalChapter) {
    // Even offline, if story metadata recorded a higher totalChapters, report tail gap
    for (let n = maxLocalChapter + 1; n <= story.totalChapters; n++) {
      missingEndNumbers.push(n);
    }
  }

  const corruptedChapterNumbers = Array.from(corruptedSet).sort((a, b) => a - b);
  const expectedTotal = Math.max(
    maxLocalChapter,
    remoteTotalChapters || 0,
    story.totalChapters || 0,
    1
  );

  const validCount = validChapterMap.size;
  const healthScorePercent = Math.max(
    0,
    Math.min(100, Math.round((validCount / expectedTotal) * 100))
  );

  const isHealthy =
    validCount > 0 &&
    missingMiddleNumbers.length === 0 &&
    corruptedChapterNumbers.length === 0 &&
    duplicateRecordIds.length === 0 &&
    missingEndNumbers.length === 0;

  return {
    storyId: story.id,
    storyTitle: story.title,
    localChapterCount: validCount,
    maxLocalChapter,
    remoteTotalChapters,
    remoteSourceName: remoteDetail?.sourceName,
    remoteSourceUrl: remoteDetail?.sourceUrl || story.sourceUrl,
    missingMiddleNumbers,
    missingEndNumbers,
    corruptedChapterNumbers,
    duplicateRecordIds,
    untitledChapterNumbers,
    enrichableTitleCount,
    isHealthy,
    healthScorePercent
  };
}

class StoryIntegrityService {
  /**
   * Run full local + optional remote source integrity check
   */
  public async checkIntegrity(
    story: Story,
    options?: { checkRemote?: boolean; customSourceUrl?: string }
  ): Promise<{ report: StoryIntegrityReport; remoteDetail: CrawledStoryDetail | null; remoteError?: string }> {
    const chapters = await db.getStoryChapters(story.id);
    let remoteDetail: CrawledStoryDetail | null = null;
    let remoteError: string | undefined;

    const targetUrl = options?.customSourceUrl || story.sourceUrl;
    if (options?.checkRemote !== false && targetUrl) {
      try {
        remoteDetail = await fetchStoryDetail(targetUrl);
      } catch (err: any) {
        remoteError = err?.message || 'Không thể kết nối nguồn online để đối chiếu.';
      }
    }

    const report = analyzeStoryIntegrity(story, chapters, remoteDetail);
    return { report, remoteDetail, remoteError };
  }

  /**
   * Search across all verified sources (TruyenFull, Truyện Hoàn, Mê Truyện Chữ, WeTruyen)
   * so user can switch or patch missing chapters from a better source
   */
  public async findAlternativeSources(storyTitle: string): Promise<CrawlSearchResult[]> {
    return await searchStories(storyTitle, 'all');
  }

  /**
   * Deduplicate legacy duplicate chapter records, enrich missing chapter titles from remote TOC,
   * and normalize story.totalChapters
   */
  public async normalizeAndEnrichLocalStory(
    story: Story,
    remoteDetail?: CrawledStoryDetail | null
  ): Promise<{ removedDuplicates: number; enrichedTitles: number; totalValid: number }> {
    const chapters = await db.getStoryChapters(story.id);
    const byNumber = new Map<number, Chapter[]>();

    for (const ch of chapters) {
      const num = Number(ch.chapterNumber);
      if (!num || num <= 0) continue;
      const list = byNumber.get(num) || [];
      list.push(ch);
      byNumber.set(num, list);
    }

    const remoteMap = new Map<number, { title: string; url: string }>();
    if (remoteDetail?.chapters) {
      for (const rc of remoteDetail.chapters) {
        remoteMap.set(rc.number, { title: rc.title, url: rc.url });
      }
    }

    const idsToDelete: string[] = [];
    const chaptersToSave: Chapter[] = [];
    let enrichedTitles = 0;

    for (const [num, group] of byNumber.entries()) {
      group.sort((a, b) => (b.content?.length || 0) - (a.content?.length || 0));
      const best = group[0];
      for (let i = 1; i < group.length; i++) {
        idsToDelete.push(group[i].id);
      }

      const canonicalId = `${story.id}_ch_${num}`;
      if (best.id !== canonicalId) {
        idsToDelete.push(best.id);
      }

      const remoteMeta = remoteMap.get(num);
      const nextTitle = remoteMeta
        ? pickBestChapterTitle(best.title, remoteMeta.title, num)
        : best.title;

      if (nextTitle !== best.title) {
        enrichedTitles++;
      }

      if (best.id !== canonicalId || nextTitle !== best.title) {
        chaptersToSave.push({
          ...best,
          id: canonicalId,
          title: nextTitle,
          sourceUrl: best.sourceUrl || remoteMeta?.url
        });
      }
    }

    await db.transaction('rw', db.stories, db.chapters, async () => {
      if (idsToDelete.length > 0) {
        await db.chapters.bulkDelete(idsToDelete);
      }
      if (chaptersToSave.length > 0) {
        await db.chapters.bulkPut(chaptersToSave);
      }
      const maxCh = byNumber.size > 0 ? Math.max(...Array.from(byNumber.keys())) : 0;
      const newTotal = Math.max(byNumber.size, maxCh, remoteDetail?.totalChapters || 0);
      await db.stories.update(story.id, {
        totalChapters: newTotal,
        sourceUrl: remoteDetail?.sourceUrl || story.sourceUrl
      });
    });

    return {
      removedDuplicates: idsToDelete.length,
      enrichedTitles,
      totalValid: byNumber.size
    };
  }

  /**
   * Download & patch specific missing/corrupted chapter numbers from remoteDetail
   */
  public async repairChapters(
    story: Story,
    targetNumbers: number[],
    remoteDetail: CrawledStoryDetail,
    onProgress?: (current: number, total: number, title: string) => void
  ): Promise<{ repairedCount: number; failedNumbers: number[] }> {
    const remoteByNum = new Map(remoteDetail.chapters.map(c => [c.number, c]));
    const targetsToFetch: { number: number; title: string; url: string }[] = [];
    const notOnRemote: number[] = [];

    for (const num of targetNumbers) {
      const r = remoteByNum.get(num);
      if (r && r.url) {
        targetsToFetch.push(r);
      } else {
        notOnRemote.push(num);
      }
    }

    if (targetsToFetch.length === 0) {
      return { repairedCount: 0, failedNumbers: targetNumbers };
    }

    const results = await batchDownloadChapters(targetsToFetch, onProgress);
    const chaptersToPut: Chapter[] = [];
    const failedNumbers: number[] = [...notOnRemote];

    results.forEach((res, idx) => {
      const meta = targetsToFetch[idx];
      const num = meta.number;
      if (res.success && res.content && res.content.trim().length > 25) {
        chaptersToPut.push({
          id: `${story.id}_ch_${num}`,
          storyId: story.id,
          chapterNumber: num,
          title: pickBestChapterTitle(res.title, meta.title, num),
          content: res.content,
          wordCount: res.wordCount || res.content.split(/\s+/).length,
          sourceUrl: res.url
        });
      } else {
        failedNumbers.push(num);
      }
    });

    if (chaptersToPut.length > 0) {
      // Remove any legacy non-canonical IDs for these repaired chapter numbers first
      const existingRows = await db.chapters
        .where('storyId')
        .equals(story.id)
        .and(c => chaptersToPut.some(n => n.chapterNumber === c.chapterNumber) && !c.id.includes('_ch_'))
        .primaryKeys();

      await db.transaction('rw', db.stories, db.chapters, async () => {
        if (existingRows.length > 0) {
          await db.chapters.bulkDelete(existingRows);
        }
        await db.chapters.bulkPut(chaptersToPut);
      });

      const allAfter = await db.getStoryChapters(story.id);
      const maxNum = allAfter.length > 0 ? Math.max(...allAfter.map(c => c.chapterNumber)) : 0;
      const updatedTotal = Math.max(allAfter.length, maxNum, remoteDetail.totalChapters || 0);
      await db.stories.update(story.id, {
        totalChapters: updatedTotal,
        sourceUrl: remoteDetail.sourceUrl || story.sourceUrl
      });

      if (supabaseSync.isConnected()) {
        const freshStory = await db.stories.get(story.id);
        if (freshStory) {
          supabaseSync.pushStoryProgress(freshStory).catch(() => {});
          supabaseSync.pushStoryChapters(story.id, chaptersToPut).catch(() => {});
        }
      }
    }

    return {
      repairedCount: chaptersToPut.length,
      failedNumbers: failedNumbers.sort((a, b) => a - b)
    };
  }
}

export const storyIntegrityService = new StoryIntegrityService();
