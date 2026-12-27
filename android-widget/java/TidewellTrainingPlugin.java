package com.tidewell.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.speech.tts.TextToSpeech;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;

/** Voice counting, keeping the screen on, and Google sign-in for Drive backup. */
@CapacitorPlugin(name = "TidewellTraining", requestCodes = {TidewellTrainingPlugin.GOOGLE_REQUEST})
public class TidewellTrainingPlugin extends Plugin {
    static final int GOOGLE_REQUEST = 4711;
    private static final String DRIVE_APPDATA = "https://www.googleapis.com/auth/drive.appdata";

    private TextToSpeech tts;
    private boolean ttsReady = false;
    private PluginCall googleCall;

    @Override
    public void load() {
        tts = new TextToSpeech(getContext(), status -> ttsReady = status == TextToSpeech.SUCCESS);
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (ttsReady && text != null && !text.isEmpty()) {
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "tidewell");
        }
        call.resolve();
    }

    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        Activity activity = getActivity();
        activity.runOnUiThread(() -> {
            if (on) {
                activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } else {
                activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }
        });
        call.resolve();
    }

    /** Shows the Google account chooser the first time, then returns a short-lived access token. */
    @PluginMethod
    public void googleSignIn(PluginCall call) {
        AuthorizationRequest request = AuthorizationRequest.builder()
                .setRequestedScopes(Collections.singletonList(new Scope(DRIVE_APPDATA)))
                .build();
        Identity.getAuthorizationClient(getActivity())
                .authorize(request)
                .addOnSuccessListener(result -> {
                    PendingIntent pending = result.getPendingIntent();
                    if (result.hasResolution() && pending != null) {
                        googleCall = call;
                        try {
                            getActivity().startIntentSenderForResult(
                                    pending.getIntentSender(), GOOGLE_REQUEST, null, 0, 0, 0);
                        } catch (Exception e) {
                            googleCall = null;
                            call.reject("Could not open Google sign-in: " + e.getMessage());
                        }
                    } else {
                        finishGoogle(call, result);
                    }
                })
                .addOnFailureListener(e -> call.reject("Google sign-in failed: " + e.getMessage()));
    }

    @Override
    protected void handleOnActivityResult(int requestCode, int resultCode, Intent data) {
        super.handleOnActivityResult(requestCode, resultCode, data);
        if (requestCode != GOOGLE_REQUEST || googleCall == null) {
            return;
        }
        PluginCall call = googleCall;
        googleCall = null;
        try {
            finishGoogle(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(data));
        } catch (ApiException e) {
            call.reject("Google sign-in was not completed (code " + e.getStatusCode() + ")");
        }
    }

    private void finishGoogle(PluginCall call, AuthorizationResult result) {
        if (result.getAccessToken() == null) {
            call.reject("Google did not return access");
            return;
        }
        JSObject out = new JSObject();
        out.put("accessToken", result.getAccessToken());
        call.resolve(out);
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) {
            tts.shutdown();
        }
    }
}
