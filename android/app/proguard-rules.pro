# Capacitor finds plugins and their callbacks by name (its own rules keep them); the page calls this one by name too
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
# crash reports stay readable
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute x
-dontwarn org.slf4j.**
