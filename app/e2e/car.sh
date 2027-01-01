#!/usr/bin/env bash
# the car screen, on an emulator: installs the app and its test, runs it, and prints small pictures into the log
set -u; A=$1; adb install -r -g "$A/debug/app-debug.apk" >/dev/null; adb install -r -g "$A/androidTest/debug/app-debug-androidTest.apk" >/dev/null; adb logcat -c
cp "$(dirname "$0")/probe.cjs" /tmp/t/; (timeout 190 adb shell am instrument -w -e class iq.darbak.maps.car.CarTest#hold iq.darbak.maps.test/androidx.test.runner.AndroidJUnitRunner | head -12) & sleep 4; timeout 170 node /tmp/t/probe.cjs; wait
OUT=$(timeout 200 adb shell am instrument -w -e class iq.darbak.maps.car.CarTest#drives iq.darbak.maps.test/androidx.test.runner.AndroidJUnitRunner); echo "$OUT" | head -40; adb logcat -d -s DarbakCar:* Darbak:* | grep -v beginning
for n in car1 car2 car3; do timeout 20 adb exec-out cat /sdcard/Android/data/iq.darbak.maps/files/$n.jpg > /tmp/shots/$n.jpg 2>/dev/null; echo "PIC $n $(base64 -w0 /tmp/shots/$n.jpg)"; done
echo "$OUT" | grep -q "^OK" || { adb logcat -d | grep -E "AndroidRuntime|chromium|DarbakCar" | tail -40; adb uninstall iq.darbak.maps; exit 1; }
adb uninstall iq.darbak.maps.test >/dev/null; adb uninstall iq.darbak.maps >/dev/null
