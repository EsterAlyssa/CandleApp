import { neon } from '@neondatabase/serverless';
import { requireUser } from './_auth.js';
const sql = neon(process.env.DATABASE_URL);

const KINDS = ['diffuser', 'reed', 'perfume'];

export default async function handler(req, res) {
    const userId = requireUser(req, res);
    if (!userId) return;

    try {
        if (req.method === 'GET') {
            const { kind } = req.query;
            const result = kind
                ? await sql`SELECT * FROM recipes WHERE user_id = ${userId} AND kind = ${kind} ORDER BY rating DESC, created_at DESC`
                : await sql`SELECT * FROM recipes WHERE user_id = ${userId} ORDER BY rating DESC, created_at DESC`;
            return res.status(200).json(result);
        }

        if (req.method === 'POST') {
            const { kind, name, blend_id, scents, base_ml, level, rating, notes, base_id } = req.body;
            if (!name || !KINDS.includes(kind)) return res.status(400).json({ error: 'Dati mancanti' });
            const result = await sql`
                INSERT INTO recipes (user_id, kind, name, blend_id, scents, base_ml, level, rating, notes, base_id)
                VALUES (${userId}, ${kind}, ${name}, ${blend_id || null}, ${JSON.stringify(scents || [])}::jsonb,
                        ${parseFloat(base_ml) || 250}, ${parseFloat(level) || 4}, ${parseInt(rating) || 0}, ${notes || null}, ${base_id || null})
                RETURNING id
            `;
            return res.status(200).json({ success: true, id: result[0].id });
        }

        if (req.method === 'PUT') {
            const { id, rating } = req.body;
            if (!id) return res.status(400).json({ error: 'ID mancante' });
            await sql`UPDATE recipes SET rating = ${parseInt(rating) || 0} WHERE id = ${id} AND user_id = ${userId}`;
            return res.status(200).json({ success: true });
        }

        if (req.method === 'DELETE') {
            const { id } = req.query;
            if (!id) return res.status(400).json({ error: 'ID mancante' });
            await sql`DELETE FROM recipes WHERE id = ${id} AND user_id = ${userId}`;
            return res.status(200).json({ success: true });
        }

        res.setHeader('Allow', ['GET', 'POST', 'PUT', 'DELETE']);
        res.status(405).json({ error: 'Method Not Allowed' });
    } catch (error) {
        console.error('[API RECIPES ERROR]', error);
        res.status(500).json({ error: error.message });
    }
}
