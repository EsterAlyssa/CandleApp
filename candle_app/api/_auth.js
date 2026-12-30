// ===================================================
// _AUTH.JS - Accesso alle API (il "_" evita che Vercel lo pubblichi come endpoint)
// L'utente si ricava SOLO dal token firmato: mai da un user_id mandato dal client.
// ===================================================
import jwt from 'jsonwebtoken';

const TOKEN_TTL = '90d';
const RENEW_AFTER_S = 24 * 60 * 60; // rinnovo al massimo una volta al giorno

export function signToken(user) {
    return jwt.sign({ id: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: TOKEN_TTL });
}

// Ritorna l'id dell'utente, oppure risponde 401 e ritorna null.
// Chi usa l'app riceve un token nuovo, così non deve rifare l'accesso.
export function requireUser(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const match = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    try {
        const payload = jwt.verify(match[1], process.env.JWT_SECRET, { algorithms: ['HS256'] });
        if (!payload.id) throw new Error('Token senza utente');
        if (Date.now() / 1000 - payload.iat > RENEW_AFTER_S) res.setHeader('X-Candle-Token', signToken(payload));
        return String(payload.id);
    } catch (e) {
        res.status(401).json({ error: "Accesso richiesto" });
        return null;
    }
}
