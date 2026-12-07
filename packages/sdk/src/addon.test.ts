import { describe, expect, it } from 'vitest';
import { buildAddonRegistry, defineAddon, validateAddon } from './addon';
import { definePlugin, validatePlugin } from './plugin';

describe('@linearbits/sdk/addon', () => {
  it('validates and registers addons by module and kind', () => {
    const localeAddon = defineAddon({
      id: 'locale-egypt',
      kind: 'locale',
      targetModule: 'finance',
      version: '1.0.1',
      title: 'Egypt Localization',
      payload: { country: 'EG' },
    });
    const templateAddon = defineAddon({
      id: 'label-templates',
      kind: 'templates',
      targetModule: 'price-tags',
      version: '1.1.0',
      title: 'PriceTag Templates',
      payload: { count: 10 },
    });

    const reg = buildAddonRegistry([
      { source: '@linearbits/locale-egypt', addon: localeAddon },
      { source: '@linearbits/label-templates', addon: templateAddon },
    ]);

    expect(reg.get('locale-egypt')?.targetModule).toBe('finance');
    expect(reg.forModule('price-tags')).toHaveLength(1);
    expect(reg.byKind('locale')).toHaveLength(1);
  });

  it('rejects duplicate addon IDs and invalid manifests', () => {
    expect(validateAddon({ id: 'Bad', kind: 'nope', targetModule: '', version: 'x', title: '' }).ok).toBe(false);
    const a = defineAddon({
      id: 'sample-addon',
      kind: 'industry-preset',
      targetModule: 'erp',
      version: '1.0.0',
      title: 'Sample',
      payload: {},
    });
    expect(() =>
      buildAddonRegistry([
        { source: 'a', addon: a },
        { source: 'b', addon: a },
      ]),
    ).toThrow(/duplicate addon id/);
  });
});

describe('@linearbits/sdk/plugin', () => {
  it('validates unified plugin manifests', () => {
    const p = definePlugin({ id: 'course-go', apiVersion: 1, version: '2.3.1', kind: 'course' });
    expect(p.id).toBe('course-go');
    expect(validatePlugin({ id: 'Bad', apiVersion: 2, version: 'bad' }).ok).toBe(false);
  });
});
