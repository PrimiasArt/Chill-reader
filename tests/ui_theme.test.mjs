import test from 'node:test';
import assert from 'node:assert/strict';
import { getReadingRealm, getUiTheme } from '../src/services/uiTheme.ts';

test('Cảnh giới đọc - đúng tại các mốc tiến độ', () => {
  const cases = [
    [undefined, 'Luyện Khí'], [NaN, 'Luyện Khí'], [0, 'Luyện Khí'], [9.9, 'Luyện Khí'],
    [10, 'Trúc Cơ'], [25, 'Kim Đan'], [45, 'Nguyên Anh'], [65, 'Hóa Thần'],
    [80, 'Hợp Thể'], [90, 'Độ Kiếp'], [99.9, 'Độ Kiếp'], [100, 'Phi Thăng']
  ];
  for (const [percent, realm] of cases) assert.equal(getReadingRealm(percent), realm);
});

test('Theme giao diện - mặc định Tiên Hiệp, giữ lựa chọn Cổ điển', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let stored = null;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => stored } });
  try {
    assert.equal(getUiTheme(), 'tienhiep');
    stored = 'classic';
    assert.equal(getUiTheme(), 'classic');
    stored = 'gia-tri-la';
    assert.equal(getUiTheme(), 'tienhiep');
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});
