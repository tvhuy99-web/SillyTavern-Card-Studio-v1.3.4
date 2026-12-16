package com.tvhuy99.cardstudio;

import android.app.Activity;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.SharedPreferences;
import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.os.Build;
import android.net.Uri;
import android.util.Log;

import com.getcapacitor.JSObject;

import org.json.JSONObject;
import org.json.JSONTokener;

final class AiStudioDiagnostics {
    static final String LOG_TAG = "CardStudioAIStudio";

    interface EventEmitter {
        void emit(String eventName, JSObject data);
    }

    private final EventEmitter emitter;
    private String requestId = "";
    private boolean previousExitReported;
    private SharedPreferences journal;
    private String history = "";
    private String previous = "";

    // One short-lived reference in the app process, never written to the journal.
    private static String recentAnswer;
    private static long answerVersion;
    private static boolean lostScreen;

    static void rememberForRecovery(String answer) {
        recentAnswer = answer != null && answer.length() <= 100000 ? answer : null;
        long version = ++answerVersion;
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
            if (version == answerVersion) recentAnswer = null;
        }, 60000L);
    }

    static void mainRendererLost(Context context, boolean crashed, int priority) {
        lostScreen = true;
        long now = System.currentTimeMillis();
        android.content.pm.PackageInfo pkg = Build.VERSION.SDK_INT >= 26
            ? android.webkit.WebView.getCurrentWebViewPackage() : null;
        String record = now + " MAIN_RENDERER_GONE crash=" + crashed + " priority=" + priority
            + " sdk=" + Build.VERSION.SDK_INT + " webview=" + (pkg == null ? "unknown" : pkg.versionName);
        context.getSharedPreferences("ai_studio_checkpoints", Context.MODE_PRIVATE)
            .edit().putString("mainLoss", record).putLong("mainTime", now).apply();
    }

    void initialize(Context context) {
        if (journal != null || context == null) return;
        journal = context.getSharedPreferences("ai_studio_checkpoints", Context.MODE_PRIVATE);
        previous = journal.getString("recent", "");
        String loss = journal.getString("mainLoss", "");
        if (!loss.isEmpty()) {
            if (Math.abs(journal.getLong("mainTime", 0) - journal.getLong("time", 0)) > 120000) previous = "";
            previous += loss + "\n";
        }
    }

    // Store only fixed stage names, counts and timestamps. Never persist event payloads.
    void checkpoint(String stage, int chars) {
        if (journal == null) return;
        if ("GENERATION_SETTINGS".equals(stage)) {
            history = "";
            recentAnswer = null;
        }
        long now = System.currentTimeMillis();
        Runtime vm = Runtime.getRuntime();
        long used = (vm.totalMemory() - vm.freeMemory()) / 1048576L;
        history += now + " " + stage + " chars=" + chars + " heapMiB=" + used + "\n";
        if (history.length() > 1100) history = history.substring(history.indexOf('\n') + 1);
        journal.edit().putString("recent", history).putLong("time", now).apply();
        if ("RESULT_SENT".equals(stage)) {
            // Keep a short window for a crash in the receiving WebView.
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
                if (journal.getLong("time", 0) == now && journal.getString("recent", "").contains("RESULT_SENT")) journal.edit().remove("recent").apply();
            }, 30000L);
        }
    }

    void showRecovery(Activity activity) {
        if (previous.isEmpty() || activity == null || activity.isFinishing() || activity.isDestroyed()) return;
        String report = previous;
        previous = "";
        long last = journal.getLong("time", 0);
        long mainTime = journal.getLong("mainTime", 0);
        boolean offerAnswer = lostScreen && recentAnswer != null;
        lostScreen = false;
        if (report.contains("REQUEST_FAILED") && !report.contains("RENDERER_GONE")) return;
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                ActivityManager manager = activity.getSystemService(ActivityManager.class);
                for (ApplicationExitInfo info : manager.getHistoricalProcessExitReasons(null, 0, 5)) {
                    if (!activity.getPackageName().equals(info.getProcessName()) || info.getTimestamp() < Math.max(last, mainTime)) continue;
                    if (report.contains("RESULT_SENT") && info.getTimestamp() - last > 120000) return;
                    report += "Android exit=" + info.getReason() + " status=" + info.getStatus()
                        + " time=" + info.getTimestamp() + " rssKb=" + info.getRss();
                    break;
                }
            } catch (RuntimeException ignored) {}
        }
        final String copy = report;
        Runnable clear = () -> {
            if (journal.getLong("mainTime", 0) == mainTime) journal.edit().remove("mainLoss").remove("mainTime").apply();
            if (journal.getLong("time", 0) == last) journal.edit().remove("recent").apply();
        };
        ViewGroup root = activity.findViewById(android.R.id.content);
        if (root == null) return;
        LinearLayout bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(0xff172338);
        int dp = Math.round(activity.getResources().getDisplayMetrics().density * 12);
        bar.setPadding(dp, 0, dp, 0);
        TextView title = new TextView(activity);
        title.setText(report.contains("MAIN_RENDERER_GONE") ? "Nhật ký màn hình" : "Nhật ký AI Studio lần trước");
        title.setTextColor(0xffffffff);
        bar.addView(title, new LinearLayout.LayoutParams(0, -2, 1f));
        Button save = new Button(activity);
        save.setText("Sao chép");
        Button close = new Button(activity);
        close.setText("Đóng");
        Runnable dismiss = () -> {
            root.removeView(bar);
            clear.run();
        };
        save.setOnClickListener(v -> {
            ClipboardManager clipboard = activity.getSystemService(ClipboardManager.class);
            if (clipboard != null) {
                clipboard.setPrimaryClip(ClipData.newPlainText("AI Studio", copy));
                Toast.makeText(activity, "Đã sao chép nhật ký", Toast.LENGTH_SHORT).show();
                dismiss.run();
            }
        });
        close.setOnClickListener(v -> dismiss.run());
        if (offerAnswer) {
            Button answer = new Button(activity);
            answer.setText("Chép trả lời");
            long version = answerVersion;
            answer.setOnClickListener(v -> {
                ClipboardManager clipboard = activity.getSystemService(ClipboardManager.class);
                if (clipboard != null && version == answerVersion && recentAnswer != null) {
                    ClipData clip = ClipData.newPlainText("AI Studio", recentAnswer);
                    if (Build.VERSION.SDK_INT >= 33) {
                        android.os.PersistableBundle extras = new android.os.PersistableBundle();
                        extras.putBoolean(android.content.ClipDescription.EXTRA_IS_SENSITIVE, true);
                        clip.getDescription().setExtras(extras);
                    }
                    clipboard.setPrimaryClip(clip);
                    Toast.makeText(activity, "Đã sao chép câu trả lời", Toast.LENGTH_SHORT).show();
                } else {
                    Toast.makeText(activity, "Bản tạm đã hết hạn", Toast.LENGTH_SHORT).show();
                }
                bar.removeView(answer);
            });
            save.setText("Chép log");
            bar.removeView(title);
            bar.addView(answer);
        }
        bar.addView(save);
        bar.addView(close);
        FrameLayout.LayoutParams layout = new FrameLayout.LayoutParams(-1, -2, Gravity.TOP);
        layout.topMargin = dp * 4;
        root.addView(bar, layout);
    }

    AiStudioDiagnostics(EventEmitter emitter) {
        this.emitter = emitter;
    }

    String getRequestId() {
        return requestId;
    }

    void setRequestId(String requestId) {
        this.requestId = requestId == null ? "" : requestId;
    }

    void emitEvent(String eventName, JSObject data) {
        emitter.emit(eventName, data);
    }

    String safePath(String value) {
        try {
            Uri uri = Uri.parse(value);
            return (uri.getHost() == null ? "unknown" : uri.getHost()) +
                (uri.getPath() == null ? "" : uri.getPath()).substring(0,
                    Math.min(130, uri.getPath() == null ? 0 : uri.getPath().length()));
        } catch (Exception e) {
            return "unknown";
        }
    }

    void trace(String level, String stage, String message, JSObject details) {
        switch (stage) {
            case "GENERATION_SETTINGS": case "SUBMIT_CLICKED": case "POLL_HEARTBEAT":
            case "RESPONSE_FINALIZING": case "RESPONSE_CONTENT_VERIFIED": case "RENDERER_GONE":
            case "RESPONSE_COMPLETE": case "GENERATION_COMPLETED": case "REQUEST_FAILED":
                checkpoint(stage, details == null ? -1 : details.optInt("responseChars", details.optInt("outputChars", -1)));
                break;
        }
        JSObject event = new JSObject();
        event.put("level", level);
        event.put("stage", stage);
        event.put("requestId", requestId);
        event.put("message", message);
        event.put("details", details == null ? new JSObject() : details);
        emitter.emit("diagnostic", event);

        Log.i(LOG_TAG, "[" + stage + "] #" + requestId + " " + message);
    }

    JSObject details(Object... parts) {
        JSObject d = new JSObject();
        for (int i = 0; i + 1 < parts.length; i += 2) {
            d.put(String.valueOf(parts[i]), parts[i + 1]);
        }
        return d;
    }

    // Read only Android's own exit metadata, never log a crash dump or user text.
    void reportPreviousExit(Context context) {
        if (previousExitReported || context == null || Build.VERSION.SDK_INT < 30) return;
        previousExitReported = true;
        try {
            ActivityManager manager = context.getSystemService(ActivityManager.class);
            if (manager == null) return;
            for (ApplicationExitInfo info : manager.getHistoricalProcessExitReasons(null, 0, 5)) {
                if (!context.getPackageName().equals(info.getProcessName())) continue;
                trace("state", "PREVIOUS_PROCESS_EXIT", "Android recorded the previous application process exit", details(
                    "reasonCode", info.getReason(), "status", info.getStatus(),
                    "timestamp", info.getTimestamp(), "pssKb", info.getPss(), "rssKb", info.getRss(),
                    "lowMemoryReportingSupported", ActivityManager.isLowMemoryKillReportSupported()));
                break;
            }
        } catch (RuntimeException unavailable) {
            trace("warn", "PREVIOUS_PROCESS_EXIT_UNAVAILABLE", "Android exit metadata unavailable", null);
        }
    }

    void snapshotTrace(String stage, JSONObject o) {
        Runtime runtime = Runtime.getRuntime();
        trace("state", stage, "Browser UI diagnostic snapshot", details(
            "path", o.optString("path", ""), "ready", o.optString("ready", ""),
            "editors", o.optInt("editors", -1), "visibleEditors", o.optInt("visibleEditors", -1),
            "buttons", o.optInt("buttons", -1), "responseNodes", o.optInt("responseNodes", -1),
            "outputChars", o.optInt("outputChars", -1),
            "modelTurns", o.optInt("modelTurns", -1), "cmarkNodes", o.optInt("cmarkNodes", -1),
            "rawModelNodes", o.optInt("rawModelNodes", -1),
            "responseMethod", o.optString("responseMethod", "none"),
            "scanMode", o.optString("scanMode", "none"), "readMs", o.optInt("readMs", -1),
            "candidateNodes", o.optInt("candidateNodes", 0), "textUnchanged", o.optBoolean("textUnchanged", false),
            "javaHeapUsedKb", (runtime.totalMemory() - runtime.freeMemory()) / 1024L,
            "javaHeapMaxKb", runtime.maxMemory() / 1024L,
            "finalSource", o.optString("finalSource", "none"), "finalStatus", o.optString("finalStatus", ""),
            "collapsedBlocks", o.optInt("collapsedBlocks", 0), "openedBlocks", o.optInt("openedBlocks", 0),
            "unresolvedBlocks", o.optInt("unresolvedBlocks", 0), "copyReason", o.optString("copyReason", ""),
            "responseIframes", o.optInt("responseIframes", -1),
            "responseShadows", o.optInt("responseShadows", -1),
            "inaccessibleFrames", o.optInt("inaccessibleFrames", -1),
            "shadows", o.optInt("shadows", -1), "frames", o.optInt("frames", -1),
            "scanned", o.optInt("scanned", -1), "busy", o.optBoolean("busy", false),
            "authGate", o.optBoolean("authGate", false),
            "clicked", o.optBoolean("clicked", false),
            "stopVisible", o.optBoolean("stopVisible", false),
            "loadingIndicators", o.optInt("loadingIndicators", 0),
            "elapsedClickMs", o.optLong("elapsedSinceClickMs", -1L)
        ));
    }

    String guardJs(String expression) {
        return "JSON.stringify((function(){try{" +
            "var v=(" + expression + ");" +
            "return {ok:true,value:v};" +
            "}catch(e){return {ok:false,errorCode:'JS_EXCEPTION'," +
            "errorName:String(e&&e.name||'Error').slice(0,60)};}})())";
    }

    JSONObject parse(String raw) throws Exception {
        Object first = new JSONTokener(raw == null ? "null" : raw).nextValue();
        if (first instanceof JSONObject) return (JSONObject) first;
        return new JSONObject(first instanceof String ? (String) first : String.valueOf(first));
    }

    JSONObject unwrapJs(String raw, String stage, String currentUrl) throws Exception {
        if (raw == null || raw.isBlank() || "null".equals(raw)) {
            trace("error", stage + "_NO_RESULT", "WebView returned null (navigation or JavaScript exception)", details(
                "rawNull", raw == null, "rawChars", raw == null ? 0 : raw.length(),
                "hostPath", safePath(currentUrl)));
            throw new IllegalStateException("JS_NULL_RESULT");
        }
        JSONObject envelope;
        try {
            envelope = parse(raw);
        } catch (Exception e) {
            trace("error", stage + "_PARSE", "WebView returned non-JSON value", details(
                "exception", e.getClass().getSimpleName(), "rawChars", raw.length(),
                "firstCharacter", raw.isEmpty() ? "empty" : String.valueOf(raw.charAt(0))));
            throw new IllegalStateException("JS_NON_JSON_RESULT");
        }
        if (!envelope.optBoolean("ok", false)) {
            trace("error", stage + "_EXCEPTION", "JavaScript evaluation threw", details(
                "errorCode", envelope.optString("errorCode", "UNKNOWN"),
                "errorName", envelope.optString("errorName", "Error")));
            throw new IllegalStateException("JS_EXCEPTION_" + envelope.optString("errorName", "Error"));
        }
        JSONObject value = envelope.optJSONObject("value");
        if (value == null) {
            trace("error", stage + "_INVALID", "JavaScript returned no response object",
                details("valueType", envelope.isNull("value") ? "null" : "nonObject"));
            throw new IllegalStateException("JS_INVALID_RESPONSE");
        }
        return value;
    }
}
