#!/bin/bash
# The app on Apple's simulator, with the example server beside it:
# check.sh PART APP.tgz, pictures and logs to shots/PART/.
#   pdf    a new phone led quickly through the app's links to the PDF page:
#          when the page asks for its file and when it shows it, with the
#          phone's network log and what its threads were doing meanwhile
#   duo    PlaceTests on the closed iPhone Duo, with a picture of every main
#          screen, light and dark
#   large  PlaceTests on a usual large phone, on its side as wide as an open Duo
# No script can open the Duo, and its inner display stays black: the open
# sizes are checked in the browser build (e2e/width.spec.js) and by "large".
# Run by the iPhone Duo workflow, which uploads each part as it ends.
set -uo pipefail
part=$1 tgz=$2
here=$(cd "$(dirname "$0")" && pwd)
scheme=soloclef
out=$PWD/shots/$part; mkdir -p app "$out"
tar -xzf "$tgz" -C app
app=$(ls -d app/*.app); bundle=$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")
node "$here/server.js" > "$out/server.log" 2>&1 & server=$!
type=iPhone-Duo; [ "$part" = large ] && type=iPhone-17-Pro-Max
type=${PHONE:-$type}
id=$(xcrun simctl create "$part" "com.apple.CoreSimulator.SimDeviceType.$type") || exit 1
trap 'kill $server; xcrun simctl shutdown "$id"' EXIT
xcrun simctl bootstatus "$id" -b && xcrun simctl install "$id" "$app" || exit 1

if [ "$part" = pdf ]; then
  # The app's own links open without "Open in ...?".
  xcrun simctl spawn "$id" defaults write com.apple.launchservices.schemeapproval "com.apple.CoreSimulator.CoreSimulatorBridge-->$scheme" -string "$bundle"
  shot() { xcrun simctl io "$id" screenshot --display=1 "$out/$1.png" 2>/dev/null || xcrun simctl io "$id" screenshot "$out/$1.png"; }
  link() { echo "$(date -u +%T) open $1" | tee -a "$out/server.log"; xcrun simctl openurl "$id" "$scheme://$1"; }
  xcrun simctl launch "$id" "$bundle"; sleep 20
  link "e2e-signin?token=sample"; sleep 8
  for step in "" notebook/11 automations notebook/11/output/43 notebook/11/output/47; do link "$step"; sleep 6; done
  link notebook/11/pdf/101
  pid=$(xcrun simctl spawn "$id" launchctl list | awk -v b="$bundle" 'index($3, b) {print $1; exit}')
  for n in 1 2 3 4 5 6 7 8 9 10 11 12; do
    sleep 6; shot "pdf-$n-$(date -u +%H%M%S)"
    case $n in 1|4|8) sample "$pid" 2 -file "$out/threads-$n.txt" > /dev/null 2>&1;; esac
  done
  # The same page again, on a phone that is warm by now.
  link more; sleep 6; link notebook/11/pdf/101; sleep 8; shot "pdf-again-$(date -u +%H%M%S)"
  uptime
  xcrun simctl spawn "$id" log show --last 5m --info --debug --style compact --predicate "processID == $pid AND (subsystem == 'com.apple.CFNetwork' OR subsystem == 'com.apple.network' OR subsystem BEGINSWITH 'com.facebook' OR subsystem BEGINSWITH 'dev.expo')" > "$out/network.log" 2>&1
  grep -E "open |documents/101" "$out/server.log"
  exit 0
fi

command -v xcodegen > /dev/null || brew install --quiet xcodegen
(cd "$here" && xcodegen generate --quiet) || exit 1
TEST_RUNNER_SHOTS="$out" TEST_RUNNER_PART="$part" xcodebuild test -project "$here/Place.xcodeproj" -scheme PlaceTests -destination "id=$id" \
  -derivedDataPath place CODE_SIGN_IDENTITY=- > "$out/test.log" 2>&1; failed=$?
grep -E "^PLACE|Test Case.*(passed|failed|skipped)|error:" "$out/test.log"
find ~/Library/Logs/DiagnosticReports -name '*.ips' -newer "$tgz" 2>/dev/null | grep -i soloclef && { echo "a crash was logged"; exit 1; }
exit $failed
