package no.oystein.internkontroll.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import platform.Foundation.writeToFile
import platform.UIKit.UIApplication
import platform.UIKit.UIImage
import platform.UIKit.UIImageJPEGRepresentation
import platform.UIKit.UIImagePickerController
import platform.UIKit.UIImagePickerControllerDelegateProtocol
import platform.UIKit.UIImagePickerControllerOriginalImage
import platform.UIKit.UIImagePickerControllerSourceType
import platform.UIKit.UINavigationControllerDelegateProtocol
import platform.UIKit.UIViewController
import platform.darwin.NSObject

@Composable
actual fun rememberPhotoCapture(newFile: () -> String, onCaptured: (tag: String, path: String) -> Unit): (tag: String) -> Unit =
    rememberImagePicker(UIImagePickerControllerSourceType.UIImagePickerControllerSourceTypeCamera, newFile, onCaptured)

@Composable
actual fun rememberGalleryPick(newFile: () -> String, onPicked: (tag: String, path: String) -> Unit): (tag: String) -> Unit =
    rememberImagePicker(UIImagePickerControllerSourceType.UIImagePickerControllerSourceTypePhotoLibrary, newFile, onPicked)

/**
 * Kamera/bildebibliotek via UIImagePickerController. Bildet lagres som JPEG i en midlertidig
 * fil og går deretter samme vei som på Android (komprimering → opplastingskø).
 */
@Composable
private fun rememberImagePicker(
    source: UIImagePickerControllerSourceType,
    newFile: () -> String,
    onResult: (tag: String, path: String) -> Unit,
): (tag: String) -> Unit {
    val currentNewFile by rememberUpdatedState(newFile)
    val currentOnResult by rememberUpdatedState(onResult)
    // Delegaten holdes her: UIImagePickerController.delegate er en svak referanse.
    val delegate = remember { PickerDelegate() }
    return { tag ->
        if (UIImagePickerController.isSourceTypeAvailable(source)) {
            val picker = UIImagePickerController()
            picker.sourceType = source
            delegate.onImage = { image ->
                val path = currentNewFile()
                val data = UIImageJPEGRepresentation(image, 0.95)
                if (data != null && data.writeToFile(path, atomically = true)) currentOnResult(tag, path)
            }
            picker.delegate = delegate
            topViewController()?.presentViewController(picker, animated = true, completion = null)
        }
    }
}

private class PickerDelegate : NSObject(), UIImagePickerControllerDelegateProtocol, UINavigationControllerDelegateProtocol {
    var onImage: ((UIImage) -> Unit)? = null

    override fun imagePickerController(picker: UIImagePickerController, didFinishPickingMediaWithInfo: Map<Any?, *>) {
        val image = didFinishPickingMediaWithInfo[UIImagePickerControllerOriginalImage] as? UIImage
        picker.dismissViewControllerAnimated(true, completion = null)
        if (image != null) onImage?.invoke(image)
    }

    override fun imagePickerControllerDidCancel(picker: UIImagePickerController) {
        picker.dismissViewControllerAnimated(true, completion = null)
    }
}

private fun topViewController(): UIViewController? {
    var top = UIApplication.sharedApplication.keyWindow?.rootViewController
    while (top?.presentedViewController != null) top = top.presentedViewController
    return top
}
