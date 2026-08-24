import fs from "node:fs";
import { spawnSync } from "node:child_process";

const [, , inputPath, outputPath, maxSizeArg = "512", ffmpegPath = "ffmpeg"] = process.argv;
const maxSize = Number(maxSizeArg);
if (!inputPath || !outputPath || !Number.isFinite(maxSize)) {
  throw new Error("Usage: node resize-glb-textures.mjs input.glb output.glb [maxSize] [ffmpeg]");
}

const source = fs.readFileSync(inputPath);
const jsonLength = source.readUInt32LE(12);
const json = JSON.parse(source.subarray(20, 20 + jsonLength).toString("utf8").trim());
const binStart = 20 + jsonLength + 8;
const binLength = source.readUInt32LE(20 + jsonLength);
const bin = source.subarray(binStart, binStart + binLength);
const imageViews = new Map((json.images ?? []).map((image) => [image.bufferView, image]));
const replacements = new Map();

for (const [viewIndex, image] of imageViews) {
  const view = json.bufferViews[viewIndex];
  if (!view) continue;
  const start = view.byteOffset ?? 0;
  const bytes = bin.subarray(start, start + view.byteLength);
  const result = spawnSync(ffmpegPath, [
    "-hide_banner", "-loglevel", "error",
    "-f", "image2pipe", "-i", "pipe:0",
    "-vf", `scale=${maxSize}:${maxSize}:force_original_aspect_ratio=decrease`,
    "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "pipe:1",
  ], { input: bytes, maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0 || !result.stdout?.length) {
    throw new Error(`Unable to resize image ${image.name ?? viewIndex}: ${result.stderr?.toString()}`);
  }
  replacements.set(viewIndex, result.stdout);
  image.mimeType = "image/png";
}

const orderedViews = (json.bufferViews ?? [])
  .map((view, index) => ({ view, index, start: view.byteOffset ?? 0 }))
  .sort((a, b) => a.start - b.start);
const chunks = [];
let offset = 0;
for (const { view, index, start } of orderedViews) {
  while (offset % 4) {
    chunks.push(Buffer.from([0]));
    offset += 1;
  }
  const replacement = replacements.get(index);
  const bytes = replacement ?? bin.subarray(start, start + view.byteLength);
  view.byteOffset = offset;
  view.byteLength = bytes.length;
  chunks.push(bytes);
  offset += bytes.length;
}
while (offset % 4) {
  chunks.push(Buffer.from([0]));
  offset += 1;
}
const newBin = Buffer.concat(chunks);
json.buffers[0].byteLength = newBin.length;
const jsonBytes = Buffer.from(JSON.stringify(json));
const paddedJsonLength = Math.ceil(jsonBytes.length / 4) * 4;
const paddedJson = Buffer.concat([jsonBytes, Buffer.alloc(paddedJsonLength - jsonBytes.length, 0x20)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + paddedJson.length + 8 + newBin.length, 8);
const jsonChunkHeader = Buffer.alloc(8);
jsonChunkHeader.writeUInt32LE(paddedJson.length, 0);
jsonChunkHeader.writeUInt32LE(0x4e4f534a, 4);
const binChunkHeader = Buffer.alloc(8);
binChunkHeader.writeUInt32LE(newBin.length, 0);
binChunkHeader.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(outputPath, Buffer.concat([header, jsonChunkHeader, paddedJson, binChunkHeader, newBin]));
