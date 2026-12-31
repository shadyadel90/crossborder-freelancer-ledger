import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

const ios = resolve(import.meta.dirname, "../../mobile/ios/Ledger"), read = (f: string) => readFileSync(`${ios}/${f}`, "utf8");

test("the iPhone app says why it uses what Apple asks about, and what leaves the phone", () => {
  assert.match(read("App/project.yml"), /- path: PrivacyInfo\.xcprivacy\n\s+buildPhase: resources/);
  const manifest = read("App/PrivacyInfo.xcprivacy");
  const code = ["App", "Sources"].flatMap((d) => (readdirSync(`${ios}/${d}`, { recursive: true }) as string[]).filter((f) => f.endsWith(".swift")).map((f) => read(`${d}/${f}`))).join("\n");
  const uses = { UserDefaults: /\bUserDefaults\b/, FileTimestamp: /creationDate|modificationDate|contentModification/, SystemBootTime: /systemUptime|mach_absolute_time/, DiskSpace: /volumeAvailable|systemFreeSize/, ActiveKeyboards: /activeInputModes/ };
  for (const [name, use] of Object.entries(uses)) assert.equal(manifest.includes(`NSPrivacyAccessedAPICategory${name}<`), use.test(code), name);
  assert.deepEqual([...manifest.matchAll(/NSPrivacyCollectedDataType(?!s|Linked|Tracking|Purpose)(\w+)</g)].map((m) => m[1]).filter(Boolean).sort(), ["EmailAddress", "Name", "OtherFinancialInfo", "OtherUserContent", "PhotosorVideos"]);
  assert.match(manifest, /<key>NSPrivacyTracking<\/key>\s*<false\/>/);
});
