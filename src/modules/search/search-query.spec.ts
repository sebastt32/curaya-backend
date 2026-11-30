import { buildSearchQuery, normalizeText, tokenize } from './search-query.js';

const base = { page: 1, pageSize: 20, sort: 'relevance' as const };

describe('normalizeText / tokenize', () => {
  it('lowercases and strips accents', () => {
    expect(normalizeText('  Fisioterapía  ÑANDÚ ')).toBe('fisioterapia nandu');
  });

  it('splits into at most 5 tokens and escapes LIKE wildcards', () => {
    expect(tokenize('a b c d e f g')).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(tokenize('100%_off\\')).toEqual(['100\\%\\_off\\\\']);
    expect(tokenize(undefined)).toEqual([]);
  });
});

describe('buildSearchQuery', () => {
  it('always restricts to active services of active users', () => {
    const { list, count } = buildSearchQuery(base);
    expect(list.sql).toContain('s.is_active = true');
    expect(list.sql).toContain('u.is_active = true');
    expect(count.sql).toContain('s.is_active = true');
  });

  it('orders relevance by verified first, then text match, then rating', () => {
    const { list } = buildSearchQuery(base);
    const order = list.sql.slice(list.sql.indexOf('ORDER BY'));
    expect(order.indexOf('is_verified DESC')).toBeLessThan(
      order.indexOf('score DESC'),
    );
    expect(order.indexOf('score DESC')).toBeLessThan(
      order.indexOf('rating_avg DESC NULLS LAST'),
    );
  });

  it.each([
    ['price_asc', 'price_cop ASC'],
    ['price_desc', 'price_cop DESC'],
    ['rating', 'rating_avg DESC NULLS LAST'],
  ] as const)('supports sort=%s', (sort, clause) => {
    const { list } = buildSearchQuery({ ...base, sort });
    expect(list.sql.slice(list.sql.indexOf('ORDER BY'))).toMatch(
      new RegExp(`^ORDER BY ${clause.replace(/ /g, '\\s+')}`),
    );
  });

  it('adds a parameterized clause per filter (no string interpolation of input)', () => {
    const { list } = buildSearchQuery({
      ...base,
      q: "Terapía'; DROP TABLE users;--",
      categoryId: 3,
      specialtyId: 2,
      city: 'Bogotá',
      modality: 'home_visit',
      minPrice: 1000,
      maxPrice: 5000,
      verifiedOnly: true,
    });
    expect(list.sql).not.toContain('DROP TABLE');
    expect(list.values).toEqual(
      expect.arrayContaining([
        3,
        2,
        'bogota',
        'home_visit',
        1000,
        5000,
        "%terapia';%",
      ]),
    );
    expect(list.sql).toContain('p.is_verified = true');
  });

  it('paginates with LIMIT/OFFSET', () => {
    const { list } = buildSearchQuery({ ...base, page: 3, pageSize: 10 });
    expect(list.values.slice(-2)).toEqual([10, 20]);
  });
});
