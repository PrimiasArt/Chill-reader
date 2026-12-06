import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Wrench,
  RefreshCw,
  Loader2,
  X,
  CheckCircle2,
  AlertTriangle,
  Globe,
  Download,
  Sparkles,
  Layers,
  Search
} from 'lucide-react';
import {
  storyIntegrityService,
  analyzeStoryIntegrity,
  formatChapterRanges,
  type StoryIntegrityReport
} from '../services/integrity/storyIntegrityService';
import { db } from '../services/db';
import type { CrawledStoryDetail } from '../services/crawler';
import type { Story, CrawlSearchResult } from '../types';

interface StoryIntegrityModalProps {
  isOpen: boolean;
  onClose: () => void;
  story?: Story | null;
  allStories?: Story[];
  onRepaired?: () => void;
}

export const StoryIntegrityModal: React.FC<StoryIntegrityModalProps> = ({
  isOpen,
  onClose,
  story: initialStory,
  allStories,
  onRepaired
}) => {
  const [selectedStory, setSelectedStory] = useState<Story | null>(initialStory || null);
  const [libraryReports, setLibraryReports] = useState<StoryIntegrityReport[]>([]);
  const [isScanningLibrary, setIsScanningLibrary] = useState(false);

  const [isChecking, setIsChecking] = useState(false);
  const [report, setReport] = useState<StoryIntegrityReport | null>(null);
  const [remoteDetail, setRemoteDetail] = useState<CrawledStoryDetail | null>(null);
  const [remoteError, setRemoteError] = useState<string | null>(null);

  // Alternative sources state
  const [altSources, setAltSources] = useState<CrawlSearchResult[]>([]);
  const [isSearchingAlt, setIsSearchingAlt] = useState(false);
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [customUrl, setCustomUrl] = useState('');

  // Repair progress state
  const [isRepairing, setIsRepairing] = useState(false);
  const [repairProgress, setRepairProgress] = useState<{ current: number; total: number; title: string } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSelectedStory(initialStory || null);
  }, [initialStory]);

  useEffect(() => {
    if (!isOpen) return;
    setStatusMessage(null);
    if (selectedStory) {
      runStoryCheck(selectedStory, true);
    } else if (allStories && allStories.length > 0) {
      runLibraryQuickScan(allStories);
    }
  }, [isOpen, selectedStory?.id]);

  const runLibraryQuickScan = async (storiesList: Story[]) => {
    setIsScanningLibrary(true);
    try {
      const reps: StoryIntegrityReport[] = [];
      for (const s of storiesList) {
        const chs = await db.getStoryChapters(s.id);
        reps.push(analyzeStoryIntegrity(s, chs, null));
      }
      // Sort stories needing attention first
      reps.sort((a, b) => {
        const issuesA = a.missingMiddleNumbers.length * 10 + a.corruptedChapterNumbers.length * 10 + a.missingEndNumbers.length;
        const issuesB = b.missingMiddleNumbers.length * 10 + b.corruptedChapterNumbers.length * 10 + b.missingEndNumbers.length;
        return issuesB - issuesA;
      });
      setLibraryReports(reps);
    } finally {
      setIsScanningLibrary(false);
    }
  };

  const runStoryCheck = async (targetStory: Story, checkRemote = true, overrideSourceUrl?: string) => {
    setIsChecking(true);
    setRemoteError(null);
    try {
      const res = await storyIntegrityService.checkIntegrity(targetStory, {
        checkRemote,
        customSourceUrl: overrideSourceUrl
      });
      setReport(res.report);
      setRemoteDetail(res.remoteDetail);
      if (res.remoteError) {
        setRemoteError(res.remoteError);
      }
      // If story has no sourceUrl yet and has missing/corrupted chapters, automatically look up sources
      if (!targetStory.sourceUrl && !overrideSourceUrl && !res.report.isHealthy) {
        handleSearchAltSources(targetStory.title);
      }
    } finally {
      setIsChecking(false);
    }
  };

  const handleSearchAltSources = async (title: string) => {
    setIsSearchingAlt(true);
    setShowSourcePicker(true);
    try {
      const results = await storyIntegrityService.findAlternativeSources(title);
      setAltSources(results);
    } finally {
      setIsSearchingAlt(false);
    }
  };

  const handleSwitchSource = async (url: string) => {
    if (!selectedStory || !url.trim()) return;
    setStatusMessage(null);
    await runStoryCheck(selectedStory, true, url.trim());
    setShowSourcePicker(false);
  };

  const handleRepairNumbers = async (numbers: number[], label: string) => {
    if (!selectedStory || numbers.length === 0) return;

    if (!remoteDetail) {
      setShowSourcePicker(true);
      if (altSources.length === 0) {
        handleSearchAltSources(selectedStory.title);
      }
      setStatusMessage({
        type: 'warning',
        text: 'Hãy chọn một nguồn truyện chuẩn bên dưới để hệ thống tải bù các chương còn thiếu.'
      });
      return;
    }

    setIsRepairing(true);
    setStatusMessage(null);
    setRepairProgress({ current: 0, total: numbers.length, title: `Chuẩn bị ${label}...` });

    try {
      const res = await storyIntegrityService.repairChapters(
        selectedStory,
        numbers,
        remoteDetail,
        (cur, tot, title) => {
          setRepairProgress({ current: cur, total: tot, title });
        }
      );

      // Refresh story & report
      const refreshedStory = (await db.stories.get(selectedStory.id)) || selectedStory;
      setSelectedStory(refreshedStory);
      const nextCheck = await storyIntegrityService.checkIntegrity(refreshedStory, {
        checkRemote: false
      });
      // Re-analyze with already loaded remoteDetail for instant UI refresh
      const chs = await db.getStoryChapters(refreshedStory.id);
      setReport(analyzeStoryIntegrity(refreshedStory, chs, remoteDetail || null));

      if (res.failedNumbers.length === 0) {
        setStatusMessage({
          type: 'success',
          text: `Đã vá thành công trọn vẹn ${res.repairedCount} chương! Truyện đã liền mạch.`
        });
      } else {
        setStatusMessage({
          type: 'warning',
          text: `Đã vá được ${res.repairedCount} chương. Còn ${res.failedNumbers.length} chương (${formatChapterRanges(res.failedNumbers, 6)}) không tồn tại trên nguồn hiện tại — bạn có thể bấm "Đổi nguồn chuẩn khác" để vá nốt!`
        });
      }

      if (nextCheck) {
        onRepaired?.();
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Lỗi khi vá chương truyện.'
      });
    } finally {
      setIsRepairing(false);
      setRepairProgress(null);
    }
  };

  const handleNormalizeMetadata = async () => {
    if (!selectedStory) return;
    setIsRepairing(true);
    try {
      const res = await storyIntegrityService.normalizeAndEnrichLocalStory(selectedStory, remoteDetail);
      const refreshed = (await db.stories.get(selectedStory.id)) || selectedStory;
      setSelectedStory(refreshed);
      const chs = await db.getStoryChapters(refreshed.id);
      setReport(analyzeStoryIntegrity(refreshed, chs, remoteDetail));
      setStatusMessage({
        type: 'success',
        text: `Đã chuẩn hóa dữ liệu! (Xóa ${res.removedDuplicates} bản ghi trùng, cập nhật ${res.enrichedTitles} tên chương đầy đủ)`
      });
      onRepaired?.();
    } finally {
      setIsRepairing(false);
    }
  };

  if (!isOpen) return null;

  const middleAndCorruptTargets = report
    ? Array.from(new Set([...report.missingMiddleNumbers, ...report.corruptedChapterNumbers])).sort((a, b) => a - b)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={() => {
        if (!isRepairing) onClose();
      }}
    >
      <div
        className="bg-zinc-900 border border-zinc-700/80 rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-zinc-100 truncate">
                {selectedStory ? 'Kiểm Tra & Vá Tính Toàn Vẹn Truyện' : 'Quét Toàn Vẹn Toàn Bộ Tủ Sách'}
              </h3>
              <p className="text-[11px] text-zinc-400 truncate">
                {selectedStory
                  ? selectedStory.title
                  : 'Phát hiện thiếu chương giữa, chương rỗng & thiếu chương cuối'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {selectedStory && allStories && allStories.length > 1 && (
              <button
                type="button"
                disabled={isRepairing}
                onClick={() => {
                  setSelectedStory(null);
                  setReport(null);
                  runLibraryQuickScan(allStories);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300 font-medium cursor-pointer"
              >
                Tất cả truyện
              </button>
            )}
            <button
              type="button"
              disabled={isRepairing}
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4 custom-scrollbar">
          {!selectedStory ? (
            /* Global Library Scan Mode */
            isScanningLibrary ? (
              <div className="py-12 text-center space-y-2">
                <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
                <p className="text-xs text-zinc-400">Đang kiểm tra cấu trúc chương của toàn bộ tủ sách...</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {libraryReports.map((rep) => {
                  const st = allStories?.find(s => s.id === rep.storyId);
                  if (!st) return null;
                  const midIssues = rep.missingMiddleNumbers.length + rep.corruptedChapterNumbers.length;
                  return (
                    <div
                      key={rep.storyId}
                      onClick={() => setSelectedStory(st)}
                      className="p-3.5 rounded-xl bg-zinc-800/60 hover:bg-zinc-800 border border-zinc-700/60 hover:border-amber-500/40 flex items-center justify-between gap-3 cursor-pointer transition-all"
                    >
                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs font-bold text-zinc-100 truncate">{rep.storyTitle}</h4>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px]">
                          <span className="text-zinc-400">
                            Có {rep.localChapterCount}/{Math.max(rep.maxLocalChapter, st.totalChapters || 0)} chương
                          </span>
                          {midIssues > 0 ? (
                            <span className="text-amber-400 font-semibold">
                              • Khuyết/lỗi {midIssues} chương giữa
                            </span>
                          ) : rep.missingEndNumbers.length > 0 ? (
                            <span className="text-sky-400 font-medium">
                              • Chưa tải {rep.missingEndNumbers.length} chương cuối
                            </span>
                          ) : (
                            <span className="text-emerald-400 font-medium">• Đầy đủ liền mạch</span>
                          )}
                        </div>
                      </div>
                      <span className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] font-semibold text-amber-300 shrink-0">
                        Kiểm tra & Vá
                      </span>
                    </div>
                  );
                })}
              </div>
            )
          ) : isChecking ? (
            <div className="py-12 text-center space-y-2.5">
              <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
              <p className="text-xs text-zinc-300 font-medium">
                Đang rà soát từng chương trong máy & đối chiếu mục lục nguồn online...
              </p>
            </div>
          ) : report ? (
            <>
              {/* Summary Score Banner */}
              <div
                className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                  report.isHealthy
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : middleAndCorruptTargets.length > 0
                    ? 'bg-amber-500/10 border-amber-500/35'
                    : 'bg-sky-500/10 border-sky-500/30'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {report.isHealthy ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    ) : (
                      <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
                    )}
                    <span className="font-bold text-sm">
                      {report.isHealthy
                        ? 'Truyện Toàn Vẹn 100% — Liền Mạch Không Sót Chương!'
                        : middleAndCorruptTargets.length > 0
                        ? `Phát hiện ${middleAndCorruptTargets.length} chương khuyết/lỗi ở giữa cần vá`
                        : `Còn ${report.missingEndNumbers.length} chương mới ở cuối chưa tải`}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-300">
                    Trong máy: <strong>{report.localChapterCount}</strong> chương hợp lệ (Chương cao nhất: #{report.maxLocalChapter})
                    {report.remoteTotalChapters !== null && (
                      <> • Nguồn {report.remoteSourceName || 'Online'}: <strong>{report.remoteTotalChapters}</strong> chương</>
                    )}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-xl font-black font-mono text-amber-400">
                    {report.healthScorePercent}%
                  </span>
                  <span className="block text-[10px] text-zinc-400 uppercase">Độ đầy đủ</span>
                </div>
              </div>

              {/* Status / Feedback Toast */}
              {statusMessage && (
                <div
                  className={`p-3.5 rounded-xl border text-xs flex items-start gap-2 ${
                    statusMessage.type === 'success'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : statusMessage.type === 'warning'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                      : 'bg-red-500/10 border-red-500/30 text-red-300'
                  }`}
                >
                  <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{statusMessage.text}</span>
                </div>
              )}

              {/* Remote Source Bar + Switch Source */}
              <div className="p-3.5 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-zinc-300 flex items-center gap-1.5 min-w-0">
                    <Globe className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="truncate">
                      Nguồn đối chiếu:{' '}
                      <strong className="text-amber-300">
                        {remoteDetail?.sourceName || (selectedStory.sourceUrl ? 'Link đã lưu' : 'Chưa gắn link nguồn')}
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {selectedStory.sourceUrl && (
                      <button
                        type="button"
                        disabled={isRepairing || isChecking}
                        onClick={() => runStoryCheck(selectedStory, true, report.remoteSourceUrl)}
                        className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300 flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Quét lại
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isRepairing}
                      onClick={() => {
                        if (!showSourcePicker && altSources.length === 0) {
                          handleSearchAltSources(selectedStory.title);
                        } else {
                          setShowSourcePicker(!showSourcePicker);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-[11px] text-amber-300 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Search className="w-3 h-3" />
                      {showSourcePicker ? 'Ẩn nguồn khác' : 'Đổi nguồn chuẩn khác'}
                    </button>
                  </div>
                </div>

                {remoteError && (
                  <p className="text-[11px] text-red-400">
                    ⚠️ Nguồn cũ đang lỗi ({remoteError}). Hãy bấm "Đổi nguồn chuẩn khác" để chọn nguồn mới!
                  </p>
                )}

                {/* Alternative Multi-Source Selector */}
                {showSourcePicker && (
                  <div className="pt-2 border-t border-zinc-800 space-y-2.5">
                    <p className="text-[11px] text-zinc-400">
                      Chọn nguồn chuẩn khác cho <strong>"{selectedStory.title}"</strong> để đối chiếu hoặc vá các chương nguồn cũ bị thiếu:
                    </p>

                    {isSearchingAlt ? (
                      <div className="py-4 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                        <span>Đang tìm trên TruyenFull, Truyện Hoàn, Mê Truyện Chữ, WeTruyen...</span>
                      </div>
                    ) : altSources.length > 0 ? (
                      <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                        {altSources.slice(0, 10).map((src) => (
                          <button
                            key={src.id}
                            type="button"
                            onClick={() => handleSwitchSource(src.sourceUrl)}
                            className="w-full p-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-amber-500/40 text-left flex items-center justify-between gap-2 transition-all cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">
                                  {src.sourceName}
                                </span>
                                <span className="text-xs font-semibold text-zinc-100 truncate">{src.title}</span>
                              </div>
                              <p className="text-[10px] text-zinc-400 mt-0.5 truncate">
                                {src.author} {src.latestChapter ? `• ${src.latestChapter}` : ''}
                              </p>
                            </div>
                            <span className="text-[11px] font-bold text-amber-400 shrink-0">Chọn nguồn</span>
                          </button>
                        ))}
                      </div>
                    ) : null}

                    {/* Custom URL Input */}
                    <div className="flex gap-2 pt-1">
                      <input
                        type="url"
                        value={customUrl}
                        onChange={(e) => setCustomUrl(e.target.value)}
                        placeholder="Hoặc dán trực tiếp link truyện (TruyenFull, Truyện Hoàn, Mê Truyện Chữ...)"
                        className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        disabled={!customUrl.trim()}
                        onClick={() => handleSwitchSource(customUrl)}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-bold text-xs cursor-pointer"
                      >
                        Dùng link
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Detailed Diagnostic Cards */}
              <div className="space-y-3">
                {/* 1. Missing Middle & Corrupted Chapters */}
                <div className="p-4 rounded-xl bg-zinc-800/50 border border-zinc-700/70 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
                      <AlertTriangle className={`w-4 h-4 ${middleAndCorruptTargets.length > 0 ? 'text-amber-400' : 'text-emerald-400'}`} />
                      Kiểm tra khuyết chương ở giữa & chương lỗi rỗng
                    </h4>
                    <span className={`text-xs font-bold ${middleAndCorruptTargets.length > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                      {middleAndCorruptTargets.length === 0 ? '0 lỗi (Hoàn hảo)' : `${middleAndCorruptTargets.length} chương cần vá`}
                    </span>
                  </div>

                  {report.missingMiddleNumbers.length > 0 && (
                    <p className="text-xs text-zinc-300">
                      • <strong>Thiếu chương giữa ({report.missingMiddleNumbers.length}):</strong>{' '}
                      <span className="font-mono text-amber-300">{formatChapterRanges(report.missingMiddleNumbers)}</span>
                    </p>
                  )}

                  {report.corruptedChapterNumbers.length > 0 && (
                    <p className="text-xs text-zinc-300">
                      • <strong>Chương rỗng / lỗi nội dung ({report.corruptedChapterNumbers.length}):</strong>{' '}
                      <span className="font-mono text-red-300">{formatChapterRanges(report.corruptedChapterNumbers)}</span>
                    </p>
                  )}

                  {middleAndCorruptTargets.length > 0 && (
                    <button
                      type="button"
                      disabled={isRepairing}
                      onClick={() => handleRepairNumbers(middleAndCorruptTargets, 'vá chương thiếu ở giữa')}
                      className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-amber-500/20 cursor-pointer"
                    >
                      <Wrench className="w-4 h-4" />
                      Vá ngay {middleAndCorruptTargets.length} chương khuyết & lỗi ở giữa
                    </button>
                  )}
                </div>

                {/* 2. Missing Tail / New Chapters */}
                <div className="p-4 rounded-xl bg-zinc-800/50 border border-zinc-700/70 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-sky-400" />
                      Kiểm tra chương cuối / chương mới phát hành
                    </h4>
                    <span className={`text-xs font-bold ${report.missingEndNumbers.length > 0 ? 'text-sky-400' : 'text-emerald-400'}`}>
                      {report.missingEndNumbers.length === 0
                        ? 'Đã tới chương cuối'
                        : `Còn ${report.missingEndNumbers.length} chương cuối`}
                    </span>
                  </div>

                  {report.missingEndNumbers.length > 0 && (
                    <>
                      <p className="text-xs text-zinc-300">
                        Khoảng chưa tải: <span className="font-mono text-sky-300">{formatChapterRanges(report.missingEndNumbers)}</span>
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {report.missingEndNumbers.length > 50 && (
                          <button
                            type="button"
                            disabled={isRepairing}
                            onClick={() => handleRepairNumbers(report.missingEndNumbers.slice(0, 50), 'tải 50 chương tiếp')}
                            className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-sky-400" />
                            Tải +50 chương tiếp
                          </button>
                        )}
                        {report.missingEndNumbers.length > 200 && (
                          <button
                            type="button"
                            disabled={isRepairing}
                            onClick={() => handleRepairNumbers(report.missingEndNumbers.slice(0, 200), 'tải 200 chương tiếp')}
                            className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-sky-400" />
                            Tải +200 chương tiếp
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isRepairing}
                          onClick={() => handleRepairNumbers(report.missingEndNumbers, 'tải toàn bộ chương cuối')}
                          className="flex-1 py-2 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Tải đủ {report.missingEndNumbers.length} chương cuối
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* 3. Duplicate IDs or Missing Chapter Subtitles */}
                {(report.duplicateRecordIds.length > 0 || report.enrichableTitleCount > 0) && (
                  <div className="p-4 rounded-xl bg-zinc-800/50 border border-zinc-700/70 space-y-2.5">
                    <h4 className="text-xs font-bold text-zinc-100">
                      Tối ưu cấu trúc & Bổ sung tên chương
                    </h4>
                    <p className="text-xs text-zinc-400">
                      {report.duplicateRecordIds.length > 0 && `Phát hiện ${report.duplicateRecordIds.length} bản ghi chương trùng lặp. `}
                      {report.enrichableTitleCount > 0 && `Có thể bổ sung tên chương đầy đủ cho ${report.enrichableTitleCount} chương từ nguồn online.`}
                    </p>
                    <button
                      type="button"
                      disabled={isRepairing}
                      onClick={handleNormalizeMetadata}
                      className="px-4 py-2 rounded-xl bg-zinc-700 hover:bg-zinc-600 text-xs font-semibold text-zinc-100 cursor-pointer"
                    >
                      Dọn trùng & Cập nhật tên chương ngay
                    </button>
                  </div>
                )}
              </div>

              {/* Real-time Repair Progress Bar */}
              {isRepairing && repairProgress && (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-2">
                  <div className="flex justify-between text-xs font-semibold text-amber-300">
                    <span className="truncate pr-2">{repairProgress.title}</span>
                    <span className="shrink-0 font-mono">{repairProgress.current} / {repairProgress.total}</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-300"
                      style={{ width: `${Math.round((repairProgress.current / Math.max(1, repairProgress.total)) * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
