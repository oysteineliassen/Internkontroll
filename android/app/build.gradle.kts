import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

// Supabase-nøkler leses fra android/local.properties (sjekkes IKKE inn i git):
//   supabase.url=https://<prosjekt>.supabase.co
//   supabase.anonKey=eyJ...
val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

// Tål vanlige skrivefeil: mellomrom og anførselstegn rundt verdien.
fun cleanProp(key: String): String =
    localProps.getProperty(key, "").trim().trim('"', '\'').trim()

android {
    namespace = "no.oystein.internkontroll"
    compileSdk = 35

    defaultConfig {
        applicationId = "no.oystein.internkontroll"
        minSdk = 26
        targetSdk = 35
        // På GitHub Actions brukes kjørenummeret, så nye bygg kan installeres over gamle.
        val runNumber = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull()
        versionCode = runNumber ?: 1
        versionName = "0.1." + (runNumber ?: 0)
        buildConfigField("String", "SUPABASE_URL", "\"${cleanProp("supabase.url").trimEnd('/')}\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", "\"${cleanProp("supabase.anonKey")}\"")
    }

    // Felles debug-nøkkel (sjekket inn), slik at APK fra GitHub og fra Android Studio
    // kan installeres over hverandre. KUN for debug/intern testing – ikke Play Store.
    signingConfigs {
        getByName("debug") {
            storeFile = file("internkontroll-debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    testOptions {
        unitTests.isIncludeAndroidResources = true
        // Full feilmelding i CI-loggen når en test feiler
        unitTests.all {
            it.testLogging {
                events("failed")
                exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
                showCauses = true
                showStackTraces = true
            }
        }
    }
    packaging {
        resources.excludes += setOf("/META-INF/{AL2.0,LGPL2.1}", "/META-INF/INDEX.LIST", "/META-INF/io.netty.versions.properties")
    }
}

dependencies {
    // All app-kode (database, synk, skjermer) ligger i den felles modulen :shared.
    // Her er bare Android-skallet: Application, MainActivity, krasjlogg og WorkManager.
    implementation(project(":shared"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)

    implementation(libs.work.runtime)
    implementation(libs.koin.android)
    implementation(libs.koin.androidx.workmanager)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)

    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(libs.room.runtime)
    testImplementation(libs.androidx.test.core)
}
