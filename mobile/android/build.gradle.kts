plugins {
    id("com.android.application") version "8.13.0" apply false
    kotlin("android") version "2.2.21" apply false
    kotlin("jvm") version "2.2.21" apply false
    kotlin("plugin.compose") version "2.2.21" apply false
    kotlin("plugin.serialization") version "2.2.21" apply false
}

/** The words and the sample come from the TypeScript of this repository, so nothing is written twice. Needs `npm ci` first. */
tasks.register<Exec>("nodeAssets") {
    val repo = rootDir.parentFile.parentFile
    workingDir = repo
    commandLine("node", "mobile/android/node/build.ts")
    inputs.files(fileTree(repo) { include("mobile/android/node/*.ts", "mobile/ios/Ledger/Sources/LedgerCore/Text/Message.swift", "packages/*/src/**", "packages/domain/rules/currencies.json", "apps/demo/src/*.ts", "evals/story.ts", "evals/fixtures/*") })
    outputs.dirs("core/build/node", "app/build/node")
}
