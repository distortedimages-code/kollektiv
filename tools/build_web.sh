#!/bin/sh
# Bundles web/src into web/kollektiv.js (one file: no stale module in a browser's cache after an update) and stamps the
# version into index.html, the worklet's and the engine's URLs.
set -e
cd "$(dirname "$0")/.."
V=$(cat VERSION)
ESB=${ESBUILD:-/home/claude/kvbuild/node_modules/.bin/esbuild}
sed -i "s/^const VERSION = '[^']*';/const VERSION = '$V';/" web/src/audio.js
$ESB web/src/app.js --bundle --format=esm --target=es2020 --minify --legal-comments=none --outfile=web/kollektiv.js --log-level=warning
# the worklet, with algo.js inside it (an AudioWorklet's module is fetched on its own)
$ESB web/src/worklet.js --bundle --format=iife --target=es2020 --minify --legal-comments=none --outfile=web/worklet.js --log-level=warning
sed -i "s#kollektiv\.js?v=[^\"]*\"#kollektiv.js?v=$V\"#; s#style\.css?v=[^\"]*\"#style.css?v=$V\"#" web/index.html
ls -l web/kollektiv.js web/worklet.js
