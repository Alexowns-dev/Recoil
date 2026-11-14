/**
 * A minimal WebM file writer for encoded video chunks (dev only, `npm run thumbs`): one video
 * track, a cluster per key frame, cues so players can seek. WebCodecs encodes the frames; this
 * only packs them (Matroska/EBML: every element is an ID, a size and its content).
 */

export interface WebmFrame {
  /** ms from the start. */
  time: number;
  key: boolean;
  data: Uint8Array;
}

export interface WebmTrack {
  /** Matroska codec id, e.g. `V_VP9`. */
  codec: string;
  width: number;
  height: number;
}

type Part = Uint8Array;

const concat = (parts: readonly Part[]): Part => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** An element size as an 8-byte EBML number (fixed length keeps offsets simple). */
export function ebmlSize(n: number): Part {
  const out = new Uint8Array(8);
  out[0] = 0x01;
  let v = n;
  for (let i = 7; i >= 1; i--) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  return out;
}

const idBytes = (id: number): Part => {
  const out: number[] = [];
  for (let v = id; v > 0; v = Math.floor(v / 256)) out.unshift(v % 256);
  return Uint8Array.from(out);
};

export const element = (id: number, ...content: Part[]): Part => {
  const body = concat(content);
  return concat([idBytes(id), ebmlSize(body.length), body]);
};

const uint = (id: number, value: number): Part => {
  const out: number[] = [];
  for (let v = value; out.length === 0 || v > 0; v = Math.floor(v / 256)) out.unshift(v % 256);
  return element(id, Uint8Array.from(out));
};

/** An unsigned number in exactly 8 bytes (no size marker). */
const fixed8 = (n: number): Part => {
  const out = ebmlSize(n);
  out[0] = 0;
  return out;
};

const text = (id: number, value: string): Part => element(id, new TextEncoder().encode(value));

const float = (id: number, value: number): Part => {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setFloat64(0, value);
  return element(id, out);
};

/** One SimpleBlock of track 1 at `offset` ms from its cluster's time. */
const block = (frame: WebmFrame, offset: number): Part => {
  const head = new Uint8Array(4);
  head[0] = 0x81;
  new DataView(head.buffer).setInt16(1, offset);
  head[3] = frame.key ? 0x80 : 0;
  return element(0xa3, head, frame.data);
};

/** The whole file: header, track, cues and clusters. The first frame must be a key frame. */
export function writeWebm(track: WebmTrack, frames: readonly WebmFrame[], duration: number): Part {
  const header = element(
    0x1a45dfa3,
    uint(0x4286, 1),
    uint(0x42f7, 1),
    uint(0x42f2, 4),
    uint(0x42f3, 8),
    text(0x4282, 'webm'),
    uint(0x4287, 4),
    uint(0x4285, 2),
  );
  const info = element(
    0x1549a966,
    uint(0x2ad7b1, 1_000_000),
    text(0x4d80, 'recoil'),
    text(0x5741, 'recoil'),
    float(0x4489, duration),
  );
  const tracks = element(
    0x1654ae6b,
    element(
      0xae,
      uint(0xd7, 1),
      uint(0x73c5, 1),
      uint(0x83, 1),
      text(0x86, track.codec),
      element(0xe0, uint(0xb0, track.width), uint(0xba, track.height)),
    ),
  );
  const clusters: { time: number; bytes: Part }[] = [];
  let open: { time: number; blocks: Part[] } | null = null;
  const close = (): void => {
    if (open)
      clusters.push({
        time: open.time,
        bytes: element(0x1f43b675, uint(0xe7, open.time), ...open.blocks),
      });
  };
  for (const f of frames) {
    const time = Math.round(f.time);
    if (f.key || !open || time - open.time > 30_000) {
      close();
      open = { time, blocks: [] };
    }
    open.blocks.push(block(f, time - open.time));
  }
  close();
  // Cues point at clusters relative to the segment's content; their own size comes first, so
  // the positions are known once the cue sizes are (fixed-width numbers keep them stable).
  const cue = (time: number, pos: number): Part =>
    element(0xbb, uint(0xb3, time), element(0xb7, uint(0xf7, 1), element(0xf1, fixed8(pos))));
  const cueLength = element(0x1c53bb6b, ...clusters.map((c) => cue(c.time, 0))).length;
  let pos = info.length + tracks.length + cueLength;
  const points: Part[] = [];
  for (const c of clusters) {
    points.push(cue(c.time, pos));
    pos += c.bytes.length;
  }
  const cues = element(0x1c53bb6b, ...points);
  const segment = element(0x18538067, info, tracks, cues, ...clusters.map((c) => c.bytes));
  return concat([header, segment]);
}
