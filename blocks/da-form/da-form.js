/*
 * A structured content record (Experience Workspace stores it as a da-form block). A record has no
 * page of its own: its layout is the app that shows it. SC Onboard's front door says which of its
 * pages shows this record; the layout view shows that page (preview tier, the record outlined).
 * A record no page shows is laid out as its fields. The record's own rows stay in the block, hidden.
 */
const WHERE = 'https://sc-onboard-frontdoor.compass-xsc.workers.dev/.sc-frontdoor/where';

/** org/site from an Edge Delivery host (main--<site>--<org>.aem.page, .aem.live, .ue.da.live). */
export function siteOf(hostname) {
  const [ref, site, rest] = hostname.split('--');
  const org = rest?.split('.')[0];
  const ok = (s) => /^[a-z0-9-]{1,63}$/.test(s ?? '');
  return ok(ref) && ok(site) && ok(org) ? `${org}/${site}` : null;
}

/** The record's fields as [name, text] pairs, from the block's rows; the schema row is left out. */
export function fieldsOf(block) {
  return [...block.children]
    .map((row) => [...row.children].map((cell) => cell.textContent.trim()))
    .filter(([name, value]) => name && name !== 'x-schema-name' && value !== undefined)
    .map(([name, value]) => [name, value]);
}

async function pageFor(site, path) {
  try {
    const res = await fetch(`${WHERE}?site=${encodeURIComponent(site)}&path=${encodeURIComponent(path)}&only=1`);
    if (!res.ok) return null;
    const { url } = await res.json();
    return /^https:\/\/[a-z0-9.-]+\//.test(url ?? '') ? url : null;
  } catch {
    return null;
  }
}

function fieldList(fields) {
  const dl = document.createElement('dl');
  dl.className = 'da-form-fields';
  fields.forEach(([name, value]) => {
    const dt = document.createElement('dt');
    dt.textContent = name;
    const dd = document.createElement('dd');
    dd.textContent = value;
    dl.append(dt, dd);
  });
  return dl;
}

export default async function decorate(block) {
  const main = block.closest('main');
  // the page is the record: its other block (a table named after its type) holds its values
  const typed = [...(main?.querySelectorAll('.block:not(.da-form)') ?? [])].flatMap(fieldsOf);
  const fields = typed.length ? typed : fieldsOf(block);
  [...block.children].forEach((row) => { row.hidden = true; });
  const wrapper = block.closest('main > div > div') ?? block;
  main?.querySelectorAll(':scope > div > div').forEach((el) => { if (el !== wrapper) el.hidden = true; });
  const site = siteOf(window.location.hostname);
  const path = window.location.pathname.replace(/\.html$/, '');
  const url = site ? await pageFor(site, path) : null;
  if (!url) {
    block.append(fieldList(fields));
    return;
  }
  const frame = document.createElement('iframe');
  frame.className = 'da-form-app';
  frame.src = url;
  frame.title = fields.find(([name]) => name === 'title')?.[1] || path;
  // the app's page shows the record alone and says how tall it is: the frame fits it
  const from = new URL(url).origin;
  window.addEventListener('message', (e) => {
    if (e.origin !== from || e.source !== frame.contentWindow) return;
    const h = e.data?.scRecordHeight;
    if (Number.isFinite(h)) frame.style.height = `${Math.min(Math.max(h, 120), 4000)}px`;
  });
  // the record as it is now in the editor (saved, not yet previewed): the app shows these values
  const values = Object.fromEntries(fields);
  const send = () => frame.contentWindow?.postMessage({ scRecordValues: { path, values } }, from);
  frame.addEventListener('load', () => { [0, 1500, 4500].forEach((ms) => setTimeout(send, ms)); });
  block.append(frame);
}
