package com.tidewell.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import com.google.android.gms.auth.GoogleAuthUtil;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import android.provider.Settings;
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
import com.google.android.gms.common.api.ResolvableApiException;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.LocationSettingsRequest;
import com.google.android.gms.location.Priority;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;

/** Voice counting, keeping the screen on, and Google sign-in for Drive backup. */
@CapacitorPlugin(name = "TidewellTraining", requestCodes = {TidewellTrainingPlugin.GOOGLE_REQUEST, TidewellTrainingPlugin.LOCATION_REQUEST})
public class TidewellTrainingPlugin extends Plugin {
    static final int GOOGLE_REQUEST = 4711;
    static final int LOCATION_REQUEST = 4712;
    private static final String DRIVE_APPDATA = "https://www.googleapis.com/auth/drive.appdata";

    private TextToSpeech tts;
    private boolean ttsReady = false;
    private PluginCall googleCall;
    private PluginCall locationCall;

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
                    if (result.hasResolution() && Boolean.TRUE.equals(call.getBoolean("silent", false))) {
                        call.reject("Sign-in needed");
                    } else if (result.hasResolution() && pending != null) {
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
        if (requestCode == LOCATION_REQUEST && locationCall != null) {
            PluginCall waiting = locationCall;
            locationCall = null;
            if (resultCode == Activity.RESULT_OK) {
                waiting.resolve();
            } else {
                waiting.reject("Location stayed off");
            }
            return;
        }
        if (requestCode != GOOGLE_REQUEST || googleCall == null) {
            return;
        }
        PluginCall call = googleCall;
        googleCall = null;
        try {
            finishGoogle(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(data));
        } catch (ApiException e) {
            call.reject("Google sign-in was not completed (code " + e.getStatusCode() + "): " + e.getMessage());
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

    @PluginMethod
    public void googleSignOut(PluginCall call) {
        final String token = call.getString("token", "");
        final Context context = getContext().getApplicationContext();
        new Thread(() -> {
            try {
                GoogleAuthUtil.clearToken(context, token);
                HttpURLConnection http = (HttpURLConnection) new URL("https://oauth2.googleapis.com/revoke").openConnection();
                http.setRequestMethod("POST");
                http.setDoOutput(true);
                http.setConnectTimeout(10000);
                http.setReadTimeout(10000);
                http.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                try (OutputStream out = http.getOutputStream()) {
                    out.write(("token=" + URLEncoder.encode(token, "UTF-8")).getBytes("UTF-8"));
                }
                int status = http.getResponseCode();
                http.disconnect();
                if (status == 200) {
                    call.resolve();
                } else {
                    call.reject("Google could not log out (" + status + "). Try again.");
                }
            } catch (Exception e) {
                call.reject("Could not log out. Check your internet and try again.");
            }
        }).start();
    }

    @PluginMethod
    public void onWifi(PluginCall call) {
        ConnectivityManager manager = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        Network network = manager == null ? null : manager.getActiveNetwork();
        NetworkCapabilities capabilities = network == null ? null : manager.getNetworkCapabilities(network);
        JSObject out = new JSObject();
        out.put("wifi", capabilities != null && capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI));
        call.resolve(out);
    }

    /** Shows Android's own "turn on location?" pop-up when location is switched off. */
    @PluginMethod
    public void ensureLocationOn(PluginCall call) {
        LocationSettingsRequest request = new LocationSettingsRequest.Builder()
                .addLocationRequest(new LocationRequest.Builder(Priority.PRIORITY_BALANCED_POWER_ACCURACY, 10000L).build())
                .setAlwaysShow(true)
                .build();
        LocationServices.getSettingsClient(getActivity())
                .checkLocationSettings(request)
                .addOnSuccessListener(ok -> call.resolve())
                .addOnFailureListener(e -> {
                    try {
                        if (e instanceof ResolvableApiException) {
                            locationCall = call;
                            ((ResolvableApiException) e).startResolutionForResult(getActivity(), LOCATION_REQUEST);
                            return;
                        }
                        getActivity().startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
                    } catch (Exception ignored) {
                        locationCall = null;
                    }
                    call.reject("Location is off");
                });
    }

    /** The two values Google's Android sign-in client must match. */
    @PluginMethod
    public void appIdentity(PluginCall call) {
        try {
            String name = getContext().getPackageName();
            android.content.pm.PackageInfo info = getContext().getPackageManager()
                    .getPackageInfo(name, android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES);
            byte[] cert = info.signingInfo.getApkContentsSigners()[0].toByteArray();
            StringBuilder sha1 = new StringBuilder();
            for (byte b : java.security.MessageDigest.getInstance("SHA-1").digest(cert)) {
                if (sha1.length() > 0) sha1.append(':');
                sha1.append(String.format(java.util.Locale.US, "%02X", b & 0xff));
            }
            JSObject out = new JSObject();
            out.put("packageName", name);
            out.put("sha1", sha1.toString());
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Could not read the app signature");
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) {
            tts.shutdown();
        }
    }
}
