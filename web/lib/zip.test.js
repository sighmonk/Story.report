import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createZip, crc32 } from './zip.js';

const NOW = new Date(2026, 11, 5, 12, 34, 56);

function readUInt16(buffer, offset) {
  return buffer.readUInt16LE(offset);
}

function readUInt32(buffer, offset) {
  return buffer.readUInt32LE(offset);
}

describe('crc32', () => {
  it('matches the reference checksum', () => {
    assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
    assert.equal(crc32(Buffer.alloc(0)), 0);
  });
});

describe('createZip', () => {
  it('writes an empty archive with just the end record', () => {
    const zip = createZip([], { now: NOW });
    assert.equal(zip.length, 22);
    assert.equal(readUInt32(zip, 0), 0x06054b50);
    assert.equal(readUInt16(zip, 8), 0);
    assert.equal(readUInt16(zip, 10), 0);
  });

  it('stores entries with a matching local header and CRC', () => {
    const payload = Buffer.from('slide bytes');
    const zip = createZip([{ name: 'slide-1.png', data: payload }], { now: NOW });

    assert.equal(readUInt32(zip, 0), 0x04034b50);
    assert.equal(readUInt16(zip, 8), 0, 'stored, not deflated');
    assert.equal(readUInt32(zip, 14), crc32(payload));
    assert.equal(readUInt32(zip, 18), payload.length);
    assert.equal(readUInt32(zip, 22), payload.length);
    assert.equal(readUInt16(zip, 26), 'slide-1.png'.length);
    const dataStart = 30 + 'slide-1.png'.length;
    assert.equal(zip.subarray(dataStart, dataStart + payload.length).toString(), 'slide bytes');
  });

  it('writes one central record per entry and points at the local headers', () => {
    const zip = createZip(
      [
        { name: 'report.pdf', data: 'pdf' },
        { name: 'slide-1.png', data: 'png' },
      ],
      { now: NOW }
    );

    const endOffset = zip.length - 22;
    assert.equal(readUInt32(zip, endOffset), 0x06054b50);
    assert.equal(readUInt16(zip, endOffset + 8), 2);
    assert.equal(readUInt16(zip, endOffset + 10), 2);

    const centralOffset = readUInt32(zip, endOffset + 16);
    const centralSize = readUInt32(zip, endOffset + 12);
    assert.equal(centralOffset + centralSize, endOffset);

    assert.equal(readUInt32(zip, centralOffset), 0x02014b50);
    const firstNameLength = readUInt16(zip, centralOffset + 28);
    const firstLocalOffset = readUInt32(zip, centralOffset + 42);
    assert.equal(zip.subarray(centralOffset + 46, centralOffset + 46 + firstNameLength).toString(), 'report.pdf');
    assert.equal(readUInt32(zip, firstLocalOffset), 0x04034b50);
  });

  it('marks a non-ASCII name as UTF-8', () => {
    const zip = createZip([{ name: 'artysta-żółć.png', data: 'x' }], { now: NOW });
    assert.equal(readUInt16(zip, 6) & 0x0800, 0x0800);
  });

  it('normalises separators and rejects unsafe or empty names', () => {
    const zip = createZip([{ name: '\\\\assets\\\\a.png', data: 'x' }], { now: NOW });
    const nameLength = readUInt16(zip, 26);
    assert.equal(zip.subarray(30, 30 + nameLength).toString(), 'assets/a.png');
    assert.throws(() => createZip([{ name: '', data: 'x' }]), /needs a name/);
    assert.throws(() => createZip([{ name: '../escape.png', data: 'x' }]), /Unsafe/);
  });
});
