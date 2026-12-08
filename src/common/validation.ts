const idPattern = /^[A-Za-z0-9._:-]{1,128}$/;
const currencyPattern = /^[A-Z]{3}$/;
const decimalPattern = /^\d{1,24}(?:\.\d{1,12})?$/;

export function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && idPattern.test(value) && value.trim() === value;
}

export function isCurrency(value: unknown): value is string {
  return typeof value === 'string' && value.length === 3 && currencyPattern.test(value);
}

export function isDecimal(value: unknown): value is string {
  return typeof value === 'string' && decimalPattern.test(value) && value.trim() === value;
}
