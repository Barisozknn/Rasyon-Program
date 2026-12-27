package com.rasyometri.app;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

/**
 * Yerel Android SpeechRecognizer Capacitor eklentisi.
 * Android System WebView'da webkitSpeechRecognition güvenilir çalışmadığından
 * yerel ses tanıma ve 3 sn sessizlikte otomatik kapanma desteği sağlar.
 */
@CapacitorPlugin(
    name = "NativeSpeech",
    permissions = {
        @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone")
    }
)
public class NativeSpeechPlugin extends Plugin {

    private static final long INITIAL_SILENCE_MS = 3000L;
    private static final long POST_SPEECH_SILENCE_MS = 2000L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private SpeechRecognizer speechRecognizer;
    private boolean isListening = false;
    private boolean receivedSpeech = false;
    private String lastPartialText = "";

    private final Runnable silenceStopRunnable = () -> {
        if (isListening) {
            stopRecognizerInternal(true);
        }
    };

    @PluginMethod
    public void isAvailable(PluginCall call) {
        mainHandler.post(() -> {
            boolean available = SpeechRecognizer.isRecognitionAvailable(getContext());
            JSObject ret = new JSObject();
            ret.put("available", available);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "microphonePermsCallback");
            return;
        }
        startListeningOnMain(call);
    }

    @PermissionCallback
    private void microphonePermsCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            startListeningOnMain(call);
        } else {
            call.reject("Mikrofon izni verilmedi.", "PERMISSION_DENIED");
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        mainHandler.post(() -> {
            stopRecognizerInternal(true);
            call.resolve();
        });
    }

    private void startListeningOnMain(PluginCall call) {
        final String language = call.getString("language", "tr-TR");
        final long initialSilenceMs = call.getInt("initialSilenceMs", (int) INITIAL_SILENCE_MS);

        mainHandler.post(() -> {
            try {
                if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                    call.reject("Bu cihazda ses tanıma servisi kullanılamıyor.", "SERVICE_UNAVAILABLE");
                    return;
                }

                // Önceki oturum varsa temizle
                destroyRecognizerInternal();

                receivedSpeech = false;
                lastPartialText = "";
                isListening = true;

                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                speechRecognizer.setRecognitionListener(new RecognitionListener() {
                    @Override
                    public void onReadyForSpeech(Bundle params) {
                        emitListeningState("started");
                        scheduleSilenceStop(initialSilenceMs);
                    }

                    @Override
                    public void onBeginningOfSpeech() {
                        receivedSpeech = true;
                        scheduleSilenceStop(POST_SPEECH_SILENCE_MS + 1500L);
                    }

                    @Override
                    public void onRmsChanged(float rmsdB) {
                        // Ses seviyesi değişimi (gerekirse ileride görselleştirilebilir)
                    }

                    @Override
                    public void onBufferReceived(byte[] buffer) {}

                    @Override
                    public void onEndOfSpeech() {
                        scheduleSilenceStop(1500L);
                    }

                    @Override
                    public void onError(int error) {
                        mainHandler.removeCallbacks(silenceStopRunnable);
                        boolean wasListening = isListening;
                        String fallbackPartial = lastPartialText;
                        destroyRecognizerInternal();

                        // 6 = ERROR_SPEECH_TIMEOUT, 7 = ERROR_NO_MATCH -> sessizlikte normal kapanış
                        if (error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT || error == SpeechRecognizer.ERROR_NO_MATCH) {
                            if (fallbackPartial != null && !fallbackPartial.trim().isEmpty()) {
                                JSObject fin = new JSObject();
                                fin.put("text", fallbackPartial.trim());
                                notifyListeners("finalResults", fin);
                            }
                            if (wasListening) {
                                emitListeningState("stopped");
                            }
                            return;
                        }

                        JSObject errObj = new JSObject();
                        errObj.put("code", error);
                        errObj.put("message", mapErrorMessage(error));
                        notifyListeners("speechError", errObj);
                        if (wasListening) {
                            emitListeningState("stopped");
                        }
                    }

                    @Override
                    public void onResults(Bundle results) {
                        mainHandler.removeCallbacks(silenceStopRunnable);
                        ArrayList<String> matches = results != null
                            ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            : null;
                        String text = (matches != null && !matches.isEmpty()) ? matches.get(0) : lastPartialText;
                        destroyRecognizerInternal();
                        if (text != null && !text.trim().isEmpty()) {
                            JSObject res = new JSObject();
                            res.put("text", text.trim());
                            notifyListeners("finalResults", res);
                        }
                        emitListeningState("stopped");
                    }

                    @Override
                    public void onPartialResults(Bundle partialResults) {
                        ArrayList<String> matches = partialResults != null
                            ? partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            : null;
                        if (matches != null && !matches.isEmpty()) {
                            String text = matches.get(0);
                            if (text != null && !text.trim().isEmpty()) {
                                receivedSpeech = true;
                                lastPartialText = text;
                                JSObject res = new JSObject();
                                res.put("text", text);
                                notifyListeners("partialResults", res);
                                scheduleSilenceStop(POST_SPEECH_SILENCE_MS);
                            }
                        }
                    }

                    @Override
                    public void onEvent(int eventType, Bundle params) {}
                });

                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language);
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, POST_SPEECH_SILENCE_MS);
                intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, POST_SPEECH_SILENCE_MS);
                intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, initialSilenceMs);

                speechRecognizer.startListening(intent);
                // onReadyForSpeech gecikirse de 3 sn sessizlik zamanlayıcısı devrede olsun
                scheduleSilenceStop(initialSilenceMs + 400L);
                emitListeningState("started");
                call.resolve();
            } catch (Exception ex) {
                destroyRecognizerInternal();
                call.reject("Ses tanıma başlatılamadı: " + ex.getMessage(), "START_FAILED");
            }
        });
    }

    private void scheduleSilenceStop(long delayMs) {
        mainHandler.removeCallbacks(silenceStopRunnable);
        mainHandler.postDelayed(silenceStopRunnable, Math.max(1000L, delayMs));
    }

    private void stopRecognizerInternal(boolean emitStopped) {
        mainHandler.removeCallbacks(silenceStopRunnable);
        boolean wasListening = isListening;
        String pendingText = lastPartialText;
        if (speechRecognizer != null) {
            try {
                speechRecognizer.stopListening();
            } catch (Exception ignored) {}
            try {
                speechRecognizer.cancel();
            } catch (Exception ignored) {}
            try {
                speechRecognizer.destroy();
            } catch (Exception ignored) {}
            speechRecognizer = null;
        }
        isListening = false;
        receivedSpeech = false;
        lastPartialText = "";

        if (pendingText != null && !pendingText.trim().isEmpty()) {
            JSObject fin = new JSObject();
            fin.put("text", pendingText.trim());
            notifyListeners("finalResults", fin);
        }
        if (emitStopped && wasListening) {
            emitListeningState("stopped");
        }
    }

    private void destroyRecognizerInternal() {
        mainHandler.removeCallbacks(silenceStopRunnable);
        if (speechRecognizer != null) {
            try {
                speechRecognizer.cancel();
            } catch (Exception ignored) {}
            try {
                speechRecognizer.destroy();
            } catch (Exception ignored) {}
            speechRecognizer = null;
        }
        isListening = false;
        receivedSpeech = false;
        lastPartialText = "";
    }

    private void emitListeningState(String status) {
        JSObject payload = new JSObject();
        payload.put("status", status);
        notifyListeners("listeningState", payload);
    }

    private String mapErrorMessage(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_AUDIO:
                return "Mikrofon sesi kaydedilemedi.";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "Mikrofon izni gerekli.";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "Ses tanıma için internet bağlantısı gerekli.";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                return "Ses tanıma servisi şu an meşgul, tekrar deneyin.";
            case SpeechRecognizer.ERROR_SERVER:
                return "Ses tanıma sunucusuna ulaşılamadı.";
            default:
                return "Ses tanıma başlatılamadı (kod: " + error + ").";
        }
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.post(this::destroyRecognizerInternal);
        super.handleOnDestroy();
    }
}
