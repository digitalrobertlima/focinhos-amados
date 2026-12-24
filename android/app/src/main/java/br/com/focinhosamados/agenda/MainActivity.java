package br.com.focinhosamados.agenda;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

/** Mostra a agenda (as mesmas telas do site, guardadas dentro do aplicativo) e faz a ponte com o celular. */
public class MainActivity extends Activity {
  private static final String CASA = "https://appassets.androidplatform.net"; // endereço reservado pelo Android para arquivos do próprio aplicativo
  private static final int GUARDAR = 1, ESCOLHER = 2;
  static WeakReference<MainActivity> aberta = new WeakReference<>(null);
  private static volatile boolean naFrente;
  private WebView web;
  private String paraGuardar;
  private ValueCallback<Uri[]> escolhendo;

  static boolean naFrente() { return naFrente; }
  static void pedidoChegou() { MainActivity a = aberta.get(); if (a != null) a.runOnUiThread(() -> a.avisarTela("app:pedido", "")); }

  @SuppressLint("SetJavaScriptEnabled")
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    aberta = new WeakReference<>(this);
    if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
    web = new WebView(this);
    setContentView(web);
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setDomStorageEnabled(true);
    web.getSettings().setAllowFileAccess(false);
    web.getSettings().setAllowContentAccess(false);
    web.addJavascriptInterface(new Ponte(), "AppAndroid");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        return u.toString().startsWith(CASA + "/") ? arquivo(u.getPath()) : null;
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if ((CASA + "/agenda.html").equals(u.buildUpon().query(null).fragment(null).build().toString())) return false;
        String s = String.valueOf(u.getScheme());
        if (s.equals("https") || s.equals("tel")) { // WhatsApp, telefone e mapa abrem no aplicativo de cada um
          try { startActivity(new Intent(s.equals("tel") ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { avisarTela("app:erro", "Nenhum aplicativo abre este endereço."); }
        }
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> f, FileChooserParams p) {
        if (escolhendo != null) escolhendo.onReceiveValue(null);
        escolhendo = f;
        try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), ESCOLHER); } catch (ActivityNotFoundException e) { escolhendo = null; return false; }
        return true;
      }
    });
    web.loadUrl(CASA + "/agenda.html");
  }

  private WebResourceResponse arquivo(String caminho) {
    String nome = caminho == null ? "" : caminho.substring(1);
    String fim = nome.substring(nome.lastIndexOf('.') + 1);
    String tipo;
    switch (fim) {
      case "html": tipo = "text/html"; break;
      case "js": case "mjs": tipo = "text/javascript"; break;
      case "css": tipo = "text/css"; break;
      case "json": case "webmanifest": tipo = "application/json"; break;
      case "svg": tipo = "image/svg+xml"; break;
      case "png": tipo = "image/png"; break;
      case "woff2": tipo = "font/woff2"; break;
      default: tipo = "application/octet-stream";
    }
    Map<String, String> h = new HashMap<>();
    h.put("Cache-Control", "no-store");
    try { return new WebResourceResponse(tipo, "utf-8", 200, "OK", h, getAssets().open(nome)); }
    catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0])); }
  }

  private void avisarTela(String evento, String detalhe) {
    if (web != null) web.evaluateJavascript("window.dispatchEvent(new CustomEvent(" + JSONObject.quote(evento) + ",{detail:" + JSONObject.quote(detalhe) + "}))", null);
  }

  @Override protected void onActivityResult(int qual, int r, Intent d) {
    super.onActivityResult(qual, r, d);
    Uri u = r == RESULT_OK && d != null ? d.getData() : null;
    if (qual == ESCOLHER && escolhendo != null) { escolhendo.onReceiveValue(u == null ? null : new Uri[] {u}); escolhendo = null; }
    if (qual == GUARDAR) {
      String t = paraGuardar; paraGuardar = null;
      if (u == null || t == null) { avisarTela("app:arquivo", "cancelado"); return; }
      new Thread(() -> {
        String fim = "erro";
        try (OutputStream o = getContentResolver().openOutputStream(u, "wt")) { if (o != null) { o.write(t.getBytes(StandardCharsets.UTF_8)); fim = "ok"; } } catch (Exception e) { fim = "erro"; }
        String f = fim; runOnUiThread(() -> avisarTela("app:arquivo", f));
      }).start();
    }
  }

  @Override protected void onResume() { super.onResume(); naFrente = true; VigiaService.limparAviso(this); avisarTela("app:voltou", ""); Atualizador.procurar(this, false); }
  @Override protected void onPause() { naFrente = false; super.onPause(); }
  @Override protected void onStop() { super.onStop(); if (!isChangingConfigurations() && paraGuardar == null && escolhendo == null) Atualizador.aoSair(this); }
  @Override protected void onDestroy() { if (aberta.get() == this) aberta.clear(); web.destroy(); web = null; super.onDestroy(); }
  @Override public void onBackPressed() { moveTaskToBack(true); }
  @Override public void onRequestPermissionsResult(int q, String[] p, int[] r) { super.onRequestPermissionsResult(q, p, r); VigiaService.ligar(this); avisarTela("app:voltou", ""); }

  private boolean podeAvisar() { return Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED; }

  /** O que a tela pode pedir ao celular. Só a página de dentro do aplicativo chega aqui. As 12 palavras nunca passam por esta ponte. */
  private class Ponte {
    @JavascriptInterface public void vigiar(String chavePublica, String relays) {
      VigiaService.configurar(MainActivity.this, chavePublica, relays);
      runOnUiThread(() -> { if (!podeAvisar()) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 9); VigiaService.ligar(MainActivity.this); });
    }
    @JavascriptInterface public void parar() { VigiaService.desligar(MainActivity.this); }
    @JavascriptInterface public String estado() {
      try {
        return new JSONObject().put("servidores", VigiaService.conectados()).put("avisos", podeAvisar())
          .put("versao", BuildConfig.VERSION_NAME + " (" + BuildConfig.VERSION_CODE + ")").put("nova", Atualizador.estado()).put("versaoNova", Atualizador.versaoNova()).put("erroVersao", Atualizador.erro())
          .put("bateria", getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())).toString();
      } catch (Exception e) { return "{}"; }
    }
    @JavascriptInterface public void procurarVersao() { Atualizador.procurar(MainActivity.this, true); }
    @JavascriptInterface public void instalarVersao() { runOnUiThread(() -> Atualizador.pedir(MainActivity.this)); }
    @JavascriptInterface public void testarAviso() { VigiaService.avisar(MainActivity.this, "Teste de aviso", "É assim que um pedido novo aparece."); }
    @SuppressLint("BatteryLife")
    @JavascriptInterface public void liberar() {
      runOnUiThread(() -> {
        try {
          if (!podeAvisar()) startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
          else startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
        } catch (ActivityNotFoundException e) { avisarTela("app:erro", "Abra os ajustes do celular e libere a bateria para este aplicativo."); }
      });
    }
    @JavascriptInterface public void copiar(String t) { runOnUiThread(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Agenda", t))); }
    @JavascriptInterface public void guardarArquivo(String nome, String texto) {
      runOnUiThread(() -> {
        paraGuardar = texto;
        try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain").putExtra(Intent.EXTRA_TITLE, nome), GUARDAR); }
        catch (ActivityNotFoundException e) { paraGuardar = null; avisarTela("app:arquivo", "erro"); }
      });
    }
  }
}
