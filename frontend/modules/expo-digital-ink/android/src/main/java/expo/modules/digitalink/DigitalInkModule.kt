package expo.modules.digitalink

import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognition
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModel
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModelIdentifier
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizerOptions
import com.google.mlkit.vision.digitalink.recognition.Ink
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * On-device handwriting-to-text via Google ML Kit Digital Ink Recognition.
 * Standalone ML Kit (not Firebase) — no google-services.json, no API keys.
 * Language models are downloaded on first use (~20 MB per language).
 *
 * JS surface (see ../index.ts):
 *     isModelDownloaded(languageTag): Promise<Boolean>
 *     downloadModel(languageTag): Promise<Unit>
 *     recognize(strokes, languageTag): Promise<Array<{ text, score? }>>
 */
class DigitalInkModule : Module() {
  private val modelManager: RemoteModelManager by lazy { RemoteModelManager.getInstance() }

  private fun modelFor(languageTag: String): DigitalInkRecognitionModel? {
    val id = DigitalInkRecognitionModelIdentifier.fromLanguageTag(languageTag) ?: return null
    return DigitalInkRecognitionModel.builder(id).build()
  }

  override fun definition() = ModuleDefinition {
    Name("DigitalInk")

    AsyncFunction("isModelDownloaded") { languageTag: String, promise: Promise ->
      val model = modelFor(languageTag)
        ?: return@AsyncFunction promise.reject("E_LANG", "Unsupported language tag: $languageTag", null)
      modelManager.isModelDownloaded(model)
        .addOnSuccessListener { downloaded -> promise.resolve(downloaded) }
        .addOnFailureListener { e -> promise.reject("E_CHECK", e.message ?: "isModelDownloaded failed", e) }
    }

    AsyncFunction("downloadModel") { languageTag: String, promise: Promise ->
      val model = modelFor(languageTag)
        ?: return@AsyncFunction promise.reject("E_LANG", "Unsupported language tag: $languageTag", null)
      val conditions = DownloadConditions.Builder().build()
      modelManager.download(model, conditions)
        .addOnSuccessListener { promise.resolve(null) }
        .addOnFailureListener { e -> promise.reject("E_DOWNLOAD", e.message ?: "download failed", e) }
    }

    AsyncFunction("recognize") { strokesArg: List<Map<String, Any>>, languageTag: String, promise: Promise ->
      val model = modelFor(languageTag)
        ?: return@AsyncFunction promise.reject("E_LANG", "Unsupported language tag: $languageTag", null)
      modelManager.isModelDownloaded(model)
        .addOnSuccessListener { ready ->
          if (!ready) {
            promise.reject("E_MODEL", "Model not downloaded for $languageTag", null)
            return@addOnSuccessListener
          }
          val recognizer = DigitalInkRecognition.getClient(
            DigitalInkRecognizerOptions.builder(model).build()
          )
          val inkBuilder = Ink.builder()
          for (s in strokesArg) {
            @Suppress("UNCHECKED_CAST")
            val pts = s["points"] as? List<Map<String, Any>> ?: continue
            val strokeBuilder = Ink.Stroke.builder()
            for (p in pts) {
              val x = (p["x"] as? Number)?.toFloat() ?: 0f
              val y = (p["y"] as? Number)?.toFloat() ?: 0f
              val t = (p["t"] as? Number)?.toLong() ?: 0L
              strokeBuilder.addPoint(Ink.Point.create(x, y, t))
            }
            inkBuilder.addStroke(strokeBuilder.build())
          }
          val ink = inkBuilder.build()
          recognizer.recognize(ink)
            .addOnSuccessListener { result ->
              val out = result.candidates.map { c ->
                mapOf<String, Any?>(
                  "text" to c.text,
                  "score" to (c.score ?: 0.0)
                )
              }
              promise.resolve(out)
            }
            .addOnFailureListener { e ->
              promise.reject("E_RECOGNIZE", e.message ?: "recognition failed", e)
            }
        }
        .addOnFailureListener { e ->
          promise.reject("E_CHECK", e.message ?: "isModelDownloaded failed", e)
        }
    }
  }
}
