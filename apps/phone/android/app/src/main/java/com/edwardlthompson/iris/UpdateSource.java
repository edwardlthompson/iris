package com.edwardlthompson.iris;

import java.util.regex.Pattern;

/** What the in-app updater may download and which links it may open. Mirrors update-model.js. */
final class UpdateSource {
  static final String DOWNLOAD_PREFIX = "https://github.com/edwardlthompson/iris/releases/download/";

  private static final Pattern NAME = Pattern.compile("[A-Za-z0-9._-]{1,120}\\.apk");
  private static final Pattern PATH = Pattern.compile("[A-Za-z0-9._/-]+");
  private static final String[] LINKS = {
    "https://github.com/edwardlthompson/iris/", "https://venmo.com/", "https://account.venmo.com/",
  };

  private UpdateSource() {}

  /** A plain APK file name, and its URL in this repo's release downloads. */
  static boolean trustedApk(String url, String name) {
    if (url == null || name == null || !NAME.matcher(name).matches() || name.startsWith(".")) return false;
    if (!url.startsWith(DOWNLOAD_PREFIX) || !url.endsWith("/" + name)) return false;
    String rest = url.substring(DOWNLOAD_PREFIX.length());
    return PATH.matcher(rest).matches() && !rest.contains("..");
  }

  /** This project on GitHub, or Venmo. */
  static boolean trustedLink(String url) {
    if (url == null || url.length() > 300) return false;
    for (String prefix : LINKS) if (url.startsWith(prefix)) return true;
    return false;
  }
}
