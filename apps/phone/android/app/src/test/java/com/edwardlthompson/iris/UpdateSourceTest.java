package com.edwardlthompson.iris;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** The updater only downloads this repo's release APKs and only opens GitHub and Venmo links. */
public class UpdateSourceTest {
  private static final String BASE = UpdateSource.DOWNLOAD_PREFIX + "v0.6.0/";

  @Test
  public void acceptsThisReposApk() {
    assertTrue(UpdateSource.trustedApk(BASE + "iris-0.6.0.apk", "iris-0.6.0.apk"));
  }

  @Test
  public void refusesOtherSourcesAndNames() {
    String name = "iris-0.6.0.apk";
    assertFalse(UpdateSource.trustedApk("https://evil.example/" + name, name));
    assertFalse(UpdateSource.trustedApk("https://github.com/other/iris/releases/download/v1/" + name, name));
    assertFalse(UpdateSource.trustedApk(BASE + "../x/" + name, name));
    assertFalse(UpdateSource.trustedApk(BASE + "other.apk", name));
    assertFalse(UpdateSource.trustedApk(BASE + "iris.exe", "iris.exe"));
    assertFalse(UpdateSource.trustedApk(BASE + "../" + name, "../" + name));
    assertFalse(UpdateSource.trustedApk(null, name));
  }

  @Test
  public void opensOnlyGithubAndVenmo() {
    assertTrue(UpdateSource.trustedLink("https://github.com/edwardlthompson/iris/releases"));
    assertTrue(UpdateSource.trustedLink("https://venmo.com/code?user_id=1857304970395648420"));
    assertFalse(UpdateSource.trustedLink("https://github.com.evil.example/"));
    assertFalse(UpdateSource.trustedLink("intent://x#Intent;end"));
  }
}
