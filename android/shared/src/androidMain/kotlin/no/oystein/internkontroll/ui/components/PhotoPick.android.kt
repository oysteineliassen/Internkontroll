package no.oystein.internkontroll.ui.components

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import java.io.File

/**
 * Systemkameraet via TakePicture. [tag] (f.eks. id til sjekkpunktet) overlever at
 * aktiviteten gjenskapes mens kameraet er åpent.
 */
@Composable
actual fun rememberPhotoCapture(newFile: () -> String, onCaptured: (tag: String, path: String) -> Unit): (tag: String) -> Unit {
    val context = LocalContext.current
    var pendingPath by rememberSaveable { mutableStateOf<String?>(null) }
    var pendingTag by rememberSaveable { mutableStateOf<String?>(null) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val path = pendingPath
        val tag = pendingTag
        pendingPath = null
        pendingTag = null
        if (path != null) {
            val file = File(path)
            if (ok && tag != null && file.length() > 0) onCaptured(tag, file.absolutePath) else file.delete()
        }
    }
    return { tag ->
        val file = File(newFile())
        pendingPath = file.absolutePath
        pendingTag = tag
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        launcher.launch(uri)
    }
}

@Composable
actual fun rememberGalleryPick(newFile: () -> String, onPicked: (tag: String, path: String) -> Unit): (tag: String) -> Unit {
    val context = LocalContext.current
    var pendingTag by rememberSaveable { mutableStateOf<String?>(null) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        val tag = pendingTag
        pendingTag = null
        if (uri != null && tag != null) {
            val file = File(newFile())
            runCatching {
                context.contentResolver.openInputStream(uri)?.use { input -> file.outputStream().use { input.copyTo(it) } }
            }
            if (file.length() > 0) onPicked(tag, file.absolutePath) else file.delete()
        }
    }
    return { tag ->
        pendingTag = tag
        launcher.launch("image/*")
    }
}
