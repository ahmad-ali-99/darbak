#!/usr/bin/env bash
# the car screen, on an emulator: installs the app and its test, runs it, and prints small pictures into the log
set -u; A=$1; adb install -r -g "$A/debug/app-debug.apk" >/dev/null; adb install -r -g "$A/androidTest/debug/app-debug-androidTest.apk" >/dev/null; adb logcat -c
# the same page on the phone's own screen, to compare
adb emu geo fix 44.34 33.31; adb shell am start -W -n iq.darbak.maps/.MainActivity >/dev/null; sleep 25; timeout 20 adb exec-out screencap -p > /tmp/phone.png; python3 -m pip -q install pillow 2>/dev/null; python3 -c "from PIL import Image;i=Image.open('/tmp/phone.png').convert('RGB');i.resize((270,int(i.height*270/i.width))).save('/tmp/phone.jpg',quality=60)"; echo "PIC phone $(base64 -w0 /tmp/phone.jpg)"; adb shell am force-stop iq.darbak.maps
OUT=$(timeout 200 adb shell am instrument -w iq.darbak.maps.test/androidx.test.runner.AndroidJUnitRunner); echo "$OUT" | head -40; adb logcat -d -s DarbakCar:* Darbak:* | grep -v beginning
for n in car1 car2 car3; do timeout 20 adb exec-out cat /sdcard/Android/data/iq.darbak.maps/files/$n.jpg > /tmp/shots/$n.jpg 2>/dev/null; echo "PIC $n $(base64 -w0 /tmp/shots/$n.jpg)"; done
echo "$OUT" | grep -q "^OK" || { adb logcat -d | grep -E "AndroidRuntime|chromium|DarbakCar" | tail -40; adb uninstall iq.darbak.maps; exit 1; }
adb uninstall iq.darbak.maps.test >/dev/null; adb uninstall iq.darbak.maps >/dev/null
