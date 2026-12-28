#!/bin/sh
# Xcode Cloud: runs after the repository is cloned, before the build.
# The clone has no node_modules or Pods (both are gitignored): install them.
set -ex

export HOMEBREW_NO_INSTALL_CLEANUP=1
export HOMEBREW_NO_AUTO_UPDATE=1
export HOMEBREW_NO_ENV_HINTS=1

# React Native 0.81 needs Node 20.19+; use Homebrew's node@22 (keg-only,
# so put it first on PATH instead of linking it).
brew install node@22
export PATH="$(brew --prefix node@22)/bin:$PATH"
node --version
npm --version

if ! command -v pod >/dev/null 2>&1; then
  brew install cocoapods
fi
pod --version

cd "$CI_PRIMARY_REPOSITORY_PATH"
npm ci --no-audit --no-fund

cd ios
# Script phases source .xcode.env.local; point them at this node.
echo "export NODE_BINARY=$(command -v node)" > .xcode.env.local
pod install
