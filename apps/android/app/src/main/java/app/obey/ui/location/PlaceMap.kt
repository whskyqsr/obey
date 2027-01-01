package app.obey.ui.location

import app.obey.ui.common.FullScreenDialog
import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.SliderDefaults
import androidx.compose.ui.draw.clip
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.geojson.FeatureCollection
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.MyLocation
import androidx.compose.material.icons.outlined.SatelliteAlt
import androidx.compose.material.icons.outlined.Search
import app.obey.ui.common.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import app.obey.ui.common.TonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import app.obey.ui.common.LettersField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import app.obey.BuildConfig
import app.obey.api.ImageryLink
import app.obey.api.Place
import app.obey.api.PlaceInput
import app.obey.api.PlaceSearchResult
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.sin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.layers.FillLayer
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.Property
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.layers.RasterLayer
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.android.style.sources.RasterSource
import org.maplibre.android.style.sources.TileSet
import org.maplibre.geojson.Feature
import org.maplibre.geojson.Point
import org.maplibre.geojson.Polygon

/** Free OpenStreetMap tiles from OpenFreeMap; no key or billing account. The same style as the web app. */
private const val STYLE = "https://tiles.openfreemap.org/styles/liberty"
const val MIN_RADIUS = 100
const val MAX_RADIUS = 2000

/** A polygon approximating a circle of [radiusM] metres around a point. */
private fun circle(lat: Double, lng: Double, radiusM: Int): Feature {
    val dLat = radiusM / 111_320.0
    val dLng = radiusM / (111_320.0 * cos(lat * PI / 180))
    val ring = (0..64).map { i ->
        val a = i / 64.0 * 2 * PI
        Point.fromLngLat(lng + dLng * cos(a), lat + dLat * sin(a))
    }
    return Feature.fromGeometry(Polygon.fromLngLats(listOf(ring)))
}

/** The zoom at which the circle comfortably fills the map. */
private fun zoomFor(radiusM: Int, lat: Double) = (ln(156_543.0 * cos(lat * PI / 180) * 160 / radiusM) / ln(2.0)).coerceIn(10.0, 18.0)

fun formatRadius(m: Int) = when {
    m < 1000 -> "$m m"
    m % 1000 == 0 -> "${m / 1000} km"
    else -> "${m / 1000}.${m % 1000 / 100} km"
}

/**
 * Satellite photos under the radius, added once and then shown or hidden. The tiles come through our api,
 * which holds the Esri key, as a signed link.
 */
private fun showPhoto(style: Style, imagery: ImageryLink?, satellite: Boolean) {
    val tiles = imagery?.tiles ?: return
    if (style.getLayer("imagery") == null) {
        val set = TileSet("2.1.0", BuildConfig.API_BASE_URL.trimEnd('/') + tiles).apply { maxZoom = 19f }
        style.addSource(RasterSource("imagery", set, 256))
        style.addLayerBelow(RasterLayer("imagery", "imagery"), "radius-fill")
    }
    style.getLayer("imagery")?.setProperties(PropertyFactory.visibility(if (satellite) Property.VISIBLE else Property.NONE))
}

/** A map with a fixed pin in the middle and the place's radius around it. Dragging the map moves the pin. */
@Composable
fun PlaceMap(
    lat: Double,
    lng: Double,
    radiusM: Int,
    onMove: (Double, Double) -> Unit,
    modifier: Modifier = Modifier,
    imagery: ImageryLink? = null,
    satellite: Boolean = false,
) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val tint = MaterialTheme.colorScheme.primary.toArgb()
    val view = remember {
        MapLibre.getInstance(context)
        MapView(context).apply { onCreate(null) }
    }
    var map by remember { mutableStateOf<MapLibreMap?>(null) }
    val radius by rememberUpdatedState(radiusM)
    val moved by rememberUpdatedState(onMove)
    val photo by rememberUpdatedState(imagery)
    val showSatellite by rememberUpdatedState(satellite)

    fun redraw(m: MapLibreMap) {
        val c = m.cameraPosition.target ?: return
        m.style?.getSourceAs<GeoJsonSource>("radius")?.setGeoJson(circle(c.latitude, c.longitude, radius))
    }

    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> view.onStart()
                Lifecycle.Event.ON_RESUME -> view.onResume()
                Lifecycle.Event.ON_PAUSE -> view.onPause()
                Lifecycle.Event.ON_STOP -> view.onStop()
                else -> Unit
            }
        }
        lifecycle.addObserver(observer)
        view.getMapAsync { m ->
            m.uiSettings.isRotateGesturesEnabled = false
            m.uiSettings.isTiltGesturesEnabled = false
            m.cameraPosition = CameraPosition.Builder().target(LatLng(lat, lng)).zoom(zoomFor(radiusM, lat)).build()
            m.setStyle(Style.Builder().fromUri(STYLE)) { style ->
                style.addSource(GeoJsonSource("radius", circle(lat, lng, radius)))
                style.addLayer(FillLayer("radius-fill", "radius").withProperties(PropertyFactory.fillColor(tint), PropertyFactory.fillOpacity(0.14f)))
                style.addLayer(LineLayer("radius-line", "radius").withProperties(PropertyFactory.lineColor(tint), PropertyFactory.lineWidth(2f)))
                showPhoto(style, photo, showSatellite)
            }
            m.addOnCameraMoveListener { redraw(m) }
            m.addOnCameraIdleListener { m.cameraPosition.target?.let { moved(it.latitude, it.longitude) } }
            map = m
        }
        onDispose {
            lifecycle.removeObserver(observer)
            if (lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
                view.onPause()
                view.onStop()
            }
            view.onDestroy()
        }
    }

    // A spot from search or "my location" recentres the map; the pin follows.
    LaunchedEffect(map, lat, lng) {
        val m = map ?: return@LaunchedEffect
        val c = m.cameraPosition.target ?: return@LaunchedEffect
        if (kotlin.math.abs(c.latitude - lat) > 1e-6 || kotlin.math.abs(c.longitude - lng) > 1e-6) {
            m.moveCamera(CameraUpdateFactory.newLatLngZoom(LatLng(lat, lng), maxOf(m.cameraPosition.zoom, zoomFor(radiusM, lat) - 1)))
        }
    }
    LaunchedEffect(map, radiusM) { map?.let(::redraw) }
    LaunchedEffect(map, imagery, satellite) { map?.style?.takeIf { it.isFullyLoaded }?.let { showPhoto(it, imagery, satellite) } }

    Box(modifier) {
        AndroidView({ view }, Modifier.fillMaxSize())
        // The pin's point is the middle of the map: the place.
        Icon(
            Icons.Filled.LocationOn,
            null,
            Modifier.align(Alignment.Center).offset(y = (-20).dp).size(40.dp),
            tint = MaterialTheme.colorScheme.primary,
        )
    }
}

/** Every saved place as a circle with its name, framed to fit them all (mockup 22). It doesn't move. */
@Composable
fun PlacesMap(places: List<Place>, modifier: Modifier = Modifier) {
    if (places.isEmpty()) return
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val tint = MaterialTheme.colorScheme.primary.toArgb()
    val ink = MaterialTheme.colorScheme.onSurface.toArgb()
    val halo = MaterialTheme.colorScheme.surface.toArgb()
    val density = androidx.compose.ui.platform.LocalDensity.current
    val pad = with(density) { 40.dp.roundToPx() }
    val view = remember {
        MapLibre.getInstance(context)
        MapView(context).apply { onCreate(null) }
    }
    var map by remember { mutableStateOf<MapLibreMap?>(null) }

    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> view.onStart()
                Lifecycle.Event.ON_RESUME -> view.onResume()
                Lifecycle.Event.ON_PAUSE -> view.onPause()
                Lifecycle.Event.ON_STOP -> view.onStop()
                else -> Unit
            }
        }
        lifecycle.addObserver(observer)
        view.getMapAsync { m ->
            m.uiSettings.setAllGesturesEnabled(false)
            m.setStyle(Style.Builder().fromUri(STYLE)) { map = m }
        }
        onDispose {
            lifecycle.removeObserver(observer)
            if (lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
                view.onPause()
                view.onStop()
            }
            view.onDestroy()
        }
    }

    LaunchedEffect(map, places) {
        val m = map ?: return@LaunchedEffect
        val style = m.style ?: return@LaunchedEffect
        val circles = places.map { circle(it.lat, it.lng, it.radiusM) }
        val labels = places.map { p -> Feature.fromGeometry(Point.fromLngLat(p.lng, p.lat)).also { it.addStringProperty("name", p.name) } }
        val shapes = style.getSourceAs<GeoJsonSource>("places")
        if (shapes == null) {
            style.addSource(GeoJsonSource("places", FeatureCollection.fromFeatures(circles)))
            style.addSource(GeoJsonSource("labels", FeatureCollection.fromFeatures(labels)))
            style.addLayer(FillLayer("places-fill", "places").withProperties(PropertyFactory.fillColor(tint), PropertyFactory.fillOpacity(0.14f)))
            style.addLayer(LineLayer("places-line", "places").withProperties(PropertyFactory.lineColor(tint), PropertyFactory.lineWidth(2f)))
            style.addLayer(
                SymbolLayer("places-label", "labels").withProperties(
                    PropertyFactory.textField(Expression.get("name")),
                    PropertyFactory.textFont(arrayOf("Noto Sans Regular")),
                    PropertyFactory.textSize(13f),
                    PropertyFactory.textColor(ink),
                    PropertyFactory.textHaloColor(halo),
                    PropertyFactory.textHaloWidth(1.5f),
                ),
            )
        } else {
            shapes.setGeoJson(FeatureCollection.fromFeatures(circles))
            style.getSourceAs<GeoJsonSource>("labels")?.setGeoJson(FeatureCollection.fromFeatures(labels))
        }
        val points = places.flatMap { p ->
            val dLat = p.radiusM / 111_320.0
            val dLng = p.radiusM / (111_320.0 * cos(p.lat * PI / 180))
            listOf(LatLng(p.lat - dLat, p.lng - dLng), LatLng(p.lat + dLat, p.lng + dLng))
        }
        runCatching { m.moveCamera(CameraUpdateFactory.newLatLngBounds(LatLngBounds.Builder().includes(points).build(), pad)) }
    }

    Box(modifier) { AndroidView({ view }, Modifier.fillMaxSize()) }
}

/** Add or change a place: search or drag the map, name it, and set how close counts. Full screen, so the map has room. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlaceDialog(
    place: Place?,
    busy: Boolean,
    search: suspend (String, Double, Double) -> List<PlaceSearchResult>,
    imagery: suspend () -> ImageryLink?,
    locate: suspend () -> android.location.Location?,
    canLocate: () -> Boolean,
    onDismiss: () -> Unit,
    onSave: (PlaceInput) -> Unit,
    onDelete: (() -> Unit)?,
) {
    var draft by remember { mutableStateOf(place?.toInput() ?: PlaceInput(name = "", lat = 40.7128, lng = -74.006, radiusM = 150)) }
    var q by remember { mutableStateOf(place?.address.orEmpty()) }
    // The address picked from the list stays in the field without searching for it again.
    var chosen by remember { mutableStateOf(place?.address) }
    var found by remember { mutableStateOf<List<PlaceSearchResult>>(emptyList()) }
    var hint by remember { mutableStateOf<String?>(null) }
    var searching by remember { mutableStateOf(false) }
    // What the last search came to, shown under the field: "none" or "failed".
    var outcome by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    // Satellite view helps put the pin on the right roof, since address search can land a few houses off.
    var photo by remember { mutableStateOf<ImageryLink?>(null) }
    var satellite by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { photo = imagery() }

    fun goToMe() = scope.launch {
        val fix = locate()
        if (fix != null) draft = draft.copy(lat = fix.latitude, lng = fix.longitude) else hint = "Couldn't tell where you are; search or drag the map instead."
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { if (canLocate()) goToMe() }
    fun useMyLocation() {
        if (canLocate()) goToMe() else permission.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
    }
    // A new place starts where the Dominant is, when the phone already allows it.
    LaunchedEffect(Unit) { if (place == null && canLocate()) goToMe() }
    LaunchedEffect(q) {
        found = emptyList()
        outcome = null
        searching = q.trim().length >= 3 && q != chosen
        if (!searching) return@LaunchedEffect
        delay(350)
        val r = runCatching { search(q.trim(), draft.lat, draft.lng) }
        found = r.getOrDefault(emptyList())
        outcome = if (r.isFailure) "failed" else if (found.isEmpty()) "none" else null
        searching = false
    }
    fun pick(f: PlaceSearchResult) {
        draft = draft.copy(
            lat = f.lat,
            lng = f.lng,
            address = listOf(f.name, f.address).filter { it.isNotBlank() }.joinToString(", ").take(200),
            name = draft.name.ifBlank { f.name.take(40) },
        )
        chosen = draft.address
        q = draft.address.orEmpty()
    }

    // Back or Cancel asks before dropping a pin, name or radius that's been set (Jake, Jan 1 2027). A new place moves
    // its pin to where you are by itself, so only a name, an address or a radius counts there.
    val opened = remember { draft }
    val dirty = if (place == null) draft.name.isNotBlank() || draft.address != null || draft.radiusM != opened.radiusM else draft != opened
    var asking by remember { mutableStateOf(false) }
    val close = { if (dirty) asking = true else onDismiss() }
    if (asking) app.obey.ui.kit.Confirm(
        "Discard changes?",
        "Discard",
        onConfirm = { asking = false; onDismiss() },
        onDismiss = { asking = false },
        body = "What you've typed here won't be kept.",
        danger = true,
        cancel = "Keep editing",
    )
    FullScreenDialog(onDismissRequest = close) {
        Scaffold(
            topBar = {
                CenterAlignedTopAppBar(
                    title = { Text(if (place == null) "New place" else "Edit place", style = MaterialTheme.typography.titleMedium) },
                    navigationIcon = { TextButton(onClick = close) { Text("Cancel", color = MaterialTheme.colorScheme.onSurfaceVariant) } },
                    actions = {
                        val ok = !busy && draft.name.isNotBlank()
                        TextButton(onClick = { onSave(draft.copy(name = draft.name.trim())) }, enabled = ok) {
                            Text("Save", color = MaterialTheme.colorScheme.primary.copy(alpha = if (ok) 1f else 0.4f))
                        }
                    },
                )
            },
        ) { padding ->
            Column(Modifier.padding(padding).fillMaxSize().imePadding()) {
                LettersField(
                    value = q,
                    onValueChange = { q = it.take(200); hint = null },
                    leadingIcon = { Icon(Icons.Outlined.Search, null) },
                    placeholder = { Text("Search an address or business") },
                    trailingIcon = if (searching) ({ CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) }) else null,
                    supportingText = when (outcome) {
                        "failed" -> ({ Text("Search isn't working right now. Drag the map to the spot instead.") })
                        "none" -> ({ Text("No matches. Try just the street and city.") })
                        else -> if (place == null && chosen != null && q == chosen) ({ Text("Search can be a few houses off. Drag the map until the pin is on the building.") }) else null
                    },
                    isError = outcome == "failed",
                    // The keyboard's search key takes the top match.
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions = KeyboardActions(onSearch = { found.firstOrNull()?.let(::pick) }),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                )
                Box(
                    Modifier.weight(1f).fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).clip(MaterialTheme.shapes.medium)
                        .border(1.dp, MaterialTheme.colorScheme.outlineVariant, MaterialTheme.shapes.medium),
                ) {
                    PlaceMap(
                        draft.lat,
                        draft.lng,
                        draft.radiusM,
                        onMove = { la, ln -> draft = draft.copy(lat = la, lng = ln) },
                        modifier = Modifier.fillMaxSize(),
                        imagery = photo,
                        satellite = satellite,
                    )
                    if (photo != null) {
                        Row(
                            Modifier.align(Alignment.TopEnd).padding(12.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerLowest)
                                .border(1.dp, MaterialTheme.colorScheme.outlineVariant, CircleShape).padding(4.dp),
                        ) {
                            listOf(false to "Map", true to "Satellite").forEach { (on, label) ->
                                Text(
                                    label,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = if (satellite == on) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.clip(CircleShape).background(if (satellite == on) MaterialTheme.colorScheme.onSurface else androidx.compose.ui.graphics.Color.Transparent)
                                        .clickable { satellite = on }.padding(horizontal = 14.dp, vertical = 6.dp),
                                )
                            }
                        }
                    }
                    // Esri's terms want its credit always visible while the photos are showing.
                    if (satellite) {
                        photo?.attribution?.let {
                            Text(
                                it,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.inverseOnSurface,
                                modifier = Modifier.align(Alignment.BottomEnd).padding(12.dp).padding(start = 56.dp)
                                    .background(MaterialTheme.colorScheme.inverseSurface.copy(alpha = 0.7f), MaterialTheme.shapes.extraSmall)
                                    .padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    }
                    if (found.isNotEmpty()) {
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceContainerLowest,
                            shape = MaterialTheme.shapes.small,
                            border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                            modifier = Modifier.align(Alignment.TopCenter).padding(horizontal = 16.dp).fillMaxWidth(),
                        ) {
                            Column {
                                found.forEach { f ->
                                    Column(Modifier.fillMaxWidth().clickable { pick(f) }.padding(horizontal = 16.dp, vertical = 10.dp)) {
                                        Text(f.name, style = MaterialTheme.typography.bodyLarge, maxLines = 1)
                                        if (f.address.isNotBlank()) Text(f.address, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                                    }
                                }
                            }
                        }
                    }
                }
                Column(
                    Modifier.verticalScroll(rememberScrollState()).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(hint ?: "Drag the map to move the pin.", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f, fill = false))
                        TextButton(onClick = ::useMyLocation) { Text("Use my location", color = MaterialTheme.colorScheme.primary) }
                    }
                    LettersField(
                        value = draft.name,
                        onValueChange = { draft = draft.copy(name = it.take(40)) },
                        label = { Text("Name") },
                        placeholder = { Text("Gym, Home, Work") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text("Radius · ${formatRadius(draft.radiusM)}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
                    Slider(
                        value = draft.radiusM.toFloat(),
                        onValueChange = { draft = draft.copy(radiusM = (Math.round(it / 50f) * 50).coerceIn(MIN_RADIUS, MAX_RADIUS)) },
                        valueRange = MIN_RADIUS.toFloat()..MAX_RADIUS.toFloat(),
                        colors = SliderDefaults.colors(
                            thumbColor = MaterialTheme.colorScheme.onSurface,
                            activeTrackColor = MaterialTheme.colorScheme.onSurface,
                            inactiveTrackColor = MaterialTheme.colorScheme.outlineVariant,
                        ),
                    )
                    Text(
                        "Arriving anywhere inside the circle counts. At least 100 m, since phones can't tell much closer than that.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    onDelete?.let {
                        TextButton(onClick = it, enabled = !busy) { Text("Delete this place", color = MaterialTheme.colorScheme.error) }
                    }
                }
            }
        }
    }
}
