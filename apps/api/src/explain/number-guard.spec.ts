import { findUnknownNumbers } from './number-guard';

describe('number guard', () => {
  const facts = JSON.stringify({
    maxLoss: '₹7,800',
    breakevens: ['23,620', '24,380'],
    iv: '12.35%',
  });

  it('accepts numbers copied from the facts in any grouping', () => {
    expect(
      findUnknownNumbers('You could lose ₹7,800 below 23620 or above 24,380 (IV 12.35%).', facts),
    ).toEqual([]);
  });

  it('flags numbers the model made up or calculated', () => {
    expect(
      findUnknownNumbers('Your loss is about ₹8,000, roughly 760 points of room.', facts),
    ).toEqual(['8000', '760']);
  });

  it('allows small counts like "1 lot" or "2 breakevens"', () => {
    expect(findUnknownNumbers('There are 2 breakevens and 4 legs.', facts)).toEqual([]);
  });
});
