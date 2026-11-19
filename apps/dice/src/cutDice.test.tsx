import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MAX_SIDES } from '@caroba/dice-core';
import { DiceArt } from './DiceArt';
import { flatDiceModels } from './diceFlatModels';

describe('lapidação dos dados', () => {
  it.each([1, 33, 1500, 999999999, MAX_SIDES])('identifica o especial de %i faces', sides => {
    const art = renderToStaticMarkup(<DiceArt sides={sides} color="#356877" icon="none" visual="card" appearance="generic"/>);
    expect(art).toContain(`data-sides="${sides}"`);
    expect(art).toContain(sides === MAX_SIDES ? '>d1G</text>' : `>d${sides}</text>`);
    expect(art).not.toContain('feTurbulence');
  });

  it('isola os recortes e gradientes das quatro peças de dois percentis', () => {
    const die = <DiceArt sides={100} color="#8954b7" icon="none" visual="facet" appearance="classic"/>;
    const art = renderToStaticMarkup(<>{die}{die}</>);
    const ids = Array.from(art.matchAll(/ id="([^"]+)"/g), match => match[1]);
    expect(ids.length).toBe(8);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [,id] of art.matchAll(/url\(#([^)]+)\)/g)) expect(ids).toContain(id);
    expect(art.match(/>00<\/text>/g)).toHaveLength(2);
  });

  it.each([4, 8, 10, 12, 20])('mantém cada gravação do d%i no interior de sua face', sides => {
    const { faces, numbers } = flatDiceModels[sides];

    expect(new Set(numbers.map(([, face]) => face)).size).toBe(numbers.length);
    for (const [value, face, x, y] of numbers) {
      const vertices = faces[face][1].split(' ').map(point => point.split(',').map(Number));
      const distances = vertices.map(([ax, ay], index) => {
        const [bx, by] = vertices[(index + 1) % vertices.length];
        return ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / Math.hypot(bx - ax, by - ay);
      });
      const inward = Math.sign(distances[0]);
      expect(Math.min(...distances.map(distance => distance * inward)), `d${sides}: ${value}`).toBeGreaterThan(3);
    }
  });

  it('usa os triângulos frontais laterais para o 2 e o 14 do d20', () => {
    const art = renderToStaticMarkup(<DiceArt sides={20} color="#2c71b9" icon="none" visual="facet" appearance="classic"/>);
    expect(art).toMatch(/data-face-index="5"[^>]*>2<\/text>/);
    expect(art).toMatch(/data-face-index="6"[^>]*>14<\/text>/);
  });
});
