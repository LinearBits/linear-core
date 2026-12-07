import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  PlatformHostProvider,
  useOptionalPlatformHost,
  usePlatformContext,
  usePlatformHost,
} from './index';
import { createTestPlatformHost } from './testing';

function ReadHost() {
  const host = usePlatformHost();
  const ctx = usePlatformContext();
  return (
    <div>
      {host.moduleId}:{host.workspace.mode}:{host.workspace.tenantId ?? 'none'}:{ctx.route}
    </div>
  );
}

function ReadOptionalHost() {
  const host = useOptionalPlatformHost();
  return <div>{host ? host.moduleId : 'absent'}</div>;
}

describe('PlatformHostProvider', () => {
  it('provides host and context inside the provider', () => {
    const { host } = createTestPlatformHost({
      moduleId: 'inventory',
      workspace: { mode: 'company', tenantId: 't-1' },
      context: { route: 'erp' },
    });
    const html = renderToStaticMarkup(
      <PlatformHostProvider value={host}>
        <ReadHost />
      </PlatformHostProvider>,
    );
    expect(html).toContain('inventory:company:t-1:erp');
  });

  it('works in Personal & Learning Mode without a tenant', () => {
    const { host } = createTestPlatformHost({
      moduleId: 'big-o-city',
      workspace: { mode: 'personal', tenantId: null },
      context: { route: 'erp' },
    });
    const html = renderToStaticMarkup(
      <PlatformHostProvider value={host}>
        <ReadHost />
      </PlatformHostProvider>,
    );
    expect(html).toContain('big-o-city:personal:none:erp');
  });

  it('returns null from useOptionalPlatformHost outside a provider', () => {
    expect(renderToStaticMarkup(<ReadOptionalHost />)).toContain('absent');
  });
});
