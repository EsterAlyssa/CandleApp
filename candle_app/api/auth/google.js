import { neon } from '@neondatabase/serverless';
import { signToken } from '../_auth.js';

const sql = neon(process.env.DATABASE_URL);

// Id pubblico dell'app su Google (lo stesso di js/views/login.js)
const CLIENT_IDS = ['150422947747-s4c2ral5mtlbrk79rfa2i6jo70q790p5.apps.googleusercontent.com', process.env.GOOGLE_CLIENT_ID].filter(Boolean);

export default async function handler(req, res) {
    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo non consentito' });

    const { access_token } = req.body;

    if (!access_token) return res.status(400).json({ error: 'Token Google mancante' });

    try {
        // Il token deve essere stato emesso per QUESTA app, non per un altro sito
        const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(access_token)}`);
        const info = infoRes.ok ? await infoRes.json() : null;
        if (!info || !CLIENT_IDS.includes(info.aud) || String(info.email_verified) !== 'true') throw new Error('Token Google non valido per questa app');

        // Chiediamo in modo sicuro a Google i dati dell'utente usando il Token
        const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${access_token}` }
        });

        if (!userInfoRes.ok) throw new Error('Impossibile recuperare i dati da Google');

        const { email, name } = await userInfoRes.json();

        let users = await sql`SELECT * FROM users WHERE email = ${email}`;
        let user;

        if (users.length === 0) {
            const newUser = await sql`
                INSERT INTO users (email, password_hash, name)
                VALUES (${email}, 'GOOGLE_OAUTH_USER', ${name || ''})
                RETURNING id, email, name;
            `;
            user = newUser[0];
        } else {
            user = users[0];
            delete user.password_hash;
        }

        const token = signToken(user);

        res.status(200).json({ user, token });
    } catch (error) {
        console.error('Errore validazione Google Auth:', error);
        res.status(401).json({ error: 'Autenticazione Google fallita' });
    }
}