plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}

// Firebase is optional until Jake creates the Firebase project and drops google-services.json into app/.
// Without it the app still builds and runs in dev-auth mode (X-Dev-User header, debug builds only).
val hasGoogleServices = file("google-services.json").exists()
if (hasGoogleServices) {
    apply(plugin = "com.google.gms.google-services")
}

val apiBaseUrl: String = providers.gradleProperty("obey.apiBaseUrl").getOrElse("https://api.fealty.me/")
// Where invite links point: the web app, which handles sign-in and accepting.
val webUrl: String = providers.gradleProperty("obey.webUrl").getOrElse("https://app.fealty.me")

// Release builds: the Play upload key comes from the environment (the release workflow writes it from repository
// secrets), never from the repo. Without it, bundleRelease still builds an unsigned .aab.
val uploadKeystore: String? = System.getenv("FEALTY_UPLOAD_KEYSTORE")?.takeIf { file(it).exists() }
// Every Play upload needs a higher versionCode; the release workflow passes its run number.
val releaseVersionCode: Int = providers.gradleProperty("fealty.versionCode").orNull?.toIntOrNull() ?: 1
val releaseVersionName: String = providers.gradleProperty("fealty.versionName").getOrElse("0.1.0")

android {
    namespace = "app.obey"
    compileSdk = 36

    defaultConfig {
        // The Play Store id, fixed forever once published. Code stays in the app.obey namespace.
        applicationId = "me.fealty"
        minSdk = 26
        targetSdk = 36
        versionCode = releaseVersionCode
        versionName = releaseVersionName
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables { useSupportLibrary = true }
        buildConfigField("boolean", "FIREBASE_CONFIGURED", hasGoogleServices.toString())
    }

    signingConfigs {
        getByName("debug") {
            // A shared debug key, so every debug build (CI included) has the SHA-1 registered in Firebase for
            // Google sign-in. Debug keys aren't secret; the release key will live outside the repo.
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
        if (uploadKeystore != null) {
            create("release") {
                storeFile = file(uploadKeystore)
                storePassword = System.getenv("FEALTY_UPLOAD_STORE_PASSWORD")
                keyAlias = System.getenv("FEALTY_UPLOAD_KEY_ALIAS")
                keyPassword = System.getenv("FEALTY_UPLOAD_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("debug")
            // Local API from the emulator: ./gradlew assembleDebug -Pobey.apiBaseUrl=http://10.0.2.2:3000/
            buildConfigField("String", "API_BASE_URL", "\"$apiBaseUrl\"")
            buildConfigField("String", "WEB_URL", "\"$webUrl\"")
            buildConfigField("boolean", "DEV_AUTH_ALLOWED", "true")
            manifestPlaceholders["usesCleartextTraffic"] = "true"
        }
        release {
            if (uploadKeystore != null) signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = false
            // Libraries with native code (the map) ship their symbols in the bundle, so Play can read native crashes.
            ndk { debugSymbolLevel = "FULL" }
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            buildConfigField("String", "API_BASE_URL", "\"$apiBaseUrl\"")
            buildConfigField("String", "WEB_URL", "\"$webUrl\"")
            buildConfigField("boolean", "DEV_AUTH_ALLOWED", "false")
            manifestPlaceholders["usesCleartextTraffic"] = "false"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    lint {
        // Version-bump nags are not build failures; Dependabot/Renovate can handle those.
        disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion")
        abortOnError = true
    }

    testOptions {
        unitTests {
            // Screen renders (shots/README.md) need the app's real resources and fonts.
            isIncludeAndroidResources = true
            all { test ->
                val plan = providers.gradleProperty("fealty.shots").orNull
                if (plan != null) {
                    test.systemProperty("fealty.shots.plan", rootProject.file(plan).absolutePath)
                    test.systemProperty("fealty.shots.out", rootProject.file("build/shots").absolutePath)
                    test.systemProperty("roborazzi.test.record", "true")
                    test.maxHeapSize = "3g"
                }
            }
        }
    }

    packaging {
        resources { excludes += "/META-INF/{AL2.0,LGPL2.1}" }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.androidx.hilt.navigation.compose)
    implementation(libs.androidx.datastore.preferences)

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.graphics)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    implementation(libs.compose.material.icons.extended)
    implementation(libs.reorderable)
    implementation(libs.androidx.biometric)
    implementation(libs.androidx.fragment)
    // Location tasks: geofences to notice arriving and leaving, and a map for placing the pin (OpenStreetMap tiles, no key).
    implementation(libs.play.services.location)
    implementation(libs.maplibre)
    implementation(libs.glance.appwidget)
    implementation(libs.glance.material3)
    debugImplementation(libs.compose.ui.tooling)

    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)

    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.play.services)
    implementation(libs.retrofit)
    implementation(libs.retrofit.kotlinx.serialization)
    implementation(libs.okhttp)
    implementation(libs.okhttp.logging)

    // Firebase libraries are always on the classpath so the code compiles; they only initialise at runtime
    // when google-services.json was present at build time (see FIREBASE_CONFIGURED and AuthManager).
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.auth)
    implementation(libs.firebase.messaging)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services)
    implementation(libs.googleid)

    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(libs.roborazzi)
    testImplementation(libs.roborazzi.compose)
    testImplementation(libs.androidx.test.core)
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test.junit4)
}
