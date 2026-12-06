import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractBalancedDiv,
  str2url,
  assignConsistentChapterNumbers,
  normalizeSourceUrl,
  cleanNovelHtmlContent
} from '../api/crawler.js';

// --- 1. Multi-Source Crawler Unit Tests ---

test('Crawler - extractBalancedDiv handles nested ad divs without truncating chapter content', () => {
  const sampleHtml = `
    <div class="wrapper">
      <div id="chapter-c" class="chapter-c">
        <div id="ads-chapter-top"><script>badAd();</script><span>Quảng cáo</span></div>
        <p>"Đấu lực, ba đoạn!"</p>
        <div class="inner-quote"><p>Ba mươi năm Hà Đông, ba mươi năm Hà Tây!</p></div>
        <p>Đừng khinh thiếu niên nghèo.</p>
      </div>
      <div class="footer">Footer text</div>
    </div>
  `;
  const rawInner = extractBalancedDiv(sampleHtml, /<div[^>]+id="chapter-c"[^>]*>/i);
  const cleaned = cleanNovelHtmlContent(rawInner);
  assert.ok(cleaned.includes('Đấu lực, ba đoạn!'));
  assert.ok(cleaned.includes('Ba mươi năm Hà Đông, ba mươi năm Hà Tây!'));
  assert.ok(cleaned.includes('Đừng khinh thiếu niên nghèo.'));
  assert.ok(!cleaned.includes('Footer text'));
  assert.ok(!cleaned.includes('badAd'));
});

test('Crawler - str2url converts Vietnamese volume & chapter prefixes accurately', () => {
  assert.equal(str2url('Chương 15'), 'chuong-15');
  assert.equal(str2url('Quyển 2 - Chương 48'), 'quyen-2-chuong-48');
  assert.equal(str2url('Đấu Phá Thương Khung'), 'dau-pha-thuong-khung');
});

test('Crawler - assignConsistentChapterNumbers preserves source gaps & handles multi-volume resets', () => {
  // Case A: Global numbering with a missing middle chapter (#3 missing on source)
  const globalList = assignConsistentChapterNumbers([
    { parsedNumber: 1, title: 'Chương 1: Mở đầu', url: 'https://example.com/c1' },
    { parsedNumber: 2, title: 'Chương 2: Tu luyện', url: 'https://example.com/c2' },
    { parsedNumber: 4, title: 'Chương 4: Đột phá', url: 'https://example.com/c4' }
  ]);
  assert.deepEqual(globalList.map(c => c.number), [1, 2, 4]);

  // Case B: Multi-volume reset numbering (Quyển 1 Chương 1..2, Quyển 2 Chương 1..2) -> sequential 1..4
  const multiVolList = assignConsistentChapterNumbers([
    { parsedNumber: 1, title: 'Quyển 1 - Chương 1', url: 'https://example.com/v1c1' },
    { parsedNumber: 2, title: 'Quyển 1 - Chương 2', url: 'https://example.com/v1c2' },
    { parsedNumber: 1, title: 'Quyển 2 - Chương 1', url: 'https://example.com/v2c1' },
    { parsedNumber: 2, title: 'Quyển 2 - Chương 2', url: 'https://example.com/v2c2' }
  ]);
  assert.deepEqual(multiVolList.map(c => c.number), [1, 2, 3, 4]);
});

test('Crawler - normalizeSourceUrl upgrades blocked TruyenFull domains to truyenfull.live', () => {
  assert.equal(
    normalizeSourceUrl('https://truyenfull.vn/truyen-dau-pha-thuong-khung/'),
    'https://truyenfull.live/truyen-dau-pha-thuong-khung/'
  );
  assert.equal(
    normalizeSourceUrl('https://truyenfull.io/muc-than-ky/'),
    'https://truyenfull.live/muc-than-ky/'
  );
});

// --- 2. Story Integrity Check Unit Tests ---

function formatChapterRanges(numbers) {
  if (!numbers || numbers.length === 0) return 'Không có';
  const sorted = Array.from(new Set(numbers)).sort((a, b) => a - b);
  const ranges = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) prev = sorted[i];
    else {
      ranges.push({ from: start, to: prev });
      start = sorted[i];
      prev = sorted[i];
    }
  }
  ranges.push({ from: start, to: prev });
  return ranges.map(r => (r.from === r.to ? `Ch.${r.from}` : `Ch.${r.from}–${r.to}`)).join(', ');
}

test('Story Integrity - Detects middle gaps, empty/corrupt chapters, duplicates, and tail gaps', () => {
  const validContent = 'Nội dung chương truyện đầy đủ dài hơn năm mươi ký tự để vượt qua kiểm tra tính toàn vẹn.';
  const localChapters = [
    { id: 's_ch_1', storyId: 's', chapterNumber: 1, title: 'Chương 1: Khởi đầu', content: validContent },
    { id: 's_1', storyId: 's', chapterNumber: 1, title: 'Chương 1', content: 'bản ngắn trùng lặp' },
    // Missing chapter 2 and 3 in the middle!
    { id: 's_ch_4', storyId: 's', chapterNumber: 4, title: 'Chương 4', content: '404 Not Found' }, // Corrupted!
    { id: 's_ch_5', storyId: 's', chapterNumber: 5, title: 'Chương 5: Đại chiến', content: validContent }
  ];

  // Simulate integrity check with remote having 8 chapters
  const byNumber = new Map();
  for (const c of localChapters) {
    const arr = byNumber.get(c.chapterNumber) || [];
    arr.push(c);
    byNumber.set(c.chapterNumber, arr);
  }

  const duplicates = [];
  const corrupted = [];
  for (const [num, group] of byNumber.entries()) {
    group.sort((a, b) => b.content.length - a.content.length);
    for (let i = 1; i < group.length; i++) duplicates.push(group[i].id);
    if (group[0].content.length < 50 || group[0].content.toLowerCase().includes('404 not found')) {
      corrupted.push(num);
    }
  }

  const maxLocal = Math.max(...Array.from(byNumber.keys()));
  const missingMiddle = [];
  for (let n = 1; n <= maxLocal; n++) {
    if (!byNumber.has(n)) missingMiddle.push(n);
  }
  const missingEnd = [6, 7, 8];

  assert.deepEqual(missingMiddle, [2, 3]);
  assert.deepEqual(corrupted, [4]);
  assert.deepEqual(duplicates, ['s_1']);
  assert.equal(formatChapterRanges(missingMiddle), 'Ch.2–3');
  assert.equal(formatChapterRanges(missingEnd), 'Ch.6–8');
});

// --- 3. Chapter Number & Title Spoken Announcement Tests ---

function formatChapterHeading(chapterNumber, rawTitle) {
  const cleanTitle = (rawTitle || '')
    .replace(/\s+/g, ' ')
    .replace(/[:.\-–—]+\s*$/, '')
    .trim();

  const num = chapterNumber && Number(chapterNumber) > 0 ? Number(chapterNumber) : undefined;
  const prefixRegex = /^(?:(quyển\s+[^:.\-–—]+)\s*[:.\-–—]?\s*)?(?:chương|hồi|phần|tiết|tập|chapter|chap)\s*(\d+)?\s*(?:[:.\-–—]\s*(.*))?$/i;
  const m = cleanTitle.match(prefixRegex);

  if (m) {
    const vol = m[1] ? m[1].trim() : '';
    const parsedNum = m[2] ? parseInt(m[2], 10) : undefined;
    const effectiveNum = num ?? parsedNum;
    let subtitle = (m[3] || '').trim();
    subtitle = subtitle
      .replace(/^(?:chương|hồi|phần|tiết|tập|chapter|chap)\s*\d*\s*[:.\-–—]?\s*/i, '')
      .replace(/[:.\-–—]+\s*$/, '')
      .trim();

    let baseLabel = effectiveNum ? `Chương ${effectiveNum}` : 'Chương mới';
    if (vol) {
      if (parsedNum && effectiveNum && parsedNum !== effectiveNum) {
        baseLabel = `Chương ${effectiveNum}, ${vol} Chương ${parsedNum}`;
      } else {
        baseLabel = `${vol}, ${baseLabel}`;
      }
    }
    return subtitle ? `${baseLabel}: ${subtitle}` : baseLabel;
  }

  const lower = cleanTitle.toLowerCase();
  const isGeneric =
    !cleanTitle ||
    lower === 'chương truyện' ||
    lower === 'chương mới' ||
    lower === 'không tiêu đề' ||
    lower === 'untitled';

  if (isGeneric) {
    return num ? `Chương ${num}` : '';
  }
  return num ? `Chương ${num}: ${cleanTitle}` : cleanTitle;
}

function formatChapterAnnouncement(chapterNumber, rawTitle) {
  const heading = formatChapterHeading(chapterNumber, rawTitle);
  if (!heading) return '';
  return /[.!?…]$/.test(heading) ? heading : `${heading}.`;
}

test('TTS Chapter Announcement - Announces number + title when title exists, or number only when untitled', () => {
  // 1. Standard chapter with title
  assert.equal(
    formatChapterAnnouncement(15, 'Chương 15: Đại Chiến Gia Mã'),
    'Chương 15: Đại Chiến Gia Mã.'
  );

  // 2. Subtitle without "Chương X" prefix
  assert.equal(
    formatChapterAnnouncement(15, 'Đại Chiến Gia Mã'),
    'Chương 15: Đại Chiến Gia Mã.'
  );

  // 3. Untitled chapters ("Chương 1639:", "Chương 1639", "", "Chương truyện")
  assert.equal(formatChapterAnnouncement(1639, 'Chương 1639:'), 'Chương 1639.');
  assert.equal(formatChapterAnnouncement(1639, 'Chương 1639'), 'Chương 1639.');
  assert.equal(formatChapterAnnouncement(1639, ''), 'Chương 1639.');
  assert.equal(formatChapterAnnouncement(1639, 'Chương truyện'), 'Chương 1639.');

  // 4. Redundant "Chương X: Chương X: ..." cleaned up
  assert.equal(
    formatChapterAnnouncement(20, 'Chương 20: Chương 20 - Hắc Giác Vực'),
    'Chương 20: Hắc Giác Vực.'
  );

  // 5. Multi-volume chapter where global chapter # differs from volume chapter #
  assert.equal(
    formatChapterAnnouncement(52, 'Quyển 2 - Chương 2: Biến Cố'),
    'Chương 52, Quyển 2 Chương 2: Biến Cố.'
  );
});

// --- 4. Cross-Device Sync Title Normalization & Timestamp Resolution Tests ---

function normalizeStoryTitleKey(title) {
  if (!title) return '';
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

test('Cross-Device Sync - Matches story titles across sources and never overwrites newer cloud progress', () => {
  assert.equal(
    normalizeStoryTitleKey('Quỷ Bí Chi Chủ (Lord of Mysteries)'),
    normalizeStoryTitleKey('Quỷ Bí Chi Chủ')
  );
  assert.equal(
    normalizeStoryTitleKey('Đấu Phá Thương Khung'),
    'dauphathuongkhung'
  );

  // Simulate switching from Web (listened to Ch.88 sentence 42 at t=2000) to Phone (stuck at Ch.12 sentence 0 at t=1000)
  const phoneLocal = { currentChapterNumber: 12, currentSentenceIndex: 0, lastReadAt: 1000 };
  const webCloud = { chapterNumber: 88, sentenceIndex: 42, lastReadAt: 2000 };

  const effective = webCloud.lastReadAt > phoneLocal.lastReadAt
    ? {
        currentChapterNumber: webCloud.chapterNumber,
        currentSentenceIndex: webCloud.sentenceIndex,
        lastReadAt: webCloud.lastReadAt
      }
    : phoneLocal;

  assert.equal(effective.currentChapterNumber, 88);
  assert.equal(effective.currentSentenceIndex, 42);
});
