package eg.moonz.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject

/** Android side of the push part of web/sw.js. The server sends data-only messages {title, body, url, tag}. */
class PushService : FirebaseMessagingService() {
    companion object {
        private const val CHANNEL = "moonz"
        fun channel(c: Context) {
            if (Build.VERSION.SDK_INT < 26) return
            val ch = NotificationChannel(CHANNEL, "Moonz", NotificationManager.IMPORTANCE_HIGH)
            ch.enableVibration(true)
            ch.vibrationPattern = longArrayOf(0, 200, 100, 200)
            c.getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val d = message.data
        val open = MainActivity.visible
        if (open != null) {
            open.js("window.moonzPush && window.moonzPush(${JSONObject(d as Map<*, *>)})")
            return
        }
        channel(this)
        val hash = d["url"] ?: "#/"
        val tag = d["tag"] ?: System.currentTimeMillis().toString()
        val intent = Intent(this, MainActivity::class.java)
            .putExtra("hash", hash)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val tap = PendingIntent.getActivity(
            this, tag.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notify)
            .setColor(getColor(R.color.accent))
            .setContentTitle(d["title"] ?: "Moonz")
            .setContentText(d["body"] ?: "")
            .setStyle(NotificationCompat.BigTextStyle().bigText(d["body"] ?: ""))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVibrate(longArrayOf(0, 200, 100, 200))
            .setAutoCancel(true)
            .setContentIntent(tap)
            .build()
        try {
            NotificationManagerCompat.from(this).notify(tag, 1, n)
        } catch (_: SecurityException) {
            // notifications permission not granted
        }
    }
}
