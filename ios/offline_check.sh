#!/bin/zsh
# End-to-end check of offline use in a real WKWebView on this Mac: ios/OfflineCheck/main.swift.
# The online half needs network and downloads one 29 MB album into a temporary folder.
set -e
here=${0:A:h}
mkdir -p "$here/build"
swiftc -swift-version 6 -o "$here/build/offline-check" "$here/LiZhi/Offline.swift" "$here/OfflineCheck/main.swift"
"$here/build/offline-check" "$here"
