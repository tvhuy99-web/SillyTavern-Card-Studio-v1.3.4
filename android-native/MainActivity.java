package com.tvhuy99.cardstudio;

import android.os.Bundle;
import android.os.SystemClock;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.widget.Button;
import com.getcapacitor.WebViewListener;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static long lastRendererRestart;
    private boolean rendererLost;

    private void recoverScreen() {
        if (isDestroyed() || isFinishing()) return;
        long now = SystemClock.elapsedRealtime();
        if (lastRendererRestart != 0 && now - lastRendererRestart < 60000L) {
            // Avoid a restart loop if rendering the saved chat fails again.
            Button retry = new Button(this);
            retry.setText("Màn hình đã dừng. Chạm để mở lại Card Studio");
            retry.setOnClickListener(v -> {
                retry.setEnabled(false);
                lastRendererRestart = SystemClock.elapsedRealtime();
                recreate();
            });
            setContentView(retry);
            return;
        }
        lastRendererRestart = now;
        recreate();
    }

    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AiStudioTextPlugin.class);
        registerPlugin(GeminiWebTextPlugin.class);
        registerPlugin(WorldInfoEmbeddingNativePlugin.class);
        registerPlugin(EmbeddingGemma2LiteRTPlugin.class);
        registerPlugin(AndroidExportFilePlugin.class);
        // Capacitor delegates renderer loss to WebViewListener. Every affected
        // WebView must acknowledge the exit, including the main app surface.
        bridgeBuilder.addWebViewListener(new WebViewListener() {
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (rendererLost) return true;
                rendererLost = true;
                AiStudioDiagnostics.mainRendererLost(MainActivity.this, detail.didCrash(), detail.rendererPriorityAtExit());
                if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
                // Let BridgeActivity destroy its WebView on detach. Wait for the
                // other clients sharing this renderer to finish their callbacks.
                getWindow().getDecorView().post(MainActivity.this::recoverScreen);
                return true;
            }
        });
        super.onCreate(savedInstanceState);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            private boolean checkingDialog;

            @Override public void handleOnBackPressed() {
                if (rendererLost || checkingDialog) return;
                checkingDialog = true;
                getBridge().getWebView().evaluateJavascript(
                    "(() => {"
                    + "const dialogs = document.querySelectorAll('dialog[data-sts-anchored-dialog][open]');"
                    + "const dialog = dialogs[dialogs.length - 1];"
                    + "if (!dialog) return false;"
                    + "if (dialog.dispatchEvent(new Event('cancel', {cancelable: true}))) dialog.close();"
                    + "return true;"
                    + "})()",
                    result -> {
                        checkingDialog = false;
                        if (!"true".equals(result)) {
                            setEnabled(false);
                            getOnBackPressedDispatcher().onBackPressed();
                            setEnabled(true);
                        }
                    }
                );
            }
        });
    }
}
