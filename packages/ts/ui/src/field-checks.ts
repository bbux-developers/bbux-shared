import type { FormFieldDescriptor } from './form-types';

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_CHARS = /^[0-9\s+()-]+$/;
const MIN_PHONE_DIGITS = 6;

export const EMAIL_PROBLEM =
  "This isn't an email address. It needs an @ and a domain, like name@example.com.";
export const EMAIL_LIST_PROBLEM =
  'Each address needs an @ and a domain. Separate addresses with commas.';
export const PHONE_CHARS_PROBLEM = 'A phone number can only have digits, spaces and + ( ) -.';
export const PHONE_SHORT_PROBLEM = 'This is too short to be a phone number.';

export function fieldProblem(field: FormFieldDescriptor, value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return null;
  if (field.control === 'email') return EMAIL_SHAPE.test(text) ? null : EMAIL_PROBLEM;
  if (field.control === 'email-list') {
    const parts = text
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    return parts.every((p) => EMAIL_SHAPE.test(p)) ? null : EMAIL_LIST_PROBLEM;
  }
  if (field.control === 'tel') {
    if (!PHONE_CHARS.test(text)) return PHONE_CHARS_PROBLEM;
    if (text.replace(/\D/g, '').length < MIN_PHONE_DIGITS) return PHONE_SHORT_PROBLEM;
  }
  return null;
}

export function firstFieldProblem(
  fields: FormFieldDescriptor[],
  values: Record<string, unknown>,
): string | null {
  for (const f of fields) {
    if (f.system) continue;
    const problem = fieldProblem(f, values[f.propertyName]);
    if (problem) return `${f.displayName}: ${problem}`;
  }
  return null;
}
