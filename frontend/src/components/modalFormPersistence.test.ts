import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const COMPONENTS_DIR = path.resolve(import.meta.dirname);

function readComponent(fileName: string): string {
  return fs.readFileSync(path.join(COMPONENTS_DIR, fileName), 'utf8');
}

test('modal form initialization effects do not reset on parent re-renders or background refreshes', () => {
  const cases = [
    {
      file: 'CreateCampaignModal.tsx',
      guard: 'wasOpenRef',
      expectedDeps: '[isOpen]',
    },
    {
      file: 'RecordDonationModal.tsx',
      guard: 'wasOpenRef',
      expectedDeps: '[isOpen]',
    },
    {
      file: 'RecordExpenseModal.tsx',
      guard: 'wasOpenRef',
      expectedDeps: '[isOpen]',
    },
    {
      file: 'EditCampaignImageModal.tsx',
      guard: 'lastCampaignIdRef',
      expectedDeps: '[campaign]',
    },
  ];

  for (const c of cases) {
    const src = readComponent(c.file);
    assert.ok(
      src.includes(c.guard),
      `${c.file} must guard one-time initialization with ${c.guard}`,
    );
    assert.ok(
      src.includes(c.expectedDeps),
      `${c.file} initialization effect must depend only on ${c.expectedDeps}`,
    );
    assert.equal(
      /,\s*onClose\s*\]/.test(src),
      false,
      `${c.file} must not include inline-unstable onClose in a useEffect dependency array`,
    );
    assert.equal(
      /\[isOpen,\s*campaigns/.test(src),
      false,
      `${c.file} must not reset form state when background-refreshed campaigns array updates`,
    );
    assert.ok(
      src.includes('window.confirm('),
      `${c.file} must confirm before discarding unsaved form changes`,
    );
  }
});

test('RecordDistributionModal preserves once-per-open initialization guard', () => {
  const src = readComponent('RecordDistributionModal.tsx');
  assert.ok(src.includes('wasOpenRef'));
  assert.ok(src.includes('if (!wasOpenRef.current)'));
  assert.ok(src.includes('window.confirm('));
});
