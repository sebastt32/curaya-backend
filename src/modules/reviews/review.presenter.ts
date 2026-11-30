/** Contract `Review` (public; only the client's first name is exposed). */
export type ReviewDto = {
  id: string;
  rating: number;
  comment: string | null;
  clientFirstName: string;
  createdAt: string;
};

export const reviewInclude = {
  booking: { select: { client: { select: { firstName: true } } } },
} as const;

type ReviewRecord = {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: Date;
  booking: { client: { firstName: string } };
};

export function toReviewDto(r: ReviewRecord): ReviewDto {
  return {
    id: r.id,
    rating: r.rating,
    comment: r.comment,
    clientFirstName: r.booking.client.firstName,
    createdAt: r.createdAt.toISOString(),
  };
}
