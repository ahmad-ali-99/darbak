#!/usr/bin/env bash
# the car screen, on an emulator: installs the app and its test, runs it, and prints small pictures into the log while it runs
set -u; A=$1; T="timeout -k 3 20"; adb install -r -g "$A/debug/app-debug.apk" >/dev/null; adb install -r -g "$A/androidTest/debug/app-debug-androidTest.apk" >/dev/null; $T adb logcat -c
timeout -k 5 330 adb shell am instrument -w -e class iq.darbak.maps.car.CarTest#drives iq.darbak.maps.test/androidx.test.runner.AndroidJUnitRunner > /tmp/ins.txt 2>&1 & I=$!
D=/sdcard/Android/data/iq.darbak.maps/files
for n in car1 car2 car3; do for _ in $(seq 90); do $T adb shell "[ -s $D/$n.jpg ] && echo yes" 2>/dev/null | grep -q yes && break; kill -0 $I 2>/dev/null || break; sleep 2; done; sleep 1; $T adb exec-out cat $D/$n.jpg > /tmp/shots/$n.jpg 2>/dev/null; echo "PIC $n $(base64 -w0 /tmp/shots/$n.jpg)"; done
wait $I; head -40 /tmp/ins.txt; $T adb logcat -d -s DarbakCar:* Darbak:* | grep -v beginning
grep -q "^OK" /tmp/ins.txt || { $T adb logcat -d | grep -E "AndroidRuntime|DarbakCar" | tail -40; exit 1; }
