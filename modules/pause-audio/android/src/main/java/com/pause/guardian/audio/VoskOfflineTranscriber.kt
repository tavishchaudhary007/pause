package com.pause.guardian.audio

import android.app.ActivityManager
import android.content.Context
import android.content.res.AssetManager
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.URL
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.zip.ZipInputStream

/**
 * Offline recognizer for the real-call path.
 *
 * Accuracy contract:
 *  - The WAV header is the source of truth for the sample rate. Vosk is always built with
 *    that exact rate, never a hardcoded 16000 that may disagree with the recorded bytes.
 *  - Only 16-bit little-endian mono PCM is accepted. Anything else is rejected and logged
 *    instead of being read as int16 (which produces confident nonsense).
 *  - Hindi and Indian-English models decode the same packet in parallel. The higher
 *    average word confidence is used for display; both texts and both grammar keyword
 *    streams are returned so the rule engine can union them.
 *  - A second grammar-mode recognizer per language spots the scam vocabulary even when
 *    free recognition is noisy.
 */
class VoskOfflineTranscriber(context: Context) {

  private val appContext: Context = context.applicationContext
  private val modelLock = Any()

  private var hiModel: Model? = null
  private var enInModel: Model? = null

  data class TranscribeResult(
    val transcript: String,
    val modelLang: String,
    val altTranscript: String = "",
    val confidence: Double = 0.0,
    val keywordHits: List<Map<String, Any>> = emptyList(),
    val format: Map<String, Any>? = null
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

  private data class WavPayload(
    val pcm: ByteArray,
    val sampleRate: Int,
    val channels: Int,
    val bitsPerSample: Int,
    val encoding: String
  )

  private data class Recognition(
    val lang: String,
    val text: String,
    val confidence: Double,
    val complete: Boolean,
    val keywordHits: List<Map<String, Any>> = emptyList()
  )

  private data class RecognizerSet(
    val free: Recognizer,
    val grammar: Recognizer,
    val rate: Int
  )

  private var streamingId: String? = null
  private var streamingRate = SAMPLE_RATE_HZ
  private val streamingRecognizers = mutableMapOf<String, RecognizerSet>()
  private val recognizerLock = Any()
  private var streamingChunkIndex = 0

  /** Two recognizers on two independent Model objects, decoded concurrently. */
  private val decodePool = Executors.newFixedThreadPool(2)

  /**
   * Two small models fit comfortably on ordinary phones but not on low-RAM devices.
   * When memory is tight we alternate models per chunk instead of loading both, and
   * report `dual=false` so the UI/log explains the lower coverage.
   */
  private fun canRunBothModels(): Boolean {
    val am = appContext.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return true
    if (am.isLowRamDevice) return false
    return am.memoryClass >= 192
  }

  /**
   * Feeds one audio packet to the Hindi and the Indian-English recognizer in parallel,
   * returns the higher-confidence transcript for display plus the other model's text and
   * all grammar keyword hits so the JS rule engine can union the matches.
   */
  fun stream(id: String, path: String, language: String): Map<String, Any> {
    if (streamingId != id) {
      closeStream()
      streamingId = id
      streamingChunkIndex = 0
    }
    val dual = canRunBothModels()
    streamingChunkIndex += 1
    val langs = if (dual) {
      listOf(LANG_HI, LANG_EN_IN)
    } else {
      // Alternate models per chunk on low-memory phones (half the coverage per chunk).
      listOf(if (streamingChunkIndex % 2 == 0) LANG_HI else LANG_EN_IN)
    }

    val payload = if (path.isEmpty()) null else readWavPayload(File(path))
    if (path.isNotEmpty() && payload == null) {
      Log.w(TAG, "audio format rejected: not 16-bit little-endian mono PCM (id=$id)")
      return mapOf("available" to false, "formatError" to "not 16-bit LE mono PCM")
    }
    if (payload != null) streamingRate = payload.sampleRate

    // Both models see the same audio packet. They are separate Model/Recognizer pairs,
    // so decoding them on two threads is safe and keeps up with real-time audio.
    val readings = if (langs.size > 1) {
      val futures = langs.map { langKey ->
        decodePool.submit(Callable { decodePacket(langKey, payload?.pcm, streamingRate) })
      }
      futures.mapNotNull { future ->
        try {
          future.get()
        } catch (err: Exception) {
          Log.w(TAG, "parallel decode failed: ${err.message}")
          null
        }
      }
    } else {
      langs.mapNotNull { decodePacket(it, payload?.pcm, streamingRate) }
    }

    if (readings.isEmpty()) {
      Log.w(TAG, "no Vosk recognizer available for this chunk")
      return mapOf("available" to false)
    }

    val ranked = readings.sortedWith(
      compareByDescending<Recognition> { it.confidence }.thenByDescending { it.text.length }
    )
    val best = ranked.first()
    val alt = ranked.drop(1).firstOrNull { it.text.isNotBlank() && it.text != best.text }
    val hits = unionKeywordHits(readings.flatMap { it.keywordHits })
    val format = payload?.let {
      mapOf(
        "sampleRate" to it.sampleRate,
        "channels" to it.channels,
        "bitsPerSample" to it.bitsPerSample,
        "encoding" to it.encoding,
        "recognizerRate" to streamingRate,
        "source" to PauseAccessibilityService.currentAudioSourceName()
      )
    }
    Log.i(
      TAG,
      "chunk id=$id model=${best.lang} dual=$dual final=${best.complete} " +
        "rate=${payload?.sampleRate ?: streamingRate}Hz ch=${payload?.channels ?: 1} " +
        "bits=${payload?.bitsPerSample ?: 16} text=${best.text.take(100)} alt=${alt?.text?.take(80) ?: ""} " +
        "kw=${hits.size}"
    )
    return mapOf(
      "available" to true,
      "text" to best.text,
      "altText" to (alt?.text ?: ""),
      "final" to best.complete,
      "modelLang" to best.lang,
      "confidence" to best.confidence,
      "dual" to dual,
      "keywordHits" to hits,
      "format" to (format ?: emptyMap<String, Any>())
    )
  }

  private fun decodePacket(langKey: String, pcm: ByteArray?, rate: Int): Recognition? {
    val model = getOrLoadModel(langKey) ?: run {
      Log.w(TAG, "model $langKey unavailable")
      return null
    }
    return try {
      val set = synchronized(recognizerLock) {
        val existing = streamingRecognizers[langKey]
        if (existing != null && existing.rate != rate) {
          try {
            existing.free.close()
            existing.grammar.close()
          } catch (_: Exception) {
          }
          streamingRecognizers.remove(langKey)
        }
        streamingRecognizers.getOrPut(langKey) {
          RecognizerSet(
            free = Recognizer(model, rate.toFloat()),
            grammar = Recognizer(model, rate.toFloat(), buildGrammar(langKey)),
            rate = rate
          )
        }
      }
      if (pcm == null) {
        readFinal(set, langKey)
      } else {
        readStreaming(set, langKey, pcm)
      }
    } catch (err: Exception) {
      Log.w(TAG, "stream $langKey failed: ${err.message}")
      null
    }
  }

  private fun readStreaming(set: RecognizerSet, langKey: String, pcm: ByteArray): Recognition {
    val freeComplete = set.free.acceptWaveForm(pcm, pcm.size)
    val freeJson = if (freeComplete) set.free.result else set.free.partialResult
    val freeObj = JSONObject(freeJson)
    val text = freeObj.optString(if (freeComplete) "text" else "partial", "").trim()
    val confidence = if (text.isBlank()) {
      0.0
    } else if (freeComplete) {
      averageWordConfidence(freeObj)
    } else {
      // Partial results carry no confidences; use a neutral score and let text length
      // break ties between the two models.
      0.55
    }

    val grammarComplete = set.grammar.acceptWaveForm(pcm, pcm.size)
    val grammarJson = if (grammarComplete) set.grammar.result else set.grammar.partialResult
    val hits = parseKeywordHits(grammarJson, langKey, grammarComplete)
    if (hits.isNotEmpty()) {
      Log.i(
        TAG,
        "grammar hits model=$langKey complete=$grammarComplete " +
          hits.joinToString(",") { "${it["term"]}@${it["confidence"]}" }
      )
    }
    return Recognition(langKey, text, confidence, freeComplete, hits)
  }

  private fun readFinal(set: RecognizerSet, langKey: String): Recognition {
    val freeObj = JSONObject(set.free.finalResult)
    val text = freeObj.optString("text", "").trim()
    val grammarObj = JSONObject(set.grammar.finalResult)
    val hits = parseKeywordHits(grammarObj.toString(), langKey, true)
    return Recognition(
      langKey,
      text,
      if (text.isBlank()) 0.0 else averageWordConfidence(freeObj),
      true,
      hits
    )
  }

  private fun averageWordConfidence(resultJson: JSONObject): Double {
    val words = resultJson.optJSONArray("result") ?: return 0.6
    var sum = 0.0
    var count = 0
    for (i in 0 until words.length()) {
      val word = words.optJSONObject(i) ?: continue
      if (word.has("conf")) {
        sum += word.optDouble("conf", 0.0)
        count += 1
      }
    }
    if (count == 0) return 0.6
    // Vosk confidences are 0..1 log-likelihoods; clamp so tiny models do not dominate.
    return (sum / count).coerceIn(0.0, 1.0)
  }

  private fun parseKeywordHits(json: String?, langKey: String, complete: Boolean): List<Map<String, Any>> {
    if (json.isNullOrBlank()) return emptyList()
    return try {
      val obj = JSONObject(json)
      val words = obj.optJSONArray("result")
      val out = mutableListOf<Map<String, Any>>()
      if (complete && words != null) {
        for (i in 0 until words.length()) {
          val word = words.optJSONObject(i) ?: continue
          val term = word.optString("word", "").trim()
          if (!validGrammarTerm(term)) continue
          out.add(
            mapOf(
              "term" to term,
              "confidence" to word.optDouble("conf", 0.0).coerceIn(0.0, 1.0),
              "lang" to langKey
            )
          )
        }
      } else {
        val text = obj.optString(if (complete) "text" else "partial", "").trim()
        // Grammar partials have no word confidences; use the tuned floor so the JS
        // threshold can still reject them when needed.
        for (term in text.split(Regex("\\s+"))) {
          if (!validGrammarTerm(term)) continue
          out.add(mapOf("term" to term, "confidence" to GRAMMAR_PARTIAL_CONFIDENCE, "lang" to langKey))
        }
      }
      out
    } catch (_: Exception) {
      emptyList()
    }
  }

  private fun validGrammarTerm(term: String): Boolean {
    val clean = term.trim()
    return clean.isNotEmpty() && clean != "[unk]" && clean != "unk" && clean.length >= 2
  }

  private fun unionKeywordHits(hits: List<Map<String, Any>>): List<Map<String, Any>> {
    val seen = mutableSetOf<String>()
    val out = mutableListOf<Map<String, Any>>()
    for (hit in hits) {
      val term = hit["term"] as? String ?: continue
      val key = term.lowercase()
      if (!seen.add(key)) continue
      out.add(hit)
    }
    return out
  }

  fun closeStream(id: String? = null) {
    if (id != null && id != streamingId) return
    synchronized(recognizerLock) {
      streamingRecognizers.values.forEach {
        try {
          it.free.close()
          it.grammar.close()
        } catch (_: Exception) {
        }
      }
      streamingRecognizers.clear()
    }
    streamingId = null
    streamingChunkIndex = 0
  }

  fun transcribeWavChunk(wavPath: String, preferredLang: String): TranscribeResult {
    val cleanPath = if (wavPath.startsWith("file://")) wavPath.removePrefix("file://") else wavPath
    val file = File(cleanPath)
    if (!file.exists() || file.length() <= 44L) {
      return TranscribeResult("", "none")
    }

    val payload = readWavPayload(file) ?: return TranscribeResult("", "none")
    // Mixed-language by default: run both models on the same audio and keep the one
    // with the more usable text; the other becomes altTranscript for rule unioning.
    val preferredModelLang =
      if (preferredLang.startsWith("en", ignoreCase = true)) LANG_EN_IN else LANG_HI
    val hi = runModelOnPcm(LANG_HI, payload.pcm, payload.sampleRate)
    val en = runModelOnPcm(LANG_EN_IN, payload.pcm, payload.sampleRate)
    val readings = listOf(hi, en).sortedWith(
      compareByDescending<Recognition> { it.confidence }.thenByDescending { it.text.length }
    )
    val best = readings.first()
    val other = readings.firstOrNull { it.lang != best.lang }?.text ?: ""
    val hits = unionKeywordHits(readings.flatMap { it.keywordHits })
    val hitText = hits.joinToString(" ") { it["term"] as? String ?: "" }.trim()
    val altText = listOf(other, hitText).filter { it.isNotBlank() }.joinToString(" ").trim()
    if (best.text.isBlank() && altText.isBlank()) {
      return TranscribeResult("", predictableOrNone(preferredModelLang), "", 0.0, hits, formatMap(payload))
    }
    return TranscribeResult(
      best.text,
      best.lang,
      altText,
      if (best.text.split(Regex("\\s+")).count { it.isNotBlank() } >= 3) 0.75 else 0.5,
      hits,
      formatMap(payload)
    )
  }

  private fun formatMap(payload: WavPayload): Map<String, Any> = mapOf(
    "sampleRate" to payload.sampleRate,
    "channels" to payload.channels,
    "bitsPerSample" to payload.bitsPerSample,
    "encoding" to payload.encoding,
    "recognizerRate" to payload.sampleRate,
    "source" to PauseAccessibilityService.currentAudioSourceName()
  )

  private fun predictableOrNone(preferredLang: String) = if (preferredLang.isNotBlank()) preferredLang else "none"

  private fun runModelOnPcm(langKey: String, pcmBytes: ByteArray, rate: Int): Recognition {
    val model = getOrLoadModel(langKey) ?: return Recognition(langKey, "", 0.0, true)
    var recognizer: Recognizer? = null
    var grammar: Recognizer? = null
    return try {
      recognizer = Recognizer(model, rate.toFloat())
      grammar = Recognizer(model, rate.toFloat(), buildGrammar(langKey))
      val out = mutableListOf<String>()
      val hits = mutableListOf<Map<String, Any>>()
      var totalConf = 0.0
      var confCount = 0

      var offset = 0
      while (offset < pcmBytes.size) {
        val len = minOf(4096, pcmBytes.size - offset)
        val chunk = pcmBytes.copyOfRange(offset, offset + len)
        if (recognizer.acceptWaveForm(chunk, len)) {
          val obj = JSONObject(recognizer.result)
          extractTextField(obj)?.let { if (it.isNotBlank()) out.add(it) }
          totalConf += averageWordConfidence(obj)
          confCount += 1
        }
        if (grammar.acceptWaveForm(chunk, len)) {
          hits.addAll(parseKeywordHits(grammar.result, langKey, true))
        }
        offset += len
      }

      val finalObj = JSONObject(recognizer.finalResult)
      extractTextField(finalObj)?.let { if (it.isNotBlank()) out.add(it) }
      totalConf += averageWordConfidence(finalObj)
      confCount += 1
      hits.addAll(parseKeywordHits(grammar.finalResult, langKey, true))
      Recognition(
        langKey,
        out.joinToString(" ").trim(),
        if (confCount == 0) 0.0 else (totalConf / confCount).coerceIn(0.0, 1.0),
        true,
        hits
      )
    } catch (_: Exception) {
      Recognition(langKey, "", 0.0, true)
    } finally {
      try {
        recognizer?.close()
      } catch (_: Exception) {
      }
      try {
        grammar?.close()
      } catch (_: Exception) {
      }
    }
  }

  private fun extractTextField(json: JSONObject?): String? {
    if (json == null) return null
    return json.optString("text", "").trim()
  }

  private fun buildGrammar(langKey: String): String {
    val terms = if (langKey == LANG_HI) GRAMMAR_TERMS_DEVANAGARI else GRAMMAR_TERMS_LATIN
    val array = JSONArray()
    terms.forEach { array.put(it) }
    array.put("[unk]")
    return array.toString()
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

  /**
   * Parses the WAV header and returns exactly the bytes Vosk will receive. Rejecting a
   * non-16-bit / non-mono / float payload is deliberate: reading those bytes as int16
   * is the classic "confident but wrong words" failure.
   */
  private fun readWavPayload(file: File): WavPayload? {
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

        var sampleRate = 0
        var channels = 0
        var bitsPerSample = 0
        var audioFormat = 0
        var dataStart = -1
        var dataBytes = 0

        var idx = 12
        while (idx + 8 <= raw.size) {
          val tag = String(raw, idx, 4, Charsets.US_ASCII)
          val size = (raw[idx + 4].toInt() and 0xFF) or
            ((raw[idx + 5].toInt() and 0xFF) shl 8) or
            ((raw[idx + 6].toInt() and 0xFF) shl 16) or
            ((raw[idx + 7].toInt() and 0xFF) shl 24)
          val body = idx + 8
          if (tag == "fmt " && body + 16 <= raw.size) {
            audioFormat = raw[body].toInt() and 0xFF
            channels = (raw[body + 2].toInt() and 0xFF) or ((raw[body + 3].toInt() and 0xFF) shl 8)
            sampleRate = (raw[body + 4].toInt() and 0xFF) or
              ((raw[body + 5].toInt() and 0xFF) shl 8) or
              ((raw[body + 6].toInt() and 0xFF) shl 16) or
              ((raw[body + 7].toInt() and 0xFF) shl 24)
            bitsPerSample = (raw[body + 14].toInt() and 0xFF) or ((raw[body + 15].toInt() and 0xFF) shl 8)
          }
          if (tag == "data") {
            dataStart = body
            dataBytes = minOf(maxOf(0, size), raw.size - body)
            break
          }
          idx = body + maxOf(0, size) + (size and 1)
        }

        if (dataStart < 0 || dataBytes <= 0) {
          // Standard 44-byte header fallback for broken encoders.
          dataStart = 44
          dataBytes = raw.size - 44
        }
        // Force the canonical capture format only when the header is absent/broken.
        if (sampleRate <= 0) sampleRate = SAMPLE_RATE_HZ
        if (channels <= 0) channels = 1
        if (bitsPerSample <= 0) bitsPerSample = 16
        if (audioFormat == 0) audioFormat = 1

        val supported = audioFormat == 1 && channels == 1 && bitsPerSample == 16
        if (!supported) {
          Log.w(
            TAG,
            "rejected WAV format=${audioFormat} rate=${sampleRate}Hz ch=${channels} bits=${bitsPerSample} " +
              "file=${file.name}"
          )
          return null
        }

        val evenBytes = dataBytes and 1.inv()
        val pcm = raw.copyOfRange(dataStart, dataStart + evenBytes)
        WavPayload(pcm, sampleRate, channels, bitsPerSample, "pcm_s16le")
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
    private const val TAG = "PauseOverlay"
    const val LANG_HI = "hi"
    const val LANG_EN_IN = "en-in"
    private const val SAMPLE_RATE_HZ = 16000
    private const val GRAMMAR_PARTIAL_CONFIDENCE = 0.45
    private const val READY_MARKER = ".model_ready"
    private const val HI_MODEL_URL = "https://alphacephei.com/vosk/models/vosk-model-small-hi-0.22.zip"
    private const val HI_MODEL_ROOT = "vosk-model-small-hi-0.22"
    private const val EN_IN_MODEL_URL = "https://alphacephei.com/vosk/models/vosk-model-small-en-in-0.4.zip"
    private const val EN_IN_MODEL_ROOT = "vosk-model-small-en-in-0.4"

    /** Must stay in sync with src/engine/keywordSpotting.ts. */
    private val GRAMMAR_TERMS_LATIN = listOf(
      "otp", "o t p", "oh t p", "one time password", "verification code", "six digit code",
      "kyc", "k y c", "update your kyc", "kyc expired", "kyc update",
      "upi pin", "pin", "atm pin", "mpin", "cvv", "password",
      "screen share", "screen sharing", "anydesk", "any desk", "teamviewer", "quick support",
      "rustdesk", "remote access", "app download",
      "police", "cbi", "crime branch", "cyber cell", "digital arrest", "arrest", "giraftar",
      "warrant", "court notice", "aadhaar",
      "account block", "account blocked", "band ho jayega", "block ho jayega", "suspend",
      "expire", "expired", "deactivate",
      "urgent", "jaldi", "turant", "abhi turant", "ten minutes", "immediately",
      "kisi ko mat batana", "kisi ko nahi batana", "do not tell anyone", "dont tell anyone",
      "paise bhejo", "transfer", "qr scan", "scan this qr",
      "sir please", "maine kuch nahi kiya",
      "state police", "income tax", "trai",
      "zero", "oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
      "shunya", "sifar", "ek", "do", "teen", "chaar", "paanch", "chhah", "saat", "aath", "nau"
    )

    private val GRAMMAR_TERMS_DEVANAGARI = listOf(
      "ओटीपी", "ओ टी पी", "वन टाइम पासवर्ड", "वेरिफिकेशन कोड",
      "केवाईसी", "केवाईसी एक्सपायर", "केवाईसी अपडेट",
      "यूपीआई पिन", "पिन", "एटीएम पिन", "सीवीवी", "पासवर्ड",
      "स्क्रीन शेयर", "एनीडेस्क", "टीमव्यूअर", "ऐप डाउनलोड", "रिमोट एक्सेस",
      "पुलिस", "सीबीआई", "साइबर सेल", "डिजिटल अरेस्ट", "गिरफ्तार", "गिरफ्तारी", "वारंट",
      "खाता बंद", "बंद हो जाएगा", "ब्लॉक हो जाएगा", "निलंबित",
      "एक्सपायर", "समाप्त", "बंद",
      "तुरंत", "जल्दी", "दस मिनट",
      "किसी को मत बताना", "किसी को नहीं बताना",
      "पैसे भेजो", "ट्रांसफर", "क्यूआर स्कैन",
      "सर प्लीज", "मैंने कुछ नहीं किया",
      "शून्य", "एक", "दो", "तीन", "चार", "पांच", "छह", "सात", "आठ", "नौ",
      "०", "१", "२", "३", "४", "५", "६", "७", "८", "९"
    )
  }
}
