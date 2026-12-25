plugins {
    kotlin("jvm")
    kotlin("plugin.serialization")
}
kotlin { compilerOptions { jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17 } }
java { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
sourceSets {
    main { resources.srcDir("build/node") }
    test { resources.srcDir("../../ios/Ledger/Tests/LedgerCoreTests/Fixtures") } // what the real API answered
}
dependencies {
    api("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2")
    api("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    testImplementation(kotlin("test"))
}
tasks.processResources { dependsOn(rootProject.tasks.named("nodeAssets")) }
tasks.test { useJUnitPlatform() }
