package jp.kaimonoclock.app;

import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        boolean debuggingEnabled = BuildConfig.ENABLE_WEBVIEW_DEBUGGING;
        config = new CapConfig.Builder(this)
            .setBackgroundColor("#f4f8fb")
            .setAllowMixedContent(false)
            .setWebContentsDebuggingEnabled(debuggingEnabled)
            .setLoggingEnabled(debuggingEnabled)
            .create();
        super.onCreate(savedInstanceState);
        WebView.setWebContentsDebuggingEnabled(debuggingEnabled);
    }
}
