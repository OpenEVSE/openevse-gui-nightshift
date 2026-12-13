// src/lib/config/__tests__/firmware.test.js
import { describe, it, expect } from 'vitest'
import {
  classifyReleases, findAsset, updateAvailable, buildFromFilename, checkFirmwareFile,
} from '../firmware.js'

const RELEASES = [
  { tag_name: 'v5.1.2', name: 'v5.1.2', prerelease: false, assets: [
    { name: 'esp32-gw.bin', browser_download_url: 'u1' },
  ] },
  { tag_name: 'v5.2.0-rc1', name: 'v5.2.0-rc1', prerelease: true, assets: [] },
  { tag_name: 'latest', name: 'dev', prerelease: true, assets: [] },
]

describe('classifyReleases', () => {
  it('picks the stable, pre-release and daily entries', () => {
    const c = classifyReleases(RELEASES)
    expect(c.release.tag_name).toBe('v5.1.2')
    expect(c.prerelease.tag_name).toBe('v5.2.0-rc1')
    expect(c.daily.tag_name).toBe('latest')
  })
  it('returns nulls for an empty or non-array input', () => {
    expect(classifyReleases([])).toEqual({ release: null, prerelease: null, daily: null })
    expect(classifyReleases(undefined)).toEqual({ release: null, prerelease: null, daily: null })
  })
})

describe('findAsset', () => {
  it('matches an asset by buildenv prefix and .bin suffix', () => {
    expect(findAsset(RELEASES[0], 'esp32-gw').name).toBe('esp32-gw.bin')
  })
  it('never picks a 16MB image for the 4MB build, in either asset order', () => {
    const small = { name: 'openevse_wifi_v1.bin' }
    const big = { name: 'openevse_wifi_v1_16mb.bin' }
    for (const assets of [[small, big], [big, small]]) {
      const release = { assets }
      expect(findAsset(release, 'openevse_wifi_v1')).toBe(small)
      expect(findAsset(release, 'openevse_wifi_v1_16mb')).toBe(big)
    }
    expect(findAsset({ assets: [big] }, 'openevse_wifi_v1')).toBe(null)
  })
  it('returns null when nothing matches', () => {
    expect(findAsset(RELEASES[0], 'other-board')).toBe(null)
    expect(findAsset(RELEASES[1], 'esp32-gw')).toBe(null)
    expect(findAsset(null, 'esp32-gw')).toBe(null)
  })
})

describe('updateAvailable', () => {
  it('is true only when the latest is strictly newer', () => {
    expect(updateAvailable('v5.2.0', 'v5.1.2')).toBe(true)
    expect(updateAvailable('v5.1.2', 'v5.1.2')).toBe(false)
    expect(updateAvailable('v5.0.0', 'v5.1.2')).toBe(false)
  })
  it('is false for an unparseable installed version', () => {
    expect(updateAvailable('v5.2.0', 'local__abc_modified')).toBe(false)
    expect(updateAvailable('', 'v5.1.2')).toBe(false)
  })
})

describe('buildFromFilename', () => {
  it('strips the .bin extension', () => {
    expect(buildFromFilename('openevse_wifi_v1.bin')).toBe('openevse_wifi_v1')
    expect(buildFromFilename('openevse_wifi_v1.BIN')).toBe('openevse_wifi_v1')
  })
  it('strips a folder path', () => {
    expect(buildFromFilename('C:\\fakepath\\openevse_wifi_v1.bin')).toBe('openevse_wifi_v1')
    expect(buildFromFilename('dl/openevse_wifi_v1.bin')).toBe('openevse_wifi_v1')
  })
  it("strips a browser's repeat-download suffix", () => {
    expect(buildFromFilename('openevse_wifi_v1 (1).bin')).toBe('openevse_wifi_v1')
    expect(buildFromFilename('openevse_wifi_v1(12).bin')).toBe('openevse_wifi_v1')
  })
  it("strips a file manager's copy suffix", () => {
    for (const name of ['openevse_wifi_v1 - Copy.bin', 'openevse_wifi_v1 - Copy (2).bin',
      'openevse_wifi_v1 copy.bin', 'openevse_wifi_v1 copy 2.bin', 'openevse_wifi_v1 2.bin']) {
      expect(buildFromFilename(name)).toBe('openevse_wifi_v1')
    }
  })
  it('keeps a build name that only ends like a copy suffix', () => {
    expect(buildFromFilename('openevse_wifi_v1_copy.bin')).toBe('openevse_wifi_v1_copy')
    expect(buildFromFilename('openevse_wifi_tft_v1.bin')).toBe('openevse_wifi_tft_v1')
  })
  it('returns empty for no name', () => {
    expect(buildFromFilename('')).toBe('')
    expect(buildFromFilename(undefined)).toBe('')
  })
})

describe('checkFirmwareFile', () => {
  it('matches a file named for the running build', () => {
    expect(checkFirmwareFile('openevse_wifi_v1.bin', 'openevse_wifi_v1')).toBe('match')
    expect(checkFirmwareFile('openevse_wifi_v1 (2).bin', 'openevse_wifi_v1')).toBe('match')
  })
  it('flags a build whose name only starts with the running one', () => {
    // 16MB image on a 4MB board: a prefix match would let this through.
    expect(checkFirmwareFile('openevse_wifi_v1_16mb.bin', 'openevse_wifi_v1')).toBe('mismatch')
  })
  it('flags a different board and the generic firmware.bin', () => {
    expect(checkFirmwareFile('openevse_wifi_tft_v1.bin', 'openevse_wifi_v1')).toBe('mismatch')
    expect(checkFirmwareFile('firmware.bin', 'openevse_wifi_v1')).toBe('mismatch')
  })
  it('recognises the support files that are never firmware', () => {
    for (const name of ['bootloader.bin', 'partitions.bin', 'ota_data_initial.bin',
      'boot_app0.bin', 'Partitions (1).bin', 'C:\\fakepath\\bootloader.bin']) {
      expect(checkFirmwareFile(name, 'openevse_wifi_v1')).toBe('support')
    }
    // A release names them per flash layout: bootloader_16mb.bin and so on.
    for (const name of ['bootloader_16mb.bin', 'partitions_v1_16mb.bin',
      'bootloader_s3_lcd.bin', 'partitions_4mb.bin', 'blank_1MB.bin']) {
      expect(checkFirmwareFile(name, 'openevse_wifi_v1_16mb')).toBe('support')
    }
    // Even when the device reports no buildenv to compare against.
    expect(checkFirmwareFile('bootloader.bin', '')).toBe('support')
  })
  it('is unknown with no file or no reported buildenv', () => {
    expect(checkFirmwareFile('', 'openevse_wifi_v1')).toBe('unknown')
    expect(checkFirmwareFile('openevse_wifi_v1.bin', '')).toBe('unknown')
    expect(checkFirmwareFile('openevse_wifi_v1.bin', undefined)).toBe('unknown')
  })
})
