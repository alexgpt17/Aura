#!/usr/bin/env node
// Release builds: strip comments and whitespace from the Safari extension's
// content scripts (S21: compiling ~745 KB before the page parses is most of
// Load-7). Names are kept and nothing is compressed, so the code that runs is
// the code that was tested; only its text gets shorter.
//
//   node tools/minify-extension.js FILE...            minify in place (the Xcode phase)
//   node tools/minify-extension.js --out DIR FILE...  write minified copies to DIR
const fs = require('fs');
const path = require('path');
const { minify } = require('terser');

const OPTIONS = {
    compress: false,
    mangle: false,
    module: false,
    format: { comments: false, ascii_only: true },
};

async function main() {
    const args = process.argv.slice(2);
    let outDir = null;
    if (args[0] === '--out') {
        outDir = path.resolve(args[1]);
        args.splice(0, 2);
        fs.mkdirSync(outDir, { recursive: true });
    }
    if (!args.length) throw new Error('no files given');
    for (const file of args) {
        const src = fs.readFileSync(file, 'utf8');
        const out = await minify(src, OPTIONS);
        if (!out.code || out.code.length < src.length / 4) throw new Error(`${file}: minified output looks wrong`);
        new Function(out.code); // parses, or throws and fails the build
        const dest = outDir ? path.join(outDir, path.basename(file)) : file;
        fs.writeFileSync(dest, out.code + '\n');
        console.log(`minify-extension: ${path.basename(file)} ${src.length} -> ${out.code.length} bytes`);
    }
}

main().catch(e => {
    console.error(`error: minify-extension: ${e.message}`);
    process.exit(1);
});
