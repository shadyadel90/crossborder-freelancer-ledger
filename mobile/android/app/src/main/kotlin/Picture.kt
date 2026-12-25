package app.keepside.ui

import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp

/** The page as the server drew it. A large photo is opened at the size of a screen. */
@Composable fun Picture(bytes: ByteArray, label: String) {
    val picture = remember(bytes) {
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }; BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = maxOf(1, size.outWidth / 1400) })?.asImageBitmap()
    } ?: return
    Image(picture, label, Modifier.fillMaxWidth().clip(RoundedCornerShape(7.dp)), contentScale = ContentScale.FillWidth)
}
