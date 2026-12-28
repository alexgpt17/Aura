#!/bin/sh
# Xcode Cloud: runs after the repository is cloned, before the build.
# The clone has no node_modules or Pods (both are gitignored): install them.
set -ex

export HOMEBREW_NO_INSTALL_CLEANUP=1
export HOMEBREW_NO_AUTO_UPDATE=1
export HOMEBREW_NO_ENV_HINTS=1

# Node 22 from nodejs.org, checked against its published SHA-256. (Homebrew's
# node@22 bottle has crashed on start there: a missing libsimdjson.)
case "$(uname -m)" in
  arm64) NODE_ARCH=arm64 ;;
  *) NODE_ARCH=x64 ;;
esac
NODE_DIST=https://nodejs.org/dist/latest-v22.x
NODE_DIR="$CI_WORKSPACE_PATH/node"
mkdir -p "$NODE_DIR"
cd "$NODE_DIR"
curl -fsSL "$NODE_DIST/SHASUMS256.txt" -o SHASUMS256.txt
NODE_TGZ=$(awk -v a="darwin-$NODE_ARCH.tar.gz" '$2 ~ a"$" {print $2}' SHASUMS256.txt)
curl -fsSL "$NODE_DIST/$NODE_TGZ" -o "$NODE_TGZ"
grep " $NODE_TGZ\$" SHASUMS256.txt | shasum -a 256 -c -
tar -xzf "$NODE_TGZ" --strip-components 1
export PATH="$NODE_DIR/bin:$PATH"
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
echo "export NODE_BINARY=$NODE_DIR/bin/node" > .xcode.env.local
pod install
