#!/usr/bin/env node

import sharp from 'sharp';
import fs from 'fs';
import minimist from 'minimist';

const args = minimist(process.argv.slice(2), {
    alias: {
        i: 'input-tiles',
        o: 'output-tiles',
        w: 'tile-width',
        h: 'tile-height',
        c: 'charmap',
        m: 'charmap-out',
        H: 'help'
    },
    default: {
        'output-tiles': 'charset.bin',
        'tile-width': 8,
        'tile-height': 16,
        'charmap-out': 'charmap.bin'
    }
});

// Access arguments like:
// args['input-tiles'], args['output-tiles'], args['tile-width'], etc.

// Show help
if (args['help'] || args['H'] || Object.keys(args).length === 1) {
    console.log(`
mega-convert - Convert pixel art to MEGA65 charset and charmap data

Usage:
  mega-convert --input-tiles <charset.png> [--output-tiles <output.bin>] [--tile-width <width>] [--tile-height <height>] [options]

Arguments:
  --input-tiles, -i <file>      Input charset PNG file (indexed color)
  --output-tiles, -o <file>     Output charset binary file (default: charset.bin)
  --tile-width, -w <number>     Tile width in pixels (default: 8)
  --tile-height, -h <number>    Tile height in pixels (default: 16)

Options:
  --charmap, -c <file>          Input charmap PNG to convert
  --charmap-out, -m <file>      Output charmap binary file (default: charmap.bin)
  --help, -H                    Show this help message

Examples:
  # Convert charset only
  mega-convert --input-tiles charset.png --output-tiles charset.bin --tile-width 8 --tile-height 8

  # Convert with 16x16 input tiles (downsampled to 8x8)
  mega-convert -i charset.png -o charset.bin -w 16 -h 16

  # Convert charset and charmap
  mega-convert -i charset.png -o charset.bin -w 8 -h 8 \\
    --charmap charmap.png --charmap-out charmap.bin
  `);
    process.exit(0);
}

const inputFile = args['input-tiles'];
const outputFile = args['output-tiles'];
const tileWidth = args['tile-width'];
const tileHeight = args['tile-height'];

// Parse additional flags
const charMapInput = args['charmap'];
const charMapOutput = args['charmap-out'];

// Output is always 8x8 for MEGA65
const OUTPUT_WIDTH = 8;
const OUTPUT_HEIGHT = 8;

// Palette: RGB values for each indexed color
const PALETTE = {
    0: { r: 0, g: 0, b: 0 },
    1: { r: 255, g: 255, b: 255 },
    2: { r: 255, g: 0, b: 0 },
    3: { r: 0, g: 214, b: 253 },
    4: { r: 239, g: 4, b: 248 },
    5: { r: 36, g: 255, b: 0 },
    6: { r: 0, g: 2, b: 255 },
    7: { r: 255, g: 255, b: 0 },
    8: { r: 255, g: 181, b: 0 },
    9: { r: 135, g: 96, b: 14 },
    10: { r: 255, g: 135, b: 252 },
    11: { r: 79, g: 79, b: 79 },
    12: { r: 133, g: 133, b: 133 },
    13: { r: 146, g: 255, b: 148 },
    14: { r: 157, g: 157, b: 230 },
    15: { r: 230, g: 230, b: 230 },
};

const FILLED_INDICES = [1, 4];

function downsample(tileData, fromWidth, fromHeight) {
    // Downsample from arbitrary size to 8x8
    const downsampled = Buffer.alloc(OUTPUT_HEIGHT);
    const scaleX = fromWidth / OUTPUT_WIDTH;
    const scaleY = fromHeight / OUTPUT_HEIGHT;

    for (let y = 0; y < OUTPUT_HEIGHT; y++) {
        let byte = 0;
        const srcY = Math.floor(y * scaleY);

        for (let x = 0; x < OUTPUT_WIDTH; x++) {
            const srcX = Math.floor(x * scaleX);
            // Sample bit from source data
            const bit = (tileData[srcY] >> (7 - srcX)) & 1;
            byte |= bit << (7 - x);
        }

        downsampled[y] = byte;
    }

    return downsampled;
}

async function convertCharset() {
    const image = sharp(inputFile);
    const metadata = await image.metadata();
    const buffer = await image.raw().toBuffer();

    const width = metadata.width;
    const height = metadata.height;
    const tilesX = Math.floor(width / tileWidth);
    const tilesY = Math.floor(height / tileHeight);
    const totalTiles = tilesX * tilesY;

    console.log(`Charset: ${width}x${height}`);
    console.log(`Tile size: ${tileWidth}x${tileHeight}`);
    console.log(`Grid: ${tilesX}x${tilesY} = ${totalTiles} tiles`);
    if (tileWidth !== OUTPUT_WIDTH || tileHeight !== OUTPUT_HEIGHT) {
        console.log(
            `Downsampling: ${tileWidth}x${tileHeight} → ${OUTPUT_WIDTH}x${OUTPUT_HEIGHT}`
        );
    }

    const bytesPerPixel = metadata.channels;
    const charset = Buffer.alloc(totalTiles * OUTPUT_HEIGHT);
    let tileIdx = 0;

    // Store charset data for comparison later
    const charsetTiles = [];

    for (let ty = 0; ty < tilesY; ty++) {
        for (let tx = 0; tx < tilesX; tx++) {
            let tileData = Buffer.alloc(tileHeight);

            // Extract raw tile data
            for (let y = 0; y < tileHeight; y++) {
                let byte = 0;
                for (let x = 0; x < tileWidth; x++) {
                    const pixelIdx =
                        ((ty * tileHeight + y) * width +
                            (tx * tileWidth + x)) *
                        bytesPerPixel;
                    const r = buffer[pixelIdx];
                    const g = buffer[pixelIdx + 1];
                    const b = buffer[pixelIdx + 2];

                    let paletteIdx = 0;
                    for (const [idx, color] of Object.entries(PALETTE)) {
                        if (
                            color.r === r &&
                            color.g === g &&
                            color.b === b
                        ) {
                            paletteIdx = parseInt(idx);
                            break;
                        }
                    }

                    if (FILLED_INDICES.includes(paletteIdx)) {
                        byte |= 1 << (7 - x);
                    }
                }
                tileData[y] = byte;
            }

            // Downsample if needed
            if (
                tileWidth !== OUTPUT_WIDTH ||
                tileHeight !== OUTPUT_HEIGHT
            ) {
                tileData = downsample(tileData, tileWidth, tileHeight);
            }

            charsetTiles.push(tileData);
            charset.set(tileData, tileIdx * OUTPUT_HEIGHT);
            tileIdx++;
        }
    }

    fs.writeFileSync(outputFile, charset);
    console.log(`Wrote ${outputFile} (${charset.length} bytes)`);

    // Convert charmap if provided
    if (charMapInput) {
        await convertCharmap(
            charMapInput,
            charMapOutput,
            charsetTiles,
            tileWidth,
            tileHeight
        );
    }
}

async function convertCharmap(
    charMapFile,
    charMapOutput,
    charsetTiles,
    tileWidth,
    tileHeight
) {
    const image = sharp(charMapFile);
    const metadata = await image.metadata();
    const buffer = await image.raw().toBuffer();

    const width = metadata.width;
    const height = metadata.height;
    const tilesX = Math.floor(width / tileWidth);
    const tilesY = Math.floor(height / tileHeight);

    console.log(`\nCharmap: ${width}x${height}`);
    console.log(`Charmap grid: ${tilesX}x${tilesY}`);

    const bytesPerPixel = metadata.channels;
    const charmap = Buffer.alloc(tilesX * tilesY);
    let pos = 0;

    for (let ty = 0; ty < tilesY; ty++) {
        for (let tx = 0; tx < tilesX; tx++) {
            let tileData = Buffer.alloc(tileHeight);

            // Extract raw tile data
            for (let y = 0; y < tileHeight; y++) {
                let byte = 0;
                for (let x = 0; x < tileWidth; x++) {
                    const pixelIdx =
                        ((ty * tileHeight + y) * width +
                            (tx * tileWidth + x)) *
                        bytesPerPixel;
                    const r = buffer[pixelIdx];
                    const g = buffer[pixelIdx + 1];
                    const b = buffer[pixelIdx + 2];

                    let paletteIdx = 0;
                    for (const [idx, color] of Object.entries(PALETTE)) {
                        if (
                            color.r === r &&
                            color.g === g &&
                            color.b === b
                        ) {
                            paletteIdx = parseInt(idx);
                            break;
                        }
                    }

                    if (FILLED_INDICES.includes(paletteIdx)) {
                        byte |= 1 << (7 - x);
                    }
                }
                tileData[y] = byte;
            }

            // Downsample if needed
            if (
                tileWidth !== OUTPUT_WIDTH ||
                tileHeight !== OUTPUT_HEIGHT
            ) {
                tileData = downsample(tileData, tileWidth, tileHeight);
            }

            // Find matching charset index
            let charCode = 0;
            for (let i = 0; i < charsetTiles.length; i++) {
                if (tilesEqual(tileData, charsetTiles[i])) {
                    charCode = i;
                    break;
                }
            }

            charmap[pos++] = charCode;
        }
    }

    fs.writeFileSync(charMapOutput, charmap);
    console.log(`Wrote ${charMapOutput} (${charmap.length} bytes)`);
}

function tilesEqual(tile1, tile2) {
    for (let i = 0; i < tile1.length; i++) {
        if (tile1[i] !== tile2[i]) return false;
    }
    return true;
}

convertCharset().catch(console.error);