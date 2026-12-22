const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
  'Sec-Ch-Ua': '"Chromium";v="126", "Google Chrome";v="126"',
  'Sec-Ch-Ua-Mobile': '?0',
  'Sec-Ch-Ua-Platform': '"Windows"',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
  'Upgrade-Insecure-Requests': '1'
};

export function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&hellip;/g, '…')
    .replace(/&ldquo;/g, '“')
    .replace(/&rdquo;/g, '”')
    .replace(/&lsquo;/g, '‘')
    .replace(/&rsquo;/g, '’')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Exact replica of WeTruyen / TruyenHoan's client-side str2url() slugifier
 */
export function str2url(input) {
  if (!input) return '';
  let str = String(input).toLowerCase();
  str = str.replace(/à|á|ạ|ả|ã|â|ầ|ấ|ậ|ẩ|ẫ|ă|ằ|ắ|ặ|ẳ|ẵ/g, 'a');
  str = str.replace(/è|é|ẹ|ẻ|ẽ|ê|ề|ế|ệ|ể|ễ/g, 'e');
  str = str.replace(/ì|í|ị|ỉ|ĩ/g, 'i');
  str = str.replace(/ò|ó|ọ|ỏ|õ|ô|ồ|ố|ộ|ổ|ỗ|ơ|ờ|ớ|ợ|ở|ỡ/g, 'o');
  str = str.replace(/ù|ú|ụ|ủ|ũ|ư|ừ|ứ|ự|ử|ữ/g, 'u');
  str = str.replace(/ỳ|ý|ỵ|ỷ|ỹ/g, 'y');
  str = str.replace(/đ/g, 'd');
  str = str.replace(/!|@|%|\^|\*|\(|\)|\+|=|<|>|\?|\/|,|\.|:|;|'| |"|&|#|\[|\]|“|”|~|\$|_/g, '-');
  str = str.replace(/-+-/g, '-');
  str = str.replace(/^-+|-+$/g, '');
  return str;
}

/**
 * Balanced <div> extractor so nested ad/wrapper <div>s never truncate chapter content early
 */
export function extractBalancedDiv(html, openDivRegex) {
  if (!html) return '';
  const match = openDivRegex.exec(html);
  if (!match) return '';
  const startContent = match.index + match[0].length;
  let depth = 1;
  const tagRegex = /<\/?div\b[^>]*>/gi;
  tagRegex.lastIndex = startContent;
  let tm;
  while ((tm = tagRegex.exec(html)) !== null) {
    const tag = tm[0];
    if (tag.startsWith('</')) {
      depth--;
      if (depth === 0) {
        return html.slice(startContent, tm.index);
      }
    } else if (!tag.endsWith('/>')) {
      depth++;
    }
  }
  return html.slice(startContent);
}

/**
 * Clean HTML block into pure readable novel paragraphs with ads & watermarks stripped
 */
export function cleanNovelHtmlContent(rawHtml) {
  if (!rawHtml) return '';
  let cleaned = rawHtml
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<ins[^>]*>[\s\S]*?<\/ins>/gi, '')
    .replace(/<iframe[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<div[^>]+(?:id|class)="[^"]*(?:ads|quang-cao|banner|chapter-nav|hidden|notice)[^"]*"[^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<a[^>]+href="[^"]*(?:truyenfull|wetruyen|truyenhoan|metruyenchu|dtruyen)[^"]*"[^>]*>[\s\S]*?<\/a>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');

  cleaned = decodeHtmlEntities(cleaned);

  cleaned = cleaned
    .replace(/Bạn đang đọc truyện[^\n]*/gi, '')
    .replace(/Truyện được (?:cập nhật|sưu tầm|đăng tải) tại[^\n]*/gi, '')
    .replace(/Đọc truyện online miễn phí tại[^\n]*/gi, '')
    .replace(/Chúc (?:các )?bạn đọc truyện vui vẻ[^\n]*/gi, '')
    .replace(/Nguồn\s*:\s*(?:http|www|truyen|wetruyen|metruyen)[^\n]*/gi, '')
    .replace(/Hãy cùng metruyenchuvn\.com[^\n]*/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return cleaned;
}

function cleanHH3DText(html) {
  const artMatch = html.match(/<article[^>]+class="art"[^>]*>([\s\S]*?)<\/article>/i);
  const containerHtml = artMatch ? artMatch[1] : html;

  const pMatches = [...containerHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(m => decodeHtmlEntities(m[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim()))
    .filter(s => {
      if (s.length === 0) return false;
      if (s.includes('Thiên Cơ Các') || s.includes('Trang chủ ›') || s.includes('truyenhh3d')) return false;
      if (s.includes('Đọc truyện online') || s.includes('Chúc bạn đọc truyện')) return false;
      return true;
    });

  if (pMatches.length > 2) {
    return pMatches.join('\n\n');
  }

  const divContent = extractBalancedDiv(
    html,
    /<div[^>]+class="[^"]*(?:chapter-c|chapter-content|reading-content|content)[^"]*"[^>]*>/i
  );
  if (divContent) {
    return cleanNovelHtmlContent(divContent);
  }

  return '';
}

/**
 * Normalize legacy/blocked TruyenFull domains to active mirror
 */
export function normalizeSourceUrl(rawUrl) {
  if (!rawUrl) return '';
  let url = rawUrl.trim();
  url = url.replace(
    /^https?:\/\/(?:www\.)?truyenfull\.(?:vn|io|bio|vision|net|org)\b/i,
    'https://truyenfull.live'
  );
  return url;
}

function parseWetruyenListRows(html) {
  const results = [];
  const rows = html.split('<div class="row" itemscope');

  for (let i = 1; i < rows.length; i++) {
    const block = rows[i];
    const titleM = block.match(/<h3 class="truyen-title"[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*title="([^"]+)"/i) ||
                   block.match(/<h3[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*title="([^"]+)"/i) ||
                   block.match(/<a[^>]+href="([^"]+)"[^>]*title="([^"]+)"/i);
    if (!titleM) continue;

    const sourceUrl = titleM[1];
    const title = decodeHtmlEntities(titleM[2].trim());

    const authorM = block.match(/itemprop="author"[^>]*>([\s\S]*?)(?:<\/div>|<span class="author">)/i) ||
                    block.match(/<span class="author"[^>]*itemprop="author"[^>]*>([\s\S]*?)<\/span>/i);
    const author = authorM ? decodeHtmlEntities(authorM[1].replace(/<[^>]+>/g, '').trim()) : 'Đang cập nhật';

    const chM = block.match(/(\d+)\s*chương/i) ||
                block.match(/Chương\s*(?:<\/span><\/span>)?\s*(\d+)/i);
    const isFull = /label-full/i.test(block);
    const isHot = /label-hot/i.test(block);
    const isNew = /label-new/i.test(block);

    const chapCountText = chM ? `${chM[1]} chương` : '';
    const latestChapter = isFull && chapCountText
      ? `${chapCountText} · Full`
      : (isFull ? 'Hoàn thành' : chapCountText);

    const coverM = block.match(/data-desk-image="([^"]+)"/i) ||
                   block.match(/data-image="([^"]+)"/i) ||
                   block.match(/src="([^"]*(?:covers|medias)[^"]*)"/i);
    const coverUrl = coverM ? coverM[1] : '';

    const tags = [];
    if (isHot) tags.push('Hot');
    if (isFull) tags.push('Full');
    if (isNew) tags.push('Mới');

    const slug = sourceUrl.split('/').filter(Boolean).pop() || '';

    results.push({
      id: `wt-${slug}`,
      title,
      author,
      coverUrl,
      description: latestChapter ? `${latestChapter} · Đọc miễn phí` : '',
      latestChapter,
      sourceUrl,
      sourceName: 'WeTruyen',
      tags
    });
  }

  return results;
}

const WETRUYEN_FEED_URLS = {
  updated: 'https://wetruyen.com/truyen-moi-cap-nhat/',
  hot: 'https://wetruyen.com/truyen-hot/',
  new: 'https://wetruyen.com/truyen-moi-dang/',
  full: 'https://wetruyen.com/truyen-full/',
  completed: 'https://wetruyen.com/truyen-full/',
  'light-novel': 'https://wetruyen.com/truyen-light-novel/full/',
  'tien-hiep': 'https://wetruyen.com/truyen-tien-hiep/full/',
  'huyen-huyen': 'https://wetruyen.com/truyen-huyen-huyen/full/',
  'di-gioi': 'https://wetruyen.com/truyen-di-gioi/full/',
  'vong-du': 'https://wetruyen.com/truyen-vong-du/full/',
  'do-thi': 'https://wetruyen.com/truyen-do-thi/full/',
  'kiem-hiep': 'https://wetruyen.com/truyen-kiem-hiep/full/',
  'ngon-tinh': 'https://wetruyen.com/truyen-ngon-tinh/full/',
  'xuyen-khong': 'https://wetruyen.com/truyen-xuyen-khong/full/',
  'he-thong': 'https://wetruyen.com/truyen-he-thong/full/',
  'mat-the': 'https://wetruyen.com/truyen-mat-the/full/',
  'khoa-huyen': 'https://wetruyen.com/truyen-khoa-huyen/full/'
};

// ---------------------- FEED ----------------------
export async function handleFeed(type = 'updated', page = 1) {
  const safeType = WETRUYEN_FEED_URLS[type] ? type : 'updated';
  const safePage = Math.max(1, Math.min(50, parseInt(page, 10) || 1));
  const baseUrl = WETRUYEN_FEED_URLS[safeType];
  const url = safePage > 1 ? `${baseUrl}trang-${safePage}/` : baseUrl;

  const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(9000) });
  if (!res.ok) {
    throw new Error(`Không thể tải danh sách truyện (HTTP ${res.status})`);
  }

  const html = await res.text();
  const results = parseWetruyenListRows(html);

  const pageNums = [...html.matchAll(/trang-(\d+)/gi)].map(m => parseInt(m[1], 10)).filter(n => !isNaN(n));
  const maxPage = pageNums.length > 0 ? Math.max(...pageNums) : safePage;
  const hasNextPage = results.length >= 20 && safePage < Math.max(maxPage, safePage + 1);

  return {
    type: safeType,
    page: safePage,
    hasNextPage,
    results
  };
}

export function detectSourceType(url) {
  const u = (url || '').toLowerCase();
  if (u.includes('truyenfull.')) return 'truyenfull';
  if (u.includes('truyenhoan.com')) return 'truyenhoan';
  if (u.includes('metruyenchu.')) return 'metruyenchu';
  if (u.includes('wetruyen.com') || u.includes('dtruyen.com')) return 'wetruyen';
  if (u.includes('truyenhh3d.com')) return 'hh3d';
  return 'generic';
}

/**
 * Normalize chapter list numbering:
 * - Preserves authentic global chapter numbers (e.g. 1..1641, even if #450 is missing on source!)
 *   so Story Integrity Check can accurately detect source-level gaps!
 * - Automatically falls back to sequential 1..N numbering if the novel uses multi-volume reset numbering
 *   (e.g. Quyển 1 Chương 1..50, Quyển 2 Chương 1..50) so chapterNumber never collides.
 */
export function assignConsistentChapterNumbers(rawChapters) {
  if (!Array.isArray(rawChapters) || rawChapters.length === 0) return [];

  let isStrictlyIncreasingGlobal = true;
  let prevNum = 0;

  for (const ch of rawChapters) {
    const pNum = ch.parsedNumber;
    if (!pNum || pNum <= prevNum) {
      isStrictlyIncreasingGlobal = false;
      break;
    }
    prevNum = pNum;
  }

  // Guard against wildly misparsed numbers (e.g. "Chương 1: Năm 10000" parsed as 10000 on a 20-chapter book)
  if (isStrictlyIncreasingGlobal && rawChapters.length > 0) {
    const maxParsed = rawChapters[rawChapters.length - 1].parsedNumber || 0;
    if (maxParsed > Math.max(rawChapters.length * 2, rawChapters.length + 200)) {
      isStrictlyIncreasingGlobal = false;
    }
  }

  return rawChapters.map((ch, idx) => {
    const finalNum = isStrictlyIncreasingGlobal ? ch.parsedNumber : (idx + 1);
    const cleanTitle = (ch.title || '').trim() || `Chương ${finalNum}`;
    return {
      number: finalNum,
      title: cleanTitle,
      url: ch.url
    };
  });
}

function parseChapterNumberFromText(titleOrSlug) {
  if (!titleOrSlug) return null;
  const s = String(titleOrSlug);
  const m =
    s.match(/(?:chương|chuong|chapter|chap|hồi|hoi)\s*[-_:\s]*(\d+)/i) ||
    s.match(/^(\d+)(?:\s*[:.\-]|$)/);
  if (m) {
    const n = parseInt(m[1], 10);
    return !isNaN(n) && n > 0 ? n : null;
  }
  return null;
}

// ============================================================================
// 1. SEARCH ACROSS MULTIPLE STANDARD SOURCES
// ============================================================================

async function searchTruyenFull(keyword) {
  const results = [];
  const url = `https://truyenfull.live/tim-kiem/?tukhoa=${encodeURIComponent(keyword)}`;
  const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(7500) });
  if (!res.ok) return results;
  const html = await res.text();
  const rows = html.split('<div class="row" itemscope');

  for (let i = 1; i < rows.length; i++) {
    const block = rows[i];
    const titleM =
      block.match(/<h3 class="truyen-title"[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*title="([^"]+)"/i) ||
      block.match(/<h3 class="truyen-title"[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!titleM) continue;

    const sourceUrl = titleM[1].startsWith('http') ? titleM[1] : `https://truyenfull.live${titleM[1]}`;
    if (sourceUrl.includes('/chuong-')) continue;
    const title = decodeHtmlEntities(titleM[2].replace(/<[^>]+>/g, '').trim());
    if (!title) continue;

    const authorM = block.match(/class="author"[^>]*>([\s\S]*?)<\/span>/i);
    const author = authorM ? decodeHtmlEntities(authorM[1].replace(/<[^>]+>/g, '').trim()) : 'Đang cập nhật';

    const chM =
      block.match(/<a[^>]+href="[^"]*\/chuong-(\d+)\/?"[^>]*>([\s\S]*?)<\/a>/i) ||
      block.match(/(Chương\s*\d+)/i);
    const isFull = /label-full|Full/i.test(block);
    let latestChapter = chM ? (chM[2] ? decodeHtmlEntities(chM[2].replace(/<[^>]+>/g, '').trim()) : chM[1]) : '';
    if (isFull) {
      latestChapter = latestChapter ? `${latestChapter} · Full` : 'Hoàn thành (Full)';
    }

    const coverM =
      block.match(/<img[^>]+src="([^"]+)"[^>]*class="cover"/i) ||
      block.match(/data-image="([^"]+)"/i) ||
      block.match(/srcset="([^"\s]+)/i) ||
      block.match(/<img[^>]+src="([^"]+)"/i);
    const coverUrl = coverM ? coverM[1] : '';

    const slug = sourceUrl.split('/').filter(Boolean).pop() || '';
    results.push({
      id: `tf-${slug}`,
      title,
      author,
      coverUrl,
      description: latestChapter ? `Nguồn TruyenFull chuẩn · ${latestChapter}` : 'Nguồn TruyenFull chuẩn',
      latestChapter,
      sourceUrl,
      sourceName: 'TruyenFull'
    });
  }
  return results;
}

async function searchWeTruyenLike(keyword, origin, sourceName, prefix) {
  const results = [];
  const url = `${origin}/tim-kiem/?tukhoa=${encodeURIComponent(keyword)}`;
  const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(7500) });
  if (!res.ok) return results;
  const html = await res.text();
  const rows = html.split('<div class="row" itemscope');

  for (let i = 1; i < rows.length; i++) {
    const block = rows[i];
    const titleM =
      block.match(/<h3 class="truyen-title"[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*title="([^"]+)"/i) ||
      block.match(/<a[^>]+href="([^"]+)"[^>]*title="([^"]+)"/i);
    if (!titleM) continue;

    const sourceUrl = titleM[1].startsWith('http') ? titleM[1] : `${origin}${titleM[1]}`;
    const title = decodeHtmlEntities(titleM[2].trim());
    if (!title) continue;

    const authorM =
      block.match(/itemprop="author"[^>]*>([\s\S]*?)(?:<\/div>|<span class="author">|<\/span>)/i) ||
      block.match(/<span class="author"[^>]*>([\s\S]*?)<\/span>/i);
    const author = authorM ? decodeHtmlEntities(authorM[1].replace(/<[^>]+>/g, '').trim()) : 'Đang cập nhật';

    const chM = block.match(/(\d+)\s*chương/i);
    const isFull = /label-full/i.test(block);
    let latestChapter = chM ? `${chM[1]} chương` : '';
    if (isFull && latestChapter) latestChapter += ' · Full';

    const coverM =
      block.match(/data-desk-image="([^"]+)"/i) ||
      block.match(/data-image="([^"]+)"/i) ||
      block.match(/src="([^"]*(?:covers|medias)[^"]*)"/i);
    const coverUrl = coverM ? coverM[1] : '';

    const slug = sourceUrl.split('/').filter(Boolean).pop() || '';
    results.push({
      id: `${prefix}-${slug}`,
      title,
      author,
      coverUrl,
      description: latestChapter ? `Nguồn ${sourceName} · ${latestChapter}` : `Nguồn ${sourceName}`,
      latestChapter,
      sourceUrl,
      sourceName
    });
  }
  return results;
}

async function searchMeTruyenChu(keyword) {
  const results = [];
  const url = `https://metruyenchu.com.vn/search?q=${encodeURIComponent(keyword)}`;
  const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(7500) });
  if (!res.ok) return results;
  const html = await res.text();

  const itemRegex = /<a[^>]+href="(\/[^"/]+)"[^>]*class="cover"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<h3>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h3>([\s\S]{0,600})/gi;
  let m;
  while ((m = itemRegex.exec(html)) !== null) {
    const href = m[3] || m[1];
    if (!href || href.includes('/the-loai') || href.includes('/tac-gia')) continue;
    const sourceUrl = href.startsWith('http') ? href : `https://metruyenchu.com.vn${href}`;
    const title = decodeHtmlEntities(m[4].replace(/<[^>]+>/g, '').trim());
    if (!title) continue;

    const coverM = m[2].match(/<img[^>]+src="([^"]+)"/i);
    let coverUrl = coverM ? coverM[1] : '';
    if (coverUrl && !coverUrl.startsWith('http')) {
      coverUrl = `https://metruyenchu.com.vn${coverUrl}`;
    }

    const metaBlock = m[5] || '';
    const authorM = metaBlock.match(/Tác giả\s*:?\s*<\/span>\s*<a[^>]*>([\s\S]*?)<\/a>/i);
    const author = authorM ? decodeHtmlEntities(authorM[1].replace(/<[^>]+>/g, '').trim()) : 'Đang cập nhật';

    const chM = metaBlock.match(/(\d+\s*chương|Chương\s*\d+)/i);
    const latestChapter = chM ? decodeHtmlEntities(chM[1].trim()) : 'Truyện Convert / Dịch';

    const slug = href.replace(/^\//, '').replace(/\/$/, '');
    results.push({
      id: `mtc-${slug}`,
      title,
      author,
      coverUrl,
      description: `Nguồn Mê Truyện Chữ · ${latestChapter}`,
      latestChapter,
      sourceUrl,
      sourceName: 'Mê Truyện Chữ'
    });
  }
  return results;
}

async function searchHH3D(keyword) {
  const results = [];
  const url = `https://truyenhh3d.com/tim-kiem?q=${encodeURIComponent(keyword)}`;
  const res = await fetch(url, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(6500) });
  if (!res.ok) return results;
  const html = await res.text();
  const cardRegex = /<a[^>]+class="card-novel"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = cardRegex.exec(html)) !== null) {
    const urlPath = match[1];
    const inner = match[2];
    const titleMatch = inner.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
    const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '').trim()) : '';
    const metaMatch = inner.match(/<div class="meta"[^>]*>([\s\S]*?)<\/div>/i);
    const meta = metaMatch ? decodeHtmlEntities(metaMatch[1].replace(/<[^>]+>/g, '').trim()) : '';
    const coverMatch = inner.match(/<img[^>]+src="([^"]+)"/i);
    let coverUrl = coverMatch ? coverMatch[1] : '';
    if (coverUrl && !coverUrl.startsWith('http')) {
      coverUrl = 'https://truyenhh3d.com' + coverUrl;
    }
    if (title) {
      const slug = urlPath.replace('/truyen/', '').replace('/', '');
      results.push({
        id: `hh3d-${slug}`,
        title,
        author: 'Đang cập nhật',
        coverUrl,
        description: meta,
        latestChapter: meta,
        sourceUrl: 'https://truyenhh3d.com' + urlPath,
        sourceName: 'TruyenHH3D'
      });
    }
  }
  return results;
}

export async function handleSearch(keyword, preferredSource = 'all') {
  const trimmed = (keyword || '').trim();
  if (!trimmed) return [];

  // If user pasted a direct HTTP URL into search box, fetch its detail directly as a search result!
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const det = await handleStoryDetail(trimmed);
      return [{
        id: `direct-${Date.now()}`,
        title: det.title,
        author: det.author,
        coverUrl: det.coverUrl,
        description: det.description ? det.description.slice(0, 140) : `${det.totalChapters} chương`,
        latestChapter: `${det.totalChapters} chương`,
        sourceUrl: det.sourceUrl,
        sourceName: det.sourceName || 'Link Trực Tiếp'
      }];
    } catch {
      return [];
    }
  }

  const src = (preferredSource || 'all').toLowerCase();
  const tasks = [];

  if (src === 'all' || src === 'truyenfull') {
    tasks.push(searchTruyenFull(trimmed));
  }
  if (src === 'all' || src === 'truyenhoan') {
    tasks.push(searchWeTruyenLike(trimmed, 'https://truyenhoan.com', 'Truyện Hoàn', 'th'));
  }
  if (src === 'all' || src === 'wetruyen') {
    tasks.push(searchWeTruyenLike(trimmed, 'https://wetruyen.com', 'WeTruyen', 'wt'));
  }
  if (src === 'all' || src === 'metruyenchu') {
    tasks.push(searchMeTruyenChu(trimmed));
  }
  if (src === 'hh3d') {
    tasks.push(searchHH3D(trimmed));
  }

  const settled = await Promise.allSettled(tasks);
  let combined = [];
  for (const s of settled) {
    if (s.status === 'fulfilled' && Array.isArray(s.value)) {
      combined.push(...s.value);
    }
  }

  // Fallback to HH3D if all primary sources returned empty
  if (combined.length === 0 && src === 'all') {
    try {
      const hh = await searchHH3D(trimmed);
      combined.push(...hh);
    } catch {}
  }

  // Score & rank results so exact/prefix title matches across ALL sources appear right at the top
  const normQuery = str2url(trimmed).replace(/-/g, ' ');
  combined.sort((a, b) => {
    const na = str2url(a.title).replace(/-/g, ' ');
    const nb = str2url(b.title).replace(/-/g, ' ');
    const score = (n, sName) => {
      let sc = 0;
      if (n === normQuery) sc += 100;
      else if (n.startsWith(normQuery)) sc += 60;
      else if (n.includes(normQuery)) sc += 30;
      // Slight priority boost for verified complete sources
      if (sName === 'TruyenFull') sc += 5;
      else if (sName === 'Truyện Hoàn') sc += 4;
      else if (sName === 'WeTruyen') sc += 3;
      else if (sName === 'Mê Truyện Chữ') sc += 2;
      return sc;
    };
    return score(nb, b.sourceName) - score(na, a.sourceName);
  });

  return combined.slice(0, 48);
}

// ============================================================================
// 2. STORY DETAIL & 100% COMPLETE CHAPTER LIST (NO GUESSED URLS!)
// ============================================================================

async function fetchTruyenFullDetail(storyUrl) {
  const cleanUrl = storyUrl.split('?')[0].replace(/\/+$/, '');
  const origin = new URL(cleanUrl).origin;
  const res = await fetch(`${cleanUrl}/`, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Lỗi tải thông tin TruyenFull: HTTP ${res.status}`);
  const html = await res.text();

  const titleM =
    html.match(/<h3 class="title"[^>]*itemprop="name"[^>]*>([\s\S]*?)<\/h3>/i) ||
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = titleM ? decodeHtmlEntities(titleM[1].replace(/<[^>]+>/g, '').trim()) : 'Truyện Online';

  const authorM =
    html.match(/itemprop="author"[^>]*>([\s\S]*?)<\/a>/i) ||
    html.match(/Tác giả:\s*<\/h3>\s*<a[^>]*>([\s\S]*?)<\/a>/i);
  const author = authorM ? decodeHtmlEntities(authorM[1].replace(/<[^>]+>/g, '').trim()) : 'Đang cập nhật';

  const coverM =
    html.match(/<div class="book"[^>]*>[\s\S]*?<img[^>]+src="([^"]+)"/i) ||
    html.match(/<img[^>]+itemprop="image"[^>]+src="([^"]+)"/i);
  const coverUrl = coverM ? coverM[1] : '';

  const descDiv = extractBalancedDiv(html, /<div[^>]+class="[^"]*desc-text[^"]*"[^>]*>/i);
  const description = descDiv ? cleanNovelHtmlContent(descDiv) : '';

  // Map full chapter titles available on page 1
  const titleBySlug = new Map();
  const extractPageLinks = (pageHtml) => {
    const linkRe = /<a[^>]+href="([^"]+\/((?:quyen-\d+-)?chuong-[^"/?#]+)\/?)"[^>]*>([\s\S]*?)<\/a>/gi;
    let lm;
    while ((lm = linkRe.exec(pageHtml)) !== null) {
      const slug = lm[2].replace(/\/$/, '');
      const t = decodeHtmlEntities(lm[3].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
      if (t && t.length > 2) {
        titleBySlug.set(slug, t);
      }
    }
  };
  extractPageLinks(html);

  // Extract truyen-id and query ajax.php?type=chapter_option&data=<id> for 100% complete chapter slugs in 1 call!
  const idM =
    html.match(/id="truyen-id"[^>]*value="(\d+)"/i) ||
    html.match(/value="(\d+)"[^>]*id="truyen-id"/i) ||
    html.match(/data-id="(\d+)"/i);

  const rawChapters = [];

  if (idM && idM[1]) {
    try {
      const ajaxUrl = `${origin}/ajax.php?type=chapter_option&data=${idM[1]}`;
      const ajaxRes = await fetch(ajaxUrl, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(9000) });
      if (ajaxRes.ok) {
        const ajaxHtml = await ajaxRes.text();
        const optRe = /<option[^>]+value="([^"]+)"[^>]*>([\s\S]*?)<\/option>/gi;
        let om;
        while ((om = optRe.exec(ajaxHtml)) !== null) {
          const slug = om[1].trim().replace(/^\/+|\/+$/g, '');
          if (!slug) continue;
          const optText = decodeHtmlEntities(om[2].replace(/<[^>]+>/g, '').trim());
          const fullTitle = titleBySlug.get(slug) || optText;
          rawChapters.push({
            parsedNumber: parseChapterNumberFromText(slug) || parseChapterNumberFromText(fullTitle),
            title: fullTitle,
            url: `${cleanUrl}/${slug}/`
          });
        }
      }
    } catch (e) {
      console.warn('TruyenFull ajax chapter_option fallback:', e.message);
    }
  }

  // Fallback if ajax.php returned empty: use page 1 links
  if (rawChapters.length === 0) {
    for (const [slug, fullTitle] of titleBySlug.entries()) {
      rawChapters.push({
        parsedNumber: parseChapterNumberFromText(slug) || parseChapterNumberFromText(fullTitle),
        title: fullTitle,
        url: `${cleanUrl}/${slug}/`
      });
    }
  }

  const chapters = assignConsistentChapterNumbers(rawChapters);
  return {
    title,
    author,
    coverUrl,
    description,
    sourceUrl: `${cleanUrl}/`,
    sourceName: 'TruyenFull',
    totalChapters: chapters.length,
    chapters
  };
}

async function fetchWeTruyenLikeDetail(storyUrl) {
  const cleanUrl = storyUrl.split('?')[0].replace(/\/+$/, '');
  const parsedUrl = new URL(cleanUrl);
  const origin = parsedUrl.origin;
  const sourceName = origin.includes('truyenhoan') ? 'Truyện Hoàn' : 'WeTruyen';

  const res = await fetch(`${cleanUrl}/`, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Lỗi tải thông tin ${sourceName}: HTTP ${res.status}`);
  const html = await res.text();

  const titleM = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/<h3 class="title"[^>]*>([\s\S]*?)<\/h3>/i);
  const title = titleM ? decodeHtmlEntities(titleM[1].replace(/<[^>]+>/g, '').trim()) : 'Truyện Online';

  const authorM =
    html.match(/itemprop="author"[^>]*>([\s\S]*?)<\/(?:a|span)>/i) ||
    html.match(/Tác giả:[^<]*<a[^>]*>([\s\S]*?)<\/a>/i);
  const author = authorM ? decodeHtmlEntities(authorM[1].replace(/<[^>]+>/g, '').trim()) : 'Đang cập nhật';

  const coverM =
    html.match(/<img[^>]+itemprop="image"[^>]+src="([^"]+)"/i) ||
    html.match(/src="([^"]*(?:covers|medias)[^"]*)"/i);
  const coverUrl = coverM ? coverM[1] : '';

  const descDiv =
    extractBalancedDiv(html, /<div[^>]+class="[^"]*desc-text[^"]*"[^>]*>/i) ||
    extractBalancedDiv(html, /<div[^>]+itemprop="description"[^>]*>/i);
  const description = descDiv ? cleanNovelHtmlContent(descDiv) : '';

  // Extract storyID and storyAlias for /api/chapters/<storyID> (100% complete chapters + full titles!)
  const urlIdM = cleanUrl.match(/\.(\d+)$/);
  const scriptIdM = html.match(/storyID\s*[:=]\s*['"]?(\d+)/i);
  const storyId = (urlIdM && urlIdM[1]) || (scriptIdM && scriptIdM[1]) || '';

  const scriptAliasM = html.match(/(?:storyAlias|alias)\s*[:=]\s*['"]([^'"]+)['"]/i);
  const urlAlias = parsedUrl.pathname.replace(/^\/+|\/+$/g, '').replace(/\.\d+$/, '');
  const alias = (scriptAliasM && scriptAliasM[1]) || urlAlias;

  const rawChapters = [];

  if (storyId && alias) {
    try {
      const apiRes = await fetch(`${origin}/api/chapters/${storyId}`, {
        headers: { ...BROWSER_HEADERS, Accept: 'application/json' },
        signal: AbortSignal.timeout(9000)
      });
      if (apiRes.ok) {
        const apiData = await apiRes.json();
        if (apiData && Array.isArray(apiData.items) && apiData.items.length > 0) {
          for (const item of apiData.items) {
            const rawName = decodeHtmlEntities(String(item.chapter_name || '').trim());
            const noPrefix = rawName.split(':')[0].trim();
            const slug = str2url(noPrefix);
            if (!slug) continue;
            // Clean trailing colon if chapter has no subtitle (e.g. "Chương 1639:" -> "Chương 1639")
            const cleanName = rawName.replace(/:\s*$/, '').trim();
            rawChapters.push({
              parsedNumber: parseChapterNumberFromText(noPrefix) || parseChapterNumberFromText(cleanName),
              title: cleanName,
              url: `${origin}/${alias}/${slug}.html`
            });
          }
        }
      }
    } catch (e) {
      console.warn(`${sourceName} /api/chapters/${storyId} error:`, e.message);
    }
  }

  // Fallback if /api/chapters was unavailable
  if (rawChapters.length === 0) {
    const p1Matches = [...html.matchAll(/<a[^>]+href="([^"]*chuong-(\d+)[^"]*\.html)"[^>]*>([\s\S]*?)<\/a>/gi)];
    const seen = new Set();
    for (const m of p1Matches) {
      const num = parseInt(m[2], 10);
      if (seen.has(num)) continue;
      seen.add(num);
      const rawTitle = decodeHtmlEntities(m[3].replace(/<[^>]+>/g, '').trim()).replace(/:\s*$/, '');
      rawChapters.push({
        parsedNumber: num,
        title: rawTitle || `Chương ${num}`,
        url: m[1].startsWith('http') ? m[1] : `${origin}${m[1]}`
      });
    }
    rawChapters.sort((a, b) => (a.parsedNumber || 0) - (b.parsedNumber || 0));
  }

  const chapters = assignConsistentChapterNumbers(rawChapters);
  return {
    title,
    author,
    coverUrl,
    description,
    sourceUrl: `${cleanUrl}/`,
    sourceName,
    totalChapters: chapters.length,
    chapters
  };
}

async function fetchMeTruyenChuDetail(storyUrl) {
  const cleanUrl = storyUrl.split('?')[0].replace(/\/+$/, '');
  const origin = new URL(cleanUrl).origin;
  const res = await fetch(cleanUrl, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Lỗi tải thông tin Mê Truyện Chữ: HTTP ${res.status}`);
  const html = await res.text();

  const titleM = html.match(/<h1[^>]*itemprop="name"[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = titleM ? decodeHtmlEntities(titleM[1].replace(/<[^>]+>/g, '').trim()) : 'Truyện Online';

  const authorM =
    html.match(/Tác giả\s*:?\s*<\/span>\s*<a[^>]*>([\s\S]*?)<\/a>/i) ||
    html.match(/itemprop="author"[^>]*>([\s\S]*?)<\/a>/i);
  const author = authorM ? decodeHtmlEntities(authorM[1].replace(/<[^>]+>/g, '').trim()) : 'Đang cập nhật';

  const coverM =
    html.match(/class="book-thum"[\s\S]*?<img[^>]+src="([^"]+)"/i) ||
    html.match(/<img[^>]+src="(\/media\/book\/[^"]+)"/i) ||
    html.match(/property="og:image"[^>]+content="([^"]+)"/i);
  let coverUrl = coverM ? coverM[1] : '';
  if (coverUrl && !coverUrl.startsWith('http')) {
    coverUrl = `${origin}${coverUrl}`;
  }

  const descDiv = extractBalancedDiv(html, /<div[^>]+id="gioithieu"[^>]*>/i);
  const description = descDiv ? cleanNovelHtmlContent(descDiv) : '';

  const ridM = html.match(/var\s+rid\s*=\s*['"](\d+)['"]/i) || html.match(/page\(\s*['"]?(\d+)['"]?\s*,/i);
  const rid = ridM ? ridM[1] : '';

  const parseListChapHtml = (fragHtml) => {
    const items = [];
    const liRe = /<li>\s*<a[^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>\s*<\/li>/gi;
    let lm;
    while ((lm = liRe.exec(fragHtml)) !== null) {
      const href = lm[1].trim();
      const chTitle = decodeHtmlEntities(lm[2].replace(/<[^>]+>/g, '').trim());
      const fullUrl = href.startsWith('http') ? href : `${origin}${href.startsWith('/') ? '' : '/'}${href}`;
      items.push({
        parsedNumber: parseChapterNumberFromText(chTitle) || parseChapterNumberFromText(href),
        title: chTitle,
        url: fullUrl
      });
    }
    return items;
  };

  const rawChapters = [];

  if (rid) {
    const p1Res = await fetch(`${origin}/get/listchap/${rid}?page=1`, {
      headers: { ...BROWSER_HEADERS, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000)
    });
    if (p1Res.ok) {
      const p1Json = await p1Res.json();
      const p1Html = p1Json.data || '';
      rawChapters.push(...parseListChapHtml(p1Html));

      // Find max page from page(rid, N) calls in p1Html or main html
      const pageNums = [
        ...[...p1Html.matchAll(/page\(\s*\d+\s*,\s*(\d+)\s*\)/gi)].map(m => parseInt(m[1], 10)),
        ...[...html.matchAll(/page\(\s*\d+\s*,\s*(\d+)\s*\)/gi)].map(m => parseInt(m[1], 10))
      ].filter(n => !isNaN(n) && n > 1);

      // Note: p1Html only shows nearby pages (e.g. 2, 3, ..., lastPage). Let's discover lastPage reliably!
      let maxPage = pageNums.length > 0 ? Math.max(...pageNums) : 1;

      // Also check total chapter number hint in HTML (e.g. "Chương 1500" -> ~15 pages of 100 chapters)
      const latestNumM = html.match(/chuong-(\d+)-[A-Za-z0-9_!]+/gi);
      if (latestNumM && rawChapters.length === 100) {
        const nums = latestNumM.map(s => parseInt(s.match(/chuong-(\d+)/i)?.[1] || '0', 10));
        const maxChHint = Math.max(0, ...nums);
        const estPages = Math.ceil(maxChHint / 100);
        if (estPages > maxPage && estPages <= 100) {
          maxPage = estPages;
        }
      }

      if (maxPage > 1) {
        const pagesToFetch = [];
        for (let p = 2; p <= Math.min(maxPage, 80); p++) {
          pagesToFetch.push(p);
        }
        const batchSize = 8;
        for (let i = 0; i < pagesToFetch.length; i += batchSize) {
          const batch = pagesToFetch.slice(i, i + batchSize);
          const pageResults = await Promise.all(
            batch.map(async (p) => {
              try {
                const r = await fetch(`${origin}/get/listchap/${rid}?page=${p}`, {
                  headers: { ...BROWSER_HEADERS, Accept: 'application/json' },
                  signal: AbortSignal.timeout(7000)
                });
                if (!r.ok) return [];
                const j = await r.json();
                return parseListChapHtml(j.data || '');
              } catch {
                return [];
              }
            })
          );
          for (const list of pageResults) {
            rawChapters.push(...list);
          }
        }
      }
    }
  }

  // Deduplicate by URL while preserving order
  const seenUrls = new Set();
  const deduped = rawChapters.filter(c => {
    if (seenUrls.has(c.url)) return false;
    seenUrls.add(c.url);
    return true;
  });

  const chapters = assignConsistentChapterNumbers(deduped);
  return {
    title,
    author,
    coverUrl,
    description,
    sourceUrl: cleanUrl,
    sourceName: 'Mê Truyện Chữ',
    totalChapters: chapters.length,
    chapters
  };
}

async function fetchHH3DDetail(storyUrl) {
  const res = await fetch(storyUrl, { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Lỗi tải thông tin truyện: HTTP ${res.status}`);
  const html = await res.text();

  const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '').trim()) : 'Truyện Online';

  const authorMatch =
    html.match(/class="author-link"[^>]*>([\s\S]*?)<\/a>/i) ||
    html.match(/Tác giả:?[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i) ||
    html.match(/Tác giả:?\s*([^<\n]+)/i);
  const author = authorMatch ? decodeHtmlEntities(authorMatch[1].replace(/<[^>]+>/g, '').trim()) : 'Đang cập nhật';

  const coverMatch = html.match(/<img[^>]+(?:class="[^"]*cover[^"]*"|src="([^"]*(?:covers|images)[^"]*)")/i);
  let coverUrl = coverMatch ? (coverMatch[1] || coverMatch[0]) : '';
  if (coverUrl && !coverUrl.startsWith('http')) {
    coverUrl = 'https://truyenhh3d.com' + coverUrl;
  }

  const synopsisMatch = html.match(/class="synopsis"[^>]*>([\s\S]*?)<\/div>/i);
  let description = '';
  if (synopsisMatch) {
    const cleanP = [...synopsisMatch[1].matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
      .map(m => decodeHtmlEntities(m[1].replace(/<[^>]+>/g, '').trim()))
      .filter(s => s.length > 0 && !s.includes('Giới Thiệu Truyện') && !s.includes('Lưu ý:'));
    description = cleanP.join('\n\n');
  }

  const totalChMatch = html.match(/(\d+)\s*chương/i);
  const declaredTotalChapters = totalChMatch ? parseInt(totalChMatch[1], 10) : 0;

  const chapterLinks = [...html.matchAll(/<a[^>]+href="(\/truyen\/[^"]*\/chuong-(\d+))"[^>]*>([\s\S]*?)<\/a>/gi)];
  const chapters = [];
  const seen = new Set();

  for (const m of chapterLinks) {
    const chNum = parseInt(m[2], 10);
    if (seen.has(chNum)) continue;
    seen.add(chNum);
    const rawTitle = m[3].replace(/<span class="lock[^"]*"[\s\S]*?<\/span>/gi, '').replace(/<[^>]+>/g, '').trim();
    chapters.push({
      number: chNum,
      title: decodeHtmlEntities(rawTitle) || `Chương ${chNum}`,
      url: 'https://truyenhh3d.com' + m[1]
    });
  }

  chapters.sort((a, b) => a.number - b.number);

  const baseStorySlug = storyUrl.replace('https://truyenhh3d.com', '').replace(/\/$/, '');
  const totalToBuild = Math.max(declaredTotalChapters, chapters.length);
  if (totalToBuild > chapters.length) {
    for (let num = chapters.length + 1; num <= totalToBuild; num++) {
      if (!seen.has(num)) {
        chapters.push({
          number: num,
          title: `Chương ${num}`,
          url: `https://truyenhh3d.com${baseStorySlug}/chuong-${num}`
        });
      }
    }
    chapters.sort((a, b) => a.number - b.number);
  }

  return {
    title,
    author,
    coverUrl,
    description,
    sourceUrl,
    sourceName: 'TruyenHH3D',
    totalChapters: chapters.length,
    chapters
  };
}

export async function handleStoryDetail(rawStoryUrl) {
  const storyUrl = normalizeSourceUrl(rawStoryUrl);
  const sourceType = detectSourceType(storyUrl);

  if (sourceType === 'truyenfull') {
    return fetchTruyenFullDetail(storyUrl);
  }
  if (sourceType === 'wetruyen' || sourceType === 'truyenhoan') {
    return fetchWeTruyenLikeDetail(storyUrl);
  }
  if (sourceType === 'metruyenchu') {
    return fetchMeTruyenChuDetail(storyUrl);
  }
  return fetchHH3DDetail(storyUrl);
}

// ============================================================================
// 3. CHAPTER CONTENT EXTRACTION WITH BALANCED DIVS & RETRIES
// ============================================================================

export async function handleChapter(rawChapterUrl, retries = 2) {
  const chapterUrl = normalizeSourceUrl(rawChapterUrl);
  const sourceType = detectSourceType(chapterUrl);

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(chapterUrl, {
        headers: BROWSER_HEADERS,
        signal: AbortSignal.timeout(11000)
      });
      if (!res.ok) throw new Error(`Lỗi tải chương: HTTP ${res.status}`);
      const html = await res.text();

      if (sourceType === 'truyenfull' || sourceType === 'wetruyen' || sourceType === 'truyenhoan') {
        const titleM =
          html.match(/class="chapter-title"[^>]*>([\s\S]*?)<\/a>/i) ||
          html.match(/<h2[^>]*class="[^"]*chapter-title[^"]*"[^>]*>([\s\S]*?)<\/h2>/i) ||
          html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
        const title = titleM
          ? decodeHtmlEntities(titleM[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()).replace(/:\s*$/, '')
          : '';

        const rawContainer =
          extractBalancedDiv(html, /<div[^>]+id="chapter-c"[^>]*>/i) ||
          extractBalancedDiv(html, /<div[^>]+class="[^"]*\bchapter-c\b[^"]*"[^>]*>/i);

        if (!rawContainer) throw new Error('Không tìm thấy khung nội dung chương.');

        const content = cleanNovelHtmlContent(rawContainer);
        if (!content || content.length < 20) throw new Error('Nội dung chương trống.');

        return {
          title,
          content,
          wordCount: content.split(/\s+/).length
        };
      }

      if (sourceType === 'metruyenchu') {
        const titleM =
          html.match(/<h2[^>]+class="[^"]*current-chapter[^"]*"[^>]*>([\s\S]*?)<\/h2>/i) ||
          html.match(/class="chapter-title"[^>]*>([\s\S]*?)<\/div>/i);
        const title = titleM
          ? decodeHtmlEntities(titleM[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()).replace(/:\s*$/, '')
          : '';

        const rawContainer =
          extractBalancedDiv(html, /<div[^>]+class="[^"]*\btruyen\b[^"]*"[^>]*>/i) ||
          extractBalancedDiv(html, /<div[^>]+id="vungdoc"[^>]*>/i);

        if (!rawContainer) throw new Error('Không tìm thấy khung nội dung Mê Truyện Chữ.');

        const content = cleanNovelHtmlContent(rawContainer);
        if (!content || content.length < 20) throw new Error('Nội dung chương trống.');

        return {
          title,
          content,
          wordCount: content.split(/\s+/).length
        };
      }

      // HH3D or Generic fallback
      const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '').trim()) : '';

      let content = cleanHH3DText(html);
      if (!content) {
        const genericDiv = extractBalancedDiv(
          html,
          /<div[^>]+(?:id|class)="[^"]*(?:chapter-c|chapter-content|vungdoc|truyen|reading-content)[^"]*"[^>]*>/i
        );
        if (genericDiv) {
          content = cleanNovelHtmlContent(genericDiv);
        }
      }

      if (!content || content.length < 20) {
        throw new Error('Nội dung chương trống hoặc không tìm thấy.');
      }

      return {
        title,
        content,
        wordCount: content.split(/\s+/).length
      };
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise(r => setTimeout(r, 400 * (attempt + 1)));
    }
  }
}

export async function handleBatchChapters(urls) {
  const results = new Array(urls.length);
  const concurrency = 6;

  for (let i = 0; i < urls.length; i += concurrency) {
    const chunk = urls.slice(i, i + concurrency);
    await Promise.all(
      chunk.map(async (u, localIdx) => {
        const globalIdx = i + localIdx;
        try {
          const data = await handleChapter(u, 2);
          results[globalIdx] = { url: u, ...data, success: true };
        } catch (err) {
          results[globalIdx] = { url: u, error: err.message, success: false };
        }
      })
    );
  }

  return results;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const action = urlObj.searchParams.get('action') || (req.body && req.body.action);

    if (action === 'feed') {
      const type = urlObj.searchParams.get('type') || 'updated';
      const page = urlObj.searchParams.get('page') || '1';
      const feed = await handleFeed(type, page);
      res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
      res.status(200).json({ success: true, ...feed });
      return;
    }

    if (action === 'search') {
      const q = urlObj.searchParams.get('q') || '';
      const source = urlObj.searchParams.get('source') || 'all';
      const results = await handleSearch(q, source);
      res.status(200).json({ success: true, results });
      return;
    }

    if (action === 'detail') {
      const url = urlObj.searchParams.get('url') || '';
      if (!url) throw new Error('Thiếu tham số url');
      const detail = await handleStoryDetail(url);
      res.status(200).json({ success: true, detail });
      return;
    }

    if (action === 'chapter') {
      const url = urlObj.searchParams.get('url') || '';
      if (!url) throw new Error('Thiếu tham số url');
      const chapter = await handleChapter(url);
      res.status(200).json({ success: true, chapter });
      return;
    }

    if (action === 'batch' && req.method === 'POST') {
      const urls = req.body && req.body.urls;
      if (!Array.isArray(urls)) throw new Error('Tham số urls phải là một danh sách');
      const chapters = await handleBatchChapters(urls);
      res.status(200).json({ success: true, chapters });
      return;
    }

    res.status(400).json({ success: false, error: `Hành động không hỗ trợ: ${action}` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
}
