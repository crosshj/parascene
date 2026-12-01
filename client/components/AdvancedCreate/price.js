const HIGH_CREDIT_COST = 50;

/** A large spend, whatever model or form produced the number. */
export function isHighCreditCost(credits) {
	return Number(credits) >= HIGH_CREDIT_COST;
}
