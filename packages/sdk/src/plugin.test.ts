import { describe, expect, it } from 'vitest';
import { definePlugin, isPluginManifest, validatePlugin } from './plugin';

describe('@linearbits/sdk/plugin', () => {
  it('validates course, encyclopedia, editorial, and pack manifests', () => {
    for (const kind of ['course', 'content', 'animations', 'encyclopedia', 'editorial', 'pack'] as const) {
      const manifest = definePlugin({
        id: `sample-${kind}`,
        apiVersion: 1,
        version: '1.2.3',
        kind,
        displayName: `Sample ${kind}`,
        requires: ['learn'],
      });
      expect(manifest.kind).toBe(kind);
      expect(isPluginManifest(manifest)).toBe(true);
    }
  });

  it('rejects unknown plugin kinds and invalid fields', () => {
    expect(validatePlugin({ id: 'BadId', apiVersion: 1, version: '1.0.0' }).ok).toBe(false);
    expect(
      validatePlugin({ id: 'ok-id', apiVersion: 1, version: '1.0.0', kind: 'invalid' }).ok,
    ).toBe(false);
    expect(isPluginManifest(null)).toBe(false);
  });
});
