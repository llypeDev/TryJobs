/** `documentAssociations.targetType` of the offer letter itself. */
export const OFFER_LETTER_TARGET_TYPE = "offer_letter";
/** A letter that was replaced by a newer one; kept so history is not lost. */
export const SUPERSEDED_LETTER_TARGET_TYPE = "offer_letter_superseded";

/** Every letter written for an offer: it names the candidate and the salary. */
export const OFFER_LETTER_TARGET_TYPES = [
  OFFER_LETTER_TARGET_TYPE,
  SUPERSEDED_LETTER_TARGET_TYPE,
] as const;
