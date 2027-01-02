package com.edwardlthompson.iris;

import android.content.Context;
import android.media.AudioAttributes;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Log;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Read-aloud with the phone's own text-to-speech engine. The WebView has no speech synthesis of its own, so the
 * web app reads through IrisLinkPlugin, which uses this. The audio channel (media, notification, alarm or
 * accessibility) is set per utterance. Callbacks run on the main thread.
 */
final class IrisSpeaker {
  /** Timing log for the read-aloud checks: queue, start and finish of each utterance, keyed by its id. */
  private static final String TAG = "IrisSpeaker";
  /** Called once per utterance. error is null when it finished, "stopped" when it was stopped, else a reason. */
  interface Done {
    void finished(String error);
  }

  /** Called when the engine is ready (ok) or has failed to start. */
  interface Ready {
    void ready(boolean ok);
  }

  /** Called with the engine's voices, or an error. */
  interface Voices {
    void got(List<Voice> voices, String error);
  }

  private final Context context;
  private final Handler main = new Handler(Looper.getMainLooper());
  private final List<Ready> waiting = new ArrayList<>();
  private final Map<String, Done> pending = new HashMap<>();
  /** Runs when the engine begins to say an utterance, by its id. Only set for utterances that ask for it. */
  private final Map<String, Runnable> startHandlers = new HashMap<>();
  private TextToSpeech tts;
  private boolean ready;
  private int seq;

  IrisSpeaker(Context context) {
    this.context = context.getApplicationContext();
  }

  /** The audio attributes for a channel id from the web app. Unknown ids use the media channel. */
  static AudioAttributes attributesFor(String channel) {
    int usage;
    switch (channel == null ? "" : channel) {
      case "notification":
        usage = AudioAttributes.USAGE_NOTIFICATION;
        break;
      case "alarm":
        usage = AudioAttributes.USAGE_ALARM;
        break;
      case "accessibility":
        usage = AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY;
        break;
      default:
        usage = AudioAttributes.USAGE_MEDIA;
    }
    return new AudioAttributes.Builder()
        .setUsage(usage)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build();
  }

  /**
   * Runs r on the main thread, in the order the calls were made. Speak and stop both change the pending map, so
   * they must not interleave: a stop never finishes an utterance that was queued after it.
   */
  private void onMain(Runnable r) {
    if (Looper.myLooper() == Looper.getMainLooper()) {
      r.run();
    } else {
      main.post(r);
    }
  }

  /** Runs r once the engine is up. Starts the engine on the first call. */
  void withEngine(Ready r) {
    if (ready && tts != null) {
      r.ready(true);
      return;
    }
    waiting.add(r);
    if (tts != null) return;
    tts = new TextToSpeech(context, status -> main.post(() -> onInit(status == TextToSpeech.SUCCESS)));
  }

  private void onInit(boolean ok) {
    ready = ok && tts != null;
    if (ready) {
      tts.setOnUtteranceProgressListener(listener);
    } else if (tts != null) {
      tts.shutdown();
      tts = null;
    }
    List<Ready> list = new ArrayList<>(waiting);
    waiting.clear();
    for (Ready r : list) r.ready(ready);
  }

  private final UtteranceProgressListener listener =
      new UtteranceProgressListener() {
        @Override
        public void onStart(String utteranceId) {
          Log.i(TAG, "start " + utteranceId + " at " + SystemClock.elapsedRealtime());
          main.post(
              () -> {
                Runnable started = startHandlers.remove(utteranceId);
                if (started != null) started.run();
              });
        }

        @Override
        public void onDone(String utteranceId) {
          finish(utteranceId, null);
        }

        @Override
        public void onError(String utteranceId) {
          finish(utteranceId, "error");
        }

        @Override
        public void onError(String utteranceId, int errorCode) {
          finish(utteranceId, "error-" + errorCode);
        }

        @Override
        public void onStop(String utteranceId, boolean interrupted) {
          finish(utteranceId, "stopped");
        }
      };

  private void finish(String utteranceId, String error) {
    Log.i(TAG, "finish " + utteranceId + " " + (error == null ? "ok" : error) + " at " + SystemClock.elapsedRealtime());
    main.post(
        () -> {
          startHandlers.remove(utteranceId);
          Done d = pending.remove(utteranceId);
          if (d != null) d.finished(error);
        });
  }

  /** Speaks text on the given channel with the named voice and speech rate (1.0f default). */
  void speak(String text, String channel, String voiceName, Done done) {
    speak(text, channel, voiceName, 1.0f, null, done);
  }

  void speak(String text, String channel, String voiceName, float rate, Done done) {
    speak(text, channel, voiceName, rate, null, done);
  }

  /**
   * Speaks text as above. `started` runs on the main thread when the engine begins to say this utterance, so the web app can
   * start its text with the voice. Null means no notice.
   */
  void speak(String text, String channel, String voiceName, float rate, Runnable started, Done done) {
    float safeRate = (Float.isNaN(rate) || Float.isInfinite(rate)) ? 1.0f : Math.max(0.5f, Math.min(3.0f, rate));
    onMain(
        () ->
            withEngine(
                ok -> {
                  if (!ok) {
                    done.finished("no-engine");
                    return;
                  }
                  tts.setAudioAttributes(attributesFor(channel));
                  setVoice(voiceName);
                  tts.setSpeechRate(safeRate);
                  String id = "iris-" + (++seq);
                  Log.i(TAG, "queue " + id + " chars=" + text.length() + " rate=" + safeRate + " channel=" + channel
                      + " at " + SystemClock.elapsedRealtime());
                  pending.put(id, done);
                  if (started != null) startHandlers.put(id, started);
                  if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) {
                    pending.remove(id);
                    startHandlers.remove(id);
                    done.finished("error");
                  }
                }));
  }

  private void setVoice(String name) {
    if (name == null || name.isEmpty()) return;
    Set<Voice> all = tts.getVoices();
    if (all == null) return;
    for (Voice v : all) {
      if (v != null && name.equals(v.getName())) {
        tts.setVoice(v);
        return;
      }
    }
  }

  /** Stops what is being said now. Each waiting utterance is finished as "stopped". */
  void stop() {
    onMain(
        () -> {
          if (tts != null && ready) tts.stop();
          List<Done> left = new ArrayList<>(pending.values());
          pending.clear();
          startHandlers.clear();
          for (Done d : left) d.finished("stopped");
        });
  }

  /** The engine's voices, for the Voice list. */
  void listVoices(Voices cb) {
    onMain(
        () ->
            withEngine(
                ok -> {
                  if (!ok) {
                    cb.got(new ArrayList<>(), "no-engine");
                    return;
                  }
                  Set<Voice> all = tts.getVoices();
                  cb.got(all == null ? new ArrayList<>() : new ArrayList<>(all), null);
                }));
  }

  /** Releases the engine. Called when the plugin is destroyed. */
  void close() {
    pending.clear();
    startHandlers.clear();
    waiting.clear();
    if (tts != null) tts.shutdown();
    tts = null;
    ready = false;
  }
}
