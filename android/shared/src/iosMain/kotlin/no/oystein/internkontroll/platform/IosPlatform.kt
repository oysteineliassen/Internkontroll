package no.oystein.internkontroll.platform

import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.useContents
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import no.oystein.internkontroll.sync.ImageSizing
import no.oystein.internkontroll.sync.SyncRunner
import platform.CoreGraphics.CGRectMake
import platform.CoreGraphics.CGSizeMake
import platform.Foundation.NSCachesDirectory
import platform.Foundation.NSDocumentDirectory
import platform.Foundation.NSSearchPathDirectory
import platform.Foundation.NSSearchPathForDirectoriesInDomains
import platform.Foundation.NSUserDomainMask
import platform.Foundation.writeToFile
import platform.UIKit.UIGraphicsImageRenderer
import platform.UIKit.UIGraphicsImageRendererFormat
import platform.UIKit.UIImage
import platform.UIKit.UIImageJPEGRepresentation
import kotlin.math.roundToInt

/** Appens mapper på iPhone (Documents for data og vedlegg, Caches for midlertidige bilder). */
fun iosDirectory(directory: NSSearchPathDirectory): String =
    NSSearchPathForDirectoriesInDomains(directory, NSUserDomainMask, true).first() as String

fun documentsDir(): String = iosDirectory(NSDocumentDirectory)
fun cachesDir(): String = iosDirectory(NSCachesDirectory)

/**
 * Komprimerer bilder med UIKit: lengste side ≤ 2000 px, JPEG 80 %. Tegning via
 * UIGraphicsImageRenderer følger bildets orientering, og ny JPEG har ingen EXIF/GPS.
 */
@OptIn(ExperimentalForeignApi::class)
class IosImageProcessor : ImageProcessor {
    override fun compress(sourcePath: String, targetPath: String): ImageProcessor.Result {
        val image = UIImage.imageWithContentsOfFile(sourcePath) ?: throw IllegalArgumentException("Kunne ikke lese bildet")
        val (pw, ph) = image.size.useContents { (width * image.scale).roundToInt() to (height * image.scale).roundToInt() }
        require(pw > 0 && ph > 0) { "Kunne ikke lese bildet" }
        val (tw, th) = ImageSizing.targetSize(pw, ph)
        val format = UIGraphicsImageRendererFormat.defaultFormat()
        format.scale = 1.0
        val renderer = UIGraphicsImageRenderer(size = CGSizeMake(tw.toDouble(), th.toDouble()), format = format)
        val resized = renderer.imageWithActions { _ ->
            image.drawInRect(CGRectMake(0.0, 0.0, tw.toDouble(), th.toDouble()))
        }
        val data = UIImageJPEGRepresentation(resized, ImageSizing.JPEG_QUALITY / 100.0)
            ?: throw IllegalArgumentException("Kunne ikke komprimere bildet")
        check(data.writeToFile(targetPath, atomically = true)) { "Kunne ikke lagre bildet" }
        return ImageProcessor.Result(tw, th, data.length.toLong())
    }
}

/**
 * Synk på iPhone kjøres i appens prosess (ingen WorkManager). Som på Android kun manuelt,
 * og bare én om gangen. Fullføring i bakgrunnen (beginBackgroundTask) kommer i milepæl 3.
 */
class IosSyncScheduler(private val runner: SyncRunner) : SyncScheduler {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var job: Job? = null

    override fun syncNow() {
        if (job?.isActive == true) return
        job = scope.launch { runCatching { runner.run() } }
    }

    override fun cancelAll() {
        job?.cancel()
    }
}
