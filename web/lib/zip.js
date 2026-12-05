/**
 * Minimal ZIP writer for the wrapped deck: stored (uncompressed) entries only.
 *
 * PNGs and the PDF are already compressed, so deflating them again would cost
 * time for no gain — and a stored archive needs neither zlib nor a dependency.
 * `createZip` is pure and returns a Buffer, which keeps it testable under
 * `node --test`.
 */

const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const VERSION = 20; // 2.0: stored entries, no ZIP64
const STORE = 0;
const UTF8_FLAG = 0x0800;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

/** CRC-32 of the given bytes (the checksum every ZIP entry carries). */
export function crc32(bytes) {
  const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  let crc = 0xffffffff;
  for (let index = 0; index < data.length; index += 1) {
    crc = CRC_TABLE[(crc ^ data[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const value = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = Math.min(Math.max(value.getFullYear(), 1980), 2107);
  return {
    time:
      ((value.getHours() & 0x1f) << 11) |
      ((value.getMinutes() & 0x3f) << 5) |
      ((value.getSeconds() >> 1) & 0x1f),
    date: ((year - 1980) << 9) | ((value.getMonth() + 1) << 5) | value.getDate(),
  };
}

function needsUtf8Flag(name) {
  return /[^\x20-\x7e]/.test(name);
}

/**
 * Builds a ZIP archive from `[{ name, data }]`.
 *
 * @param {{name: string, data: Buffer|Uint8Array|string}[]} entries
 * @param {{now?: Date}} options timestamp written into every entry
 * @returns {Buffer}
 */
export function createZip(entries = [], { now = new Date() } = {}) {
  const stamp = dosDateTime(now);
  const files = entries.map((entry) => {
    const name = String(entry?.name || '')
      .replace(/\\/g, '/')
      .replace(/\/{2,}/g, '/')
      .replace(/^\/+/, '');
    if (!name) throw new Error('A ZIP entry needs a name.');
    if (name.includes('..')) throw new Error(`Unsafe ZIP entry name: ${name}`);
    const data = Buffer.isBuffer(entry?.data)
      ? entry.data
      : Buffer.from(entry?.data ?? []);
    return { name, nameBytes: Buffer.from(name, 'utf8'), data, crc: crc32(data) };
  });

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const flags = needsUtf8Flag(file.name) ? UTF8_FLAG : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIGNATURE, 0);
    local.writeUInt16LE(VERSION, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(STORE, 8);
    local.writeUInt16LE(stamp.time, 10);
    local.writeUInt16LE(stamp.date, 12);
    local.writeUInt32LE(file.crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(file.nameBytes.length, 26);
    local.writeUInt16LE(0, 28); // extra field length

    localParts.push(local, file.nameBytes, file.data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_SIGNATURE, 0);
    central.writeUInt16LE(VERSION, 4); // version made by
    central.writeUInt16LE(VERSION, 6); // version needed
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(STORE, 10);
    central.writeUInt16LE(stamp.time, 12);
    central.writeUInt16LE(stamp.date, 14);
    central.writeUInt32LE(file.crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(file.nameBytes.length, 28);
    central.writeUInt16LE(0, 30); // extra field length
    central.writeUInt16LE(0, 32); // comment length
    central.writeUInt16LE(0, 34); // disk number
    central.writeUInt16LE(0, 36); // internal attributes
    central.writeUInt32LE(0, 38); // external attributes
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, file.nameBytes);

    offset += local.length + file.nameBytes.length + file.data.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END_SIGNATURE, 0);
  end.writeUInt16LE(0, 4); // this disk
  end.writeUInt16LE(0, 6); // disk with the central directory
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, ...centralParts, end]);
}
