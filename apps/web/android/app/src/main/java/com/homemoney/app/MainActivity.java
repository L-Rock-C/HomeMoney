package com.homemoney.app;

import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.TextUtils;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

public class MainActivity extends BridgeActivity {

    private boolean bridgeAttached = false;
    private boolean pendingOpenReconciliation = false;
    private String pendingReconciliationId = null;
    private boolean pendingOpenTransferRecognition = false;
    private String pendingTransferRecognitionId = null;

    private final BroadcastReceiver notificationReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            syncPendingBankNotifications();
        }
    };

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setupNotificationBridge();
        checkAndRequestPostNotificationPermission();
        handleIntent(getIntent());
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    private void handleIntent(Intent intent) {
        if (intent != null && "OPEN_RECONCILIATION".equals(intent.getAction())) {
            pendingOpenReconciliation = true;
            pendingReconciliationId = intent.getStringExtra("notification_id");

            if (pendingReconciliationId != null) {
                try {
                    int notifIntId = pendingReconciliationId.hashCode() & 0x7fffffff;
                    NotificationManagerCompat.from(this).cancel(notifIntId);
                } catch (Exception ignored) {}
            }

            syncPendingBankNotifications();
            triggerOpenReconciliationEvent();
        } else if (intent != null && "OPEN_TRANSFER_RECOGNITION".equals(intent.getAction())) {
            pendingOpenTransferRecognition = true;
            pendingTransferRecognitionId = intent.getStringExtra("transfer_id");

            if (pendingTransferRecognitionId != null) {
                try {
                    int notifIntId = pendingTransferRecognitionId.hashCode() & 0x7fffffff;
                    NotificationManagerCompat.from(this).cancel(notifIntId);
                } catch (Exception ignored) {}
            }

            triggerOpenTransferEvent();
        }
    }

    public void checkAndRequestPostNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 1002);
            }
        }
    }

    public void ensureListenerConnected() {
        try {
            // Solicita rebind apenas se o serviço não estiver conectado (sem desabilitar/reabilitar o componente)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && BankNotificationListener.instance == null) {
                if (new AndroidNotificationBridge(this).isNotificationAccessGranted()) {
                    ComponentName cn = new ComponentName(this, BankNotificationListener.class);
                    android.service.notification.NotificationListenerService.requestRebind(cn);
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onResume() {
        super.onResume();
        setupNotificationBridge();

        ensureListenerConnected();

        if (BankNotificationListener.instance != null) {
            BankNotificationListener.instance.scanActiveNotifications(false);
        }
        syncPendingBankNotifications();

        try {
            getWindow().getDecorView().postDelayed(() -> {
                if (BankNotificationListener.instance != null) {
                    BankNotificationListener.instance.scanActiveNotifications(false);
                }
                syncPendingBankNotifications();
            }, 400);

            getWindow().getDecorView().postDelayed(() -> {
                if (BankNotificationListener.instance != null) {
                    BankNotificationListener.instance.scanActiveNotifications(false);
                }
                syncPendingBankNotifications();
            }, 1200);
        } catch (Exception ignored) {}

        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction("com.homemoney.app.NOTIFICATION_RECEIVED");
            filter.addAction("com.homemoney.app.NOTIFICATION_DISMISSED");

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(notificationReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(notificationReceiver, filter);
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onPause() {
        super.onPause();
        try {
            unregisterReceiver(notificationReceiver);
        } catch (Exception ignored) {}
    }

    private void setupNotificationBridge() {
        if (bridgeAttached) return;
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                bridgeAttached = true;
                webView.post(() -> {
                    try {
                        webView.addJavascriptInterface(new AndroidNotificationBridge(this), "AndroidNotificationBridge");
                    } catch (Exception ignored) {}
                });
            }
        } catch (Exception ignored) {}
    }

    private String buildBase64DispatchJs(String eventName, String rawJson) {
        String base64 = android.util.Base64.encodeToString(
            rawJson.getBytes(java.nio.charset.StandardCharsets.UTF_8),
            android.util.Base64.NO_WRAP
        );
        return "(function(){try{var bin=atob('" + base64 + "');var bytes=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++){bytes[i]=bin.charCodeAt(i);}var json=new TextDecoder('utf-8').decode(bytes);window.dispatchEvent(new CustomEvent('" + eventName + "',{detail:json}));}catch(e){}})();";
    }

    public void syncPendingBankNotifications() {
        try {
            String pending;
            String dismissed;
            synchronized (BankNotificationListener.PREFS_LOCK) {
                SharedPreferences prefs = getSharedPreferences(BankNotificationListener.PREFS_NAME, Context.MODE_PRIVATE);
                pending = prefs.getString(BankNotificationListener.KEY_PENDING, "[]");
                dismissed = prefs.getString(BankNotificationListener.KEY_DISMISSED, "[]");
            }

            // 1. Sincroniza notificações pendentes (só remove quando o JS confirmar via ackPendingNotifications)
            if (!"[]".equals(pending) && !pending.isEmpty()) {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    WebView webView = getBridge().getWebView();
                    String js = buildBase64DispatchJs("homemoney_android_notifications", pending);
                    webView.post(() -> webView.evaluateJavascript(js, null));
                }
            }

            // 2. Sincroniza notificações dispensadas (só remove quando o JS confirmar via ackDismissedNotifications)
            if (!"[]".equals(dismissed) && !dismissed.isEmpty()) {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    WebView webView = getBridge().getWebView();
                    String jsDismissed = buildBase64DispatchJs("homemoney_android_dismissed_notifications", dismissed);
                    webView.post(() -> webView.evaluateJavascript(jsDismissed, null));
                }
            }

            // 3. Se houver intent para abrir o modal de conciliação ou reconhecimento
            if (pendingOpenReconciliation) {
                triggerOpenReconciliationEvent();
            }
            if (pendingOpenTransferRecognition) {
                triggerOpenTransferEvent();
            }

        } catch (Exception ignored) {}
    }

    private void triggerOpenTransferEvent() {
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                String idArg = pendingTransferRecognitionId != null ? pendingTransferRecognitionId : "";
                String quotedId = JSONObject.quote(idArg);
                String js = "window.dispatchEvent(new CustomEvent('homemoney_open_transfer', { detail: { id: " + quotedId + " } }));";
                webView.post(() -> webView.evaluateJavascript(js, null));
                webView.postDelayed(() -> webView.evaluateJavascript(js, null), 400);
            }
        } catch (Exception ignored) {}
    }

    private void triggerOpenReconciliationEvent() {
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                String idArg = pendingReconciliationId != null ? pendingReconciliationId : "";
                String quotedId = JSONObject.quote(idArg);
                String js = "window.dispatchEvent(new CustomEvent('homemoney_open_reconciliation', { detail: { id: " + quotedId + " } }));";
                webView.post(() -> webView.evaluateJavascript(js, null));
                webView.postDelayed(() -> webView.evaluateJavascript(js, null), 400);
            }
        } catch (Exception ignored) {}
    }

    public static class AndroidNotificationBridge {
        private final Context context;

        public AndroidNotificationBridge(Context context) {
            this.context = context;
        }

        @JavascriptInterface
        public boolean isNotificationAccessGranted() {
            try {
                String pkgName = context.getPackageName();
                final String flat = Settings.Secure.getString(
                        context.getContentResolver(),
                        "enabled_notification_listeners"
                );
                if (!TextUtils.isEmpty(flat)) {
                    final String[] names = flat.split(":");
                    for (String name : names) {
                        final ComponentName cn = ComponentName.unflattenFromString(name);
                        if (cn != null && TextUtils.equals(pkgName, cn.getPackageName())) {
                            return true;
                        }
                    }
                }
            } catch (Exception ignored) {}
            return false;
        }

        @JavascriptInterface
        public boolean isPostNotificationPermissionGranted() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                return context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
            }
            return true;
        }

        @JavascriptInterface
        public void requestPostNotificationPermission() {
            if (context instanceof MainActivity) {
                ((MainActivity) context).runOnUiThread(() -> {
                    ((MainActivity) context).checkAndRequestPostNotificationPermission();
                });
            }
        }

        @JavascriptInterface
        public boolean consumePendingOpenReconciliation() {
            if (context instanceof MainActivity) {
                MainActivity activity = (MainActivity) context;
                boolean shouldOpen = activity.pendingOpenReconciliation;
                activity.pendingOpenReconciliation = false;
                return shouldOpen;
            }
            return false;
        }

        @JavascriptInterface
        public String getPendingReconciliationId() {
            if (context instanceof MainActivity) {
                MainActivity activity = (MainActivity) context;
                String id = activity.pendingReconciliationId;
                activity.pendingReconciliationId = null;
                return id;
            }
            return null;
        }

        @JavascriptInterface
        public String getPendingNotificationsJson() {
            try {
                synchronized (BankNotificationListener.PREFS_LOCK) {
                    SharedPreferences prefs = context.getSharedPreferences(BankNotificationListener.PREFS_NAME, Context.MODE_PRIVATE);
                    return prefs.getString(BankNotificationListener.KEY_PENDING, "[]");
                }
            } catch (Exception e) {
                return "[]";
            }
        }

        private void removeIdsFromPrefsQueue(String key, String idsJson) {
            if (idsJson == null || idsJson.isEmpty()) return;
            try {
                JSONArray ackIds = new JSONArray(idsJson);
                Set<String> idSet = new HashSet<>();
                for (int i = 0; i < ackIds.length(); i++) {
                    String id = ackIds.optString(i, "");
                    if (!id.isEmpty()) idSet.add(id);
                }
                if (idSet.isEmpty()) return;

                synchronized (BankNotificationListener.PREFS_LOCK) {
                    SharedPreferences prefs = context.getSharedPreferences(BankNotificationListener.PREFS_NAME, Context.MODE_PRIVATE);
                    JSONArray current = new JSONArray(prefs.getString(key, "[]"));
                    JSONArray remaining = new JSONArray();
                    for (int i = 0; i < current.length(); i++) {
                        JSONObject obj = current.optJSONObject(i);
                        if (obj != null && !idSet.contains(obj.optString("id", ""))) {
                            remaining.put(obj);
                        }
                    }
                    prefs.edit().putString(key, remaining.toString()).apply();
                }
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void ackPendingNotifications(String idsJson) {
            removeIdsFromPrefsQueue(BankNotificationListener.KEY_PENDING, idsJson);
        }

        @JavascriptInterface
        public void ackDismissedNotifications(String idsJson) {
            removeIdsFromPrefsQueue(BankNotificationListener.KEY_DISMISSED, idsJson);
        }

        @JavascriptInterface
        public void checkNotificationsNow() {
            try {
                if (context instanceof MainActivity) {
                    MainActivity act = (MainActivity) context;
                    act.ensureListenerConnected();

                    if (BankNotificationListener.instance != null) {
                        BankNotificationListener.instance.scanActiveNotifications(false);
                    }
                    act.runOnUiThread(() -> act.syncPendingBankNotifications());

                    try {
                        act.getWindow().getDecorView().postDelayed(() -> {
                            if (BankNotificationListener.instance != null) {
                                BankNotificationListener.instance.scanActiveNotifications(false);
                            }
                            act.syncPendingBankNotifications();
                        }, 400);

                        act.getWindow().getDecorView().postDelayed(() -> {
                            if (BankNotificationListener.instance != null) {
                                BankNotificationListener.instance.scanActiveNotifications(false);
                            }
                            act.syncPendingBankNotifications();
                        }, 1000);
                    } catch (Exception ignored) {}
                } else {
                    if (BankNotificationListener.instance != null) {
                        BankNotificationListener.instance.scanActiveNotifications(false);
                    }
                }
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public boolean consumePendingOpenTransfer() {
            if (context instanceof MainActivity) {
                MainActivity activity = (MainActivity) context;
                boolean shouldOpen = activity.pendingOpenTransferRecognition;
                activity.pendingOpenTransferRecognition = false;
                return shouldOpen;
            }
            return false;
        }

        @JavascriptInterface
        public String getPendingTransferId() {
            if (context instanceof MainActivity) {
                MainActivity activity = (MainActivity) context;
                String id = activity.pendingTransferRecognitionId;
                activity.pendingTransferRecognitionId = null;
                return id;
            }
            return null;
        }

        @JavascriptInterface
        public void postTransferNotification(String senderName, String amountStr, String description, String notifId) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    if (context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        return;
                    }
                }

                String channelId = "homemoney_transfers_channel";
                android.app.NotificationManager manager = (android.app.NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null) {
                    android.app.NotificationChannel channel = manager.getNotificationChannel(channelId);
                    if (channel == null) {
                        channel = new android.app.NotificationChannel(
                            channelId,
                            "Transferências de Contatos",
                            android.app.NotificationManager.IMPORTANCE_HIGH
                        );
                        channel.setDescription("Notificações de transferências e reembolsos gerados por contatos");
                        channel.enableLights(true);
                        channel.enableVibration(true);
                        channel.setShowBadge(true);
                        manager.createNotificationChannel(channel);
                    }
                }

                String safeNotifId = notifId != null && !notifId.isEmpty() ? notifId : String.valueOf(System.currentTimeMillis());
                int notifIntId = safeNotifId.hashCode() & 0x7fffffff;

                Intent openIntent = new Intent(context, MainActivity.class);
                openIntent.setAction("OPEN_TRANSFER_RECOGNITION");
                openIntent.putExtra("transfer_id", safeNotifId);
                openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);

                int flags = android.app.PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    flags |= android.app.PendingIntent.FLAG_IMMUTABLE;
                }
                android.app.PendingIntent openPendingIntent = android.app.PendingIntent.getActivity(
                    context,
                    notifIntId,
                    openIntent,
                    flags
                );

                int appIcon = context.getApplicationInfo().icon != 0 ? context.getApplicationInfo().icon : R.mipmap.ic_launcher;

                androidx.core.app.NotificationCompat.Builder builder = new androidx.core.app.NotificationCompat.Builder(context, channelId)
                    .setSmallIcon(appIcon)
                    .setContentTitle("Transferência de " + senderName + " (" + amountStr + ")")
                    .setContentText(description != null && !description.isEmpty() ? description : "Toque para reconhecer e aceitar ou negar.")
                    .setStyle(new androidx.core.app.NotificationCompat.BigTextStyle()
                        .bigText(senderName + " registrou uma transferência / reembolso de " + amountStr + " em seu nome (" + description + "). Abra para reconhecer e aceitar na sua conta ou recusar."))
                    .setPriority(androidx.core.app.NotificationCompat.PRIORITY_HIGH)
                    .setAutoCancel(true)
                    .setContentIntent(openPendingIntent);

                if (manager != null) {
                    manager.notify(notifIntId, builder.build());
                }
            } catch (Exception e) {
                android.util.Log.e("MainActivity", "Erro ao postar notificação de transferência", e);
            }
        }

        @JavascriptInterface
        public void openNotificationSettings() {
            try {
                Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            } catch (Exception e) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_SETTINGS);
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(fallback);
                } catch (Exception ignored) {}
            }
        }
    }
}
