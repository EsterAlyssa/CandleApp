import { neon } from '@neondatabase/serverless';
import { requireUser } from './_auth.js';
const sql = neon(process.env.DATABASE_URL);

export default async function handler(req, res) {
    const userId = requireUser(req, res);
    if (!userId) return;

    try {
        // === LETTURA (GET) ===
        if (req.method === 'GET') {
            const { id, category, ids, low_stock, threshold, family_ids, status } = req.query;
            let result;

            if (id) {
                // Lettura singolo elemento
                result = await sql`SELECT * FROM inventory WHERE id = ${id} AND user_id = ${userId}`;
            } else if (ids) {
                // Array di ID
                const idArray = ids.split(',');
                result = await sql`SELECT * FROM inventory WHERE id = ANY(${idArray}) AND user_id = ${userId}`;
            } else if (status === 'low') {
                // 1. IN ESAURIMENTO: Strettamente maggiore di 0 e minore del 30%
                result = await sql`
                    SELECT id FROM inventory 
                    WHERE user_id = ${userId} 
                      AND category = 'scent' 
                      AND COALESCE(quantity_g, 0) > 0 
                      AND COALESCE(quantity_g, 0) < (COALESCE((tech_data->>'initial_quantity')::numeric, 100) * 0.3)
                `;
            } else if (status === 'empty') {
                // 2. FINITE: Minore o uguale a 0 (cattura anche i NULL)
                result = await sql`
                    SELECT id FROM inventory 
                    WHERE user_id = ${userId} 
                      AND category = 'scent' 
                      AND COALESCE(quantity_g, 0) <= 0
                `;
            } else if (family_ids) {
                const famArray = family_ids.split(',');
                result = await sql`SELECT name, family_id FROM inventory WHERE category = 'scent' AND family_id = ANY(${famArray}) AND user_id = ${userId}`;
            } else if (low_stock === 'true') {
                // 3. DASHBOARD: Avviso globale senza ambiguità di Type Inference per Neon SQL
                const t = parseInt(threshold) || 150;
                
                result = await sql`
                    SELECT id, name, quantity_g FROM inventory 
                    WHERE category NOT IN ('mold', 'diffuser_stick', 'diffuser_base') 
                      AND user_id = ${userId}
                      AND COALESCE(quantity_g, 0) < CASE 
                          WHEN category = 'scent' THEN (COALESCE((tech_data->>'initial_quantity')::numeric, 100) * 0.3)
                          ELSE ${t}
                      END
                    ORDER BY COALESCE(quantity_g, 0) ASC LIMIT 5
                `;
            } else if (category) {
                result = await sql`SELECT * FROM inventory WHERE category = ${category} AND user_id = ${userId} ORDER BY name`;
            } else {
                result = await sql`SELECT * FROM inventory WHERE user_id = ${userId} ORDER BY name`;
            }
            return res.status(200).json(result);
        }

        // === CREAZIONE (POST) ===
        if (req.method === 'POST') {
            const { name, category, quantity_g, supplier, family_id, tech_data, image_ref } = req.body;
            const techDataJson = tech_data ? JSON.stringify(tech_data) : null;
            
            await sql`
                INSERT INTO inventory (user_id, name, category, quantity_g, supplier, family_id, tech_data, image_ref)
                VALUES (${userId}, ${name}, ${category}, ${quantity_g}, ${supplier}, ${family_id}, ${techDataJson}::jsonb, ${image_ref})
            `;
            return res.status(200).json({ success: true });
        }

        // === MODIFICA (PUT) ===
        if (req.method === 'PUT') {
            const { id, name, category, quantity_g, supplier, family_id, tech_data, image_ref } = req.body;
            const techDataJson = tech_data ? JSON.stringify(tech_data) : null;

            await sql`
                UPDATE inventory 
                SET name = ${name}, category = ${category}, 
                    quantity_g = ${quantity_g}, supplier = ${supplier}, family_id = ${family_id}, 
                    tech_data = ${techDataJson}::jsonb, image_ref = ${image_ref}
                WHERE id = ${id} AND user_id = ${userId}
            `;
            return res.status(200).json({ success: true });
        }

        // === ELIMINAZIONE (DELETE) ===
        if (req.method === 'DELETE') {
            const { id } = req.query;
            if (!id) return res.status(400).json({ error: 'ID mancante per eliminazione' });
            
            await sql`DELETE FROM inventory WHERE id = ${id} AND user_id = ${userId}`;
            return res.status(200).json({ success: true });
        }

        // Se arriva un metodo non supportato
        res.setHeader('Allow', ['GET', 'POST', 'PUT', 'DELETE']);
        res.status(405).json({ error: `Metodo ${req.method} non consentito` });

    } catch (error) {
        console.error('[API INVENTORY ERROR]', error);
        res.status(500).json({ error: error.message });
    }
}