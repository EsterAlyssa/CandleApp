import { neon } from '@neondatabase/serverless';
import { requireUser } from './_auth.js';
const sql = neon(process.env.DATABASE_URL);

export default async function handler(req, res) {
    const userId = requireUser(req, res);
    if (!userId) return;

    try {
        if (req.method === 'GET') {
            const { blend_id } = req.query;
            if (!blend_id) {
                // Tutte le associazioni dei mix dell'utente
                const all = await sql`
                    SELECT bs.blend_id, bs.scent_id, bs.note_type
                    FROM blend_scents bs JOIN blends b ON b.id = bs.blend_id
                    WHERE b.user_id = ${userId}
                `;
                return res.status(200).json(all);
            }

            const result = await sql`
                SELECT bs.scent_id, bs.note_type
                FROM blend_scents bs JOIN blends b ON b.id = bs.blend_id
                WHERE bs.blend_id = ${blend_id} AND b.user_id = ${userId}
            `;
            return res.status(200).json(result);
        }

        if (req.method === 'POST') {
            const { rows } = req.body;
            if (!rows || !Array.isArray(rows) || rows.length === 0) {
                return res.status(400).json({ error: 'Righe non valide' });
            }

            // Si scrive solo nei propri mix
            const blendIds = [...new Set(rows.map(r => r.blend_id))];
            const own = await sql`SELECT id FROM blends WHERE id = ANY(${blendIds}) AND user_id = ${userId}`;
            if (own.length !== blendIds.length) return res.status(404).json({ error: 'Mix non trovato' });

            // Inserimento multiplo con query dinamica pulita
            for (const row of rows) {
                await sql`
                    INSERT INTO blend_scents (blend_id, scent_id, note_type)
                    VALUES (${row.blend_id}, ${row.scent_id}, ${row.note_type})
                `;
            }
            return res.status(200).json({ success: true });
        }

        if (req.method === 'DELETE') {
            const { blend_id } = req.query;
            if (!blend_id) return res.status(400).json({ error: 'blend_id mancante' });

            await sql`DELETE FROM blend_scents WHERE blend_id IN (SELECT id FROM blends WHERE id = ${blend_id} AND user_id = ${userId})`;
            return res.status(200).json({ success: true });
        }

        res.setHeader('Allow', ['GET', 'POST', 'DELETE']);
        res.status(405).json({ error: 'Method Not Allowed' });

    } catch (error) {
        console.error('[API BLEND_SCENTS ERROR]', error);
        res.status(500).json({ error: error.message });
    }
}