import type { FormFieldDescriptor } from '../form-types';
import { describe, expect, it } from 'vitest';
import { EMAIL_LIST_PROBLEM, fieldProblem } from '../field-checks';

const recipients = { control: 'email-list' } as FormFieldDescriptor;

describe('email-list', () => {
  it('accepts one or more comma-separated addresses', () => {
    expect(fieldProblem(recipients, 'a@example.com')).toBeNull();
    expect(fieldProblem(recipients, 'a@example.com, b@example.org')).toBeNull();
    expect(fieldProblem(recipients, 'a@example.com,')).toBeNull();
  });

  it('flags any address that is not an email', () => {
    expect(fieldProblem(recipients, 'a@example.com, bob')).toBe(EMAIL_LIST_PROBLEM);
    expect(fieldProblem(recipients, 'a@example.com b@example.com')).toBe(EMAIL_LIST_PROBLEM);
  });
});
