import { describe, expect, it } from 'vitest';
import plugin from './withUserCertificates';

const { securityConfigXml, addNetworkSecurityConfig } = plugin;

describe('withUserCertificates', () => {
  it('trusts system and user CAs; cleartext only in the debug copy', () => {
    const release = securityConfigXml({ cleartext: false });
    expect(release).toContain('<certificates src="system" />');
    expect(release).toContain('<certificates src="user" />');
    expect(release).toContain('cleartextTrafficPermitted="false"');
    expect(securityConfigXml({ cleartext: true })).toContain('cleartextTrafficPermitted="true"');
  });

  it('points the application at the config', () => {
    const manifest = { manifest: { application: [{ $: { 'android:name': '.MainApplication' } }] } };
    addNetworkSecurityConfig(manifest);
    expect(manifest.manifest.application[0].$['android:networkSecurityConfig']).toBe('@xml/network_security_config');
  });
});
