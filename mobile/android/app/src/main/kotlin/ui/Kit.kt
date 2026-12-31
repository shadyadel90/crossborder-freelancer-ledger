package app.keepside.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.RepeatMode
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
import app.keepside.core.Money
import app.keepside.core.Words
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.TextStyle as TextStyleOfDay
import java.util.Locale
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

/*
 * Look 1, the same as on the web and the iPhone: one calm ground, white cards, one filled button, no shadow and no border on a control.
 * Sizes are those for Android: buttons 56, touch targets 48. Every screen is made of the parts in this file.
 */
data class Palette(val ground: Color, val card: Color, val text: Color, val quiet: Color, val button: Color, val onButton: Color, val soft: Color, val line: Color, val accent: Color, val warn: Color, val warnFill: Color)
val Light = Palette(Color(0xFFF5F7F8), Color(0xFFFFFFFF), Color(0xFF2F3A42), Color(0xFF66727A), Color(0xFF587689), Color(0xFFFFFFFF), Color(0xFFE8EDF0), Color(0xFFE9EDEF), Color(0xFF4F6C7F), Color(0xFF7A6440), Color(0xFFF3EEE4))
val Dark = Palette(Color(0xFF171B1E), Color(0xFF1F2529), Color(0xFFE4E9EC), Color(0xFFA2ADB4), Color(0xFF587689), Color(0xFFFFFFFF), Color(0xFF283138), Color(0xFF2B3339), Color(0xFF8FB0C4), Color(0xFFD9C49B), Color(0xFF322C20))

val LocalPalette = staticCompositionLocalOf { Light }
val LocalFont = staticCompositionLocalOf<FontFamily> { FontFamily.Default }
/** The person asked the phone to remove animations. */
val LocalStill = staticCompositionLocalOf { false }
val c: Palette @Composable @ReadOnlyComposable get() = LocalPalette.current

private val Corner = RoundedCornerShape(7.dp)
private val CornerIn = RoundedCornerShape(5.dp)
private const val MOTION = 240
private val Margin = 24.dp

enum class Type(val size: Int, val line: Double, val weight: Int) { Title(28, 1.4, 500), Row(16, 1.5, 400), Body(17, 1.6, 400), Label(16, 1.4, 500), Small(14, 1.6, 400), Number(52, 1.15, 500), Tab(12, 1.4, 400), TabOn(12, 1.4, 500) }
@Composable fun Type.style(color: Color = c.text, align: TextAlign = TextAlign.Unspecified) = TextStyle(color = color, fontFamily = LocalFont.current, fontSize = size.sp, lineHeight = line.em, fontWeight = FontWeight(weight), textAlign = align)

@Composable fun Txt(text: String, modifier: Modifier = Modifier, type: Type = Type.Body, color: Color = c.text, align: TextAlign = TextAlign.Unspecified, lines: Int = Int.MAX_VALUE, struck: Boolean = false) = BasicText(text, modifier, type.style(color, align).copy(textDecoration = if (struck) TextDecoration.LineThrough else null), maxLines = lines)
@Composable fun Title(text: String, align: TextAlign = TextAlign.Center) = Txt(text, Modifier.fillMaxWidth().semantics { heading() }.testTag("title"), Type.Title, align = align)
@Composable fun Quiet(text: String, modifier: Modifier = Modifier.fillMaxWidth(), align: TextAlign = TextAlign.Center) = Txt(text, modifier, Type.Body, c.quiet, align)
@Composable fun Small(text: String, modifier: Modifier = Modifier, align: TextAlign = TextAlign.Unspecified) = Txt(text, modifier, Type.Small, c.quiet, align)
@Composable fun Gap(size: Int) = Spacer(Modifier.size(size.dp))

/** A drawing. The words beside it carry the meaning, so it has none of its own. */
@Composable fun Icon(glyph: Glyph, color: Color = c.text, size: Dp = 24.dp) {
    val paths = remember(glyph) { glyph.path.split('|').map { PathParser().parsePathString(it).toPath() } }
    val flip = glyph.mirrored && LocalLayoutDirection.current == LayoutDirection.Rtl
    Canvas(Modifier.size(size)) { val s = this.size.width / 24f; withTransform({ if (flip) scale(-1f, 1f); scale(s, s, Offset.Zero) }) { for (p in paths) drawPath(p, color, style = Stroke(1.6f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } }
}

/** Pressing dims a control for a moment. There is no other effect, and none that needs a pointer to hover. */
@Composable fun Modifier.press(enabled: Boolean = true, role: Role? = Role.Button, onClick: () -> Unit): Modifier {
    val source = remember { MutableInteractionSource() }; val down by source.collectIsPressedAsState()
    val a by animateFloatAsState(if (down) .72f else 1f, tween(if (LocalStill.current) 0 else 120))
    return this.alpha(a).clickable(source, null, enabled, role = role, onClick = onClick)
}

@Composable fun MainButton(text: String, enabled: Boolean = true, tag: String = "main", onClick: () -> Unit) =
    Box(Modifier.fillMaxWidth().heightIn(min = 56.dp).press(enabled, onClick = onClick).clip(Corner).background(if (enabled) c.button else c.soft).padding(horizontal = 16.dp, vertical = 12.dp).testTag(tag), Alignment.Center) { Txt(text, type = Type.Label, color = if (enabled) c.onButton else c.quiet, align = TextAlign.Center) }
/** The one quiet line of text under the button. */
@Composable fun QuietButton(text: String, enabled: Boolean = true, tag: String = "quiet", onClick: () -> Unit) =
    Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).press(enabled, onClick = onClick).padding(horizontal = 16.dp, vertical = 8.dp).testTag(tag), Alignment.Center) { Txt(text, type = Type.Row, color = c.quiet, align = TextAlign.Center) }
@Composable fun RowScope.SoftButton(text: String, tag: String, chosen: Boolean = false, enabled: Boolean = true, onClick: () -> Unit) =
    Box(Modifier.weight(1f).heightIn(min = 56.dp).press(enabled, onClick = onClick).clip(Corner).background(if (chosen) c.button else c.soft).semantics { selected = chosen }.padding(12.dp).testTag(tag), Alignment.Center) { Txt(text, type = Type.Label, color = if (chosen) c.onButton else c.text, align = TextAlign.Center) }
@Composable fun TwoWays(yes: String, no: String, value: Boolean? = null, tag: String = "", enabled: Boolean = true, onAnswer: (Boolean) -> Unit) =
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) { SoftButton(yes, "$tag.yes", value == true, enabled) { onAnswer(true) }; SoftButton(no, "$tag.no", value == false, enabled) { onAnswer(false) } }

@Composable fun Card(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) = Column(modifier.fillMaxWidth().clip(Corner).background(c.card).padding(horizontal = 20.dp), content = content)
@Composable fun Rule() = Box(Modifier.fillMaxWidth().height(1.dp).background(c.line))
/** Rows with one line between two of them. */
@Composable fun <T> Rows(items: List<T>, row: @Composable (T) -> Unit) = Card { items.forEachIndexed { i, x -> if (i > 0) Rule(); row(x) } }
/** A name and its value. It can open something, and then it shows an arrow. */
@Composable fun Fact(name: String, value: String, missing: Boolean = false, tag: String = "", onClick: (() -> Unit)? = null) =
    Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).then(if (onClick != null) Modifier.press(onClick = onClick) else Modifier.semantics(mergeDescendants = true) {}).padding(vertical = 12.dp).testTag(tag), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
        Txt(name, Modifier.weight(1f), Type.Row, c.quiet); Txt(value, Modifier.weight(1.5f), Type.Row, if (missing) c.warn else c.text, TextAlign.End); if (onClick != null) Icon(Glyph.Next, c.quiet, 18.dp)
    }
@Composable fun LinkRow(title: String, more: String? = null, end: String? = null, warn: Boolean = false, faded: Boolean = false, tag: String = "", arrow: Boolean = true, onClick: () -> Unit) =
    Row(Modifier.fillMaxWidth().heightIn(min = if (more == null) 64.dp else 72.dp).press(onClick = onClick).padding(vertical = 12.dp).testTag(tag), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) { Txt(title, type = Type.Row, color = if (faded) c.quiet else c.text, struck = faded); if (more != null) Txt(more, type = Type.Small, color = if (warn) c.warn else c.quiet) }
        if (end != null) Txt(end, type = Type.Row, color = if (faded) c.quiet else c.text, struck = faded); if (arrow) Icon(Glyph.Next, c.quiet, 18.dp)
    }
/** One of several answers. */
@Composable fun ChoiceRow(text: String, chosen: Boolean, tag: String = "", more: String? = null, end: String? = null, onClick: () -> Unit) =
    Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).press(role = Role.RadioButton, onClick = onClick).semantics { selected = chosen }.padding(vertical = 12.dp).testTag(tag), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) { Txt(text, type = Type.Row); if (!more.isNullOrEmpty()) Small(more) }; if (end != null) Txt(end, type = Type.Row, color = c.quiet); if (chosen) Icon(Glyph.Check, c.accent, 20.dp)
    }
@Composable fun CheckRow(text: String, on: Boolean, tag: String = "", onClick: () -> Unit) =
    Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).press(role = Role.Checkbox, onClick = onClick).semantics { toggleableState = if (on) ToggleableState.On else ToggleableState.Off }.padding(vertical = 12.dp).testTag(tag), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
        Box(Modifier.size(24.dp).clip(CornerIn).background(if (on) c.button else c.soft), Alignment.Center) { if (on) Icon(Glyph.Check, c.onButton, 18.dp) }; Txt(text, Modifier.weight(1f), Type.Row)
    }

@Composable fun Field(value: String, onValue: (String) -> Unit, label: String, hint: String = "", tag: String = "", lines: Int = 1, secret: Boolean = false, latin: Boolean = false, keyboard: KeyboardOptions = KeyboardOptions.Default, onDone: (() -> Unit)? = null) = Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    if (label.isNotEmpty()) Small(label)
    val style = Type.Body.style().let { if (latin) it.copy(textDirection = androidx.compose.ui.text.style.TextDirection.Ltr) else it }
    BasicTextField(value, onValue, Modifier.fillMaxWidth().semantics { contentDescription = label.ifEmpty { hint } }.testTag(tag), textStyle = style, singleLine = lines == 1, minLines = lines, maxLines = if (lines == 1) 1 else 8, cursorBrush = SolidColor(c.accent),
        keyboardOptions = keyboard, keyboardActions = KeyboardActions(onDone = { onDone?.invoke() }, onGo = { onDone?.invoke() }), visualTransformation = if (secret) PasswordVisualTransformation() else VisualTransformation.None,
        decorationBox = { inner -> Box(Modifier.fillMaxWidth().clip(Corner).background(c.card).heightIn(min = 56.dp).padding(horizontal = 20.dp, vertical = 14.dp), if (lines == 1) Alignment.CenterStart else Alignment.TopStart) { if (value.isEmpty() && hint.isNotEmpty()) Txt(hint, color = c.quiet); inner() } })
}
/** What went wrong or what was done. A screen reader says it when it appears. */
@Composable fun Notice(error: String?, note: String?) {
    val text = error ?: note ?: return
    Row(Modifier.fillMaxWidth().clip(Corner).background(if (error != null) c.warnFill else c.soft).padding(horizontal = 16.dp, vertical = 12.dp).semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }.testTag(if (error != null) "error" else "note"), Arrangement.spacedBy(12.dp)) { Box(Modifier.padding(top = 2.dp)) { Icon(if (error != null) Glyph.Warn else Glyph.Check, if (error != null) c.warn else c.accent, 20.dp) }; Txt(text, Modifier.weight(1f), Type.Row, if (error != null) c.warn else c.text) }
}
@Composable fun Badge(glyph: Glyph, warn: Boolean) = Box(Modifier.size(56.dp).clip(Corner).background(if (warn) c.warnFill else c.soft), Alignment.Center) { Icon(glyph, if (warn) c.warn else c.accent) }
@Composable fun Spinner() {
    val line = c.line; val accent = c.accent; val still = LocalStill.current
    val turn = if (still) 0f else rememberInfiniteTransition().animateFloat(0f, 360f, infiniteRepeatable(tween(1100, easing = LinearEasing))).value
    Canvas(Modifier.size(32.dp)) { val s = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round); drawArc(line, 0f, 360f, false, style = s); drawArc(accent, turn - 90, 90f, false, style = s) }
}
@Composable fun Progress(part: Float) { val p by animateFloatAsState(part.coerceIn(0f, 1f), tween(if (LocalStill.current) 0 else MOTION)); Box(Modifier.width(120.dp).height(3.dp).clip(CircleShape).background(c.line)) { Box(Modifier.fillMaxHeight().fillMaxWidth(p).background(c.quiet)) } }

/** The frame of every page: an arrow back, the content, and the actions under the thumb. */
@Composable fun Screen(onBack: (() -> Unit)?, back: String, middle: Boolean = false, progress: Float? = null, corner: (@Composable () -> Unit)? = null, bar: (@Composable () -> Unit)? = null, actions: @Composable ColumnScope.() -> Unit = {}, content: @Composable ColumnScope.() -> Unit) =
    Column(Modifier.fillMaxSize().background(c.ground).windowInsetsPadding(WindowInsets.safeDrawing)) {
        if (onBack != null || progress != null || corner != null) Box(Modifier.fillMaxWidth().height(64.dp).padding(horizontal = 12.dp), Alignment.CenterStart) {
            if (onBack != null) Box(Modifier.size(48.dp).press(onClick = onBack).semantics { contentDescription = back }.testTag("back"), Alignment.Center) { Icon(Glyph.Back) }
            if (progress != null) Box(Modifier.align(Alignment.Center)) { Progress(progress) }
            if (corner != null) Box(Modifier.align(Alignment.CenterEnd)) { corner() }
        }
        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth(), Alignment.TopCenter) {
            val tall = maxHeight
            Column(Modifier.fillMaxHeight().widthIn(max = 560.dp).fillMaxWidth().verticalScroll(rememberScrollState()).heightIn(min = tall).padding(horizontal = Margin, vertical = 24.dp), if (middle) Arrangement.Center else Arrangement.Top, Alignment.CenterHorizontally, content)
        }
        Column(Modifier.align(Alignment.CenterHorizontally).widthIn(max = 560.dp).fillMaxWidth().padding(start = Margin, end = Margin, top = 12.dp, bottom = 12.dp), Arrangement.spacedBy(8.dp), content = actions)
        bar?.invoke()
    }
/** A page that is one long list under a title and a field. Only the rows on the screen are made. */
@Composable fun <T> ListScreen(onBack: () -> Unit, back: String, items: List<T>, key: (T) -> String, head: @Composable ColumnScope.() -> Unit, none: @Composable ColumnScope.() -> Unit, row: @Composable (T) -> Unit) =
    Column(Modifier.fillMaxSize().background(c.ground).windowInsetsPadding(WindowInsets.safeDrawing), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.fillMaxWidth().height(64.dp).padding(horizontal = 12.dp), Alignment.CenterStart) { Box(Modifier.size(48.dp).press(onClick = onBack).semantics { contentDescription = back }.testTag("back"), Alignment.Center) { Icon(Glyph.Back) } }
        val wide = Modifier.widthIn(max = 560.dp).fillMaxWidth()
        Column(wide.padding(horizontal = Margin), content = head)
        if (items.isEmpty()) Column(wide.padding(horizontal = Margin, vertical = 24.dp), horizontalAlignment = Alignment.CenterHorizontally, content = none)
        else LazyColumn(wide.weight(1f), contentPadding = PaddingValues(start = Margin, end = Margin, bottom = 24.dp)) {
            itemsIndexed(items, key = { _, x -> key(x) }) { i, x ->
                val top = if (i == 0) 7.dp else 0.dp; val bottom = if (i == items.lastIndex) 7.dp else 0.dp
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(top, top, bottom, bottom)).background(c.card).padding(horizontal = 20.dp)) { if (i > 0) Rule(); row(x) }
            }
        }
    }
data class Tabbed(val glyph: Glyph, val text: String, val tag: String, val on: Boolean, val open: () -> Unit)
@Composable fun BottomBar(tabs: List<Tabbed>) = Column { Rule(); Row(Modifier.fillMaxWidth().padding(vertical = 10.dp)) { for (t in tabs) Column(Modifier.weight(1f).heightIn(min = 48.dp).press(role = Role.Tab, onClick = t.open).semantics { selected = t.on }.testTag(t.tag), Arrangement.spacedBy(4.dp), Alignment.CenterHorizontally) {
    Box(Modifier.size(64.dp, 32.dp).clip(Corner).background(if (t.on) c.soft else Color.Transparent), Alignment.Center) { Icon(t.glyph, if (t.on) c.text else c.quiet) }; Txt(t.text, type = if (t.on) Type.TabOn else Type.Tab, color = if (t.on) c.text else c.quiet)
} } }
/** A question that cannot be undone, over the page and with the safe answer filled. */
@Composable fun Sure(question: String, safe: String, risky: String, onSafe: () -> Unit, onRisky: () -> Unit) = Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = .32f)).clickable(remember { MutableInteractionSource() }, null, onClick = onSafe), Alignment.BottomCenter) {
    Column(Modifier.widthIn(max = 560.dp).fillMaxWidth().clip(RoundedCornerShape(topStart = 14.dp, topEnd = 14.dp)).background(c.ground).clickable(remember { MutableInteractionSource() }, null) {}.windowInsetsPadding(WindowInsets.navigationBars).padding(start = Margin, end = Margin, top = 40.dp, bottom = 12.dp), Arrangement.spacedBy(8.dp)) { Title(question); Gap(16); MainButton(safe, tag = "safe", onClick = onSafe); QuietButton(risky, tag = "risky", onClick = onRisky) }
}

/** A new page fades in and rises by 8. With animations off it is simply there. */
@Composable fun <T> Turn(target: T, key: (T) -> Any?, content: @Composable (T) -> Unit) {
    if (LocalStill.current) { content(target); return }
    val rise = with(androidx.compose.ui.platform.LocalDensity.current) { 8.dp.roundToPx() }
    AnimatedContent(target, contentKey = key, transitionSpec = { (fadeIn(tween(MOTION, easing = FastOutSlowInEasing)) + slideInVertically(tween(MOTION, easing = FastOutSlowInEasing)) { rise }) togetherWith fadeOut(tween(120)) }) { content(it) }
}

/** One icon in the corner of a page. */
@Composable fun CornerButton(glyph: Glyph, label: String, tag: String, onClick: () -> Unit) = Box(Modifier.size(48.dp).press(onClick = onClick).semantics { contentDescription = label }.testTag(tag), Alignment.Center) { Icon(glyph) }

/** The big number of a page. It reads from the left in both languages, and its decimals and currency are smaller and quiet. A screen reader hears it as one amount. */
@Composable fun Big(m: Money, out: Boolean = false, said: String, tag: String = "big", struck: Boolean = false) {
    val text = Words.grouped(m.amount); val dot = text.indexOf('.').let { if (it < 0) text.length else it }; val size = if (dot > 14) 28 else if (dot > 9) 38 else Type.Number.size; val big = Type.Number.style(if (struck) c.quiet else c.text).copy(fontSize = size.sp, textDecoration = if (struck) TextDecoration.LineThrough else null); val quiet = big.copy(fontSize = (size / 2).sp, color = c.quiet, fontWeight = FontWeight(400))
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Row(Modifier.testTag(tag).clearAndSetSemantics { contentDescription = said }) { BasicText((if (out) Words.MINUS else "") + text.substring(0, dot), Modifier.alignByBaseline(), big, maxLines = 1); BasicText(text.substring(dot), Modifier.alignByBaseline(), quiet, maxLines = 1); BasicText(m.currency, Modifier.alignByBaseline().padding(start = 10.dp), quiet.copy(fontSize = 16.sp), maxLines = 1) }
    }
}

/** A page of lines, drawn. The line that moves down it is the reading. */
@Composable fun Sheet(reading: Boolean = false, width: Dp = 128.dp) {
    val card = c.card; val soft = c.soft; val mark = c.accent; val still = LocalStill.current
    val at = if (!reading) -1f else if (still) .55f else rememberInfiniteTransition().animateFloat(.12f, .88f, infiniteRepeatable(tween(1600, easing = FastOutSlowInEasing), RepeatMode.Reverse)).value
    Canvas(Modifier.size(width * 1.16f, width * 1.27f)) {
        val x = size.width * .07f; val w = size.width * .86f; val h = size.height; drawRoundRect(card, Offset(x, 0f), Size(w, h), CornerRadius(7.dp.toPx()))
        val left = listOf(.42f, .32f, .23f, .42f, .33f, .23f, .33f); for ((i, l) in left.withIndex()) { val y = h * (.15f + i * .112f); for ((a, b) in listOf(.12f to l, .7f to .18f)) drawRoundRect(soft, Offset(x + w * a, y), Size(w * b, 4.dp.toPx()), CornerRadius(2.dp.toPx())) }
        if (at >= 0) drawLine(mark, Offset(0f, h * at), Offset(size.width, h * at), 1.6.dp.toPx(), StrokeCap.Round)
    }
}

/** A month to pick a day from. Days after `last` cannot be picked. */
@Composable fun Month(value: LocalDate?, last: LocalDate, name: (LocalDate) -> String, full: (LocalDate) -> String, less: String, more: String, onPick: (LocalDate) -> Unit) {
    var month by remember { mutableStateOf(YearMonth.from(value ?: last)) }; val locale = if (LocalLayoutDirection.current == LayoutDirection.Rtl) Locale("ar") else Locale.ENGLISH
    val first = if (locale.language == "ar") DayOfWeek.SATURDAY else DayOfWeek.MONDAY; val blanks = (month.atDay(1).dayOfWeek.value - first.value + 7) % 7; val cells = List(blanks) { null } + (1..month.lengthOfMonth()).map { month.atDay(it) }
    Card(Modifier.testTag("month")) {
        Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) { CornerButton(Glyph.Back, less, "month.less") { month = month.minusMonths(1) }; Txt(name(month.atDay(1)), Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite }, Type.Label, align = TextAlign.Center); val on = month < YearMonth.from(last); Box(Modifier.alpha(if (on) 1f else .3f).graphicsLayer { scaleX = -1f }) { CornerButton(Glyph.Back, more, "month.more") { if (on) month = month.plusMonths(1) } } }
        Row(Modifier.fillMaxWidth().clearAndSetSemantics {}) { for (i in 0..6) Txt(first.plus(i.toLong()).getDisplayName(TextStyleOfDay.NARROW, locale), Modifier.weight(1f), Type.Small, c.quiet, TextAlign.Center) }
        for (week in cells.chunked(7)) Row(Modifier.fillMaxWidth()) { for (i in 0..6) { val d = week.getOrNull(i); if (d == null) Spacer(Modifier.weight(1f).height(48.dp)) else { val can = d <= last; val on = d == value
            Box(Modifier.weight(1f).height(48.dp).press(can, Role.RadioButton) { onPick(d) }.semantics { selected = on; contentDescription = full(d) }.testTag("day.$d"), Alignment.Center) { Box(Modifier.size(40.dp).clip(Corner).background(if (on) c.button else Color.Transparent), Alignment.Center) { Txt(d.dayOfMonth.toString(), type = Type.Row, color = if (on) c.onButton else if (can) c.text else c.quiet.copy(alpha = .45f)) } } } } }
        Gap(8)
    }
}
