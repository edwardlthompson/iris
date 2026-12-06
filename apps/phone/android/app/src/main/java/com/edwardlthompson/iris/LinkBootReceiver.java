package com.edwardlthompson.iris;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/**
 * Restarts the host link after reboot or an app update when the user is still paired
 * (prefs still hold urls + token). Disconnect clears those prefs, so this stays quiet then.
 */
public class LinkBootReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent == null) return;
    String action = intent.getAction();
    if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
        && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
      return;
    }
    if (!IrisLinkService.hasSavedConfig(context)) {
      Log.i(IrisLinkService.TAG, "boot/update: no saved pairing; link stays off");
      return;
    }
    Log.i(IrisLinkService.TAG, "boot/update: restarting link from saved pairing");
    IrisLinkService.restartFromSavedConfig(context);
  }
}
