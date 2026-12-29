import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Button } from './button';
import { Checkbox } from './checkbox';
import { DateField } from './date-field';
import { fieldProblem } from './field-checks';
import { FormFieldLabel } from './form-field';
import type { FormControlProps, FormFieldDescriptor } from './form-types';
import { IconAction } from './icon-action';
import { Input } from './input';
import { Label } from './label';
import { RadioGroup, RadioGroupItem } from './radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { Switch } from './switch';
import { Textarea } from './textarea';

function widgetFor(f: FormFieldDescriptor): string {
  if (f.control) return f.control;
  if (f.options && f.options.length > 0) return 'select';
  switch (f.type) {
    case 'bool':
      return 'toggle';
    case 'int':
    case 'float':
      return 'number';
    case 'datetime':
      return 'date';
    default:
      return 'text';
  }
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface DynamicFormProps<F extends FormFieldDescriptor = FormFieldDescriptor> {
  fields: F[];
  values?: Record<string, unknown>;
  onChange?: (property: string, value: unknown) => void;
  disabled?: boolean;
}

export interface DynamicFormOptions<F extends FormFieldDescriptor> {
  renderControl?: (props: FormControlProps<F>) => ReactNode | undefined;
}

export function fieldIsRequired(f: FormFieldDescriptor): boolean {
  if (f.control === 'repeater') return (f.minItems ?? 0) > 0;
  if (f.control === 'group') return false;
  return !f.nullable;
}

function CheckedInput({ field, value, onChange, disabled, placeholder }: FormControlProps & { placeholder?: string }) {
  const [touched, setTouched] = useState(false);
  const id = field.propertyName;
  const problem = touched ? fieldProblem(field, value) : null;
  return (
    <>
      <Input
        id={id}
        type={field.control === 'email' ? 'email' : 'tel'}
        inputMode={field.control === 'email' ? 'email' : 'tel'}
        autoComplete={field.control === 'email' ? 'email' : 'tel'}
        placeholder={placeholder}
        value={value == null ? '' : String(value)}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setTouched(true)}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-problem` : undefined}
        disabled={disabled}
      />
      {problem ? (
        <p id={`${id}-problem`} className="text-xs text-danger" data-testid={`problem-${id}`}>
          {problem}
        </p>
      ) : null}
    </>
  );
}

function NoOptions() {
  return (
    <p className="text-xs text-text-muted">No options yet — add some in the field’s settings.</p>
  );
}

let repeaterRowKeySeq = 0;
const nextRepeaterRowKey = () => `repeater-row-${++repeaterRowKeySeq}`;

function repeaterItemTitle(
  row: Record<string, unknown>,
  property: string | undefined,
  index: number,
) {
  const title = property ? row[property] : undefined;
  return typeof title === 'string' && title.trim() ? title : `Item ${index + 1}`;
}

export function createDynamicForm<F extends FormFieldDescriptor = FormFieldDescriptor>({
  renderControl,
}: DynamicFormOptions<F> = {}) {
  function DynamicForm({ fields, values = {}, onChange, disabled }: DynamicFormProps<F>) {
    const editable = [...fields].filter((f) => !f.system).sort((a, b) => a.sortOrder - b.sortOrder);

    return (
      <div className="grid grid-cols-12 gap-x-4 gap-y-4">
        {editable.map((f) => (
          <div
            key={f.id}
            data-testid={`field-${f.propertyName}`}
            className="space-y-1.5"
            style={{
              gridColumn: `span ${Math.min(12, Math.max(1, f.gridW || 12))} / span ${Math.min(12, Math.max(1, f.gridW || 12))}`,
            }}
          >
            {f.control === 'group' && f.showLabel === false ? null : (
              <FormFieldLabel
                htmlFor={f.propertyName}
                required={fieldIsRequired(f)}
                help={f.description}
              >
                {f.displayName}
              </FormFieldLabel>
            )}
            <Control
              field={f}
              value={values[f.propertyName]}
              onChange={(v) => onChange?.(f.propertyName, v)}
              disabled={disabled}
            />
          </div>
        ))}
        {editable.length === 0 ? (
          <p className="col-span-12 text-sm text-text-muted">No fields yet.</p>
        ) : null}
      </div>
    );
  }

  function GroupField({ field, value, onChange, disabled }: FormControlProps<F>) {
    const subFields = ((field.subFields ?? []) as F[]).filter((f) => !f.system);
    const obj =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    const form = (
      <DynamicForm
        fields={subFields}
        values={obj}
        onChange={(prop, v) => onChange({ ...obj, [prop]: v })}
        disabled={disabled}
      />
    );
    if (field.showLabel === false) return <div data-testid="group-field">{form}</div>;
    return (
      <div className="rounded-md border border-border bg-surface-1 p-3" data-testid="group-field">
        {form}
      </div>
    );
  }

  function Control(props: FormControlProps<F>) {
    const custom = renderControl?.(props);
    if (custom !== undefined) return custom;
    const { field, value, onChange, disabled } = props;
    const id = field.propertyName;
    const widget = widgetFor(field);
    const options = field.options ?? [];
    const placeholder = field.placeholder || undefined;

    switch (widget) {
      case 'repeater':
        return <RepeaterField field={field} value={value} onChange={onChange} disabled={disabled} />;

      case 'group':
        return <GroupField field={field} value={value} onChange={onChange} disabled={disabled} />;

      case 'toggle':
        return (
          <div className="flex h-9 items-center">
            <Switch id={id} checked={Boolean(value)} onCheckedChange={onChange} disabled={disabled} />
          </div>
        );

      case 'number':
        return (
          <Input
            id={id}
            type="number"
            step={field.type === 'float' ? 'any' : '1'}
            placeholder={placeholder}
            value={value == null ? '' : String(value)}
            onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
            disabled={disabled}
          />
        );

      case 'date':
        return (
          <DateField
            id={id}
            value={value == null ? '' : String(value)}
            onChange={onChange}
            disabled={disabled}
            placeholder={placeholder}
          />
        );

      case 'textarea':
        return (
          <Textarea
            id={id}
            rows={4}
            placeholder={placeholder}
            value={value == null ? '' : String(value)}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
          />
        );

      case 'select':
        if (options.length === 0) return <NoOptions />;
        return (
          <Select
            value={typeof value === 'string' && value !== '' ? value : undefined}
            onValueChange={onChange}
            disabled={disabled}
          >
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder={placeholder ?? 'Select…'} />
            </SelectTrigger>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={o} value={o}>
                  {titleCase(o)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );

      case 'radio': {
        if (options.length === 0) return <NoOptions />;
        const current = typeof value === 'string' ? value : undefined;
        return (
          <RadioGroup value={current} onValueChange={onChange} disabled={disabled}>
            {options.map((o) => (
              <Label key={o} htmlFor={`${id}-${o}`} className="font-normal">
                <RadioGroupItem id={`${id}-${o}`} value={o} />
                {titleCase(o)}
              </Label>
            ))}
          </RadioGroup>
        );
      }

      case 'checkbox': {
        if (options.length === 0) return <NoOptions />;
        const selected = Array.isArray(value) ? (value as string[]) : [];
        const toggle = (o: string, on: boolean) =>
          onChange(on ? [...selected, o] : selected.filter((x) => x !== o));
        return (
          <div className="flex flex-col gap-2">
            {options.map((o) => (
              <Label key={o} htmlFor={`${id}-${o}`} className="font-normal">
                <Checkbox
                  id={`${id}-${o}`}
                  checked={selected.includes(o)}
                  onCheckedChange={(c) => toggle(o, c === true)}
                  disabled={disabled}
                />
                {titleCase(o)}
              </Label>
            ))}
          </div>
        );
      }

      case 'property-key':
        return (
          <Input
            id={id}
            placeholder={placeholder}
            value={value == null ? '' : String(value)}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            className="font-mono"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
        );

      case 'email':
      case 'email-list':
      case 'tel':
        return (
          <CheckedInput
            field={field}
            value={value}
            onChange={onChange}
            disabled={disabled}
            placeholder={placeholder}
          />
        );

      default: // 'text'
        return (
          <Input
            id={id}
            placeholder={placeholder}
            value={value == null ? '' : String(value)}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
          />
        );
    }
  }

  function RepeaterField({ field, value, onChange, disabled }: FormControlProps<F>) {
    const subFields = ((field.subFields ?? []) as F[]).filter((f) => !f.system);
    const rows = Array.isArray(value) ? (value as Record<string, unknown>[]) : [];

    const emit = (next: Record<string, unknown>[]) => onChange(next);
    const max = field.maxItems ?? null;
    const atMax = max != null && rows.length >= max;

    const rowKeys = useRef<string[]>([]);
    if (rowKeys.current.length !== rows.length) {
      rowKeys.current = rows.map((_, i) => rowKeys.current[i] ?? nextRepeaterRowKey());
    }

    const setSub = (i: number, prop: string, v: unknown) =>
      emit(rows.map((r, j) => (j === i ? { ...r, [prop]: v } : r)));
    const addRow = () => {
      rowKeys.current = [...rowKeys.current, nextRepeaterRowKey()];
      emit([...rows, {}]);
    };
    const removeRow = (i: number) => {
      rowKeys.current = rowKeys.current.filter((_, j) => j !== i);
      emit(rows.filter((_, j) => j !== i));
    };
    const moveRow = (i: number, dir: -1 | 1) => {
      const j = i + dir;
      if (j < 0 || j >= rows.length) return;
      const next = [...rows];
      [next[i], next[j]] = [next[j], next[i]];
      const keys = [...rowKeys.current];
      [keys[i], keys[j]] = [keys[j], keys[i]];
      rowKeys.current = keys;
      emit(next);
    };

    return (
      <div className="space-y-3" data-testid="repeater-field">
        {rows.map((row, i) => (
          <div
            key={rowKeys.current[i]}
            className="rounded-md border border-border bg-surface-2 p-3"
            data-testid="repeater-item"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-text-subtle">
                {repeaterItemTitle(row, field.itemTitle, i)}
              </span>
              <div className="flex items-center gap-0.5">
                <IconAction
                  label="Move up"
                  icon={<ArrowUp />}
                  onClick={() => moveRow(i, -1)}
                  disabled={disabled || i === 0}
                />
                <IconAction
                  label="Move down"
                  icon={<ArrowDown />}
                  onClick={() => moveRow(i, 1)}
                  disabled={disabled || i === rows.length - 1}
                />
                <IconAction
                  label="Remove item"
                  icon={<Trash2 />}
                  onClick={() => removeRow(i)}
                  disabled={disabled}
                  testid="repeater-remove"
                />
              </div>
            </div>
            <DynamicForm
              fields={subFields}
              values={row}
              onChange={(prop, v) => setSub(i, prop, v)}
              disabled={disabled}
            />
          </div>
        ))}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={addRow}
          disabled={disabled || atMax}
          data-testid="repeater-add"
        >
          <Plus className="size-4" /> {field.addLabel || 'Add item'}
        </Button>
      </div>
    );
  }

  return { DynamicForm, Control, GroupField, RepeaterField };
}

export const { DynamicForm } = createDynamicForm();
