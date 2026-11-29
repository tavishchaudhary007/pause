package com.pause.guardian.audio

import android.content.Context
import android.content.res.AssetManager
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.URL
import java.util.zip.ZipInputStream

class VoskOfflineTranscriber(context: Context) {

  private val appContext: Context = context.applicationContext
  private val modelLock = Any()

  private var hiModel: Model? = null
  private var enInModel: Model? = null

  data class TranscribeResult(
    val transcript: String,
    val modelLang: String
  )

  data class ModelsStatus(
    val ready: Boolean,
    val hiReady: Boolean,
    val enInReady: Boolean
  )

  fun ensureModelsPrepared(): ModelsStatus {
    synchronized(modelLock) {
      val hiReady = ensureSingleModelPrepared(LANG_HI)
      val enReady = ensureSingleModelPrepared(LANG_EN_IN)
      return ModelsStatus(
        ready = hiReady || enReady,
        hiReady = hiReady,
        enInReady = enReady
      )
    }
  }

  private var streamingId: String? = null
  private var streamingRecognizer: Recognizer? = null

  // Keep decoder state across short audio packets so words spanning packets remain intact.
  fun stream(id: String, path: String, language: String): Map<String, Any> {
    if (streamingId != id) {
      closeStream()
      val model = getOrLoadModel(if (language == "hi") LANG_HI else LANG_EN_IN)
        ?: return mapOf("available" to false)
      streamingRecognizer = Recognizer(model, SAMPLE_RATE_HZ.toFloat())
      streamingId = id
    }
    val recognizer = streamingRecognizer ?: return mapOf("available" to false)
    val pcm = if (path.isEmpty()) null else readWavPcmPayload(File(path))
    val complete = pcm == null || recognizer.acceptWaveForm(pcm, pcm.size)
    val result = if (pcm == null) recognizer.finalResult else if (complete) recognizer.result else recognizer.partialResult
    return mapOf("available" to true, "text" to JSONObject(result).optString(if (complete) "text" else "partial"), "final" to complete)
  }

  fun closeStream(id: String? = null) {
    if (id != null && id != streamingId) return
    streamingRecognizer?.close()
    streamingRecognizer = null
    streamingId = null
  }

  fun transcribeWavChunk(wavPath: String, preferredLang: String): TranscribeResult {
    val cleanPath = if (wavPath.startsWith("file://")) wavPath.removePrefix("file://") else wavPath
    val file = File(cleanPath)
    if (!file.exists() || file.length() <= 44L) {
      return TranscribeResult("", "none")
    }

    val pcmBytes = readWavPcmPayload(file) ?: return TranscribeResult("", "none")
    val primaryLang = if (preferredLang.startsWith("en", ignoreCase = true)) LANG_EN_IN else LANG_HI
    val secondaryLang = if (primaryLang == LANG_HI) LANG_EN_IN else LANG_HI

    val primaryText = runModelOnPcm(primaryLang, pcmBytes)
    val primaryWordCount = primaryText.split(Regex("\\s+")).count { it.isNotBlank() }

    // If primary model returned nothing or very short text, also check secondary model
    // so Hinglish or cross-language scammers (e.g. Hindi mode user receiving English scam) are caught.
    if (primaryWordCount >= 3) {
      return TranscribeResult(primaryText, primaryLang)
    }

    val secondaryText = runModelOnPcm(secondaryLang, pcmBytes)
    if (secondaryText.isBlank()) {
      return TranscribeResult(primaryText, if (primaryText.isNotBlank()) primaryLang else "none")
    }
    if (primaryText.isBlank()) {
      return TranscribeResult(secondaryText, secondaryLang)
    }
    return if (secondaryText.length > primaryText.length) {
      TranscribeResult(secondaryText, secondaryLang)
    } else {
      TranscribeResult(primaryText, primaryLang)
    }
  }

  private fun runModelOnPcm(langKey: String, pcmBytes: ByteArray): String {
    val model = getOrLoadModel(langKey) ?: return ""
    var recognizer: Recognizer? = null
    return try {
      recognizer = Recognizer(model, SAMPLE_RATE_HZ.toFloat())
      val out = mutableListOf<String>()

      var offset = 0
      while (offset < pcmBytes.size) {
        val len = minOf(4096, pcmBytes.size - offset)
        val chunk = pcmBytes.copyOfRange(offset, offset + len)
        if (recognizer.acceptWaveForm(chunk, len)) {
          extractTextField(recognizer.result)?.let { if (it.isNotBlank()) out.add(it) }
        }
        offset += len
      }

      extractTextField(recognizer.finalResult)?.let { if (it.isNotBlank()) out.add(it) }
      out.joinToString(" ").trim()
    } catch (_: Exception) {
      ""
    } finally {
      try {
        recognizer?.close()
      } catch (_: Exception) {
      }
    }
  }

  private fun extractTextField(jsonStr: String?): String? {
    if (jsonStr.isNullOrBlank()) return null
    return try {
      JSONObject(jsonStr).optString("text", "").trim()
    } catch (_: Exception) {
      null
    }
  }

  private fun getOrLoadModel(langKey: String): Model? {
    synchronized(modelLock) {
      val existing = if (langKey == LANG_HI) hiModel else enInModel
      if (existing != null) return existing

      if (!ensureSingleModelPrepared(langKey)) {
        return null
      }
      val dir = getModelDir(langKey)
      return try {
        val loaded = Model(dir.absolutePath)
        if (langKey == LANG_HI) {
          hiModel = loaded
        } else {
          enInModel = loaded
        }
        loaded
      } catch (_: OutOfMemoryError) {
        // On lower-RAM phones, unload the opposite model before retrying so at least one fits.
        if (langKey == LANG_HI) {
          enInModel?.close()
          enInModel = null
        } else {
          hiModel?.close()
          hiModel = null
        }
        try {
          val retry = Model(dir.absolutePath)
          if (langKey == LANG_HI) hiModel = retry else enInModel = retry
          retry
        } catch (_: Exception) {
          null
        }
      } catch (_: Exception) {
        null
      }
    }
  }

  private fun ensureSingleModelPrepared(langKey: String): Boolean {
    val targetDir = getModelDir(langKey)
    if (isModelDirectoryValid(targetDir)) {
      return true
    }

    val assetPath = if (langKey == LANG_HI) "vosk-models/hi" else "vosk-models/en-in"
    if (hasAssetDirectory(appContext.assets, assetPath)) {
      if (copyAssetTree(appContext.assets, assetPath, targetDir) && isModelDirectoryValid(targetDir)) {
        File(targetDir, READY_MARKER).writeText("1")
        return true
      }
    }

    // Fallback when APK was built with VOSK_SKIP_MODEL_DOWNLOAD=true: fetch official zip if online.
    val url = if (langKey == LANG_HI) HI_MODEL_URL else EN_IN_MODEL_URL
    val prefix = if (langKey == LANG_HI) HI_MODEL_ROOT else EN_IN_MODEL_ROOT
    return try {
      downloadAndExtractModel(url, prefix, targetDir) && isModelDirectoryValid(targetDir)
    } catch (_: Exception) {
      false
    }
  }

  private fun getModelDir(langKey: String): File {
    val root = File(appContext.filesDir, "vosk-models")
    if (!root.exists()) root.mkdirs()
    return File(root, langKey)
  }

  private fun isModelDirectoryValid(dir: File): Boolean {
    return dir.exists() &&
      File(dir, "conf/mfcc.conf").exists() &&
      File(dir, "am/final.mdl").exists()
  }

  private fun hasAssetDirectory(assets: AssetManager, path: String): Boolean {
    return try {
      val list = assets.list(path)
      list != null && list.isNotEmpty()
    } catch (_: Exception) {
      false
    }
  }

  private fun copyAssetTree(assets: AssetManager, assetPath: String, targetDir: File): Boolean {
    return try {
      val children = assets.list(assetPath) ?: return false
      if (children.isEmpty()) {
        targetDir.parentFile?.mkdirs()
        assets.open(assetPath).use { input ->
          FileOutputStream(targetDir).use { output ->
            input.copyTo(output)
          }
        }
        true
      } else {
        targetDir.mkdirs()
        for (child in children) {
          copyAssetTree(assets, "$assetPath/$child", File(targetDir, child))
        }
        true
      }
    } catch (_: Exception) {
      false
    }
  }

  private fun downloadAndExtractModel(url: String, rootPrefix: String, targetDir: File): Boolean {
    targetDir.deleteRecursively()
    targetDir.mkdirs()
    val tmpZip = File.createTempFile("vosk_dl_", ".zip", appContext.cacheDir)
    return try {
      URL(url).openConnection().apply {
        connectTimeout = 8000
        readTimeout = 15000
      }.getInputStream().use { input ->
        FileOutputStream(tmpZip).use { output ->
          input.copyTo(output)
        }
      }
      val prefixSlash = if (rootPrefix.endsWith("/")) rootPrefix else "$rootPrefix/"
      ZipInputStream(FileInputStream(tmpZip)).use { zis ->
        var entry = zis.nextEntry
        val buf = ByteArray(8192)
        while (entry != null) {
          val rawName = entry.name
          val rel = if (rawName.startsWith(prefixSlash)) rawName.removePrefix(prefixSlash) else rawName
          if (rel.isNotEmpty()) {
            val outFile = File(targetDir, rel)
            val canonicalTarget = targetDir.canonicalPath + File.separator
            if (!outFile.canonicalPath.startsWith(canonicalTarget)) {
              throw SecurityException("Blocked zip traversal: $rawName")
            }
            if (entry.isDirectory) {
              outFile.mkdirs()
            } else {
              outFile.parentFile?.mkdirs()
              FileOutputStream(outFile).use { fos ->
                while (true) {
                  val read = zis.read(buf)
                  if (read <= 0) break
                  fos.write(buf, 0, read)
                }
              }
            }
          }
          entry = zis.nextEntry
        }
      }
      true
    } finally {
      tmpZip.delete()
    }
  }

  private fun readWavPcmPayload(file: File): ByteArray? {
    return try {
      FileInputStream(file).use { fis ->
        val allBytes = ByteArrayOutputStream()
        val buf = ByteArray(8192)
        while (true) {
          val n = fis.read(buf)
          if (n <= 0) break
          allBytes.write(buf, 0, n)
        }
        val raw = allBytes.toByteArray()
        if (raw.size <= 44) return null

        // Locate "data" chunk cleanly or default to standard 44-byte WAV header offset.
        var idx = 12
        while (idx + 8 <= raw.size) {
          val tag = String(raw, idx, 4, Charsets.US_ASCII)
          val size = (raw[idx + 4].toInt() and 0xFF) or
            ((raw[idx + 5].toInt() and 0xFF) shl 8) or
            ((raw[idx + 6].toInt() and 0xFF) shl 16) or
            ((raw[idx + 7].toInt() and 0xFF) shl 24)
          val dataStart = idx + 8
          if (tag == "data") {
            val dataEnd = minOf(raw.size, dataStart + size.coerceAtLeast(0))
            return raw.copyOfRange(dataStart, dataEnd)
          }
          idx = dataStart + size.coerceAtLeast(0)
        }
        raw.copyOfRange(44, raw.size)
      }
    } catch (_: Exception) {
      null
    }
  }

  fun release() {
    closeStream()
    synchronized(modelLock) {
      try {
        hiModel?.close()
      } catch (_: Exception) {
      }
      try {
        enInModel?.close()
      } catch (_: Exception) {
      }
      hiModel = null
      enInModel = null
    }
  }

  companion object {
    const val LANG_HI = "hi"
    const val LANG_EN_IN = "en-in"
    private const val SAMPLE_RATE_HZ = 16000
    private const val READY_MARKER = ".model_ready"
    private const val HI_MODEL_URL = "https://alphacephei.com/vosk/models/vosk-model-small-hi-0.22.zip"
    private const val HI_MODEL_ROOT = "vosk-model-small-hi-0.22"
    private const val EN_IN_MODEL_URL = "https://alphacephei.com/vosk/models/vosk-model-small-en-in-0.4.zip"
    private const val EN_IN_MODEL_ROOT = "vosk-model-small-en-in-0.4"
  }
}
