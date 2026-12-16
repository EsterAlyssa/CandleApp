import { neon } from '@neondatabase/serverless';
const sql = neon(process.env.DATABASE_URL);

export default async function handler(req, res) {
    try {
        if (req.method === 'GET') {
            const { user_id } = req.query;
            if (!user_id) return res.status(400).json({ error: 'user_id mancante' });
            const result = await sql`SELECT * FROM diffuser_recipes WHERE user_id = ${String(user_id)} ORDER BY rating DESC, created_at DESC`;
            return res.status(200).json(result);
        }

        if (req.method === 'POST') {
            const { user_id, name, blend_id, scents, water_ml, intensity, rating } = req.body;
            if (!user_id || !name) return res.status(400).json({ error: 'Dati mancanti' });
            const result = await sql`
                INSERT INTO diffuser_recipes (user_id, name, blend_id, scents, water_ml, intensity, rating)
                VALUES (${String(user_id)}, ${name}, ${blend_id || null}, ${JSON.stringify(scents || [])}::jsonb,
                        ${parseInt(water_ml) || 250}, ${parseInt(intensity) || 4}, ${parseInt(rating) || 0})
                RETURNING id
            `;
            return res.status(200).json({ success: true, id: result[0].id });
        }

        if (req.method === 'PUT') {
            const { id, rating } = req.body;
            if (!id) return res.status(400).json({ error: 'ID mancante' });
            await sql`UPDATE diffuser_recipes SET rating = ${parseInt(rating) || 0} WHERE id = ${id}`;
            return res.status(200).json({ success: true });
        }

        if (req.method === 'DELETE') {
            const { id } = req.query;
            if (!id) return res.status(400).json({ error: 'ID mancante' });
            await sql`DELETE FROM diffuser_recipes WHERE id = ${id}`;
            return res.status(200).json({ success: true });
        }

        res.setHeader('Allow', ['GET', 'POST', 'PUT', 'DELETE']);
        res.status(405).json({ error: 'Method Not Allowed' });
    } catch (error) {
        console.error('[API DIFFUSER ERROR]', error);
        res.status(500).json({ error: error.message });
    }
}
