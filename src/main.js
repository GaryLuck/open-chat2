const API = '/api/openrouter';
const $ = (id) => document.getElementById(id);
const els = { model: $('model'), filter: $('filter'), caps: $('caps'), messages: $('messages'),
  previews: $('previews'), form: $('form'), input: $('input'), file: $('file'), send: $('send'), clear: $('clear') };

let models = [];
let history = []; // API-format messages
let pending = []; // data-URL images awaiting send

const modelInfo = () => models.find((m) => m.id === els.model.value);

async function loadModels() {
  try {
    const res = await fetch(`${API}/models`);
    if (!res.ok) throw new Error(await res.text());
    models = (await res.json()).data.sort((a, b) => a.id.localeCompare(b.id));
    renderModels();
    const saved = localStorage.getItem('model');
    if (saved && models.some((m) => m.id === saved)) els.model.value = saved;
    updateCaps();
  } catch (e) {
    addMessage('error', `Could not load models: ${e.message}`);
  }
}

function renderModels() {
  const q = els.filter.value.toLowerCase();
  const prev = els.model.value;
  els.model.replaceChildren(...models.filter((m) => m.id.toLowerCase().includes(q) || (m.name ?? '').toLowerCase().includes(q))
    .map((m) => new Option(m.name ? `${m.name} (${m.id})` : m.id, m.id)));
  if ([...els.model.options].some((o) => o.value === prev)) els.model.value = prev;
  updateCaps();
}

function updateCaps() {
  const a = modelInfo()?.architecture;
  els.caps.textContent = a ? `in: ${a.input_modalities?.join(', ')} → out: ${a.output_modalities?.join(', ')}` : '';
  if (els.model.value) localStorage.setItem('model', els.model.value);
}

function addMessage(role, text = '', media = []) {
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  if (text) div.append(text);
  for (const m of media) {
    const el = document.createElement(m.type === 'video' ? 'video' : 'img');
    el.src = m.url;
    if (m.type === 'video') { el.controls = true; el.preload = 'metadata'; }
    div.append(el);
  }
  els.messages.append(div);
  els.messages.scrollTop = els.messages.scrollHeight;
  return div;
}

const VIDEO_RE = /https?:\/\/[^\s)"']+\.(?:mp4|webm|mov)(?:\?[^\s)"']*)?/gi;

// Normalize an assistant message into { text, media[] } covering text, images and video.
function parseAssistant(msg) {
  const media = [];
  let text = '';
  const parts = Array.isArray(msg.content) ? msg.content : [{ type: 'text', text: msg.content ?? '' }];
  for (const p of parts) {
    if (p.type === 'text' || p.type === 'output_text') text += p.text ?? '';
    else if (p.type === 'image_url' && p.image_url?.url) media.push({ type: 'image', url: p.image_url.url });
    else if (p.type === 'video_url' && p.video_url?.url) media.push({ type: 'video', url: p.video_url.url });
  }
  for (const i of msg.images ?? []) if (i.image_url?.url) media.push({ type: 'image', url: i.image_url.url });
  for (const v of msg.videos ?? []) if (v.video_url?.url ?? v.url) media.push({ type: 'video', url: v.video_url?.url ?? v.url });
  for (const url of text.match(VIDEO_RE) ?? []) if (!media.some((m) => m.url === url)) media.push({ type: 'video', url });
  return { text: text.trim(), media };
}

async function send() {
  const text = els.input.value.trim();
  if ((!text && !pending.length) || !els.model.value) return;
  const info = modelInfo();
  const content = [...(text ? [{ type: 'text', text }] : []),
    ...pending.map((url) => ({ type: 'image_url', image_url: { url } }))];
  addMessage('user', text, pending.map((url) => ({ type: 'image', url })));
  history.push({ role: 'user', content });
  els.input.value = ''; pending = []; renderPreviews();

  const out = info?.architecture?.output_modalities ?? ['text'];
  const body = { model: els.model.value, messages: history };
  if (out.includes('image')) body.modalities = out.includes('text') ? ['image', 'text'] : ['image'];

  els.send.disabled = true;
  const wait = addMessage('assistant', '…');
  try {
    const res = await fetch(`${API}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error?.message ?? `HTTP ${res.status}`);
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new Error('Empty response');
    const { text: reply, media } = parseAssistant(msg);
    wait.remove();
    addMessage('assistant', reply || (media.length ? '' : '(no content)'), media);
    history.push({ role: 'assistant', content: reply || '(media)' }); // don't resend large generated media
  } catch (e) {
    wait.remove();
    history.pop();
    addMessage('error', e.message);
  } finally {
    els.send.disabled = false;
    els.input.focus();
  }
}

function renderPreviews() {
  els.previews.replaceChildren(...pending.map((url, i) => {
    const img = new Image(); img.src = url; img.title = 'Click to remove';
    img.onclick = () => { pending.splice(i, 1); renderPreviews(); };
    return img;
  }));
}

const readFile = (f) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
async function addFiles(files) {
  for (const f of files) if (f.type.startsWith('image/')) pending.push(await readFile(f));
  renderPreviews();
}

els.filter.oninput = renderModels;
els.model.onchange = updateCaps;
els.file.onchange = async () => { await addFiles(els.file.files); els.file.value = ''; };
els.input.addEventListener('paste', (e) => addFiles(e.clipboardData.files));
els.form.onsubmit = (e) => { e.preventDefault(); send(); };
els.input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
els.clear.onclick = () => { history = []; pending = []; renderPreviews(); els.messages.replaceChildren(); };

loadModels();
