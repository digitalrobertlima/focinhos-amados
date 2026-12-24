package br.com.focinhosamados.agenda;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Liga o vigia de novo quando o celular reinicia, quando o aplicativo é atualizado e, por garantia, de tempos em tempos. */
public class Despertador extends BroadcastReceiver {
  static final String VERIFICAR = "br.com.focinhosamados.agenda.VERIFICAR";
  @Override public void onReceive(Context c, Intent i) { VigiaService.ligar(c); }
}
