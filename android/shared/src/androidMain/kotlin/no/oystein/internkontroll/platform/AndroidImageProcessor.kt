package no.oystein.internkontroll.platform

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import androidx.exifinterface.media.ExifInterface
import no.oystein.internkontroll.sync.ImageSizing
import java.io.File

/** Komprimerer kamerabilder: lengste side ≤ 2000 px, JPEG 80 %, riktig rotasjon, uten EXIF/GPS. */
class AndroidImageProcessor : ImageProcessor {
    override fun compress(sourcePath: String, targetPath: String): ImageProcessor.Result {
        val source = File(sourcePath)
        val target = File(targetPath)
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(source.absolutePath, bounds)
        require(bounds.outWidth > 0 && bounds.outHeight > 0) { "Kunne ikke lese bildet" }

        val opts = BitmapFactory.Options().apply {
            inSampleSize = ImageSizing.inSampleSize(bounds.outWidth, bounds.outHeight)
        }
        var bitmap = BitmapFactory.decodeFile(source.absolutePath, opts)
            ?: throw IllegalArgumentException("Kunne ikke dekode bildet")

        val rotation = when (ExifInterface(source.absolutePath)
            .getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
        val (tw, th) = ImageSizing.targetSize(bitmap.width, bitmap.height)
        val matrix = Matrix().apply {
            postScale(tw.toFloat() / bitmap.width, th.toFloat() / bitmap.height)
            if (rotation != 0f) postRotate(rotation)
        }
        if (rotation != 0f || tw != bitmap.width || th != bitmap.height) {
            val transformed = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
            if (transformed !== bitmap) bitmap.recycle()
            bitmap = transformed
        }

        val tmp = File(target.parentFile, "${target.name}.tmp")
        tmp.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, ImageSizing.JPEG_QUALITY, it) }
        if (!tmp.renameTo(target)) {
            target.delete(); tmp.renameTo(target)
        }
        val result = ImageProcessor.Result(bitmap.width, bitmap.height, target.length())
        bitmap.recycle()
        return result
    }
}

