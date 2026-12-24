package br.com.focinhosamados.agenda;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Fica ligado aos servidores Nostr e avisa quando chega pedido, sem Google e sem ntfy.
 * Só conhece o código público da loja: não consegue abrir o pedido, só saber que chegou um.
 */
public class VigiaService extends Service {
  private static final String FIXO = "vigia", PEDIDOS = "pedidos";
  private static volatile int abertos;
  private final Handler mao = new Handler(Looper.getMainLooper()); // tudo que muda estado roda aqui
  private final Map<String, WebSocket> ligacoes = new HashMap<>();
  private final Set<String> prontas = new HashSet<>();
  private OkHttpClient http;
  private ConnectivityManager.NetworkCallback rede;
  private long espera = 5000;
  private final Runnable tentar = this::conectar;

  /* ---------- Ligar e desligar ---------- */
  static SharedPreferences dados(Context c) { return c.getSharedPreferences("vigia", MODE_PRIVATE); }
  static void configurar(Context c, String pub, String relays) {
    if (!pub.matches("[0-9a-f]{64}")) return;
    SharedPreferences d = dados(c); SharedPreferences.Editor e = d.edit();
    if (!pub.equals(d.getString("pub", ""))) e.clear();
    e.putString("pub", pub).putString("relays", relays).commit();
  }
  static void ligar(Context c) {
    if (dados(c).getString("pub", "").isEmpty()) return;
    try { c.startForegroundService(new Intent(c, VigiaService.class)); } catch (RuntimeException e) { marcarVerificacao(c); /* o Android não deixou agora: tenta na próxima verificação */ }
  }
  static void desligar(Context c) { dados(c).edit().clear().commit(); c.stopService(new Intent(c, VigiaService.class)); c.getSystemService(AlarmManager.class).cancel(verificacao(c)); limparAviso(c); }
  static int conectados() { return abertos; }
  private static PendingIntent verificacao(Context c) { return PendingIntent.getBroadcast(c, 0, new Intent(c, Despertador.class).setAction(Despertador.VERIFICAR), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }
  private static void marcarVerificacao(Context c) { c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + 15 * 60000, verificacao(c)); }

  /* ---------- Avisos ---------- */
  private static void canais(Context c) {
    NotificationManager n = c.getSystemService(NotificationManager.class);
    NotificationChannel p = new NotificationChannel(PEDIDOS, "Pedidos novos", NotificationManager.IMPORTANCE_HIGH); p.enableVibration(true); n.createNotificationChannel(p);
    n.createNotificationChannel(new NotificationChannel(FIXO, "Agenda ligada", NotificationManager.IMPORTANCE_MIN));
  }
  private static PendingIntent abrir(Context c) { return PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE); }
  static void avisar(Context c, String titulo, String texto) {
    canais(c);
    c.getSystemService(NotificationManager.class).notify(2, new Notification.Builder(c, PEDIDOS).setSmallIcon(R.drawable.ic_pata).setColor(0xff0b8f3a).setContentTitle(titulo).setContentText(texto).setContentIntent(abrir(c)).setAutoCancel(true).setCategory(Notification.CATEGORY_MESSAGE).build());
  }
  static void limparAviso(Context c) { c.getSystemService(NotificationManager.class).cancel(2); }
  private Notification fixa() { return new Notification.Builder(this, FIXO).setSmallIcon(R.drawable.ic_pata).setContentTitle("Agenda ligada").setContentText(abertos > 0 ? "Avisando pedidos novos" : "Sem internet. Tentando de novo.").setContentIntent(abrir(this)).setOngoing(true).build(); }
  private void pintar() { abertos = prontas.size(); getSystemService(NotificationManager.class).notify(1, fixa()); }

  /* ---------- Vida do serviço ---------- */
  @Override public void onCreate() {
    super.onCreate(); canais(this);
    http = new OkHttpClient.Builder().pingInterval(100, TimeUnit.SECONDS).connectTimeout(20, TimeUnit.SECONDS).readTimeout(0, TimeUnit.SECONDS).build();
    rede = new ConnectivityManager.NetworkCallback() { @Override public void onAvailable(Network n) { mao.post(() -> { espera = 5000; conectar(); }); } };
    getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(rede);
  }
  @Override public int onStartCommand(Intent i, int f, int id) {
    if (Build.VERSION.SDK_INT >= 34) startForeground(1, fixa(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE); else startForeground(1, fixa());
    if (dados(this).getString("pub", "").isEmpty()) { stopSelf(); return START_NOT_STICKY; }
    marcarVerificacao(this); conectar(); Atualizador.procurar(this, false); return START_STICKY;
  }
  @Override public void onDestroy() {
    mao.removeCallbacksAndMessages(null);
    if (rede != null) getSystemService(ConnectivityManager.class).unregisterNetworkCallback(rede);
    for (WebSocket w : new ArrayList<>(ligacoes.values())) w.cancel();
    ligacoes.clear(); prontas.clear(); abertos = 0; super.onDestroy();
  }
  @Override public IBinder onBind(Intent i) { return null; }

  /* ---------- Conversa com os servidores ---------- */
  private List<String> relays() {
    List<String> l = new ArrayList<>();
    try { JSONArray a = new JSONArray(dados(this).getString("relays", "[]")); for (int k = 0; k < a.length(); k++) if (a.getString(k).startsWith("wss://")) l.add(a.getString(k)); } catch (Exception e) { /* lista vazia */ }
    return l;
  }
  private void conectar() {
    mao.removeCallbacks(tentar);
    String pub = dados(this).getString("pub", ""); if (pub.isEmpty()) return;
    for (String url : relays()) {
      if (ligacoes.containsKey(url)) continue;
      ligacoes.put(url, http.newWebSocket(new Request.Builder().url(url).build(), new WebSocketListener() {
        @Override public void onOpen(WebSocket w, Response r) {
          long desde = System.currentTimeMillis() / 1000 - 3 * 86400; // a hora do envelope é disfarçada em até 2 dias
          w.send("[\"REQ\",\"v\",{\"kinds\":[1059],\"#p\":[\"" + pub + "\"],\"since\":" + desde + ",\"limit\":300}]");
        }
        @Override public void onMessage(WebSocket w, String t) { if (t.length() < 200000) mao.post(() -> recebeu(url, w, pub, t)); }
        @Override public void onClosing(WebSocket w, int c, String m) { w.close(1000, null); mao.post(() -> caiu(url, w)); }
        @Override public void onFailure(WebSocket w, Throwable e, Response r) { mao.post(() -> caiu(url, w)); }
      }));
    }
  }
  private void caiu(String url, WebSocket w) {
    if (ligacoes.get(url) != w) return;
    ligacoes.remove(url); prontas.remove(url); pintar();
    mao.removeCallbacks(tentar); mao.postDelayed(tentar, espera); espera = Math.min(espera * 2, 5 * 60000);
  }
  private void recebeu(String url, WebSocket w, String pub, String texto) {
    if (ligacoes.get(url) != w) return;
    try {
      JSONArray m = new JSONArray(texto); String tipo = m.getString(0); SharedPreferences d = dados(this);
      Set<String> conhecidos = new HashSet<>(Arrays.asList(d.getString("conhecidos", "").split(" ")));
      if (tipo.equals("EOSE")) {
        if (conhecidos.add(url)) d.edit().putString("conhecidos", String.join(" ", conhecidos).trim()).apply();
        prontas.add(url); espera = 5000; pintar(); return;
      }
      if (tipo.equals("CLOSED")) { w.close(1000, null); caiu(url, w); return; }
      if (!tipo.equals("EVENT")) return;
      JSONObject e = m.getJSONObject(2); String id = e.getString("id");
      if (e.getInt("kind") != 1059 || !id.matches("[0-9a-f]{64}") || !paraMim(e.getJSONArray("tags"), pub)) return;
      LinkedHashSet<String> vistos = new LinkedHashSet<>(Arrays.asList(d.getString("vistos", "").split(" ")));
      if (!vistos.add(id)) return;
      while (vistos.size() > 1500) vistos.remove(vistos.iterator().next());
      d.edit().putString("vistos", String.join(" ", vistos).trim()).apply();
      if (!conhecidos.contains(url)) return; // primeira conversa com este servidor: o que já estava lá não é novidade
      if (MainActivity.naFrente()) MainActivity.pedidoChegou(); else avisar(this, "Pedido novo no site", "Toque para abrir a agenda.");
    } catch (Exception e) { /* mensagem que não interessa */ }
  }
  private static boolean paraMim(JSONArray tags, String pub) throws Exception {
    for (int k = 0; k < tags.length(); k++) { JSONArray t = tags.getJSONArray(k); if (t.length() > 1 && t.getString(0).equals("p") && t.getString(1).equals(pub)) return true; }
    return false;
  }
}
