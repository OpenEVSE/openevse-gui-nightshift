// src/lib/config/firmware.js
// GitHub firmware-release helpers for the Firmware page.
import { compareVersion } from '../utils.js'

const RELEASES_URL =
  'https://api.github.com/repos/OpenEVSE/openevse_esp32_firmware/releases'

/** Fetch the GitHub releases. Returns [] on any failure (never throws). */
export async function fetchReleases() {
  try {
    const res = await fetch(RELEASES_URL)
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

/** Split releases into the stable / pre-release / daily channels. */
export function classifyReleases(releases) {
  const list = Array.isArray(releases) ? releases : []
  return {
    release: list.find((r) => r && r.prerelease === false) ?? null,
    prerelease:
      list.find(
        (r) => r && r.prerelease === true && /^v\d+\.\d+/.test(r.tag_name ?? ''),
      ) ?? null,
    daily: list.find((r) => r && r.tag_name === 'latest') ?? null,
  }
}

/**
 * The release asset named exactly `${buildenv}.bin`. A prefix match would also
 * pick e.g. `openevse_wifi_v1_16mb.bin` for `openevse_wifi_v1`, and flashing a
 * 16MB-layout image onto a 4MB board can brick it.
 */
export function findAsset(release, buildenv) {
  if (!release || !Array.isArray(release.assets) || !buildenv) return null
  const name = `${buildenv}.bin`
  return release.assets.find((a) => a && a.name === name) ?? null
}

// What a browser or file manager appends to a copy's name.
const COPY_SUFFIX = /(\s*\(\d+\)|\s+-\s+copy|\s+copy|\s+\d+)$/i

/**
 * The build name a firmware file's name claims, e.g. `openevse_wifi_v1` for
 * `openevse_wifi_v1.bin`. CI names each image after its build environment, so
 * the name is the only marker a manually chosen file carries. Strips any
 * folder path and the suffix a browser or file manager adds to a copy
 * (`openevse_wifi_v1 (1).bin`, `openevse_wifi_v1 - Copy.bin`,
 * `openevse_wifi_v1 copy.bin`). Returns '' when there is no name.
 */
export function buildFromFilename(filename) {
  if (!filename) return ''
  const base = String(filename).split(/[\\/]/).pop() ?? ''
  let build = base.replace(/\.bin$/i, '')
  // Build names hold no spaces, so a spaced suffix is never part of one.
  // Suffixes stack ("name - Copy (2)", "name copy 2"): strip until none is left.
  let prev
  do {
    prev = build
    build = build.replace(COPY_SUFFIX, '')
  } while (build !== prev)
  return build.trim()
}

/**
 * Files that ship alongside the app image (in a CI artifact, or a build
 * folder) but are not firmware: they are flashed with esptool at fixed
 * offsets, never through /update.
 */
// A release names them per flash layout (`bootloader_16mb.bin`,
// `partitions_v1_16mb.bin`) and adds a `blank_1MB.bin` filler.
const SUPPORT_FILE = /^(bootloader|partitions|ota_data_initial|boot_app0|blank)(_.*)?$/i

/**
 * Compare a manually chosen firmware file against the running build.
 *   'support'  — a bootloader/partition-table/OTA-data file, never firmware
 *   'match'    — the file is named for this device's buildenv
 *   'mismatch' — it is named for something else (another board, or the
 *                generic `firmware.bin` of a local build)
 *   'unknown'  — nothing to compare: no file, or the device did not report
 *                its buildenv
 */
export function checkFirmwareFile(filename, buildenv) {
  if (!filename) return 'unknown'
  const build = buildFromFilename(filename)
  if (SUPPORT_FILE.test(build)) return 'support'
  if (!buildenv) return 'unknown'
  return build === buildenv ? 'match' : 'mismatch'
}

/** True only when `latestName` is a strictly newer parseable version. */
export function updateAvailable(latestName, installedVersion) {
  if (!latestName || !installedVersion) return false
  try {
    return compareVersion(latestName, installedVersion) === 1
  } catch {
    return false
  }
}

/** True only when both are parseable versions and compare equal. */
export function sameVersion(a, b) {
  if (!a || !b) return false
  try {
    return compareVersion(a, b) === 0
  } catch {
    return false
  }
}
