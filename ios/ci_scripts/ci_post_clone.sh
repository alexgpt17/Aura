#!/bin/sh
# Xcode Cloud: runs after the repository is cloned, before the build.
# The clone has no node_modules or Pods (both are gitignored): install them.
set -e

export HOMEBREW_NO_INSTALL_CLEANUP=1
export HOMEBREW_NO_AUTO_UPDATE=1
brew install node@22 cocoapods
brew link --overwrite --force node@22

cd "$CI_PRIMARY_REPOSITORY_PATH"
npm ci

cd ios
# Script phases source .xcode.env.local first; point them at Homebrew's node.
echo "export NODE_BINARY=$(command -v node)" > .xcode.env.local
pod install
