package com.edwardlthompson.iris;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/**
 * The link's watchdog alarm (see IrisLinkService.armWatchdog). It checks pairing, re-arms before it starts, and
 * restarts the link only when the service is not running. Disconnect clears the pairing, so the alarm stops then.
 */
public class LinkWatchdogReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent == null || !IrisLinkService.ACTION_WATCHDOG.equals(intent.getAction())) return;
    if (!IrisLinkService.hasSavedConfig(context)) return;
    // Re-arm first, so a start that Android refuses does not end the chain of checks.
    IrisLinkService.armWatchdog(context);
    if (IrisLinkService.isRunning()) return;
    try {
      IrisLinkService.restartFromSavedConfig(context);
    } catch (RuntimeException e) {
      // Android may refuse a start from the background. The next check tries again.
      Log.w(IrisLinkService.TAG, "watchdog: could not restart the link", e);
    }
  }
}
