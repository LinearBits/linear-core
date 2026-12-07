import { afterEach, describe, expect, it, vi } from 'vitest';
import { clipboardWriteSupported, copyText, writeClipboardText } from './clipboard';

interface Harness {
  written: string[];
  execCommands: string[];
  selected: number;
  removed: number;
  refocused: number;
}

function install(options: {
  /** Whether the document permits clipboard-write. */
  policy?: boolean;
  /** false = no async Clipboard API at all. */
  asyncApi?: boolean;
  /** false = navigator.clipboard.writeText rejects. */
  asyncWorks?: boolean;
  /** false = execCommand('copy') reports failure. */
  legacyWorks?: boolean;
  /** false = no execCommand on this engine. */
  legacyApi?: boolean;
}): Harness {
  const harness: Harness = { written: [], execCommands: [], selected: 0, removed: 0, refocused: 0 };
  const element = {
    value: '',
    style: {} as Record<string, string>,
    setAttribute: () => {},
    select: () => {
      harness.selected += 1;
    },
    remove: () => {
      harness.removed += 1;
    },
  };

  vi.stubGlobal('navigator', {
    clipboard:
      options.asyncApi === false
        ? undefined
        : {
            writeText: async (text: string) => {
              if (options.asyncWorks === false) throw new Error('refused');
              harness.written.push(text);
            },
          },
  });

  vi.stubGlobal('document', {
    featurePolicy: {
      features: () => ['clipboard-write'],
      allowsFeature: () => options.policy !== false,
    },
    activeElement: {
      focus: () => {
        harness.refocused += 1;
      },
    },
    body: { appendChild: () => {} },
    createElement: () => element,
    ...(options.legacyApi === false
      ? {}
      : {
          execCommand: (command: string) => {
            harness.execCommands.push(command);
            return options.legacyWorks !== false;
          },
        }),
  });

  return harness;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('writeClipboardText', () => {
  it('uses the async Clipboard API when the document allows it', async () => {
    const harness = install({});
    await writeClipboardText('hello');
    expect(harness.written).toEqual(['hello']);
    expect(harness.execCommands).toEqual([]);
  });

  // The whole reason this module exists: an embedded document with no
  // allow="clipboard-write" makes the async call both log a policy violation
  // and reject, so every copy button in the app would be dead.
  it('goes straight to execCommand when clipboard-write is forbidden', async () => {
    const harness = install({ policy: false });
    await writeClipboardText('hello');
    expect(harness.written).toEqual([]);
    expect(harness.execCommands).toEqual(['copy']);
    expect(harness.selected).toBe(1);
    expect(harness.removed).toBe(1);
  });

  it('restores focus after the legacy copy so a dialog keeps its place', async () => {
    const harness = install({ policy: false });
    await writeClipboardText('hello');
    expect(harness.refocused).toBe(1);
  });

  it('still falls back when the async write is refused at runtime', async () => {
    const harness = install({ asyncWorks: false });
    await writeClipboardText('hello');
    expect(harness.execCommands).toEqual(['copy']);
  });

  it('rejects when no path to the clipboard worked', async () => {
    install({ asyncWorks: false, legacyWorks: false });
    await expect(writeClipboardText('hello')).rejects.toThrow(/clipboard/i);
  });
});

describe('copyText', () => {
  it('reports success and failure as a flag instead of throwing', async () => {
    install({});
    await expect(copyText('hello')).resolves.toBe(true);
    vi.unstubAllGlobals();
    install({ asyncWorks: false, legacyWorks: false });
    await expect(copyText('hello')).resolves.toBe(false);
  });
});

describe('clipboardWriteSupported', () => {
  it('is true while either API can still be tried', () => {
    install({ policy: false });
    expect(clipboardWriteSupported()).toBe(true);
  });

  it('is false only when the document forbids one API and lacks the other', () => {
    install({ policy: false, legacyApi: false });
    expect(clipboardWriteSupported()).toBe(false);
  });

  it('is false under SSR', () => {
    vi.stubGlobal('navigator', undefined);
    vi.stubGlobal('document', undefined);
    expect(clipboardWriteSupported()).toBe(false);
  });
});
