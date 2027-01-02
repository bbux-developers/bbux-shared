import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { DateTimeField } from '../date-time-field';

it('the date and the time both start from the left, after their icon', () => {
  render(
    <DateTimeField
      value={{ date: '2027-01-08', time: '15:30' }}
      onChange={() => {}}
      dateLabel="Date"
      timeLabel="Time"
    />,
  );
  const time = screen.getByRole('combobox', { name: 'Time' });
  expect(time).toHaveTextContent('3:30 pm');
  expect(time.querySelector('[data-slot=select-value]')).toBeTruthy();
  expect(time.className).toContain('*:data-[slot=select-value]:grow');
  expect(time.className).toContain('*:data-[slot=select-value]:text-left');
  expect(screen.getByRole('button', { name: 'Date' })).toHaveClass('justify-start');
});
