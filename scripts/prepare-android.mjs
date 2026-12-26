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

  const requiredPermissions = [
    ['android.permission.INTERNET', '    <uses-permission android:name="android.permission.INTERNET" />'],
    ['android.permission.READ_MEDIA_AUDIO', '    <uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />'],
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

  if (!xml.includes('android:name=".MediaPlaybackService"')) {
    const serviceDecl =
      '\n        <service\n' +
      '            android:name=".MediaPlaybackService"\n' +
      '            android:exported="false"\n' +
      '            android:foregroundServiceType="mediaPlayback" />\n';
    xml = xml.replace('</application>', `${serviceDecl}    </application>`);
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log(
    '[prepare-android] Patched AndroidManifest.xml (Audio, ForegroundService mediaPlayback, PostNotifications, WakeLock, MediaPlaybackService)',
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
  const versionName = String(pkg.version || '1.2.0').trim();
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
  console.log('[prepare-android] Generated DeviceMusicPlugin.java');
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
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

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
    public static final String EXTRA_DURATION_MS = "durationMs";
    public static final String EXTRA_POSITION_MS = "positionMs";
    public static final String EXTRA_IS_PLAYING = "isPlaying";
    public static final String EXTRA_SPEED = "speed";

    private static volatile boolean playingActive = false;

    private MediaSession mediaSession;
    private PowerManager.WakeLock wakeLock;
    private Bitmap defaultArtwork;

    private String currentTitle = "YOUR MUSIC";
    private String currentArtist = "Personal Music Player";
    private String currentAlbum = "YOUR MUSIC";
    private long currentDurationMs = 180000L;
    private long currentPositionMs = 0L;
    private boolean currentIsPlaying = false;
    private float currentSpeed = 1.0f;

    public static boolean isPlayingActive() {
        return playingActive;
    }

    @Override
    public void onCreate() {
        super.onCreate();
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
            // WakeLock is optional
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

        if (mediaSession != null) {
            MediaMetadata.Builder meta = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, Math.max(1000L, currentDurationMs));

            if (defaultArtwork != null) {
                meta.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, defaultArtwork);
                meta.putBitmap(MediaMetadata.METADATA_KEY_ART, defaultArtwork);
            }
            mediaSession.setMetadata(meta.build());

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
            .setLargeIcon(defaultArtwork)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist)
            .setSubText(currentAlbum)
            .setContentIntent(buildContentPendingIntent())
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(currentIsPlaying)
            .setOnlyAlertOnce(true)
            .addAction(prevAction)
            .addAction(playPauseAction)
            .addAction(nextAction)
            .setStyle(mediaStyle);

        Notification notification = builder.build();

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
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
        currentDurationMs = intent.getLongExtra(EXTRA_DURATION_MS, currentDurationMs);
        currentPositionMs = intent.getLongExtra(EXTRA_POSITION_MS, currentPositionMs);
        currentIsPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, currentIsPlaying);
        currentSpeed = intent.getFloatExtra(EXTRA_SPEED, currentSpeed);

        syncMediaSessionAndNotification();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        playingActive = false;
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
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
  console.log('[prepare-android] Generated MediaPlaybackService.java (ForegroundService + MediaSession + MediaStyle)');
}

function patchNativeMediaSessionPlugin() {
  fs.mkdirSync(JAVA_PKG_DIR, { recursive: true });
  const pluginPath = path.join(JAVA_PKG_DIR, 'NativeMediaSessionPlugin.java');

  const pluginJava = `package com.aduvjp2k3.yourmusic;

import android.Manifest;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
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
        if (
            Build.VERSION.SDK_INT >= 33
            && !askedNotificationPermission
            && getPermissionState("notifications") != PermissionState.GRANTED
        ) {
            askedNotificationPermission = true;
            requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
            return;
        }
        sendUpdateToService(call);
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        sendUpdateToService(call);
    }

    private void sendUpdateToService(PluginCall call) {
        try {
            Intent intent = new Intent(getContext(), MediaPlaybackService.class);
            intent.setAction(MediaPlaybackService.ACTION_UPDATE);
            intent.putExtra(MediaPlaybackService.EXTRA_TITLE, call.getString("title", "YOUR MUSIC"));
            intent.putExtra(MediaPlaybackService.EXTRA_ARTIST, call.getString("artist", "Personal Music Player"));
            intent.putExtra(MediaPlaybackService.EXTRA_ALBUM, call.getString("album", "YOUR MUSIC"));
            double durSec = call.getDouble("durationSec", 180.0);
            double posSec = call.getDouble("positionSec", 0.0);
            boolean playing = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));
            double rate = call.getDouble("playbackRate", 1.0);

            intent.putExtra(MediaPlaybackService.EXTRA_DURATION_MS, Math.round(durSec * 1000.0));
            intent.putExtra(MediaPlaybackService.EXTRA_POSITION_MS, Math.round(posSec * 1000.0));
            intent.putExtra(MediaPlaybackService.EXTRA_IS_PLAYING, playing);
            intent.putExtra(MediaPlaybackService.EXTRA_SPEED, (float) rate);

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
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                try {
                    Window window = getActivity().getWindow();
                    int bgColor = Color.parseColor(isBlack ? "#060608" : "#F7F7F8");
                    window.setStatusBarColor(bgColor);
                    View content = getActivity().findViewById(android.R.id.content);
                    if (content != null) {
                        content.setBackgroundColor(bgColor);
                    }
                    WindowInsetsControllerCompat controller =
                        WindowCompat.getInsetsController(window, window.getDecorView());
                    if (controller != null) {
                        controller.setAppearanceLightStatusBars(!isBlack);
                    }
                } catch (Exception ignored) {
                }
            });
        }
        call.resolve();
    }
}
`;

  fs.writeFileSync(pluginPath, pluginJava, 'utf8');
  console.log('[prepare-android] Generated NativeMediaSessionPlugin.java');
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
        registerPlugin(NativeMediaSessionPlugin.class);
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

    @Override
    public void onPause() {
        super.onPause();
        if (MediaPlaybackService.isPlayingActive() && this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().onResume();
            this.bridge.getWebView().resumeTimers();
        }
    }
}
`;

  fs.writeFileSync(activityPath, javaSource, 'utf8');
  console.log(
    '[prepare-android] Patched MainActivity.java (DeviceMusicPlugin + NativeMediaSessionPlugin + background audio WebView keep-alive + WindowInsets)',
  );
}

patchAndroidManifest();
patchLauncherIcons();
patchBuildGradle();
patchDeviceMusicPlugin();
patchMediaPlaybackService();
patchNativeMediaSessionPlugin();
patchMainActivityInsets();
console.log('[prepare-android] Android project preparation complete.');
