package com.simdi.reminder;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Window;
import androidx.activity.result.ActivityResult;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Web tarafının erişemediği cihaz işleri: pil kısıtlaması, ayar sayfası, sistem çubukları, dosya kaydetme. */
@CapacitorPlugin(name = "DeviceHealth")
public class DeviceHealthPlugin extends Plugin {

    @PluginMethod
    public void getStatus(PluginCall call) {
        PowerManager power = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        JSObject result = new JSObject();
        result.put("manufacturer", Build.MANUFACTURER);
        result.put("batteryUnrestricted", power.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        call.resolve(result);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Uri app = Uri.fromParts("package", getContext().getPackageName(), null);
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
        call.resolve();
    }

    /** Dosyanın yerini kullanıcı seçer; bu yüzden depolama izni gerekmez. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name"));
        try {
            startActivityForResult(call, intent, "onSaveFileResult");
        } catch (ActivityNotFoundException err) {
            call.reject("Dosya seçici yok", err);
        }
    }

    @ActivityCallback
    private void onSaveFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri target = result.getData() == null ? null : result.getData().getData();
        boolean chosen = result.getResultCode() == Activity.RESULT_OK && target != null;
        if (chosen) {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(target, "wt")) {
                out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            } catch (IOException | RuntimeException err) {
                call.reject("Dosya yazılamadı", err);
                return;
            }
        }
        call.resolve(new JSObject().put("saved", chosen));
    }

    /** Zemin renkleri index.css'teki --surface-canvas ile aynıdır. */
    @PluginMethod
    @SuppressWarnings("deprecation")
    public void setBarsTheme(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        getActivity()
            .runOnUiThread(() -> {
                Window window = getActivity().getWindow();
                WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
                bars.setAppearanceLightStatusBars(!dark);
                bars.setAppearanceLightNavigationBars(!dark);
                // Android 15'ten beri çubuklar saydamdır; öncesinde zeminleri de boyanmalı
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                    int canvas = Color.parseColor(dark ? "#141413" : "#F8F7F4");
                    window.setStatusBarColor(canvas);
                    // Koyu gezinme simgeleri Android 8'de geldi
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) window.setNavigationBarColor(canvas);
                }
                call.resolve();
            });
    }
}
