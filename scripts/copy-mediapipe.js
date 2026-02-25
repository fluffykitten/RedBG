// scripts/copy-mediapipe.js
// Copies MediaPipe WASM/model files from node_modules to public/mediapipe/
// Run automatically after npm install (postinstall) or manually: npm run setup

const fs = require('fs');
const path = require('path');

const src = path.resolve(__dirname, '../node_modules/@mediapipe/selfie_segmentation');
const dest = path.resolve(__dirname, '../public/mediapipe');

if (!fs.existsSync(src)) {
    console.log('[setup] @mediapipe/selfie_segmentation not found in node_modules, skipping.');
    process.exit(0);
}

fs.mkdirSync(dest, { recursive: true });

const files = fs.readdirSync(src);
let copied = 0;
for (const file of files) {
    const srcFile = path.join(src, file);
    const destFile = path.join(dest, file);
    if (fs.statSync(srcFile).isFile()) {
        fs.copyFileSync(srcFile, destFile);
        copied++;
    }
}

console.log(`[setup] Copied ${copied} MediaPipe files to public/mediapipe/`);
