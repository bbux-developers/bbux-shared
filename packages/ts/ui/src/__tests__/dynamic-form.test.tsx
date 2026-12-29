import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDynamicForm, DynamicForm } from '../dynamic-form';
import { FormField } from '../form-field';
import type { FormFieldDescriptor } from '../form-types';
import { TooltipProvider } from '../tooltip';

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

function fd(partial: Partial<FormFieldDescriptor> & { propertyName: string }): FormFieldDescriptor {
  return {
    id: partial.propertyName,
    displayName: partial.propertyName,
    type: 'string',
    nullable: true,
    system: false,
    sortOrder: 0,
    ...partial,
  };
}

describe('DynamicForm', () => {
  it('renders a control per type, in order, without system fields', () => {
    render(
      <DynamicForm
        fields={[
          fd({ propertyName: 'on', displayName: 'On', type: 'bool', sortOrder: 2 }),
          fd({ propertyName: 'title', displayName: 'Title', nullable: false, sortOrder: 1 }),
          fd({ propertyName: 'created', displayName: 'Created', system: true }),
        ]}
      />,
    );
    expect(screen.getAllByTestId(/^field-/).map((e) => e.dataset.testid)).toEqual([
      'field-title',
      'field-on',
    ]);
    expect(screen.getByRole('textbox', { name: /Title/ })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'On' })).toBeInTheDocument();
    expect(screen.getByText('*')).toBeInTheDocument();
  });

  it('sends an empty number as null', () => {
    const onChange = vi.fn();
    render(
      <DynamicForm
        fields={[fd({ propertyName: 'n', displayName: 'N', type: 'int' })]}
        values={{ n: 3 }}
        onChange={onChange}
      />,
    );
    fireEvent.change(screen.getByLabelText('N'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith('n', null);
  });

  it('explains a bad email only after leaving the field', () => {
    render(
      <DynamicForm
        fields={[fd({ propertyName: 'mail', displayName: 'Mail', control: 'email' })]}
        values={{ mail: 'nope' }}
      />,
    );
    expect(screen.queryByTestId('problem-mail')).toBeNull();
    fireEvent.blur(screen.getByLabelText('Mail'));
    expect(screen.getByTestId('problem-mail')).toBeInTheDocument();
  });
});

describe('createDynamicForm', () => {
  it('uses the app control inside nested groups and repeaters, and the built-in one otherwise', () => {
    const form = createDynamicForm({
      renderControl: ({ field, value }) =>
        field.control === 'custom' ? <output>{`custom:${value}`}</output> : undefined,
    });
    const inner = [
      fd({ propertyName: 'special', control: 'custom' }),
      fd({ propertyName: 'plain', displayName: 'Plain', sortOrder: 1 }),
    ];
    render(
      <TooltipProvider>
        <form.DynamicForm
          fields={[
            fd({ propertyName: 'g', type: 'object', control: 'group', subFields: inner }),
            fd({ propertyName: 'r', type: 'object', control: 'repeater', subFields: inner }),
          ]}
          values={{ g: { special: 'a' }, r: [{ special: 'b' }] }}
        />
      </TooltipProvider>,
    );
    expect(screen.getByText('custom:a')).toBeInTheDocument();
    expect(screen.getByText('custom:b')).toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
  });
});

describe('FormField', () => {
  it('ties the label to the control and shows the error instead of the hint', () => {
    render(
      <FormField label="Name" htmlFor="name" hint="Any name" error="Taken">
        <input id="name" />
      </FormField>,
    );
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Taken');
    expect(screen.queryByText('Any name')).toBeNull();
  });
});
