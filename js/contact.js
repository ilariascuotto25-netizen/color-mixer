/**
 * Contact form → Google Forms.
 *
 * The form is styled like the rest of Mixy and posts its answers straight into a Google Form,
 * so messages land in the form's Responses tab (and its linked Google Sheet).
 *
 * To connect it: in Google Forms open ⋮ → "Get pre-filled link", type anything in every field,
 * press "Get link" and copy it. The link contains the form ID and one `entry.123456` per field.
 */
const GOOGLE_FORM = {
  // https://docs.google.com/forms/d/e/<FORM_ID>/formResponse
  action: 'https://docs.google.com/forms/d/e/1FAIpQLSfTNBKq9i-vKXrVjBGU48d0uplbP6FD8BrZQFO5cpwux2BZ9w/formResponse',
  entries: {
    name: 'entry.52056733',
    email: 'entry.995481071',
    topic: 'entry.41595435',   // multiple choice: option text must match the <select> exactly
    message: 'entry.1987483849',
  },
};

const $ = (sel) => document.querySelector(sel);
const track = (name, data) => { try { window.umami?.track(name, data); } catch { /* never break the form */ } };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const form = $('#contact-form');
const status = $('#form-status');
const success = $('#contact-success');
const submit = form.querySelector('.contact-submit');

const rules = {
  name: (v) => (v.trim().length >= 2 ? '' : 'Add your name so I know who to reply to.'),
  email: (v) => (EMAIL_RE.test(v.trim()) ? '' : 'Enter an email like name@example.com.'),
  message: (v) => (v.trim().length >= 10 ? '' : 'Write a little more, at least 10 characters.'),
};

function showError(field, message) {
  const input = form.elements[field];
  const error = $(`#cf-${field}-error`);
  input.setAttribute('aria-invalid', String(Boolean(message)));
  error.textContent = message;
  error.hidden = !message;
}

function validate() {
  let firstInvalid = null;
  for (const [field, check] of Object.entries(rules)) {
    const message = check(form.elements[field].value);
    showError(field, message);
    if (message && !firstInvalid) firstInvalid = form.elements[field];
  }
  return firstInvalid;
}

// Clear an error as soon as the person fixes it; check on blur once they've typed something.
for (const field of Object.keys(rules)) {
  const input = form.elements[field];
  input.addEventListener('input', () => { if (input.getAttribute('aria-invalid') === 'true' && !rules[field](input.value)) showError(field, ''); });
  input.addEventListener('blur', () => { if (input.value) showError(field, rules[field](input.value)); });
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  status.textContent = '';
  const firstInvalid = validate();
  if (firstInvalid) { firstInvalid.focus(); return; }

  // A filled-in spam trap means a bot: pretend it worked and send nothing.
  if (form.elements.website.value) { done(); return; }

  if (!GOOGLE_FORM.action || Object.values(GOOGLE_FORM.entries).some((v) => !v)) {
    status.textContent = "The form isn't connected yet, so this message wasn't sent.";
    status.classList.add('is-error');
    return;
  }

  const body = new FormData();
  for (const [field, entry] of Object.entries(GOOGLE_FORM.entries)) body.append(entry, form.elements[field].value.trim());

  submit.disabled = true;
  submit.textContent = 'Sending…';
  try {
    // Google Forms doesn't allow reading the reply from another site (no-cors), so a finished
    // request counts as sent; only a network failure lands in catch.
    await fetch(GOOGLE_FORM.action, { method: 'POST', mode: 'no-cors', body });
    track('contact-sent', { topic: form.elements.topic.value });
    done();
  } catch {
    status.textContent = "Couldn't send your message. Check your connection and try again.";
    status.classList.add('is-error');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Send message';
  }
});

function done() {
  form.reset();
  form.hidden = true;
  success.hidden = false;
  success.focus();
}

$('#contact-again').addEventListener('click', () => {
  success.hidden = true;
  form.hidden = false;
  status.textContent = '';
  status.classList.remove('is-error');
  form.elements.name.focus();
});
