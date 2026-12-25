package com.chillreader.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileWriter;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Enumeration;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static volatile MainActivity sInstance = null;
    private static volatile boolean sIsWebPlaying = false;

    private final AndroidMediaBridge mediaBridge = new AndroidMediaBridge();
    private boolean isBridgeAttached = false;

    private TextToSpeech sampleTts;
    private boolean isSampleTtsReady = false;
    private long lastBackPressTime = 0;
    private final AtomicBoolean isUpdateDownloading = new AtomicBoolean(false);

    public static MainActivity getInstance() {
        return sInstance;
    }

    public static void sendCommand(String js) {
        MainActivity act = sInstance;
        if (act != null) {
            act.sendWebViewCommand(js);
        }
    }

    /**
     * CRITICAL FIX: Attach JavascriptInterface BEFORE super.load() calls webView.loadUrl()!
     * Per Android WebView specification, addJavascriptInterface only injects into JS contexts
     * on the NEXT loadUrl(). Attaching after super.onCreate() caused window.AndroidMedia to be
     * undefined in React SPA, forcing fallback to WebView speechSynthesis which dies on screen-off!
     */
    @Override
    protected void load() {
        try {
            WebView preLoadWebView = findViewById(com.getcapacitor.android.R.id.webview);
            if (preLoadWebView != null) {
                configureAndAttachWebView(preLoadWebView);
            }
        } catch (Throwable t) {
            t.printStackTrace();
        }
        super.load();
        setupWebViewBridge();
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        sInstance = this;
        super.onCreate(savedInstanceState);

        final Thread.UncaughtExceptionHandler defaultHandler = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, throwable) -> {
            try {
                android.util.Log.e("ChillReaderCrash", "Uncaught exception on thread: " + thread.getName(), throwable);
                File crashFile = new File(getCacheDir(), "chillreader_crash.log");
                FileWriter writer = new FileWriter(crashFile, true);
                writer.write("--- MAIN CRASH at " + new java.util.Date() + " on " + thread.getName() + " ---\n");
                StringWriter sw = new StringWriter();
                PrintWriter pw = new PrintWriter(sw);
                throwable.printStackTrace(pw);
                writer.write(sw.toString() + "\n\n");
                writer.close();
            } catch (Throwable ignored) {}
            if (defaultHandler != null) {
                defaultHandler.uncaughtException(thread, throwable);
            }
        });

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 101);
            }
        }
        initSampleTts();
        setupWebViewBridge();
    }

    @Override
    public void onStart() {
        super.onStart();
        sInstance = this;
        setupWebViewBridge();
    }

    @Override
    public void onResume() {
        super.onResume();
        sInstance = this;
        try {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                webView.onResume();
                webView.resumeTimers();
            }
            // Immediately sync UI & DB with whatever chapter/sentence MediaPlaybackService reached while screen was off
            sendWebViewCommand("window.ttsEngine && window.ttsEngine.syncNativePlaybackIndex && window.ttsEngine.syncNativePlaybackIndex()");
        } catch (Throwable ignored) {}
    }

    @Override
    public void onPause() {
        super.onPause();
        keepWebViewAliveIfPlaying();
        new Handler(Looper.getMainLooper()).postDelayed(this::keepWebViewAliveIfPlaying, 150);
    }

    @Override
    public void onStop() {
        super.onStop();
        keepWebViewAliveIfPlaying();
    }

    private void keepWebViewAliveIfPlaying() {
        try {
            if (MediaPlaybackService.isPlaying() || MediaPlaybackService.isPlaybackActive() || sIsWebPlaying) {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null) {
                    webView.onResume();
                    webView.resumeTimers();
                }
            }
        } catch (Throwable t) {
            t.printStackTrace();
        }
    }

    private void configureAndAttachWebView(WebView webView) {
        if (webView == null) return;
        try {
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            if (!isBridgeAttached) {
                webView.addJavascriptInterface(mediaBridge, "AndroidMedia");
                isBridgeAttached = true;
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private void setupWebViewBridge() {
        try {
            WebView webView = getBridge() != null ? getBridge().getWebView() : findViewById(com.getcapacitor.android.R.id.webview);
            if (webView != null) {
                configureAndAttachWebView(webView);
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    public void sendWebViewCommand(String js) {
        runOnUiThread(() -> {
            try {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null) {
                    webView.evaluateJavascript(js, null);
                }
            } catch (Exception e) {
                e.printStackTrace();
            }
        });
    }

    private void initSampleTts() {
        try {
            String bestEngine = MediaPlaybackService.findBestTtsEngine(getApplicationContext());
            TextToSpeech.OnInitListener initListener = status -> {
                if (status == TextToSpeech.SUCCESS) {
                    try {
                        int result = sampleTts.setLanguage(new Locale("vi", "VN"));
                        if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                            sampleTts.setLanguage(new Locale("vi"));
                        }
                    } catch (Exception ignored) {}
                    isSampleTtsReady = true;

                    sampleTts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {
                            sendWebViewCommand("window.ttsEngine && window.ttsEngine.onNativeUtteranceStart && window.ttsEngine.onNativeUtteranceStart('" + utteranceId + "')");
                        }

                        @Override
                        public void onDone(String utteranceId) {
                            sendWebViewCommand("window.ttsEngine && window.ttsEngine.onNativeUtteranceDone && window.ttsEngine.onNativeUtteranceDone('" + utteranceId + "')");
                        }

                        @Override
                        public void onError(String utteranceId) {
                            sendWebViewCommand("window.ttsEngine && window.ttsEngine.onNativeUtteranceError && window.ttsEngine.onNativeUtteranceError('" + utteranceId + "')");
                        }
                    });
                } else {
                    isSampleTtsReady = false;
                }
            };

            if (bestEngine != null) {
                sampleTts = new TextToSpeech(getApplicationContext(), initListener, bestEngine);
            } else {
                sampleTts = new TextToSpeech(getApplicationContext(), initListener);
            }
        } catch (Exception e) {
            e.printStackTrace();
            isSampleTtsReady = false;
        }
    }

    private class AndroidMediaBridge {
        @JavascriptInterface
        public boolean isNativeTtsReady() {
            try {
                MediaPlaybackService svc = MediaPlaybackService.getInstance();
                if (svc != null && svc.isNativeTtsReady()) return true;
                return isSampleTtsReady && sampleTts != null;
            } catch (Throwable t) {
                return false;
            }
        }

        @JavascriptInterface
        public String getNativeVoicesJson() {
            try {
                MediaPlaybackService svc = MediaPlaybackService.getInstance();
                TextToSpeech tts = (svc != null && svc.getNativeTtsInstance() != null)
                    ? svc.getNativeTtsInstance()
                    : sampleTts;
                if (tts != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    Set<Voice> voices = tts.getVoices();
                    if (voices != null && !voices.isEmpty()) {
                        JSONArray array = new JSONArray();
                        for (Voice v : voices) {
                            if (v == null || v.getLocale() == null) continue;
                            String lang = v.getLocale().getLanguage();
                            String langTag = v.getLocale().toLanguageTag();
                            if ("vi".equalsIgnoreCase(lang) || (langTag != null && langTag.toLowerCase().startsWith("vi"))) {
                                JSONObject obj = new JSONObject();
                                obj.put("id", "native:" + v.getName());
                                obj.put("name", v.getName());
                                obj.put("lang", langTag != null ? langTag : "vi-VN");
                                obj.put("requiresNetwork", v.isNetworkConnectionRequired());
                                obj.put("quality", v.getQuality());
                                array.put(obj);
                            }
                        }
                        return array.toString();
                    }
                }
            } catch (Throwable t) {
                t.printStackTrace();
            }
            return "[]";
        }

        @JavascriptInterface
        public String checkVietnameseTtsStatus() {
            JSONObject result = new JSONObject();
            try {
                MediaPlaybackService svc = MediaPlaybackService.getInstance();
                TextToSpeech tts = (svc != null && svc.getNativeTtsInstance() != null)
                    ? svc.getNativeTtsInstance()
                    : sampleTts;
                String currentEngine = "";
                if (tts != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.ICE_CREAM_SANDWICH_MR1) {
                    currentEngine = tts.getDefaultEngine();
                }
                result.put("engine", currentEngine != null ? currentEngine : "");

                if (tts != null && (isSampleTtsReady || (svc != null && svc.isNativeTtsReady()))) {
                    boolean hasOfflineVoice = false;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        try {
                            Set<Voice> voices = tts.getVoices();
                            if (voices != null) {
                                for (Voice v : voices) {
                                    if (v != null && v.getLocale() != null) {
                                        String lang = v.getLocale().getLanguage();
                                        if ("vi".equalsIgnoreCase(lang) && !v.isNetworkConnectionRequired()) {
                                            hasOfflineVoice = true;
                                        }
                                    }
                                }
                            }
                        } catch (Throwable ignored) {}
                    }

                    int status = tts.isLanguageAvailable(new Locale("vi", "VN"));
                    if (status < 0 && status != TextToSpeech.LANG_MISSING_DATA) {
                        result.put("status", "not_supported");
                        result.put("hasOfflineVoice", false);
                    } else if (hasOfflineVoice) {
                        result.put("status", "available");
                        result.put("hasOfflineVoice", true);
                    } else {
                        result.put("status", "missing_offline_data");
                        result.put("hasOfflineVoice", false);
                    }
                } else {
                    result.put("status", "not_ready");
                    result.put("hasOfflineVoice", false);
                }
            } catch (Throwable t) {
                try { result.put("status", "error"); } catch (Throwable ignored) {}
            }
            return result.toString();
        }

        @JavascriptInterface
        public void openTtsSettings() {
            try {
                Intent intent = new Intent("com.android.settings.TTS_SETTINGS");
                intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Throwable t1) {
                try {
                    Intent intent = new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA);
                    intent.setPackage("com.google.android.tts");
                    intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Throwable t2) {
                    try {
                        Intent intent = new Intent(Settings.ACTION_SETTINGS);
                        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    } catch (Throwable ignored) {}
                }
            }
        }

        @JavascriptInterface
        public void speakNative(String text, float rate, float pitch, String utteranceId) {
            try {
                if (sampleTts == null || !isSampleTtsReady) return;
                runOnUiThread(() -> {
                    try {
                        sampleTts.setSpeechRate(rate);
                        sampleTts.setPitch(pitch);
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            sampleTts.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId);
                        }
                    } catch (Throwable e) {
                        e.printStackTrace();
                    }
                });
            } catch (Throwable t) {
                t.printStackTrace();
            }
        }

        @JavascriptInterface
        public void stopNative() {
            try {
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                if (service != null) {
                    service.stopNativeTts();
                }
                if (sampleTts != null) {
                    runOnUiThread(() -> {
                        try {
                            sampleTts.stop();
                        } catch (Throwable ignored) {}
                    });
                }
            } catch (Throwable t) {
                t.printStackTrace();
            }
        }

        @JavascriptInterface
        public void updateMedia(String chapterTitle, String bookTitle, String author, boolean isPlaying) {
            updateMedia(chapterTitle, bookTitle, author, isPlaying, "", 0, 0);
        }

        @JavascriptInterface
        public void updateMedia(String chapterTitle, String bookTitle, String author, boolean isPlaying, String coverUrl) {
            updateMedia(chapterTitle, bookTitle, author, isPlaying, coverUrl, 0, 0);
        }

        @JavascriptInterface
        public void updateMedia(
            String chapterTitle,
            String bookTitle,
            String author,
            boolean isPlaying,
            String coverUrl,
            int currentSentence,
            int totalSentences
        ) {
            try {
                sIsWebPlaying = isPlaying;
                MediaPlaybackService.startOrUpdate(
                    MainActivity.this,
                    chapterTitle,
                    bookTitle,
                    author,
                    isPlaying,
                    coverUrl,
                    currentSentence,
                    totalSentences
                );
            } catch (Throwable t) {
                t.printStackTrace();
            }
        }

        @JavascriptInterface
        public void clearMedia() {
            try {
                sIsWebPlaying = false;
                MediaPlaybackService.stop(MainActivity.this);
            } catch (Throwable t) {
                t.printStackTrace();
            }
        }

        @JavascriptInterface
        public void startNativeChapterPlayback(
            String chapterTitle,
            String bookTitle,
            String author,
            String coverUrl,
            String sentencesJson,
            int startIndex,
            float rate,
            float pitch
        ) {
            startNativeChapterPlayback(chapterTitle, bookTitle, author, coverUrl, sentencesJson, startIndex, rate, pitch, "");
        }

        @JavascriptInterface
        public void startNativeChapterPlayback(
            String chapterTitle,
            String bookTitle,
            String author,
            String coverUrl,
            String sentencesJson,
            int startIndex,
            float rate,
            float pitch,
            String voiceURI
        ) {
            startNativeChapterPlaybackFull(
                "",
                0,
                chapterTitle,
                bookTitle,
                author,
                coverUrl,
                sentencesJson,
                startIndex,
                rate,
                pitch,
                voiceURI,
                true
            );
        }

        @JavascriptInterface
        public void startNativeChapterPlaybackFull(
            String storyId,
            int chapterNumber,
            String chapterTitle,
            String bookTitle,
            String author,
            String coverUrl,
            String sentencesJson,
            int startIndex,
            float rate,
            float pitch,
            String voiceURI,
            boolean autoNextChapter
        ) {
            try {
                runOnUiThread(() -> {
                    MediaPlaybackService.startNativeQueueFull(
                        MainActivity.this,
                        storyId,
                        chapterNumber,
                        chapterTitle,
                        bookTitle,
                        author,
                        coverUrl,
                        sentencesJson,
                        startIndex,
                        rate,
                        pitch,
                        voiceURI,
                        autoNextChapter
                    );
                });
            } catch (Throwable t) {
                t.printStackTrace();
            }
        }

        @JavascriptInterface
        public void setUpcomingChaptersQueue(String queueJson) {
            try {
                MediaPlaybackService.saveUpcomingQueueToDisk(MainActivity.this, queueJson);
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                if (service != null) {
                    service.setUpcomingChaptersJson(queueJson);
                }
            } catch (Throwable t) {
                t.printStackTrace();
            }
        }

        @JavascriptInterface
        public void setAutoNextChapter(boolean autoNext) {
            try {
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                if (service != null) {
                    service.setAutoNextChapter(autoNext);
                }
            } catch (Throwable t) {
                t.printStackTrace();
            }
        }

        @JavascriptInterface
        public String getNativePlaybackStateJson() {
            try {
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                if (service != null && service.isNativeTtsMode()) {
                    JSONObject obj = new JSONObject();
                    obj.put("active", true);
                    obj.put("isPlaying", MediaPlaybackService.isPlaying());
                    obj.put("storyId", service.getCurrentStoryId());
                    obj.put("chapterNumber", service.getCurrentChapterNumber());
                    obj.put("chapterTitle", service.getCurrentChapterTitle());
                    obj.put("sentenceIndex", service.getNativeSentenceIndex());
                    obj.put("updatedAt", System.currentTimeMillis());
                    return obj.toString();
                }

                // Fallback to persisted SharedPreferences if service stopped after overnight session
                SharedPreferences prefs = getSharedPreferences(MediaPlaybackService.PREFS_NAME, Context.MODE_PRIVATE);
                String savedStoryId = prefs.getString("saved_story_id", "");
                int savedChNum = prefs.getInt("saved_chapter_number", 0);
                int savedSentIdx = prefs.getInt("saved_sentence_index", 0);
                long savedAt = prefs.getLong("saved_updated_at", 0L);
                if (savedStoryId != null && !savedStoryId.isEmpty() && savedChNum > 0) {
                    JSONObject obj = new JSONObject();
                    obj.put("active", false);
                    obj.put("isPlaying", false);
                    obj.put("storyId", savedStoryId);
                    obj.put("chapterNumber", savedChNum);
                    obj.put("sentenceIndex", savedSentIdx);
                    obj.put("updatedAt", savedAt);
                    return obj.toString();
                }
            } catch (Throwable t) {
                t.printStackTrace();
            }
            return "{}";
        }

        @JavascriptInterface
        public void pauseNative() {
            try {
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                if (service != null) {
                    service.pauseNativeTts();
                }
            } catch (Throwable t) {
                t.printStackTrace();
            }
        }

        @JavascriptInterface
        public void resumeNative() {
            try {
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                if (service != null) {
                    service.resumeNativeTts();
                }
            } catch (Throwable t) {
                t.printStackTrace();
            }
        }

        @JavascriptInterface
        public void jumpNativeSentence(int index) {
            try {
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                if (service != null) {
                    service.jumpToNativeSentence(index);
                }
            } catch (Throwable t) {
                t.printStackTrace();
            }
        }

        @JavascriptInterface
        public int getNativePlaybackIndex() {
            try {
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                if (service != null && service.isNativeTtsMode()) {
                    return service.getNativeSentenceIndex();
                }
            } catch (Throwable t) {
                t.printStackTrace();
            }
            return -1;
        }

        @JavascriptInterface
        public void setPlayAlongOtherApps(boolean enable) {
            try {
                MediaPlaybackService.setPlayAlong(MainActivity.this, enable);
            } catch (Throwable t) {
                t.printStackTrace();
            }
        }

        @JavascriptInterface
        public boolean isPlayAlongOtherApps() {
            try {
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                if (service != null) {
                    return service.isPlayAlongOtherApps();
                }
                SharedPreferences prefs = getSharedPreferences(MediaPlaybackService.PREFS_NAME, Context.MODE_PRIVATE);
                return prefs.getBoolean(MediaPlaybackService.PREF_PLAY_ALONG, true);
            } catch (Throwable t) {
                return true;
            }
        }

        private String md5(String s) {
            try {
                MessageDigest digest = MessageDigest.getInstance("MD5");
                digest.update(s.getBytes("UTF-8"));
                byte[] hash = digest.digest();
                StringBuilder hex = new StringBuilder();
                for (byte b : hash) {
                    String h = Integer.toHexString(0xFF & b);
                    while (h.length() < 2) h = "0" + h;
                    hex.append(h);
                }
                return hex.toString();
            } catch (Throwable t) {
                return String.valueOf(Math.abs(s.hashCode()));
            }
        }

        private void writeFileBytes(File file, byte[] data) {
            try (FileOutputStream fos = new FileOutputStream(file)) {
                fos.write(data);
                fos.flush();
            } catch (Throwable ignored) {}
        }

        @JavascriptInterface
        public boolean saveCachedSentenceAudio(String voice, float rate, float pitch, String text, String base64Data) {
            try {
                if (base64Data == null || base64Data.isEmpty() || text == null || text.trim().isEmpty()) {
                    return false;
                }
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                File cacheDir = (service != null) ? new File(service.getCacheDir(), "tts_cache") : new File(getCacheDir(), "tts_cache");
                if (!cacheDir.exists()) {
                    cacheDir.mkdirs();
                }
                byte[] audioBytes = Base64.decode(base64Data, Base64.DEFAULT);
                if (audioBytes == null || audioBytes.length <= 512) {
                    return false;
                }

                String cleanVoice = (voice != null && !voice.isEmpty()) ? voice : "edge:vi-VN-NamMinhNeural";
                String trimmed = text.trim();

                writeFileBytes(new File(cacheDir, "sent_" + md5(cleanVoice + "_" + rate + "_" + pitch + "_" + text) + ".mp3"), audioBytes);
                writeFileBytes(new File(cacheDir, "sent_" + md5(cleanVoice + "_1.0_1.0_" + text) + ".mp3"), audioBytes);
                writeFileBytes(new File(cacheDir, "sent_txt_" + md5(trimmed) + ".mp3"), audioBytes);
                return true;
            } catch (Throwable t) {
                t.printStackTrace();
            }
            return false;
        }

        @JavascriptInterface
        public boolean isSentenceAudioCached(String voice, float rate, float pitch, String text) {
            try {
                if (text == null || text.trim().isEmpty()) return false;
                MediaPlaybackService service = MediaPlaybackService.getInstance();
                File cacheDir = (service != null) ? new File(service.getCacheDir(), "tts_cache") : new File(getCacheDir(), "tts_cache");
                if (!cacheDir.exists()) return false;

                String cleanVoice = (voice != null && !voice.isEmpty()) ? voice : "edge:vi-VN-NamMinhNeural";
                File f1 = new File(cacheDir, "sent_" + md5(cleanVoice + "_" + rate + "_" + pitch + "_" + text) + ".mp3");
                if (f1.exists() && f1.length() > 512) return true;

                File f2 = new File(cacheDir, "sent_" + md5(cleanVoice + "_1.0_1.0_" + text) + ".mp3");
                if (f2.exists() && f2.length() > 512) return true;

                File f3 = new File(cacheDir, "sent_txt_" + md5(text.trim()) + ".mp3");
                if (f3.exists() && f3.length() > 512) return true;
            } catch (Throwable t) {
                t.printStackTrace();
            }
            return false;
        }

        @JavascriptInterface
        public void setKeepScreenOn(boolean keepOn) {
            runOnUiThread(() -> {
                try {
                    if (keepOn) {
                        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } else {
                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                } catch (Throwable t) {
                    t.printStackTrace();
                }
            });
        }

        @JavascriptInterface
        public boolean isBatteryOptimizationIgnored() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                    if (pm != null) {
                        return pm.isIgnoringBatteryOptimizations(getPackageName());
                    }
                } catch (Exception ignored) {}
            }
            return true;
        }

        @JavascriptInterface
        public void requestBatteryOptimizationExemption() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                    if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                        Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                        intent.setData(Uri.parse("package:" + getPackageName()));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                        return;
                    }
                } catch (Exception e) {
                    try {
                        Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    } catch (Exception ignored) {}
                }
            }
        }

        @JavascriptInterface
        public void openAppBatterySettings() {
            try {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception e) {
                try {
                    Intent intent = new Intent(Settings.ACTION_SETTINGS);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception ignored) {}
            }
        }

        @JavascriptInterface
        public String getAppVersionInfo() {
            try {
                PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                long vCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? pInfo.getLongVersionCode()
                    : (long) pInfo.versionCode;
                return "{\"versionCode\":" + vCode + ",\"versionName\":\"" + pInfo.versionName + "\"}";
            } catch (Exception e) {
                return "{\"versionCode\":100,\"versionName\":\"1.0.0\"}";
            }
        }

        @JavascriptInterface
        public boolean canInstallApk() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                return getPackageManager().canRequestPackageInstalls();
            }
            return true;
        }

        @JavascriptInterface
        public void openInstallPermissionSettings() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception e) {
                    try {
                        Intent intent = new Intent(Settings.ACTION_SECURITY_SETTINGS);
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    } catch (Exception ignored) {}
                }
            }
        }

        @JavascriptInterface
        public void downloadAndInstallApk(final String downloadUrl) {
            // Only one download at a time; the running one keeps reporting progress
            if (!isUpdateDownloading.compareAndSet(false, true)) return;
            new Thread(() -> {
                File partialFile = null;
                InputStream input = null;
                FileOutputStream output = null;
                HttpURLConnection connection = null;
                try {
                    sendWebViewCommand("window.appUpdater && window.appUpdater.onDownloadProgress && window.appUpdater.onDownloadProgress(0, 100, 0)");

                    URL url = new URL(downloadUrl);
                    connection = (HttpURLConnection) url.openConnection();
                    connection.setInstanceFollowRedirects(true);
                    connection.setConnectTimeout(15000);
                    connection.setReadTimeout(30000);
                    connection.connect();

                    int responseCode = connection.getResponseCode();
                    if (responseCode == HttpURLConnection.HTTP_MOVED_TEMP ||
                        responseCode == HttpURLConnection.HTTP_MOVED_PERM ||
                        responseCode == HttpURLConnection.HTTP_SEE_OTHER) {
                        String newUrl = connection.getHeaderField("Location");
                        connection.disconnect();
                        url = new URL(newUrl);
                        connection = (HttpURLConnection) url.openConnection();
                        connection.setInstanceFollowRedirects(true);
                        connection.setConnectTimeout(15000);
                        connection.setReadTimeout(30000);
                        connection.connect();
                    }

                    responseCode = connection.getResponseCode();
                    if (responseCode == HttpURLConnection.HTTP_NOT_FOUND) {
                        throw new IOException("Bản cập nhật đang được chuẩn bị, vui lòng thử lại sau vài phút.");
                    }
                    if (responseCode != HttpURLConnection.HTTP_OK) {
                        throw new IOException("Máy chủ tải về báo lỗi HTTP " + responseCode + ".");
                    }

                    int fileLength = connection.getContentLength();
                    input = connection.getInputStream();

                    File cacheDir = getExternalCacheDir();
                    if (cacheDir == null) cacheDir = getCacheDir();
                    deleteOldUpdateApks(cacheDir);
                    // Unique name: never overwrite a file the system installer may still be reading
                    final File apkFile = new File(cacheDir, "ChillReader-update-" + System.currentTimeMillis() + ".apk");
                    partialFile = apkFile;
                    output = new FileOutputStream(apkFile);

                    byte[] data = new byte[8192];
                    long total = 0;
                    int count;
                    long lastProgressTime = 0;

                    while ((count = input.read(data)) != -1) {
                        total += count;
                        output.write(data, 0, count);

                        long now = System.currentTimeMillis();
                        if (now - lastProgressTime > 150 || total == fileLength) {
                            lastProgressTime = now;
                            int percent = fileLength > 0 ? (int) ((total * 100) / fileLength) : -1;
                            final long curTotal = total;
                            final int fLength = fileLength;
                            final int pct = percent;
                            runOnUiThread(() -> {
                                sendWebViewCommand("window.appUpdater && window.appUpdater.onDownloadProgress && window.appUpdater.onDownloadProgress(" + curTotal + ", " + fLength + ", " + pct + ")");
                            });
                        }
                    }

                    output.flush();
                    output.close();
                    output = null;
                    input.close();
                    input = null;

                    if (fileLength > 0 && total != fileLength) {
                        throw new IOException("File tải về chưa đủ dung lượng, vui lòng thử lại.");
                    }
                    verifyUpdateApk(apkFile);
                    partialFile = null;

                    runOnUiThread(() -> {
                        sendWebViewCommand("window.appUpdater && window.appUpdater.onDownloadComplete && window.appUpdater.onDownloadComplete()");
                        promptInstallApk(apkFile);
                    });

                } catch (Exception e) {
                    e.printStackTrace();
                    final String errMsg = JSONObject.quote(e.getMessage() != null ? e.getMessage() : "Lỗi khi tải file cập nhật");
                    runOnUiThread(() -> {
                        sendWebViewCommand("window.appUpdater && window.appUpdater.onDownloadError && window.appUpdater.onDownloadError(" + errMsg + ")");
                    });
                } finally {
                    try {
                        if (output != null) output.close();
                        if (input != null) input.close();
                        if (connection != null) connection.disconnect();
                    } catch (Exception ignored) {}
                    if (partialFile != null) partialFile.delete();
                    isUpdateDownloading.set(false);
                }
            }).start();
        }
    }

    /** Removes leftover update files, keeping recent ones an open installer may still need. */
    private static void deleteOldUpdateApks(File dir) {
        File[] files = dir.listFiles((d, name) -> name.startsWith("ChillReader-update") && name.endsWith(".apk"));
        if (files == null) return;
        long cutoff = System.currentTimeMillis() - 60 * 60 * 1000L;
        for (File f : files) {
            if (f.lastModified() < cutoff) f.delete();
        }
    }

    /** Throws with a user-facing message if the downloaded APK is corrupt or cannot update this app. */
    private void verifyUpdateApk(File apkFile) throws IOException {
        final String corrupt = "File cập nhật bị lỗi khi tải, vui lòng thử lại.";
        try (ZipFile zip = new ZipFile(apkFile)) {
            byte[] buffer = new byte[8192];
            Enumeration<? extends ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                CRC32 crc = new CRC32();
                try (InputStream in = zip.getInputStream(entry)) {
                    int n;
                    while ((n = in.read(buffer)) != -1) crc.update(buffer, 0, n);
                }
                if (entry.getCrc() != -1 && entry.getCrc() != crc.getValue()) throw new IOException(corrupt);
            }
        } catch (Exception e) {
            throw new IOException(corrupt, e);
        }

        PackageInfo apkInfo = getPackageManager().getPackageArchiveInfo(apkFile.getAbsolutePath(), 0);
        if (apkInfo == null || !getPackageName().equals(apkInfo.packageName)) {
            throw new IOException(corrupt);
        }
        PackageInfo installed;
        try {
            installed = getPackageManager().getPackageInfo(getPackageName(), 0);
        } catch (Exception e) {
            return;
        }
        if (readVersionCode(apkInfo) < readVersionCode(installed)) {
            throw new IOException("File tải về cũ hơn phiên bản đang cài.");
        }
    }

    @SuppressWarnings("deprecation")
    private static long readVersionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
    }

    private void promptInstallApk(File apkFile) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (!getPackageManager().canRequestPackageInstalls()) {
                    Intent settingsIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                    settingsIntent.setData(Uri.parse("package:" + getPackageName()));
                    settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(settingsIntent);
                    sendWebViewCommand("window.appUpdater && window.appUpdater.onPermissionRequired && window.appUpdater.onPermissionRequired()");
                    return;
                }
            }

            Intent intent = new Intent(Intent.ACTION_VIEW);
            Uri apkUri = FileProvider.getUriForFile(
                this,
                getPackageName() + ".fileprovider",
                apkFile
            );
            intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            e.printStackTrace();
            sendWebViewCommand("window.appUpdater && window.appUpdater.onInstallError && window.appUpdater.onInstallError('" + (e.getMessage() != null ? e.getMessage().replace("'", "\\'") : "Lỗi cài đặt") + "')");
        }
    }

    @Override
    public void onBackPressed() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.evaluateJavascript("window.handleAndroidBack ? window.handleAndroidBack() : false", value -> {
                String cleanVal = value != null ? value.replace("\"", "").trim() : "false";
                if ("true".equalsIgnoreCase(cleanVal) || "handled".equalsIgnoreCase(cleanVal)) {
                    return;
                }

                long currentTime = System.currentTimeMillis();
                if (currentTime - lastBackPressTime < 2000) {
                    finish();
                } else {
                    lastBackPressTime = currentTime;
                    Toast.makeText(MainActivity.this, "Nhấn quay lại lần nữa để thoát", Toast.LENGTH_SHORT).show();
                }
            });
            return;
        }
        super.onBackPressed();
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        try {
            if (level >= TRIM_MEMORY_COMPLETE && !MediaPlaybackService.isPlaying()) {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null) {
                    webView.clearCache(false);
                }
                System.gc();
            }
        } catch (Throwable ignored) {}
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (sInstance == this) {
            sInstance = null;
        }
        // Only clean up MainActivity's sample preview TTS; NEVER touch MediaPlaybackService!
        if (sampleTts != null) {
            try {
                sampleTts.stop();
                sampleTts.shutdown();
            } catch (Exception ignored) {}
            sampleTts = null;
            isSampleTtsReady = false;
        }
    }
}
