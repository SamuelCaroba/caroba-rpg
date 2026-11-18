import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MAX_SIDES } from '@caroba/dice-core';
import { DiceArt } from './DiceArt';

describe('lapidação dos dados', () => {
  it.each([1, 33, 1500, 999999999, MAX_SIDES])('identifica o especial de %i faces', sides => {
    const art = renderToStaticMarkup(<DiceArt sides={sides} color="#356877" icon="none" visual="card"/>);
    expect(art).toContain(`data-sides="${sides}"`);
    expect(art).toContain(sides === MAX_SIDES ? '>d1G</text>' : `>d${sides}</text>`);
    expect(art).not.toContain('feTurbulence');
  });

  it('isola os recortes e gradientes das quatro peças de dois percentis', () => {
    const die = <DiceArt sides={100} color="#8954b7" icon="none" visual="facet"/>;
    const art = renderToStaticMarkup(<>{die}{die}</>);
    const ids = Array.from(art.matchAll(/ id="([^"]+)"/g), match => match[1]);
    expect(ids.length).toBe(8);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [,id] of art.matchAll(/url\(#([^)]+)\)/g)) expect(ids).toContain(id);
    expect(art.match(/>00<\/text>/g)).toHaveLength(2);
  });
});
