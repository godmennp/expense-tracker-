package com.anonymous.cn

import android.app.Activity
import android.content.Intent
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule

class SmsListenerModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext), ActivityEventListener {

  companion object {
    var latestSmsModule: SmsListenerModule? = null

    fun emitSms(body: String, sender: String) {
      latestSmsModule?.sendSms(body, sender)
    }
  }

  init {
    latestSmsModule = this
    reactContext.addActivityEventListener(this)
  }

  override fun getName(): String = "SmsListener"

  fun sendSms(body: String, sender: String) {
    if (!reactContext.hasActiveCatalystInstance()) return
    val payload = Arguments.createMap().apply {
      putString("body", body)
      putString("sender", sender)
    }
    reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit("onSmsReceived", payload)
  }

  @ReactMethod
  fun addListener(eventName: String) = Unit

  @ReactMethod
  fun removeListeners(count: Int) = Unit

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) = Unit
  override fun onNewIntent(intent: Intent) = Unit
}
