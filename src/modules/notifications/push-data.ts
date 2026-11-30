/** Push `data` payloads the mobile app routes on (docs/api-contract.md › F6). */
export function bookingPushData(bookingId: string): Record<string, string> {
  return { bookingId, url: `/bookings/${bookingId}` };
}

export function credentialPushData(
  credentialId: string,
): Record<string, string> {
  return { credentialId };
}
