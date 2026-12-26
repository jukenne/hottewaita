// 最小限の WebSocket（Node.js 標準機能だけ）。セキュリティ対策設計書 S-12
// 受けつけるのは「マスク付き・分割なし・圧縮なし」のテキスト／close／ping／pong だけ。それ以外は切断する。
'use strict';
const crypto = require('crypto');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function acceptKey(key) {
  return crypto.createHash('sha1').update(key + GUID).digest('base64');
}

// 受信用の解析器。push(chunk) → { frames:[{op,data}] } か { error }
function createParser(maxPayload) {
  let buf = Buffer.alloc(0);
  return function push(chunk) {
    buf = Buffer.concat([buf, chunk]);
    const frames = [];
    for (;;) {
      if (buf.length < 2) break;
      const b0 = buf[0], b1 = buf[1];
      const fin = (b0 & 0x80) !== 0, rsv = b0 & 0x70, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f, off = 2;
      if (rsv || !fin || !masked) return { error: 'bad frame' };
      if (op !== 1 && op !== 8 && op !== 9 && op !== 10) return { error: 'unsupported opcode' };
      if (len === 127) return { error: 'too big' };
      if (len === 126) {
        if (buf.length < 4) break;
        len = buf.readUInt16BE(2); off = 4;
      }
      if (op >= 8 && len > 125) return { error: 'bad control frame' };
      if (len > maxPayload) return { error: 'too big' };
      if (buf.length < off + 4 + len) break;
      const mask = buf.subarray(off, off + 4);
      const data = Buffer.alloc(len);
      for (let i = 0; i < len; i++) data[i] = buf[off + 4 + i] ^ mask[i & 3];
      buf = buf.subarray(off + 4 + len);
      frames.push({ op, data });
    }
    return { frames };
  };
}

// 送信用のフレーム（サーバーからはマスクなし）
function encode(op, data) {
  const n = data.length;
  let head;
  if (n < 126) head = Buffer.from([0x80 | op, n]);
  else if (n < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(n, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 127; head.writeUInt32BE(0, 2); head.writeUInt32BE(n, 6); }   // ステージのファイルを配るときの長いメッセージ
  return Buffer.concat([head, data]);
}

function encodeText(str) { return encode(1, Buffer.from(str, 'utf8')); }
function encodeClose(code) { const b = Buffer.alloc(2); b.writeUInt16BE(code, 0); return encode(8, b); }

module.exports = { acceptKey, createParser, encode, encodeText, encodeClose };
