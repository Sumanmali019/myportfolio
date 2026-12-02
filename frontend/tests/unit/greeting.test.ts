import { describe, expect, it } from 'vitest';
import { wrapGreeting } from '../../src/animation/scenes/00-install';
import { profile } from '../../src/content/profile';

describe('the hello bubble', () => {
  it('wraps the default greeting as the artwork draws it', () => {
    expect(wrapGreeting(profile.intro)).toEqual([
      'I’m Suman — Tech Lead / SDE II.',
      'I turn ideas into products across',
      'mobile, web & backend, and lead teams',
      'from idea to launch. Always curious,',
      'always learning.',
    ]);
  });

  it('keeps typed line breaks and cuts a long greeting at five lines', () => {
    expect(wrapGreeting('Hello\nthere')).toEqual(['Hello', 'there']);
    const long = wrapGreeting('word '.repeat(80));
    expect(long).toHaveLength(5);
    expect(long.at(-1)!.endsWith('…')).toBe(true);
    for (const l of long) expect(l.length).toBeLessThanOrEqual(38);
  });
});
