import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BbuxForm,
  FORM_MESSAGES,
  FORMS_LIST_PATH,
  defineFormBlock,
  fetchForm,
  formBlock,
  formDataOf,
  submitForm,
  type SiteForm,
} from '../forms';
import { HoneypotField, PageField, TurnstileField } from '../generated/siteforms';

const enquiry: SiteForm = {
  key: 'enquiry',
  title: 'Enquiry',
  fields: [
    { name: 'firstName', label: 'First name', type: 'text', required: true },
    { name: 'email', label: 'Email', type: 'email', required: true },
    { name: 'message', label: 'Message', type: 'textarea', required: false },
    { name: 'topic', label: 'Topic', type: 'select', required: false, options: ['Sales', 'Support'] },
    {
      name: 'jobs',
      label: 'Jobs',
      type: 'repeater',
      required: false,
      minItems: 1,
      addLabel: 'Add a job',
      fields: [{ name: 'employer', label: 'Employer', type: 'text', required: true }],
    },
  ],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function sentInit(): RequestInit {
  const call = fetchMock.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'POST');
  if (!call) throw new Error('no POST');
  return call[1] as RequestInit;
}

describe('submitForm', () => {
  it('posts JSON with the page and drops an empty honeypot', async () => {
    fetchMock.mockResolvedValue(json({ ok: true, id: '7', message: 'Thanks' }));
    const out = await submitForm('enquiry', { email: 'a@b.co', [HoneypotField]: '' }, { page: '/contact' });
    expect(out).toEqual({ ok: true, status: 200, result: { ok: true, id: '7', message: 'Thanks' } });
    expect(fetchMock.mock.calls[0][0]).toBe('/_bbux/forms/enquiry');
    const init = sentInit();
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual({ email: 'a@b.co', [PageField]: '/contact' });
  });

  it('passes a filled honeypot through so the server can drop the bot', async () => {
    fetchMock.mockResolvedValue(json({ ok: true }));
    await submitForm('enquiry', { email: 'a@b.co', [HoneypotField]: 'spam' }, { page: '/' });
    expect(JSON.parse(sentInit().body as string)[HoneypotField]).toBe('spam');
  });

  it('sends multipart with bracket names when a file is present', async () => {
    fetchMock.mockResolvedValue(json({ ok: true }));
    const file = new File(['cv'], 'cv.pdf', { type: 'application/pdf' });
    await submitForm(
      'enquiry',
      { resume: file, jobs: [{ employer: 'Acme' }], tags: ['a', 'b'] },
      { page: '/apply', turnstileToken: 'tok' },
    );
    const init = sentInit();
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
    const fd = init.body as FormData;
    expect((fd.get('resume') as File).name).toBe('cv.pdf');
    expect(fd.get('jobs[0][employer]')).toBe('Acme');
    expect(fd.getAll('tags')).toEqual(['a', 'b']);
    expect(fd.get(PageField)).toBe('/apply');
    expect(fd.get(TurnstileField)).toBe('tok');
  });

  it('adds the turnstile token to a JSON body', async () => {
    fetchMock.mockResolvedValue(json({ ok: true }));
    await submitForm('enquiry', { email: 'a@b.co' }, { page: '/', turnstileToken: 'tok' });
    expect(JSON.parse(sentInit().body as string)[TurnstileField]).toBe('tok');
  });

  it('maps a 422 to field errors', async () => {
    fetchMock.mockResolvedValue(
      json({ ok: false, message: 'Please check the highlighted fields.', errors: { email: 'is required' } }, 422),
    );
    const out = await submitForm('enquiry', {}, { page: '/' });
    expect(out).toEqual({
      ok: false,
      status: 422,
      message: 'Please check the highlighted fields.',
      errors: { email: 'is required' },
    });
  });

  it('shows the too-many message on a 429', async () => {
    fetchMock.mockResolvedValue(new Response('slow down', { status: 429 }));
    const out = await submitForm('enquiry', {}, { page: '/' });
    expect(out).toMatchObject({ ok: false, status: 429, message: FORM_MESSAGES.tooMany });
  });

  it('reports a network failure without throwing', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    const out = await submitForm('enquiry', {}, { page: '/' });
    expect(out).toMatchObject({ ok: false, status: 0, message: FORM_MESSAGES.offline });
  });
});

describe('formDataOf', () => {
  it('nests groups and repeaters with bracket names', () => {
    const fd = formDataOf({ period: { from: '2020-01-01' }, jobs: [{ role: 'Dev' }, { role: 'Lead' }], skip: null });
    expect(fd.get('period[from]')).toBe('2020-01-01');
    expect(fd.get('jobs[1][role]')).toBe('Lead');
    expect(fd.has('skip')).toBe(false);
  });
});

describe('fetchForm', () => {
  it('parses the public form and keeps only a usable turnstile', async () => {
    fetchMock.mockResolvedValueOnce(json({ ...enquiry, turnstile: { siteKey: 'site-1' } }));
    expect(await fetchForm('enquiry')).toEqual({ ...enquiry, turnstile: { siteKey: 'site-1' } });
    fetchMock.mockResolvedValueOnce(json({ ...enquiry, turnstile: { siteKey: '' } }));
    expect((await fetchForm('enquiry'))?.turnstile).toBeUndefined();
  });

  it('returns null for a missing form', async () => {
    fetchMock.mockResolvedValue(json({ message: 'Form not found.' }, 404));
    expect(await fetchForm('nope')).toBeNull();
  });
});

describe('BbuxForm', () => {
  it('submits the form element with the honeypot and shows field errors', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? json({ ok: false, message: 'Please check the highlighted fields.', errors: { email: 'is required' } }, 422)
        : json(enquiry),
    );
    render(
      <BbuxForm formKey="enquiry" page="/contact">
        {({ errors, message }) => (
          <>
            <input name="email" aria-label="Email" defaultValue="" />
            {errors.email ? <span>email {errors.email}</span> : null}
            {message ? <p>{message}</p> : null}
            <button type="submit">Send</button>
          </>
        )}
      </BbuxForm>,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('email is required')).toBeInTheDocument();
    expect(screen.getByText('Please check the highlighted fields.')).toBeInTheDocument();
    const fd = sentInit().body as FormData;
    expect(fd.get(HoneypotField)).toBe('');
    expect(fd.get(PageField)).toBe('/contact');
  });

  it('blocks a send until Turnstile has a token', async () => {
    fetchMock.mockResolvedValue(json({ ...enquiry, turnstile: { siteKey: 'site-1' } }));
    window.turnstile = { render: vi.fn(() => 'w1'), remove: vi.fn() };
    render(
      <BbuxForm formKey="enquiry">
        {({ message }) => (
          <>
            {message ? <p>{message}</p> : null}
            <button type="submit">Send</button>
          </>
        )}
      </BbuxForm>,
    );
    await waitFor(() => expect(window.turnstile?.render).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(FORM_MESSAGES.spamCheck)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'POST')).toBe(false);
    delete window.turnstile;
  });
});

describe('formBlock', () => {
  it('lists forms from the keyless endpoint in the editor', () => {
    expect(formBlock.type).toBe('Form');
    expect(formBlock.fields.form).toMatchObject({ kind: 'choice', optionsUrl: FORMS_LIST_PATH });
    expect(FORMS_LIST_PATH).toBe('/_bbux/forms');
  });

  it('renders nothing until a form is chosen', () => {
    const { container } = render(<formBlock.component form="" heading="" submitLabel="Send" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the fields from the public form and shows the confirmation', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST' ? json({ ok: true, id: '9', message: 'Thanks, we will be in touch.' }) : json(enquiry),
    );
    const Block = defineFormBlock({ type: 'ContactForm' }).component;
    render(<Block form="enquiry" heading="Get in touch" submitLabel="Send it" />);
    expect(await screen.findByLabelText(/First name/)).toBeRequired();
    expect(screen.getByLabelText(/Email/)).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText(/Message/).tagName).toBe('TEXTAREA');
    expect(screen.getByLabelText(/Topic/).tagName).toBe('SELECT');
    expect(screen.getByLabelText(/Employer/)).toHaveAttribute('name', 'jobs[0][employer]');
    fireEvent.click(screen.getByRole('button', { name: 'Add a job' }));
    expect(screen.getAllByLabelText(/Employer/)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Send it' }));
    expect(await screen.findByText('Thanks, we will be in touch.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Get in touch' })).toBeInTheDocument();
  });

  it('labels a server error with the field name', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? json({ ok: false, message: 'Please check the highlighted fields.', errors: { 'jobs[0].employer': 'is required' } }, 422)
        : json(enquiry),
    );
    render(<formBlock.component form="enquiry" heading="" submitLabel="Send" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Employer is required')).toBeInTheDocument();
    expect(screen.getByLabelText(/Employer/)).toHaveAttribute('aria-invalid', 'true');
  });
});
