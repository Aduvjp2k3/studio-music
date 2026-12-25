import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ANDROID_APP = path.join(ROOT, 'android', 'app');
const MAIN_DIR = path.join(ANDROID_APP, 'src', 'main');
const RES_DIR = path.join(MAIN_DIR, 'res');
const JAVA_PKG_DIR = path.join(MAIN_DIR, 'java', 'com', 'aduvjp2k3', 'yourmusic');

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

  const permissionsToAdd = [];
  if (!xml.includes('android.permission.INTERNET')) {
    permissionsToAdd.push('    <uses-permission android:name="android.permission.INTERNET" />');
  }
  if (!xml.includes('android.permission.READ_MEDIA_AUDIO')) {
    permissionsToAdd.push('    <uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />');
  }
  if (!xml.includes('android.permission.READ_EXTERNAL_STORAGE')) {
    permissionsToAdd.push(
      '    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    );
  }

  if (permissionsToAdd.length > 0) {
    xml = xml.replace(
      /<manifest\b([^>]*)>/,
      `<manifest$1>\n${permissionsToAdd.join('\n')}`,
    );
  }

  if (!xml.includes('android:usesCleartextTraffic')) {
    xml = xml.replace(
      /<application\b([^>]*)>/,
      `<application$1 android:usesCleartextTraffic="true">`,
    );
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log(
    '[prepare-android] Patched AndroidManifest.xml (INTERNET + READ_MEDIA_AUDIO + READ_EXTERNAL_STORAGE<=32 + usesCleartextTraffic)',
  );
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
      if (/^ic_launcher(_round|_foreground)?\.webp$/i.test(file)) {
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

  const valuesDir = path.join(RES_DIR, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  const bgXmlPath = path.join(valuesDir, 'ic_launcher_background.xml');
  fs.writeFileSync(
    bgXmlPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0D0D0E</color>\n</resources>\n`,
    'utf8',
  );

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

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const versionName = String(pkg.version || '1.1.0').trim();
  const parsedCode = Number(process.env.ANDROID_VERSION_CODE);
  const versionCode = Number.isFinite(parsedCode) && parsedCode >= 1 ? Math.floor(parsedCode) : 2;

  let gradle = fs.readFileSync(gradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);
  fs.writeFileSync(gradlePath, gradle, 'utf8');
  console.log(
    `[prepare-android] Set versionCode ${versionCode} & versionName "${versionName}" in app/build.gradle`,
  );
}

function patchDeviceMusicPlugin() {
  fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });
  const pluginPath = path.join(JAVA_PKG_DIR, 'DeviceMusicPlugin.java');

  const pluginJava = `package com.aduvjp2k3.yourmusic;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "DeviceMusic",
    permissions = {
        @Permission(
            alias = "mediaAudio",
            strings = { Manifest.permission.READ_MEDIA_AUDIO }
        ),
        @Permission(
            alias = "storage",
            strings = { Manifest.permission.READ_EXTERNAL_STORAGE }
        )
    }
)
public class DeviceMusicPlugin extends Plugin {
    private static final int MAX_TRACKS = 250;
    private static final int MAX_READ_BYTES = 45 * 1024 * 1024;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private String getAudioPermissionAlias() {
        return Build.VERSION.SDK_INT >= 33 ? "mediaAudio" : "storage";
    }

    @PluginMethod
    public void scanAudio(PluginCall call) {
        String alias = getAudioPermissionAlias();
        if (getPermissionState(alias) != PermissionState.GRANTED) {
            requestPermissionForAlias(alias, call, "scanPermissionCallback");
            return;
        }
        executeScan(call);
    }

    @PermissionCallback
    private void scanPermissionCallback(PluginCall call) {
        String alias = getAudioPermissionAlias();
        if (getPermissionState(alias) == PermissionState.GRANTED) {
            executeScan(call);
        } else {
            call.reject(
                "Audio permission denied. Allow Music & audio access in Android Settings to scan device MP3s.",
                "PERMISSION_DENIED"
            );
        }
    }

    private boolean isSupportedAudioName(String name) {
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".mp3")
            || lower.endsWith(".wav")
            || lower.endsWith(".m4a")
            || lower.endsWith(".ogg")
            || lower.endsWith(".flac")
            || lower.endsWith(".aac")
            || lower.endsWith(".opus");
    }

    private String cleanFolderName(String relativePath, String filePath) {
        if (relativePath != null && !relativePath.trim().isEmpty()) {
            String trimmed = relativePath.trim().replaceAll("^/+|/+$", "");
            if (!trimmed.isEmpty()) {
                String[] parts = trimmed.split("/");
                return parts[parts.length - 1];
            }
        }
        if (filePath != null && !filePath.trim().isEmpty()) {
            File parent = new File(filePath).getParentFile();
            if (parent != null && parent.getName() != null && !parent.getName().isEmpty()) {
                return parent.getName();
            }
        }
        return "Device";
    }

    private String cleanTitle(String title, String displayName) {
        if (title != null && !title.trim().isEmpty() && !"<unknown>".equalsIgnoreCase(title.trim())) {
            return title.trim();
        }
        if (displayName != null && !displayName.trim().isEmpty()) {
            String stripped = displayName.replaceFirst("\\\\.[^.]+$", "").replace('_', ' ').trim();
            if (!stripped.isEmpty()) return stripped;
        }
        return "Untitled Audio";
    }

    private void executeScan(PluginCall call) {
        executor.execute(() -> {
            JSArray tracks = new JSArray();
            SimpleDateFormat isoFormat = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
            isoFormat.setTimeZone(TimeZone.getTimeZone("UTC"));

            try {
                ContentResolver resolver = getContext().getContentResolver();
                Uri collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;

                List<String> projectionList = new ArrayList<>();
                projectionList.add(MediaStore.Audio.Media._ID);
                projectionList.add(MediaStore.Audio.Media.TITLE);
                projectionList.add(MediaStore.Audio.Media.ARTIST);
                projectionList.add(MediaStore.Audio.Media.ALBUM);
                projectionList.add(MediaStore.Audio.Media.DURATION);
                projectionList.add(MediaStore.Audio.Media.SIZE);
                projectionList.add(MediaStore.Audio.Media.MIME_TYPE);
                projectionList.add(MediaStore.Audio.Media.DATA);
                projectionList.add(MediaStore.Audio.Media.DISPLAY_NAME);
                projectionList.add(MediaStore.Audio.Media.IS_MUSIC);
                projectionList.add(MediaStore.Audio.Media.DATE_ADDED);
                if (Build.VERSION.SDK_INT >= 29) {
                    projectionList.add(MediaStore.Audio.Media.RELATIVE_PATH);
                }

                String[] projection = projectionList.toArray(new String[0]);
                String selection = MediaStore.Audio.Media.DURATION + " >= ?";
                String[] selectionArgs = new String[] { "5000" };
                String sortOrder = MediaStore.Audio.Media.DATE_ADDED + " DESC";

                try (Cursor cursor = resolver.query(collection, projection, selection, selectionArgs, sortOrder)) {
                    if (cursor != null) {
                        int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                        int titleCol = cursor.getColumnIndex(MediaStore.Audio.Media.TITLE);
                        int artistCol = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST);
                        int albumCol = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM);
                        int durCol = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION);
                        int sizeCol = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE);
                        int mimeCol = cursor.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE);
                        int dataCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATA);
                        int nameCol = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME);
                        int musicCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_MUSIC);
                        int dateCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_ADDED);
                        int relCol = Build.VERSION.SDK_INT >= 29
                            ? cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
                            : -1;

                        int count = 0;
                        while (cursor.moveToNext() && count < MAX_TRACKS) {
                            int isMusic = musicCol >= 0 ? cursor.getInt(musicCol) : 0;
                            String displayName = nameCol >= 0 ? cursor.getString(nameCol) : null;
                            String filePath = dataCol >= 0 ? cursor.getString(dataCol) : null;

                            if (isMusic == 0 && !isSupportedAudioName(displayName) && !isSupportedAudioName(filePath)) {
                                continue;
                            }

                            long mediaId = cursor.getLong(idCol);
                            long durationMs = durCol >= 0 ? cursor.getLong(durCol) : 0L;
                            if (durationMs < 5000L) continue;

                            long sizeBytes = sizeCol >= 0 ? cursor.getLong(sizeCol) : 0L;
                            String rawTitle = titleCol >= 0 ? cursor.getString(titleCol) : null;
                            String rawArtist = artistCol >= 0 ? cursor.getString(artistCol) : null;
                            String rawAlbum = albumCol >= 0 ? cursor.getString(albumCol) : null;
                            String mimeType = mimeCol >= 0 ? cursor.getString(mimeCol) : null;
                            long dateAddedSec = dateCol >= 0 ? cursor.getLong(dateCol) : 0L;
                            String relPath = relCol >= 0 ? cursor.getString(relCol) : null;

                            String artist = (rawArtist != null && !rawArtist.trim().isEmpty() && !"<unknown>".equalsIgnoreCase(rawArtist.trim()))
                                ? rawArtist.trim()
                                : "Unknown Artist";

                            String album = (rawAlbum != null && !rawAlbum.trim().isEmpty() && !"<unknown>".equalsIgnoreCase(rawAlbum.trim()))
                                ? rawAlbum.trim()
                                : "";

                            Uri contentUri = ContentUris.withAppendedId(collection, mediaId);
                            String createdAt = dateAddedSec > 0
                                ? isoFormat.format(new Date(dateAddedSec * 1000L))
                                : isoFormat.format(new Date());

                            JSObject item = new JSObject();
                            item.put("id", "device-" + mediaId);
                            item.put("title", cleanTitle(rawTitle, displayName));
                            item.put("artist", artist);
                            if (!album.isEmpty()) {
                                item.put("album", album);
                            }
                            item.put("duration", Math.max(1, Math.round(durationMs / 1000.0)));
                            item.put("sizeBytes", sizeBytes);
                            item.put("mimeType", (mimeType != null && !mimeType.isEmpty()) ? mimeType : "audio/mpeg");
                            item.put("path", filePath != null ? filePath : "");
                            item.put("contentUri", contentUri.toString());
                            item.put("folder", cleanFolderName(relPath, filePath));
                            item.put("createdAt", createdAt);

                            tracks.put(item);
                            count++;
                        }
                    }
                }

                JSObject result = new JSObject();
                result.put("tracks", tracks);
                call.resolve(result);
            } catch (Exception ex) {
                call.reject("Failed to scan device audio: " + ex.getMessage(), ex);
            }
        });
    }

    @PluginMethod
    public void readTrackData(PluginCall call) {
        String contentUriStr = call.getString("contentUri");
        String mimeType = call.getString("mimeType", "audio/mpeg");
        if (contentUriStr == null || contentUriStr.trim().isEmpty()) {
            call.reject("Missing contentUri");
            return;
        }

        executor.execute(() -> {
            try {
                Uri uri = Uri.parse(contentUriStr);
                ContentResolver resolver = getContext().getContentResolver();
                try (InputStream is = resolver.openInputStream(uri)) {
                    if (is == null) {
                        call.reject("Unable to open audio stream");
                        return;
                    }
                    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                    byte[] chunk = new byte[16384];
                    int total = 0;
                    int bytesRead;
                    while ((bytesRead = is.read(chunk)) != -1) {
                        total += bytesRead;
                        if (total > MAX_READ_BYTES) {
                            call.reject("Audio file exceeds 45MB direct stream buffer limit");
                            return;
                        }
                        buffer.write(chunk, 0, bytesRead);
                    }
                    String safeMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType : "audio/mpeg";
                    String encoded = Base64.encodeToString(buffer.toByteArray(), Base64.NO_WRAP);
                    JSObject result = new JSObject();
                    result.put("dataUrl", "data:" + safeMime + ";base64," + encoded);
                    call.resolve(result);
                }
            } catch (Exception ex) {
                call.reject("Failed to read audio stream: " + ex.getMessage(), ex);
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
`;

  fs.writeFileSync(pluginPath, pluginJava, 'utf8');
  console.log('[prepare-android] Generated DeviceMusicPlugin.java (MediaStore scanner + ContentResolver fallback)');
}

function patchMainActivityInsets() {
  fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });
  const activityPath = path.join(JAVA_PKG_DIR, 'MainActivity.java');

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
        registerPlugin(DeviceMusicPlugin.class);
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
    '[prepare-android] Patched MainActivity.java (registerPlugin(DeviceMusicPlugin) + Android 12-16 WindowInsets)',
  );
}

patchAndroidManifest();
patchLauncherIcons();
patchBuildGradle();
patchDeviceMusicPlugin();
patchMainActivityInsets();
console.log('[prepare-android] Android project preparation complete.');
