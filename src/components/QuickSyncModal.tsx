import React, { useState, useEffect } from 'react';
import {
  Cloud,
  RefreshCw,
  QrCode,
  Copy,
  Check,
  Zap,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Smartphone,
  Headphones
} from 'lucide-react';
import {
  supabaseSync,
  type SupabaseConfig,
  type CloudProviderType,
  type InstantPositionPayload
} from '../services/sync/supabaseSync';
import type { Story } from '../types';

interface QuickSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeStory?: Story | null;
  currentChapterNumber?: number;
  currentSentenceIndex?: number;
  onSynced?: () => void;
  onApplyPositionHandoff?: (payload: InstantPositionPayload) => Promise<void>;
}

export const QuickSyncModal: React.FC<QuickSyncModalProps> = ({
  isOpen,
  onClose,
  activeStory,
  currentChapterNumber,
  currentSentenceIndex,
  onSynced,
  onApplyPositionHandoff
}) => {
  const [config, setConfig] = useState<SupabaseConfig>(() => supabaseSync.getConfig());
  const [providerTab, setProviderTab] = useState<CloudProviderType>(
    supabaseSync.getConfig().provider || 'firebase'
  );
  const [codeInput, setCodeInput] = useState('');
  const [isApplyingCode, setIsApplyingCode] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [copiedSync, setCopiedSync] = useState(false);
  const [copiedPos, setCopiedPos] = useState(false);
  const [showSetupForm, setShowSetupForm] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      const cfg = supabaseSync.getConfig();
      setConfig(cfg);
      setProviderTab(cfg.provider || 'firebase');
      setFeedback(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isConnected = supabaseSync.isConnected();
  const pairingCode = isConnected ? supabaseSync.generatePairingCode() : '';
  const positionCode = activeStory
    ? supabaseSync.generatePositionCode(activeStory, currentChapterNumber, currentSentenceIndex)
    : '';

  const handleApplySmartCode = async () => {
    const trimmed = codeInput.trim();
    if (!trimmed) return;
    setIsApplyingCode(true);
    setFeedback(null);

    try {
      // 1. Check if it is an Instant Listening Position Handoff Code (CRPOS:...)
      if (/^CRPOS:/i.test(trimmed)) {
        const posPayload = supabaseSync.parsePositionCode(trimmed);
        if (!posPayload) {
          setFeedback({ type: 'error', text: 'Mã vị trí nghe (CRPOS) không hợp lệ.' });
          return;
        }
        if (onApplyPositionHandoff) {
          await onApplyPositionHandoff(posPayload);
          setCodeInput('');
          onClose();
          return;
        }
      }

      // 2. Otherwise apply as Cloud Sync Pairing Code (CRSYNC:...)
      const res = await supabaseSync.applyPairingCode(trimmed);
      setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
      if (res.success) {
        setConfig(supabaseSync.getConfig());
        setCodeInput('');
        onSynced?.();
      }
    } finally {
      setIsApplyingCode(false);
    }
  };

  const handleSyncNow = async () => {
    setIsSyncing(true);
    setFeedback(null);
    try {
      const res = await supabaseSync.syncAll();
      setFeedback({
        type: 'success',
        text: `Đã đồng bộ tức thì! (Cập nhật lên mây: ${res.pushed}, Kéo về máy: ${res.pulled})`
      });
      onSynced?.();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Lỗi khi đồng bộ.' });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveProviderConfig = async () => {
    if (!config.url.trim()) {
      setFeedback({ type: 'error', text: 'Vui lòng nhập đường dẫn URL máy chủ.' });
      return;
    }
    if (providerTab === 'supabase' && !config.anonKey.trim()) {
      setFeedback({ type: 'error', text: 'Vui lòng nhập Supabase Anon Key.' });
      return;
    }

    setIsTesting(true);
    setFeedback(null);
    try {
      const testRes = await supabaseSync.testConnection(
        config.url.trim(),
        config.anonKey.trim(),
        providerTab
      );
      if (!testRes.success) {
        setFeedback({ type: 'error', text: testRes.message });
        return;
      }

      const nextCfg: SupabaseConfig = {
        ...config,
        provider: providerTab,
        url: config.url.trim(),
        anonKey: providerTab === 'firebase' ? '' : config.anonKey.trim(),
        userId: (config.userId || 'default_user').trim() || 'default_user',
        enabled: true,
        autoSync: true
      };
      await supabaseSync.updateConfig(nextCfg);
      setConfig(nextCfg);
      setShowSetupForm(false);
      await supabaseSync.syncAll().catch(() => {});
      setFeedback({ type: 'success', text: testRes.message });
      onSynced?.();
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-zinc-900 border border-zinc-700/80 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-zinc-100 flex items-center gap-2">
                Đồng Bộ Web ⇄ App Android
                {isConnected && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-semibold">
                    Đang bật
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-zinc-400">
                Tự động nhớ chính xác từng chương & từng câu đang nghe khi đổi thiết bị
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4 custom-scrollbar">
          {feedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-red-500/10 border-red-500/30 text-red-300'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              )}
              <span className="leading-relaxed">{feedback.text}</span>
            </div>
          )}

          {/* 1. Smart Paste Box (Accepts CRSYNC pairing code OR CRPOS instant position code) */}
          <div className="p-4 rounded-xl bg-gradient-to-r from-amber-500/10 via-zinc-800/80 to-zinc-900 border border-amber-500/30 space-y-2.5">
            <label className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-amber-400" />
              Nhận mã từ thiết bị kia (Ghép nối Cloud hoặc Nghe tiếp tức thì)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="Dán mã CRSYNC:... hoặc mã nghe tiếp CRPOS:... vào đây"
                className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
              />
              <button
                type="button"
                disabled={isApplyingCode || !codeInput.trim()}
                onClick={handleApplySmartCode}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                {isApplyingCode ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                Kết nối / Nghe tiếp
              </button>
            </div>
          </div>

          {/* 2. Connected Auto-Sync Status & Pairing QR */}
          {isConnected ? (
            <div className="p-4 rounded-xl bg-zinc-800/50 border border-emerald-500/30 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Đã ghép nối Cloud ({config.provider === 'firebase' ? 'Firebase Realtime' : 'Supabase Cloud'})
                  </h4>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Mã tài khoản: <strong className="text-zinc-200 font-mono">{config.userId || 'default_user'}</strong> • Tự lưu câu đang nghe mỗi khi tạm dừng hoặc chuyển chương
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={handleSyncNow}
                  className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  Đồng bộ ngay
                </button>
              </div>

              {/* Pairing Code to copy to second device */}
              {pairingCode && (
                <div className="pt-3 border-t border-zinc-800 flex flex-col sm:flex-row items-center gap-3">
                  <div className="w-24 h-24 bg-white p-1.5 rounded-xl shrink-0">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(pairingCode)}`}
                      alt="QR Pairing"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="flex-1 min-w-0 w-full space-y-1.5">
                    <span className="text-[11px] text-zinc-300 font-medium block">
                      Copy mã ghép nối này dán vào Web / App trên máy kia (chỉ cần làm 1 lần duy nhất):
                    </span>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value={pairingCode}
                        className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-[11px] text-zinc-300 font-mono truncate"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(pairingCode);
                          setCopiedSync(true);
                          setTimeout(() => setCopiedSync(false), 2000);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-zinc-700 hover:bg-zinc-600 text-xs font-semibold text-zinc-100 flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedSync ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedSync ? 'Đã chép' : 'Chép mã'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="text-right">
                <button
                  type="button"
                  onClick={() => setShowSetupForm(!showSetupForm)}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 underline"
                >
                  {showSetupForm ? 'Ẩn cấu hình máy chủ' : 'Đổi máy chủ Cloud khác'}
                </button>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-zinc-800/50 border border-zinc-700/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-amber-400" />
                  Thiết lập Tự Động Đồng Bộ Ngầm (Chỉ làm 1 lần)
                </span>
                <button
                  type="button"
                  onClick={() => setShowSetupForm(!showSetupForm)}
                  className="px-3 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-semibold cursor-pointer"
                >
                  {showSetupForm ? 'Thu gọn' : 'Thiết lập ngay'}
                </button>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Vì trình duyệt Web và App Android có bộ nhớ độc lập để hoạt động 100% offline, việc bật Cloud cá nhân giúp hai bên tự truyền vị trí chương & câu cho nhau hoàn toàn tự động.
              </p>
            </div>
          )}

          {/* Setup Form (Firebase Zero-SQL or Supabase) */}
          {showSetupForm && (
            <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 p-1 bg-zinc-900 rounded-xl border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setProviderTab('firebase')}
                  className={`py-2 rounded-lg font-bold transition-all cursor-pointer ${
                    providerTab === 'firebase'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Firebase URL (Không cần SQL)
                </button>
                <button
                  type="button"
                  onClick={() => setProviderTab('supabase')}
                  className={`py-2 rounded-lg font-bold transition-all cursor-pointer ${
                    providerTab === 'supabase'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Supabase Cloud (Lưu cả chương)
                </button>
              </div>

              {providerTab === 'firebase' ? (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-zinc-400">
                    Tạo miễn phí Realtime Database tại <span className="text-amber-400">console.firebase.google.com</span> (chọn Test Mode), chỉ cần dán 1 link duy nhất vào đây:
                  </p>
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Firebase Realtime Database URL:</label>
                    <input
                      type="url"
                      value={config.url}
                      onChange={(e) => setConfig(prev => ({ ...prev, url: e.target.value }))}
                      placeholder="https://ten-du-an-default-rtdb.asia-southeast1.firebasedatabase.app"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-xs text-zinc-200 font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Supabase Project URL:</label>
                    <input
                      type="url"
                      value={config.url}
                      onChange={(e) => setConfig(prev => ({ ...prev, url: e.target.value }))}
                      placeholder="https://xxxxxxxx.supabase.co"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-xs text-zinc-200 font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Supabase Anon Public Key:</label>
                    <input
                      type="password"
                      value={config.anonKey}
                      onChange={(e) => setConfig(prev => ({ ...prev, anonKey: e.target.value }))}
                      placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-xs text-zinc-200 font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Tên định danh cá nhân (Dùng chung giữa Web & App):</label>
                <input
                  type="text"
                  value={config.userId}
                  onChange={(e) => setConfig(prev => ({ ...prev, userId: e.target.value }))}
                  placeholder="vd: nguyen_chill_2026"
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-xs text-zinc-200 font-mono focus:outline-none focus:border-amber-500"
                />
              </div>

              <button
                type="button"
                disabled={isTesting}
                onClick={handleSaveProviderConfig}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                {isTesting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Kiểm tra & Kích hoạt Tự Động Đồng Bộ
              </button>
            </div>
          )}

          {/* 3. Instant Position Handoff (Works 100% WITHOUT any Cloud account!) */}
          {activeStory && positionCode && (
            <div className="p-4 rounded-xl bg-zinc-800/40 border border-zinc-700/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Headphones className="w-4 h-4 text-amber-400" />
                  Chuyển Tiếp Nghe Tức Thì (Không cần Cloud)
                </h4>
                <span className="text-[11px] font-mono text-zinc-300">
                  Ch.{currentChapterNumber ?? activeStory.currentChapterNumber ?? 1} • Câu {(currentSentenceIndex ?? activeStory.currentSentenceIndex ?? 0) + 1}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Đang nghe dở <strong>"{activeStory.title}"</strong>? Chép mã này dán vào ô trên cùng ở máy kia để phát tiếp đúng câu đang nghe ngay lập tức:
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={positionCode}
                  className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-[11px] text-zinc-300 font-mono truncate"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(positionCode);
                    setCopiedPos(true);
                    setTimeout(() => setCopiedPos(false), 2000);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedPos ? <Check className="w-3.5 h-3.5" /> : <QrCode className="w-3.5 h-3.5" />}
                  {copiedPos ? 'Đã chép!' : 'Chép vị trí'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
