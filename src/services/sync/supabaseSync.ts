import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { db } from '../db';
import type { Story, Chapter } from '../../types';

export type CloudProviderType = 'supabase' | 'firebase';

export interface SupabaseConfig {
  provider?: CloudProviderType;
  url: string;
  anonKey: string;
  userId: string;
  autoSync: boolean;
  enabled: boolean;
}

export interface InstantPositionPayload {
  id: string;
  title: string;
  author: string;
  coverUrl?: string;
  sourceUrl?: string;
  totalChapters: number;
  chapterNumber: number;
  sentenceIndex: number;
  ts: number;
}

export const DEFAULT_SUPABASE_CONFIG: SupabaseConfig = {
  provider: 'supabase',
  url: '',
  anonKey: '',
  userId: 'default_user',
  autoSync: true,
  enabled: false
};

/**
 * Normalize story title for cross-source progress matching
 * (e.g. Web crawled from TruyenFull and App crawled from WeTruyen still sync reading/listening position!)
 */
export function normalizeStoryTitleKey(title: string): string {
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

function sanitizeFirebaseKey(key: string): string {
  return (key || 'default').replace(/[.#$/[\]\s]+/g, '_');
}

function normalizeFirebaseBaseUrl(rawUrl: string): string {
  return (rawUrl || '').trim().replace(/\/+$/, '').replace(/\.json$/i, '');
}

class SupabaseSyncService {
  private client: SupabaseClient | null = null;
  private config: SupabaseConfig = DEFAULT_SUPABASE_CONFIG;
  private isSyncing = false;
  private syncListeners: Set<(isSyncing: boolean, lastSyncTime?: number) => void> = new Set();
  private lastSyncTime: number | null = null;

  private autoSyncTimer: any = null;
  private hasInitializedAutoSync = false;

  public async init() {
    const savedConfig = await db.getSetting<SupabaseConfig>('supabaseConfig', DEFAULT_SUPABASE_CONFIG);
    this.config = {
      ...DEFAULT_SUPABASE_CONFIG,
      ...savedConfig,
      provider: savedConfig.provider || (savedConfig.url?.includes('firebaseio.com') || savedConfig.url?.includes('firebasedatabase.app') ? 'firebase' : 'supabase')
    };

    if (this.config.enabled && this.config.url) {
      if (this.config.provider === 'firebase') {
        this.client = null;
      } else if (this.config.anonKey) {
        this.setupClient(this.config.url, this.config.anonKey);
      }

      if (this.config.autoSync) {
        // Trigger immediate background sync on app launch so latest position is ready right away
        setTimeout(() => {
          this.syncAll().catch(e => console.warn('Background initial sync error:', e));
        }, 300);
      }
    }

    if (!this.hasInitializedAutoSync) {
      this.hasInitializedAutoSync = true;
      this.startAutoSyncInterval();
    }
  }

  public getConfig(): SupabaseConfig {
    return this.config;
  }

  public getLastSyncTime(): number | null {
    return this.lastSyncTime;
  }

  public async updateConfig(newConfig: Partial<SupabaseConfig>): Promise<boolean> {
    const merged: SupabaseConfig = { ...this.config, ...newConfig };
    if (!merged.provider) {
      merged.provider =
        merged.url.includes('firebaseio.com') || merged.url.includes('firebasedatabase.app')
          ? 'firebase'
          : 'supabase';
    }
    this.config = merged;
    await db.saveSetting('supabaseConfig', this.config);

    if (this.config.enabled && this.config.url) {
      if (this.config.provider === 'firebase') {
        this.client = null;
        return true;
      }
      if (this.config.anonKey) {
        return this.setupClient(this.config.url, this.config.anonKey);
      }
    }

    this.client = null;
    return true;
  }

  private setupClient(url: string, key: string): boolean {
    try {
      this.client = createClient(url, key, {
        auth: { persistSession: true }
      });
      return true;
    } catch (err) {
      console.error('Failed to setup Supabase client:', err);
      this.client = null;
      return false;
    }
  }

  public isConnected(): boolean {
    if (!this.config.enabled || !this.config.url) return false;
    if (this.config.provider === 'firebase') {
      return Boolean(this.config.url.trim());
    }
    return this.client !== null && Boolean(this.config.anonKey);
  }

  public addListener(listener: (isSyncing: boolean, lastSyncTime?: number) => void) {
    this.syncListeners.add(listener);
    return () => this.syncListeners.delete(listener);
  }

  private notify() {
    this.syncListeners.forEach(l => l(this.isSyncing, this.lastSyncTime || undefined));
  }

  /**
   * Start periodic auto-sync (every 45s) and instant focus/visibility sync
   */
  public startAutoSyncInterval() {
    if (this.autoSyncTimer) clearInterval(this.autoSyncTimer);
    if (typeof window === 'undefined') return;

    this.autoSyncTimer = setInterval(() => {
      if (this.isConnected() && this.config.autoSync && !this.isSyncing) {
        this.syncAll().catch(err => console.warn('Periodic auto-sync error:', err));
      }
    }, 45 * 1000);

    window.addEventListener('focus', () => {
      if (this.isConnected() && this.config.autoSync && !this.isSyncing) {
        this.syncAll().catch(err => console.warn('Focus auto-sync error:', err));
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.isConnected() && this.config.autoSync && !this.isSyncing) {
        this.syncAll().catch(err => console.warn('Visibility auto-sync error:', err));
      }
    });
  }

  /**
   * Generate 1-click pairing token (CRSYNC:...) supporting both Supabase & Firebase
   */
  public generatePairingCode(): string {
    if (!this.config.url) return '';
    if (this.config.provider !== 'firebase' && !this.config.anonKey) return '';
    try {
      const payload = {
        p: this.config.provider || 'supabase',
        u: this.config.url.trim(),
        k: (this.config.anonKey || '').trim(),
        i: this.config.userId || 'default_user'
      };
      const jsonStr = JSON.stringify(payload);
      return 'CRSYNC:' + btoa(unescape(encodeURIComponent(jsonStr)));
    } catch (err) {
      console.warn('Failed to generate pairing code:', err);
      return '';
    }
  }

  /**
   * Generate Instant Handoff Token (CRPOS:...) to jump right to current listening position on another device
   * even without setting up a cloud database!
   */
  public generatePositionCode(story: Story, chapterNumber?: number, sentenceIndex?: number): string {
    try {
      const payload: InstantPositionPayload = {
        id: story.id,
        title: story.title,
        author: story.author,
        coverUrl: story.coverUrl,
        sourceUrl: story.sourceUrl,
        totalChapters: story.totalChapters || 1,
        chapterNumber: chapterNumber ?? story.currentChapterNumber ?? 1,
        sentenceIndex: sentenceIndex ?? story.currentSentenceIndex ?? 0,
        ts: Date.now()
      };
      const jsonStr = JSON.stringify(payload);
      return 'CRPOS:' + btoa(unescape(encodeURIComponent(jsonStr)));
    } catch {
      return '';
    }
  }

  public parsePositionCode(code: string): InstantPositionPayload | null {
    try {
      const clean = code.trim().replace(/^CRPOS:/i, '').trim();
      const decoded = decodeURIComponent(escape(atob(clean)));
      const parsed = JSON.parse(decoded);
      if (!parsed || !parsed.title || !parsed.chapterNumber) return null;
      return parsed as InstantPositionPayload;
    } catch {
      return null;
    }
  }

  /**
   * Apply a 1-click pairing code (CRSYNC:...) and verify
   */
  public async applyPairingCode(code: string): Promise<{ success: boolean; message: string }> {
    try {
      const clean = code.trim().replace(/^CRSYNC:/i, '').trim();
      const decoded = decodeURIComponent(escape(atob(clean)));
      const parsed = JSON.parse(decoded);
      const provider: CloudProviderType =
        parsed.p === 'firebase' ||
        (parsed.u && (parsed.u.includes('firebaseio.com') || parsed.u.includes('firebasedatabase.app')))
          ? 'firebase'
          : 'supabase';

      if (!parsed.u || (provider === 'supabase' && !parsed.k)) {
        return { success: false, message: 'Mã ghép nối thiếu thông tin máy chủ đồng bộ.' };
      }

      const testRes = await this.testConnection(parsed.u, parsed.k || '', provider);
      if (!testRes.success) {
        return testRes;
      }

      const newCfg: SupabaseConfig = {
        provider,
        url: parsed.u,
        anonKey: parsed.k || '',
        userId: parsed.i || 'default_user',
        enabled: true,
        autoSync: true
      };
      await this.updateConfig(newCfg);

      try {
        await this.syncAll();
      } catch (e) {
        console.warn('Initial sync after pairing error:', e);
      }

      return { success: true, message: 'Ghép nối thành công! Đã đồng bộ tủ sách và vị trí nghe giữa Web ⇄ App.' };
    } catch {
      return { success: false, message: 'Mã ghép nối không hợp lệ hoặc bị lỗi ký tự.' };
    }
  }

  /**
   * Test connection to Supabase or Firebase Realtime DB
   */
  public async testConnection(
    url: string,
    anonKey: string,
    provider?: CloudProviderType
  ): Promise<{ success: boolean; message: string }> {
    const mode =
      provider ||
      (url.includes('firebaseio.com') || url.includes('firebasedatabase.app') ? 'firebase' : 'supabase');

    if (mode === 'firebase') {
      try {
        const base = normalizeFirebaseBaseUrl(url);
        if (!base.startsWith('https://')) {
          return { success: false, message: 'URL Firebase phải bắt đầu bằng https://...' };
        }
        const pingUrl = `${base}/chill_reader_ping.json`;
        const putRes = await fetch(pingUrl, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ok: true, ts: Date.now() }),
          signal: AbortSignal.timeout(7000)
        });
        if (!putRes.ok) {
          return {
            success: false,
            message: `Không thể ghi vào Firebase (HTTP ${putRes.status}). Hãy bật Rules ".read": true, ".write": true trong Realtime Database.`
          };
        }
        return {
          success: true,
          message: 'Kết nối Firebase Realtime DB thành công! Tự động đồng bộ không cần tạo bảng SQL.'
        };
      } catch (err: any) {
        return { success: false, message: err?.message || 'Không thể kết nối Firebase Realtime DB.' };
      }
    }

    try {
      const testClient = createClient(url, anonKey);
      const { error: storyError } = await testClient.from('user_stories').select('id').limit(1);
      if (storyError) {
        if (storyError.code === '42P01') {
          return {
            success: false,
            message: 'Kết nối thành công nhưng chưa tạo bảng "user_stories". Hãy chạy mã SQL trong phần Hướng dẫn.'
          };
        }
        return { success: false, message: `Lỗi Supabase: ${storyError.message}` };
      }

      const { error: chError } = await testClient.from('user_chapters').select('id').limit(1);
      if (chError && chError.code === '42P01') {
        return {
          success: true,
          message: 'Kết nối tốt! Lưu ý: Bảng "user_chapters" chưa tạo (vẫn đồng bộ tốt tiến độ đọc/nghe; tạo thêm bảng nếu muốn lưu nội dung chương lên mây).'
        };
      }

      return { success: true, message: 'Kết nối Supabase hoàn hảo! Đã sẵn sàng đồng bộ cả tiến độ nghe và nội dung chữ.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Không thể kết nối đến Supabase.' };
    }
  }

  public async deleteStory(storyId: string): Promise<void> {
    const deletedIds = await db.getSetting<string[]>('deletedStoryIds', []);
    if (!deletedIds.includes(storyId)) {
      deletedIds.push(storyId);
      await db.saveSetting('deletedStoryIds', deletedIds);
    }

    if (!this.isConnected()) return;

    if (this.config.provider === 'firebase') {
      try {
        const base = normalizeFirebaseBaseUrl(this.config.url);
        const uKey = sanitizeFirebaseKey(this.config.userId || 'default_user');
        const sKey = sanitizeFirebaseKey(storyId);
        await fetch(`${base}/chill_reader/${uKey}/stories/${sKey}.json`, { method: 'DELETE' });
      } catch {}
      return;
    }

    if (this.client) {
      try {
        await this.client.from('user_stories').delete().eq('id', storyId);
        try {
          await this.client.from('user_chapters').delete().eq('story_id', storyId);
        } catch {}
      } catch (err) {
        console.warn('Failed to delete story from Supabase:', err);
      }
    }
  }

  public async unmarkDeletedStory(storyId: string): Promise<void> {
    const deletedIds = await db.getSetting<string[]>('deletedStoryIds', []);
    if (deletedIds.includes(storyId)) {
      await db.saveSetting('deletedStoryIds', deletedIds.filter(id => id !== storyId));
    }
  }

  public async pushStoryChapters(storyId: string, chapters?: Chapter[]): Promise<number> {
    if (!this.isConnected() || this.config.provider === 'firebase' || !this.client) return 0;
    try {
      const chs = chapters || await db.getStoryChapters(storyId);
      if (!chs || chs.length === 0) return 0;

      let count = 0;
      for (let i = 0; i < chs.length; i += 30) {
        const chunk = chs.slice(i, i + 30).map(c => ({
          id: c.id,
          story_id: c.storyId,
          chapter_number: c.chapterNumber,
          title: c.title,
          content: c.content,
          word_count: c.wordCount || 0,
          source_url: c.sourceUrl || '',
          created_at: Date.now()
        }));

        const { error } = await this.client
          .from('user_chapters')
          .upsert(chunk, { onConflict: 'id' });

        if (error) {
          if (error.code === '42P01') return 0;
          console.warn('Upsert chapters error:', error.message);
          break;
        }
        count += chunk.length;
      }
      return count;
    } catch (err: any) {
      if (err?.code !== '42P01') {
        console.warn('Failed to push chapters to Supabase:', err);
      }
      return 0;
    }
  }

  public async pullStoryChapters(storyId: string): Promise<{ count: number; error?: string }> {
    if (!this.isConnected()) {
      return { count: 0, error: 'Chưa kết nối Cloud Sync.' };
    }
    if (this.config.provider === 'firebase' || !this.client) {
      return { count: 0, error: 'Chế độ Firebase tối ưu đồng bộ vị trí nghe/đọc; hãy tải nội dung chương trực tiếp từ Nguồn Online.' };
    }
    try {
      let allChapters: any[] = [];
      let from = 0;
      const batchSize = 1000;

      while (true) {
        const { data: cloudChapters, error } = await this.client
          .from('user_chapters')
          .select('*')
          .eq('story_id', storyId)
          .order('chapter_number', { ascending: true })
          .range(from, from + batchSize - 1);

        if (error) {
          if (error.code === '42P01') {
            return {
              count: 0,
              error: 'Bảng "user_chapters" chưa được tạo trên Supabase Cloud.'
            };
          }
          throw error;
        }

        if (!cloudChapters || cloudChapters.length === 0) break;
        allChapters = allChapters.concat(cloudChapters);
        if (cloudChapters.length < batchSize) break;
        from += batchSize;
      }

      if (allChapters.length > 0) {
        const chaptersToInsert: Chapter[] = allChapters.map(c => ({
          id: c.id,
          storyId: c.story_id,
          chapterNumber: c.chapter_number,
          title: c.title || `Chương ${c.chapter_number}`,
          content: c.content || '',
          wordCount: c.word_count || 0,
          sourceUrl: c.source_url
        }));
        await db.chapters.bulkPut(chaptersToInsert);
        return { count: chaptersToInsert.length };
      }
      return { count: 0, error: 'Không tìm thấy chương nào của truyện này trên Supabase Cloud.' };
    } catch (err: any) {
      return { count: 0, error: err?.message || 'Lỗi khi tải từ Supabase' };
    }
  }

  /**
   * Pull single chapter from Supabase Cloud on-the-fly when resuming audio on another device
   */
  public async pullSingleChapter(storyId: string, chapterNumber: number): Promise<Chapter | null> {
    if (!this.isConnected() || this.config.provider === 'firebase' || !this.client) return null;
    try {
      const { data, error } = await this.client
        .from('user_chapters')
        .select('*')
        .eq('story_id', storyId)
        .eq('chapter_number', chapterNumber)
        .limit(1)
        .maybeSingle();

      if (error || !data || !data.content) return null;
      const ch: Chapter = {
        id: `${storyId}_ch_${chapterNumber}`,
        storyId,
        chapterNumber,
        title: data.title || `Chương ${chapterNumber}`,
        content: data.content,
        wordCount: data.word_count || 0,
        sourceUrl: data.source_url
      };
      await db.chapters.put(ch);
      return ch;
    } catch {
      return null;
    }
  }

  /**
   * Push a story's latest reading & listening progress (chapter + exact sentence!) to Cloud.
   * Supports keepalive=true so closing a browser tab or locking the phone still delivers the update!
   */
  public async pushStoryProgress(story: Story, opts?: { keepalive?: boolean }): Promise<void> {
    if (!this.isConnected() || !this.config.autoSync) return;

    const payload = {
      id: story.id,
      user_id: this.config.userId || 'default_user',
      title: story.title,
      author: story.author,
      cover_url: story.coverUrl || '',
      description: story.description || '',
      total_chapters: story.totalChapters,
      current_chapter_number: story.currentChapterNumber,
      current_progress_percent: story.currentProgressPercent,
      current_sentence_index: story.currentSentenceIndex || 0,
      source: story.source,
      source_url: story.sourceUrl || '',
      is_favorite: story.isFavorite,
      last_read_at: story.lastReadAt || Date.now(),
      created_at: story.createdAt || Date.now()
    };

    try {
      if (this.config.provider === 'firebase') {
        const base = normalizeFirebaseBaseUrl(this.config.url);
        const uKey = sanitizeFirebaseKey(payload.user_id);
        const sKey = sanitizeFirebaseKey(story.id);
        await fetch(`${base}/chill_reader/${uKey}/stories/${sKey}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          keepalive: Boolean(opts?.keepalive)
        });
        this.lastSyncTime = Date.now();
        return;
      }

      if (opts?.keepalive && this.config.url && this.config.anonKey) {
        const restUrl = `${this.config.url.replace(/\/+$/, '')}/rest/v1/user_stories?on_conflict=id`;
        await fetch(restUrl, {
          method: 'POST',
          headers: {
            apikey: this.config.anonKey,
            Authorization: `Bearer ${this.config.anonKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates'
          },
          body: JSON.stringify(payload),
          keepalive: true
        });
        this.lastSyncTime = Date.now();
        return;
      }

      if (this.client) {
        await this.client.from('user_stories').upsert(payload);
        this.lastSyncTime = Date.now();
      }
    } catch (err) {
      console.warn('Failed to push story progress to Cloud:', err);
    }
  }

  /**
   * Fast pre-open check: fetches the latest progress for a story from Cloud BEFORE opening it locally,
   * matching by exact storyId OR normalized story title so switching devices NEVER overwrites newer progress!
   */
  public async pullLatestForStory(story: Story): Promise<{
    chapterNumber: number;
    sentenceIndex: number;
    progressPercent: number;
    lastReadAt: number;
    sourceUrl?: string;
  } | null> {
    if (!this.isConnected()) return null;
    const userId = this.config.userId || 'default_user';
    const targetTitleKey = normalizeStoryTitleKey(story.title);

    try {
      let candidates: any[] = [];

      if (this.config.provider === 'firebase') {
        const base = normalizeFirebaseBaseUrl(this.config.url);
        const uKey = sanitizeFirebaseKey(userId);
        const res = await fetch(`${base}/chill_reader/${uKey}/stories.json`, {
          signal: AbortSignal.timeout(2500)
        });
        if (res.ok) {
          const obj = await res.json();
          if (obj && typeof obj === 'object') {
            candidates = Object.values(obj);
          }
        }
      } else if (this.client) {
        const { data } = await Promise.race([
          this.client.from('user_stories').select('*').eq('user_id', userId),
          new Promise<{ data: null }>((resolve) => setTimeout(() => resolve({ data: null }), 2500))
        ]);
        if (Array.isArray(data)) {
          candidates = data;
        }
      }

      const matching = candidates.filter(
        c => c && (c.id === story.id || (targetTitleKey && normalizeStoryTitleKey(c.title) === targetTitleKey))
      );
      if (matching.length === 0) return null;

      matching.sort((a, b) => (b.last_read_at || 0) - (a.last_read_at || 0));
      const newest = matching[0];
      return {
        chapterNumber: Number(newest.current_chapter_number) || 1,
        sentenceIndex: Number(newest.current_sentence_index) || 0,
        progressPercent: Number(newest.current_progress_percent) || 0,
        lastReadAt: Number(newest.last_read_at) || 0,
        sourceUrl: newest.source_url || undefined
      };
    } catch {
      return null;
    }
  }

  private async fetchAllCloudStoryRows(userId: string): Promise<any[]> {
    if (this.config.provider === 'firebase') {
      const base = normalizeFirebaseBaseUrl(this.config.url);
      const uKey = sanitizeFirebaseKey(userId);
      const res = await fetch(`${base}/chill_reader/${uKey}/stories.json`, {
        signal: AbortSignal.timeout(9000)
      });
      if (!res.ok) throw new Error(`Firebase HTTP ${res.status}`);
      const data = await res.json();
      if (!data || typeof data !== 'object') return [];
      return Object.values(data);
    }

    if (!this.client) throw new Error('Chưa kết nối Supabase.');
    const { data, error } = await this.client
      .from('user_stories')
      .select('*')
      .eq('user_id', userId);
    if (error) throw error;
    return data || [];
  }

  /**
   * Full two-way sync between Local (IndexedDB) and Cloud (Supabase or Firebase)
   * Matches by exact story ID AND links cross-source stories sharing the same normalized title!
   */
  public async syncAll(): Promise<{ pushed: number; pulled: number }> {
    if (!this.isConnected()) {
      throw new Error('Chưa kết nối Cloud Sync.');
    }
    if (this.isSyncing) {
      return { pushed: 0, pulled: 0 };
    }

    this.isSyncing = true;
    this.notify();

    let pushed = 0;
    let pulled = 0;

    try {
      const localStories = await db.stories.toArray();
      const userId = this.config.userId || 'default_user';
      const deletedStoryIds = await db.getSetting<string[]>('deletedStoryIds', []);

      // 0. Clean up deleted stories from cloud
      if (deletedStoryIds.length > 0) {
        if (this.config.provider === 'supabase' && this.client) {
          try {
            await this.client.from('user_stories').delete().in('id', deletedStoryIds);
            try {
              await this.client.from('user_chapters').delete().in('story_id', deletedStoryIds);
            } catch {}
          } catch {}
        } else if (this.config.provider === 'firebase') {
          const base = normalizeFirebaseBaseUrl(this.config.url);
          const uKey = sanitizeFirebaseKey(userId);
          await Promise.all(
            deletedStoryIds.map(id =>
              fetch(`${base}/chill_reader/${uKey}/stories/${sanitizeFirebaseKey(id)}.json`, {
                method: 'DELETE'
              }).catch(() => {})
            )
          );
        }
      }

      // 1. Fetch all cloud stories
      const cloudStories = await this.fetchAllCloudStoryRows(userId);
      const cloudMap = new Map((cloudStories || []).map(cs => [cs.id, cs]));
      const cloudByTitle = new Map<string, any>();
      for (const cs of cloudStories || []) {
        const tKey = normalizeStoryTitleKey(cs.title);
        if (!tKey) continue;
        const prev = cloudByTitle.get(tKey);
        if (!prev || (cs.last_read_at || 0) > (prev.last_read_at || 0)) {
          cloudByTitle.set(tKey, cs);
        }
      }

      // 2. Compare local vs cloud
      for (const local of localStories) {
        if (deletedStoryIds.includes(local.id)) {
          await db.deleteStoryWithChapters(local.id);
          continue;
        }

        const tKey = normalizeStoryTitleKey(local.title);
        const cloud = cloudMap.get(local.id) || (tKey ? cloudByTitle.get(tKey) : undefined);

        if (!cloud) {
          await this.pushStoryProgress(local);
          await this.pushStoryChapters(local.id);
          pushed++;
        } else {
          const cloudReadAt = Number(cloud.last_read_at) || 0;
          const localReadAt = Number(local.lastReadAt) || 0;

          if (localReadAt > cloudReadAt) {
            await this.pushStoryProgress(local);
            pushed++;
          } else if (cloudReadAt > localReadAt) {
            const nextCh = Number(cloud.current_chapter_number) || 1;
            const nextSent = Number(cloud.current_sentence_index) || 0;
            const totalCh = Math.max(local.totalChapters || 1, Number(cloud.total_chapters) || 1);
            const nextPct = Math.min(100, Math.round((nextCh / totalCh) * 100));

            await db.stories.update(local.id, {
              currentChapterNumber: nextCh,
              currentProgressPercent: nextPct,
              currentSentenceIndex: nextSent,
              sourceUrl: local.sourceUrl || cloud.source_url || undefined,
              totalChapters: totalCh,
              isFavorite: Boolean(cloud.is_favorite ?? local.isFavorite),
              lastReadAt: cloudReadAt
            });
            pulled++;
          }

          if (cloud.id === local.id) {
            const localChapterCount = await db.chapters.where('storyId').equals(local.id).count();
            if (localChapterCount === 0) {
              await this.pullStoryChapters(local.id);
            } else {
              await this.pushStoryChapters(local.id);
            }
          }

          cloudMap.delete(cloud.id);
        }
      }

      // 3. Remaining stories in cloudMap exist ONLY in cloud -> pull to local
      const existingTitleKeys = new Set(localStories.map(s => normalizeStoryTitleKey(s.title)).filter(Boolean));

      for (const [, cloud] of cloudMap) {
        if (deletedStoryIds.includes(cloud.id)) continue;
        const cTitleKey = normalizeStoryTitleKey(cloud.title);
        if (cTitleKey && existingTitleKeys.has(cTitleKey)) {
          continue;
        }

        const newLocalStory: Story = {
          id: cloud.id,
          title: cloud.title,
          author: cloud.author || 'Khuyết danh',
          coverUrl: cloud.cover_url,
          description: cloud.description || '',
          totalChapters: Number(cloud.total_chapters) || 1,
          currentChapterNumber: Number(cloud.current_chapter_number) || 1,
          currentProgressPercent: Number(cloud.current_progress_percent) || 0,
          currentSentenceIndex: Number(cloud.current_sentence_index) || 0,
          source: cloud.source || 'crawler',
          sourceUrl: cloud.source_url || undefined,
          isFavorite: Boolean(cloud.is_favorite),
          tags: ['CLOUD_SYNC'],
          lastReadAt: Number(cloud.last_read_at) || Date.now(),
          createdAt: Number(cloud.created_at) || Date.now()
        };
        await db.stories.put(newLocalStory);
        await this.pullStoryChapters(cloud.id);
        pulled++;
      }

      this.lastSyncTime = Date.now();
      return { pushed, pulled };
    } finally {
      this.isSyncing = false;
      this.notify();
    }
  }
}

export const supabaseSync = new SupabaseSyncService();
