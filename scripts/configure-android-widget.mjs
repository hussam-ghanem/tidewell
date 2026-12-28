import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const androidMain = path.join(rootDir, 'android', 'app', 'src', 'main');
if (!fs.existsSync(androidMain)) {
  console.error('Missing android/app/src/main. Run "npx cap add android" first.');
  process.exit(1);
}

const javaSrcDir = path.join(rootDir, 'android-widget', 'java');
const javaDestDir = path.join(androidMain, 'java', 'com', 'tidewell', 'app');
fs.mkdirSync(javaDestDir, {recursive: true});

for (const file of fs.readdirSync(javaSrcDir)) {
  if (file.endsWith('.java')) {
    fs.copyFileSync(path.join(javaSrcDir, file), path.join(javaDestDir, file));
  }
}

const resSrcDir = path.join(rootDir, 'android-widget', 'res');
const resDestDir = path.join(androidMain, 'res');
fs.cpSync(resSrcDir, resDestDir, {recursive: true, force: true});

// Register TidewellWidgetPlugin & apply Android system bar safe-area insets in MainActivity.java
const mainActivityPath = path.join(javaDestDir, 'MainActivity.java');
const mainActivityContent = `package com.tidewell.app;

import android.os.Bundle;
import android.view.View;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TidewellWidgetPlugin.class);
        registerPlugin(TidewellTrainingPlugin.class);
        super.onCreate(savedInstanceState);

        View content = findViewById(android.R.id.content);
        if (content != null) {
            ViewCompat.setOnApplyWindowInsetsListener(content, (v, windowInsets) -> {
                Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                        | WindowInsetsCompat.Type.ime()
                );
                v.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (!TidewellWidgetPlugin.isAtHomeRoot() && getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().post(() ->
                        getBridge().getWebView().evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('tidewell:android-back'));",
                            null
                        )
                    );
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
    }
}
`;
fs.writeFileSync(mainActivityPath, mainActivityContent, 'utf8');

// Google sign-in library used by TidewellTrainingPlugin
const gradlePath = path.join(rootDir, 'android', 'app', 'build.gradle');
let gradle = fs.readFileSync(gradlePath, 'utf8');
if (!gradle.includes('play-services-auth')) {
  gradle += '\ndependencies {\n    implementation "com.google.android.gms:play-services-auth:21.3.0"\n    implementation "com.google.android.gms:play-services-location:21.3.0"\n}\n';
  fs.writeFileSync(gradlePath, gradle, 'utf8');
}

// Sign with the permanent key when the workflow provides it
if (process.env.TIDEWELL_KEYSTORE && !gradle.includes('TIDEWELL_KEYSTORE')) {
  gradle += [
    '',
    'android {',
    '    signingConfigs {',
    '        debug {',
    '            storeFile file(System.getenv("TIDEWELL_KEYSTORE"))',
    '            storePassword "android"',
    '            keyAlias "androiddebugkey"',
    '            keyPassword "android"',
    '        }',
    '    }',
    '}',
    ''
  ].join('\n');
  fs.writeFileSync(gradlePath, gradle, 'utf8');
}

// Inject Android permissions, widget providers, and background notification receiver in AndroidManifest.xml
const manifestPath = path.join(androidMain, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');

const requiredPermissions = [
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.VIBRATE',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.WAKE_LOCK',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
];

const missingPerms = requiredPermissions.filter((perm) => !manifest.includes(perm));
if (!manifest.includes('android.intent.action.TTS_SERVICE')) {
  manifest = manifest.replace(
    '<application',
    '<queries>\n        <intent>\n            <action android:name="android.intent.action.TTS_SERVICE" />\n        </intent>\n    </queries>\n\n    <application'
  );
}
if (missingPerms.length > 0) {
  const permsBlock = missingPerms
    .map((perm) => `    <uses-permission android:name="${perm}" />`)
    .join('\n');
  manifest = manifest.replace('<application', `${permsBlock}\n\n    <application`);
}

const circleReceiverXml = `
        <receiver
            android:name=".TidewellCircleWidgetProvider"
            android:exported="true"
            android:label="Tidewell Circle (3x3)">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="com.tidewell.app.ACTION_WIDGET_LOG_CIRCLE_DEFAULT" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/tidewell_circle_widget_info" />
        </receiver>
`;

const receiversBlock = `
        <receiver
            android:name=".TidewellWidgetProvider"
            android:exported="true"
            android:label="Tidewell Hydration (4x2)">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="com.tidewell.app.ACTION_WIDGET_LOG_RICH" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/tidewell_widget_info" />
        </receiver>

        <receiver
            android:name=".TidewellCompactWidgetProvider"
            android:exported="true"
            android:label="Tidewell Quick Bar (4x1)">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="com.tidewell.app.ACTION_WIDGET_LOG_COMPACT" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/tidewell_compact_widget_info" />
        </receiver>
${circleReceiverXml}
        <receiver
            android:name=".TidewellNotificationReceiver"
            android:exported="false">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
                <action android:name="android.intent.action.DATE_CHANGED" />
            </intent-filter>
        </receiver>
`;

if (!manifest.includes('TidewellWidgetProvider')) {
  manifest = manifest.replace('</application>', `${receiversBlock}\n    </application>`);
} else {
  if (!manifest.includes('TidewellCircleWidgetProvider')) {
    manifest = manifest.replace('</application>', `${circleReceiverXml}\n    </application>`);
  } else {
    manifest = manifest.replace('android:label="Tidewell Circle (2x2)"', 'android:label="Tidewell Circle (3x3)"');
  }
  if (!manifest.includes('ACTION_WIDGET_LOG_RICH')) {
    manifest = manifest.replace(
      /(android:name="\.TidewellWidgetProvider"[\s\S]*?<intent-filter>)/,
      '$1\n                <action android:name="com.tidewell.app.ACTION_WIDGET_LOG_RICH" />'
    );
  }
  if (!manifest.includes('ACTION_WIDGET_LOG_COMPACT')) {
    manifest = manifest.replace(
      /(android:name="\.TidewellCompactWidgetProvider"[\s\S]*?<intent-filter>)/,
      '$1\n                <action android:name="com.tidewell.app.ACTION_WIDGET_LOG_COMPACT" />'
    );
  }
  if (!manifest.includes('ACTION_WIDGET_LOG_CIRCLE_DEFAULT')) {
    manifest = manifest.replace(
      /(android:name="\.TidewellCircleWidgetProvider"[\s\S]*?<intent-filter>)/,
      '$1\n                <action android:name="com.tidewell.app.ACTION_WIDGET_LOG_CIRCLE_DEFAULT" />'
    );
  }
  if (!manifest.includes('TidewellNotificationReceiver')) {
    manifest = manifest.replace(
      '</application>',
      `\n        <receiver\n            android:name=".TidewellNotificationReceiver"\n            android:exported="false">\n            <intent-filter>\n                <action android:name="android.intent.action.BOOT_COMPLETED" />\n                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />\n                <action android:name="android.intent.action.TIME_SET" />\n                <action android:name="android.intent.action.TIMEZONE_CHANGED" />\n                <action android:name="android.intent.action.DATE_CHANGED" />\n            </intent-filter>\n        </receiver>\n    </application>`
    );
  } else if (!manifest.includes('android.intent.action.TIME_SET')) {
    manifest = manifest.replace(
      /(android:name="\.TidewellNotificationReceiver"[\s\S]*?<intent-filter>)/,
      '$1\n                <action android:name="android.intent.action.TIME_SET" />\n                <action android:name="android.intent.action.TIMEZONE_CHANGED" />\n                <action android:name="android.intent.action.DATE_CHANGED" />'
    );
  }
}

fs.writeFileSync(manifestPath, manifest, 'utf8');

console.log('Configured Tidewell native Android widgets, background alarms, permissions, and Capacitor plugin successfully.');
