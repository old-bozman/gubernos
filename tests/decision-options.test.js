// A decision's options written any common way, and the context under the title, show in the app (2026-12-20: only
// "- **A. Label** text" showed, and the intro under the title was invisible, so a file written otherwise looked empty).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('decision options in any common format, letters filled in, the intro kept', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'gubernos-dec-'));
  process.env.GUBERNOS_VAULT = d; process.env.GUBERNOS_DATA_DIR = path.join(d, 'data'); process.env.GUBERNOS_CONFIG_DIR = path.join(d, 'config');
  try {
    const dir = path.join(d, '05_model/decisions'); fs.mkdirSync(dir, { recursive: true });
    const file = (slug, options, intro = '') => fs.writeFileSync(path.join(dir, `${slug}.md`),
      `---\ntype: decision\nstatus: open\nabout: []\nowner: alex\n---\n\n# ${slug}?\n\n${intro}\n\n## Options\n\n${options}\n\n## Recommendation\n\n**B** because.\n`);
    file('classic', '- **A. Buy a Mac mini for home.** It runs the servers.\n- **B. Keep things as they are.** Two Macs.', 'Raised at the review.\n\n- Two Macs at once.');
    file('bold-no-letter', '- **Buy**: about €900\n- **Wait** — until January');
    file('plain', '- A. Buy — about €900\n- B) Wait: until January\n- Ask Misha first');
    file('numbered', '1. Buy\n2. Wait\n   - an indented note, not an option');
    const { listDecisions } = await import('../lib/model.js');
    const by = Object.fromEntries(listDecisions().map((x) => [x.slug, x]));
    const opts = (s) => by[s].options.map((o) => `${o.letter}|${o.label}|${o.text}`);
    assert.deepEqual(opts('classic'), ['A|Buy a Mac mini for home|It runs the servers.', 'B|Keep things as they are|Two Macs.']);
    assert.equal(by.classic.intro, 'Raised at the review.\n\n- Two Macs at once.');
    assert.deepEqual(opts('bold-no-letter'), ['A|Buy|about €900', 'B|Wait|until January']);
    assert.deepEqual(opts('plain'), ['A|Buy|about €900', 'B|Wait|until January', 'C|Ask Misha first|']);
    assert.deepEqual(opts('numbered'), ['A|Buy|', 'B|Wait|']);
    assert.equal(by.numbered.intro, '');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
