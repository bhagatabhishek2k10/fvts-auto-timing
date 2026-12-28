const BLOB_API = 'https://blob.vercel-storage.com';
const PREFIX = 'fvts-db/';

const ALLOWED_KEYS = new Set([
    'fvts_accounts_v1',
    'fvts_timing_overrides_v1',
    'fvts_custom_routes_v1',
    'fvts_custom_trips_v1',
    'fvts_trip_status_overrides_v1',
    'fvts_driver_live_status_v1',
    'fvts_ride_requests_v1'
]);

module.exports = async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) {
        return res.status(500).json({ ok: false, error: 'BLOB_READ_WRITE_TOKEN not configured' });
    }

    try {
        if (req.method === 'GET') {
            const listRes = await fetch(`${BLOB_API}?prefix=${encodeURIComponent(PREFIX)}`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'x-api-version': '7'
                }
            });
            if (!listRes.ok) {
                const txt = await listRes.text();
                return res.status(listRes.status).json({ ok: false, error: txt });
            }

            const { blobs = [] } = await listRes.json();
            const data = {};

            await Promise.all(
                blobs.map(async (blob) => {
                    const key = blob.pathname.replace(PREFIX, '').replace(/\.json$/, '');
                    if (!ALLOWED_KEYS.has(key)) return;
                    const r = await fetch(`${blob.url}?t=${Date.now()}`, { cache: 'no-store' });
                    if (r.ok) {
                        data[key] = await r.json();
                    }
                })
            );

            return res.status(200).json({ ok: true, data });
        }

        if (req.method === 'POST') {
            const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
            const { key, value } = body;

            if (!ALLOWED_KEYS.has(key)) {
                return res.status(400).json({ ok: false, error: 'Invalid storage key' });
            }

            const putRes = await fetch(`${BLOB_API}/${PREFIX}${key}.json`, {
                method: 'PUT',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'x-api-version': '7',
                    'x-content-type': 'application/json',
                    'x-add-random-suffix': '0',
                    'x-allow-overwrite': '1',
                    'x-cache-control-max-age': '0'
                },
                body: JSON.stringify(value)
            });

            if (!putRes.ok) {
                const txt = await putRes.text();
                return res.status(putRes.status).json({ ok: false, error: txt });
            }

            const result = await putRes.json();
            return res.status(200).json({ ok: true, key, url: result.url });
        }

        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ ok: false, error: 'Method not allowed' });
    } catch (err) {
        return res.status(500).json({ ok: false, error: err.message || 'Server error' });
    }
};
