import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ANDROID_APP = path.join(ROOT, 'android', 'app');
const MAIN_DIR = path.join(ANDROID_APP, 'src', 'main');
const RES_DIR = path.join(MAIN_DIR, 'res');

const ICON_512 = path.join(ROOT, 'public', 'icons', 'icon-512.png');
const ICON_192 = path.join(ROOT, 'public', 'icons', 'icon-192.png');

function ensureExists(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing required ${label}: ${filePath}`);
  }
}

function patchAndroidManifest() {
  const manifestPath = path.join(MAIN_DIR, 'AndroidManifest.xml');
  ensureExists(manifestPath, 'AndroidManifest.xml');

  let xml = fs.readFileSync(manifestPath, 'utf8');

  if (!xml.includes('android.permission.INTERNET')) {
    xml = xml.replace(
      /<manifest\b([^>]*)>/,
      `<manifest$1>\n    <uses-permission android:name="android.permission.INTERNET" />`,
    );
  }

  if (!xml.includes('android:usesCleartextTraffic')) {
    xml = xml.replace(
      /<application\b([^>]*)>/,
      `<application$1 android:usesCleartextTraffic="true">`,
    );
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('[prepare-android] Patched AndroidManifest.xml (INTERNET + usesCleartextTraffic)');
}

function patchLauncherIcons() {
  ensureExists(ICON_512, '512px vinyl icon');
  ensureExists(ICON_192, '192px vinyl icon');
  ensureExists(RES_DIR, 'Android res directory');

  const entries = fs.readdirSync(RES_DIR, { withFileTypes: true });
  let replacedCount = 0;

  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('mipmap-')) continue;
    if (entry.name.includes('anydpi')) continue;

    const dirPath = path.join(RES_DIR, entry.name);
    const highDensity = entry.name.includes('xxhdpi') || entry.name.includes('xxxhdpi');
    const srcIcon = highDensity ? ICON_512 : ICON_192;

    const files = fs.readdirSync(dirPath);
    for (const file of files) {
      if (
        /^ic_launcher(_round|_foreground)?\.webp$/i.test(file)
      ) {
        fs.unlinkSync(path.join(dirPath, file));
      }
    }

    const targets = ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png'];
    for (const target of targets) {
      const dest = path.join(dirPath, target);
      if (fs.existsSync(dest) || target !== 'ic_launcher_foreground.png') {
        fs.copyFileSync(srcIcon, dest);
        replacedCount += 1;
      }
    }
  }

  // Ensure adaptive icon background matches anodized obsidian #0D0D0E
  const valuesDir = path.join(RES_DIR, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  const bgXmlPath = path.join(valuesDir, 'ic_launcher_background.xml');
  fs.writeFileSync(
    bgXmlPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0D0D0E</color>\n</resources>\n`,
    'utf8',
  );

  // If drawable/ic_launcher_background.xml exists (vector drawable), replace with solid obsidian #0D0D0E shape
  const drawableBg = path.join(RES_DIR, 'drawable', 'ic_launcher_background.xml');
  if (fs.existsSync(drawableBg)) {
    fs.writeFileSync(
      drawableBg,
      `<?xml version="1.0" encoding="utf-8"?>\n<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">\n    <solid android:color="#0D0D0E" />\n</shape>\n`,
      'utf8',
    );
  }

  console.log(
    `[prepare-android] Replaced ${replacedCount} mipmap launcher icons & set #0D0D0E adaptive background`,
  );
}

function patchBuildGradle() {
  const gradlePath = path.join(ANDROID_APP, 'build.gradle');
  if (!fs.existsSync(gradlePath)) {
    console.log('[prepare-android] build.gradle not found, skipping version patch');
    return;
  }

  let gradle = fs.readFileSync(gradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode 1');
  gradle = gradle.replace(/versionName\s+"[^"]*"/, 'versionName "1.0.0"');
  fs.writeFileSync(gradlePath, gradle, 'utf8');
  console.log('[prepare-android] Verified versionCode 1 & versionName "1.0.0" in app/build.gradle');
}

function patchMainActivityInsets() {
  const activityDir = path.join(MAIN_DIR, 'java', 'com', 'aduvjp2k3', 'yourmusic');
  fs.mkdirSync(activityDir, { recursive: true });
  const activityPath = path.join(activityDir, 'MainActivity.java');

  const javaSource = `package com.aduvjp2k3.yourmusic;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.parseColor("#F7F7F8"));
        getWindow().setNavigationBarColor(Color.parseColor("#0D0D0E"));

        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setBackgroundColor(Color.parseColor("#F7F7F8"));
            ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(content);
        }

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(true);
            controller.setAppearanceLightNavigationBars(false);
        }
    }
}
`;

  fs.writeFileSync(activityPath, javaSource, 'utf8');
  console.log(
    '[prepare-android] Patched MainActivity.java with Android 12-16 systemBars + displayCutout WindowInsets & light status bar icons',
  );
}

patchAndroidManifest();
patchLauncherIcons();
patchBuildGradle();
patchMainActivityInsets();
console.log('[prepare-android] Android project preparation complete.');
