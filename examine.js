#!/usr/bin/env node
import sharp from 'sharp';

function parseArgs() {
    const args = process.argv.slice(2);
    const parsed = {};

    for (let i = 0; i < args.length; i++) {
        if (args[i].startsWith('--')) {
            const key = args[i].slice(2);
            parsed[key] = args[i + 1];
            i++;
        }
    }

    return parsed;
}

const args = parseArgs();
const inputFile = args.input;

if (!inputFile) {
    console.error(
        'Usage: mega-char --input charset.png --output charset.bin'
    );
    process.exit(1);
}

const metadata = await sharp(inputFile).metadata();
console.log(metadata);