import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// Beacon's Google Ads account. From Sep 30 to Oct 13, 2026 the call snippet pointed at
// AW-726943250, which is the Naples Shutter account, so calls from this page counted for
// neither business and Beacon's own "Call ((830) 364-4591)" action recorded nothing.
const ADS_ID = 'AW-16673765845';
const CALL_LABEL = '4h04CM2734sdENXz1Y4-';
const LEAD_LABEL = 'cNjoCN3wx8EcENXz1Y4-';
const PHONE = '(830) 364-4591';

const formJs = await readFile(new URL('./dist/form.js', import.meta.url), 'utf8');
// GA4: until 2026-10-27 these pages loaded only the Ads tag, so the ad traffic they carry
// was missing from beaconblinds.com's GA4 property. Only the production host sends to it.
const GA4 = 'G-L2T4RG7EZ1';
const NOT_PRODUCTION = ['beaconblindsland.netlify.app', 'deploy-preview-7--beaconblindsland.netlify.app', '69a1b2c3d4e5f6--beaconblindsland.netlify.app', 'localhost', '127.0.0.1', 'beaconblinds.com', 'go.beaconblinds.com.evil.example'];
for (const page of ['index.html', 'exterior-shades/index.html']) {
const html = await readFile(new URL(`./dist/${page}`, import.meta.url), 'utf8');
const head = html.slice(0, html.indexOf('</head>'));
const body = html.slice(html.indexOf('<body'));

test(`${page}: loads and configures only Beacon's Google Ads account`, () => {
  assert.ok(head.includes(`<script async src="https://www.googletagmanager.com/gtag/js?id=${ADS_ID}"></script>`));
  assert.ok(head.includes(`gtag('config', '${ADS_ID}');`));
  const ids = new Set([...html.matchAll(/AW-\d+/g), ...formJs.matchAll(/AW-\d+/g)].map((m) => m[0]));
  assert.deepEqual([...ids], [ADS_ID]);
});

test(`${page}: GA4 is configured after the Ads tag on the production host only`, () => {
  const configs = hostname => {
    const context = {location: {hostname}, Date};
    context.window = context;
    vm.runInNewContext(head.match(/<script>([\s\S]*?)<\/script>/)[1], context);
    return Array.from(context.dataLayer, args => Array.from(args)).filter(([command]) => command === 'config').map(([, id]) => id);
  };
  assert.deepEqual(configs('go.beaconblinds.com'), [ADS_ID, `${ADS_ID}/${CALL_LABEL}`, GA4]);
  for (const hostname of NOT_PRODUCTION) assert.deepEqual(configs(hostname), [ADS_ID, `${ADS_ID}/${CALL_LABEL}`], hostname);
});

test(`${page}: phone calls go to Beacon's "Call ((830) 364-4591)" action`, () => {
  assert.match(head, new RegExp(`gtag\\('config', '${ADS_ID}/${CALL_LABEL}', \\{\\s*'phone_conversion_number': '\\(830\\) 364-4591'\\s*\\}\\);`));
});

test(`${page}: every number matches the call-tracking string exactly`, () => {
  // Google swaps only text identical to phone_conversion_number; any other format keeps the
  // real number and the call goes uncounted.
  const text = body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
  const shown = text.match(/\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}/g) ?? [];
  assert.ok(shown.length > 0);
  assert.deepEqual([...new Set(shown)], [PHONE]);
  assert.deepEqual([...new Set(html.match(/href="tel:[^"]*"/g))], ['href="tel:+18303644591"']);
});
}

test('the lead form still reports to Beacon\'s Submit Lead Form action', () => {
  assert.ok(formJs.includes(`const LEAD_CONVERSION = '${ADS_ID}/${LEAD_LABEL}';`));
});

// Runs form.js against a stub page, submits once, and returns every gtag call. By default the
// Turnstile script fails to load; pass a `turnstile` stub to have it load instead.
async function submitForm({hostname, search, ok = true, body = {success: true}, turnstile, sent = [], scripts = [], clock = {now: 0}, beforeSubmit = () => {}, fullName, deferHumanCheck = false, observerAvailable = true, product = 'motorized-shades', placed = {before: [], after: [], scrolled: []}, focusInForm = true} = {}) {
  const values = {firstName: 'Jane', lastName: 'Doe', phone: '(830) 555-0100', email: 'jane@example.com', product};
  if (fullName !== undefined) {
    delete values.firstName; delete values.lastName; values.fullName = fullName;
  }
  const node = () => ({hidden: true, textContent: '', disabled: false, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, addEventListener() {}, focus() {}, before: (...nodes) => placed.before.push(...nodes), after: (...nodes) => placed.after.push(...nodes)});
  // What form.js creates: the Turnstile container and its note.
  const element = tag => {
    const classes = new Set();
    const el = {
      tag, className: '', textContent: '', attributes: {},
      setAttribute(name, value) { el.attributes[name] = value; },
      classList: {add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name)},
      scrollIntoView(options) { placed.scrolled.push([el.className, options]); },
    };
    return el;
  };
  const elements = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {...node(), value, validity: {valid: true}}]));
  const listeners = {};
  const form = {...node(), elements, dataset: {deferHumanCheck: String(deferHumanCheck)}, querySelector: node, addEventListener: (name, callback) => { listeners[name] = callback; }, reset() {}, contains: target => target === 'field-in-form'};
  const calls = [];
  const window = {gtag: (...args) => calls.push(args), location: {hostname, pathname: '/', search}};
  let approach;
  vm.runInNewContext(formJs, {
    window,
    URLSearchParams,
    IntersectionObserver: observerAvailable ? class {
      constructor(callback) { approach = () => callback([{isIntersecting: true}]); }
      observe() {}
      disconnect() {}
    } : undefined,
    document: {
      querySelector: selector => selector === '#consultation-form' ? form : node(),
      // A field inside the form has focus, or (focusInForm: false) the visitor is still reading.
      activeElement: focusInForm ? 'field-in-form' : 'body',
      createElement: element,
      head: {append: script => {
        scripts.push(script.src);
        queueMicrotask(() => { if (turnstile) { window.turnstile = turnstile; window.onTurnstileLoad(); } else script.onerror(); });
      }},
    },
    FormData: class { *[Symbol.iterator]() { yield* Object.entries(values); } },
    fetch: async (url, init) => { sent.push(JSON.parse(init.body)); return {ok, json: async () => body}; },
    AbortSignal: {timeout: () => undefined},
    // form.js's own waits (the 8-second wait for a Turnstile token) run instantly here.
    globalThis: {}, TextEncoder, Uint8Array, setTimeout: callback => setImmediate(callback),
    Date: {now: () => clock.now},
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  await beforeSubmit({approach: () => approach?.(), focus: () => listeners.focusin?.()});
  await listeners.submit({preventDefault() {}});
  await new Promise(resolve => setTimeout(resolve, 0));
  return JSON.parse(JSON.stringify(calls));
}

test('deferred interior verification waits until the form approaches, then loads only once', async () => {
  const scripts = [], sent = [];
  const widget = staleWidget();
  await submitForm({hostname: 'go.beaconblinds.com', fullName: 'Jane Smith', deferHumanCheck: true,
    turnstile: widget.turnstile, scripts, sent,
    beforeSubmit({approach, focus}) {
      assert.equal(scripts.length, 0);
      approach(); focus(); approach();
      assert.equal(scripts.length, 1);
    }});
  assert.equal(sent[0]['cf-turnstile-response'], 'token-1');
});

test('keyboard focus starts deferred verification before submission', async () => {
  const scripts = [], sent = [];
  const widget = staleWidget();
  await submitForm({hostname: 'go.beaconblinds.com', fullName: 'Jane Smith', deferHumanCheck: true,
    turnstile: widget.turnstile, scripts, sent,
    beforeSubmit({focus}) { assert.equal(scripts.length, 0); focus(); assert.equal(scripts.length, 1); }});
  assert.equal(sent[0]['cf-turnstile-response'], 'token-1');
});

test('direct submission starts deferred verification and waits for its token', async () => {
  const scripts = [], sent = [];
  const widget = staleWidget();
  await submitForm({hostname: 'go.beaconblinds.com', fullName: 'Jane Smith', deferHumanCheck: true,
    turnstile: widget.turnstile, scripts, sent,
    beforeSubmit() { assert.equal(scripts.length, 0); }});
  assert.equal(scripts.length, 1);
  assert.equal(sent[0]['cf-turnstile-response'], 'token-1');
});

test('deferred verification does not submit or track a lead while an interactive check is pending', async () => {
  const sent = [];
  const turnstile = {render: (container, options) => { options['before-interactive-callback'](); return 'w1'; }, getResponse: () => '', reset() {}};
  const calls = await submitForm({hostname: 'go.beaconblinds.com', fullName: 'Jane Smith', deferHumanCheck: true, turnstile, sent});
  assert.deepEqual(calls, []);
  assert.equal(sent.length, 0);
});

test('browsers without IntersectionObserver initialize verification immediately', async () => {
  const scripts = [], sent = [];
  const widget = staleWidget();
  await submitForm({hostname: 'go.beaconblinds.com', fullName: 'Jane Smith', deferHumanCheck: true,
    observerAvailable: false, turnstile: widget.turnstile, scripts, sent,
    beforeSubmit() { assert.equal(scripts.length, 1); }});
  assert.equal(sent[0]['cf-turnstile-response'], 'token-1');
});

test('Turnstile: the live key only on go.beaconblinds.com, the token sent and the widget reset', async () => {
  for (const [hostname, sitekey] of [['go.beaconblinds.com', '0x4AAAAAAF2pY6JkEWdgaHa3'], ...NOT_PRODUCTION.map(host => [host, '1x00000000000000000000AA'])]) {
    const rendered = [];
    let resets = 0;
    const sent = [];
    const scripts = [];
    const turnstile = {render: (container, options) => { rendered.push(options); return 'w1'; }, getResponse: () => 'token-1', reset: () => { resets++; }};
    await submitForm({hostname, turnstile, sent, scripts});
    assert.deepEqual(scripts, ['https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad']);
    assert.equal(rendered[0].sitekey, sitekey, hostname);
    assert.equal(rendered[0].size, 'flexible');
    assert.equal(rendered[0].appearance, 'interaction-only');
    assert.equal(sent[0]['cf-turnstile-response'], 'token-1');
    assert.equal(resets, 1);
  }
});

// A stub widget that issues `token-N` and counts resets; each reset issues the next token.
function staleWidget({expired = false} = {}) {
  const state = {resets: 0, options: null, token: 'token-1', expired};
  state.turnstile = {
    render: (container, options) => { state.options = options; options.callback(state.token); return 'w1'; },
    getResponse: () => state.token,
    isExpired: () => state.expired,
    reset: () => { state.resets++; state.expired = false; state.token = `token-${state.resets + 1}`; state.options.callback(state.token); },
  };
  return state;
}

test('Turnstile: an expired token is swapped for a fresh one before sending', async () => {
  const widget = staleWidget({expired: true});
  const sent = [];
  await submitForm({hostname: 'go.beaconblinds.com', turnstile: widget.turnstile, sent});
  assert.equal(widget.options['refresh-expired'], 'auto');
  assert.equal(sent[0]['cf-turnstile-response'], 'token-2');
  assert.equal(widget.resets, 2); // once before sending, once after
});

test('Turnstile: a token older than 270 s is swapped for a fresh one; a newer one is kept', async () => {
  for (const [age, expected] of [[271000, 'token-2'], [200000, 'token-1']]) {
    const widget = staleWidget();
    const sent = [];
    const clock = {now: 1000};
    await submitForm({hostname: 'go.beaconblinds.com', turnstile: widget.turnstile, sent, clock, beforeSubmit: () => { clock.now += age; }});
    assert.equal(sent[0]['cf-turnstile-response'], expected, `age ${age}`);
  }
});

test('Turnstile: no lead is sent while Cloudflare is asking for a tick', async () => {
  const sent = [];
  const turnstile = {render: (container, options) => { options['before-interactive-callback'](); return 'w1'; }, getResponse: () => '', reset() {}};
  assert.deepEqual(await submitForm({hostname: 'go.beaconblinds.com', turnstile, sent}), []);
  assert.equal(sent.length, 0);
});

test('Turnstile: the widget goes below the submit button, still in the form, with a note shown only during a challenge', async () => {
  // Above the button, a challenge appearing (about 65 px) pushed the button down after the page
  // had settled: a layout shift the visitor didn't cause.
  let options;
  const placed = {before: [], after: [], scrolled: []};
  const turnstile = {render: (container, o) => { options = o; o['before-interactive-callback'](); return 'w1'; }, getResponse: () => '', reset() {}};
  await submitForm({hostname: 'go.beaconblinds.com', fullName: 'Jane Smith', turnstile, placed, focusInForm: true});
  assert.deepEqual(placed.before, []);
  assert.deepEqual(placed.after.map(el => el.className), ['lead-form-turnstile-note', 'lead-form-turnstile']);
  const [note, container] = placed.after;
  assert.equal(note.tag, 'p');
  assert.equal(note.attributes['aria-live'], 'polite');
  assert.equal(note.textContent, 'One quick check: tick the box below the button.');
  assert.ok(container.classList.contains('is-interactive'));
  assert.equal(JSON.stringify(placed.scrolled), JSON.stringify([['lead-form-turnstile', {block: 'nearest'}]]));
  // The challenge leaves interactive mode: "Checking…", not an empty note, so the box below
  // doesn't jump up; the widget keeps its spacing. Cloudflare's success callback then says "Thanks".
  options['after-interactive-callback']();
  assert.equal(note.textContent, 'Checking…');
  assert.ok(container.classList.contains('is-interactive'));
  options.callback('token-ok');
  assert.equal(note.textContent, 'Thanks — check complete.');
  assert.ok(container.classList.contains('is-interactive'));
});

test('Turnstile: a failed send, an expired token or an error clears the note and spacing; a new challenge shows the tick note again', async () => {
  let options;
  let token = '';
  const placed = {before: [], after: [], scrolled: []};
  const turnstile = {
    render: (container, o) => { options = o; o['before-interactive-callback'](); return 'w1'; },
    getResponse: () => token, isExpired: () => false,
    // Like Cloudflare after a reset: a fresh token arrives through the success callback.
    reset() { token = 'token-2'; options.callback(token); },
  };
  let note, container;
  await submitForm({hostname: 'go.beaconblinds.com', fullName: 'Jane Smith', turnstile, placed, ok: false, body: {error: 'Not sent'},
    beforeSubmit() {
      [note, container] = placed.after;
      options['after-interactive-callback']();
      token = 'token-1';
      options.callback(token);
      assert.equal(note.textContent, 'Thanks — check complete.');
    }});
  // The send failed, so form.js reset the widget. The note was cleared first, so the fresh token
  // doesn't bring "Thanks" back next to the error.
  const cleared = () => { assert.equal(note.textContent, ''); assert.ok(!container.classList.contains('is-interactive')); };
  cleared();
  options['before-interactive-callback']();
  assert.equal(note.textContent, 'One quick check: tick the box below the button.');
  assert.ok(container.classList.contains('is-interactive'));
  options['expired-callback']();
  cleared();
  options['before-interactive-callback']();
  options['error-callback']();
  cleared();
});

test('Turnstile: a challenge that appears while the visitor is not in the form shows the note but does not scroll the page', async () => {
  // Scrolling on its own while someone is still reading is a layout shift they didn't cause.
  const placed = {before: [], after: [], scrolled: []};
  const turnstile = {render: (container, o) => { o['before-interactive-callback'](); return 'w1'; }, getResponse: () => '', reset() {}};
  await submitForm({hostname: 'go.beaconblinds.com', fullName: 'Jane Smith', turnstile, placed, focusInForm: false});
  const [note, container] = placed.after;
  assert.equal(note.textContent, 'One quick check: tick the box below the button.');
  assert.ok(container.classList.contains('is-interactive'));
  assert.deepEqual(placed.scrolled, []);
});

test('Turnstile: without a challenge the note stays empty and nothing scrolls', async () => {
  const placed = {before: [], after: [], scrolled: []};
  await submitForm({hostname: 'go.beaconblinds.com', turnstile: staleWidget().turnstile, placed});
  assert.equal(placed.after[0].textContent, '');
  assert.deepEqual(placed.scrolled, []);
});

test('the Turnstile styles give the widget a small gap below the button only once it shows', async () => {
  const css = await readFile(new URL('./dist/beacon.css', import.meta.url), 'utf8');
  assert.match(css, /\.lead-form-turnstile\.is-interactive\{margin-top:8px;min-height:65px\}/);
  assert.match(css, /\.hardwood-form \.lead-form-turnstile-note:empty\{margin:0\}/);
  assert.doesNotMatch(css, /\.lead-form-turnstile\{margin-top/);
});

test('Turnstile: a failed script still sends the lead, with an empty token', async () => {
  const sent = [];
  await submitForm({hostname: 'go.beaconblinds.com', sent});
  assert.equal(sent.length, 1);
  assert.equal(sent[0]['cf-turnstile-response'], '');
});

test('an accepted lead on the production host sends one generate_lead to GA4, before user data', async () => {
  const calls = await submitForm({hostname: 'go.beaconblinds.com'});
  assert.deepEqual(calls[0], ['event', 'generate_lead', {send_to: GA4, form_name: 'Motorized shades landing page consultation', source_page: '/'}]);
  assert.equal(calls.filter(([, name]) => name === 'generate_lead').length, 1);
  assert.equal(calls.filter(([, name]) => name === 'conversion').length, 1);
  assert.doesNotMatch(JSON.stringify(calls[0]), /jane|830/i);
});

test('GA4 gets no lead event for a rejected (honeypot) submission or off the production host', async () => {
  // consultation.mjs answers a filled honeypot with a 400, so nothing is reported.
  assert.deepEqual(await submitForm({hostname: 'go.beaconblinds.com', ok: false, body: {success: false, error: 'Unable to submit this request.'}}), []);
  for (const hostname of NOT_PRODUCTION) {
    const calls = await submitForm({hostname});
    assert.deepEqual(calls.filter(([, name]) => name === 'generate_lead'), [], hostname);
    assert.equal(calls.filter(([, name]) => name === 'conversion').length, 1, hostname);
  }
});

// Single-field interior form still sends the established split-name API payload.
test('full name: normalizes spaces and preserves compound names in the payload', async () => {
  const sent = [];
  const calls = await submitForm({hostname: 'go.beaconblinds.com', fullName: '  María   de la Cruz  ', sent});
  assert.equal(sent.length, 1);
  assert.equal(sent[0].firstName, 'María');
  assert.equal(sent[0].lastName, 'de la Cruz');
  assert.equal('fullName' in sent[0], false);
  assert.equal(sent[0].smsConsent, false);
  assert.equal(calls.filter(([, event]) => event === 'conversion').length, 1);
});

test('full name: incomplete or overlong names do not submit or count conversions', async () => {
  for (const fullName of ['', '   ', 'Jane', 'a'.repeat(101) + ' Smith', 'Jane ' + 'a'.repeat(101)]) {
    const sent = [];
    assert.deepEqual(await submitForm({hostname: 'go.beaconblinds.com', fullName, sent}), []);
    assert.equal(sent.length, 0);
  }
});

test('exterior full name: split into the same firstName/lastName, exterior form name kept', async () => {
  const sent = [];
  const calls = await submitForm({hostname: 'go.beaconblinds.com', fullName: ' Ana  de la Cruz ', product: 'exterior-shades', sent});
  assert.equal(sent.length, 1);
  assert.equal(sent[0].firstName, 'Ana');
  assert.equal(sent[0].lastName, 'de la Cruz');
  assert.equal(sent[0].product, 'exterior-shades');
  assert.equal('fullName' in sent[0], false);
  const conversions = calls.filter(([, event]) => event === 'conversion');
  assert.equal(conversions.length, 1);
  assert.equal(conversions[0][2].form_name, 'Exterior shades landing page consultation');
});

test('full name: rejected submissions do not count conversions', async () => {
  assert.deepEqual(await submitForm({hostname: 'go.beaconblinds.com', fullName: 'Jane Smith', ok: false, body: {success:false, error:'Unable to submit this request.'}}), []);
});

test('the lead conversion carries the GHL contact id as transaction_id', async () => {
  const withId = await submitForm({hostname: 'go.beaconblinds.com', body: {success: true, contactId: 'abc123'}});
  const conversion = withId.find(([, name]) => name === 'conversion');
  assert.equal(conversion[2].transaction_id, 'lead_abc123');
  // An older function without the id still reports the lead, just without the id.
  const withoutId = await submitForm({hostname: 'go.beaconblinds.com'});
  assert.equal(withoutId.find(([, name]) => name === 'conversion')[2].transaction_id, undefined);
});

test('the form sends the known ad values from the address, and nothing when there are none', async () => {
  const sent = [];
  await submitForm({hostname: 'localhost', sent, search: '?utm_term=motorized+shades&gclid=Cj0-1&gbraid=&email=x%40example.com&utm_campaign=' + 'c'.repeat(400)});
  await submitForm({hostname: 'localhost', sent, search: ''});
  assert.deepEqual(sent[0].adClick, {utm_term: 'motorized shades', gclid: 'Cj0-1', utm_campaign: 'c'.repeat(200)});
  assert.equal('adClick' in sent[1], false);
});
