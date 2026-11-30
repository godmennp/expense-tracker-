package com.anonymous.cn

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

class SmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

    val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
    val body = messages.joinToString("") { it.messageBody.orEmpty() }
    val sender = messages.firstOrNull()?.originatingAddress.orEmpty()
    if (body.isBlank()) return

    SmsListenerModule.emitSms(body, sender)
  }
}
