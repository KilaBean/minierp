/**
 * Single source of truth for values that were previously hardcoded in
 * several places at once (schema default 'USD', signUp 'GHS',
 * formatCurrency 'GHS', layout fallback 'USD', literal "GHS" in a
 * notification body).
 */
export const DEFAULT_CURRENCY = "GHS";
export const DEFAULT_LOCALE = "en-GH";

/** Fallback business name shown before a profile has loaded. */
export const DEFAULT_BUSINESS_NAME = "My Business";
