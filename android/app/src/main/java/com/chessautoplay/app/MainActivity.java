package com.chessautoplay.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.ToggleButton;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
    private static final String TAG = "ChessAutoplay";
    private static final String UA =
            "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
    private static final String ASSET_BASE = "https://appassets.androidplatform.net/assets/";
    private static final String APP_URL = ASSET_BASE + "index.html";
    private static final String ENGINE_URL = ASSET_BASE + "engine.html";
    private static final String LICHESS = "https://lichess.org";
    private static final String CHESSCOM = "https://www.chess.com/play/online";

    private WebView web;
    private WebView engine;
    private WebViewAssetLoader loader;
    private TextView status;
    private ToggleButton btnAuto;
    private Spinner spinEngine;
    private String injectJs = "";
    private boolean enabled = false;
    private int depth = 12;
    private final int delayMs = 800;
    private final String userColor = "auto";
    private boolean engineReady = false;
    private String engineId = "sf-1600";
    private final List<JSONObject> engines = new ArrayList<>();
    private final List<String> engineLabels = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        web = findViewById(R.id.web);
        engine = findViewById(R.id.engine);
        status = findViewById(R.id.status);
        btnAuto = findViewById(R.id.btnAuto);
        spinEngine = findViewById(R.id.spinEngine);
        Button btnLocal = findViewById(R.id.btnLocal);
        Button btnLichess = findViewById(R.id.btnLichess);
        Button btnChesscom = findViewById(R.id.btnChesscom);

        loadEngineList();
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, engineLabels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinEngine.setAdapter(adapter);
        int sel = 0;
        for (int i = 0; i < engines.size(); i++) {
            if ("sf-1600".equals(engines.get(i).optString("id"))) sel = i;
        }
        spinEngine.setSelection(sel);
        spinEngine.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                if (position >= 0 && position < engines.size()) {
                    engineId = engines.get(position).optString("id", "sf-1600");
                }
            }
            @Override public void onNothingSelected(AdapterView<?> parent) {}
        });

        btnAuto.setOnCheckedChangeListener((v, on) -> {
            enabled = on;
            setStatus(on ? "auto: on" : "auto: off");
        });
        btnLocal.setOnClickListener(v -> web.loadUrl(APP_URL));
        btnLichess.setOnClickListener(v -> web.loadUrl(LICHESS));
        btnChesscom.setOnClickListener(v -> web.loadUrl(CHESSCOM));

        injectJs = readAsset("inject.js");
        loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        setupEngine();
        setupBoard();
        web.loadUrl(APP_URL);
    }

    private void loadEngineList() {
        try {
            JSONObject root = new JSONObject(readAsset("engines.json"));
            JSONArray arr = root.getJSONArray("engines");
            for (int i = 0; i < arr.length(); i++) {
                JSONObject e = arr.getJSONObject(i);
                engines.add(e);
                String name = e.optString("name", "Stockfish");
                boolean limit = e.optBoolean("limitStrength", false);
                if (limit && e.has("elo") && !e.isNull("elo")) {
                    engineLabels.add(name + " · " + e.getInt("elo") + " Elo");
                } else {
                    engineLabels.add(name + " · uncapped");
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "engines.json", e);
            engineLabels.add("Stockfish 19 · 1600 Elo");
        }
    }

    private JSONObject currentEngine() {
        for (JSONObject e : engines) {
            if (engineId.equals(e.optString("id"))) return e;
        }
        return engines.isEmpty() ? new JSONObject() : engines.get(0);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupEngine() {
        WebSettings s = engine.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        engine.addJavascriptInterface(new EngineBridge(), "EngineBridge");
        engine.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }
        });
        engine.loadUrl(ENGINE_URL);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setupBoard() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUserAgentString(UA);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new PageBridge(), "PageBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                android.net.Uri u = request.getUrl();
                if (u != null && "appassets.androidplatform.net".equals(u.getHost())) {
                    return loader.shouldInterceptRequest(u);
                }
                return null;
            }
            @Override
            public void onPageFinished(WebView view, String url) {
                if (url != null && (url.contains("lichess.org") || url.contains("chess.com"))) {
                    inject();
                }
            }
        });
    }

    private void inject() {
        if (injectJs == null || injectJs.isEmpty()) return;
        web.evaluateJavascript("(function(){\n" + injectJs + "\n})();", null);
    }

    void analyze(String specJson) {
        if (!engineReady) {
            setStatus("engine not ready");
            return;
        }
        runOnUiThread(() ->
                engine.evaluateJavascript("window.__analyze(" + specJson + ")", null));
    }

    void onEngineLine(String line) {
        if (line == null) return;
        if (line.startsWith("uciok") || line.startsWith("id name")) {
            engineReady = true;
            setStatus("engine ready");
        }
        if (line.startsWith("error")) setStatus(line);
    }

    void onEngineResult(String json) {
        runOnUiThread(() -> {
            setStatus("engine result");
            web.evaluateJavascript("window.__onAnalyze && window.__onAnalyze(" + json + ")", null);
        });
    }

    private void setStatus(String s) {
        runOnUiThread(() -> status.setText(s));
        Log.d(TAG, s);
    }

    private String readAsset(String name) {
        try (InputStream in = getAssets().open(name);
             BufferedReader br = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line).append('\n');
            return sb.toString();
        } catch (Exception e) {
            Log.e(TAG, "asset " + name, e);
            return "";
        }
    }

    public class PageBridge {
        @JavascriptInterface public boolean isEnabled() { return enabled; }
        @JavascriptInterface public void setEnabled(boolean on) {
            enabled = on;
            runOnUiThread(() -> btnAuto.setChecked(on));
        }
        @JavascriptInterface public int getDepth() { return depth; }
        @JavascriptInterface public int getDelayMs() { return delayMs; }
        @JavascriptInterface public String getUserColor() { return userColor; }
        @JavascriptInterface public String getEngineId() { return engineId; }
        @JavascriptInterface public void setEngineId(String id) { if (id != null) engineId = id; }
        @JavascriptInterface public String getEngineJson() { return currentEngine().toString(); }
        @JavascriptInterface public void analyze(String specJson) { MainActivity.this.analyze(specJson); }
        @JavascriptInterface public void requestBestMove(String fen, int d) {
            try {
                JSONObject spec = new JSONObject();
                JSONObject e = currentEngine();
                spec.put("fen", fen);
                spec.put("depth", d > 0 ? d : depth);
                spec.put("multipv", 3);
                spec.put("limitStrength", e.optBoolean("limitStrength", false));
                if (!e.isNull("elo")) spec.put("elo", e.optInt("elo"));
                spec.put("kind", "autoplay");
                MainActivity.this.analyze(spec.toString());
            } catch (Exception ex) {
                Log.e(TAG, "requestBestMove", ex);
            }
        }
        @JavascriptInterface public void setPredict(String uci) {
            runOnUiThread(() -> status.setText("pred " + uci));
        }
        @JavascriptInterface public void log(String msg) { Log.d(TAG, msg); }
    }

    public class EngineBridge {
        @JavascriptInterface public void onLine(String line) {
            runOnUiThread(() -> onEngineLine(line));
        }
        @JavascriptInterface public void onResult(String json) {
            onEngineResult(json);
        }
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
}
