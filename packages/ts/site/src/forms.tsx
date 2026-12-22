import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type FormEvent,
  type FormHTMLAttributes,
  type ReactNode,
} from 'react';
import {
  HoneypotField,
  PageField,
  PathPrefix,
  TurnstileField,
  type Field as SiteFormField,
  type Form as SiteForm,
  type FormList,
  type FormOption,
  type Result as SubmitResult,
} from './generated/siteforms';
import { defineBlock } from './registry';
import type { BlockDefinition, FieldsFor } from './types';

export type { SiteForm, SiteFormField, SubmitResult, FormList, FormOption };
export { HoneypotField, PageField, TurnstileField };

export const FORMS_LIST_PATH = PathPrefix.replace(/\/$/, '');
export const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export const FORM_MESSAGES = {
  invalid: 'Please check the highlighted fields.',
  tooMany: 'Too many submissions. Please wait a few minutes and try again.',
  failed: 'Something went wrong. Please try again.',
  offline: "We couldn't send that. Check your connection and try again.",
  notFound: 'This form is not available.',
  spamCheck: 'Please complete the spam check.',
  sent: 'Thanks, your message has been sent.',
};

export type FormValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Blob
  | FormValue[]
  | { [key: string]: FormValue };

export type FormValues = Record<string, FormValue>;

export type SubmitOutcome =
  | { ok: true; status: number; result: SubmitResult }
  | { ok: false; status: number; message: string; errors: Record<string, string> };

export interface SubmitOptions {
  baseUrl?: string;
  page?: string;
  turnstileToken?: string;
  signal?: AbortSignal;
  messages?: Partial<typeof FORM_MESSAGES>;
}

function hasFile(v: FormValue): boolean {
  if (typeof Blob !== 'undefined' && v instanceof Blob) return true;
  if (Array.isArray(v)) return v.some(hasFile);
  if (v && typeof v === 'object') return Object.values(v).some(hasFile);
  return false;
}

function appendValue(fd: FormData, name: string, v: FormValue): void {
  if (v === null || v === undefined) return;
  if (typeof Blob !== 'undefined' && v instanceof Blob) {
    fd.append(name, v);
    return;
  }
  if (Array.isArray(v)) {
    const nested = v.some((x) => x !== null && typeof x === 'object' && !(x instanceof Blob));
    v.forEach((x, i) => appendValue(fd, nested ? `${name}[${i}]` : name, x));
    return;
  }
  if (typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) appendValue(fd, `${name}[${k}]`, x);
    return;
  }
  fd.append(name, String(v));
}

export function formDataOf(values: FormValues): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) appendValue(fd, k, v);
  return fd;
}

function currentPage(): string {
  return typeof window === 'undefined' ? '' : window.location.pathname;
}

function submitBody(data: FormValues | FormData, page: string, token: string | undefined): FormData | string {
  if (data instanceof FormData) {
    const fd = new FormData();
    data.forEach((v, k) => fd.append(k, v));
    if (!fd.has(PageField) && page) fd.set(PageField, page);
    if (token) fd.set(TurnstileField, token);
    return fd;
  }
  const values: FormValues = { ...data };
  if (values[PageField] === undefined && page) values[PageField] = page;
  if (token) values[TurnstileField] = token;
  if (!values[HoneypotField]) delete values[HoneypotField];
  return hasFile(values) ? formDataOf(values) : JSON.stringify(values);
}

export async function submitForm(
  key: string,
  data: FormValues | FormData,
  { baseUrl, page, turnstileToken, signal, messages }: SubmitOptions = {},
): Promise<SubmitOutcome> {
  const text = { ...FORM_MESSAGES, ...messages };
  const body = submitBody(data, page ?? currentPage(), turnstileToken);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (typeof body === 'string') headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`${baseUrl ?? ''}${PathPrefix}${encodeURIComponent(key)}`, { method: 'POST', headers, body, signal });
  } catch {
    return { ok: false, status: 0, message: text.offline, errors: {} };
  }
  const reply = (await res.json().catch(() => null)) as SubmitResult | null;
  if (res.ok && reply?.ok) return { ok: true, status: res.status, result: reply };
  const errors = reply?.errors ?? {};
  const fallback =
    res.status === 422
      ? text.invalid
      : res.status === 429
        ? text.tooMany
        : res.status === 404
          ? text.notFound
          : text.failed;
  const message = res.status === 429 ? text.tooMany : reply?.message || fallback;
  return { ok: false, status: res.status, message, errors };
}

function siteForm(raw: unknown): SiteForm | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<SiteForm>;
  if (typeof r.key !== 'string' || !Array.isArray(r.fields)) return null;
  return {
    key: r.key,
    title: typeof r.title === 'string' ? r.title : '',
    fields: r.fields,
    ...(r.turnstile && typeof r.turnstile.siteKey === 'string' && r.turnstile.siteKey
      ? { turnstile: { siteKey: r.turnstile.siteKey } }
      : {}),
  };
}

export async function fetchForm(
  key: string,
  { baseUrl, signal }: { baseUrl?: string; signal?: AbortSignal } = {},
): Promise<SiteForm | null> {
  const url = `${baseUrl ?? ''}${PathPrefix}${encodeURIComponent(key)}`;
  try {
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) {
      if (res.status !== 404) console.warn(`@bbux/site: GET ${url} failed with ${res.status}`);
      return null;
    }
    return siteForm(await res.json());
  } catch (err) {
    if (!signal?.aborted) console.warn(`@bbux/site: GET ${url} failed`, err);
    return null;
  }
}

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  remove(id: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let turnstileLoad: Promise<TurnstileApi> | null = null;

export function loadTurnstile(): Promise<TurnstileApi> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!turnstileLoad) {
    turnstileLoad = new Promise<TurnstileApi>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT;
      script.async = true;
      script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')));
      script.onerror = () => {
        turnstileLoad = null;
        reject(new Error('turnstile failed to load'));
      };
      document.head.appendChild(script);
    });
  }
  return turnstileLoad;
}

export interface TurnstileProps {
  siteKey: string;
  onToken: (token: string) => void;
  resetKey?: number;
  className?: string;
}

export function BbuxTurnstile({ siteKey, onToken, resetKey = 0, className }: TurnstileProps) {
  const el = useRef<HTMLDivElement>(null);
  const tokenTo = useRef(onToken);
  tokenTo.current = onToken;
  useEffect(() => {
    let gone = false;
    let id: string | undefined;
    let api: TurnstileApi | undefined;
    loadTurnstile()
      .then((ts) => {
        if (gone || !el.current) return;
        api = ts;
        id = ts.render(el.current, {
          sitekey: siteKey,
          callback: (t: string) => tokenTo.current(t),
          'expired-callback': () => tokenTo.current(''),
          'error-callback': () => tokenTo.current(''),
        });
      })
      .catch((err) => console.warn('@bbux/site: Turnstile', err));
    return () => {
      gone = true;
      if (api && id) api.remove(id);
      tokenTo.current('');
    };
  }, [siteKey, resetKey]);
  return <div ref={el} className={className ?? 'bbux-form__turnstile'} />;
}

export type FormStatus = 'idle' | 'sending' | 'sent' | 'error';

export interface BbuxFormOptions {
  baseUrl?: string;
  page?: string;
  followRedirect?: boolean;
  messages?: Partial<typeof FORM_MESSAGES>;
  onSent?: (result: SubmitResult) => void;
}

export interface BbuxFormState {
  form: SiteForm | null;
  loading: boolean;
  status: FormStatus;
  sending: boolean;
  sent: boolean;
  message: string;
  messageHtml: string;
  errors: Record<string, string>;
  turnstile: TurnstileProps | null;
  submit: (data: FormValues | FormData | HTMLFormElement) => Promise<SubmitOutcome>;
  clearError: (name?: string) => void;
  reset: () => void;
}

export function useBbuxForm(key: string, options: BbuxFormOptions = {}): BbuxFormState {
  const { baseUrl } = options;
  const latest = useRef(options);
  latest.current = options;
  const [form, setForm] = useState<SiteForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<FormStatus>('idle');
  const [message, setMessage] = useState('');
  const [messageHtml, setMessageHtml] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [resetKey, setResetKey] = useState(0);
  const token = useRef('');

  useEffect(() => {
    const ctl = new AbortController();
    setLoading(true);
    fetchForm(key, { baseUrl, signal: ctl.signal }).then((f) => {
      if (ctl.signal.aborted) return;
      setForm(f);
      setLoading(false);
    });
    return () => ctl.abort();
  }, [key, baseUrl]);

  const onToken = useCallback((t: string) => {
    token.current = t;
  }, []);

  const submit = useCallback(
    async (data: FormValues | FormData | HTMLFormElement): Promise<SubmitOutcome> => {
      const opts = latest.current;
      const text = { ...FORM_MESSAGES, ...opts.messages };
      if (form?.turnstile && !token.current) {
        const outcome: SubmitOutcome = { ok: false, status: 0, message: text.spamCheck, errors: {} };
        setStatus('error');
        setMessage(outcome.message);
        return outcome;
      }
      setStatus('sending');
      setErrors({});
      setMessage('');
      const payload = typeof HTMLFormElement !== 'undefined' && data instanceof HTMLFormElement ? new FormData(data) : data;
      const outcome = await submitForm(key, payload, {
        baseUrl: opts.baseUrl,
        page: opts.page,
        turnstileToken: token.current || undefined,
        messages: opts.messages,
      });
      if (form?.turnstile) {
        token.current = '';
        setResetKey((n) => n + 1);
      }
      if (outcome.ok) {
        const { result } = outcome;
        setStatus('sent');
        setMessage(result.message || text.sent);
        setMessageHtml(result.messageHtml ?? '');
        opts.onSent?.(result);
        if (result.redirect && opts.followRedirect !== false && typeof window !== 'undefined') {
          window.location.assign(result.redirect);
        }
      } else {
        setStatus('error');
        setMessage(outcome.message);
        setErrors(outcome.errors);
      }
      return outcome;
    },
    [key, form],
  );

  const clearError = useCallback((name?: string) => {
    setErrors((e) => {
      if (!name) return {};
      if (!(name in e)) return e;
      const { [name]: _, ...rest } = e;
      return rest;
    });
    setStatus((s) => (s === 'error' ? 'idle' : s));
  }, []);

  const reset = useCallback(() => {
    setStatus('idle');
    setMessage('');
    setMessageHtml('');
    setErrors({});
  }, []);

  return {
    form,
    loading,
    status,
    sending: status === 'sending',
    sent: status === 'sent',
    message,
    messageHtml,
    errors,
    turnstile: form?.turnstile ? { siteKey: form.turnstile.siteKey, onToken, resetKey } : null,
    submit,
    clearError,
    reset,
  };
}

const offscreen: CSSProperties = {
  position: 'absolute',
  left: '-10000px',
  width: '1px',
  height: '1px',
  overflow: 'hidden',
};

export function Honeypot({ name = HoneypotField }: { name?: string }) {
  return (
    <div aria-hidden="true" style={offscreen}>
      <label>
        Leave this empty
        <input type="text" name={name} tabIndex={-1} autoComplete="off" defaultValue="" />
      </label>
    </div>
  );
}

export interface BbuxFormProps
  extends Omit<FormHTMLAttributes<HTMLFormElement>, 'onSubmit' | 'children'>,
    BbuxFormOptions {
  formKey: string;
  children: ReactNode | ((state: BbuxFormState) => ReactNode);
}

export function BbuxForm({
  formKey,
  baseUrl,
  page,
  followRedirect,
  messages,
  onSent,
  children,
  ...rest
}: BbuxFormProps) {
  const state = useBbuxForm(formKey, { baseUrl, page, followRedirect, messages, onSent });
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    void state.submit(el).then((outcome) => {
      if (outcome.ok) el.reset();
    });
  };
  return (
    <form noValidate {...rest} onSubmit={onSubmit} aria-busy={state.sending || undefined}>
      <Honeypot />
      {typeof children === 'function' ? children(state) : children}
      {state.turnstile ? <BbuxTurnstile {...state.turnstile} /> : null}
    </form>
  );
}

export function errorFor(errors: Record<string, string>, name: string): string | undefined {
  return errors[name];
}

function inputType(f: SiteFormField): string {
  switch (f.type) {
    case 'email':
    case 'tel':
    case 'url':
    case 'number':
    case 'date':
      return f.type;
    case 'datetime':
      return 'datetime-local';
    default:
      return 'text';
  }
}

function fieldId(name: string): string {
  return `bbux-field-${name.replace(/[^A-Za-z0-9_-]/g, '-')}`;
}

function FieldMessage({ id, error, description }: { id: string; error?: string; description?: string }) {
  return (
    <>
      {description ? (
        <p className="bbux-form__hint" id={`${id}-hint`}>
          {description}
        </p>
      ) : null}
      {error ? (
        <p className="bbux-form__error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

function errorLabel(label: string, error: string | undefined): string | undefined {
  if (!error) return undefined;
  return /^[a-z]/.test(error) ? `${label} ${error}` : error;
}

export interface FormFieldProps {
  field: SiteFormField;
  name?: string;
  errors: Record<string, string>;
  errorKey?: string;
  onEdit?: (name: string) => void;
}

export function FormField({ field, name = field.name, errors, errorKey = field.name, onEdit }: FormFieldProps) {
  const id = fieldId(name);
  const error = errorLabel(field.label, errors[errorKey]);
  const described = [field.description ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  const common = {
    id,
    name,
    required: field.required,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': described,
    onInput: () => onEdit?.(errorKey),
  };
  if (field.type === 'group' || field.type === 'repeater') {
    return <FormFieldset field={field} name={name} errors={errors} errorKey={errorKey} onEdit={onEdit} />;
  }
  if (field.type === 'checkbox') {
    return (
      <div className="bbux-form__field bbux-form__field--checkbox">
        <label htmlFor={id}>
          <input type="checkbox" value="true" {...common} /> {field.label}
        </label>
        <FieldMessage id={id} error={error} description={field.description} />
      </div>
    );
  }
  let control: ReactNode;
  if (field.type === 'textarea') {
    control = <textarea rows={5} placeholder={field.placeholder} {...common} />;
  } else if (field.type === 'select') {
    control = (
      <select multiple={field.multiple} defaultValue={field.multiple ? [] : ''} {...common}>
        {field.multiple ? null : <option value="">{field.placeholder || 'Choose…'}</option>}
        {(field.options ?? []).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  } else if (field.type === 'file') {
    control = <input type="file" {...common} />;
  } else {
    control = <input type={inputType(field)} placeholder={field.placeholder} {...common} />;
  }
  return (
    <div className="bbux-form__field" data-width={field.width}>
      <label htmlFor={id}>
        {field.label}
        {field.required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {control}
      <FieldMessage id={id} error={error} description={field.description} />
    </div>
  );
}

function FormFieldset({ field, name = field.name, errors, errorKey = field.name, onEdit }: FormFieldProps) {
  const sub = field.fields ?? [];
  const repeater = field.type === 'repeater';
  const [count, setCount] = useState(() => (repeater ? Math.max(1, field.minItems ?? 1) : 1));
  const items = Array.from({ length: count }, (_, i) => i);
  return (
    <fieldset className={`bbux-form__fieldset bbux-form__fieldset--${field.type}`}>
      <legend>{field.label}</legend>
      {field.description ? <p className="bbux-form__hint">{field.description}</p> : null}
      {items.map((i) => (
        <div key={i} className="bbux-form__item">
          {sub.map((f) => {
            const childName = repeater ? `${name}[${i}][${f.name}]` : `${name}[${f.name}]`;
            const childKey = repeater ? `${errorKey}[${i}].${f.name}` : `${errorKey}.${f.name}`;
            return <FormField key={f.name} field={f} name={childName} errors={errors} errorKey={childKey} onEdit={onEdit} />;
          })}
        </div>
      ))}
      {repeater && (field.maxItems === undefined || count < field.maxItems) ? (
        <button type="button" className="bbux-form__add" onClick={() => setCount((n) => n + 1)}>
          {field.addLabel || 'Add another'}
        </button>
      ) : null}
    </fieldset>
  );
}

export interface FormBlockProps {
  form: string;
  heading: string;
  submitLabel: string;
}

export interface FormViewProps extends FormBlockProps {
  state: BbuxFormState;
}

export function FormView({ heading, submitLabel, state }: FormViewProps) {
  const { form, loading, sent, sending, message, messageHtml, errors, clearError, reset } = state;
  if (loading) return <section className="bbux-form" aria-busy="true" />;
  if (!form) return null;
  if (sent) {
    return (
      <section className="bbux-form bbux-form--sent" role="status">
        {heading ? <h2>{heading}</h2> : null}
        {messageHtml ? (
          <div className="bbux-form__message" dangerouslySetInnerHTML={{ __html: messageHtml }} />
        ) : (
          <p className="bbux-form__message">{message}</p>
        )}
        <button type="button" className="bbux-form__again" onClick={reset}>
          Send another
        </button>
      </section>
    );
  }
  return (
    <section className="bbux-form">
      {heading ? <h2>{heading}</h2> : null}
      {form.fields.map((f) => (
        <FormField key={f.name} field={f} errors={errors} onEdit={clearError} />
      ))}
      {message && !sent ? (
        <p className="bbux-form__alert" role="alert">
          {message}
        </p>
      ) : null}
      <button type="submit" className="bbux-form__submit" disabled={sending}>
        {sending ? 'Sending…' : submitLabel || 'Send'}
      </button>
    </section>
  );
}

export const FORM_BLOCK_FIELDS: FieldsFor<FormBlockProps> = {
  form: {
    kind: 'choice',
    label: 'Form',
    options: [],
    optionsUrl: FORMS_LIST_PATH,
    required: true,
    hint: 'One of your bbux forms. Only forms turned on for this site are listed.',
  },
  heading: { kind: 'text', label: 'Heading', maxLength: 120, placeholder: 'No heading' },
  submitLabel: { kind: 'text', label: 'Button text', maxLength: 40, placeholder: 'Send' },
};

export const FORM_BLOCK_DEFAULTS: FormBlockProps = {
  form: '',
  heading: '',
  submitLabel: 'Send',
};

export interface FormBlockOptions {
  type?: string;
  label?: string;
  description?: string;
  defaults?: Partial<FormBlockProps>;
  component?: ComponentType<FormViewProps>;
  baseUrl?: string;
}

export function defineFormBlock({
  type = 'Form',
  label = 'Form',
  description = 'One of your bbux forms. Submissions arrive in bbux.',
  defaults,
  component: View = FormView,
  baseUrl,
}: FormBlockOptions = {}): BlockDefinition<FormBlockProps> {
  function FormBlockInner(props: FormBlockProps & { formKey: string }) {
    const shown: FormBlockProps = {
      form: props.formKey,
      heading: typeof props.heading === 'string' ? props.heading : '',
      submitLabel: typeof props.submitLabel === 'string' ? props.submitLabel : '',
    };
    return (
      <BbuxForm formKey={shown.form} baseUrl={baseUrl} className="bbux-form__form">
        {(state) => <View {...shown} state={state} />}
      </BbuxForm>
    );
  }
  function FormBlock(props: FormBlockProps) {
    const key = typeof props.form === 'string' ? props.form.trim() : '';
    if (!key) return null;
    return <FormBlockInner key={key} {...props} formKey={key} />;
  }
  return defineBlock<FormBlockProps>({
    type,
    label,
    description,
    fields: FORM_BLOCK_FIELDS,
    defaults: { ...FORM_BLOCK_DEFAULTS, ...defaults },
    component: FormBlock,
  });
}

export const formBlock = defineFormBlock();
