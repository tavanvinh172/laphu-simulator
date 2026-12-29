const align = length => (length + 3) & ~3;

// Reconstruction tiles keep the part metadata next to its vertices, in one gzip response.
export function encodeReconstructionTile(parts, vertices) {
  const meta = new TextEncoder().encode(JSON.stringify(parts));
  const offset = align(4 + meta.length);
  const bytes = new Uint8Array(offset + vertices.byteLength);
  new DataView(bytes.buffer).setUint32(0, meta.length, true);
  bytes.set(meta, 4);
  bytes.set(new Uint8Array(vertices.buffer, vertices.byteOffset, vertices.byteLength), offset);
  return bytes;
}

export function decodeReconstructionTile(buffer) {
  if (buffer.byteLength < 8) throw Error('Incomplete reconstruction tile');
  const length = new DataView(buffer).getUint32(0, true), offset = align(4 + length);
  if (!length || offset > buffer.byteLength || (buffer.byteLength - offset) % 20) throw Error('Invalid reconstruction tile length');
  const parts = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
  const array = new Float32Array(buffer, offset);
  if (!Array.isArray(parts) || parts.some(p => !Number.isInteger(p.start) || !Number.isInteger(p.count) ||
      p.start < 0 || p.count < 0 || p.start + p.count > array.length / 5)) throw Error('Invalid reconstruction part range');
  return {parts, array};
}
