import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DOGD_MAC_LINE, DOGD_PHONE_CMD, DOGD_RELEASES, dogdGet, dogdPhoneStart } from '../src/core/getdogd';

const repo = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('get dogd', () => {
  it('links the newest release’s file for each system, by the names the release keeps', () => {
    const pkg = repo('packaging/portable/package.sh');
    expect(dogdGet('Windows').url).toBe(`${DOGD_RELEASES}/download/dogd-windows.exe`);
    expect(dogdGet('macOS').url).toBe(`${DOGD_RELEASES}/download/dogd-macos.tar.gz`);
    // What package.sh writes is what the links name.
    expect(pkg).toContain('"$repo/dist/dogd-windows.exe"');
    expect(pkg).toContain('out="$repo/dist/dogd-macos.tar.gz"');
    expect(pkg).toContain('dir="$work/dogd-macos"');
    expect(DOGD_MAC_LINE).toContain('| tar xz && ./dogd-macos/dogd');
    // The release publishes what package.sh wrote, and says the same names.
    const release = repo('.github/workflows/release.yml');
    expect(release).toContain('packaging/portable/build.sh');
    expect(release).toContain('dogd-windows.exe');
    expect(release).toContain('dogd-macos.tar.gz');
    expect(dogdGet('Linux').url).toBe(DOGD_RELEASES);
  });

  it('the Linux installer asks for the files the release publishes', () => {
    const install = repo('web/public/install');
    const release = repo('.github/workflows/release.yml');
    // --user: the bare binary
    expect(install).toContain('asset="dogd-linux-$arch.tar.gz"');
    expect(release).toContain('-czf "dist/dogd-linux-${{ matrix.arch }}.tar.gz" dogd');
    // apt: the package
    expect(install).toContain('asset="hwdog-dogd_${version}_${arch}.deb"');
    expect(repo('packaging/deb/build-deb.sh')).toContain('deb="$out/hwdog-dogd_${version}_${arch}.deb"');
    expect(release).toContain('packaging/deb/build-deb.sh');
  });

  it('says what to do with it, in both languages, on every system', () => {
    for (const os of ['Windows', 'macOS', 'Linux', 'ChromeOS']) {
      const g = dogdGet(os);
      expect(g.how.en.length).toBeGreaterThan(40);
      expect(g.how.fr.length).toBeGreaterThan(40);
      expect(g.how.en).not.toMatch(/no download|build it/i);
    }
    expect(dogdGet('Windows').how.fr).toMatch(/Exécuter quand même/);
    expect(dogdGet('ChromeOS').how.en).toMatch(/Windows, macOS or Linux/);
  });

  it('for a phone: the launcher each download holds, and it starts dogd on the network', () => {
    const pkg = repo('packaging/portable/package.sh');
    const [win] = dogdPhoneStart('Windows');
    expect(dogdPhoneStart('Windows')).toHaveLength(1);
    expect(win!.how.en).toMatch(/dogd-phone\.cmd/);
    // a double-clicked dogd holds the port: a second start only shows it again
    expect(win!.how.en).toMatch(/Close dogd’s window/);
    expect(win!.how.fr).toMatch(/Fermez la fenêtre de dogd/);
    expect(win!.url).toBe(`${DOGD_RELEASES}/download/dogd-windows.zip`);
    // The zip holds it, and it starts dogd for the phone.
    expect(pkg).toMatch(/zip -q -X "\$out" dogd\.exe dogd-phone\.cmd README\.txt/);
    expect(pkg).toContain('out="$repo/dist/dogd-windows.zip"');
    expect(repo('packaging/portable/dogd-phone.cmd')).toContain('serve --source host --listen-lan --open');
    expect(repo('.github/workflows/release.yml')).toContain('dogd-windows.zip');
    const [mac] = dogdPhoneStart('macOS');
    expect(mac!.how.en).toMatch(/dogd-phone\.command/);
    expect(pkg).toContain('cp "$here/dogd-phone.command" "$dir/dogd-phone.command"');
    expect(repo('packaging/portable/dogd-phone.command')).toContain('serve --source host --listen-lan --open');
    expect(dogdPhoneStart('Linux')[0]!.cmd).toBe(DOGD_PHONE_CMD);
    // A phone cannot see the computer's system: all three, named.
    expect(dogdPhoneStart('').map((s) => s.name)).toEqual(['Windows', 'macOS', 'Linux']);
    expect(dogdPhoneStart('iOS')).toHaveLength(3);
  });
});
