package com.edwardlthompson.iris;

import static org.junit.Assert.assertEquals;

import android.content.pm.ServiceInfo;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;

/** The link service's foreground type by Android version, and the rung order. Pure logic, so no device. */
public class IrisLinkServiceTest {
  @Test
  public void passesNoTypeBeforeAndroid10() {
    assertEquals(0, IrisLinkService.foregroundTypeFor(28));
  }

  @Test
  public void usesDataSyncFromAndroid10ToAndroid14() {
    assertEquals(ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC, IrisLinkService.foregroundTypeFor(29));
    assertEquals(ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC, IrisLinkService.foregroundTypeFor(34));
  }

  @Test
  public void usesRemoteMessagingFromAndroid15BecauseTheDataSyncLimitApplies() {
    assertEquals(ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING, IrisLinkService.foregroundTypeFor(35));
    assertEquals(ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING, IrisLinkService.foregroundTypeFor(36));
  }

  @Test
  public void startsFromTheLastGoodRungWhenItIsStillOffered() {
    List<String> urls = Arrays.asList("ws://10.0.0.8:7842", "wss://a.example/x", "ws://10.0.0.7:7842");
    assertEquals(2, IrisLinkService.startIndex(urls, "ws://10.0.0.7:7842"));
  }

  @Test
  public void startsFromTheTopWhenNoRungWorkedOrTheLastOneIsGone() {
    List<String> urls = Arrays.asList("ws://10.0.0.8:7842", "ws://10.0.0.7:7842");
    assertEquals(0, IrisLinkService.startIndex(urls, ""));
    assertEquals(0, IrisLinkService.startIndex(urls, "ws://192.168.0.9:7842"));
    assertEquals(0, IrisLinkService.startIndex(new ArrayList<String>(), "ws://10.0.0.7:7842"));
  }

  @Test
  public void treatsSavedUrlsAndTokenAsStillPaired() {
    org.junit.Assert.assertTrue(
        IrisLinkService.savedConfigLooksPaired("tok", "[\"ws://10.0.0.7:7842\"]"));
    org.junit.Assert.assertFalse(IrisLinkService.savedConfigLooksPaired("", "[\"ws://x\"]"));
    org.junit.Assert.assertFalse(IrisLinkService.savedConfigLooksPaired("tok", "[]"));
    org.junit.Assert.assertFalse(IrisLinkService.savedConfigLooksPaired(null, null));
  }

  @Test
  public void ordersLanFirstThenTheTunnelsThenLoopback() {
    List<String[]> rungs = new ArrayList<>();
    rungs.add(new String[] {"loopback", "ws://127.0.0.1:7842"});
    rungs.add(new String[] {"custom-tunnel", "wss://b.example/iris"});
    rungs.add(new String[] {"cf-tunnel", "wss://a.example/x"});
    rungs.add(new String[] {"lan", "ws://10.0.0.7:7842"});
    assertEquals(
        Arrays.asList("ws://10.0.0.7:7842", "wss://a.example/x", "wss://b.example/iris", "ws://127.0.0.1:7842"),
        IrisLinkService.orderRungs(rungs));
  }

  @Test
  public void dropsWslAddressesAndTreatsAFormerTailscaleRungAsLan() {
    List<String[]> rungs = new ArrayList<>();
    rungs.add(new String[] {"lan", "ws://172.31.128.1:7842"});
    rungs.add(new String[] {"cf-tunnel", "wss://a.example/x"});
    rungs.add(new String[] {"tailscale", "ws://100.66.68.97:7842"});
    rungs.add(new String[] {"lan", "ws://10.0.0.7:7842"});
    assertEquals(
        Arrays.asList("ws://100.66.68.97:7842", "ws://10.0.0.7:7842", "wss://a.example/x"),
        IrisLinkService.orderRungs(rungs));
  }

  @Test
  public void defaultsBriefingTtsOnUnlessExplicitlyOff() {
    org.junit.Assert.assertTrue(IrisLinkService.briefingTtsAllowed(""));
    org.junit.Assert.assertTrue(IrisLinkService.briefingTtsAllowed(null));
    org.junit.Assert.assertTrue(IrisLinkService.briefingTtsAllowed("on"));
    org.junit.Assert.assertFalse(IrisLinkService.briefingTtsAllowed("off"));
  }

  @Test
  public void deduplicatesAndRollsBackBriefingKeysPerBot() {
    String json = IrisLinkService.mergeBriefingSeen("{}", "news", "news:100:hi");
    json = IrisLinkService.mergeBriefingSeen(json, "pa", "pa:200:hello");
    org.junit.Assert.assertTrue(IrisLinkService.isBriefingAlreadySpoken(json, "news", "news:100:hi"));
    org.junit.Assert.assertTrue(IrisLinkService.isBriefingAlreadySpoken(json, "pa", "pa:200:hello"));
    org.junit.Assert.assertFalse(IrisLinkService.isBriefingAlreadySpoken(json, "news", "news:101:new"));

    // Rollback removes only the matching key and keeps other bots untouched.
    String kept = IrisLinkService.removeBriefingSeenIfMatch(json, "news", "news:999:other");
    org.junit.Assert.assertTrue(IrisLinkService.isBriefingAlreadySpoken(kept, "news", "news:100:hi"));
    String rolled = IrisLinkService.removeBriefingSeenIfMatch(json, "news", "news:100:hi");
    org.junit.Assert.assertFalse(IrisLinkService.isBriefingAlreadySpoken(rolled, "news", "news:100:hi"));
    org.junit.Assert.assertTrue(IrisLinkService.isBriefingAlreadySpoken(rolled, "pa", "pa:200:hello"));
  }
}
