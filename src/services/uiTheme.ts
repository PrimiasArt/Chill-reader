export type UiTheme = 'tienhiep' | 'classic';

const STORAGE_KEY = 'chill_ui_theme';
const BROWSER_BAR_COLOR: Record<UiTheme, string> = { tienhiep: '#0a1215', classic: '#18181b' };

export function getUiTheme(): UiTheme {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'classic' ? 'classic' : 'tienhiep';
  } catch {
    return 'tienhiep';
  }
}

/** Gắn theme lên thẻ <html>; toàn bộ màu sắc được đổi qua biến CSS trong xianxia.css. */
export function applyUiTheme(theme: UiTheme): void {
  document.documentElement.dataset.ui = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BROWSER_BAR_COLOR[theme]);
}

export function setUiTheme(theme: UiTheme): void {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Bộ nhớ bị chặn: theme vẫn áp dụng cho phiên hiện tại
  }
  applyUiTheme(theme);
}

const REALMS: ReadonlyArray<readonly [minPercent: number, name: string]> = [
  [100, 'Phi Thăng'],
  [90, 'Độ Kiếp'],
  [80, 'Hợp Thể'],
  [65, 'Hóa Thần'],
  [45, 'Nguyên Anh'],
  [25, 'Kim Đan'],
  [10, 'Trúc Cơ'],
  [0, 'Luyện Khí']
];

/** Quy đổi % tiến độ đọc của một truyện thành cảnh giới tu luyện. */
export function getReadingRealm(progressPercent: number | undefined): string {
  const percent = progressPercent || 0;
  return REALMS.find(([min]) => percent >= min)?.[1] ?? 'Luyện Khí';
}
