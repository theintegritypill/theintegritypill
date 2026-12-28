// Vercel serverless function — POST /api/subscribe
//
// Two things happen with every sign-up:
//   1. MailerLite: he's added to the group below. Needs MAILERLITE_API_TOKEN in Vercel's environment variables.
//   2. Jonathan gets an email with his name and address, through menbuiltformore.com's own email set-up
//      (netlify/functions/integrity-pill.mjs in the menbuiltformore-site repo). No key is needed here.
// The man sees "You're on the list" if at least one of the two worked, so a sign-up is never lost because one of them is down.
// The token never reaches the browser: the client only ever sees the JSON response { ok: true|false }.

const MAILERLITE_GROUP_ID = '196822197533148252'; // "Integrity Pill — Early Access"
const NOTIFY_URL = 'https://www.menbuiltformore.com/integrity-pill-signup';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const post = (url, body, headers) => fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', ...headers },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(4500)
});

async function addToMailerLite(firstname, email) {
  const token = process.env.MAILERLITE_API_TOKEN;
  if (!token) {
    console.error('subscribe: MAILERLITE_API_TOKEN is not set');
    return false;
  }
  try {
    // MailerLite upserts subscribers by email — an existing subscriber gets
    // its fields/groups updated rather than causing a duplicate or an error.
    const res = await post('https://connect.mailerlite.com/api/subscribers',
      { email, fields: { name: firstname }, groups: [MAILERLITE_GROUP_ID] },
      { 'Authorization': `Bearer ${token}` });
    if (!res.ok) console.error('subscribe: MailerLite error', res.status, await res.text().catch(() => ''));
    return res.ok;
  } catch (err) {
    console.error('subscribe: MailerLite request failed', err);
    return false;
  }
}

async function tellJonathan(firstname, email, listed) {
  try {
    const res = await post(NOTIFY_URL, { firstname, email, list: listed ? 'added' : 'failed' });
    if (!res.ok) console.error('subscribe: the email to Jonathan was refused', res.status);
    return res.ok;
  } catch (err) {
    console.error('subscribe: the email to Jonathan failed', err);
    return false;
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  const firstname = typeof body.firstname === 'string' ? body.firstname.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';

  if (!firstname || !email || !EMAIL_RE.test(email)) {
    return res.status(400).json({ ok: false, error: 'invalid_input' });
  }
  // the "website" field is hidden from people. Only a bot fills it in: it gets a yes, and nothing happens.
  if (body.website) return res.status(200).json({ ok: true });

  const listed = await addToMailerLite(firstname, email);
  const told = await tellJonathan(firstname, email, listed);
  return listed || told ? res.status(200).json({ ok: true }) : res.status(502).json({ ok: false, error: 'subscribe_failed' });
};
