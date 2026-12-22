#!/usr/bin/env bash
# Builds dist/hwp2txt.apk from ../index.html without Gradle.
#
# Needs: a JDK (javac, keytool) and an Android SDK with build-tools and a platform:
#   ANDROID_HOME/build-tools/34.0.0  and  ANDROID_HOME/platforms/android-34
# Signing key: $KEYSTORE (default android/hwp2txt.keystore). It is created on the
# first run. Keep it: an update installs over the old app only when signed with the same key.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/android-sdk}}"
BT="$SDK/build-tools/${BUILD_TOOLS:-34.0.0}"
JAR="$SDK/platforms/${PLATFORM:-android-34}/android.jar"
KEYSTORE="${KEYSTORE:-$HERE/hwp2txt.keystore}"
KS_PASS="${KS_PASS:-hwp2txt}"
VERSION_CODE="${VERSION_CODE:-1}"
VERSION_NAME="${VERSION_NAME:-1.0}"
OUT="$ROOT/../dist/hwp2txt.apk"
B="$HERE/build"

[ -x "$BT/aapt2" ] || { echo "build-tools not found at $BT" >&2; exit 1; }
[ -f "$JAR" ] || { echo "android.jar not found at $JAR" >&2; exit 1; }

rm -rf "$B"
mkdir -p "$B/assets" "$B/gen" "$B/classes" "$B/dex" "$(dirname "$OUT")"
cp "$ROOT/index.html" "$B/assets/index.html"

echo "> resources"
"$BT/aapt2" compile --dir "$HERE/res" -o "$B/res.zip"
"$BT/aapt2" link -o "$B/unsigned.apk" -I "$JAR" \
  --manifest "$HERE/AndroidManifest.xml" -A "$B/assets" \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  --java "$B/gen" "$B/res.zip"

echo "> java"
javac -nowarn -parameters -Xlint:-options -source 8 -target 8 -encoding UTF-8 -bootclasspath "$JAR:$BT/core-lambda-stubs.jar" \
  -d "$B/classes" $(find "$HERE/src" "$B/gen" -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$B/dex" $(find "$B/classes" -name '*.class')
(cd "$B/dex" && zip -q -X "$B/unsigned.apk" classes.dex)

echo "> sign"
"$BT/zipalign" -p -f 4 "$B/unsigned.apk" "$B/aligned.apk"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -alias hwp2txt -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=HWP to TXT" >/dev/null 2>&1
  echo "  created signing key $KEYSTORE"
fi
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --ks-key-alias hwp2txt \
  --out "$OUT" "$B/aligned.apk"
"$BT/apksigner" verify "$OUT"
echo "built $OUT ($(du -h "$OUT" | cut -f1))"
