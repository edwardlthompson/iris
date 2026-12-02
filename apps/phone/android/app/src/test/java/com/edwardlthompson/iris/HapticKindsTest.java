package com.edwardlthompson.iris;

import static org.junit.Assert.assertEquals;

import android.view.HapticFeedbackConstants;
import org.junit.Test;

/** Each haptic kind the web app sends maps to a system feedback constant, with a fallback for older Android. */
public class HapticKindsTest {
  @Test
  public void sendTapsLikeAKey() {
    assertEquals(HapticFeedbackConstants.VIRTUAL_KEY, IrisLinkPlugin.hapticConstant("send", 24));
    assertEquals(HapticFeedbackConstants.VIRTUAL_KEY, IrisLinkPlugin.hapticConstant("send", 36));
  }

  @Test
  public void doneConfirmsFromAndroid11AndTapsBefore() {
    assertEquals(HapticFeedbackConstants.CONFIRM, IrisLinkPlugin.hapticConstant("done", 30));
    assertEquals(HapticFeedbackConstants.KEYBOARD_TAP, IrisLinkPlugin.hapticConstant("done", 29));
  }

  @Test
  public void attentionIsALongPressOnEveryVersion() {
    assertEquals(HapticFeedbackConstants.LONG_PRESS, IrisLinkPlugin.hapticConstant("attention", 24));
    assertEquals(HapticFeedbackConstants.LONG_PRESS, IrisLinkPlugin.hapticConstant("attention", 36));
  }

  @Test
  public void errorRejectsFromAndroid11AndLongPressBefore() {
    assertEquals(HapticFeedbackConstants.REJECT, IrisLinkPlugin.hapticConstant("error", 30));
    assertEquals(HapticFeedbackConstants.LONG_PRESS, IrisLinkPlugin.hapticConstant("error", 29));
  }

  @Test
  public void stopUsesContextClick() {
    assertEquals(HapticFeedbackConstants.CONTEXT_CLICK, IrisLinkPlugin.hapticConstant("stop", 24));
  }

  @Test
  public void selectTicksWithSegmentTickFromAndroid14() {
    assertEquals(HapticFeedbackConstants.SEGMENT_TICK, IrisLinkPlugin.hapticConstant("select", 34));
    assertEquals(HapticFeedbackConstants.CLOCK_TICK, IrisLinkPlugin.hapticConstant("select", 33));
  }

  @Test
  public void anUnknownKindPlaysNothing() {
    assertEquals(-1, IrisLinkPlugin.hapticConstant("buzz", 36));
    assertEquals(-1, IrisLinkPlugin.hapticConstant("", 36));
    assertEquals(-1, IrisLinkPlugin.hapticConstant(null, 36));
  }
}
