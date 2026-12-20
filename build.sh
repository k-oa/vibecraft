#!/bin/sh
# Builds a signed VibeCraft.apk. Needs: apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 default-jdk-headless
# The APK's assets/ = client/ + server/ + shared/ + game/ (the WebView serves them at https://app.local/).
# Add --no-placeholder to leave out the placeholder textures (required for any build you share).
set -e
cd "$(dirname "$0")"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
A=platform/android
rm -rf build && mkdir -p build/cls build/assets
cp -r client server shared game build/assets/
if [ "$1" = "--no-placeholder" ] || [ ! -f client/render/textures/placeholder_ans.js ]; then
  rm -f build/assets/client/render/textures/placeholder_ans.js
  sed -i '/placeholder_ans.js/d' build/assets/client/index.html
fi
javac --release 8 -cp $JAR -d build/cls $A/java/app/vibecraft/*.java
# dx does not desugar lambdas or method references, and Android has no LambdaMetafactory: they would crash at runtime
if javap -c -p build/cls/app/vibecraft/*.class | grep -q invokedynamic; then echo "error: lambda or method reference in platform/android/java (use an anonymous class)"; exit 1; fi
dalvik-exchange --dex --min-sdk-version=26 --output=build/classes.dex build/cls
aapt package -f -M $A/AndroidManifest.xml -A build/assets -I $JAR -F build/unsigned.apk
(cd build && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f 4 build/unsigned.apk build/aligned.apk
[ -f $A/debug.jks ] || keytool -genkeypair -keystore $A/debug.jks -storepass android -keypass android -alias a -keyalg RSA -validity 9999 -dname CN=vibecraft
apksigner sign --ks $A/debug.jks --ks-pass pass:android --out VibeCraft.apk build/aligned.apk
echo "built VibeCraft.apk"
