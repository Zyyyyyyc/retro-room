"""Resize embedded PNG/JPEG textures without decoding Meshopt geometry."""

import io
import json
import struct
import sys

from PIL import Image


def padded(data: bytes, fill: bytes = b"\x00") -> bytes:
    return data + fill * ((4 - len(data) % 4) % 4)


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit("Usage: optimize-glb-textures.py INPUT.glb OUTPUT.glb MAX_TEXTURE_SIZE")

    input_path, output_path, max_size = sys.argv[1], sys.argv[2], int(sys.argv[3])
    source = open(input_path, "rb").read()
    if source[:4] != b"glTF":
        raise ValueError("Input must be a GLB file")

    json_length = struct.unpack_from("<I", source, 12)[0]
    json_start = 20
    document = json.loads(source[json_start:json_start + json_length].decode("utf-8").rstrip(" "))
    bin_start = json_start + json_length + 8
    binary = source[bin_start:]
    views = document["bufferViews"]
    image_view_indexes = {image["bufferView"] for image in document.get("images", []) if "bufferView" in image}

    replacements: dict[int, bytes] = {}
    for view_index in image_view_indexes:
        view = views[view_index]
        start = view.get("byteOffset", 0)
        image_data = binary[start:start + view["byteLength"]]
        with Image.open(io.BytesIO(image_data)) as image:
            image.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
            output = io.BytesIO()
            image.save(output, format="PNG", optimize=True, compress_level=9)
            replacements[view_index] = output.getvalue()

    # Meshopt buffer views store their compressed data at extension.byteOffset;
    # their regular byte offsets describe the decoded virtual buffer layout.
    spans = []
    for index, view in enumerate(views):
        extension = view.get("extensions", {}).get("EXT_meshopt_compression")
        if extension:
            spans.append((extension["byteOffset"], index, extension["byteLength"], True))
        else:
            spans.append((view.get("byteOffset", 0), index, view["byteLength"], False))

    rebuilt = bytearray()
    for source_offset, index, source_length, is_meshopt in sorted(spans):
        while len(rebuilt) % 4:
            rebuilt.append(0)
        target_offset = len(rebuilt)
        payload = replacements.get(index, binary[source_offset:source_offset + source_length])
        rebuilt.extend(payload)
        view = views[index]
        if is_meshopt:
            view["extensions"]["EXT_meshopt_compression"]["byteOffset"] = target_offset
        else:
            view["byteOffset"] = target_offset
            view["byteLength"] = len(payload)

    rebuilt = bytearray(padded(bytes(rebuilt)))
    document["buffers"][0]["byteLength"] = len(rebuilt)
    json_chunk = padded(json.dumps(document, separators=(",", ":")).encode("utf-8"), b" ")
    total_length = 12 + 8 + len(json_chunk) + 8 + len(rebuilt)
    header = struct.pack("<III", 0x46546C67, 2, total_length)
    output = header + struct.pack("<II", len(json_chunk), 0x4E4F534A) + json_chunk
    output += struct.pack("<II", len(rebuilt), 0x004E4942) + rebuilt
    open(output_path, "wb").write(output)


if __name__ == "__main__":
    main()
