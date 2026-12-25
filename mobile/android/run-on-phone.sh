#!/bin/sh
# Starts the API with the invented people that `npm run seed:demo` made, then runs the app on the emulator that is already up.
set -eu
password=$(sed -n 's/^Password for everyone: //p' seed.log)
[ -n "$password" ] || { cat seed.log; exit 1; }
npm run -s api > api.log 2>&1 &
for i in $(seq 60); do curl -s -o /dev/null http://127.0.0.1:8787/v1/me && break; sleep 1; done
adb install -r mobile/android/app/build/outputs/apk/debug/app-debug.apk
adb install -r mobile/android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
# In double quotes, twice: once for this shell and once for the one on the phone, because the password has spaces.
adb shell "am instrument -w -e password '$password' app.keepside.test/androidx.test.runner.AndroidJUnitRunner" | tee run.log
mkdir -p shots && adb pull /sdcard/Android/data/app.keepside/files/shots/. shots/ || true
if ! grep -q '^OK (' run.log; then tail -20 api.log; adb logcat -d -t 2000 '*:E' chromium:V ActivityTaskManager:I | tail -150; exit 1; fi
