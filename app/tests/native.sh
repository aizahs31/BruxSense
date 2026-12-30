#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
src=android/app/src/main/java/app/signalstudio/monitor
classes=$(mktemp -d)
javac -d "$classes" "$src/SignalDetector.java" "$src/CaptureArchive.java" tests/NativeTest.java
java -cp "$classes" app.signalstudio.monitor.NativeTest
