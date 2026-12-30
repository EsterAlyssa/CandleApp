import { neon } from '@neondatabase/serverless';
import { requireUser } from './_auth.js';
const sql = neon(process.env.DATABASE_URL);

export default async function handler(req, res) {
    const userId = requireUser(req, res);
    if (!userId) return;

    try {
        if (req.method === 'GET') {
            const { id, essence_id, ids } = req.query;
            let result;

            if (id) {
                result = await sql`SELECT * FROM blends WHERE id = ${id} AND user_id = ${userId}`;
            } else if (ids) {
                const idArray = ids.split(',');
                result = await sql`SELECT * FROM blends WHERE id = ANY(${idArray}) AND user_id = ${userId}`;
            } else if (essence_id) {
                result = await sql`
                    SELECT * FROM blends 
                    WHERE user_id = ${userId}
                      AND (head_scent_id = ${essence_id}
                       OR heart_scent_id = ${essence_id}
                       OR base_scent_id = ${essence_id}
                       OR id IN (SELECT blend_id FROM blend_scents WHERE scent_id = ${essence_id}))
                `;
            } else {
                result = await sql`SELECT * FROM blends WHERE user_id = ${userId} ORDER BY name`;
            }
            return res.status(200).json(result);
        }

        if (req.method === 'POST') {
            const { name, head_scent_id, heart_scent_id, base_scent_id, resulting_family_id } = req.body;
            
            const result = await sql`
                INSERT INTO blends (name, head_scent_id, heart_scent_id, base_scent_id, resulting_family_id, user_id)
                VALUES (${name}, ${head_scent_id}, ${heart_scent_id}, ${base_scent_id}, ${resulting_family_id}, ${userId})
                RETURNING id
            `;
            return res.status(200).json({ success: true, id: result[0].id });
        }

        if (req.method === 'PUT') {
            const { id, name, head_scent_id, heart_scent_id, base_scent_id, resulting_family_id } = req.body;
            
            await sql`
                UPDATE blends 
                SET name = ${name}, head_scent_id = ${head_scent_id}, heart_scent_id = ${heart_scent_id}, 
                    base_scent_id = ${base_scent_id}, resulting_family_id = ${resulting_family_id}
                WHERE id = ${id} AND user_id = ${userId}
            `;
            return res.status(200).json({ success: true });
        }

        if (req.method === 'DELETE') {
            const { id } = req.query;
            if (!id) return res.status(400).json({ error: 'ID mancante' });
            // 1. Eliminiamo prima la "ricetta" associata per evitare blocchi del database
            await sql`DELETE FROM blend_scents WHERE blend_id IN (SELECT id FROM blends WHERE id = ${id} AND user_id = ${userId})`;
            
            // 2. Ora possiamo eliminare il mix in tutta sicurezza
            await sql`DELETE FROM blends WHERE id = ${id} AND user_id = ${userId}`;
            return res.status(200).json({ success: true });
        }

        res.setHeader('Allow', ['GET', 'POST', 'PUT', 'DELETE']);
        res.status(405).json({ error: 'Method Not Allowed' });

    } catch (error) {
        console.error('[API BLENDS ERROR]', error);
        res.status(500).json({ error: error.message });
    }
}