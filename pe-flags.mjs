// Prints the PE header fields that a build setting can change, for each file
// given; with two or more files, also the fields in which they differ from the
// first.
//
//   node pe-flags.mjs <file> [<file>...]

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CHARACTERISTICS = {
  0x0001: "RELOCS_STRIPPED",
  0x0002: "EXECUTABLE_IMAGE",
  0x0004: "LINE_NUMS_STRIPPED",
  0x0008: "LOCAL_SYMS_STRIPPED",
  0x0020: "LARGE_ADDRESS_AWARE",
  0x0100: "32BIT_MACHINE",
  0x0200: "DEBUG_STRIPPED",
  0x2000: "DLL",
};
const DLL_CHARACTERISTICS = {
  0x0020: "HIGH_ENTROPY_VA",
  0x0040: "DYNAMIC_BASE",
  0x0080: "FORCE_INTEGRITY",
  0x0100: "NX_COMPAT",
  0x0200: "NO_ISOLATION",
  0x0400: "NO_SEH",
  0x0800: "NO_BIND",
  0x1000: "APPCONTAINER",
  0x2000: "WDM_DRIVER",
  0x4000: "GUARD_CF",
  0x8000: "TERMINAL_SERVER_AWARE",
};
const SUBSYSTEMS = { 2: "WINDOWS_GUI", 3: "WINDOWS_CUI" };
const MACHINES = { 0x14c: "I386", 0x8664: "AMD64", 0xaa64: "ARM64" };

const flags = (v, names) =>
  Object.entries(names)
    .filter(([bit]) => v & Number(bit))
    .map(([, n]) => n)
    .join(" ") || "-";

export function peFields(file) {
  const b = readFileSync(file);
  if (b.readUInt16LE(0) !== 0x5a4d) throw new Error(`${file}: no MZ header`);
  const pe = b.readUInt32LE(0x3c);
  if (b.readUInt32LE(pe) !== 0x4550) throw new Error(`${file}: no PE signature`);
  const fh = pe + 4;
  const oh = fh + 20;
  const magic = b.readUInt16LE(oh);
  const plus = magic === 0x20b;
  const u = (off) => (plus ? Number(b.readBigUInt64LE(oh + off)) : b.readUInt32LE(oh + off));
  const machine = b.readUInt16LE(fh);
  const characteristics = b.readUInt16LE(fh + 18);
  const dllCharacteristics = b.readUInt16LE(oh + 70);
  const subsystem = b.readUInt16LE(oh + 68);
  return {
    size: b.length,
    machine: MACHINES[machine] ?? `0x${machine.toString(16)}`,
    format: plus ? "PE32+" : "PE32",
    characteristics: `0x${characteristics.toString(16).padStart(4, "0")} ${flags(characteristics, CHARACTERISTICS)}`,
    dllCharacteristics: `0x${dllCharacteristics.toString(16).padStart(4, "0")} ${flags(dllCharacteristics, DLL_CHARACTERISTICS)}`,
    subsystem: SUBSYSTEMS[subsystem] ?? String(subsystem),
    subsystemVersion: `${b.readUInt16LE(oh + 48)}.${b.readUInt16LE(oh + 50)}`,
    osVersion: `${b.readUInt16LE(oh + 40)}.${b.readUInt16LE(oh + 42)}`,
    imageBase: `0x${(plus ? b.readBigUInt64LE(oh + 24) : BigInt(b.readUInt32LE(oh + 28))).toString(16)}`,
    stack: `${u(plus ? 72 : 72)}/${u(plus ? 80 : 76)}`,
    heap: `${u(plus ? 88 : 80)}/${u(plus ? 96 : 84)}`,
  };
}

// The PE checksum (imagehlp's CheckSumMappedFile): the file's 16-bit words
// summed with end-around carry, the checksum field itself left out, plus the
// file's length.
export function peChecksum(b) {
  const at = b.readUInt32LE(0x3c) + 24 + 64;
  let sum = 0;
  for (let i = 0; i < b.length; i += 2) {
    if (i === at || i === at + 2) continue;
    sum += i + 1 < b.length ? b.readUInt16LE(i) : b[i];
    sum = (sum & 0xffff) + (sum >>> 16);
  }
  return (((sum & 0xffff) + (sum >>> 16)) + b.length) >>> 0;
}

// Sets bits in a file's DllCharacteristics, and its checksum again when it
// has one.
export function setDllCharacteristics(file, bits) {
  const b = readFileSync(file);
  const oh = b.readUInt32LE(0x3c) + 24;
  b.writeUInt16LE(b.readUInt16LE(oh + 70) | bits, oh + 70);
  if (b.readUInt32LE(oh + 64)) b.writeUInt32LE(peChecksum(b), oh + 64);
  writeFileSync(file, b);
}

if (path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const all = process.argv.slice(2).map((f) => ({ f, v: peFields(f) }));
  for (const { f, v } of all) {
    console.log(path.basename(f));
    for (const [k, x] of Object.entries(v)) console.log(`  ${k.padEnd(18)} ${x}`);
  }
  if (all.length > 1) {
    const [first, ...rest] = all;
    for (const { f, v } of rest) {
      const diff = Object.keys(v).filter((k) => k !== "size" && v[k] !== first.v[k]);
      console.log(
        `${path.basename(f)} vs ${path.basename(first.f)}: ${diff.length ? diff.map((k) => `${k} (${v[k]} | ${first.v[k]})`).join("; ") : "same"}`,
      );
    }
  }
}
