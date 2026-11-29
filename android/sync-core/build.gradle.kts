import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// Felles kjerne for Android og iPhone (Kotlin Multiplatform):
// synkmotor, bildekø og vedleggslogikk – uten plattformavhengigheter.
// JVM-målet brukes av Android-appen og enhetstestene; iOS-målene av iPhone-appen.
plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.serialization)
}

kotlin {
    jvm {
        compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
    }
    iosX64()
    iosArm64()
    iosSimulatorArm64()

    sourceSets {
        all { languageSettings.optIn("kotlin.uuid.ExperimentalUuidApi") }
        commonMain.dependencies {
            api(libs.kotlinx.serialization.json)
            api(libs.kotlinx.coroutines.core)
            api(libs.kotlinx.datetime)
        }
        jvmTest.dependencies {
            implementation(libs.junit)
            implementation(libs.kotlinx.coroutines.test)
        }
    }
}
