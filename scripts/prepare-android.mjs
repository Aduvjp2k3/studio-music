import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ANDROID_ROOT = path.join(ROOT, 'android');
const ANDROID_APP = path.join(ANDROID_ROOT, 'app');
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

  const requiredPermissions = [
    ['android.permission.INTERNET', '    <uses-permission android:name="android.permission.INTERNET" />'],
    ['android.permission.READ_MEDIA_AUDIO', '    <uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />'],
    ['android.permission.READ_MEDIA_VIDEO', '    <uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />'],
    [
      'android.permission.READ_EXTERNAL_STORAGE',
      '    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    ],
    [
      'android.permission.FOREGROUND_SERVICE"',
      '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    ],
    [
      'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
    ],
    [
      'android.permission.POST_NOTIFICATIONS',
      '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    ],
    [
      'android.permission.WAKE_LOCK',
      '    <uses-permission android:name="android.permission.WAKE_LOCK" />',
    ],
  ];

  const permissionsToAdd = requiredPermissions
    .filter(([marker]) => !xml.includes(marker))
    .map(([, tag]) => tag);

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

  if (!xml.includes('android:extractNativeLibs')) {
    xml = xml.replace(
      /<application\b([^>]*)>/,
      `<application$1 android:extractNativeLibs="true">`,
    );
  }

  if (!xml.includes('android:hardwareAccelerated')) {
    xml = xml.replace(
      /<application\b([^>]*)>/,
      `<application$1 android:hardwareAccelerated="true">`,
    );
  }

  if (!xml.includes('android.intent.action.SEND')) {
    const shareFilter =
      '\n            <intent-filter>\n' +
      '                <action android:name="android.intent.action.SEND" />\n' +
      '                <category android:name="android.intent.category.DEFAULT" />\n' +
      '                <data android:mimeType="text/plain" />\n' +
      '            </intent-filter>\n        </activity>';
    xml = xml.replace('</activity>', shareFilter);
  }

  if (!xml.includes('android:name=".MediaPlaybackService"')) {
    const serviceDecl =
      '\n        <service\n' +
      '            android:name=".MediaPlaybackService"\n' +
      '            android:exported="false"\n' +
      '            android:stopWithTask="false"\n' +
      '            android:foregroundServiceType="mediaPlayback" />\n';
    xml = xml.replace('</application>', `${serviceDecl}    </application>`);
  } else if (!xml.includes('android:stopWithTask="false"')) {
    xml = xml.replace(
      'android:name=".MediaPlaybackService"',
      'android:name=".MediaPlaybackService"\n            android:stopWithTask="false"',
    );
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log(
    '[prepare-android] Patched AndroidManifest.xml (Audio, ForegroundService mediaPlayback, extractNativeLibs, MediaPlaybackService)',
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
  const rootGradlePath = path.join(ANDROID_ROOT, 'build.gradle');
  if (fs.existsSync(rootGradlePath)) {
    let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
    if (!rootGradle.includes('mavenCentral()')) {
      rootGradle = rootGradle.replace(/repositories\s*\{/g, 'repositories {\n        mavenCentral()');
      fs.writeFileSync(rootGradlePath, rootGradle, 'utf8');
    }
  }

  const gradlePath = path.join(ANDROID_APP, 'build.gradle');
  if (!fs.existsSync(gradlePath)) {
    console.log('[prepare-android] build.gradle not found, skipping patch');
    return;
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const versionName = String(process.env.APP_VERSION || pkg.version || '1.3.0')
    .trim()
    .replace(/^v/i, '');
  const parsedCode = Number(process.env.ANDROID_VERSION_CODE);
  const versionCode = Number.isFinite(parsedCode) && parsedCode >= 1 ? Math.floor(parsedCode) : 3;

  let gradle = fs.readFileSync(gradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

  // Add ABI filters inside defaultConfig for compact ARM64 + ARMv7 universal Android APK
  if (!gradle.includes("abiFilters 'arm64-v8a', 'armeabi-v7a'")) {
    gradle = gradle.replace(
      /(versionName\s+"[^"]*")/,
      `$1\n        ndk {\n            abiFilters 'arm64-v8a', 'armeabi-v7a'\n        }`,
    );
  }

  // Required by youtubedl-android on AGP 8+ so Python/yt-dlp/ffmpeg native binaries extract cleanly
  if (!gradle.includes('useLegacyPackaging = true')) {
    gradle = gradle.replace(
      /buildTypes\s*\{/,
      `packaging {\n        jniLibs {\n            useLegacyPackaging = true\n        }\n    }\n    buildTypes {`,
    );
  }

  // Add embedded on-device youtubedl-android (yt-dlp + ffmpeg) dependencies
  if (!gradle.includes('io.github.junkfood02.youtubedl-android:library:0.18.1')) {
    gradle = gradle.replace(
      /dependencies\s*\{/,
      `dependencies {\n    implementation 'io.github.junkfood02.youtubedl-android:library:0.18.1'\n    implementation 'io.github.junkfood02.youtubedl-android:ffmpeg:0.18.1'`,
    );
  }

  fs.writeFileSync(gradlePath, gradle, 'utf8');
  console.log(
    `[prepare-android] Patched app/build.gradle (versionCode ${versionCode}, versionName "${versionName}", abiFilters, useLegacyPackaging, youtubedl-android:0.18.1 + ffmpeg:0.18.1)`,
  );
}

function patchDeviceMusicPlugin() {
  fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });
  const pluginPath = path.join(JAVA_PKG_DIR, 'DeviceMusicPlugin.java');

  const pluginJava = `package com.aduvjp2k3.yourmusic;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Size;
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
import java.io.FileOutputStream;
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

    private void saveScaledJpeg(Bitmap src, File dest) {
        if (src == null) return;
        Bitmap toSave = src;
        try {
            int w = src.getWidth();
            int h = src.getHeight();
            int maxDim = Math.max(w, h);
            if (maxDim > 360 && w > 0 && h > 0) {
                float scale = 360f / maxDim;
                toSave = Bitmap.createScaledBitmap(
                    src,
                    Math.max(1, Math.round(w * scale)),
                    Math.max(1, Math.round(h * scale)),
                    true
                );
            }
            try (FileOutputStream fos = new FileOutputStream(dest)) {
                toSave.compress(Bitmap.CompressFormat.JPEG, 85, fos);
                fos.flush();
            }
        } catch (Exception ignored) {
        } finally {
            if (toSave != src && !toSave.isRecycled()) {
                toSave.recycle();
            }
            if (!src.isRecycled()) {
                src.recycle();
            }
        }
    }

    private String extractAndCacheCover(Context ctx, long mediaId, Uri contentUri, File artCacheDir) {
        File artFile = new File(artCacheDir, "art_" + mediaId + ".jpg");
        if (artFile.exists() && artFile.length() > 128L) {
            return artFile.getAbsolutePath();
        }

        // 1) Try embedded ID3 / MP4 / FLAC picture via MediaMetadataRetriever
        byte[] embedded = null;
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(ctx, contentUri);
            embedded = mmr.getEmbeddedPicture();
        } catch (Exception ignored) {
        } finally {
            try {
                mmr.release();
            } catch (Exception ignored) {
            }
        }

        if (embedded != null && embedded.length > 0) {
            try {
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(embedded, 0, embedded.length, bounds);
                int sample = 1;
                int maxRaw = Math.max(bounds.outWidth, bounds.outHeight);
                while (maxRaw / sample > 720) {
                    sample *= 2;
                }
                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inSampleSize = sample;
                Bitmap bmp = BitmapFactory.decodeByteArray(embedded, 0, embedded.length, opts);
                if (bmp != null) {
                    saveScaledJpeg(bmp, artFile);
                }
            } catch (Exception ignored) {
            }
        }

        // 2) Fallback on Android 10+ via ContentResolver.loadThumbnail
        if ((!artFile.exists() || artFile.length() <= 128L) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                Bitmap thumb = ctx.getContentResolver().loadThumbnail(contentUri, new Size(360, 360), null);
                if (thumb != null) {
                    saveScaledJpeg(thumb, artFile);
                }
            } catch (Exception ignored) {
            }
        }

        return (artFile.exists() && artFile.length() > 128L) ? artFile.getAbsolutePath() : "";
    }

    private void executeScan(PluginCall call) {
        executor.execute(() -> {
            JSArray tracks = new JSArray();
            SimpleDateFormat isoFormat = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
            isoFormat.setTimeZone(TimeZone.getTimeZone("UTC"));
            File artCacheDir = new File(getContext().getCacheDir(), "track-art");
            if (!artCacheDir.exists()) {
                artCacheDir.mkdirs();
            }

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
                            String coverPath = extractAndCacheCover(getContext(), mediaId, contentUri, artCacheDir);
                            if (!coverPath.isEmpty()) {
                                item.put("coverPath", coverPath);
                            }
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
  console.log('[prepare-android] Generated DeviceMusicPlugin.java');
}

function patchNativeDownloaderPlugin() {
  fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });
  const pluginPath = path.join(JAVA_PKG_DIR, 'NativeDownloaderPlugin.java');

  const pluginJava = `package com.aduvjp2k3.yourmusic;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.yausername.ffmpeg.FFmpeg;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.youtubedl_android.YoutubeDLResponse;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import kotlin.Unit;
import kotlin.jvm.functions.Function3;
import org.json.JSONObject;

@CapacitorPlugin(name = "NativeDownloader")
public class NativeDownloaderPlugin extends Plugin {
    private static volatile boolean engineInitialized = false;
    private static final Object INIT_LOCK = new Object();
    private static final AtomicBoolean BG_UPDATE_STARTED = new AtomicBoolean(false);
    private static final String USER_AGENT = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    private static WeakReference<NativeDownloaderPlugin> activeInstance = new WeakReference<>(null);
    private static volatile String pendingSharedText = null;

    private final ExecutorService executor = Executors.newCachedThreadPool();

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
    }

    public static void handleSharedText(String text) {
        if (text == null || text.trim().isEmpty()) return;
        String trimmed = text.trim();
        pendingSharedText = trimmed;
        NativeDownloaderPlugin plugin = activeInstance.get();
        if (plugin != null) {
            JSObject evt = new JSObject();
            evt.put("text", trimmed);
            plugin.notifyListeners("sharedText", evt);
        }
    }

    @PluginMethod
    public void consumeSharedText(PluginCall call) {
        String text = pendingSharedText;
        pendingSharedText = null;
        JSObject res = new JSObject();
        res.put("text", text != null ? text : "");
        call.resolve(res);
    }

    @PluginMethod
    public void readClipboard(PluginCall call) {
        Runnable reader = () -> {
            try {
                ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                String text = "";
                if (cm != null && cm.hasPrimaryClip()) {
                    ClipData clip = cm.getPrimaryClip();
                    if (clip != null && clip.getItemCount() > 0) {
                        CharSequence coerced = clip.getItemAt(0).coerceToText(getContext());
                        if (coerced != null) {
                            text = coerced.toString();
                        }
                    }
                }
                JSObject res = new JSObject();
                res.put("text", text);
                call.resolve(res);
            } catch (Exception ex) {
                JSObject res = new JSObject();
                res.put("text", "");
                call.resolve(res);
            }
        };

        if (getActivity() != null) {
            getActivity().runOnUiThread(reader);
        } else {
            reader.run();
        }
    }

    private void ensureInitialized(Context ctx) throws Exception {
        if (!engineInitialized) {
            synchronized (INIT_LOCK) {
                if (!engineInitialized) {
                    Context appCtx = ctx.getApplicationContext();
                    YoutubeDL.getInstance().init(appCtx);
                    try {
                        FFmpeg.getInstance().init(appCtx);
                    } catch (Exception ignored) {
                        // FFmpeg is optional when falling back to native WebView audio streams
                    }
                    engineInitialized = true;
                }
            }
        }

        // Layer C: silent once-per-session background yt-dlp self-update
        if (BG_UPDATE_STARTED.compareAndSet(false, true)) {
            final Context appCtx = ctx.getApplicationContext();
            executor.execute(() -> {
                try {
                    YoutubeDL.getInstance().updateYoutubeDL(appCtx, YoutubeDL.UpdateChannel._STABLE);
                } catch (Exception ignored) {
                }
            });
        }
    }

    private File getMusicDir() {
        // Use internal app filesDir for full POSIX access (avoids FUSE / Scoped Storage ffprobe issues)
        File dir = new File(getContext().getFilesDir(), "YourMusic");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    private String sanitizeId(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return "track_" + System.currentTimeMillis();
        }
        String cleaned = raw.replaceAll("[^a-zA-Z0-9_-]", "");
        return cleaned.isEmpty() ? ("track_" + System.currentTimeMillis()) : cleaned;
    }

    private boolean isTikTokUrl(String url) {
        if (url == null) return false;
        try {
            String host = new URL(url).getHost();
            return host != null && host.toLowerCase(Locale.ROOT).contains("tiktok.com");
        } catch (Exception ignored) {
            return url.toLowerCase(Locale.ROOT).contains("tiktok.com");
        }
    }

    private String detectSourceType(String extractorKey, String url) {
        String probe = ((extractorKey != null ? extractorKey : "") + " " + (url != null ? url : "")).toLowerCase(Locale.ROOT);
        if (probe.contains("tiktok")) return "tiktok";
        if (probe.contains("youtube") || probe.contains("youtu.be")) return "youtube";
        if (probe.contains("soundcloud")) return "soundcloud";
        return "direct";
    }

    private String extractCleanError(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return "Download failed. Try updating yt-dlp in Settings or check the link.";
        }
        String[] lines = raw.split("\\\\r?\\\\n");
        String best = "";
        for (int i = lines.length - 1; i >= 0; i--) {
            String line = lines[i].trim();
            if (line.isEmpty()) continue;
            if (line.startsWith("ERROR:")) {
                best = line.substring(6).trim();
                break;
            }
        }
        if (best.isEmpty()) {
            for (int i = lines.length - 1; i >= 0; i--) {
                String line = lines[i].trim();
                if (!line.isEmpty() && !line.startsWith("WARNING:")) {
                    best = line;
                    break;
                }
            }
        }
        if (best.isEmpty()) {
            best = raw.trim();
        }
        if (best.length() > 160) {
            best = best.substring(0, 157) + "...";
        }
        return best;
    }

    private void emitProgress(String jobId, String status, int progress, String stage) {
        JSObject evt = new JSObject();
        evt.put("jobId", jobId);
        evt.put("status", status);
        evt.put("progress", progress);
        evt.put("stage", stage);
        notifyListeners("downloadProgress", evt);
    }

    private String readTextFile(File file) {
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] data = new byte[(int) Math.min(file.length(), 2 * 1024 * 1024)];
            int read = fis.read(data);
            if (read > 0) {
                return new String(data, 0, read, StandardCharsets.UTF_8);
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private String httpGetString(String targetUrl) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL u = new URL(targetUrl);
            conn = (HttpURLConnection) u.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(12000);
            conn.setRequestProperty("User-Agent", USER_AGENT);
            conn.setRequestProperty("Accept", "application/json");

            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new Exception("HTTP " + code);
            }

            try (InputStream is = conn.getInputStream();
                 ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) != -1) {
                    baos.write(buf, 0, n);
                }
                return new String(baos.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private String streamUrlToFile(String targetUrl, File outFile, String jobId, boolean emitUpdates) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL u = new URL(targetUrl);
            conn = (HttpURLConnection) u.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(20000);
            conn.setRequestProperty("User-Agent", USER_AGENT);

            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new Exception("HTTP " + code);
            }

            long total = conn.getContentLengthLong();
            String contentType = conn.getContentType();
            long downloaded = 0L;
            long lastEmit = 0L;

            try (InputStream is = conn.getInputStream();
                 FileOutputStream fos = new FileOutputStream(outFile)) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = is.read(buf)) != -1) {
                    fos.write(buf, 0, n);
                    downloaded += n;
                    if (emitUpdates) {
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 200L) {
                            lastEmit = now;
                            int pct = total > 0
                                ? Math.max(18, Math.min(92, 15 + (int) Math.round((downloaded * 77.0) / total)))
                                : Math.min(85, 25 + (int) (downloaded / 65536L));
                            emitProgress(jobId, "fetching", pct, "Downloading TikTok audio " + pct + "%...");
                        }
                    }
                }
                fos.flush();
            }

            if (downloaded < 1024L) {
                throw new Exception("Downloaded stream too small");
            }
            return contentType != null ? contentType : "";
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void exportToPublicMedia(File mediaFile, String title, String artist, String mimeType, boolean isVideo) {
        if (Build.VERSION.SDK_INT < 29 || mediaFile == null || !mediaFile.exists()) return;
        try {
            String ext = isVideo ? ".mp4" : ".mp3";
            String lowerName = mediaFile.getName().toLowerCase(Locale.ROOT);
            if (lowerName.endsWith(".m4a")) ext = ".m4a";
            else if (lowerName.endsWith(".webm")) ext = ".webm";
            else if (lowerName.endsWith(".opus")) ext = ".opus";
            else if (lowerName.endsWith(".ogg")) ext = ".ogg";
            else if (lowerName.endsWith(".wav")) ext = ".wav";
            else if (lowerName.endsWith(".mp4")) ext = ".mp4";
            else if (lowerName.endsWith(".mkv")) ext = ".mkv";

            String safeName = title.replaceAll("[\\\\\\\\/:*?\\"<>|]", "").trim();
            if (safeName.isEmpty()) safeName = "YOUR_MUSIC_" + System.currentTimeMillis();
            if (!safeName.toLowerCase(Locale.ROOT).endsWith(ext)) {
                safeName = safeName + ext;
            }

            ContentResolver resolver = getContext().getContentResolver();
            Uri uri;
            if (isVideo) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Video.Media.DISPLAY_NAME, safeName);
                values.put(MediaStore.Video.Media.TITLE, title);
                values.put(MediaStore.Video.Media.ARTIST, artist);
                values.put(MediaStore.Video.Media.MIME_TYPE, (mimeType != null && !mimeType.isEmpty()) ? mimeType : "video/mp4");
                values.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/YOUR MUSIC");
                values.put(MediaStore.Video.Media.IS_PENDING, 1);
                uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
            } else {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Audio.Media.DISPLAY_NAME, safeName);
                values.put(MediaStore.Audio.Media.TITLE, title);
                values.put(MediaStore.Audio.Media.ARTIST, artist);
                values.put(MediaStore.Audio.Media.MIME_TYPE, (mimeType != null && !mimeType.isEmpty()) ? mimeType : "audio/mpeg");
                values.put(MediaStore.Audio.Media.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/YOUR MUSIC");
                values.put(MediaStore.Audio.Media.IS_MUSIC, 1);
                values.put(MediaStore.Audio.Media.IS_PENDING, 1);
                uri = resolver.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values);
            }
            if (uri == null) return;

            try (FileInputStream in = new FileInputStream(mediaFile);
                 OutputStream out = resolver.openOutputStream(uri)) {
                if (out != null) {
                    byte[] buf = new byte[16384];
                    int len;
                    while ((len = in.read(buf)) != -1) {
                        out.write(buf, 0, len);
                    }
                    out.flush();
                }
            }

            ContentValues ready = new ContentValues();
            ready.put(isVideo ? MediaStore.Video.Media.IS_PENDING : MediaStore.Audio.Media.IS_PENDING, 0);
            resolver.update(uri, ready, null, null);
        } catch (Exception ignored) {
        }
    }

    private JSObject buildTrackResult(
        String safeId,
        String title,
        String artist,
        String sourceType,
        String sourceUrl,
        int duration,
        File mediaFile,
        String coverPath,
        String mimeType,
        boolean isVideo
    ) {
        SimpleDateFormat isoFormat = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        isoFormat.setTimeZone(TimeZone.getTimeZone("UTC"));

        JSObject track = new JSObject();
        track.put("id", safeId);
        track.put("title", title);
        track.put("artist", artist);
        track.put("sourceType", sourceType);
        track.put("sourceUrl", sourceUrl);
        track.put("duration", Math.max(1, duration));
        track.put("sizeBytes", mediaFile.length());
        track.put("path", mediaFile.getAbsolutePath());
        track.put("coverPath", coverPath != null ? coverPath : "");
        track.put("mimeType", mimeType);
        track.put("mediaKind", isVideo ? "video" : "audio");
        track.put("createdAt", isoFormat.format(new Date()));

        JSObject result = new JSObject();
        result.put("track", track);
        return result;
    }

    /**
     * Layer A: Fast native TikTok audio/video extraction via TikWM JSON API (zero ffprobe, < 1.5s).
     * Returns null on any failure so execution falls through cleanly to Layer B (yt-dlp).
     */
    private JSObject tryDownloadTikTokDirect(String url, String jobId, String safeId, File musicDir, boolean wantVideo) {
        try {
            emitProgress(jobId, "fetching", 15, wantVideo ? "Resolving TikTok video edit..." : "Resolving TikTok audio track...");
            String apiUrl = "https://www.tikwm.com/api/?url=" + URLEncoder.encode(url, "UTF-8") + (wantVideo ? "&hd=1" : "");
            String body = httpGetString(apiUrl);
            JSONObject root = new JSONObject(body);
            JSONObject data = root.optJSONObject("data");
            if (data == null) return null;

            JSONObject musicInfo = data.optJSONObject("music_info");
            String mediaUrl = "";
            if (wantVideo) {
                mediaUrl = data.optString("hdplay", "").trim();
                if (mediaUrl.isEmpty()) mediaUrl = data.optString("play", "").trim();
                if (mediaUrl.isEmpty()) mediaUrl = data.optString("wmplay", "").trim();
            } else {
                mediaUrl = data.optString("music", "").trim();
                if (mediaUrl.isEmpty() && musicInfo != null) {
                    mediaUrl = musicInfo.optString("play", "").trim();
                }
                if (mediaUrl.isEmpty()) {
                    mediaUrl = data.optString("play", "").trim();
                }
            }
            if (mediaUrl.isEmpty() || !mediaUrl.startsWith("http")) {
                return null;
            }

            String title = "";
            if (wantVideo) {
                title = data.optString("title", "").trim();
                if (title.isEmpty() && musicInfo != null) title = musicInfo.optString("title", "").trim();
            } else {
                if (musicInfo != null) title = musicInfo.optString("title", "").trim();
                if (title.isEmpty()) title = data.optString("title", "").trim();
            }
            if (title.isEmpty()) title = wantVideo ? "TikTok Video Edit" : "TikTok Audio";
            if (title.length() > 90) title = title.substring(0, 87) + "...";

            String artist = "";
            if (!wantVideo && musicInfo != null) artist = musicInfo.optString("author", "").trim();
            if (artist.isEmpty()) {
                JSONObject authorObj = data.optJSONObject("author");
                if (authorObj != null) {
                    artist = authorObj.optString("nickname", "").trim();
                    if (artist.isEmpty()) artist = authorObj.optString("unique_id", "").trim();
                }
            }
            if (artist.isEmpty() && musicInfo != null) artist = musicInfo.optString("author", "").trim();
            if (artist.isEmpty()) artist = "TikTok Creator";

            int duration = data.optInt("duration", 0);
            if (duration <= 0 && musicInfo != null) duration = musicInfo.optInt("duration", 30);
            if (duration <= 0) duration = 30;

            String coverUrl = data.optString("origin_cover", "").trim();
            if (coverUrl.isEmpty()) coverUrl = data.optString("cover", "").trim();
            if (coverUrl.isEmpty() && musicInfo != null) coverUrl = musicInfo.optString("cover", "").trim();

            File outFile = new File(musicDir, safeId + (wantVideo ? ".mp4" : ".mp3"));
            String ct = streamUrlToFile(mediaUrl, outFile, jobId, true);
            String mimeType = wantVideo
                ? "video/mp4"
                : ((ct != null && ct.toLowerCase(Locale.ROOT).contains("mp4")) ? "audio/mp4" : "audio/mpeg");

            String coverPath = "";
            if (!coverUrl.isEmpty() && coverUrl.startsWith("http")) {
                try {
                    File coverFile = new File(musicDir, safeId + ".jpg");
                    streamUrlToFile(coverUrl, coverFile, jobId, false);
                    if (coverFile.exists() && coverFile.length() > 256) {
                        coverPath = coverFile.getAbsolutePath();
                    }
                } catch (Exception ignored) {
                }
            }

            emitProgress(jobId, "converting", 96, wantVideo ? "Saving TikTok MP4 to Your Vault..." : "Saving TikTok MP3 to Your Vault...");
            exportToPublicMedia(outFile, title, artist, mimeType, wantVideo);
            return buildTrackResult(safeId, title, artist, "tiktok", url, duration, outFile, coverPath, mimeType, wantVideo);
        } catch (Exception ignored) {
            return null;
        }
    }

    private File findExtractedMediaFile(File musicDir, String safeId, boolean wantVideo) {
        String[] exts = wantVideo
            ? new String[] { ".mp4", ".webm", ".mkv", ".mov", ".m4v" }
            : new String[] { ".mp3", ".m4a", ".webm", ".opus", ".ogg", ".wav", ".aac", ".mp4" };
        for (String ext : exts) {
            File candidate = new File(musicDir, safeId + ext);
            if (candidate.exists() && candidate.length() > 1024L) {
                return candidate;
            }
        }
        return null;
    }

    private String mimeTypeForFile(File file, boolean wantVideo) {
        String n = file.getName().toLowerCase(Locale.ROOT);
        if (n.endsWith(".mp4") || n.endsWith(".m4v")) return "video/mp4";
        if (n.endsWith(".mov")) return "video/quicktime";
        if (n.endsWith(".mkv")) return "video/x-matroska";
        if (n.endsWith(".webm")) return wantVideo ? "video/webm" : "audio/webm";
        if (n.endsWith(".mp3")) return "audio/mpeg";
        if (n.endsWith(".m4a")) return "audio/mp4";
        if (n.endsWith(".opus") || n.endsWith(".ogg")) return "audio/ogg";
        if (n.endsWith(".wav")) return "audio/wav";
        if (n.endsWith(".aac")) return "audio/aac";
        return wantVideo ? "video/mp4" : "audio/mpeg";
    }

    @PluginMethod
    public void getEngineStatus(PluginCall call) {
        executor.execute(() -> {
            try {
                ensureInitialized(getContext());
                String ver = YoutubeDL.getInstance().version(getContext().getApplicationContext());
                JSObject result = new JSObject();
                result.put("ok", true);
                result.put("ytDlp", true);
                result.put("ffmpeg", true);
                result.put("ytDlpVersion", ver != null ? ver : "embedded");
                call.resolve(result);
            } catch (Exception ex) {
                JSObject result = new JSObject();
                result.put("ok", false);
                result.put("ytDlp", false);
                result.put("ffmpeg", false);
                result.put("error", extractCleanError(ex.getMessage()));
                call.resolve(result);
            }
        });
    }

    @PluginMethod
    public void updateExtractor(PluginCall call) {
        executor.execute(() -> {
            try {
                ensureInitialized(getContext());
                Context appCtx = getContext().getApplicationContext();
                YoutubeDL.UpdateStatus status = YoutubeDL.getInstance().updateYoutubeDL(
                    appCtx,
                    YoutubeDL.UpdateChannel._STABLE
                );
                String ver = YoutubeDL.getInstance().version(appCtx);
                JSObject result = new JSObject();
                result.put("status", status != null ? String.valueOf(status) : "ALREADY_UP_TO_DATE");
                result.put("version", ver != null ? ver : "latest");
                call.resolve(result);
            } catch (Exception ex) {
                call.reject("Failed to update yt-dlp: " + extractCleanError(ex.getMessage()), ex);
            }
        });
    }

    @PluginMethod
    public void downloadAudio(PluginCall call) {
        String url = call.getString("url");
        String jobId = call.getString("jobId", "dl_" + System.currentTimeMillis());
        String quality = call.getString("quality", "320");
        String format = call.getString("format", "audio");
        boolean wantVideo = "video".equalsIgnoreCase(format);

        boolean isHttp = url != null && (url.startsWith("http://") || url.startsWith("https://"));
        boolean isSearch = url != null && url.startsWith("ytsearch1:") && url.length() > "ytsearch1:".length();
        if (!isHttp && !isSearch) {
            call.reject("Please provide a valid http(s) URL or search query");
            return;
        }

        executor.execute(() -> {
            try {
                File musicDir = getMusicDir();
                String safeId = sanitizeId(jobId);

                // Layer A: Fast native TikTok direct audio/video extraction (zero ffprobe!)
                if (isTikTokUrl(url)) {
                    JSObject tikTokResult = tryDownloadTikTokDirect(url, jobId, safeId, musicDir, wantVideo);
                    if (tikTokResult != null) {
                        call.resolve(tikTokResult);
                        return;
                    }
                }

                // Layer B: yt-dlp extraction with automatic ffprobe-free fallback
                ensureInitialized(getContext());

                String audioQuality = "0";
                if ("192".equals(quality)) audioQuality = "5";
                else if ("256".equals(quality)) audioQuality = "2";

                String outTemplate = new File(musicDir, safeId + ".%(ext)s").getAbsolutePath();
                final AtomicLong lastEmitMs = new AtomicLong(0L);

                Function3<Float, Long, String, Unit> progressCb = new Function3<Float, Long, String, Unit>() {
                    @Override
                    public Unit invoke(Float progress, Long etaInSeconds, String line) {
                        long now = System.currentTimeMillis();
                        String safeLine = line != null ? line : "";
                        boolean isConverting = safeLine.contains("[ExtractAudio]") || safeLine.contains("[Merger]") || safeLine.contains("[ffmpeg]");

                        if (!isConverting && now - lastEmitMs.get() < 260L) {
                            return Unit.INSTANCE;
                        }
                        lastEmitMs.set(now);

                        if (isConverting) {
                            emitProgress(jobId, "converting", 90, wantVideo ? "Finalizing MP4 video on device..." : "Finalizing audio on device...");
                        } else {
                            float p = progress != null ? progress : -1f;
                            int pct = p >= 0f ? Math.max(12, Math.min(86, Math.round(p * 0.85f))) : 18;
                            emitProgress(jobId, "fetching", pct, p >= 0f ? ("Downloading " + Math.round(p) + "%...") : (wantVideo ? "Fetching video stream..." : "Fetching audio stream..."));
                        }
                        return Unit.INSTANCE;
                    }
                };

                Exception attempt1Error = null;
                YoutubeDLResponse response = null;

                // Attempt 1: MP4 video edit or MP3 audio extraction
                try {
                    YoutubeDLRequest req1 = new YoutubeDLRequest(url);
                    req1.addOption("--no-playlist");
                    req1.addOption("--no-update");
                    req1.addOption("--no-mtime");
                    if (wantVideo) {
                        req1.addOption("-f", "bestvideo[ext=mp4][height<=1080]+bestaudio[ext=m4a]/best[ext=mp4][height<=1080]/best[ext=mp4]/best");
                        req1.addOption("--merge-output-format", "mp4");
                    } else {
                        req1.addOption("-x");
                        req1.addOption("--audio-format", "mp3");
                        req1.addOption("--audio-quality", audioQuality);
                    }
                    req1.addOption("--write-info-json");
                    req1.addOption("--write-thumbnail");
                    req1.addOption("-o", outTemplate);
                    response = YoutubeDL.getInstance().execute(req1, safeId, progressCb);
                } catch (Exception ex) {
                    attempt1Error = ex;
                }

                // Attempt 2: Automatic ffprobe-free direct stream fallback
                File mediaFile = findExtractedMediaFile(musicDir, safeId, wantVideo);
                if (mediaFile == null) {
                    emitProgress(jobId, "fetching", 35, wantVideo ? "Fetching direct MP4 stream..." : "Fetching direct native audio stream...");
                    try {
                        YoutubeDLRequest req2 = new YoutubeDLRequest(url);
                        req2.addOption("-f", wantVideo
                            ? "best[ext=mp4]/best"
                            : "bestaudio[ext=m4a]/bestaudio[ext=mp3]/bestaudio[ext=webm]/bestaudio/best[ext=mp4]/best");
                        req2.addOption("--no-playlist");
                        req2.addOption("--no-update");
                        req2.addOption("--no-mtime");
                        req2.addOption("--write-info-json");
                        req2.addOption("--write-thumbnail");
                        req2.addOption("-o", outTemplate);
                        response = YoutubeDL.getInstance().execute(req2, safeId + "_direct", progressCb);
                        mediaFile = findExtractedMediaFile(musicDir, safeId, wantVideo);
                    } catch (Exception ex2) {
                        mediaFile = findExtractedMediaFile(musicDir, safeId, wantVideo);
                        if (mediaFile == null) {
                            String errMsg = extractCleanError(
                                ex2.getMessage() != null ? ex2.getMessage()
                                : (attempt1Error != null ? attempt1Error.getMessage() : "")
                            );
                            call.reject(errMsg, ex2);
                            return;
                        }
                    }
                }

                if (mediaFile == null) {
                    String errOut = response != null && response.getErr() != null ? response.getErr()
                        : (attempt1Error != null ? attempt1Error.getMessage() : "");
                    call.reject(extractCleanError(errOut));
                    return;
                }

                // Parse .info.json metadata if present
                String title = wantVideo ? "Downloaded Video Edit" : "Downloaded Track";
                String artist = wantVideo ? "On-Device Video" : "On-Device Audio";
                int duration = 180;
                String extractorKey = "";

                File infoFile = new File(musicDir, safeId + ".info.json");
                if (infoFile.exists()) {
                    String jsonText = readTextFile(infoFile);
                    if (jsonText != null) {
                        try {
                            JSONObject info = new JSONObject(jsonText);
                            String t = info.optString("title", "").trim();
                            if (!t.isEmpty()) title = t;

                            String a = info.optString("artist", "").trim();
                            if (a.isEmpty()) a = info.optString("creator", "").trim();
                            if (a.isEmpty()) a = info.optString("uploader", "").trim();
                            if (a.isEmpty()) a = info.optString("channel", "").trim();
                            if (!a.isEmpty()) artist = a;

                            double d = info.optDouble("duration", 180.0);
                            if (d > 0) duration = (int) Math.round(d);

                            extractorKey = info.optString("extractor_key", "");
                        } catch (Exception ignored) {
                        }
                    }
                    infoFile.delete();
                }

                String mimeType = mimeTypeForFile(mediaFile, wantVideo);

                // Locate cover thumbnail (.jpg / .jpeg / .webp / .png)
                String coverPath = "";
                String[] imgExts = new String[] { ".jpg", ".jpeg", ".webp", ".png" };
                for (String ext : imgExts) {
                    File img = new File(musicDir, safeId + ext);
                    if (img.exists() && img.length() > 256L) {
                        coverPath = img.getAbsolutePath();
                        break;
                    }
                }

                exportToPublicMedia(mediaFile, title, artist, mimeType, wantVideo);
                call.resolve(
                    buildTrackResult(
                        safeId,
                        title,
                        artist,
                        detectSourceType(extractorKey, url),
                        url,
                        duration,
                        mediaFile,
                        coverPath,
                        mimeType,
                        wantVideo
                    )
                );
            } catch (Exception ex) {
                call.reject(extractCleanError(ex.getMessage()), ex);
            }
        });
    }

    @PluginMethod
    public void deleteDownloadedFile(PluginCall call) {
        String id = call.getString("id");
        String safeId = sanitizeId(id);
        executor.execute(() -> {
            try {
                File musicDir = getMusicDir();
                File[] files = musicDir.listFiles();
                if (files != null) {
                    for (File f : files) {
                        if (f.getName().startsWith(safeId + ".")) {
                            f.delete();
                        }
                    }
                }
            } catch (Exception ignored) {
            }
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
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
  console.log('[prepare-android] Generated NativeDownloaderPlugin.java (v1.3.1 3-layer TikTok direct + ffprobe-free fallback + silent bg update)');
}

function patchMediaPlaybackService() {
  fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });
  const servicePath = path.join(JAVA_PKG_DIR, 'MediaPlaybackService.java');

  const serviceJava = `package com.aduvjp2k3.yourmusic;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import java.io.File;
import java.lang.ref.WeakReference;

public class MediaPlaybackService extends Service {
    public static final String CHANNEL_ID = "your_music_playback";
    public static final int NOTIFICATION_ID = 1001;

    public static final String ACTION_UPDATE = "com.aduvjp2k3.yourmusic.ACTION_UPDATE";
    public static final String ACTION_PREV = "com.aduvjp2k3.yourmusic.ACTION_PREV";
    public static final String ACTION_TOGGLE = "com.aduvjp2k3.yourmusic.ACTION_TOGGLE";
    public static final String ACTION_NEXT = "com.aduvjp2k3.yourmusic.ACTION_NEXT";
    public static final String ACTION_STOP = "com.aduvjp2k3.yourmusic.ACTION_STOP";

    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ARTIST = "artist";
    public static final String EXTRA_ALBUM = "album";
    public static final String EXTRA_COVER_URL = "coverUrl";
    public static final String EXTRA_DURATION_MS = "durationMs";
    public static final String EXTRA_POSITION_MS = "positionMs";
    public static final String EXTRA_IS_PLAYING = "isPlaying";
    public static final String EXTRA_SPEED = "speed";

    private static volatile boolean playingActive = false;
    private static volatile boolean serviceRunning = false;
    private static WeakReference<MediaPlaybackService> activeService = new WeakReference<>(null);

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private MediaSession mediaSession;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private Bitmap defaultArtwork;
    private String lastCoverUrl = "";
    private Bitmap lastCoverBitmap = null;
    private volatile boolean foregroundStarted = false;
    private String lastNotificationSignature = "";

    private String currentTitle = "YOUR MUSIC";
    private String currentArtist = "Personal Music Player";
    private String currentAlbum = "YOUR MUSIC";
    private String currentCoverUrl = "";
    private long currentDurationMs = 180000L;
    private long currentPositionMs = 0L;
    private boolean currentIsPlaying = false;
    private float currentSpeed = 1.0f;

    public static boolean isPlayingActive() {
        return playingActive;
    }

    public static void setPlayingActive(boolean active) {
        playingActive = active;
    }

    public static boolean isServiceRunning() {
        return serviceRunning;
    }

    public static boolean updateInPlace(
        final String title,
        final String artist,
        final String album,
        final String coverUrl,
        final long durationMs,
        final long positionMs,
        final boolean isPlaying,
        final float speed
    ) {
        final MediaPlaybackService svc = activeService.get();
        if (svc == null || !serviceRunning || !svc.foregroundStarted) {
            return false;
        }
        svc.mainHandler.post(() -> {
            if (!serviceRunning) return;
            if (title != null && !title.trim().isEmpty()) svc.currentTitle = title;
            if (artist != null && !artist.trim().isEmpty()) svc.currentArtist = artist;
            if (album != null && !album.trim().isEmpty()) svc.currentAlbum = album;
            svc.currentCoverUrl = coverUrl != null ? coverUrl : "";
            svc.currentDurationMs = durationMs;
            svc.currentPositionMs = positionMs;
            svc.currentIsPlaying = isPlaying;
            svc.currentSpeed = speed;
            svc.syncMediaSessionAndNotification();
        });
        return true;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        serviceRunning = true;
        activeService = new WeakReference<>(this);
        createNotificationChannel();
        defaultArtwork = BitmapFactory.decodeResource(getResources(), R.mipmap.ic_launcher);

        mediaSession = new MediaSession(this, "YourMusicMediaSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                NativeMediaSessionPlugin.dispatchMediaAction("play", -1);
            }

            @Override
            public void onPause() {
                NativeMediaSessionPlugin.dispatchMediaAction("pause", -1);
            }

            @Override
            public void onSkipToNext() {
                NativeMediaSessionPlugin.dispatchMediaAction("next", -1);
            }

            @Override
            public void onSkipToPrevious() {
                NativeMediaSessionPlugin.dispatchMediaAction("prev", -1);
            }

            @Override
            public void onSeekTo(long pos) {
                NativeMediaSessionPlugin.dispatchMediaAction("seek", pos / 1000.0);
            }

            @Override
            public void onStop() {
                NativeMediaSessionPlugin.dispatchMediaAction("stop", -1);
                stopSelf();
            }
        });
        mediaSession.setActive(true);

        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "YourMusic::MediaPlaybackWakeLock");
                wakeLock.setReferenceCounted(false);
            }
        } catch (Exception ignored) {
        }

        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
            if (wm != null) {
                int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                    : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                wifiLock = wm.createWifiLock(mode, "YourMusic::MediaPlaybackWifiLock");
                wifiLock.setReferenceCounted(false);
            }
        } catch (Exception ignored) {
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "YOUR MUSIC Playback",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Live background playback controls & System Dynamic Island media capsule");
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    private PendingIntent buildActionPendingIntent(String action, int reqCode) {
        Intent intent = new Intent(this, MediaPlaybackService.class);
        intent.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getService(this, reqCode, intent, flags);
    }

    private PendingIntent buildContentPendingIntent() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(this, 100, openIntent, flags);
    }

    private Bitmap resolveCoverBitmap(String coverUrl) {
        if (coverUrl == null || coverUrl.trim().isEmpty()) {
            return defaultArtwork;
        }
        String trimmed = coverUrl.trim();
        if (trimmed.equals(lastCoverUrl) && lastCoverBitmap != null && !lastCoverBitmap.isRecycled()) {
            return lastCoverBitmap;
        }
        try {
            String filePath = null;
            if (trimmed.startsWith("https://localhost/_capacitor_file_")) {
                filePath = Uri.decode(trimmed.substring("https://localhost/_capacitor_file_".length()));
            } else if (trimmed.startsWith("http://localhost/_capacitor_file_")) {
                filePath = Uri.decode(trimmed.substring("http://localhost/_capacitor_file_".length()));
            } else if (trimmed.startsWith("/")) {
                filePath = trimmed;
            }
            if (filePath != null && !filePath.isEmpty()) {
                File f = new File(filePath);
                if (f.exists() && f.length() > 128L) {
                    BitmapFactory.Options bounds = new BitmapFactory.Options();
                    bounds.inJustDecodeBounds = true;
                    BitmapFactory.decodeFile(f.getAbsolutePath(), bounds);
                    int sample = 1;
                    int maxRaw = Math.max(bounds.outWidth, bounds.outHeight);
                    while (maxRaw / sample > 512) {
                        sample *= 2;
                    }
                    BitmapFactory.Options opts = new BitmapFactory.Options();
                    opts.inSampleSize = sample;
                    Bitmap decoded = BitmapFactory.decodeFile(f.getAbsolutePath(), opts);
                    if (decoded != null) {
                        if (lastCoverBitmap != null && lastCoverBitmap != defaultArtwork && !lastCoverBitmap.isRecycled()) {
                            lastCoverBitmap.recycle();
                        }
                        lastCoverUrl = trimmed;
                        lastCoverBitmap = decoded;
                        return decoded;
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return defaultArtwork;
    }

    private void syncMediaSessionAndNotification() {
        playingActive = currentIsPlaying;

        if (wakeLock != null) {
            try {
                if (currentIsPlaying && !wakeLock.isHeld()) {
                    wakeLock.acquire(4 * 60 * 60 * 1000L);
                } else if (!currentIsPlaying && wakeLock.isHeld()) {
                    wakeLock.release();
                }
            } catch (Exception ignored) {
            }
        }

        if (wifiLock != null) {
            try {
                if (currentIsPlaying && !wifiLock.isHeld()) {
                    wifiLock.acquire();
                } else if (!currentIsPlaying && wifiLock.isHeld()) {
                    wifiLock.release();
                }
            } catch (Exception ignored) {
            }
        }

        String signature =
            currentTitle + "|" + currentArtist + "|" + currentAlbum + "|"
            + currentCoverUrl + "|" + currentDurationMs + "|" + currentIsPlaying;
        boolean metadataOrStateChanged = !foregroundStarted || !signature.equals(lastNotificationSignature);
        Bitmap artwork = metadataOrStateChanged ? resolveCoverBitmap(currentCoverUrl) : null;

        if (mediaSession != null) {
            if (metadataOrStateChanged) {
                MediaMetadata.Builder meta = new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, Math.max(1000L, currentDurationMs));

                if (artwork != null) {
                    meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artwork);
                    meta.putBitmap(MediaMetadata.METADATA_KEY_ART, artwork);
                }
                mediaSession.setMetadata(meta.build());
            }

            long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SEEK_TO
                | PlaybackState.ACTION_STOP;

            PlaybackState state = new PlaybackState.Builder()
                .setActions(actions)
                .setState(
                    currentIsPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                    Math.max(0L, currentPositionMs),
                    currentIsPlaying ? currentSpeed : 0f
                )
                .build();
            mediaSession.setPlaybackState(state);
        }

        if (!metadataOrStateChanged) {
            return;
        }

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        Notification.Action prevAction = new Notification.Action.Builder(
            android.R.drawable.ic_media_previous,
            "Previous",
            buildActionPendingIntent(ACTION_PREV, 1)
        ).build();

        Notification.Action playPauseAction = new Notification.Action.Builder(
            currentIsPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
            currentIsPlaying ? "Pause" : "Play",
            buildActionPendingIntent(ACTION_TOGGLE, 2)
        ).build();

        Notification.Action nextAction = new Notification.Action.Builder(
            android.R.drawable.ic_media_next,
            "Next",
            buildActionPendingIntent(ACTION_NEXT, 3)
        ).build();

        Notification.MediaStyle mediaStyle = new Notification.MediaStyle()
            .setShowActionsInCompactView(0, 1, 2);
        if (mediaSession != null) {
            mediaStyle.setMediaSession(mediaSession.getSessionToken());
        }

        builder
            .setSmallIcon(R.mipmap.ic_launcher)
            .setLargeIcon(artwork)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist)
            .setSubText(currentAlbum)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setContentIntent(buildContentPendingIntent())
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(currentIsPlaying)
            .setOnlyAlertOnce(true)
            .addAction(prevAction)
            .addAction(playPauseAction)
            .addAction(nextAction)
            .setStyle(mediaStyle);

        Notification notification = builder.build();
        lastNotificationSignature = signature;

        try {
            if (!foregroundStarted || currentIsPlaying) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                    );
                } else {
                    startForeground(NOTIFICATION_ID, notification);
                }
                foregroundStarted = true;
            } else {
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.notify(NOTIFICATION_ID, notification);
                }
            }
        } catch (Exception ignored) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(NOTIFICATION_ID, notification);
            }
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_NOT_STICKY;
        }

        String action = intent.getAction();
        if (ACTION_PREV.equals(action)) {
            NativeMediaSessionPlugin.dispatchMediaAction("prev", -1);
            return START_STICKY;
        }
        if (ACTION_TOGGLE.equals(action)) {
            NativeMediaSessionPlugin.dispatchMediaAction("toggle", -1);
            return START_STICKY;
        }
        if (ACTION_NEXT.equals(action)) {
            NativeMediaSessionPlugin.dispatchMediaAction("next", -1);
            return START_STICKY;
        }
        if (ACTION_STOP.equals(action)) {
            playingActive = false;
            foregroundStarted = false;
            lastNotificationSignature = "";
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }

        if (intent.hasExtra(EXTRA_TITLE)) {
            String t = intent.getStringExtra(EXTRA_TITLE);
            if (t != null && !t.trim().isEmpty()) currentTitle = t;
        }
        if (intent.hasExtra(EXTRA_ARTIST)) {
            String a = intent.getStringExtra(EXTRA_ARTIST);
            if (a != null && !a.trim().isEmpty()) currentArtist = a;
        }
        if (intent.hasExtra(EXTRA_ALBUM)) {
            String al = intent.getStringExtra(EXTRA_ALBUM);
            if (al != null && !al.trim().isEmpty()) currentAlbum = al;
        }
        if (intent.hasExtra(EXTRA_COVER_URL)) {
            String cu = intent.getStringExtra(EXTRA_COVER_URL);
            currentCoverUrl = cu != null ? cu : "";
        }
        currentDurationMs = intent.getLongExtra(EXTRA_DURATION_MS, currentDurationMs);
        currentPositionMs = intent.getLongExtra(EXTRA_POSITION_MS, currentPositionMs);
        currentIsPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, currentIsPlaying);
        currentSpeed = intent.getFloatExtra(EXTRA_SPEED, currentSpeed);

        syncMediaSessionAndNotification();
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        if (!playingActive) {
            stopForeground(true);
            stopSelf();
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        playingActive = false;
        serviceRunning = false;
        foregroundStarted = false;
        lastNotificationSignature = "";
        activeService.clear();
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {
            }
        }
        if (wifiLock != null && wifiLock.isHeld()) {
            try {
                wifiLock.release();
            } catch (Exception ignored) {
            }
        }
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
            mediaSession = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
`;

  fs.writeFileSync(servicePath, serviceJava, 'utf8');
  console.log('[prepare-android] Generated MediaPlaybackService.java');
}

function patchNativeMediaSessionPlugin() {
  fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });
  const pluginPath = path.join(JAVA_PKG_DIR, 'NativeMediaSessionPlugin.java');

  const pluginJava = `package com.aduvjp2k3.yourmusic;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.lang.ref.WeakReference;

@CapacitorPlugin(
    name = "NativeMediaSession",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class NativeMediaSessionPlugin extends Plugin {
    private static WeakReference<NativeMediaSessionPlugin> activeInstance = new WeakReference<>(null);
    private boolean askedNotificationPermission = false;

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
    }

    public static void dispatchMediaAction(String action, double positionSec) {
        NativeMediaSessionPlugin plugin = activeInstance.get();
        if (plugin == null) return;
        JSObject data = new JSObject();
        data.put("action", action);
        if (positionSec >= 0) {
            data.put("positionSec", positionSec);
        }
        plugin.notifyListeners("mediaAction", data);
    }

    @PluginMethod
    public void updateState(PluginCall call) {
        boolean playing = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));

        // Update playingActive + WebView renderer priority SYNCHRONOUSLY so MainActivity
        // and BackgroundAwareWebView never demote the audio renderer during app switches.
        MediaPlaybackService.setPlayingActive(playing);
        MainActivity.applyPlaybackPriority(playing);

        sendUpdateToService(call, playing);

        if (!playing) {
            MainActivity.syncWebViewVisibilityIfBackgrounded();
        }

        // Request Android 13+ notification permission non-blockingly so the lockscreen/notification
        // controller appears without ever blocking or pausing background foreground playback.
        if (
            playing
            && Build.VERSION.SDK_INT >= 33
            && !askedNotificationPermission
            && getPermissionState("notifications") != PermissionState.GRANTED
            && getActivity() != null
        ) {
            askedNotificationPermission = true;
            try {
                ActivityCompat.requestPermissions(
                    getActivity(),
                    new String[] { Manifest.permission.POST_NOTIFICATIONS },
                    9101
                );
            } catch (Exception ignored) {
            }
        }
    }

    private void sendUpdateToService(PluginCall call, boolean playing) {
        try {
            if (!playing && !MediaPlaybackService.isServiceRunning()) {
                call.resolve();
                return;
            }
            String title = call.getString("title", "YOUR MUSIC");
            String artist = call.getString("artist", "Personal Music Player");
            String album = call.getString("album", "YOUR MUSIC");
            String coverUrl = call.getString("coverUrl", "");
            double durSec = call.getDouble("durationSec", 180.0);
            double posSec = call.getDouble("positionSec", 0.0);
            double rate = call.getDouble("playbackRate", 1.0);

            long durationMs = Math.round(durSec * 1000.0);
            long positionMs = Math.round(posSec * 1000.0);
            float speed = (float) rate;

            if (
                MediaPlaybackService.updateInPlace(
                    title,
                    artist,
                    album,
                    coverUrl,
                    durationMs,
                    positionMs,
                    playing,
                    speed
                )
            ) {
                call.resolve();
                return;
            }

            Intent intent = new Intent(getContext(), MediaPlaybackService.class);
            intent.setAction(MediaPlaybackService.ACTION_UPDATE);
            intent.putExtra(MediaPlaybackService.EXTRA_TITLE, title);
            intent.putExtra(MediaPlaybackService.EXTRA_ARTIST, artist);
            intent.putExtra(MediaPlaybackService.EXTRA_ALBUM, album);
            intent.putExtra(MediaPlaybackService.EXTRA_COVER_URL, coverUrl);
            intent.putExtra(MediaPlaybackService.EXTRA_DURATION_MS, durationMs);
            intent.putExtra(MediaPlaybackService.EXTRA_POSITION_MS, positionMs);
            intent.putExtra(MediaPlaybackService.EXTRA_IS_PLAYING, playing);
            intent.putExtra(MediaPlaybackService.EXTRA_SPEED, speed);

            if (playing) {
                ContextCompat.startForegroundService(getContext(), intent);
            } else {
                getContext().startService(intent);
            }
            call.resolve();
        } catch (Exception ex) {
            call.resolve();
        }
    }

    @PluginMethod
    public void stopService(PluginCall call) {
        MediaPlaybackService.setPlayingActive(false);
        MainActivity.applyPlaybackPriority(false);
        MainActivity.syncWebViewVisibilityIfBackgrounded();
        try {
            Intent intent = new Intent(getContext(), MediaPlaybackService.class);
            intent.setAction(MediaPlaybackService.ACTION_STOP);
            getContext().stopService(intent);
        } catch (Exception ignored) {
        }
        call.resolve();
    }

    @PluginMethod
    public void setStatusBarTheme(PluginCall call) {
        String theme = call.getString("theme", "light");
        boolean isBlack = "black".equalsIgnoreCase(theme);
        MainActivity.setBlackThemeActive(isBlack);
        if (getActivity() instanceof MainActivity) {
            getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).applySystemBarAppearance());
        }
        call.resolve();
    }
}
`;

  fs.writeFileSync(pluginPath, pluginJava, 'utf8');
  console.log('[prepare-android] Generated NativeMediaSessionPlugin.java');
}

function patchBackgroundAwareWebView() {
  fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });
  const webViewPath = path.join(JAVA_PKG_DIR, 'BackgroundAwareWebView.java');

  const webViewJava = `package com.aduvjp2k3.yourmusic;

import android.content.Context;
import android.os.Build;
import android.util.AttributeSet;
import android.view.View;
import android.webkit.WebView;
import com.getcapacitor.CapacitorWebView;

/**
 * Custom CapacitorWebView that keeps Chromium's audio/video/WebAudio pipeline awake
 * at full renderer priority when the user swipes to multitasking, returns to the home
 * screen, or switches to another app while music is actively playing.
 */
public class BackgroundAwareWebView extends CapacitorWebView {
    private int realWindowVisibility = View.VISIBLE;
    private int realViewVisibility = View.VISIBLE;

    public BackgroundAwareWebView(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    public void applyPlaybackRendererPriority(boolean playing) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                // Keep Chromium renderer at RENDERER_PRIORITY_IMPORTANT even when the Activity
                // is hidden/stopped (waivedWhenNotVisible = false) so Android never demotes or
                // stutters the Web Audio thread during multitasking swipes or app switches.
                setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, !playing);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
        realWindowVisibility = visibility;
        if (visibility != View.VISIBLE && MediaPlaybackService.isPlayingActive()) {
            super.onWindowVisibilityChanged(View.VISIBLE);
            return;
        }
        super.onWindowVisibilityChanged(visibility);
    }

    @Override
    protected void onVisibilityChanged(View changedView, int visibility) {
        realViewVisibility = visibility;
        if (visibility != View.VISIBLE && MediaPlaybackService.isPlayingActive()) {
            super.onVisibilityChanged(changedView, View.VISIBLE);
            return;
        }
        super.onVisibilityChanged(changedView, visibility);
    }

    @Override
    public void onPause() {
        if (MediaPlaybackService.isPlayingActive()) {
            return;
        }
        super.onPause();
    }

    public void syncRealVisibilityIfIdle() {
        boolean playing = MediaPlaybackService.isPlayingActive();
        applyPlaybackRendererPriority(playing);
        if (!playing) {
            if (realViewVisibility != View.VISIBLE) {
                super.onVisibilityChanged(this, realViewVisibility);
            }
            if (realWindowVisibility != View.VISIBLE) {
                super.onWindowVisibilityChanged(realWindowVisibility);
            }
        }
    }
}
`;

  fs.writeFileSync(webViewPath, webViewJava, 'utf8');

  // Override Capacitor's main bridge layout so BridgeActivity instantiates BackgroundAwareWebView
  const layoutDir = path.join(RES_DIR, 'layout');
  fs.mkdirSync(layoutDir, { recursive: true });
  const layoutPath = path.join(layoutDir, 'capacitor_bridge_layout_main.xml');
  const layoutXml = `<?xml version="1.0" encoding="utf-8"?>
<androidx.coordinatorlayout.widget.CoordinatorLayout xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    tools:context="com.getcapacitor.BridgeActivity">

    <com.aduvjp2k3.yourmusic.BackgroundAwareWebView
        android:id="@+id/webview"
        android:layout_width="match_parent"
        android:layout_height="match_parent" />

</androidx.coordinatorlayout.widget.CoordinatorLayout>
`;
  fs.writeFileSync(layoutPath, layoutXml, 'utf8');
  console.log('[prepare-android] Generated BackgroundAwareWebView.java & capacitor_bridge_layout_main.xml');
}

function patchMainActivityInsets() {
  fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });
  const activityPath = path.join(JAVA_PKG_DIR, 'MainActivity.java');

  const javaSource = `package com.aduvjp2k3.yourmusic;

import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.lang.ref.WeakReference;

public class MainActivity extends BridgeActivity {
    private static volatile boolean blackThemeActive = false;
    private static WeakReference<MainActivity> activeActivity = new WeakReference<>(null);

    public static void setBlackThemeActive(boolean isBlack) {
        blackThemeActive = isBlack;
    }

    public static void applyPlaybackPriority(boolean playing) {
        MainActivity act = activeActivity.get();
        if (act == null) return;
        act.runOnUiThread(() -> {
            try {
                if (act.bridge != null && act.bridge.getWebView() instanceof BackgroundAwareWebView) {
                    ((BackgroundAwareWebView) act.bridge.getWebView()).applyPlaybackRendererPriority(playing);
                }
            } catch (Exception ignored) {
            }
        });
    }

    public static void syncWebViewVisibilityIfBackgrounded() {
        MainActivity act = activeActivity.get();
        if (act == null) return;
        act.runOnUiThread(() -> {
            try {
                if (act.bridge != null && act.bridge.getWebView() instanceof BackgroundAwareWebView) {
                    ((BackgroundAwareWebView) act.bridge.getWebView()).syncRealVisibilityIfIdle();
                }
            } catch (Exception ignored) {
            }
        });
    }

    private void dispatchAppBackgroundState(boolean backgrounded) {
        try {
            if (this.bridge == null) return;
            WebView webView = this.bridge.getWebView();
            if (webView == null) return;
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('yourmusic:appbackground',{detail:{backgrounded:"
                    + (backgrounded ? "true" : "false")
                    + "}}));",
                null
            );
        } catch (Exception ignored) {
        }
    }

    private void configureBackgroundAudioWebView() {
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
                if (webView instanceof BackgroundAwareWebView) {
                    ((BackgroundAwareWebView) webView).applyPlaybackRendererPriority(
                        MediaPlaybackService.isPlayingActive()
                    );
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        if (Intent.ACTION_SEND.equals(intent.getAction()) && "text/plain".equals(intent.getType())) {
            String shared = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (shared != null && !shared.trim().isEmpty()) {
                NativeDownloaderPlugin.handleSharedText(shared);
            }
        }
    }

    private void unlockMaxRefreshRate() {
        try {
            Window window = getWindow();
            Display display = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? getDisplay()
                : getWindowManager().getDefaultDisplay();

            if (display != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Display.Mode currentMode = display.getMode();
                Display.Mode[] modes = display.getSupportedModes();
                if (currentMode != null && modes != null) {
                    Display.Mode bestMode = currentMode;
                    int targetW = currentMode.getPhysicalWidth();
                    int targetH = currentMode.getPhysicalHeight();
                    for (Display.Mode mode : modes) {
                        if (
                            mode.getPhysicalWidth() == targetW
                            && mode.getPhysicalHeight() == targetH
                            && mode.getRefreshRate() > bestMode.getRefreshRate()
                        ) {
                            bestMode = mode;
                        }
                    }
                    WindowManager.LayoutParams lp = window.getAttributes();
                    lp.preferredDisplayModeId = bestMode.getModeId();
                    lp.preferredRefreshRate = bestMode.getRefreshRate();
                    window.setAttributes(lp);
                }
            }
        } catch (Exception ignored) {
        }
    }

    public void applySystemBarAppearance() {
        try {
            Window window = getWindow();
            int bgColor = Color.parseColor(blackThemeActive ? "#060608" : "#F7F7F8");
            window.setStatusBarColor(bgColor);
            window.setNavigationBarColor(Color.parseColor("#0D0D0E"));

            View content = findViewById(android.R.id.content);
            if (content != null) {
                content.setBackgroundColor(bgColor);
            }

            View decor = window.getDecorView();
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
            if (controller != null) {
                controller.setAppearanceLightStatusBars(!blackThemeActive);
                controller.setAppearanceLightNavigationBars(false);
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DeviceMusicPlugin.class);
        registerPlugin(NativeMediaSessionPlugin.class);
        registerPlugin(NativeDownloaderPlugin.class);
        super.onCreate(savedInstanceState);
        activeActivity = new WeakReference<>(this);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        View content = findViewById(android.R.id.content);
        if (content != null) {
            ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(content);
        }

        applySystemBarAppearance();
        unlockMaxRefreshRate();
        configureBackgroundAudioWebView();
        getWindow().getDecorView().post(() -> {
            applySystemBarAppearance();
            unlockMaxRefreshRate();
            configureBackgroundAudioWebView();
        });
        handleIncomingIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        applySystemBarAppearance();
        unlockMaxRefreshRate();
        configureBackgroundAudioWebView();
        dispatchAppBackgroundState(false);
    }

    @Override
    public void onPause() {
        dispatchAppBackgroundState(true);
        if (MediaPlaybackService.isPlayingActive() && this.bridge != null && this.bridge.getWebView() instanceof BackgroundAwareWebView) {
            ((BackgroundAwareWebView) this.bridge.getWebView()).applyPlaybackRendererPriority(true);
        }
        super.onPause();
    }

    @Override
    public void onStop() {
        if (MediaPlaybackService.isPlayingActive() && this.bridge != null && this.bridge.getWebView() instanceof BackgroundAwareWebView) {
            ((BackgroundAwareWebView) this.bridge.getWebView()).applyPlaybackRendererPriority(true);
        }
        super.onStop();
    }
}
`;

  fs.writeFileSync(activityPath, javaSource, 'utf8');
  console.log(
    '[prepare-android] Patched MainActivity.java (BackgroundAwareWebView + pinned renderer priority + zero-glitch background transitions + plugins + WindowInsets)',
  );
}

patchAndroidManifest();
patchLauncherIcons();
patchBuildGradle();
patchDeviceMusicPlugin();
patchNativeDownloaderPlugin();
patchMediaPlaybackService();
patchNativeMediaSessionPlugin();
patchBackgroundAwareWebView();
patchMainActivityInsets();
console.log('[prepare-android] Android project preparation complete.');
