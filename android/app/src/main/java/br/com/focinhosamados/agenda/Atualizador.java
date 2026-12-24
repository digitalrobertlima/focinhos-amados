package br.com.focinhosamados.agenda;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import org.json.JSONObject;

/**
 * O aplicativo se atualiza sozinho. Baixa da página de versões, confere o SHA-256, o nome e a assinatura (tem que ser a mesma do
 * aplicativo instalado) e entrega ao instalador do Android. Na primeira vez o Android pergunta; depois, do Android 12 em diante,
 * entra sem perguntar, quando a agenda não está na tela.
 */
public class Atualizador extends BroadcastReceiver {
  private static final String RESPOSTA = "br.com.focinhosamados.agenda.INSTALOU";
  private static volatile String estado = "", versao = "", erro = ""; // "" · baixando · pronta · instalando
  private static volatile File arquivo;

  static String estado() { return estado; }
  static String versaoNova() { return versao; }
  static String erro() { return erro; }

  /** De tempos em tempos (12 h) ou quando a dona pede. */
  static synchronized void procurar(Context ctx, boolean agora) {
    Context c = ctx.getApplicationContext(); SharedPreferences d = c.getSharedPreferences("versao", Context.MODE_PRIVATE);
    if (estado.equals("baixando") || estado.equals("instalando")) return;
    if (estado.equals("pronta") && !agora) { aoSair(c); return; }
    long t = System.currentTimeMillis(); if (!agora && t - d.getLong("ultima", 0) < 12 * 3600000L) return;
    estado = "baixando"; erro = ""; arquivo = null;
    new Thread(() -> {
      try {
        OkHttpClient h = new OkHttpClient.Builder().connectTimeout(20, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).build();
        JSONObject v = new JSONObject(new String(baixar(h, BuildConfig.VERSOES + "versao.json", 10000), StandardCharsets.UTF_8));
        d.edit().putLong("ultima", t).apply();
        if (v.getInt("codigo") <= BuildConfig.VERSION_CODE) { estado = ""; return; }
        byte[] apk = baixar(h, BuildConfig.VERSOES + "agenda.apk", 60000000);
        StringBuilder s = new StringBuilder(); for (byte x : MessageDigest.getInstance("SHA-256").digest(apk)) s.append(String.format(Locale.ROOT, "%02x", x));
        if (!s.toString().equals(v.getString("sha256"))) throw new IOException("O arquivo chegou diferente do publicado.");
        File f = new File(c.getCacheDir(), "nova.apk"); try (OutputStream o = new FileOutputStream(f)) { o.write(apk); }
        conferir(c, f, v.getInt("codigo"));
        versao = v.getString("versao"); arquivo = f; estado = "pronta";
        if (!MainActivity.naFrente()) aoSair(c);
      } catch (Exception e) { estado = ""; erro = agora ? "Não consegui atualizar: " + e.getMessage() : ""; }
    }, "atualizador").start();
  }
  private static byte[] baixar(OkHttpClient h, String url, int max) throws IOException {
    try (Response r = h.newCall(new Request.Builder().url(url).build()).execute()) {
      if (!r.isSuccessful() || r.body() == null) throw new IOException("o servidor respondeu " + r.code());
      if (r.body().contentLength() > max) throw new IOException("arquivo grande demais");
      byte[] b = r.body().bytes(); if (b.length > max) throw new IOException("arquivo grande demais"); return b;
    }
  }
  @SuppressWarnings("deprecation")
  private static void conferir(Context c, File f, int codigo) throws Exception {
    PackageManager p = c.getPackageManager(); int q = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
    PackageInfo n = p.getPackageArchiveInfo(f.getPath(), q);
    if (n == null || !c.getPackageName().equals(n.packageName) || n.versionCode != codigo) throw new IOException("O arquivo não é deste aplicativo.");
    if (Build.VERSION.SDK_INT >= 28 && !chaves(n).equals(chaves(p.getPackageInfo(c.getPackageName(), q)))) throw new IOException("O arquivo não tem a assinatura deste aplicativo.");
  }
  private static Set<Signature> chaves(PackageInfo p) { return Build.VERSION.SDK_INT >= 28 && p.signingInfo != null ? new HashSet<>(Arrays.asList(p.signingInfo.getApkContentsSigners())) : new HashSet<>(); }

  private static boolean semPerguntar(Context c) {
    if (Build.VERSION.SDK_INT < 31 || !c.getPackageManager().canRequestPackageInstalls()) return false;
    try { return c.getPackageName().equals(c.getPackageManager().getInstallSourceInfo(c.getPackageName()).getInstallingPackageName()); } catch (Exception e) { return false; }
  }
  static void aoSair(Context c) { if (estado.equals("pronta") && semPerguntar(c)) instalar(c); }
  static void pedir(Activity a) {
    if (!estado.equals("pronta")) return;
    if (!a.getPackageManager().canRequestPackageInstalls()) { a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.getPackageName()))); return; }
    instalar(a.getApplicationContext());
  }
  private static synchronized void instalar(Context c) {
    File f = arquivo; if (f == null || !estado.equals("pronta")) return;
    estado = "instalando";
    new Thread(() -> {
      try {
        PackageInstaller i = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(c.getPackageName()); p.setSize(f.length());
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = i.createSession(p);
        try (PackageInstaller.Session s = i.openSession(id)) {
          try (InputStream in = new FileInputStream(f); OutputStream o = s.openWrite("agenda.apk", 0, f.length())) { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); s.fsync(o); }
          s.commit(PendingIntent.getBroadcast(c, id, new Intent(c, Atualizador.class).setAction(RESPOSTA), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
        }
      } catch (Exception e) { estado = "pronta"; erro = "O Android não aceitou a instalação."; }
    }, "instalador").start();
  }
  @SuppressWarnings("deprecation")
  @Override public void onReceive(Context c, Intent i) {
    if (!RESPOSTA.equals(i.getAction())) return;
    int r = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
    if (r == PackageInstaller.STATUS_SUCCESS) { estado = ""; return; }
    estado = "pronta";
    if (r == PackageInstaller.STATUS_PENDING_USER_ACTION) { Intent t = i.getParcelableExtra(Intent.EXTRA_INTENT); if (t != null && MainActivity.naFrente()) c.startActivity(t.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
    else erro = "A atualização não foi instalada. Toque para tentar de novo.";
  }
}
