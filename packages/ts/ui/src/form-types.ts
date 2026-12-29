export interface FormFieldDescriptor {
  id: string;
  propertyName: string;
  displayName: string;
  type: string;
  nullable: boolean;
  system: boolean;
  sortOrder: number;
  control?: string;
  options?: string[];
  placeholder?: string;
  description?: string;
  gridW?: number;
  showLabel?: boolean;
  subFields?: FormFieldDescriptor[];
  minItems?: number;
  maxItems?: number;
  addLabel?: string;
  itemTitle?: string;
}

export interface FormControlProps<F extends FormFieldDescriptor = FormFieldDescriptor> {
  field: F;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
}
