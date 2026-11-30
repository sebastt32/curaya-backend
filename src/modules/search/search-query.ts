import { Prisma } from '../../generated/prisma/client.js';
import { skipTake } from '../../shared/http/pagination.js';
import type { SearchQuery } from './search.schemas.js';

const ACCENTED = 'áàäâãéèëêíìïîóòöôõúùüûñç';
const PLAIN = 'aaaaaeeeeiiiiooooouuuunc';
const MAX_TOKENS = 5;

/** Case- and accent-insensitive form used on both sides of every comparison. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Normalized search tokens with LIKE wildcards escaped. */
export function tokenize(q: string | undefined): string[] {
  if (!q) return [];
  return normalizeText(q)
    .split(' ')
    .filter(Boolean)
    .slice(0, MAX_TOKENS)
    .map((token) => token.replace(/[\\%_]/g, (c) => `\\${c}`));
}

/** SQL twin of normalizeText for a column expression. */
function norm(column: string): Prisma.Sql {
  return Prisma.raw(`translate(lower(${column}), '${ACCENTED}', '${PLAIN}')`);
}

/** Searched fields and their weight in the text-match score. */
const FIELDS: { expr: Prisma.Sql; weight: number }[] = [
  { expr: norm('s.title'), weight: 4 },
  { expr: norm('c.name'), weight: 3 },
  { expr: norm('sp.name'), weight: 3 },
  { expr: norm(`u.first_name || ' ' || u.last_name`), weight: 2 },
  { expr: norm('s.description'), weight: 1 },
];

const ORDER_BY: Record<SearchQuery['sort'], Prisma.Sql> = {
  // Verified professionals first, then text match, then rating.
  relevance: Prisma.sql`ORDER BY is_verified DESC, score DESC, rating_avg DESC NULLS LAST, created_at DESC, id`,
  price_asc: Prisma.sql`ORDER BY price_cop ASC, is_verified DESC, id`,
  price_desc: Prisma.sql`ORDER BY price_cop DESC, is_verified DESC, id`,
  rating: Prisma.sql`ORDER BY rating_avg DESC NULLS LAST, rating_count DESC, is_verified DESC, id`,
};

export type SearchRow = {
  id: string;
  rating_avg: number | null;
  rating_count: number;
};

/** Builds the parameterized page and count queries for GET /services. */
export function buildSearchQuery(query: SearchQuery): {
  list: Prisma.Sql;
  count: Prisma.Sql;
} {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`s.is_active = true`,
    Prisma.sql`u.is_active = true`,
  ];
  if (query.categoryId)
    conditions.push(Prisma.sql`s.category_id = ${query.categoryId}`);
  if (query.specialtyId)
    conditions.push(Prisma.sql`p.specialty_id = ${query.specialtyId}`);
  if (query.city)
    conditions.push(
      Prisma.sql`${norm('p.city')} = ${normalizeText(query.city)}`,
    );
  if (query.modality)
    conditions.push(
      Prisma.sql`s.modality = ${query.modality}::"ServiceModality"`,
    );
  if (query.minPrice !== undefined)
    conditions.push(Prisma.sql`s.price_cop >= ${query.minPrice}`);
  if (query.maxPrice !== undefined)
    conditions.push(Prisma.sql`s.price_cop <= ${query.maxPrice}`);
  if (query.verifiedOnly) conditions.push(Prisma.sql`p.is_verified = true`);

  const scoreParts: Prisma.Sql[] = [];
  for (const token of tokenize(query.q)) {
    const pattern = `%${token}%`;
    // Every token must match at least one searched field.
    conditions.push(
      Prisma.sql`(${Prisma.join(
        FIELDS.map((f) => Prisma.sql`${f.expr} LIKE ${pattern}`),
        ' OR ',
      )})`,
    );
    for (const f of FIELDS) {
      scoreParts.push(
        Prisma.sql`(CASE WHEN ${f.expr} LIKE ${pattern} THEN ${f.weight} ELSE 0 END)`,
      );
    }
  }
  const score = scoreParts.length
    ? Prisma.join(scoreParts, ' + ')
    : Prisma.sql`0`;
  const where = Prisma.join(conditions, ' AND ');

  const from = Prisma.sql`
    FROM services s
    JOIN professionals p ON p.id = s.professional_id
    JOIN users u ON u.id = p.user_id
    JOIN service_categories c ON c.id = s.category_id
    JOIN specialties sp ON sp.id = p.specialty_id`;

  const { skip, take } = skipTake(query);
  const list = Prisma.sql`
    SELECT * FROM (
      SELECT s.id, s.price_cop, s.created_at, p.is_verified,
        (${score}) AS score,
        r.rating_avg, COALESCE(r.rating_count, 0)::int AS rating_count
      ${from}
      LEFT JOIN (
        SELECT professional_id, AVG(rating)::float8 AS rating_avg, COUNT(*)::int AS rating_count
        FROM reviews GROUP BY professional_id
      ) r ON r.professional_id = p.id
      WHERE ${where}
    ) ranked
    ${ORDER_BY[query.sort]}
    LIMIT ${take} OFFSET ${skip}`;
  const count = Prisma.sql`SELECT COUNT(*)::int AS total ${from} WHERE ${where}`;
  return { list, count };
}
