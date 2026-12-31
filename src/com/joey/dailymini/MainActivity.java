package com.joey.dailymini;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;

/** Shows the live Crosshare daily mini in a WebView and turns remote, keyboard and voice into grid input. */
public class MainActivity extends Activity {
    private static final String TAG = "DailyMini";
    private static final String HOST = "crosshare.org";
    private static final String SITE = "https://crosshare.org";
    private static final String HOME = SITE + "/dailyminis";
    private static final int REQ_AUDIO = 1;
    private static final int REQ_SPEECH = 2;

    private WebView web;
    private TextView cover;
    private EditText sink;          // always focused, so text sent by a phone remote has somewhere to land
    private LinearLayout typePanel;
    private TextView typeClue;
    private EditText typeBox;
    private SpeechRecognizer speech;
    private boolean pageReady, failed, okLong, listening;
    private long loadedDay;
    private String script;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        script = readAsset("tv.js");

        FrameLayout root = new FrameLayout(this) {
            // Take keys before the on-screen keyboard does, or it opens on every typed letter.
            @Override public boolean dispatchKeyEventPreIme(KeyEvent e) {
                return onKey(e) || super.dispatchKeyEventPreIme(e);
            }
        };
        root.setBackgroundColor(Color.rgb(15, 27, 45));

        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(15, 27, 45));
        web.setFocusable(false);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "TVNative");
        web.setWebViewClient(new Client());
        root.addView(web, match());

        cover = new TextView(this);
        cover.setBackgroundColor(Color.rgb(15, 27, 45));
        cover.setTextColor(Color.WHITE);
        cover.setGravity(Gravity.CENTER);
        cover.setTextSize(TypedValue.COMPLEX_UNIT_SP, 32);
        root.addView(cover, match());

        sink = new EditText(this);
        // Password type stops the keyboard from holding letters back as an unfinished word.
        sink.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        sink.setImeOptions(EditorInfo.IME_FLAG_NO_EXTRACT_UI | EditorInfo.IME_FLAG_NO_FULLSCREEN);
        sink.setShowSoftInputOnFocus(false);
        sink.setAlpha(0f);
        sink.setCursorVisible(false);
        sink.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void afterTextChanged(Editable e) {
                if (e.length() == 0) return;
                String t = e.toString();
                e.clear();
                call("text", t);
            }
        });
        root.addView(sink, new FrameLayout.LayoutParams(2, 2, Gravity.BOTTOM | Gravity.END));

        buildTypePanel(root);
        setContentView(root);
        sink.requestFocus();
        loadToday();
    }

    private void buildTypePanel(FrameLayout root) {
        typePanel = new LinearLayout(this);
        typePanel.setOrientation(LinearLayout.VERTICAL);
        typePanel.setBackgroundColor(Color.rgb(15, 27, 45));
        typePanel.setPadding(dp(48), dp(28), dp(48), dp(20));
        typeClue = new TextView(this);
        typeClue.setTextColor(Color.WHITE);
        typeClue.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
        typeBox = new EditText(this);
        typeBox.setTextColor(Color.WHITE);
        typeBox.setTextSize(TypedValue.COMPLEX_UNIT_SP, 32);
        typeBox.setSingleLine(true);
        typeBox.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        typeBox.setImeOptions(EditorInfo.IME_ACTION_DONE | EditorInfo.IME_FLAG_NO_EXTRACT_UI | EditorInfo.IME_FLAG_NO_FULLSCREEN);
        typeBox.setOnEditorActionListener((v, action, ev) -> {
            if (ev != null && ev.getAction() != KeyEvent.ACTION_DOWN) return true;
            String t = typeBox.getText().toString();
            closeType();
            if (!t.trim().isEmpty()) call("words", new JSONArray().put(t).toString());
            return true;
        });
        typePanel.addView(typeClue);
        typePanel.addView(typeBox, new LinearLayout.LayoutParams(-1, -2));
        typePanel.setVisibility(View.GONE);
        root.addView(typePanel, new FrameLayout.LayoutParams(-1, -2, Gravity.TOP));
    }

    private void openType(String clue) {
        typeClue.setText(clue);
        typeBox.setText("");
        typePanel.setVisibility(View.VISIBLE);
        typeBox.requestFocus();
        typeBox.postDelayed(() -> ime().showSoftInput(typeBox, 0), 100);
    }

    private void closeType() {
        ime().hideSoftInputFromWindow(typeBox.getWindowToken(), 0);
        typePanel.setVisibility(View.GONE);
        sink.requestFocus();
    }

    private InputMethodManager ime() {
        return (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
    }

    private static long utcDay() { return System.currentTimeMillis() / 86400000L; }

    private void loadToday() { loadedDay = utcDay(); load(HOME + "#tv-today"); }

    private void load(String url) {
        pageReady = false;
        failed = false;
        showCover("Loading the daily mini…");
        // A URL that differs only by its #part would not reload.
        web.stopLoading();
        web.loadUrl("about:blank");
        web.loadUrl(url);
    }

    private void showCover(String text) { cover.setText(text); cover.setVisibility(View.VISIBLE); }

    // ---- remote ----

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        return onKey(e) || super.dispatchKeyEvent(e);
    }

    /** True when the key was used. */
    private boolean onKey(KeyEvent e) {
        int k = e.getKeyCode();
        boolean down = e.getAction() == KeyEvent.ACTION_DOWN;
        if (typePanel.getVisibility() == View.VISIBLE) {
            if (k == KeyEvent.KEYCODE_BACK) { if (!down) closeType(); return true; }
            return false;
        }
        if (KeyEvent.isModifierKey(k)) return true;
        if (k == KeyEvent.KEYCODE_BACK) {
            if (down) return true;
            if (listening) stopListening(); else if (pageReady) call("key", "back"); else finish();
            return true;
        }
        if (k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_ENTER || k == KeyEvent.KEYCODE_NUMPAD_ENTER) {
            if (down) {
                if (e.getRepeatCount() == 0) okLong = false;
                else if (!okLong && (e.isLongPress() || e.getEventTime() - e.getDownTime() > 500)) {
                    okLong = true;
                    if (pageReady) call("key", "hold");
                }
            } else if (!okLong) {
                if (failed) loadToday(); else if (pageReady) call("key", "ok");
            }
            return true;
        }
        String name = null;
        switch (k) {
            case KeyEvent.KEYCODE_DPAD_UP: name = "up"; break;
            case KeyEvent.KEYCODE_DPAD_DOWN: name = "down"; break;
            case KeyEvent.KEYCODE_DPAD_LEFT: name = "left"; break;
            case KeyEvent.KEYCODE_DPAD_RIGHT: name = "right"; break;
            case KeyEvent.KEYCODE_DEL: name = "erase"; break;
            case KeyEvent.KEYCODE_TAB:
            case KeyEvent.KEYCODE_CHANNEL_UP:
            case KeyEvent.KEYCODE_MEDIA_NEXT:
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: name = "next"; break;
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
            case KeyEvent.KEYCODE_MEDIA_REWIND: name = "prev"; break;
            case KeyEvent.KEYCODE_MENU: name = "back"; break;
            case KeyEvent.KEYCODE_SEARCH:
            case KeyEvent.KEYCODE_VOICE_ASSIST:
            case KeyEvent.KEYCODE_ASSIST: name = "mic"; break;
            default: break;
        }
        if (name != null) { if (down && pageReady) call("key", name); return true; }
        int c = e.getUnicodeChar();
        if (c > 32 && Character.isLetterOrDigit(c)) {
            if (down && pageReady) call("text", String.valueOf((char) c));
            return true;
        }
        return false;
    }

    private void call(String fn, String arg) {
        web.evaluateJavascript("window.TV&&TV." + fn + "(" + JSONObject.quote(arg) + ")", null);
    }

    // ---- voice ----

    private void listen() {
        if (listening) { stopListening(); return; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
            return;
        }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 10)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            Log.i(TAG, "no recognition service, trying the system dialog");
            try { startActivityForResult(i, REQ_SPEECH); }
            catch (Exception x) { call("voice", "none"); }
            return;
        }
        if (speech == null) {
            speech = SpeechRecognizer.createSpeechRecognizer(this);
            speech.setRecognitionListener(new Listener());
        }
        listening = true;
        call("voice", "wait");
        speech.startListening(i);
    }

    private void stopListening() {
        listening = false;
        if (speech != null) speech.cancel();
        call("voice", "off");
    }

    private void heard(ArrayList<String> r) {
        call("voice", "off");
        if (r != null && !r.isEmpty()) call("words", new JSONArray(r).toString());
        else call("voice", "nothing");
    }

    private class Listener implements RecognitionListener {
        @Override public void onReadyForSpeech(Bundle b) { call("voice", "on"); }
        @Override public void onBeginningOfSpeech() { }
        @Override public void onRmsChanged(float v) { }
        @Override public void onBufferReceived(byte[] b) { }
        @Override public void onEndOfSpeech() { call("voice", "wait"); }
        @Override public void onError(int code) {
            Log.w(TAG, "speech error " + code);
            if (!listening) return;
            listening = false;
            boolean quiet = code == SpeechRecognizer.ERROR_NO_MATCH || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
            call("voice", quiet ? "nothing" : "error" + code);
        }
        @Override public void onResults(Bundle b) {
            if (!listening) return;
            listening = false;
            heard(b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION));
        }
        @Override public void onPartialResults(Bundle b) {
            ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (r != null && !r.isEmpty()) call("partial", r.get(0));
        }
        @Override public void onEvent(int t, Bundle b) { }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] p, int[] g) {
        if (code != REQ_AUDIO) return;
        if (g.length > 0 && g[0] == PackageManager.PERMISSION_GRANTED) listen(); else call("voice", "denied");
    }

    @Override
    protected void onActivityResult(int req, int res, Intent d) {
        if (req == REQ_SPEECH) heard(res == RESULT_OK && d != null
                ? d.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null);
    }

    // ---- page ----

    /** The only things the page can ask for. None of them returns data. */
    private class Bridge {
        @JavascriptInterface public void ready() {
            runOnUiThread(() -> { pageReady = true; cover.setVisibility(View.GONE); sink.requestFocus(); });
        }
        @JavascriptInterface public void listen() { runOnUiThread(MainActivity.this::listen); }
        @JavascriptInterface public void type(String clue) { runOnUiThread(() -> openType(clue)); }
        @JavascriptInterface public void today() { runOnUiThread(MainActivity.this::loadToday); }
        @JavascriptInterface public void list() { runOnUiThread(() -> load(HOME + "#tv-list")); }
        @JavascriptInterface public void open(String path) {
            if (path.startsWith("/dailyminis") || path.startsWith("/crosswords/")) runOnUiThread(() -> load(SITE + path));
        }
        @JavascriptInterface public void exit() { runOnUiThread(MainActivity.this::finish); }
    }

    private class Client extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            return r.isForMainFrame() && !("https".equals(u.getScheme()) && HOST.equals(u.getHost()));
        }
        @Override public void onPageFinished(WebView v, String url) {
            Uri u = Uri.parse(url);
            if (!failed && HOST.equals(u.getHost())) v.evaluateJavascript(script, null);
        }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (!r.isForMainFrame()) return;
            Log.w(TAG, "load error " + e.getErrorCode());
            failed = true;
            pageReady = false;
            showCover("Can't reach Crosshare.\nCheck the Wi-Fi, then press OK to try again.");
        }
    }

    @Override protected void onResume() {
        super.onResume();
        web.onResume();
        if (loadedDay != 0 && loadedDay != utcDay()) loadToday();
    }

    @Override protected void onPause() {
        if (listening) stopListening();
        web.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        if (speech != null) speech.destroy();
        web.destroy();
        super.onDestroy();
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private static FrameLayout.LayoutParams match() { return new FrameLayout.LayoutParams(-1, -1); }

    private String readAsset(String name) {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
            return out.toString("UTF-8");
        } catch (Exception x) { throw new IllegalStateException(x); }
    }
}
