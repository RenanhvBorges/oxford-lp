// Envia o PageView da LP para a API de Conversões da OpenAI Ads (server-side).
// O navegador dispara o mesmo evento pelo Pixel com o mesmo event_id, e a OpenAI deduplica.
//
// Variável de ambiente (Vercel → Settings → Environment Variables):
//   OPENAI_ADS_API_KEY  chave da API de Conversões (sk-svcacct-...). Nunca vai para o código.
//   OPENAI_ADS_PIXEL_ID opcional: ID do pixel (padrão: o da LP)

const PIXEL_ID = process.env.OPENAI_ADS_PIXEL_ID || 'Lw1xDGLgEFgx2eCLDUugdJ';
const ALLOWED_HOSTS = ['oxfordmkt.com', 'www.oxfordmkt.com'];

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const key = process.env.OPENAI_ADS_API_KEY;
  if (!key) return res.status(500).json({ ok: false, error: 'not_configured' });

  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body || {};
  const eventId = String(body.event_id || '').slice(0, 128);
  let sourceUrl;
  try {
    const u = new URL(String(body.source_url || ''));
    const local = u.hostname === 'localhost' || u.hostname.endsWith('.vercel.app');
    if (!ALLOWED_HOSTS.includes(u.hostname) && !local) throw new Error('host');
    sourceUrl = u.origin + u.pathname;
  } catch (e) {
    return res.status(400).json({ ok: false, error: 'invalid_source_url' });
  }
  if (!eventId) return res.status(400).json({ ok: false, error: 'missing_event_id' });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const event = {
    id: eventId,
    type: 'page_viewed',
    timestamp_ms: Date.now(),
    source_url: sourceUrl,
    action_source: 'web',
    data: { type: 'contents' },
  };
  const oppref = typeof body.oppref === 'string' ? body.oppref.trim().slice(0, 500) : '';
  if (oppref) event.oppref = oppref;
  const user = {};
  if (ip) user.ip_address = ip;
  if (req.headers['user-agent']) user.user_agent = String(req.headers['user-agent']).slice(0, 500);
  if (Object.keys(user).length) event.user = user;

  try {
    const r = await fetch('https://bzr.openai.com/v1/events?pid=' + encodeURIComponent(PIXEL_ID), {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ validate_only: false, events: [event] }),
    });
    if (!r.ok) {
      console.error('oai-event', r.status, (await r.text()).slice(0, 300));
      return res.status(502).json({ ok: false });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('oai-event', e && e.message);
    return res.status(502).json({ ok: false });
  }
};

function safeParse(s) {
  try { return JSON.parse(s); } catch (e) { return {}; }
}
